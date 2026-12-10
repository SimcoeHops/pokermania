/* PM.eval vs an independent reference evaluator: ordering, ties, categories and describe() text on random and rank-biased 5/6/7-card hands. */
require('../../js/core.js');
const { best, cmp } = require('./refeval.js');
const E = PM.eval, R = PM.rng; let bad = 0;
const fail = (...a) => { bad++; if (bad < 15) console.log('FAIL', ...a); };
const N = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];
const P = ['Twos', 'Threes', 'Fours', 'Fives', 'Sixes', 'Sevens', 'Eights', 'Nines', 'Tens', 'Jacks', 'Queens', 'Kings', 'Aces'];
function refDescribe(v) {
  const [cat, a, b] = v;
  return [N[a] + '-high', 'a Pair of ' + P[a], 'Two Pair, ' + P[a] + ' and ' + P[b], 'Three ' + P[a], N[a] + '-high Straight' + (a === 12 ? ' (Broadway)' : ''),
    N[a] + '-high Flush', 'Full House, ' + P[a] + ' full of ' + P[b], 'Four ' + P[a], a === 12 ? 'Royal Flush' : N[a] + '-high Straight Flush'][cat];
}
function biased(nc) { // few ranks / few suits so straights, flushes, boats and quads are common
  const k = 3 + R.randInt(5), mode = R.randInt(3), ranks = new Set();
  while (ranks.size < k) ranks.add(mode === 0 ? R.randInt(13) : mode === 1 ? [12, 0, 1, 2, 3, 4, 5, 6][R.randInt(8)] : 5 + R.randInt(8));
  const ns = 1 + R.randInt(4), pool = [];
  for (const r of ranks) for (let s = 0; s < ns + R.randInt(2); s++) pool.push(r * 4 + (s % 4));
  const u = [...new Set(pool)]; if (u.length < nc) return biased(nc);
  return R.shuffle(u).slice(0, nc);
}
const hands = [], m1 = new Map(), m2 = new Map(); const cats = new Array(9).fill(0);
for (let t = 0; t < 120000; t++) {
  const nc = 5 + R.randInt(3), d = t % 2 ? biased(nc) : R.shuffle(PM.cards.newDeck()).slice(0, nc);
  const sc = E.evalCards(d), rv = best(d), key = rv.join(','); cats[rv[0]]++;
  if ((sc >> 20) !== rv[0]) fail('category', d, sc >> 20, rv);
  if (m1.has(sc) && m1.get(sc) !== key) fail('one score, two reference ranks', d); if (m2.has(key) && m2.get(key) !== sc) fail('one reference rank, two scores', d);
  m1.set(sc, key); m2.set(key, sc);
  if (E.describe(sc) !== refDescribe(rv)) fail('describe', d, E.describe(sc), refDescribe(rv));
  hands.push([sc, rv]);
}
for (let t = 0; t < 300000; t++) { const a = hands[R.randInt(hands.length)], b = hands[R.randInt(hands.length)]; if (Math.sign(a[0] - b[0]) !== Math.sign(cmp(a[1], b[1]))) fail('ordering', a, b); }
const S = s => E.evalCards(PM.cards.parseHand(s)), D = s => E.describe(S(s));
[['As 2d 3h 4c 5s', 'Five-high Straight'], ['As Kd Qh Jc Ts', 'Ace-high Straight (Broadway)'], ['Ks Kd 7h 7c 2s', 'Two Pair, Kings and Sevens'],
 ['7s 7d 7h 2c 2s', 'Full House, Sevens full of Twos'], ['As 2s 3s 4s 5s', 'Five-high Straight Flush'], ['As Ks Qs Js Ts', 'Royal Flush'],
 ['As 2d 3h 4c 5s Kd Kh', 'Five-high Straight'], ['As 2d 3h 4c 5s 6d Kh', 'Six-high Straight'], ['2s 3s 4s 5s 6s As Ad', 'Six-high Straight Flush'],
 ['Ac Ad Ah Kc Kd Ks 2d', 'Full House, Aces full of Kings'], ['Ac Ad Kc Kd Qc Qd 2s', 'Two Pair, Aces and Kings'], ['9c 9d 9h 9s Ac Ad Ah', 'Four Nines']
].forEach(([h, w]) => { if (D(h) !== w) fail('describe text', h, D(h), 'want', w); });
if (!(S('2s 3s 4s 5s 6s 7h 8h') > S('As Ks Qs Js 9s 8h 2d'))) fail('straight flush must beat a higher flush');
if (!(S('As Ad Ac Ks Kd 2c 3d') > S('Ks Kd Kc As Ad 2c 3d'))) fail('aces full beats kings full');
if (!(S('Ah Ad Qc Jd 8s 3c 2h') < S('Ah Ad Qc Jd 9s 3c 2h'))) fail('kicker (5th card) must matter');
if (S('Ah Kd Qc Jd 9s 3c 2h') !== S('Ah Kc Qd Jc 9d 4c 2s')) fail('same 5 best ranks different suits must tie');
console.log('eval reference: hands', hands.length, 'category counts', cats.join(','), bad ? 'FAILED' : 'OK'); process.exit(bad ? 1 : 0);
