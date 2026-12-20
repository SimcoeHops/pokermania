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
const greedy = (G, s) => { const L = G.legal(s); if (!L.length) return { pass: true }; L.sort((a, b) => G.table ? a.key - b.key : (a.n !== b.n ? b.n - a.n : a.key - b.key)); return { cards: L[0].cards }; };
for (const id of Object.keys(E.PRESETS)) for (let i = 0; i < 60; i++) play(E.presetRules(id), PERS);
for (let i = 0; i < 80; i++) play(E.makeRules({ bombs: true, guard: i % 2 === 0, pass: i % 3 ? 'lock' : 'free', suits: ['dchs', 'cshd'][i % 2], straights: i % 5 ? 'hk' : 'plain', flush: i % 4 ? 'rank' : 'suit' }), PERS);
let w = 0, N = 300; for (let i = 0; i < N; i++) if (play(E.presetRules('hk'), [PERS[0], 0, 0, 0], (G, s, p) => s === 0 ? AI.choose(G, s, p) : rand(G, s)) === 0) w++;
ok(w / N > 0.5, 'smart AI beats three random players more than half the time (' + (100 * w / N).toFixed(0) + '%)');
w = 0; for (let i = 0; i < N; i++) if (play(E.presetRules('hk'), [PERS[0], 0, 0, 0], (G, s, p) => s === 0 ? AI.choose(G, s, p) : greedy(G, s)) === 0) w++;
ok(w / N > 0.3, 'smart AI beats three greedy players more than a fair share (' + (100 * w / N).toFixed(0) + '%)');
{ // tactical: with 3d and 2s left, lead the unbeatable 2s and win
  const C = x => x.split(' ').map(E.parse), G = new E.Game(E.makeRules({ open: false, guard: false, bombs: false })); G.deal();
  G.hands = [C('3d 2s'), C('4d 5d 6d 7d 8d 9d 4c 5c 6c 7c'), C('4h 5h 6h 7h 8h 9h 4s 5s 6s 7s'), C('Jd Jc Jh Qd Qc Qh Kd Kc Kh Ad')]; G.played = []; G.turn = 0; G.table = null; G.openPending = false;
  for (let i = 0; i < 20; i++) ok(AI.choose(G, 0, { skill: 1, bold: 0.5, patience: 0.5 }).cards[0] === E.parse('2s'), 'AI takes the forced win with the unbeatable 2');
}
console.log(bad ? 'BIG TWO AI FAILED (' + bad + ' of ' + n + ')' : 'big two AI OK (' + n + ' checks)'); process.exit(bad ? 1 : 0);
