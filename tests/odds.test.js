require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js');
const { parseHand } = PM.cards, O = PM.odds; let fail = 0;
const near = (a, b, t, m) => { if (Math.abs(a - b) > t) { fail++; console.log('FAIL', m, a, b); } else console.log('ok  ', m, a.toFixed(4)); };
(async () => {
  // AA vs KK ~ 81.9% ; AKs vs QQ ~ 46%; known river exactness
  near(O.equityMC(parseHand('Ah Ad'), [], 1, 60000, null).eq, 0.853, 0.01, 'AA vs random');
  const r = await O.exactHU(parseHand('Ah Kh'), parseHand('Qh Jh 2c'), null);
  console.log('AhKh on QhJh2c vs random exact', r.eq.toFixed(4), r.total);
  const r2 = await O.exactHU(parseHand('Ah Ad'), parseHand('Kc 7d 2s 9h 4c'), null); near(r2.eq, 0.9, 0.12, 'river AA'); 
  const o = O.outs(parseHand('Ah Kh'), parseHand('Qh Jh 2c')); console.log('outs', o.count);
  { const chk = (h, b, n, m) => { const r = O.outs(parseHand(h), parseHand(b)); if (r.count !== n) { console.log('FAIL outs', m, 'got', r.count, 'want', n); fail++; } };
    chk('Ah Kd', 'Qc 7s 2d', 6, 'AK on Q72 rainbow = 3 aces + 3 kings');
    chk('Ah Kh', 'Qh Jh 2c', 18, 'AhKh on QhJh2c = 9 flush + 3 tens + 3 aces + 3 kings (heart A/K counted in flush)');
    chk('9h 9d', '2c 7s Kd', 2, 'underpair: only the 2 nines (a set) are outs; a card that merely pairs the board is not');
    chk('Ah Kd', '9c 9s 2d', 6, 'overcards on a paired board: 3 aces + 3 kings');
    chk('Ah Kd', '7c 7s 2d', 6, 'paired board: the other two sevens do not count'); }
  { const L = (h, b) => O.handLabel(parseHand(h), parseHand(b)), eq = (got, want, m) => { if (got !== want) { console.log('FAIL label', m, 'got', got, 'want', want); fail++; } };
    eq(L('Ah Jh', '2s 2c 7d 7s 6d'), 'Ace-high (board has two pair)', 'ace-high on a double-paired board');
    eq(L('7h 7c', '2s 2c 7d 9s Kd'), 'Full House, Sevens full of Twos', 'full house');
    eq(L('Ah Kd', '2s 3c 4d 5s 6d'), 'Playing the board', 'the board is the best five');
    eq(L('Kh Qh', 'Kd 7c 2s'), 'a Pair of Kings', 'a real pair');
    eq(L('Ah 9d', 'Ks Kc 4d'), 'Ace-high (board has a pair)', 'ace-high on a paired flop');
    eq(L('3h 3d', '7s 7c 2d 2h Kc'), 'Two Pair, Sevens and Threes', 'pocket pair under the board pairs');
    eq(L('Ah 5d', '9c 6s 2d'), 'Ace-high', 'no pair on an unpaired board is just ace-high');
    eq(O.handLabel(parseHand('Ah Kd'), []), null, 'no board, no label'); }
  const d = await O.handTypeDist(parseHand('Ah Kh'), parseHand('Qh Jh 2c')); console.log(d.p.map(x => (x * 100).toFixed(1)).join(' '));
  console.log(fail ? 'FAILED' : 'odds OK'); process.exit(fail ? 1 : 0);
})();
