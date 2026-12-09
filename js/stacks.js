/* Chip stacks: turns an amount into a believable pile of casino chips. Pure planning + layout (testable in Node) and a small DOM renderer.
   - plan(): mixed denominations whose chip COUNT grows with stack depth in big blinds (compressed so 400bb does not cover the table).
   - layout(): columns in a style: neat (even rows), towers (tall, few columns) or heap (messy, leaning, loose chips). */
(function (root) {
  'use strict';
  const PM = root.PM = root.PM || {};
  const DEN = [1000, 500, 100, 25, 5, 1];
  const IMG = { 1: 1, 5: 1, 25: 1, 100: 1, 500: 1, 1000: 1 };

  /** about how many chips a stack of `bb` big blinds should show */
  function volume(bb) { return Math.max(3, Math.min(40, Math.round(4 + 5.4 * Math.log(1 + Math.max(0, bb) / 6)))); }

  function greedy(amount, maxD) {
    const out = []; let rem = amount;
    for (const d of DEN) { if (d > maxD) continue; const n = Math.floor(rem / d + 1e-9); if (n > 0) { out.push({ d, n }); rem -= n * d; } }
    return { out, rem };
  }

  /** exact breakdown of `amount` into [{d,n}] (largest first), using about volume(bb) chips and two adjacent denominations plus change */
  function plan(amount, bb) {
    amount = Math.round(amount); if (!(amount > 0)) return [];
    const T = Math.min(volume(bb), amount), v = amount / T;
    let li = DEN.findIndex(d => d <= v); if (li < 0) li = DEN.length - 1;
    const lo = DEN[li], hi = li > 0 ? DEN[li - 1] : 0, parts = {}; let rem = amount;
    if (hi) { let nHi = Math.round((amount - T * lo) / (hi - lo)); nHi = Math.max(0, Math.min(Math.floor(amount / hi), nHi)); if (nHi) { parts[hi] = nHi; rem -= nHi * hi; } }
    const nLo = Math.floor(rem / lo); if (nLo) { parts[lo] = nLo; rem -= nLo * lo; }
    if (rem > 0) greedy(rem, lo - 1).out.forEach(p => { parts[p.d] = (parts[p.d] || 0) + p.n; });
    return DEN.filter(d => parts[d]).map(d => ({ d, n: parts[d] }));
  }
  /** what a player actually pushes in for a bet: plain greedy change-making */
  function betPlan(amount) { return greedy(Math.round(amount), 1000).out; }

  /** persona -> how they keep their chips */
  function styleFor(p) {
    if (!p) return 'neat';
    if ((p.aggr || 0) >= 0.8 || (p.tilt || 0) >= 0.6 || (p.loose || 0) >= 1.5) return 'heap';
    if ((p.fold2 || 0) >= 0.5 && (p.skill || 0) < 0.65 || (p.trap || 0) >= 0.4) return 'towers';
    return 'neat';
  }

  function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = hash(seed) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function split(n, H) { const k = Math.ceil(n / H), b = Math.floor(n / k), x = n % k; return Array.from({ length: k }, (_, i) => b + (i < x ? 1 : 0)); }

  /** [{d,n}] -> [{d,n,x,y,r}] in units of one chip diameter (x from the rack centre, y up from the base, r degrees of lean) */
  function layout(parts, style, seed, maxCols, away) {
    maxCols = maxCols || 6;
    let H = style === 'towers' ? 16 : style === 'heap' ? 6 : 8, cols;
    const build = h => { const c = []; parts.forEach(p => split(p.n, h).forEach(n => c.push({ d: p.d, n }))); return c; };
    cols = build(H); while (cols.length > maxCols && H < 26) { H += 2; cols = build(H); }
    const R = rng(seed), out = [], per = cols.length > 3 ? Math.ceil(cols.length / 2) : cols.length;
    const rows = cols.length > 3 ? [cols.slice(0, cols.length - per), cols.slice(cols.length - per)] : [cols]; // [back, front]
    const rowsOut = rows.length === 2 ? [rows[0], rows[1]] : [rows[0]];
    rowsOut.forEach((row, ri) => {
      const back = rowsOut.length === 2 && ri === 0, m = row.length;
      row.forEach((c, i) => {
        let x = (i - (m - 1) / 2) * 1.06 + (back ? 0.02 : 0), y = back ? 0.34 : 0, r = 0;
        if (style === 'heap') { x += (R() - 0.5) * 0.36; y += (R() - 0.5) * 0.22; r = (R() - 0.5) * 14; }
        out.push({ d: c.d, n: c.n, x: +x.toFixed(3), y: +y.toFixed(3), r: +r.toFixed(1) });
      });
    });
    if (style === 'heap' && parts.length) { // loose chips knocked off the pile
      const k = Math.min(3, 1 + (cols.length > 2 ? 1 : 0) + (R() < 0.5 ? 1 : 0)), smalls = parts.slice(-2);
      for (let i = 0; i < k; i++) { const p = smalls[i % smalls.length], side = away || (i % 2 ? 1 : -1); out.unshift({ d: p.d, n: 1, x: +(side * (0.9 + R() * 1.0) * Math.max(1, Math.min(1.6, cols.length / 2))).toFixed(3), y: +(-0.06 + R() * 0.16).toFixed(3), r: +((R() - 0.5) * 50).toFixed(1), loose: true }); }
    }
    return out;
  }

  function colEl(c) {
    const i = document.createElement('i');
    i.className = 'col d' + c.d + (c.n === 1 ? ' one' : '') + (IMG[c.d] ? '' : ' plain');
    i.style.setProperty('--n', c.n); i.style.setProperty('--x', c.x); i.style.setProperty('--y', c.y); i.style.setProperty('--r', c.r + 'deg');
    return i;
  }
  /** render columns into a rack (zero-size anchor at the bottom centre; columns position themselves around it) */
  function rackEl(parts, opt) {
    opt = opt || {};
    const wrap = document.createElement('div'); wrap.className = 'rack' + (opt.cls ? ' ' + opt.cls : '');
    if (opt.scale) wrap.style.setProperty('--sc', opt.scale);
    layout(parts, opt.style || 'neat', opt.seed || 's', opt.maxCols, opt.away).forEach(c => wrap.appendChild(colEl(c)));
    return wrap;
  }
  /** total chips in a plan */
  const count = parts => parts.reduce((a, p) => a + p.n, 0);

  PM.stacks = { DEN, volume, plan, betPlan, styleFor, layout, rackEl, count };
})(typeof window !== 'undefined' ? window : globalThis);
