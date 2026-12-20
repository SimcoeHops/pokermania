/* Big Two: an independently written reference (brute force, written from the rule text and sharing no code with the engine) must agree with the engine
   on what every subset of a hand is, on every legal combination, and on which of two plays wins. */
const BT = require('../bigtwo/js/engine.js'), E = BT.engine;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; if (bad < 25) console.log('FAIL', m); } };
let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/* ---- the reference ---- */
const rankOf = c => c >> 2;                                   // 0..12 = 3 4 5 6 7 8 9 T J Q K A 2
const SUITCH = 'cdhs';
function ref(cards, R) {
  const sv = c => R.suits.indexOf(SUITCH[c & 3]);             // suit strength from the rule's own suit string
  const m = cards.length; if (m < 1 || m > 5 || new Set(cards).size !== m) return null;
  const byRank = cards.slice().sort((a, b) => rankOf(a) - rankOf(b) || sv(a) - sv(b)), rk = byRank.map(rankOf);
  const top = byRank[m - 1];
  if (m <= 3) { if (rk.some(r => r !== rk[0])) return null; return { n: m, kind: ['single', 'pair', 'triple'][m - 1], cat: 0, cmp: [rk[0], sv(top)] }; }
  if (m === 4) { if (!R.bombs || rk.some(r => r !== rk[0])) return null; return { n: 4, kind: 'bomb', cat: 9, cmp: [rk[0]] }; }
  const sameSuit = cards.every(c => (c & 3) === (cards[0] & 3));
  const counts = {}; rk.forEach(r => { counts[r] = (counts[r] || 0) + 1; });
  const shape = Object.values(counts).sort().join('');
  let st = null;   // straight: strength value and the card whose suit breaks ties
  if (shape === '11111') {
    const uniq = rk.every((r, i) => i === 0 || r === rk[i - 1] + 1);
    if (uniq && rk[4] <= 11) st = { v: rk[4], tie: top };                                              // ordinary windows, never through the 2
    else if (R.straights === 'hk') {
      const set = new Set(rk), has = r => set.has(r);
      if (has(11) && has(12) && has(0) && has(1) && has(2)) st = { v: 12, tie: byRank.find(c => rankOf(c) === 2) };   // A 2 3 4 5, the 5 decides
      else if (has(12) && has(0) && has(1) && has(2) && has(3)) st = { v: 13, tie: byRank.find(c => rankOf(c) === 3) }; // 2 3 4 5 6, the 6 decides
    }
  }
  if (st && sameSuit) return { n: 5, kind: 'sflush', cat: 5, cmp: [st.v, sv(st.tie)] };
  if (shape === '14') return { n: 5, kind: 'quad', cat: 4, cmp: [+Object.keys(counts).find(r => counts[r] === 4)] };
  if (shape === '23') return { n: 5, kind: 'full', cat: 3, cmp: [+Object.keys(counts).find(r => counts[r] === 3)] };
  if (sameSuit) { const desc = rk.slice().sort((a, b) => b - a), s = sv(cards[0]); return { n: 5, kind: 'flush', cat: 2, cmp: R.flush === 'suit' ? [s].concat(desc) : desc.concat([s]) }; }
  if (st) return { n: 5, kind: 'straight', cat: 1, cmp: [st.v, sv(st.tie)] };
  return null;
}
const lexGT = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); } return false; };
function refBeats(a, b) {
  if (!b) return true;
  if (a.kind === 'bomb') return b.kind === 'bomb' ? lexGT(a.cmp, b.cmp) : b.kind !== 'sflush';
  if (b.kind === 'bomb') return a.kind === 'sflush';
  if (a.n !== b.n) return false;
  if (a.n < 5) return lexGT(a.cmp, b.cmp);
  return a.cat !== b.cat ? a.cat > b.cat : lexGT(a.cmp, b.cmp);
}
function subsets(hand, maxK) { const out = []; const rec = (i, acc) => { if (acc.length) out.push(acc.slice()); if (acc.length === maxK) return; for (let j = i; j < hand.length; j++) { acc.push(hand[j]); rec(j + 1, acc); acc.pop(); } }; rec(0, []); return out; }
const setKey = a => a.slice().sort((x, y) => x - y).join(',');
const perms = (a) => a.length < 2 ? [a] : a.flatMap((x, i) => perms(a.slice(0, i).concat(a.slice(i + 1))).map(p => [x].concat(p)));
const SUITPERMS = perms(['c', 'd', 'h', 's']).map(p => p.join(''));

function deal13() { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; }
const FIX = [   // hands that make the classifier work: dense runs, full suits, quads, special straights
  '3s 4s 5s 6s 7s 8s 9s Ts Js Qs Ks As 2s', '3d 3c 3h 3s 4d 4c 4h 4s 5d 5c 5h 5s 6d', 'As 2d 3c 4h 5s 6d 7c 8h 9s Td Jc Qh Ks',
  'Jd Qc Kh As 2d 3c 4h 5s 6d 7c 8h 9s Td', '2d 2c 2h 2s Ad Ac Ah As Kd Kc Kh Ks Qd', '3d 4d 5d 6d 7d 8c 8d 8h 8s 9d Td Jd Qd'
].map(s => s.split(' ').map(E.parse));

let cases = 0;
for (let t = 0; t < 140; t++) {
  const R = E.makeRules({ suits: SUITPERMS[t % 24], straights: t % 2 ? 'plain' : 'hk', flush: (t >> 1) % 2 ? 'suit' : 'rank', bombs: (t >> 2) % 2 === 0 });
  const deck = deal13(); const hands = t < FIX.length * 24 ? [FIX[t % FIX.length], deck.slice(13, 26)] : [deck.slice(0, 13), deck.slice(13, 26)];
  const hand = hands[0], other = hands[1].filter(c => hand.indexOf(c) < 0);
  const subs = subsets(hand, 5), exp = new Set();
  subs.forEach(sub => {
    const e = E.classify(sub, R), r = ref(sub, R); cases++;
    ok((e === null) === (r === null), 'classify agrees on legality: ' + sub.map(E.label).join(' ') + ' under ' + JSON.stringify([R.suits, R.straights, R.flush, R.bombs]) + ' engine=' + (e && e.type) + ' ref=' + (r && r.kind));
    if (e && r) { ok(e.type === r.kind, 'type ' + e.type + ' vs ' + r.kind); exp.add(setKey(sub)); }
  });
  const got = new Set(E.enumerate(hand, R).map(cb => setKey(cb.cards)));
  ok(got.size === exp.size && [...exp].every(k => got.has(k)), 'enumerate equals the brute-force set (' + got.size + ' vs ' + exp.size + ')');
  // who beats whom: pairs of legal plays from two different hands, in both directions
  const A = subs.filter(s => ref(s, R)), B = subsets(other, 5).filter(s => ref(s, R));
  for (let k = 0; k < 220 && A.length && B.length; k++) {
    const a = A[Math.floor(rnd() * A.length)], b = B[Math.floor(rnd() * B.length)], ea = E.classify(a, R), eb = E.classify(b, R), ra = ref(a, R), rb = ref(b, R);
    ok(E.beats(ea, eb) === refBeats(ra, rb) && E.beats(eb, ea) === refBeats(rb, ra), 'beats agrees: ' + a.map(E.label).join(' ') + ' vs ' + b.map(E.label).join(' ') + ' ' + JSON.stringify([R.suits, R.straights, R.flush, R.bombs]));
    ok(!(E.beats(ea, eb) && E.beats(eb, ea)), 'beats is antisymmetric');
  }
  ok(A.length > 0, 'hand has plays');
}
console.log(bad ? 'BIG TWO ORACLE FAILED (' + bad + ' of ' + n + ')' : 'big two oracle OK (' + n + ' checks, ' + cases + ' classified subsets)'); process.exit(bad ? 1 : 0);
