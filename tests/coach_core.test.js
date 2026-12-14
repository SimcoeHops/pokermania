global.window = global; ['core', 'preflop', 'odds', 'coach_rules', 'coach_core'].forEach(f => require('../js/' + f + '.js')); const PM = global.PM;
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const C = (r, s) => r * 4 + s;   // rank 0='2'..12='A', suit 0..3
const CC = PM.coachCore, pct = (v, d) => (v * 100).toFixed(d || 0) + '%', fmt = n => '$' + n;
const mkCtx = (info, hole, board, an, extra) => {
  const nOpp = info.opponents.length, pot = info.callPot;
  return Object.assign({ street: info.street, bb: 2, pot, toCall: info.toCall, nOpp, spr: 10, stack: 400, canRaise: true, currentBet: info.currentBet || info.toCall, maxTo: 400, inPos: true, initiative: false, villainChecked: false,
    eq: an, barrels: an.barrels, outs: 0, tier: PM.coachRules.madeTier(hole, board), tex: PM.odds.texture(board), clampTo: v => Math.round(Math.max(2, Math.min(400, v))), fmt, pct,
    valueSize: () => PM.coachRules.valueSize({ hole, board, pot, bb: 2, maxBet: 400, w: 0.5 }) }, extra || {});
};
// 1) the screenshot: A2o on A-K-10, four opponents, two of them checked -> must not say "unlikely to be ahead"
{
  const hole = [C(12, 2), C(0, 3)], board = [C(12, 1), C(11, 0), C(8, 1)];
  const log = [{ seat: 1, street: 'flop', type: 'check', pot: 25 }, { seat: 2, street: 'flop', type: 'check', pot: 25 }];
  const info = { street: 'flop', toCall: 0, callPot: 25, preflopAggressor: -1, raisesPreflop: 0, log, opponents: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }] };
  const an = CC.analyze(info, hole, board, { sims: 3000 }), rec = CC.decide(mkCtx(info, hole, board, an));
  console.log('   A2o/AK10 4-way: range', pct(an.range), 'call', pct(an.call), '->', rec.head, '|', rec.plain);
  ok(an.range > 0.2 && !/unlikely to be ahead/.test(rec.plain), 'multiway top pair is judged against a fair share, not "unlikely to be ahead"');
}
// 2) river, tight preflop raiser bets flop, turn and jams river; hero has second pair
{
  const hole = [C(11, 3), C(10, 1)], board = [C(11, 0), C(5, 1), C(0, 2), C(7, 3), C(2, 0)];   // K Q on K 7 2 9 4
  const mk = (type, st, amt, pot, isBet) => ({ seat: 1, street: st, type, amount: amt, pot, isBet });
  const log = [mk('raise', 'flop', 20, 30, true), mk('raise', 'turn', 50, 70, true), mk('raise', 'river', 140, 170, true)];
  const info = { street: 'river', toCall: 140, callPot: 450, preflopAggressor: 1, raisesPreflop: 1, log, opponents: [{ id: 1 }] };
  const an = CC.analyze(info, hole, board, { sims: 4000 }), rec = CC.decide(mkCtx(info, hole, board, an));
  console.log('   river three-barrel: bet-range eq', pct(an.bet), 'need', pct(140 / 450), '->', rec.head);
  ok(an.bet < 0.45 && rec.action === 'fold', 'three barrels from the preflop raiser: top pair-ish hands are folded');
  const info2 = Object.assign({}, info, { log: [mk('raise', 'river', 60, 170, true)], toCall: 60, callPot: 230 }), an2 = CC.analyze(info2, hole, board, { sims: 4000 });
  console.log('   one river bet only: eq', pct(an2.bet), 'need', pct(60 / 230));
  ok(an2.bet > an.bet, 'a single river bet leaves a wider range than three barrels');
}
// 3) check removes the top of a range
{
  const hole = [C(9, 0), C(9, 1)], board = [C(12, 2), C(5, 1), C(0, 3)];
  const base = { street: 'flop', toCall: 0, callPot: 20, preflopAggressor: -1, raisesPreflop: 0, opponents: [{ id: 1 }] };
  const a = CC.analyze(Object.assign({ log: [] }, base), hole, board, { sims: 3000 }), b = CC.analyze(Object.assign({ log: [{ seat: 1, street: 'flop', type: 'check', pot: 20 }] }, base), hole, board, { sims: 3000 });
  console.log('   TT on A72: unknown', pct(a.range), 'after villain checks', pct(b.range));
  ok(b.range > a.range, 'a check lowers what the opponent can have, so your equity goes up');
}
// 4) set on a dry flop facing a bet: never folds
{
  const hole = [C(7, 0), C(7, 1)], board = [C(7, 2), C(11, 1), C(1, 3)];
  const info = { street: 'flop', toCall: 20, callPot: 60, preflopAggressor: 1, raisesPreflop: 1, log: [{ seat: 1, street: 'flop', type: 'raise', amount: 20, pot: 40, isBet: true }], opponents: [{ id: 1 }] };
  const an = CC.analyze(info, hole, board, { sims: 3000 }), rec = CC.decide(mkCtx(info, hole, board, an));
  console.log('   set facing a bet ->', rec.head);
  ok(rec.action !== 'fold', 'a set facing a flop bet is not folded');
}
// 5) pure air, big river bet: fold
{
  const hole = [C(1, 0), C(2, 1)], board = [C(12, 2), C(10, 1), C(6, 3), C(8, 0), C(11, 2)];
  const info = { street: 'river', toCall: 90, callPot: 190, preflopAggressor: 1, raisesPreflop: 1, log: [{ seat: 1, street: 'river', type: 'raise', amount: 90, pot: 100, isBet: true }], opponents: [{ id: 1 }] };
  const an = CC.analyze(info, hole, board, { sims: 3000 }), rec = CC.decide(mkCtx(info, hole, board, an));
  console.log('   air vs river bet ->', rec.head);
  ok(rec.action === 'fold', 'a missed hand facing a big river bet folds');
}
// 6) heads-up, checked to, top pair good kicker: bets for value
{
  const hole = [C(12, 0), C(11, 1)], board = [C(12, 2), C(5, 1), C(0, 3)];
  const info = { street: 'flop', toCall: 0, callPot: 20, preflopAggressor: 0, raisesPreflop: 1, log: [{ seat: 1, street: 'flop', type: 'check', pot: 20 }], opponents: [{ id: 1 }] };
  const an = CC.analyze(info, hole, board, { sims: 3000 }), rec = CC.decide(mkCtx(info, hole, board, an, { initiative: true, villainChecked: true }));
  console.log('   AK on A72 checked to ->', rec.head);
  ok(rec.action === 'bet' || rec.action === 'raise', 'top pair top kicker heads-up bets when checked to');
}
// 7) the four-way spot never calls multiway air a value bet
{
  const hole = [C(1, 0), C(2, 1)], board = [C(12, 2), C(10, 1), C(6, 3)];
  const info = { street: 'flop', toCall: 0, callPot: 25, preflopAggressor: -1, raisesPreflop: 0, log: [], opponents: [{ id: 1 }, { id: 2 }, { id: 3 }] };
  const an = CC.analyze(info, hole, board, { sims: 2500 }), rec = CC.decide(mkCtx(info, hole, board, an));
  console.log('   air four-way unopened ->', rec.head);
  ok(rec.action === 'check', 'multiway air checks');
}
console.log(bad ? bad + ' FAILED' : 'coach_core OK'); process.exit(bad ? 1 : 0);
