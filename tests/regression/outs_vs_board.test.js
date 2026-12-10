/* PM.odds.outs: a card that gives you a straight/flush/boat/quads HIGHER than the one the board makes on its own is an out
   (it was dropped because the card also gives the board that category), and the usual counts stay right. */
require('../../js/core.js'); require('../../js/preflop.js'); require('../../js/odds.js');
const O = PM.odds, P = PM.cards.parseHand, S = PM.cards.str; let bad = 0;
const check = (hole, board, want, why) => { const o = O.outs(P(hole), P(board)), got = o.list.map(S).sort().join(' '), w = want.split(' ').filter(Boolean).sort().join(' '); if (got !== w) { bad++; console.log('FAIL', why, '\n   hole', hole, 'board', board, '\n   got ', got, '\n   want', w); } else console.log('ok  ', why); };
// the board is 5-6-7-8: a 4 or a 9 gives the BOARD a straight. With T in hand the 9 makes T-high (beats the board's 9-high); the 4 only gives everybody the 4-8 straight.
check('Tc 2d', '5s 6h 7d 8c', 'Td Th Ts 2c 2h 2s 9c 9d 9h 9s', 'T-high straight over the board straight: all four 9s count (plus pairing the 2 or the T)');
// hero 8 on 3-5-6-7: the 4 gives hero 4-8 (beats the board's 3-7), the 9 gives hero 5-9
check('8d Ks', '5h 3d 6c 7h', '8c 8h 8s Kc Kd Kh 4c 4d 4h 4s 9c 9d 9h 9s', '4s and 9s both make hero a straight that beats the board');
// unchanged behaviour
check('Ah Kd', '9c 8d 2s', 'Ac Ad As Kc Kh Ks', 'two overcards: 6 outs');
check('9h 9d', '2c 7s Kd', '9c 9s', 'underpair: only the two nines');
check('Ah Kd', '7c 7s 2d', 'Ac Ad As Kc Kh Ks', 'paired board: the other two sevens do not count');
console.log(bad ? 'outs_vs_board FAILED' : 'outs_vs_board OK'); process.exit(bad ? 1 : 0);
