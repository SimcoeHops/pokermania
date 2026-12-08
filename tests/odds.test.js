require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js');
const { parseHand } = PM.cards, O = PM.odds; let fail = 0;
const near = (a, b, t, m) => { if (Math.abs(a - b) > t) { fail++; console.log('FAIL', m, a, b); } else console.log('ok  ', m, a.toFixed(4)); };
(async () => {
  // AA vs KK ~ 81.9% ; AKs vs QQ ~ 46%; known river exactness
  near(O.equityMC(parseHand('Ah Ad'), [], 1, 60000, null).eq, 0.853, 0.01, 'AA vs random');
  const r = await O.exactHU(parseHand('Ah Kh'), parseHand('Qh Jh 2c'), null);
  console.log('AhKh on QhJh2c vs random exact', r.eq.toFixed(4), r.total);
  const r2 = await O.exactHU(parseHand('Ah Ad'), parseHand('Kc 7d 2s 9h 4c'), null); near(r2.eq, 0.9, 0.12, 'river AA'); 
  const o = O.outs(parseHand('Ah Kh'), parseHand('Qh Jh 2c')); console.log('outs', o.count, '(expect 9 flush + 3 T/?: 15ish)');
  const d = await O.handTypeDist(parseHand('Ah Kh'), parseHand('Qh Jh 2c')); console.log(d.p.map(x => (x * 100).toFixed(1)).join(' '));
  console.log(fail ? 'FAILED' : 'odds OK'); process.exit(fail ? 1 : 0);
})();
