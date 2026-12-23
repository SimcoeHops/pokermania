/* Big Two multiplayer: a guest's mirror of the table (built from viewFor and kept in step with trusted plays) must stay identical to what the host would show that seat. */
const BT = require('../bigtwo/js/engine.js'), E = BT.engine, AI = require('../bigtwo/js/ai.js') && BT.ai;
let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mkRng = seed => { const r = mulberry(seed); return { rand: r, randInt: k => Math.floor(r() * k), shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; } }; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const presets = Object.keys(E.PRESETS);

for (let seed = 1; seed <= 120; seed++) {
  const rng = mkRng(seed), R = E.makeRules(E.presetRules(presets[seed % presets.length]));
  const H = new E.Game(R, rng); H.deal(seed % 3 === 0 ? undefined : seed % 4);
  const M = [0, 1, 2, 3].map(s => { const g = new E.Game(R, rng); g.loadView(H.viewFor(s)); return g; });
  const check = tag => M.forEach((g, s) => { ok(same(g.viewFor(0), H.viewFor(s)), 'seed ' + seed + ' seat ' + s + ' mirror differs ' + tag); });
  check('after deal');
  // a mirror never holds anyone's real cards but its own
  M.forEach((g, s) => g.hands.forEach((h, i) => ok(i === 0 ? h.every(c => c >= 0) : h.every(c => c === -1), 'hidden hands seed ' + seed)));
  let guard = 0;
  while (!H.done && guard++ < 400) {
    const s = H.turn; let mv = AI.choose(H, s, { style: 'balanced' }); if (!mv || (!mv.pass && !mv.cards)) { const L = H.legal(s); mv = L.length ? { cards: L[0].cards } : { pass: true }; }
    if (mv.pass && !H.canPass(s)) mv = { cards: H.legal(s)[0].cards };
    const ev = mv.pass ? H.pass(s) : H.play(s, mv.cards);
    M.forEach((g, v) => { const ls = (s - v + 4) % 4; if (mv.pass) g.pass(ls); else g.play(ls, mv.cards, true); });
    check('after move ' + guard);
    if (ev.out) { M.forEach((g, v) => ok(g.done && g.winner === (H.winner - v + 4) % 4, 'winner mirrored')); }
  }
  ok(H.done, 'game finished seed ' + seed);
}
// a mid-hand rejoin: a fresh mirror loaded from a view after a few moves matches too
{
  const rng = mkRng(77), H = new E.Game(E.makeRules(), rng); H.deal();
  for (let i = 0; i < 9 && !H.done; i++) { const s = H.turn, L = H.legal(s); if (H.canPass(s) && i % 3 === 2) H.pass(s); else H.play(s, L[0].cards); }
  [0, 1, 2, 3].forEach(v => { const g = new E.Game(H.R, rng); g.loadView(JSON.parse(JSON.stringify(H.viewFor(v)))); ok(same(g.viewFor(0), H.viewFor(v)), 'rejoin view survives JSON for seat ' + v); ok(g.turn === (H.turn - v + 4) % 4, 'rejoin turn'); });
}
// a mirror refuses to remove a card nobody could hold
{
  const H = new E.Game(E.makeRules(), mkRng(5)); H.deal(); const g = new E.Game(H.R, mkRng(5)); g.loadView(H.viewFor(1));
  let threw = false; try { g.play(0, [g.hands[0][0], g.hands[0][0]], true); } catch (e) { threw = true; } ok(threw, 'duplicate card rejected even when trusted');
}
console.log(bad ? bad + ' FAILED of ' + n : 'bt_mp: ' + n + ' checks OK');
process.exit(bad ? 1 : 0);
