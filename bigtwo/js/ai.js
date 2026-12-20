/* PokerMania Big Two: the opponents' brains (and the coach's). No DOM.
   The core is a planner: it splits a hand into the fewest, strongest plays (a bitmask search over every combo the hand can make), then
   each decision compares "play this" against "pass" by how the rest of the hand plans out. Personality knobs make each opponent play differently. */
(function (root) {
  'use strict';
  const BT = root.BT = root.BT || {}, E = BT.engine || require('./engine.js').engine;

  /** 0..1: how likely this play is to take (and keep) control of a trick */
  function strength(cb) {
    if (cb.type === 'bomb') return 0.97;
    if (cb.n < 5) return Math.min(1, cb.key / 51);
    const top = cb.cards[cb.cards.length - 1] >> 2, within = (cb.type === 'flush' || cb.type === 'sflush') ? top / 12 : Math.min(1, cb.key / 52);   // rank inside its own category, not a raw key
    return Math.min(1, 0.18 + 0.15 * cb.cat + 0.12 * within);
  }
  const playCost = cb => 1 - 0.55 * Math.pow(strength(cb), 3);   // a strong play "costs" less than a turn: it wins the trick, so you do not need a lead

  /** planner for one hand: cost(mask) = fewest-ish plays to empty those cards (lower is better) */
  function planner(hand, R) {
    const n = hand.length, idx = new Map(); hand.forEach((c, i) => idx.set(c, i));
    const combos = E.enumerate(hand, R).map(cb => ({ cb, m: cb.cards.reduce((a, c) => a | (1 << idx.get(c)), 0), c: playCost(cb) }));
    const byLow = Array.from({ length: n }, () => []);
    combos.forEach(x => { byLow[31 - Math.clz32(x.m & -x.m)].push(x); });
    const memo = new Float32Array(1 << n).fill(-1); memo[0] = 0;
    const cost = m => {
      if (memo[m] >= 0) return memo[m];
      const low = 31 - Math.clz32(m & -m); let best = 99;
      const L = byLow[low]; for (let i = 0; i < L.length; i++) { const x = L[i]; if ((x.m & m) === x.m) { const v = x.c + cost(m ^ x.m); if (v < best) best = v; } }
      return (memo[m] = best);
    };
    const maskOf = cb => cb.cards.reduce((a, c) => a | (1 << idx.get(c)), 0);
    /** the best partition as a list of combos, weakest first */
    const partition = () => {
      let m = (1 << n) - 1; const out = [];
      while (m) {
        const low = 31 - Math.clz32(m & -m); let bx = null, bv = 99;
        byLow[low].forEach(x => { if ((x.m & m) === x.m) { const v = x.c + cost(m ^ x.m); if (v < bv - 1e-9) { bv = v; bx = x; } } });
        out.push(bx.cb); m ^= bx.m;
      }
      return out.sort((a, b) => strength(a) - strength(b));
    };
    return { cost, maskOf, full: (1 << n) - 1, combos, partition };
  }

  const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += Math.random(); return (s - 2) * 1.2; };

  /** persona knobs: skill 0..1 (noise), bold 0..1 (will it burn its big cards early), patience 0..1 (how readily it passes) */
  const DEFAULT = { skill: 0.9, bold: 0.5, patience: 0.5 };

  /** the decision. -> { pass: true } or { cards: [...] }, plus a `why` a coach can say out loud */
  function choose(G, seat, P) {
    P = Object.assign({}, DEFAULT, P || {});
    const R = G.R, hand = G.hands[seat], legal = G.legal(seat), canPass = G.canPass(seat);
    if (!legal.length) return { pass: true, why: 'Nothing you hold beats that.' };
    const pl = planner(hand, R), base = pl.cost(pl.full), lead = G.table === null;
    const others = [1, 2, 3].map(k => (seat + k) % 4), locked = s => R.pass === 'lock' && G.passed[s] && G.table !== null;
    const live = others.filter(s => !locked(s));   // a player locked out of this trick cannot answer it, but still matters for the next lead
    const left = others.map(s => G.hands[s].length), minAll = Math.min.apply(null, left), nextLeft = G.hands[G.peekNext(seat)].length;
    const minOpp = G.table === null || !live.length ? minAll : Math.min.apply(null, live.map(s => G.hands[s].length).concat([minAll + 2]));   // while answering a play: the players who can still answer; leading: everybody
    const danger = minOpp <= 1 ? 3 : minOpp <= 2 ? 2 : minOpp <= 4 ? 1 : 0;
    const spend = 0.95 - 0.55 * P.bold, noise = (1 - P.skill) * 0.9;
    const hi = hand.reduce((b, c) => E.key(c, R) > E.key(b, R) ? c : b, hand[0]);
    let best = null, bestV = -1e9, scored = [];
    const unseenHi = (() => { let m = -1; (G.unseen ? G.unseen(seat) : []).forEach(c => { m = Math.max(m, E.key(c, R)); }); return m; })();
    const unseen = G.unseen ? G.unseen(seat) : [], unseenKeys = unseen.map(c => E.key(c, R));
    const sStrength = cb => {   // how often a single of this size is still the best card out there, given what has been played
      const base = strength(cb); if (cb.n !== 1 || !unseenKeys.length) return base;
      const k = E.key(cb.cards[0], R), higher = unseenKeys.filter(x => x > k).length;
      return Math.max(0, Math.min(1, 1 - higher / unseenKeys.length));
    };
    const forcedWin = (cb, rem) => {
      if (R.bombs || cb.n !== 1 || G.unseen === undefined) return false;           // keep this to the plain, certain case: an unbeatable single
      if (E.key(cb.cards[0], R) < unseenHi) return false;
      const left = hand.filter(c => cb.cards.indexOf(c) < 0);
      return left.length > 0 && !!E.classify(left, R);
    };
    legal.forEach(cb => {
      const rem = pl.full & ~pl.maskOf(cb); let v;
      if (rem === 0) v = 1000;                      // going out always wins the game
      else if (forcedWin(cb, rem)) v = 900;         // an unbeatable play followed by one last play: nobody can stop it
      else {
        const s = sStrength(cb);
        v = -pl.cost(rem) + 0.1 * cb.n - spend * s * s * (1 - 0.3 * danger);
        if (!lead) v += 0.3 + 0.3 * danger;
        if (lead) {   // do not hand a nearly-out opponent a free dump
          if (cb.n === 1 && nextLeft === 1 && cb.cards[0] !== hi) v -= 2.5;
          else if (cb.n === 1 && minOpp <= 2) v -= 0.35;
          if (cb.n === 2 && minOpp === 2 && s < 0.85) v -= 0.5;
        }
        if (cb.cards.some(c => (c >> 2) === 12) && hand.length > 8 && danger === 0) v -= 0.25 * (1 - P.bold);   // keep the twos for later
        v -= (cb.type === 'bomb' ? 0.8 : 0) * (danger ? 0 : 1);                                                // a bomb is for emergencies
      }
      v += gauss() * noise; scored.push({ cb, v });
      if (v > bestV) { bestV = v; best = cb; }
    });
    if (canPass) {
      const vp = -base + (danger ? -0.2 : 0.18 + 0.35 * P.patience) + gauss() * noise;
      scored.push({ pass: true, v: vp });
      if (vp > bestV) return { pass: true, why: explain(G, seat, null, scored, base, danger), scored };
    }
    return { cards: best.cards.slice(), combo: best, why: explain(G, seat, best, scored, base, danger), scored };
  }

  /** a one-line reason, for the coach panel */
  function explain(G, seat, cb, scored, base, danger) {
    const R = G.R, hand = G.hands[seat], lead = G.table === null;
    if (!cb) return danger ? 'Pass. It would cost more than it wins.' : 'Pass: beating it means breaking up a combination you want to keep.';
    const beaters = scored.filter(x => x.cb).length;
    if (cb.cards.length === hand.length) return 'That plays your last cards. Go out!';
    if (lead) {
      if (cb.n >= 3 && cb.n < 5 || cb.n === 5) return 'Lead ' + E.short(cb) + ': it dumps ' + cb.n + ' cards in one turn' + (strength(cb) < 0.5 ? ' and it is cheap.' : '.');
      if (cb.n === 2) return 'Lead the pair: low pairs are the easiest way to shed cards.';
      return strength(cb) < 0.35 ? 'Lead your lowest loose card and keep the big ones for control.' : 'Lead it: you have nothing cheaper to give up.';
    }
    if (danger >= 2) return 'An opponent is nearly out: take control now.';
    const lowest = scored.filter(x => x.cb).every(x => E.beats(x.cb, G.table) && x.cb.key >= cb.key || x.cb.n !== cb.n);
    if (cb.cards.some(c => (c >> 2) === 12)) return 'This uses a 2. It is a strong card to spend, but it beats the table.';
    return lowest && beaters > 1 ? 'The cheapest play that beats the table.' : 'Beats the table and keeps your combinations together.';
  }

  BT.ai = { choose, planner, strength, explain, DEFAULT };
  if (typeof module !== 'undefined' && module.exports) module.exports = BT;
})(typeof window !== 'undefined' ? window : globalThis);
