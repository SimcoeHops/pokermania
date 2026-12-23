/* PokerMania Big Two: the rules engine. Pure logic (no DOM), so it runs in Node for the tests.
   Cards: 0..51 = rank * 4 + realSuit. Rank 0..12 = 3 4 5 6 7 8 9 T J Q K A 2 (the 2 is the "big two"). Real suit 0..3 = clubs, diamonds, hearts, spades
   (the same suit numbering the rest of the game uses). Which suit beats which is a rule (rules.sr), not baked into the card. */
(function (root) {
  'use strict';
  const BT = root.BT = root.BT || {};
  const RN = '3456789TJQKA2', SN = 'cdhs', SSYM = ['♣', '♦', '♥', '♠'];
  const RNAME = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
  const RPLUR = ['3s', '4s', '5s', '6s', '7s', '8s', '9s', '10s', 'Jacks', 'Queens', 'Kings', 'Aces', 'Twos'];
  const rankOf = c => c >> 2, suitOf = c => c & 3;
  const toCore = c => (((c >> 2) + 1) % 13) * 4 + (c & 3);                 // to the rest of the game's card numbering (2 low, A high) for drawing
  const fromCore = k => ((((k >> 2) + 12) % 13) * 4) + (k & 3);
  const cardStr = c => RN[c >> 2] + SN[c & 3];
  const parse = s => { const m = /^([3456789TJQKA2])([cdhs])$/i.exec(String(s)); if (!m) throw new RangeError('Invalid card: ' + s); return RN.indexOf(m[1].toUpperCase()) * 4 + SN.indexOf(m[2].toLowerCase()); };
  const label = c => RNAME[c >> 2] + SSYM[c & 3];

  /* ---------- rules ---------- */
  const DEFAULTS = {
    suits: 'dchs',        // suit order low -> high: d c h s = diamonds, clubs, hearts, spades
    straights: 'hk',      // hk: A-2-3-4-5 and 2-3-4-5-6 are the two highest straights | plain: 3 up to A only, no 2s
    flush: 'rank',        // rank: compare all five ranks from the top, suit last | suit: the suit decides first (Singapore)
    bombs: false,         // four of a kind as four cards beats anything except a straight flush or a bigger bomb
    pass: 'lock',         // lock: after you pass you are out until the trick is won | free: you may jump back in
    open: true,           // the very first play of a hand that the holder of the lowest card starts must include that card
    lead: 'winner',       // who starts the next hand: the last winner | whoever holds the lowest card
    guard: true,          // if the next player has one card left, a single must be your highest single
    twos: false,          // every 2 left in your hand counts double when settling up
    mult: true            // big stuck hands pay extra (8-9 cards x2, 10-12 x3, all 13 x4)
  };
  const PRESETS = {
    hk: { name: 'Hong Kong', blurb: 'The classic. No bombs.', rules: {} },
    sg: { name: 'Singapore', blurb: 'Flushes go by suit first.', rules: { flush: 'suit' } },
    pd: { name: 'Pusoy Dos', blurb: 'Filipino order, free passing.', rules: { suits: 'cshd', straights: 'plain', pass: 'free', guard: false } },
    tw: { name: 'Taiwan Bombs', blurb: 'Four of a kind (four cards) bombs any play.', rules: { suits: 'cdhs', bombs: true } }
  };
  function makeRules(o) {
    const r = Object.assign({}, DEFAULTS, o || {});
    if (typeof r.suits !== 'string' || r.suits.length !== 4 || [...'cdhs'].some(ch => r.suits.indexOf(ch) < 0)) r.suits = DEFAULTS.suits;
    r.sr = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) r.sr[SN.indexOf(r.suits[i])] = i;
    ['straights', 'flush', 'pass', 'lead'].forEach(k => { const ok = { straights: ['hk', 'plain'], flush: ['rank', 'suit'], pass: ['lock', 'free'], lead: ['winner', 'lowest'] }[k]; if (ok.indexOf(r[k]) < 0) r[k] = DEFAULTS[k]; });
    ['bombs', 'open', 'guard', 'twos', 'mult'].forEach(k => { r[k] = typeof r[k] === 'boolean' ? r[k] : DEFAULTS[k]; });
    return r;
  }
  const presetRules = id => makeRules((PRESETS[id] || PRESETS.hk).rules);
  /** which preset these rules equal (or 'custom') */
  function presetOf(r) { for (const id in PRESETS) { const p = presetRules(id); if (Object.keys(DEFAULTS).every(k => p[k] === r[k])) return id; } return 'custom'; }
  const lowestCard = R => 0 * 4 + SN.indexOf(R.suits[0]);                 // the 3 of the lowest suit
  const key = (c, R) => (c >> 2) * 4 + R.sr[c & 3];                       // single-card strength

  /* ---------- combos ---------- */
  const CAT = { straight: 1, flush: 2, full: 3, quad: 4, sflush: 5 };
  const cmpKey = R => (a, b) => key(a, R) - key(b, R);
  function straightVal(rk, s, R) {   // rk sorted ascending ranks of the five cards. -> { v, top } or null
    for (let i = 1; i < 5; i++) if (rk[i] === rk[i - 1]) return null;
    const has2 = rk[4] === 12;
    if (!has2) { if (rk[4] - rk[0] === 4) return { v: rk[4], top: s[4] }; return null; }
    if (R.straights !== 'hk') return null;
    if (rk[0] === 0 && rk[1] === 1 && rk[2] === 2 && rk[3] === 11) return { v: 12, top: s[2] };   // A 2 3 4 5: the 5 is the top card
    if (rk[0] === 0 && rk[1] === 1 && rk[2] === 2 && rk[3] === 3) return { v: 13, top: s[3] };    // 2 3 4 5 6: the 6
    return null;
  }
  function five(s, R) {   // s sorted by single-card key
    const cnt = {}; s.forEach(c => { cnt[c >> 2] = (cnt[c >> 2] || 0) + 1; });
    const ranks = Object.keys(cnt).map(Number), counts = ranks.map(r => cnt[r]).sort((a, b) => b - a);
    const flush = s.every(c => (c & 3) === (s[0] & 3));
    const rk = s.map(c => c >> 2).sort((a, b) => a - b);
    const rs = rk.slice(); const byRank = s.slice().sort((a, b) => (a >> 2) - (b >> 2));
    const st = straightVal(rs, byRank, R);
    if (st && flush) return { n: 5, type: 'sflush', cat: 5, key: st.v * 4 + R.sr[st.top & 3], cards: s };
    if (counts[0] === 4 && counts.length === 2) { const q = ranks.find(r => cnt[r] === 4); return { n: 5, type: 'quad', cat: 4, key: q * 4, cards: s }; }
    if (counts[0] === 3 && counts[1] === 2) { const t = ranks.find(r => cnt[r] === 3); return { n: 5, type: 'full', cat: 3, key: t * 4, cards: s }; }
    if (flush) {
      const desc = rk.slice().reverse(), lex = desc.reduce((a, r) => a * 13 + r, 0), top = s[4];
      const k = R.flush === 'suit' ? R.sr[s[0] & 3] * 4000000 + lex * 4 + R.sr[top & 3] : lex * 4 + R.sr[top & 3];
      return { n: 5, type: 'flush', cat: 2, key: k, cards: s };
    }
    if (st) return { n: 5, type: 'straight', cat: 1, key: st.v * 4 + R.sr[st.top & 3], cards: s };
    return null;
  }
  /** what is this set of cards, as a play? null when it is nothing legal */
  function classify(cards, R) {
    if (!Array.isArray(cards)) return null; const n = cards.length; if (!n || n > 5 || n === 4 && !R.bombs) return null;
    if (cards.some(c => !Number.isInteger(c) || c < 0 || c > 51)) return null;
    if (new Set(cards).size !== n) return null;
    const s = cards.slice().sort(cmpKey(R));
    if (n === 1) return { n: 1, type: 'single', cat: 0, key: key(s[0], R), cards: s };
    const same = s.every(c => (c >> 2) === (s[0] >> 2));
    if (n === 2) return same ? { n: 2, type: 'pair', cat: 0, key: key(s[1], R), cards: s } : null;
    if (n === 3) return same ? { n: 3, type: 'triple', cat: 0, key: key(s[2], R), cards: s } : null;
    if (n === 4) return same ? { n: 4, type: 'bomb', cat: 6, key: key(s[3], R), cards: s } : null;
    return five(s, R);
  }
  /** does play a beat the play on the table b (b = null: anything leads) */
  function beats(a, b) {
    if (!b) return true;
    if (a.type === 'bomb') { if (b.type === 'bomb') return a.key > b.key; return b.type !== 'sflush'; }
    if (b.type === 'bomb') return a.type === 'sflush';
    if (a.n !== b.n) return false;
    if (a.n < 5) return a.key > b.key;
    return a.cat > b.cat || (a.cat === b.cat && a.key > b.key);
  }
  function enumerate(hand, R) {   // every legal combo that can be made from these cards
    const out = [], seen = new Set(), add = cs => { const cb = classify(cs, R); if (!cb) return; const k = cb.cards.join(); if (seen.has(k)) return; seen.add(k); out.push(cb); };
    const byRank = Array.from({ length: 13 }, () => []), bySuit = [[], [], [], []];
    hand.forEach(c => { byRank[c >> 2].push(c); bySuit[c & 3].push(c); });
    hand.forEach(c => add([c]));
    byRank.forEach(g => {
      const k = g.length;
      for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { add([g[i], g[j]]); for (let l = j + 1; l < k; l++) add([g[i], g[j], g[l]]); }
      if (k === 4 && R.bombs) add(g);
    });
    // four of a kind + any kicker
    byRank.forEach((g, r) => { if (g.length === 4) hand.forEach(c => { if ((c >> 2) !== r) add(g.concat(c)); }); });
    // full houses
    byRank.forEach((t, r) => {
      if (t.length < 3) return;
      const tri = []; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) for (let l = j + 1; l < t.length; l++) tri.push([t[i], t[j], t[l]]);
      byRank.forEach((p, q) => { if (q === r || p.length < 2) return; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) tri.forEach(tt => add(tt.concat(p[i], p[j]))); });
    });
    // straights (and straight flushes)
    const runs = []; for (let s = 0; s <= 7; s++) runs.push([s, s + 1, s + 2, s + 3, s + 4]);
    if (R.straights === 'hk') { runs.push([11, 12, 0, 1, 2]); runs.push([12, 0, 1, 2, 3]); }
    runs.forEach(rs => {
      if (rs.some(r => !byRank[r].length)) return;
      const rec = (i, acc) => { if (i === 5) { add(acc.slice()); return; } byRank[rs[i]].forEach(c => { acc.push(c); rec(i + 1, acc); acc.pop(); }); };
      rec(0, []);
    });
    // flushes
    bySuit.forEach(g => {
      if (g.length < 5) return;
      const k = g.length, pick = (start, acc) => { if (acc.length === 5) { add(acc.slice()); return; } for (let i = start; i <= k - (5 - acc.length); i++) { acc.push(g[i]); pick(i + 1, acc); acc.pop(); } };
      pick(0, []);
    });
    return out;
  }

  /* ---------- naming (for the UI and the jokes) ---------- */
  function name(cb) {
    if (!cb) return '';
    const top = cb.cards[cb.cards.length - 1], r0 = cb.cards[0] >> 2;
    switch (cb.type) {
      case 'single': return RNAME[r0] + SSYM[cb.cards[0] & 3];
      case 'pair': return 'Pair of ' + RPLUR[r0];
      case 'triple': return 'Three ' + RPLUR[r0];
      case 'bomb': return 'Bomb: four ' + RPLUR[r0];
      case 'straight': case 'sflush': { const hi = cb.cards.map(c => c >> 2); const lab = hi.includes(12) ? (hi.includes(11) ? 'A-2-3-4-5' : '2-3-4-5-6') : RNAME[Math.max.apply(null, hi)] + ' high'; return (cb.type === 'sflush' ? 'Straight flush, ' : 'Straight, ') + lab; }
      case 'flush': return 'Flush, ' + RNAME[top >> 2] + ' high ' + SSYM[top & 3];
      case 'full': { const m = {}; cb.cards.forEach(c => { m[c >> 2] = (m[c >> 2] || 0) + 1; }); const t = +Object.keys(m).find(r => m[r] === 3), p = +Object.keys(m).find(r => m[r] === 2); return 'Full house, ' + RPLUR[t] + ' over ' + RPLUR[p]; }
      case 'quad': { const m = {}; cb.cards.forEach(c => { m[c >> 2] = (m[c >> 2] || 0) + 1; }); const q = +Object.keys(m).find(r => m[r] === 4); return 'Four ' + RPLUR[q] + ' + kicker'; }
    }
    return cb.type;
  }
  const short = cb => !cb ? '' : cb.type === 'single' ? name(cb) : cb.type === 'pair' ? 'Pair of ' + RPLUR[cb.cards[0] >> 2] : cb.type === 'triple' ? 'Triple ' + RPLUR[cb.cards[0] >> 2] : ({ straight: 'a straight', flush: 'a flush', full: 'a full house', quad: 'four of a kind', sflush: 'a straight flush', bomb: 'a bomb' })[cb.type];

  /* ---------- the game ---------- */
  const defaultRng = { rand: Math.random, randInt: n => Math.floor(Math.random() * n), shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; } };
  const multOf = n => n >= 13 ? 4 : n >= 10 ? 3 : n >= 8 ? 2 : 1;

  class Game {
    constructor(rules, rng) { this.R = rules || makeRules(); this.rng = rng || defaultRng; this.handNo = 0; this.winner = -1; this.N = 4; this.hands = [[], [], [], []]; this.done = true; }
    /** deal a new hand. `leader` = seat that won the last one (used by the "winner leads" rule) */
    deal(leader) {
      const R = this.R, deck = []; for (let c = 0; c < 52; c++) deck.push(c);
      (this.rng.shuffle ? this.rng.shuffle(deck) : defaultRng.shuffle(deck));
      this.hands = [0, 1, 2, 3].map(i => deck.slice(i * 13, i * 13 + 13).sort(cmpKey(R)));
      const low = lowestCard(R), holder = this.hands.findIndex(h => h.indexOf(low) >= 0);
      this.handNo++; this.done = false; this.winner = -1; this.table = null; this.lastBy = -1; this.passed = [false, false, false, false]; this.passRun = 0;
      const first = (leader === undefined || leader < 0 || R.lead === 'lowest' || this.handNo === 1) ? holder : leader;
      this.turn = first; this.starter = first; this.openPending = R.open && first === holder; this.trickNo = 1; this.log = []; this.played = []; this.counts = this.hands.map(h => h.length);
      return { type: 'deal', starter: first, holder };
    }
    peekNext(seat) { const lock = this.R.pass === 'lock'; for (let k = 1; k < 4; k++) { const s = (seat + k) % 4; if (!(lock && this.passed[s])) return s; } return (seat + 1) % 4; }
    guardOn(seat) { return this.R.guard && this.hands[this.peekNext(seat)].length === 1; }
    canPass(seat) { return !this.done && seat === this.turn && this.table !== null && !this.openPending; }
    /** every play this seat may make right now */
    legal(seat) {
      if (this.done || seat !== this.turn) return [];
      const R = this.R, h = this.hands[seat]; let list = enumerate(h, R).filter(cb => beats(cb, this.table));
      if (this.openPending) { const low = lowestCard(R); list = list.filter(cb => cb.cards.indexOf(low) >= 0); }
      if (this.guardOn(seat)) { const hi = h.reduce((b, c) => key(c, R) > key(b, R) ? c : b, h[0]); list = list.filter(cb => cb.n !== 1 || cb.cards[0] === hi); }
      return list;
    }
    /** why can't I play these cards (a short, friendly reason), or '' when I can */
    why(seat, cards) {
      const R = this.R; if (this.done) return 'The hand is over.'; if (seat !== this.turn) return 'Not your turn.';
      if (!Array.isArray(cards) || !cards.length) return 'Select at least one card.';
      const own = this.hands[seat]; if (cards.some(c => !Number.isInteger(c) || own.indexOf(c) < 0)) return 'You do not hold those cards.';
      const cb = classify(cards, R);
      if (!cb) return cards.length === 4 && !R.bombs ? 'Four cards need a fifth to play as four of a kind.' : cards.length > 5 ? 'Five cards at most.' : 'Those cards do not make a play.';
      if (this.openPending && cards.indexOf(lowestCard(R)) < 0) return 'The opening play must include the ' + label(lowestCard(R)) + '.';
      if (this.table && !beats(cb, this.table)) return this.table.n !== cb.n && !(cb.type === 'bomb' || cb.type === 'sflush') ? 'You need ' + this.table.n + (this.table.n === 1 ? ' card' : ' cards') + ' to answer that.' : 'That does not beat ' + name(this.table) + '.';
      if (this.guardOn(seat) && cb.n === 1) { const h = this.hands[seat], hi = h.reduce((b, c) => key(c, R) > key(b, R) ? c : b, h[0]); if (cards[0] !== hi) return 'Next player has one card left: a single must be your highest card.'; }
      return '';
    }
    play(seat, cards, trust) {
      /* `trust` is for a mirror (a guest's copy of the table): the host already judged the play, and the other hands are only counts of -1 placeholders */
      const R = this.R, cb = classify(cards, R); if (!cb || (!trust && this.why(seat, cards))) throw new Error('illegal play: ' + (this.why(seat, cards) || 'unclassifiable'));
      const h = this.hands[seat]; cb.cards.forEach(c => { const i = h.indexOf(c); if (i >= 0) h.splice(i, 1); else if (trust && h.indexOf(-1) >= 0) h.splice(h.indexOf(-1), 1); else throw new Error('card not held'); });
      const ev = { type: 'play', seat, combo: cb, left: h.length, trick: this.trickNo, leading: this.table === null, first: this.openPending };
      this.openPending = false; this.table = cb; this.lastBy = seat; this.passRun = 0; if (R.pass !== 'lock') this.passed = [false, false, false, false];
      this.played.push(...cb.cards); this.log.push(ev);
      if (!h.length) { this.done = true; this.winner = seat; ev.out = true; ev.result = this.settle(); return ev; }
      this.turn = this.peekNext(seat); return ev;
    }
    pass(seat) {
      if (!this.canPass(seat)) throw new Error('cannot pass');
      const ev = { type: 'pass', seat, trick: this.trickNo }; this.log.push(ev); this.passed[seat] = true; this.passRun++;
      const lock = this.R.pass === 'lock', others = [0, 1, 2, 3].filter(s => s !== this.lastBy);
      const over = lock ? others.every(s => this.passed[s]) : this.passRun >= 3;
      if (over) { ev.trickOver = true; ev.winner = this.lastBy; this.table = null; this.passed = [false, false, false, false]; this.passRun = 0; this.trickNo++; this.turn = this.lastBy; }
      else this.turn = lock ? this.peekNext(seat) : (seat + 1) % 4;
      return ev;
    }
    /** units each seat wins (+) or loses (-) when someone goes out */
    settle() {
      const R = this.R, w = this.winner, delta = [0, 0, 0, 0], detail = [];
      for (let s = 0; s < 4; s++) {
        if (s === w) { detail.push({ left: 0, owes: 0 }); continue; }
        const left = this.hands[s].length; let v = this.hands[s].reduce((a, c) => a + (R.twos && (c >> 2) === 12 ? 2 : 1), 0);
        const m = R.mult ? multOf(left) : 1, owes = v * m; delta[s] -= owes; delta[w] += owes; detail.push({ left, owes, mult: m });
      }
      return { winner: w, delta, detail };
    }
    /** what `seat` is allowed to know, with seats renumbered so that `seat` becomes 0 (the order around the table is kept). Other hands are only their sizes. */
    viewFor(seat) {
      const rot = a => [0, 1, 2, 3].map(i => a[(i + seat) % 4]);
      return { handNo: this.handNo, done: this.done, winner: this.winner < 0 ? -1 : (this.winner - seat + 4) % 4, hands: rot(this.hands.map((h, i) => i === seat ? h.slice() : h.map(() => -1))),
        table: this.table ? this.table.cards.slice() : null, lastBy: this.lastBy < 0 ? -1 : (this.lastBy - seat + 4) % 4, passed: rot(this.passed), passRun: this.passRun, turn: (this.turn - seat + 4) % 4,
        starter: (this.starter - seat + 4) % 4, openPending: !!this.openPending, trickNo: this.trickNo, played: this.played.slice() };
    }
    /** become a mirror of a view made by viewFor */
    loadView(v) {
      this.handNo = v.handNo; this.done = !!v.done; this.winner = v.winner; this.hands = v.hands.map(h => h.slice()); this.table = v.table ? classify(v.table, this.R) : null; this.lastBy = v.lastBy;
      this.passed = v.passed.slice(); this.passRun = v.passRun; this.turn = v.turn; this.starter = v.starter; this.openPending = !!v.openPending; this.trickNo = v.trickNo; this.played = v.played.slice(); this.log = []; this.counts = this.hands.map(h => h.length);
    }
    /** every card nobody has seen yet from the point of view of `seat` (their own hand and all played cards are known) */
    unseen(seat) { const known = new Set(this.hands[seat].concat(this.played)); const o = []; for (let c = 0; c < 52; c++) if (!known.has(c)) o.push(c); return o; }
  }

  BT.engine = { RN, SN, SSYM, RNAME, RPLUR, DEFAULTS, PRESETS, makeRules, presetRules, presetOf, lowestCard, key, classify, beats, enumerate, name, short, label, cardStr, parse, toCore, fromCore, rankOf, suitOf, multOf, Game, defaultRng, CAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = BT;
})(typeof window !== 'undefined' ? window : globalThis);
