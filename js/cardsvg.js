/* Card + avatar + chip rendering (pure SVG/CSS, no external assets). */
(function (root) {
  'use strict';
  const PM = root.PM, C = PM.cards;
  const SUIT_PATH = [
    // club
    '<circle cx="50" cy="29" r="21"/><circle cx="27" cy="61" r="21"/><circle cx="73" cy="61" r="21"/><path d="M43 55 Q47 86 33 97 H67 Q53 86 57 55Z"/>',
    // diamond
    '<path d="M50 2 C62 22 78 38 92 50 C78 62 62 78 50 98 C38 78 22 62 8 50 C22 38 38 22 50 2Z"/>',
    // heart
    '<path d="M50 94 C16 66 2 46 6 28 C10 10 34 4 50 26 C66 4 90 10 94 28 C98 46 84 66 50 94Z"/>',
    // spade
    '<path d="M50 3 C28 30 4 46 8 67 C11 83 34 87 46 71 C46 84 42 92 33 98 H67 C58 92 54 84 54 71 C66 87 89 83 92 67 C96 46 72 30 50 3Z"/>',
  ];
  const state = { fourColor: false };
  const suitColor = s => state.fourColor ? ['#1a7f3c', '#1b5fd1', '#d4172e', '#15181e'][s] : (s === 1 || s === 2 ? '#d4172e' : '#15181e');
  const suit = (s, x, y, size, rot, color) => `<g transform="translate(${x - size / 2} ${y - size / 2}) scale(${size / 100})${rot ? ` rotate(180 50 50)` : ''}" fill="${color}">${SUIT_PATH[s]}</g>`;

  const PIPS = {
    L: 82, M: 125, R: 168,
    layout: {
      0: [], 1: [[1, 175]], 2: [[1, 85], [1, 265]], 3: [[1, 85], [1, 175], [1, 265]],
      4: [[0, 85], [2, 85], [0, 265], [2, 265]], 5: [[0, 85], [2, 85], [1, 175], [0, 265], [2, 265]],
      6: [[0, 85], [2, 85], [0, 175], [2, 175], [0, 265], [2, 265]],
      7: [[0, 85], [2, 85], [1, 130], [0, 175], [2, 175], [0, 265], [2, 265]],
      8: [[0, 85], [2, 85], [1, 130], [0, 175], [2, 175], [1, 220], [0, 265], [2, 265]],
      9: [[0, 80], [2, 80], [0, 140], [2, 140], [1, 175], [0, 210], [2, 210], [0, 270], [2, 270]],
      10: [[0, 80], [2, 80], [1, 110], [0, 140], [2, 140], [0, 210], [2, 210], [1, 240], [0, 270], [2, 270]],
    }
  };
  const CROWN = '<path d="M-26 14 L-30 -12 L-14 2 L0 -20 L14 2 L30 -12 L26 14Z" /><rect x="-26" y="16" width="52" height="7" rx="2"/><circle cx="-30" cy="-14" r="4"/><circle cx="0" cy="-23" r="4.5"/><circle cx="30" cy="-14" r="4"/>';
  const TIARA = '<path d="M-28 16 C-26 -6 -14 -14 0 -22 C14 -14 26 -6 28 16Z"/><circle cx="0" cy="-26" r="5"/><circle cx="-16" cy="-12" r="3.5"/><circle cx="16" cy="-12" r="3.5"/><rect x="-28" y="18" width="56" height="6" rx="3"/>';
  const PLUME = '<path d="M-24 20 C-30 -6 -8 -26 22 -24 C8 -18 6 -8 14 0 C0 -4 -10 4 -8 20Z"/><path d="M12 -26 C26 -34 36 -28 40 -14 C32 -22 22 -22 16 -18Z"/><rect x="-26" y="21" width="44" height="6" rx="3"/>';

  const cache = new Map();
  function face(c) {
    const r = c >> 2, s = c & 3, col = suitColor(s), idx = C.RANKS[r] === 'T' ? '10' : C.RANKS[r];
    let center = '';
    if (r >= 9 && r <= 11) {
      const emb = r === 11 ? CROWN : r === 10 ? TIARA : PLUME;
      const half = (flip) => `<g transform="${flip ? 'translate(250 350) rotate(180)' : ''}">
        <g transform="translate(125 112)" fill="${col}" opacity=".95">${emb}</g>
        ${suit(s, 125, 160, 46, false, col)}</g>`;
      center = `<rect x="52" y="60" width="146" height="230" rx="10" fill="url(#cfPat${s})" stroke="${col}" stroke-opacity=".55" stroke-width="2"/>
        <rect x="58" y="66" width="134" height="218" rx="7" fill="none" stroke="${col}" stroke-opacity=".3" stroke-width="1"/>
        <path d="M52 175 H198" stroke="${col}" stroke-opacity=".5" stroke-width="1.5"/>
        ${half(false)}${half(true)}
        <circle cx="125" cy="175" r="21" fill="#fbf7ee" stroke="${col}" stroke-width="2"/>
        <text x="125" y="184" text-anchor="middle" font-family="Playfair Display,Georgia,serif" font-weight="800" font-size="27" fill="${col}">${idx}</text>`;
    } else if (r === 12) {
      center = suit(s, 125, 175, 112, false, col) + `<circle cx="125" cy="175" r="78" fill="none" stroke="${col}" stroke-opacity=".18" stroke-width="2"/>`;
    } else {
      const pts = PIPS.layout[r + 2]; const sz = (r + 2) <= 3 ? 56 : 48;
      center = pts.map(([cx, y]) => suit(s, [PIPS.L, PIPS.M, PIPS.R][cx], y, sz, y > 175, col)).join('');
    }
    const corner = (flip) => `<g transform="${flip ? 'translate(250 350) rotate(180)' : ''}">
      <text x="30" y="${idx === '10' ? 55 : 56}" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="${idx === '10' ? 46 : 54}" letter-spacing="${idx === '10' ? -4 : 0}" fill="${col}">${idx}</text>
      ${suit(s, 30, 86, 30, false, col)}</g>`;
    return `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
      <rect x="1.5" y="1.5" width="247" height="347" rx="20" fill="url(#cfPaper)" stroke="#b9b2a2" stroke-width="2"/>
      <rect x="9" y="9" width="232" height="332" rx="14" fill="none" stroke="#000" stroke-opacity=".05"/>
      ${corner(false)}${corner(true)}${center}
      <rect x="1.5" y="1.5" width="247" height="347" rx="20" fill="url(#cfSheen)"/></svg>`;
  }
  const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="cfPaper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#fbf8f0"/><stop offset="1" stop-color="#ece5d4"/></linearGradient>
    <linearGradient id="cfSheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".07"/></linearGradient>
    ${[0, 1, 2, 3].map(s => `<pattern id="cfPat${s}" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" fill="#fbf7ee"/><rect width="7" height="7" fill="${suitColor(s)}" opacity=".07"/><rect x="7" y="7" width="7" height="7" fill="${suitColor(s)}" opacity=".07"/></pattern>`).join('')}
  </defs></svg>`;

  function faceSVG(c) { const k = c + (state.fourColor ? 100 : 0); let v = cache.get(k); if (!v) { v = face(c); cache.set(k, v); } return v; }
  /** DOM element for a card; faceUp=false shows the back. */
  function cardEl(c, faceUp) {
    const el = document.createElement('div'); el.className = 'card' + (faceUp ? ' up' : '');
    el.innerHTML = `<div class="inner"><div class="front"></div><div class="back"></div></div>`;
    if (c !== undefined && c !== null && c >= 0) setCard(el, c);
    return el;
  }
  function setCard(el, c) { el.dataset.c = c; el.querySelector('.front').innerHTML = faceSVG(c); }

  /* ---------- avatars (procedural SVG portraits) ---------- */
  function avatar(av, seed) {
    const hair = av.hc, skin = av.skin, shirt = av.shirt;
    const shade = '#00000022';
    let h = '';
    const H = {
      bald: '', short: `<path d="M26 44 C24 20 40 12 50 12 C60 12 76 20 74 44 C70 32 62 28 50 28 C38 28 30 32 26 44Z" fill="${hair}"/>`,
      slick: `<path d="M25 46 C20 18 44 8 58 12 C74 16 80 30 75 46 C72 34 60 24 44 26 C34 28 28 36 25 46Z" fill="${hair}"/>`,
      spiky: `<path d="M24 44 L22 22 L32 28 L36 10 L46 24 L54 8 L60 24 L70 12 L72 30 L80 24 L76 46 C70 34 60 30 50 30 C40 30 30 34 24 44Z" fill="${hair}"/>`,
      long: `<path d="M24 80 C14 50 20 14 50 12 C80 14 86 50 76 80 L68 80 C70 56 68 34 50 30 C32 34 30 56 32 80Z" fill="${hair}"/>`,
      bob: `<path d="M22 66 C16 36 26 12 50 12 C74 12 84 36 78 66 L70 66 C72 44 68 32 50 30 C32 32 28 44 30 66Z" fill="${hair}"/>`,
      bun: `<circle cx="50" cy="9" r="9" fill="${hair}"/><path d="M26 46 C24 22 38 14 50 14 C62 14 76 22 74 46 C68 32 60 28 50 28 C40 28 32 32 26 46Z" fill="${hair}"/>`,
      cap: `<path d="M26 40 C26 16 74 16 74 40Z" fill="${hair}"/>`,
    };
    h = H[av.hair] || '';
    const acc = {
      glasses: `<g fill="none" stroke="#222" stroke-width="2"><circle cx="39" cy="50" r="7"/><circle cx="61" cy="50" r="7"/><path d="M46 50 H54"/></g>`,
      cap: `<path d="M24 38 C24 12 76 12 76 38 Z" fill="${shirt}"/><path d="M20 38 H64 C64 44 40 46 20 38Z" fill="${shirt}" /><rect x="24" y="35" width="52" height="4" fill="#0003"/>`,
      hat: `<ellipse cx="50" cy="32" rx="34" ry="7" fill="#5a3b1e"/><path d="M30 32 C30 8 70 8 70 32Z" fill="#6d4824"/><rect x="30" y="27" width="40" height="5" fill="#2a1a0c"/>`,
      visor: `<path d="M24 36 C30 24 70 24 76 36 L90 40 C60 44 40 40 24 36Z" fill="#fff" stroke="#e0709a" stroke-width="2"/>`,
      headphones: `<path d="M24 52 C20 10 80 10 76 52" fill="none" stroke="#222" stroke-width="5"/><rect x="18" y="46" width="9" height="16" rx="4" fill="#222"/><rect x="73" y="46" width="9" height="16" rx="4" fill="#222"/>`,
      chain: '', none: '',
    }[av.acc] || '';
    const chain = av.acc === 'chain' ? `<path d="M34 84 C44 98 56 98 66 84" fill="none" stroke="#e8c15a" stroke-width="3"/><circle cx="50" cy="94" r="4" fill="#e8c15a"/>` : '';
    const beard = av.beard ? `<path d="M30 56 C30 82 70 82 70 56 C64 70 36 70 30 56Z" fill="${av.beard}" opacity=".95"/>` : '';
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="avbg${seed}" cx=".5" cy=".3" r=".9"><stop offset="0" stop-color="#3b4a63"/><stop offset="1" stop-color="#121826"/></radialGradient>
      <linearGradient id="avsk${seed}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${skin}"/><stop offset="1" stop-color="${skin}" stop-opacity=".82"/></linearGradient></defs>
      <rect width="100" height="100" fill="url(#avbg${seed})"/>
      <path d="M8 102 C10 76 28 70 50 70 C72 70 90 76 92 102Z" fill="${shirt}"/><path d="M40 70 L50 84 L60 70Z" fill="${skin}"/>${chain}
      ${av.hair === 'long' || av.hair === 'bob' ? h : ''}
      <rect x="43" y="60" width="14" height="14" rx="5" fill="${skin}"/>
      <ellipse cx="50" cy="48" rx="23" ry="27" fill="url(#avsk${seed})"/><ellipse cx="27" cy="50" rx="4" ry="6" fill="${skin}"/><ellipse cx="73" cy="50" rx="4" ry="6" fill="${skin}"/>
      ${av.hair !== 'long' && av.hair !== 'bob' ? h : ''}
      ${beard}
      <g fill="#1b1b1b"><ellipse cx="40" cy="50" rx="2.6" ry="3"/><ellipse cx="60" cy="50" rx="2.6" ry="3"/></g>
      <path d="M34 43 Q40 40 45 43 M55 43 Q60 40 66 43" stroke="#0006" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M43 66 Q50 70 57 66" stroke="#7a2e2e" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      ${acc}</svg>`;
  }
  function dealerSVG() {
    return `<svg viewBox="0 0 160 130" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="dv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1f27"/><stop offset="1" stop-color="#090a0e"/></linearGradient><radialGradient id="dsk" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#f1cfae"/><stop offset="1" stop-color="#d3a07a"/></radialGradient></defs>
      <path d="M8 130 C10 92 40 80 80 80 C120 80 150 92 152 130Z" fill="url(#dv)"/>
      <path d="M62 80 L80 112 L98 80Z" fill="#f5f2ea"/><path d="M80 82 L70 96 L80 104 L90 96Z" fill="#c8102e"/><path d="M80 82 L76 90 L80 92 L84 90Z" fill="#a50d26"/>
      <path d="M62 80 L80 112 L50 130 L8 130 C10 100 30 86 62 80Z" fill="#14161c"/><path d="M98 80 L80 112 L110 130 L152 130 C150 100 130 86 98 80Z" fill="#14161c"/>
      <rect x="72" y="62" width="16" height="20" rx="6" fill="#d3a07a"/>
      <ellipse cx="80" cy="46" rx="25" ry="29" fill="url(#dsk)"/>
      <path d="M54 44 C50 12 70 8 80 8 C92 8 112 14 106 44 C102 32 94 26 80 26 C66 26 58 32 54 44Z" fill="#2a1d14"/>
      <g fill="#201a18"><ellipse cx="70" cy="48" rx="2.7" ry="3"/><ellipse cx="90" cy="48" rx="2.7" ry="3"/></g>
      <path d="M62 41 Q70 37 77 41 M83 41 Q90 37 98 41" stroke="#0007" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <path d="M72 64 Q80 69 88 64" stroke="#7a2e2e" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <path d="M68 58 Q80 62 92 58" stroke="#3a2b20" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>
      <rect x="40" y="94" width="22" height="9" rx="2" fill="#d4af37"/><text x="51" y="101" font-size="6" text-anchor="middle" fill="#2a1d00" font-family="Inter" font-weight="800">DEALER</text></svg>`;
  }

  /* ---------- chips ---------- */
  const DENOMS = [[1000, '#f2c230', '#8a6a00'], [500, '#7b3fb0', '#3b1a5c'], [100, '#262a31', '#0d0f12'], [25, '#1f8f4d', '#0b4a27'], [5, '#c8312c', '#6b1411'], [1, '#e9e9e4', '#8d8d86']];
  /** break amount into chip stacks [{d, n}] using denominations scaled to the big blind */
  function breakdown(amount, unit) {
    const out = []; let rem = Math.round(amount / unit * 100) / 100; // in "$1" units where unit = chip value of the smallest
    for (const [d] of DENOMS) { const n = Math.floor(rem / d + 1e-9); if (n > 0) { out.push({ d, n: Math.min(n, 12), real: n }); rem -= n * d; } }
    return out;
  }
  const IMG_CHIPS = { 1: 1, 5: 1, 25: 1, 100: 1, 500: 1, 1000: 1 }; // illustrated chip faces in assets/gfx; other denominations keep the drawn chip
  function chipStackEl(amount, unit, opt) {
    if (PM.stacks) { opt = opt || {}; const S = PM.stacks, w = document.createElement('div'); w.className = 'chipstack' + (opt.pot ? ' potstack' : ''); const parts = opt.bb ? S.plan(amount, opt.bb) : S.betPlan(amount / (unit || 1)); w.appendChild(S.rackEl(parts, { style: opt.style || 'neat', seed: opt.seed || 'b' + amount, scale: opt.scale, maxCols: opt.pot ? 6 : 4 })); return w; }
    const wrap = document.createElement('div'); wrap.className = 'chipstack';
    const parts = breakdown(amount, unit); if (!parts.length) return wrap;
    parts.slice(0, 4).forEach((p, i) => {
      const col = document.createElement('div'); col.className = 'chipcol';
      const def = DENOMS.find(d => d[0] === p.d);
      for (let k = 0; k < p.n; k++) { const ch = document.createElement('i'); ch.className = 'chip' + (IMG_CHIPS[p.d] ? ' img d' + p.d : ''); ch.style.setProperty('--c1', def[1]); ch.style.setProperty('--c2', def[2]); ch.style.setProperty('--k', k); col.appendChild(ch); }
      wrap.appendChild(col);
    });
    return wrap;
  }
  PM.gfx = { cardEl, setCard, avatar, dealerSVG, DEFS, chipStackEl, state, suitColor, faceSVG, clearCache: () => cache.clear() };
})(window);
