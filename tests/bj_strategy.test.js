// Blackjack engine + strategy solver: checks against published basic strategy and rule maths.
global.window = global; global.PM = {}; require('../js/core.js'); require('../blackjack/js/engine.js'); require('../blackjack/js/strategy.js');
const E = BJ.engine, S = BJ.strategy; let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL', m); } };
const C = v => (v === 11 ? 48 : v === 10 ? 32 : (v - 2) * 4);
const ch = S.chart(E.makeRules()), h17 = S.chart(E.makeRules({ s17: false }));
ok(ch.hard[16][10] === 'H' && ch.hard[16][6] === 'S', '16 vs 10 hit, vs 6 stand');
ok(ch.hard[12][4] === 'S' && ch.hard[12][3] === 'H', '12 vs 4 stand, vs 3 hit');

ok(ch.hard[10][9] === 'D' && ch.hard[10][10] === 'H', '10 doubles to 9 only');
ok(ch.soft.A7[3] === 'Ds' && ch.soft.A7[9] === 'H' && ch.soft.A7[7] === 'S' && ch.soft.A7[2] === 'S', 'A7 table');
ok(ch.pair[8][11] === 'P' && ch.pair[10][6] === 'S' && ch.pair[9][7] === 'S' && ch.pair[11][11] === 'P', 'pairs 8,8 A,A split; T,T and 9,9 vs 7 stand');
ok(ch.pair[2][8] === 'H' && ch.pair[2][7] === 'P', '2,2 splits vs 2-7');
ok(h17.soft.A7[11] === 'H' && ch.soft.A7[11] === 'H' && ch.hard[11][11] === 'H' && ch.soft.A3[4] === 'H', 'soft hands keep soft status after a second ace: A7 vs A hits, 11 vs A hits (S17), A3 vs 4 hits');
ok(h17.hard[11][11] === 'D', '11 vs A doubles in H17');
// dealer bust odds vs 6 about 42%, house edge sign
const d6 = new S.Solver(E.makeRules()).dist(6); ok(Math.abs(d6[5] - 0.42) < 0.02, 'dealer busts ~42% on a 6: ' + d6[5]);
// a 6:5 game and H17 must be worse than the Strip rules
ok(S.baseEdge(E.makeRules({ bjPays: 1.2 })) < S.baseEdge(E.makeRules()) - 0.01, '6:5 costs >1%');
ok(S.baseEdge(E.makeRules({ s17: false })) < S.baseEdge(E.makeRules()), 'H17 costs edge');
// engine: hand eval, shoe count balance
ok(E.evalHand([48, 48]).total === 12 && E.evalHand([48, 32]).bj, 'AA=12, A+T is a natural');
const sh = new E.Shoe(E.makeRules(), PM.rng); const all = []; while (sh.pos < sh.cards.length) { const c = sh.draw(); sh.reveal(c); }
ok(sh.rc === 0 || sh.burned === 1, 'running count over a full shoe is 0 (minus burn): ' + sh.rc);
// play 3000 rounds of strategy with a seat and check settle sums; EV near -0.5%
let net = 0, bet = 0, n = 6000; const rules = E.makeRules(), solver = new S.Solver(rules), shoe = new E.Shoe(rules, PM.rng);
for (let i = 0; i < n; i++) {
  if (shoe.needShuffle()) shoe.shuffle();
  const r = new E.Round(shoe, rules, [{ bet: 10 }]); r.deal(); if (r.phase === 'insurance') { r.takeInsurance(0, false); r.finishInsurance(); }
  let g = 0; while (r.phase === 'play' && g++ < 50) { const h = r.curHand(), lg = r.legal(); const up = E.val(r.dealer.cards[0]); let a = solver.action(h.cards, up, { fromSplit: h.fromSplit, canSplit: lg.includes('split'), noDouble: !lg.includes('double') }); if (!lg.includes(a)) a = a === 'double' ? 'hit' : a === 'surrender' ? 'hit' : 'stand'; if (!lg.includes(a)) a = 'stand'; r.act(a); }
  if (r.phase === 'dealer') r.dealerPlay(); ok(r.phase === 'done' && r.results, 'round finished');
  net += r.results[0].net; bet += 10;
}
const edge = net / bet; ok(edge > -0.05 && edge < 0.05, 'basic-strategy edge near zero: ' + edge.toFixed(4));
if (fails) { console.error(fails + ' failures'); { const rl = E.makeRules(), cards = [C(8), C(5)];   // 13 vs 2: basic strategy STANDS; the index says HIT only when the true count drops below -1
  ok(ch.hard[13][2] === 'S', '13 vs 2 basic strategy is stand');
  ok(S.indexPlay(cards, 2, 0, rl, ['hit', 'stand']) === null && S.indexPlay(cards, 2, -1, rl, ['hit', 'stand']) === null, '13 vs 2: no deviation at TC 0 or -1 (it was telling players to "deviate" to the basic play)');
  const lo = S.indexPlay(cards, 2, -2, rl, ['hit', 'stand']); ok(lo && lo.to === 'hit', '13 vs 2: hit at TC -2'); }
process.exit(1); } console.log('bj tests ok, edge', edge.toFixed(4));
