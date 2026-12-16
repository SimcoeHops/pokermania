/* PokerMania Blackjack: exact-odds strategy solver, Hi-Lo counting and index plays.
   Everything is derived from the rules by recursion, not hard-coded charts, so changing the rules (H17, 6:5, decks...) changes the advice. */
(function (root) {
  'use strict';
  const BJ = root.BJ = root.BJ || {}; const E = BJ.engine || (typeof require === 'function' ? require('./engine.js') : null);

  /** probability of drawing each card value 2..11 (index = value). Infinite-deck by default; pass unseen counts per rank for the real shoe. */
  function probsInfinite() { const p = new Array(12).fill(0); for (let v = 2; v <= 9; v++) p[v] = 1 / 13; p[10] = 4 / 13; p[11] = 1 / 13; return p; }
  function probsFromUnseen(u) { // u[rank 0..12]
    const p = new Array(12).fill(0); let n = 0; for (let r = 0; r < 13; r++) { const v = r < 8 ? r + 2 : r < 12 ? 10 : 11; p[v] += u[r]; n += u[r]; }
    for (let v = 2; v <= 11; v++) p[v] /= n; return p;
  }

  /** dealer final-total distribution [17,18,19,20,21,bust] for an upcard value, conditioned on no natural when the dealer peeks */
  /** add a card of value v (11 = ace) to a total: a second ace counts 1 while the hand is already soft */
  function addCard(t, soft, v) { if (v === 11 && soft) return [t + 1, true]; let nt = t + v, ns = soft || v === 11; if (nt > 21 && ns) { nt -= 10; ns = false; } return [nt, ns]; }
  function dealerDist(up, p, rules) {
    const memo = new Map();
    const rec = (t, soft) => { // returns array len 6
      const k = t * 2 + (soft ? 1 : 0); if (memo.has(k)) return memo.get(k);
      let res;
      if (t > 21) { if (soft) res = rec(t - 10, false); else res = [0, 0, 0, 0, 0, 1]; }
      else if (t > 17 || (t === 17 && (!soft || rules.s17))) { res = [0, 0, 0, 0, 0, 0]; res[t - 17] = 1; }
      else { res = [0, 0, 0, 0, 0, 0]; for (let v = 2; v <= 11; v++) if (p[v]) { const [nt, ns] = addCard(t, soft, v); const r = rec(nt, ns); for (let i = 0; i < 6; i++) res[i] += p[v] * r[i]; } }
      memo.set(k, res); return res;
    };
    let res = [0, 0, 0, 0, 0, 0];
    const hole = p.slice(); // condition on the hole card
    let mass = 0;
    for (let v = 2; v <= 11; v++) {
      if (!hole[v]) continue;
      if (rules.peek && ((up === 11 && v === 10) || (up === 10 && v === 11))) continue;   // dealer would have a natural: the hand never gets played
      const [nt, soft] = addCard(up, up === 11, v); const r = rec(nt, soft);
      for (let i = 0; i < 6; i++) res[i] += hole[v] * r[i]; mass += hole[v];
    }
    return res.map(x => x / mass);
  }

  /** the full decision table for one shoe condition + rule set */
  class Solver {
    constructor(rules, p) { this.rules = rules; this.p = p || probsInfinite(); this.dd = {}; this.mh = {}; }
    dist(up) { return this.dd[up] || (this.dd[up] = dealerDist(up, this.p, this.rules)); }
    standEV(t, up) { if (t > 21) return -1; const d = this.dist(up); let ev = d[5]; for (let i = 0; i < 5; i++) { const dt = 17 + i; ev += d[i] * (t > dt ? 1 : t < dt ? -1 : 0); } return t < 17 ? ev : ev; }
    /** best EV after the first decision, continuing optimally (hit/stand only) */
    best(t, soft, up) {
      if (t > 21) { if (soft) return this.best(t - 10, false, up); return -1; }
      const k = up * 100 + t * 2 + (soft ? 1 : 0); if (k in this.mh) return this.mh[k];
      this.mh[k] = this.standEV(t, up);                     // guard for recursion (a hit never returns to the same state)
      const h = this.hitEV(t, soft, up); const r = Math.max(this.standEV(t, up), h); this.mh[k] = r; return r;
    }
    hitEV(t, soft, up) { let ev = 0; for (let v = 2; v <= 11; v++) if (this.p[v]) { const [nt, ns] = addCard(t, soft, v); ev += this.p[v] * (nt > 21 ? -1 : this.best(nt, ns, up)); } return ev; }
    doubleEV(t, soft, up) { let ev = 0; for (let v = 2; v <= 11; v++) if (this.p[v]) { const [nt, ns] = addCard(t, soft, v); ev += this.p[v] * (nt > 21 ? -1 : this.standEV(nt, up)); } return 2 * ev; }
    /** EV (per original bet) of splitting a pair of value v against up: one split, optional double after split, no resplit (a very slight underestimate) */
    splitEV(v, up) {
      const aces = v === 11; let ev = 0;
      for (let c = 2; c <= 11; c++) if (this.p[c]) {
        let [t, soft] = addCard(v, v === 11, c);
        let h;
        if (aces && !this.rules.hitSplitAces) h = this.standEV(t, up);
        else { h = this.best(t, soft, up); if (this.rules.das) h = Math.max(h, this.doubleEV(t, soft, up)); }
        ev += this.p[c] * h;
      }
      return 2 * ev;
    }
    /** decision for a hand: returns { ev:{stand,hit,double,split,surrender}, best } with only legal actions */
    decide(cards, up, opts) {
      opts = opts || {}; const e = E.evalHand(cards), r = this.rules, ev = {};
      ev.stand = this.standEV(e.total, up); ev.hit = this.hitEV(e.total, e.soft, up);
      const first = cards.length === 2 && !opts.noDouble;
      if (first && (r.doubleOn === 'any' || (e.total >= 9 && e.total <= 11)) && !opts.fromSplit) ev.double = this.doubleEV(e.total, e.soft, up);
      else if (first && opts.fromSplit && r.das) ev.double = this.doubleEV(e.total, e.soft, up);
      if (cards.length === 2 && E.val(cards[0]) === E.val(cards[1]) && opts.canSplit !== false) ev.split = this.splitEV(E.val(cards[0]), up);
      if (r.surrender === 'late' && cards.length === 2 && !opts.fromSplit) ev.surrender = -0.5;
      let best = null; for (const k in ev) if (best === null || ev[k] > ev[best] + 1e-12) best = k;
      return { ev, best, total: e.total, soft: e.soft };
    }
    /** shorthand action letter for charts */
    action(cards, up, opts) { const d = this.decide(cards, up, opts); return d.best; }
  }

  /** the textbook chart for a rule set, as { hard:{t:{up:action}}, soft:{...}, pair:{...} } with letters H S D(oubles else hit) Ds P R */
  function chart(rules, p) {
    const cell = (best, ev) => { const h = ev.hit, s = ev.stand; switch (best) { case 'double': return (ev.double - Math.max(h, s) > 0) ? (h > s ? 'D' : 'Ds') : (h > s ? 'H' : 'S'); case 'split': return 'P'; case 'surrender': return 'R'; case 'hit': return 'H'; default: return 'S'; } };
    const C = v => (v === 11 ? 12 * 4 : v === 10 ? 8 * 4 : (v - 2) * 4);
    const out = { hard: {}, soft: {}, pair: {} }, ups = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const mk = (cards, up, opts) => { // finite shoe: remove the player's cards and the upcard, as the real game does
      let pp = p; if (!p) { const u = new Array(13).fill(rules.decks * 4); const rk = c => c >> 2; cards.concat([C(up)]).forEach(c => u[rk(c)]--); pp = probsFromUnseen(u); }
      const S = new Solver(rules, pp), d = S.decide(cards, up, opts); return cell(d.best, d.ev); };
    // hard totals 5..17 (use a 2-card hand of non-pair, non-ace cards where possible)
    const hardHands = { 5: [2, 3], 6: [2, 4], 7: [2, 5], 8: [2, 6], 9: [2, 7], 10: [2, 8], 11: [2, 9], 12: [2, 10], 13: [3, 10], 14: [4, 10], 15: [5, 10], 16: [6, 10], 17: [7, 10] };
    for (const t in hardHands) { out.hard[t] = {}; for (const up of ups) out.hard[t][up] = mk(hardHands[t].map(C), up, { canSplit: false }); }
    for (let k = 2; k <= 9; k++) { out.soft['A' + k] = {}; for (const up of ups) out.soft['A' + k][up] = mk([C(11), C(k)], up); }
    for (let v = 2; v <= 11; v++) { out.pair[v] = {}; for (const up of ups) out.pair[v][up] = mk([C(v) , C(v) + (v === 10 ? 1 : 1)], up); }
    return out;
  }

  /* ---------- Hi-Lo counting ---------- */
  const trueCount = (rc, decksLeft) => decksLeft > 0.25 ? rc / decksLeft : rc / 0.25;
  /** player edge estimate: rule-based house edge at TC 0 plus ~0.5% per true count (Hi-Lo rule of thumb) */
  function baseEdge(r) {
    let e = -0.0042;                                                // 6 deck S17 DAS 3:2 ~ -0.40..-0.5%
    e += (r.decks === 1 ? 0.0048 : r.decks === 2 ? 0.0019 : r.decks === 4 ? 0.0006 : r.decks === 8 ? -0.0003 : 0) - 0.0000;
    e += r.s17 ? 0 : -0.0022; e += r.das ? 0 : -0.0014; e += (r.bjPays === 1.5 ? 0 : r.bjPays === 1.2 ? -0.0139 : r.bjPays === 1 ? -0.0227 : 0);
    e += r.surrender === 'late' ? 0.0008 : 0; e += r.doubleOn !== 'any' ? -0.0018 : 0; e += r.peek ? 0 : -0.0011;
    return e;                                           // anchor: Strip 6D S17 DAS = about -0.42%
  }
  const edgeAtTC = (r, tc) => baseEdge(r) + 0.005 * tc;
  /** Kelly-style bet (units of the minimum bet) for a given edge: about edge / variance (variance ~1.32), capped by the table */
  function kellyBet(bankroll, edge, minBet, maxBet, frac) { if (edge <= 0) return minBet; const f = (frac || 0.5) * edge / 1.32; return Math.max(minBet, Math.min(maxBet, Math.round(bankroll * f / minBet) * minBet)); }
  /** a simple, well-known ramp: bet = minimum at TC<=1, then (TC-1)+1 units, capped */
  function rampUnits(tc, maxUnits) { const t = Math.floor(tc); return Math.max(1, Math.min(maxUnits || 8, t <= 1 ? 1 : t * 2 - 2)); }

  /* ---------- Illustrious 18 + Fab 4 (Hi-Lo index plays, 6-deck S17) ---------- */
  // key = hand : dealer up ; deviate to `to` when TC >= idx (or <= for `below`)
  const INDEX = [
    { id: 'ins',   name: 'Insurance', hand: 'any', up: 11, idx: 3,  to: 'insurance', dir: 'ge', note: 'Take insurance at TC +3 or more: ten-cards are 1/3 of the shoe.' },
    { id: '16v10', name: '16 vs 10', hand: 'h16', up: 10, idx: 0,  to: 'stand', dir: 'ge', base: 'hit', note: 'Stand on 16 vs 10 once the count is 0 or higher.' },
    { id: '15v10', name: '15 vs 10', hand: 'h15', up: 10, idx: 4,  to: 'stand', dir: 'ge', base: 'hit' },
    { id: '10v10', name: '10 vs 10', hand: 'h10', up: 10, idx: 4,  to: 'double', dir: 'ge', base: 'hit' },
    { id: '10vA',  name: '10 vs A',  hand: 'h10', up: 11, idx: 4,  to: 'double', dir: 'ge', base: 'hit' },
    { id: '12v3',  name: '12 vs 3',  hand: 'h12', up: 3,  idx: 2,  to: 'stand', dir: 'ge', base: 'hit' },
    { id: '12v2',  name: '12 vs 2',  hand: 'h12', up: 2,  idx: 3,  to: 'stand', dir: 'ge', base: 'hit' },
    { id: '11vA',  name: '11 vs A',  hand: 'h11', up: 11, idx: 1,  to: 'double', dir: 'ge', base: 'hit' },
    { id: '9v2',   name: '9 vs 2',   hand: 'h9',  up: 2,  idx: 1,  to: 'double', dir: 'ge', base: 'hit' },
    { id: '9v7',   name: '9 vs 7',   hand: 'h9',  up: 7,  idx: 3,  to: 'double', dir: 'ge', base: 'hit' },
    { id: '16v9',  name: '16 vs 9',  hand: 'h16', up: 9,  idx: 5,  to: 'stand', dir: 'ge', base: 'hit' },
    { id: '13v2',  name: '13 vs 2',  hand: 'h13', up: 2,  idx: -1, to: 'stand', dir: 'ge', base: 'hit', below: true },
    { id: '12v4',  name: '12 vs 4',  hand: 'h12', up: 4,  idx: 0,  to: 'stand', dir: 'ge', base: 'hit', below: true },
    { id: '12v5',  name: '12 vs 5',  hand: 'h12', up: 5,  idx: -2, to: 'stand', dir: 'ge', base: 'hit', below: true },
    { id: '12v6',  name: '12 vs 6',  hand: 'h12', up: 6,  idx: -1, to: 'stand', dir: 'ge', base: 'hit', below: true },
    { id: '13v3',  name: '13 vs 3',  hand: 'h13', up: 3,  idx: -2, to: 'stand', dir: 'ge', base: 'hit', below: true },
    { id: 'TTv5',  name: '10-10 vs 5', hand: 'p10', up: 5, idx: 5, to: 'split', dir: 'ge', base: 'stand' },
    { id: 'TTv6',  name: '10-10 vs 6', hand: 'p10', up: 6, idx: 4, to: 'split', dir: 'ge', base: 'stand' }
  ];
  const FAB4 = [
    { id: '14v10s', name: '14 vs 10 (surrender)', hand: 'h14', up: 10, idx: 3, to: 'surrender', dir: 'ge' },
    { id: '15v10s', name: '15 vs 10 (surrender)', hand: 'h15', up: 10, idx: 0, to: 'surrender', dir: 'ge' },
    { id: '15v9s',  name: '15 vs 9 (surrender)',  hand: 'h15', up: 9,  idx: 2, to: 'surrender', dir: 'ge' },
    { id: '15vAs',  name: '15 vs A (surrender)',  hand: 'h15', up: 11, idx: 1, to: 'surrender', dir: 'ge' }
  ];
  /** which index play (if any) applies to this hand and count? returns {play, to, from, idx, tc} */
  function indexPlay(cards, up, tc, rules, legal) {
    const e = E.evalHand(cards); const key = (cards.length === 2 && E.val(cards[0]) === E.val(cards[1]) && E.val(cards[0]) === 10) ? 'p10' : (!e.soft ? 'h' + e.total : null);
    if (!key) return null;
    for (const d of (rules && rules.surrender === "late" ? FAB4 : []).concat(INDEX)) {   // with late surrender, the Fab 4 surrenders come before the stand deviations
      if (d.hand !== key || d.up !== up || d.to === 'insurance') continue;
      if (legal && !legal.includes(d.to)) continue;
      const active = d.below ? tc < d.idx : tc >= d.idx;                      // "12 vs 4 at TC<0 hit": below-idx means the deviation is HITTING
      if (d.below) { if (tc < d.idx) return { id: d.id, name: d.name, to: 'hit', idx: d.idx, tc, dir: 'lt', from: 'stand' }; continue; }
      if (active) return { id: d.id, name: d.name, to: d.to, idx: d.idx, tc, dir: 'ge', from: d.base || 'basic' };
    }
    return null;
  }

  BJ.strategy = { Solver, chart, dealerDist, probsInfinite, probsFromUnseen, trueCount, baseEdge, edgeAtTC, kellyBet, rampUnits, INDEX, FAB4, indexPlay };
  if (typeof module !== 'undefined' && module.exports) module.exports = BJ.strategy;
})(typeof window !== 'undefined' ? window : globalThis);
