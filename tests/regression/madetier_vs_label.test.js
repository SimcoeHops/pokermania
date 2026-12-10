/* coachRules.madeTier (drives the bluff-catcher guard) must agree with the hand name the player sees (odds.handLabel):
   - board QQ88K, hero K3: "Two Pair, Kings and Queens" is a real, better two pair, so it is not a 'nothing' hand
   - board KKQQ5, hero 33: the pocket pair is below both board pairs, you play the board, so it is 'nothing' */
require('../../js/core.js'); require('../../js/preflop.js'); require('../../js/odds.js'); require('../../js/coach_rules.js');
const CR = PM.coachRules, O = PM.odds, P = PM.cards.parseHand, R = PM.rng, S = PM.cards.str; let bad = 0;
const eq = (hole, board, want, why) => { const got = CR.madeTier(P(hole), P(board)); if (got !== want) { bad++; console.log('FAIL', why, '| got', got, 'want', want); } else console.log('ok  ', why); };
eq('Kd 3h', 'Qd 8d Qh 8c Ks', 'two-pair+', 'K3 on QQ88K: kings and queens beats the board two pair');
eq('3c 4h', '4s 2h Jh 2c Jd', 'two-pair+', '34 on 4-2-J-2-J: jacks and fours is your own two pair');
eq('3h 3s', '6c Ac 6d Kh Kc', 'nothing', '33 under a board of KK66: you play the board');
eq('4s 4h', 'Ah Ad Ks Kc', 'nothing', '44 under AAKK: you play the board');
eq('7h 7d', 'Kc Kd 5h 5s 2c', 'two-pair+', '77 between the board pairs makes kings and sevens');
let mism = 0; const seen = [];
for (let t = 0; t < 200000; t++) {
  const d = R.shuffle(PM.cards.newDeck()), hole = d.slice(0, 2), nb = 3 + R.randInt(3), board = d.slice(2, 2 + nb), lab = O.handLabel(hole, board), tier = CR.madeTier(hole, board);
  const labelSaysNothing = /^[A-Za-z]+-high$/.test(lab) || /Playing the board|\(board has/.test(lab);
  if (labelSaysNothing !== (tier === 'nothing')) { mism++; if (seen.length < 5) seen.push(hole.map(S).join(' ') + ' | ' + board.map(S).join(' ') + ' label "' + lab + '" tier ' + tier); }
}
if (mism) { bad++; console.log('FAIL madeTier and handLabel disagree on', mism, 'of 200000 random spots, e.g.\n  ' + seen.join('\n  ')); } else console.log('ok   madeTier agrees with handLabel on 200000 random spots');
console.log(bad ? 'madetier_vs_label FAILED' : 'madetier_vs_label OK'); process.exit(bad ? 1 : 0);
