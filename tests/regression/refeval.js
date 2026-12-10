/* Independent, slow, readable reference hand evaluator for the regression tests (shares no code with js/core.js).
   cards: ints, rank = c >> 2 (0 = deuce .. 12 = ace), suit = c & 3.  best(cards) returns a comparable array [category, ...tiebreaks]. */
function rank5(cs) {
  const r = cs.map(c => c >> 2).sort((a, b) => b - a), s = cs.map(c => c & 3);
  const flush = s.every(x => x === s[0]);
  const cnt = {}; r.forEach(x => { cnt[x] = (cnt[x] || 0) + 1; });
  const groups = Object.entries(cnt).map(([k, v]) => [v, +k]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let straightHigh = -1;
  if (new Set(r).size === 5) { if (r[0] - r[4] === 4) straightHigh = r[0]; else if (r.join() === '12,3,2,1,0') straightHigh = 3; }
  const g = groups.map(x => x[0]).join(''), ks = groups.map(x => x[1]);
  if (straightHigh >= 0 && flush) return [8, straightHigh];
  if (g === '41') return [7, ...ks];
  if (g === '32') return [6, ...ks];
  if (flush) return [5, ...r];
  if (straightHigh >= 0) return [4, straightHigh];
  if (g === '311') return [3, ...ks];
  if (g === '221') return [2, ...ks];
  if (g === '2111') return [1, ...ks];
  return [0, ...r];
}
function cmp(a, b) { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; }
function best(cs) {
  let b = null; const n = cs.length;
  (function rec(start, pick) {
    if (pick.length === 5) { const v = rank5(pick.map(i => cs[i])); if (!b || cmp(v, b) > 0) b = v; return; }
    for (let i = start; i < n; i++) { pick.push(i); rec(i + 1, pick); pick.pop(); }
  })(0, []);
  return b;
}
module.exports = { rank5, best, cmp };
