/* Pixel effects for big plays. One small canvas drawn at a third of the real size and scaled up unsmoothed, so every spark is a chunky pixel.
   Everything here is decoration: PM.fx.* never touches the game, and does nothing when effects are off or the user asked their device for less motion.
   Coordinates are table pixels (the same ones the seats use). */
(function (g) {
  const PM = g.PM = g.PM || {};
  const S = 3;                                   // one effect pixel = 3 screen pixels
  const GOLD = ['#fff7c2', '#ffe38a', '#f3b44a', '#c98a1e'], CONF = ['#ff5a5a', '#5ae1ff', '#8aff7a', '#ff7ae0', '#ffd24a', '#ffffff', '#b58cff'];
  const BURSTS = [['#ff5a5a', '#ffd0a0'], ['#5ae1ff', '#e0fbff'], ['#8aff7a', '#eaffd8'], ['#ff7ae0', '#ffd9f5'], ['#ffd24a', '#fff3b0'], ['#b58cff', '#efe6ff']];
  /* flame colours per table: white-hot core, hot, mid, deep, three greys-with-a-tint for the char, a stray-ember colour, spark colours, ember colour, glow rgb */
  const FLAME = {
    vegas: { w: '#fffbe0', h: '#ffd04a', m: '#ff7a1c', d: '#b83210', c: ['#5a2418', '#3a2a26', '#26201e'], st: '#e8501c', sp: ['#ffd04a', '#ff8a2a', '#ff5a1a'], em: '#ff8a2a', gl: '255,140,50', gl0: '255,90,20' },
    fremont: { w: '#f0fbff', h: '#8fe6ff', m: '#2f8fff', d: '#1a50c0', c: ['#1a2a58', '#16213f', '#10182c'], st: '#3a8cff', sp: ['#8fe6ff', '#4aa8ff', '#2f6cff'], em: '#5ab8ff', gl: '70,150,255', gl0: '30,90,220' },
    noir: { w: '#ffffff', h: '#e6e6ea', m: '#a4a8b4', d: '#646a76', c: ['#40444c', '#2c2f35', '#1d1f23'], st: '#9aa0ac', sp: ['#ffffff', '#c8ccd6', '#8a909c'], em: '#c8ccd6', gl: '190,196,210', gl0: '120,126,140' },
    wine: { w: '#fff0f4', h: '#ff8fae', m: '#e0305a', d: '#8a1030', c: ['#4a1426', '#321020', '#220a16'], st: '#d02850', sp: ['#ff8fae', '#ff4a78', '#e0305a'], em: '#ff4a78', gl: '255,70,120', gl0: '190,30,80' },
    royal: { w: '#f7efff', h: '#cba4ff', m: '#8f4cff', d: '#5a24b0', c: ['#2e1a52', '#22143c', '#170d29'], st: '#9a5cff', sp: ['#cba4ff', '#a070ff', '#7a3cff'], em: '#a070ff', gl: '160,100,255', gl0: '100,50,200' },
    jade: { w: '#f0fff8', h: '#86ffd8', m: '#14c8a0', d: '#0a7060', c: ['#12382f', '#0e2924', '#0a1c19'], st: '#18d0a8', sp: ['#86ffd8', '#3affc0', '#14c8a0'], em: '#3affc0', gl: '50,230,180', gl0: '10,150,120' },
    hs: { w: '#fff8dc', h: '#ffe07a', m: '#e8a820', d: '#8a5a10', c: ['#4a3414', '#33250f', '#22190b'], st: '#e0a020', sp: ['#ffe07a', '#f0b830', '#c88a18'], em: '#f0b830', gl: '255,200,80', gl0: '200,140,30' }
  };
  let FL = FLAME.vegas;
  let cv = null, ctx = null, w = 0, h = 0, raf = 0, last = 0, ps = [], timers = [], flash = 0, on = true;
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const quiet = () => !on || (g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function ensure() {
    const t = document.getElementById('table'); if (!t) return false;
    if (!cv || !cv.isConnected) { cv = document.createElement('canvas'); cv.id = 'fxp'; t.appendChild(cv); ctx = cv.getContext('2d'); }
    const nw = Math.ceil(t.clientWidth / S), nh = Math.ceil(t.clientHeight / S); if (nw !== w || nh !== h) { w = cv.width = nw; h = cv.height = nh; }
    return true;
  }
  const later = (fn, ms) => { const id = setTimeout(() => { timers = timers.filter(x => x !== id); fn(); }, ms); timers.push(id); };
  function add(p) { if (ps.length > 1000) return; p.max = p.life; p.vx = p.vx || 0; p.vy = p.vy || 0; p.g = p.g || 0; p.drag = p.drag || 1; p.sz = p.sz || 1; p.ph = Math.random() * 6.28; ps.push(p); start(); }
  function start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  function tick(now) {
    raf = 0; if (!ctx) return; const dt = Math.min(3, (now - last) / 16.67); last = now;
    ctx.clearRect(0, 0, w, h);
    if (flash > 0.02) { ctx.globalAlpha = flash; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); flash *= Math.pow(0.86, dt); }
    const next = [];
    for (const p of ps) {
      p.life -= dt; if (p.life <= 0) { if (p.die) p.die(p); continue; }
      p.vx *= Math.pow(p.drag, dt); p.vy = p.vy * Math.pow(p.drag, dt) + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.ph += 0.2 * dt;
      if (p.sway) p.x += Math.sin(p.ph * 0.5) * p.sway * dt;
      if (p.floor !== undefined && p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.42; p.vx *= 0.7; if (Math.abs(p.vy) < 0.4) { p.vy = 0; p.g = 0; p.vx = 0; } }
      if (p.trail && p.life % 2 < dt) add({ x: p.x, y: p.y, life: 14, c: p.trail, sz: 1, g: 0.01, vy: 0.1, shape: 'sq', fade: 1 });
      const k = p.life / p.max; let a = p.fade ? Math.min(1, k * 1.4) : 1;
      if (p.shape === 'sq' && p.twinkle && k < 0.55) a = (Math.sin(p.ph * 3) > -0.2 ? 1 : 0.25) * Math.min(1, k * 2.4);
      ctx.globalAlpha = a; ctx.fillStyle = p.c; draw(p, k);
      if (p.y < h + 8 && p.x > -8 && p.x < w + 8 || p.keep) next.push(p);
    }
    ps = next; ctx.globalAlpha = 1;
    if (ps.length || flash > 0.02) raf = requestAnimationFrame(tick);
  }
  function draw(p, k) {
    const x = Math.round(p.x), y = Math.round(p.y);
    switch (p.shape) {
      case 'coin': { const sq = Math.abs(Math.sin(p.ph * 1.3)) > 0.45; ctx.fillRect(x, y, sq ? 3 : 1, 2); if (sq) { ctx.fillStyle = '#fff7c2'; ctx.fillRect(x, y, 3, 1); } break; }
      case 'conf': if (Math.sin(p.ph) > 0) ctx.fillRect(x, y, 2, 1); else ctx.fillRect(x, y, 1, 2); break;
      case 'cell': {   // a pixel of a burning card: paper, then white-hot, orange, red, ember, charcoal (it falls off as ash when it is done)
        const age = p.max - p.life;
        if (age < p.t0) { ctx.fillStyle = p.base; ctx.fillRect(x, y, 1, 1); break; }
        const b = age - p.t0; ctx.globalAlpha = 1;
        ctx.fillStyle = b < 1 ? FL.w : b < 2.5 ? FL.h : b < 5 ? FL.m : b < 9 ? FL.d : b < 15 ? FL.c[0] : b < 24 ? FL.c[1] : FL.c[2];
        if (b >= 1 && b < 9 && Math.random() < 0.07) ctx.fillStyle = FL.h;
        else if (b >= 13 && b < 30 && Math.random() < 0.02) ctx.fillStyle = FL.st;   // a stray ember still glowing in the char
        ctx.fillRect(x, y, 1, 1);
        if (b > 1 && b < 10 && Math.random() < 0.06) add({ x: p.x, y: p.y - 1, vx: rnd(-0.12, 0.12), vy: -rnd(0.25, 0.6), g: -0.004, life: rnd(12, 24), c: pick(FL.sp), shape: 'sq', fade: 1 });
        break;
      }
      case 'glow': {   // a faint orange light under a burning card
        const e = Math.sin(Math.min(1, (1 - k)) * Math.PI), r = p.r * (0.7 + 0.5 * (1 - k)), gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        gr.addColorStop(0, 'rgba(' + FL.gl + ',' + (0.22 * e).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + FL.gl0 + ',0)');
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.globalAlpha = 1; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2); ctx.globalCompositeOperation = 'source-over'; break;
      }
      case 'drop': ctx.fillRect(x, y, 1, 3); break;
      case 'star': { const r = k > 0.5 ? Math.round((1 - k) * 2 * 3) : Math.round(k * 2 * 3); ctx.fillRect(x - r, y, r * 2 + 1, 1); ctx.fillRect(x, y - r, 1, r * 2 + 1); if (r >= 2) { ctx.fillStyle = '#fff'; ctx.fillRect(x, y, 1, 1); } break; }
      case 'puff': { const s = Math.round(p.sz * (1.2 - k * 0.7) * 2); ctx.fillRect(x - s, y - s, s * 2, s * 2); ctx.globalAlpha *= 0.55; ctx.fillRect(x - s - 1, y - s + 1, s * 2 + 2, s * 2 - 2); break; }
      case 'ring': { const r = (1 - k) * p.r, n = Math.max(12, Math.round(r * 5)); for (let i = 0; i < n; i++) { const t = i / n * 6.283; ctx.fillRect(Math.round(p.x + Math.cos(t) * r), Math.round(p.y + Math.sin(t) * r), 1, 1); } break; }
      case 'bolt': { let bx = p.x, by = p.y; ctx.fillStyle = '#fffbd0'; while (by < p.ty) { const nx = bx + rnd(-3, 3) + (p.tx - bx) * 0.12, ny = by + rnd(3, 6); for (let yy = by; yy < ny; yy++) ctx.fillRect(Math.round(bx + (nx - bx) * (yy - by) / (ny - by)), Math.round(yy), 1, 1); bx = nx; by = ny; } break; }
      default: ctx.fillRect(x, y, p.sz, p.sz);
    }
  }

  /* ---------- the effects ---------- */
  const px = v => v / S;
  /** a shower of coins that bounce once or twice and fade */
  function coins(x, y, n) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y);
    for (let i = 0; i < n; i++) later(() => add({ x: x + rnd(-4, 4), y, vx: rnd(-1.3, 1.3), vy: rnd(-3.4, -1.6), g: 0.16, floor: y + rnd(6, 16), life: rnd(70, 110), c: pick(GOLD), shape: 'coin', fade: 1 }), i * 22);
  }
  /** a rocket climbs and opens into a twinkling flower (with a smaller ring inside) */
  function firework(tx, ty, pal) {
    if (quiet() || !ensure()) return; tx = px(tx); ty = px(ty); pal = pal || pick(BURSTS);
    const dist = h - ty, fr = 30;
    add({ x: tx, y: h, vy: -dist / fr, life: fr, c: '#ffd9a0', shape: 'sq', sz: 2, trail: '#ff9a3c', die: p => {
      flash = Math.max(flash, 0.12); const n = 46;
      for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rnd(-0.05, 0.05), v = rnd(0.7, 1.3); add({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.012, drag: 0.965, life: rnd(46, 70), c: pal[i % 2], shape: 'sq', twinkle: true, fade: 1, trail: i % 5 === 0 ? pal[0] : null }); }
      for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, v = 0.45; add({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.01, drag: 0.96, life: rnd(36, 52), c: '#fff', shape: 'sq', twinkle: true, fade: 1 }); }
    } });
  }
  function fireworks(n, W, H) {
    if (quiet() || !ensure()) return; const tw = W || w * S, th = H || h * S;
    for (let i = 0; i < n; i++) later(() => firework(tw * rnd(0.18, 0.82), th * rnd(0.12, 0.42)), i * 340 + rnd(0, 120));
  }
  /** paper confetti drifting down from the top edge */
  function confetti(n) {
    if (quiet() || !ensure()) return;
    for (let i = 0; i < n; i++) later(() => add({ x: rnd(0, w), y: -2, vy: rnd(0.35, 0.8), vx: rnd(-0.15, 0.15), sway: rnd(0.15, 0.5), life: 400, c: pick(CONF), shape: 'conf', fade: 0 }), rnd(0, 1100));
  }
  /** twinkling four-point stars around a spot */
  function sparkles(x, y, r, n) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y); r = px(r || 40);
    for (let i = 0; i < (n || 14); i++) later(() => add({ x: x + rnd(-r, r), y: y + rnd(-r * 0.8, r * 0.8), life: rnd(22, 34), c: pick(['#fff', '#ffe38a', '#bff4ff']), shape: 'star' }), i * 60);
  }
  /** a little cloud, then rain, then a bolt: for the player who just got sucked out on */
  function storm(x, y) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y) - 14;
    for (let i = 0; i < 14; i++) add({ x: x + rnd(-10, 10), y: y + rnd(-3, 3), vx: rnd(-0.03, 0.03), life: 130, c: pick(['#3a4054', '#4d5570', '#69728f']), shape: 'puff', sz: rnd(1.6, 2.8), fade: 1 });
    for (let i = 0; i < 42; i++) later(() => add({ x: x + rnd(-10, 10), y: y + 4, vy: 2.2, life: 26, c: '#7ab8ff', shape: 'drop', fade: 0 }), i * 38);
    later(() => { add({ x: x + 3, y: y + 3, tx: x + rnd(-4, 4), ty: y + 22, life: 7, c: '#fffbd0', shape: 'bolt', keep: true }); flash = 0.4; shake(3); }, 520);
  }
  /** a grey poof (a bluff that got caught, or one that worked) */
  function poof(x, y, tint) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y);
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + rnd(-0.2, 0.2), v = rnd(0.3, 0.8); add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.25, drag: 0.97, life: rnd(34, 50), c: tint || pick(['#8a8fa0', '#a9aebd', '#c9cdd8']), shape: 'puff', sz: rnd(2, 3.4) }); }
    for (let i = 0; i < 6; i++) add({ x, y, vx: rnd(-1.2, 1.2), vy: rnd(-1.4, -0.4), g: 0.05, life: 20, c: '#fff', shape: 'sq', fade: 1 });
  }
  /** a ring and a spray of embers for an all-in */
  function shock(x, y) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y);
    add({ x, y, r: 26, life: 24, c: '#ff9a3c', shape: 'ring', fade: 1 }); add({ x, y, r: 16, life: 18, c: '#ffe38a', shape: 'ring', fade: 1 });
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, v = rnd(0.8, 1.6); add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4, g: 0.05, drag: 0.96, life: rnd(24, 40), c: pick(['#ff9a3c', '#ffd24a', '#ff5a5a']), shape: 'sq', fade: 1 }); }
    shake(2);
  }
  /** a folded hand burns away, a pixel at a time: paper, a creeping white-hot edge, embers, then ash that falls and settles. `cards` = [{x, y, w, h, rot, up}] in table pixels. */
  function incinerate(cards) {
    if (quiet() || !ensure()) return false;
    cards.forEach(c => {
      const cw = Math.max(4, Math.round(c.w / S)), ch = Math.max(5, Math.round(c.h / S)), cx = px(c.x), cy = px(c.y), co = Math.cos(c.rot || 0), si = Math.sin(c.rot || 0);
      const ix = (Math.random() < 0.5 ? -0.5 : 0.5) * cw, iy = (Math.random() < 0.65 ? 0.5 : (Math.random() - 0.5)) * ch;   // where the flame starts: usually a bottom corner
      for (let i = 0; i < cw; i++) for (let j = 0; j < ch; j++) {
        const lx = (i + 0.5) - cw / 2, ly = (j + 0.5) - ch / 2, d = Math.hypot(lx - ix, ly - iy) + rnd(0, 2.6), t0 = d / 0.34;
        const base = c.up ? (Math.random() < 0.07 ? '#c8323c' : Math.random() < 0.06 ? '#2a2a2a' : pick(['#f4f0e6', '#ece6d6', '#f4f0e6'])) : (Math.random() < 0.1 ? '#c9a24a' : pick(['#322f2f', '#3b342e', '#3f3932']));
        add({ x: cx + lx * co - ly * si, y: cy + lx * si + ly * co, life: t0 + rnd(30, 56), t0, base, shape: 'cell', keep: true, die: p => {
          const r = Math.random();
          if (r < 0.2) add({ x: p.x, y: p.y, vx: rnd(-0.2, 0.2), vy: rnd(-0.15, 0.1), g: 0.02, life: rnd(22, 44), c: FL.em, shape: 'sq', twinkle: true, fade: 1 });
          else if (r < 0.62) add({ x: p.x, y: p.y, vx: rnd(-0.22, 0.22), vy: rnd(-0.08, 0.14), g: 0.02, drag: 0.985, floor: p.y + rnd(5, 20), life: rnd(50, 100), c: pick(['#3a3330', '#2a2523', '#4a423c', '#554c45']), shape: 'sq', fade: 1 });
          else if (r < 0.78) add({ x: p.x, y: p.y, vx: rnd(-0.05, 0.05), vy: -rnd(0.1, 0.25), drag: 0.985, life: rnd(36, 60), c: '#6b6560', shape: 'puff', sz: 0.7, fade: 1 });
        } });
      }
      add({ x: cx, y: cy + ch * 0.1, r: Math.max(cw, ch) * 1.1, life: 80, c: '#000', shape: 'glow', keep: true });
    });
    return true;
  }
  function shake(px_) {
    const t = document.getElementById('table'); if (!t || !t.animate || quiet()) return;
    t.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${-px_}px,${px_ * 0.6}px)` }, { transform: `translate(${px_}px,${-px_ * 0.6}px)` }, { transform: `translate(${-px_ * 0.5}px,0)` }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  }
  function clear() { timers.forEach(clearTimeout); timers = []; ps = []; flash = 0; if (ctx) ctx.clearRect(0, 0, w, h); }
  PM.fx = { theme: n => { FL = FLAME[n] || FLAME.vegas; }, incinerate, coins, firework, fireworks, confetti, sparkles, storm, poof, shock, shake, clear, flash: v => { if (ensure()) { flash = Math.max(flash, v); start(); } }, enable: v => { on = !!v; if (!on) clear(); }, count: () => ps.length };
})(window);
