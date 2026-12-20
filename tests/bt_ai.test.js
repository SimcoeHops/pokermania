/* Big Two opponents: they must never make an illegal move, always finish games, think fast, and be genuinely better than random/greedy play. */
const BT = require('../bigtwo/js/engine.js'); require('../bigtwo/js/ai.js'); const E = BT.engine, AI = BT.ai;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const PERS = [{ skill: 0.95, bold: 0.5, patience: 0.5 }, { skill: 0.4, bold: 0.9, patience: 0.1 }, { skill: 0.7, bold: 0.1, patience: 0.9 }, { skill: 0.2, bold: 0.5, patience: 0.5 }];
function play(rules, pers, chooser) {
  const G = new E.Game(rules); G.deal(); let g = 0, worst = 0;
  while (!G.done) {
    if (++g > 800) { ok(false, 'AI game did not finish'); return -1; }
    const s = G.turn, t0 = Date.now(), mv = chooser ? chooser(G, s, pers[s]) : AI.choose(G, s, pers[s]); worst = Math.max(worst, Date.now() - t0);
    if (mv.pass) { ok(G.canPass(s), 'AI passed when it could not'); G.pass(s); } else { ok(!G.why(s, mv.cards), 'AI move is legal: ' + G.why(s, mv.cards)); G.play(s, mv.cards); }
  }
  ok(worst < 400, 'AI thinks fast enough (' + worst + 'ms)'); return G.winner;
}
const rand = (G, s) => { const L = G.legal(s); return (G.canPass(s) && (Math.random() < 0.35 || !L.length)) ? { pass: true } : { cards: L[Math.floor(Math.random() * L.length)].cards }; };
const greedy = (G, s) => { const L = G.legal(s); if (!L.length) return { pass: true }; L.sort((a, b) => G.table ? (a.cat - b.cat || a.key - b.key) : (a.n !== b.n ? b.n - a.n : a.key - b.key)); return { cards: L[0].cards }; };
for (const id of Object.keys(E.PRESETS)) for (let i = 0; i < 60; i++) play(E.presetRules(id), PERS);
for (let i = 0; i < 80; i++) play(E.makeRules({ bombs: true, guard: i % 2 === 0, pass: i % 3 ? 'lock' : 'free', suits: ['dchs', 'cshd'][i % 2], straights: i % 5 ? 'hk' : 'plain', flush: i % 4 ? 'rank' : 'suit' }), PERS);
let w = 0, N = 300; for (let i = 0; i < N; i++) if (play(E.presetRules('hk'), [PERS[0], 0, 0, 0], (G, s, p) => s === 0 ? AI.choose(G, s, p) : rand(G, s)) === 0) w++;
console.log('vs random', (100 * w / N).toFixed(0) + '%'); ok(w / N > 0.5, 'smart AI beats three random players more than half the time (' + (100 * w / N).toFixed(0) + '%)');
w = 0; for (let i = 0; i < N; i++) if (play(E.presetRules('hk'), [PERS[0], 0, 0, 0], (G, s, p) => s === 0 ? AI.choose(G, s, p) : greedy(G, s)) === 0) w++;
console.log('vs greedy', (100 * w / N).toFixed(0) + '%'); ok(w / N > 0.3, 'smart AI beats three greedy players more than a fair share (' + (100 * w / N).toFixed(0) + '%)');

/* seeded, seat-rotated benchmark: the same deals, with the bot in every seat, under every preset */
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mkRng = seed => { const r = mulberry(seed); return { rand: r, randInt: k => Math.floor(r() * k), shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; } }; };
function bench(preset, oppChooser, deals) {
  let wins = 0, games = 0, units = 0; const realRandom = Math.random;
  for (let i = 0; i < deals; i++) for (let k = 0; k < 4; k++) {
    const r = mkRng(7000 + i); Math.random = r.rand;   // the opponents' dice are seeded too
    const G = new E.Game(E.presetRules(preset), r); G.deal(); let g = 0, last = null;
    while (!G.done && ++g < 900) { const s = G.turn, mv = s === k ? AI.choose(G, s, PERS[0]) : oppChooser(G, s); last = mv.pass ? (G.pass(s), null) : G.play(s, mv.cards); }
    Math.random = realRandom; games++; if (G.winner === k) wins++; if (last && last.result) units += last.result.delta[k];
  }
  return { rate: wins / games, units: units / games, games };
}
for (const id of Object.keys(E.PRESETS)) {
  const vr = bench(id, rand, 40), vg = bench(id, greedy, 40);
  console.log(id.padEnd(3), 'vs random', (100 * vr.rate).toFixed(0) + '%', vr.units.toFixed(1) + 'u', ' vs greedy', (100 * vg.rate).toFixed(0) + '%', vg.units.toFixed(1) + 'u', '(' + vg.games + ' games each)');
  ok(vr.rate > 0.45, id + ': beats random players in every seat'); ok(vg.rate > 0.3, id + ': beats greedy players in every seat'); ok(vr.units > 0 && vg.units > -0.5, id + ': comes out ahead in settlement units');
}
{ // the worst hand to plan for: a whole suit (1,287 five-card plays)
  const C = x => x.split(' ').map(E.parse), G = new E.Game(E.makeRules({ bombs: true })); G.deal();
  G.hands = [C('3s 4s 5s 6s 7s 8s 9s Ts Js Qs Ks As 2s'), G.hands[1], G.hands[2], G.hands[3]]; G.turn = 0; G.table = null; G.openPending = false; G.played = [];
  const t0 = performance.now(); const mv = AI.choose(G, 0, PERS[0]); const ms = performance.now() - t0; ok(!G.why(0, mv.cards), 'legal play from a one-suit hand'); ok(ms < 250, 'one-suit hand decided in ' + ms.toFixed(0) + 'ms');
}
{ // tactical: with 3d and 2s left, lead the unbeatable 2s and win
  const C = x => x.split(' ').map(E.parse), G = new E.Game(E.makeRules({ open: false, guard: false, bombs: false })); G.deal();
  G.hands = [C('3d 2s'), C('4d 5d 6d 7d 8d 9d 4c 5c 6c 7c'), C('4h 5h 6h 7h 8h 9h 4s 5s 6s 7s'), C('Jd Jc Jh Qd Qc Qh Kd Kc Kh Ad')]; G.played = []; G.turn = 0; G.table = null; G.openPending = false;
  for (let i = 0; i < 20; i++) ok(AI.choose(G, 0, { skill: 1, bold: 0.5, patience: 0.5 }).cards[0] === E.parse('2s'), 'AI takes the forced win with the unbeatable 2');
}
console.log(bad ? 'BIG TWO AI FAILED (' + bad + ' of ' + n + ')' : 'big two AI OK (' + n + ' checks)'); process.exit(bad ? 1 : 0);
