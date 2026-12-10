/* the coach's plain-English insights: sets vs trips, bluff break-even, range wording, and how often each idea is taught */
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/coach_rules.js'); require('../js/coach_insight.js');
const { parseHand: P } = PM.cards, CI = PM.coachInsight, R = PM.coachRules, O = PM.odds; let fail = 0;
const eq = (got, want, m) => { if (got !== want) { fail++; console.log('FAIL', m, 'got', got, 'want', want); } else console.log('ok  ', m); };
const near = (got, want, m) => eq(Math.abs(got - want) < 0.005, true, m + ' (' + got.toFixed(3) + ')');

/* sets vs trips */
eq(CI.setOrTrips(P('9h 9d'), P('9c 7s 2d')), 'set', 'pocket pair + one on the board is a set');
eq(CI.setOrTrips(P('Ah 9d'), P('9c 9s 2d')), 'trips', 'one card + a pair on the board is trips');
eq(CI.setOrTrips(P('Ah Kd'), P('9c 9s 9d')), null, 'trips on the board are not yours');
eq(CI.setOrTrips(P('9h 9d'), P('9c 9s 2d')), null, 'four of a kind is not a set');
eq(CI.setOrTrips(P('9h 2d'), P('9c 9s 2c')), null, 'a full house is not trips');
eq(CI.setOrTrips(P('9h 9d'), P('Ac 7s 2d')), null, 'an overpair is not a set');
eq(O.handLabel(P('9h 9d'), P('9c 7s 2d')), 'Set of Nines', 'label says set');
eq(O.handLabel(P('Ah 9d'), P('9c 9s 2d')), 'Trips, Nines', 'label says trips');
eq(O.handLabel(P('Ah Kd'), P('9c 9s 9d')), 'Ace-high (board has trips)', 'board trips unchanged');

/* how often must a bluff work? bet / (pot + bet) with nothing, less with outs */
near(CI.bluffNeed(10, 6, 0), 6 / 16, '$6 into $10 needs 38%');
near(CI.bluffNeed(100, 100, 0), 0.5, 'pot-sized bet needs 50%');
near(CI.bluffNeed(10, 5, 0), 1 / 3, 'half-pot bet needs a third');
eq(CI.bluffNeed(10, 6, 0.5) < CI.bluffNeed(10, 6, 0.2), true, 'more equity when called lowers the folds needed');
eq(CI.bluffNeed(10, 6, 0.9), 0, 'a hand that wins anyway needs no folds');
eq(/38%/.test(CI.bluffLine({ pot: 10, bet: 6, outs: 0, street: 'flop', nOpp: 1 })), true, 'line quotes 38%');
eq(/must all fold/.test(CI.bluffLine({ pot: 10, bet: 6, outs: 0, street: 'flop', nOpp: 3 })), true, 'multiway line warns they must all fold');
eq(/outs lower/.test(CI.bluffLine({ pot: 10, bet: 6, outs: 9, street: 'flop', nOpp: 1 })), true, 'draw line mentions outs');

/* range wording */
eq(/1 in 8/.test(CI.theirHands({ w: 0.125, nOpp: 1 })), true, '12% is about 1 in 8');
eq(/premium/.test(CI.theirHands({ w: 0.05, nOpp: 1 })), true, 'a tight range is premium');
eq(/almost any/.test(CI.theirHands({ w: 0.9, nOpp: 1 })), true, 'a wide range is almost anything');
eq(/Nobody/.test(CI.theirHands({ unopened: true, w: 0.7, nOpp: 3 })), true, 'unopened pot: nothing to read yet');
eq(/Someone/.test(CI.theirHands({ w: 0.25, nOpp: 3 })), true, 'multiway wording');

/* odds line */
eq(CI.yourOdds({ toCall: 10, eq: 0.4, need: 0.3, street: 'flop' }).good, true, 'odds good when equity beats price');
eq(CI.yourOdds({ toCall: 10, eq: 0.2, need: 0.3, street: 'flop' }).good, false, 'odds bad when it does not');

/* one a-ha per decision, in priority order */
const base = { street: 'flop', toCall: 20, nOpp: 1, effBB: 50, tier: 'nothing', board: P('9c 7s 2d') };
eq((CI.pick(Object.assign({}, base, { hole: P('9h 9d') })) || {}).id, 'set', 'a set gets the set idea');
eq((CI.pick(Object.assign({}, base, { hole: P('Ah 9d'), board: P('9c 9s 2d') })) || {}).id, 'trips', 'trips get the trips idea');
eq((CI.pick(Object.assign({}, base, { hole: P('Ah Kd'), head: 'Fold (bluff-catcher)', bluffCatch: true, nOpp: 3 })) || {}).id, 'multiway', 'multiway bluff-catcher fold explains why');
eq(CI.pick(Object.assign({}, base, { hole: P('Ah Kd'), head: 'Fold (bluff-catcher)', bluffCatch: true, nOpp: 1 })), null, 'heads-up bluff-catcher: nothing extra to say');
eq((CI.pick(Object.assign({}, base, { hole: P('Ah Kd'), board: P('Ks 7c 2d'), tier: 'one-pair', effBB: 200 })) || {}).id, 'deep', 'one pair, very deep, facing a bet: the deep-stack idea');
eq(CI.pick(Object.assign({}, base, { hole: P('Ah Kd'), board: P('Ks 7c 2d'), tier: 'one-pair', effBB: 60 })), null, 'normal depth: no deep-stack idea');
eq((CI.pick(Object.assign({}, base, { hole: P('Ah 5h'), toCall: 0, head: 'Semi-bluff or check', board: P('9h 7h 2d'), bluff: { pot: 10, bet: 6, outs: 9 } })) || {}).id, 'bluffneed', 'semi-bluff gets the break-even math');

/* each idea is taught a few times, then left alone; a redraw of the same decision does not use one up */
CI.resetTaught();
eq(CI.teach('set', 'h1:flop'), true, 'first showing'); eq(CI.teach('set', 'h1:flop'), true, 'redraw of the same decision');
eq(CI.teach('set', 'h2:flop'), true, 'second'); eq(CI.teach('set', 'h3:flop'), true, 'third');
eq(CI.teach('set', 'h4:flop'), false, 'fourth is skipped'); eq(CI.teach('trips', 'h4:flop'), true, 'other ideas are counted separately');

/* the bluff-catcher guard is stricter in crowded pots */
const BC = (street, h, b, toCall, callPot, nOpp) => R.bluffCatch({ street, hole: P(h), board: P(b), toCall, callPot, nOpp, outs: street === 'turn' ? O.outs(P(h), P(b)) : null });
eq(BC('river', 'Ah Jh', '2s 5c 7d 9s Kd', 40, 160, 1), false, 'heads-up: a 1/3-pot river bet is not a bluff-catcher fold with ace-high');
eq(BC('river', 'Ah Jh', '2s 5c 7d 9s Kd', 40, 160, 3), true, 'three opponents: the same bet is a fold');
eq(BC('river', 'Kh 3d', 'Ks 7c 2d 9h 4c', 50, 150, 1), false, 'heads-up: top pair vs a half-pot river bet is a call');
eq(BC('river', 'Kh 3d', 'Ks 7c 2d 9h 4c', 50, 150, 3), true, 'multiway: top pair vs a half-pot river bet folds');
eq(CI.move('Fold (bluff-catcher)', {}), 'Fold. A big bet like this is rarely a bluff.', 'move: verb, then why');
eq(CI.move('Call', { street: 'flop' }), 'Call. The price is right.', 'move: call');
console.log(fail ? 'FAILED ' + fail : 'coach_insight OK'); process.exit(fail ? 1 : 0);
