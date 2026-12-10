/* The bluff-catcher guard must never tell you to fold a hand nobody can beat.
   Repro: 2s 3d on Ac Kd Qs Jh Th (the board IS a Broadway straight; the best any opponent can have is the same straight) facing a pot-sized river bet
   showed "Fold (bluff-catcher)", because playing the board counted as "nothing". */
require('../../js/core.js'); require('../../js/preflop.js'); require('../../js/odds.js'); require('../../js/coach_rules.js');
const CR = PM.coachRules, P = PM.cards.parseHand; let bad = 0;
const t = (hole, board, want, why) => { const got = CR.bluffCatch({ street: 'river', hole: P(hole), board: P(board), toCall: 40, callPot: 80, outs: null }); if (got !== want) { bad++; console.log('FAIL', why, 'got', got, 'want', want); } else console.log('ok  ', why); };
t('2s 3d', 'Ac Kd Qs Jh Th', false, 'Broadway on the board is the nuts: calling can never lose');
t('2s 3d', 'Ah Kh Qh Jh Th', false, 'a royal flush on the board is unbeatable');
t('2s 3d', 'Td Js Qc Kh Ad', false, 'same Broadway board, different suits');
// still a bluff-catcher when someone CAN beat the board
t('2c 2d', '5s 6h 7d 8c 9h', true, 'a 9-high straight on the board loses to a T or a 4: still a bluff-catcher');
t('Ah 9d', 'Ac Kd Qs 3h 2h', true, 'unrelated: ace-high style nothing hand vs big river bet');
t('Ah Jh', '2s 2c 7d 7s 6d', true, 'the known problem spot: A-J on 2-2-7-7-6 vs a big river bet');
console.log(bad ? 'bluffcatch_nuts FAILED' : 'bluffcatch_nuts OK'); process.exit(bad ? 1 : 0);
