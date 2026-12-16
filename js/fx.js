/* Pixel effects for big plays. One small canvas drawn at a third of the real size and scaled up unsmoothed, so every spark is a chunky pixel.
   Everything here is decoration: PM.fx.* never touches the game, and does nothing when effects are off or the user asked their device for less motion.
   Coordinates are table pixels (the same ones the seats use). */
(function (g) {
  const PM = g.PM = g.PM || {};
  const SPD = 3;                                 // how fast everything plays (1 = the original pace)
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
  /* quality levels: 'lite' is what phones get (about a third of the particles, chunkier burn cells, no glow or trails) */
  const LV = { full: { cap: 1000, stride: 1, glow: true, trail: true, scale: 1 }, lite: { cap: 340, stride: 2, glow: false, trail: false, scale: 0.4 } };
  let lv = LV.full, lvName = 'full', pinned = false, ft = 16, gN = 0, offNote = false;
  let cv = null, ctx = null, w = 0, h = 0, raf = 0, last = 0, ps = [], timers = [], flash = 0, on = true;
  let curFill = null, curAlpha = -1;   // the canvas's current colour and alpha, so we only touch them when they change (setting them is the slow part)
  /* burning-card pixels are written straight into a pixel buffer (one upload per frame) instead of one canvas call each: that was most of the cost on a phone */
  let oc = null, octx = null, img = null, u32 = null, dirty = false, bx0 = 0, by0 = 0, bx1 = 0, by1 = 0;   // bx/by: the box the buffer was written in this frame
  const mark = (x, y, z) => { if (!dirty) { dirty = true; bx0 = x; by0 = y; bx1 = x + z; by1 = y + z; } else { if (x < bx0) bx0 = x; if (y < by0) by0 = y; if (x + z > bx1) bx1 = x + z; if (y + z > by1) by1 = y + z; } };
  const U = {};
  const rgba = c => { let v = U[c]; if (v === undefined) { let t = c.slice(1); if (t.length === 3) t = t[0] + t[0] + t[1] + t[1] + t[2] + t[2]; const n = parseInt(t, 16); v = U[c] = (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; } return v; };
  let FU = null;
  const flameU = () => { FU = { w: rgba(FL.w), h: rgba(FL.h), m: rgba(FL.m), d: rgba(FL.d), c0: rgba(FL.c[0]), c1: rgba(FL.c[1]), c2: rgba(FL.c[2]), st: rgba(FL.st) }; };
  const fill = c => { if (c !== curFill) { ctx.fillStyle = c; curFill = c; } };
  const alpha = a => { if (a !== curAlpha) { ctx.globalAlpha = a; curAlpha = a; } };
  const sc = n => Math.max(1, Math.round(n * lv.scale));
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const quiet = () => !on || (g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function ensure() {
    const t = document.getElementById('table'); if (!t) return false;
    if (!cv || !cv.isConnected) { cv = document.createElement('canvas'); cv.id = 'fxp'; t.appendChild(cv); ctx = cv.getContext('2d'); }
    const nw = Math.ceil(t.clientWidth / S), nh = Math.ceil(t.clientHeight / S); if (nw !== w || nh !== h) { w = cv.width = nw; h = cv.height = nh; curFill = null; curAlpha = -1; oc = null; }
    if (!oc) { oc = document.createElement('canvas'); oc.width = w; oc.height = h; octx = oc.getContext('2d'); img = octx.createImageData(w, h); u32 = new Uint32Array(img.data.buffer); dirty = false; }
    return true;
  }
  const later = (fn, ms) => { const id = setTimeout(() => { timers = timers.filter(x => x !== id); fn(); }, ms / SPD); timers.push(id); };
  let capX = 0;   // extra particle room while cards are burning (every pixel of every card is a particle)
  function add(p) { if (ps.length > lv.cap + Math.min(capX, lv.cap * 4)) return; p.max = p.life; p.vx = p.vx || 0; p.vy = p.vy || 0; p.g = p.g || 0; p.drag = p.drag || 1; p.sz = p.sz || 1; p.ph = Math.random() * 6.28; ps.push(p); start(); }
  function start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  function tick(now) {
    raf = -1; if (!ctx) { raf = 0; return; } const raw = now - last, dt = Math.min(3, raw / 16.67) * SPD; last = now; curFill = null; curAlpha = -1;
    /* a governor: if the frames get slow while a lot is on screen, step down a level (and finally switch the effects off) rather than make the game stutter */
    if (!pinned && ps.length > 60) { ft = ft * 0.9 + Math.min(raw, 100) * 0.1; if (++gN > 20) { if (ft > 30 && lvName === 'full') { degrade('lite'); } else if (ft > 40 && lvName === 'lite') { raf = 0; degrade('off'); return; } } } else if (ps.length <= 60) gN = 0;
    ctx.clearRect(0, 0, w, h); if (dirty) { clearBox(); }
    if (!FU) flameU();
    if (flash > 0.02) { alpha(flash); fill('#fff'); ctx.fillRect(0, 0, w, h); flash *= Math.pow(0.86, dt); }
    let j = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p.hold > 0) { p.hold -= dt; sq(p, 1, p.base); ps[j++] = p; continue; }   // a card pixel waiting its turn to scatter: it just sits there as paper
      p.life -= dt; if (p.life <= 0) { if (p.die) p.die(p); continue; }
      if (p.drag !== 1) { const dp = Math.pow(p.drag, dt / SPD); p.vx *= dp; p.vy *= dp; }
      if (p.orb) {   // a comet circling a pair of cards on a rounded track, shedding a trail; the ring swells a little as it fades
        const o = p.orb, k0 = p.life / p.max, s = 1 + 0.3 * (1 - k0) * (1 - k0), a1 = o.a, a2 = o.a += o.w * dt;
        const at = aa => { const c = Math.cos(aa), sn = Math.sin(aa); return [o.cx + Math.sign(c) * Math.pow(Math.abs(c), 0.5) * o.rx * s, o.cy + Math.sign(sn) * Math.pow(Math.abs(sn), 0.5) * o.ry * s]; };
        const hd = at(a2); p.x = hd[0]; p.y = hd[1];
        for (let q = 0; q < 3; q++) { const t = at(a1 + (a2 - a1) * q / 3); add({ x: t[0], y: t[1], life: 36 - q * 4, c: p.c, shape: 'sq', fade: 1 }); }   // three trail points per frame along the distance just covered, so the tail is unbroken
        p.ph += 0.2 * dt;
      } else if (p.sw) {   // sucked in a spiral toward a point (the pot): the radius shrinks while the angle winds up
        const o = p.sw, k0 = 1 - p.life / p.max; o.a += o.w * (0.5 + k0 * 1.6) * dt; o.r = o.r0 * Math.pow(1 - k0, 1.25); p.x = o.cx + Math.cos(o.a) * o.r; p.y = o.cy + Math.sin(o.a) * o.r * (o.ys || 0.8);
      } else if (p.tv) {   // a TV switching off: squash flat to a line, then shrink the line to a dot
        const o = p.tv, k0 = 1 - p.life / p.max, ka = Math.min(1, k0 / 0.55), kb = Math.max(0, (k0 - 0.55) / 0.45), ea = ka * ka * (3 - 2 * ka), eb = kb * kb;
        p.y = o.cy + (o.y0 - o.cy) * (1 - ea); p.x = o.cx + (o.x0 - o.cx) * (1 - eb) + (k0 < 0.55 ? o.jit * (1 - ka) : 0);
        p.c = k0 < 0.25 ? o.base : k0 < 0.55 ? (Math.random() < 0.5 ? '#bff4ff' : '#ffffff') : (Math.random() < 0.7 ? '#ffffff' : '#bff4ff');
        if (lv.trail && k0 > 0.1 && k0 < 0.55 && Math.random() < 0.04) add({ x: p.x + (Math.random() < 0.5 ? -2 : 2), y: p.y, life: 6, c: Math.random() < 0.5 ? '#ff5a7a' : '#4af0ff', shape: 'sq', fade: 1 });
      } else {
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.ph += 0.2 * dt; }
      if (p.sway) p.x += Math.sin(p.ph * 0.5) * p.sway * dt;
      if (p.emit) p.emit(p, dt);
      if (p.floor !== undefined && p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.42; p.vx *= 0.7; if (Math.abs(p.vy) < 0.4) { p.vy = 0; p.g = 0; p.vx = 0; } }
      if (p.trail && lv.trail && p.life % 2 < dt) add({ x: p.x, y: p.y, life: 14, c: p.trail, sz: 1, g: 0.01, vy: 0.1, shape: 'sq', fade: 1 });
      if (p.shape === 'cell') { cell(p); ps[j++] = p; continue; }
      const k = p.life / p.max; let a = p.fade ? Math.min(1, k * 1.4) : 1;
      if (p.shape === 'sq' && p.twinkle && k < 0.55) a = (Math.sin(p.ph * 3) > -0.2 ? 1 : 0.25) * Math.min(1, k * 2.4);
      if (p.shape === 'sq') sq(p, a); else { alpha(a); if (p.c) fill(p.c); draw(p, k); }
      if (p.y < h + 8 && p.x > -8 && p.x < w + 8 || p.keep) ps[j++] = p;
    }
    ps.length = j; alpha(1);
    if (dirty) { const bw = bx1 - bx0, bh = by1 - by0; octx.putImageData(img, 0, 0, bx0, by0, bw, bh); ctx.globalCompositeOperation = 'destination-over'; ctx.drawImage(oc, bx0, by0, bw, bh, bx0, by0, bw, bh); ctx.globalCompositeOperation = 'source-over'; }
    raf = ps.length || flash > 0.02 ? requestAnimationFrame(tick) : 0;
  }
  function degrade(n) {
    if (n === 'off') { setLevel('off'); if (!offNote) { offNote = true; try { PM.app && PM.app.toast && PM.app.toast('Effects switched off to keep the game smooth. You can turn them back on in Settings.'); } catch (e) { } } }
    else { lvName = n; lv = LV[n]; ps = ps.filter((p, k) => k % 2 === 0 || p.shape === 'cell'); ft = 16; gN = 0; }
  }
  /** 'full' | 'lite' | 'auto' (lite on touch screens, full elsewhere) | 'off'. An explicit 'full' or 'lite' is never changed by the governor. */
  function setLevel(n) {
    const coarse = g.matchMedia && g.matchMedia('(pointer:coarse)').matches;
    pinned = n === 'full' || n === 'lite'; if (n === 'off') { on = false; clear(); return; } on = true; offNote = false;
    lvName = n === 'lite' || (n === 'auto' && coarse) ? 'lite' : 'full'; lv = LV[lvName]; ft = 16; gN = 0;
  }
  /* a pixel of a burning card: paper, then white-hot, orange, red, ember, charcoal (it falls off as ash when it is done) */
  function cell(p) {
    const age = p.max - p.life, z = p.sz, x = Math.round(p.x), y = Math.round(p.y); let col;
    if (age < p.t0) col = p.bu;
    else {
      const b = age - p.t0;
      col = b < 1 ? FU.w : b < 2.5 ? FU.h : b < 5 ? FU.m : b < 9 ? FU.d : b < 15 ? FU.c0 : b < 24 ? FU.c1 : FU.c2;
      if (b >= 1 && b < 9 && Math.random() < 0.07) col = FU.h;
      else if (b >= 13 && b < 30 && Math.random() < 0.02) col = FU.st;
      if (b > 1 && b < 10 && Math.random() < (lv.trail ? 0.06 : 0.025)) add({ x: p.x, y: p.y - 1, vx: rnd(-0.12, 0.12), vy: -rnd(0.25, 0.6), g: -0.004, life: rnd(12, 24), c: pick(FL.sp), shape: 'sq', fade: 1 });
    }
    if (x < 0 || y < 0 || x + z > w || y + z > h) return;
    mark(x, y, z);
    for (let yy = 0; yy < z; yy++) { const o = (y + yy) * w + x; for (let xx = 0; xx < z; xx++) u32[o + xx] = col; }
  }
  /* sparks, embers and ash are the bulk of the particles: also written into the pixel buffer, with their fade as the pixel's alpha */
  function clearBox() { for (let y = by0; y < by1; y++) u32.fill(0, y * w + bx0, y * w + bx1); dirty = false; }
  function sq(p, a, cc) {
    const z = Math.max(1, Math.round(p.sz)), x = Math.round(p.x), y = Math.round(p.y);
    if (x < 0 || y < 0 || x + z > w || y + z > h) return;
    const col = ((rgba(cc || p.c) & 0xffffff) | ((a * 255) << 24)) >>> 0; mark(x, y, z);
    for (let yy = 0; yy < z; yy++) { const o = (y + yy) * w + x; for (let xx = 0; xx < z; xx++) u32[o + xx] = col; }
  }
  function draw(p, k) {
    const x = Math.round(p.x), y = Math.round(p.y);
    switch (p.shape) {
      case 'coin': { const sq = Math.abs(Math.sin(p.ph * 1.3)) > 0.45; ctx.fillRect(x, y, sq ? 3 : 1, 2); if (sq) { fill('#fff7c2'); ctx.fillRect(x, y, 3, 1); } break; }
      case 'conf': if (Math.sin(p.ph) > 0) ctx.fillRect(x, y, 2, 1); else ctx.fillRect(x, y, 1, 2); break;
      case 'glow': {   // a faint orange light under a burning card (full quality only)
        if (!lv.glow) break;
        const e = Math.sin(Math.min(1, (1 - k)) * Math.PI), r = p.r * (0.7 + 0.5 * (1 - k)), gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        gr.addColorStop(0, 'rgba(' + FL.gl + ',' + (0.22 * e).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + FL.gl0 + ',0)');
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; curFill = null; alpha(1); ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2); ctx.globalCompositeOperation = 'source-over'; break;
      }
      case 'drop': ctx.fillRect(x, y, 1, 3); break;
      case 'star': { const r = k > 0.5 ? Math.round((1 - k) * 2 * 3) : Math.round(k * 2 * 3); ctx.fillRect(x - r, y, r * 2 + 1, 1); ctx.fillRect(x, y - r, 1, r * 2 + 1); if (r >= 2) { fill('#fff'); ctx.fillRect(x, y, 1, 1); } break; }
      case 'puff': { const s = Math.round(p.sz * (1.2 - k * 0.7) * 2); ctx.fillRect(x - s, y - s, s * 2, s * 2); alpha(curAlpha * 0.55); ctx.fillRect(x - s - 1, y - s + 1, s * 2 + 2, s * 2 - 2); break; }
      case 'ring': { const r = (1 - k) * p.r, n = Math.max(12, Math.round(r * 5)); for (let i = 0; i < n; i++) { const t = i / n * 6.283; ctx.fillRect(Math.round(p.x + Math.cos(t) * r), Math.round(p.y + Math.sin(t) * r), 1, 1); } break; }
      case 'iring': { const r = Math.max(1, k * p.r), n = Math.max(16, Math.round(r * 5)); for (let i = 0; i < n; i++) { const t = i / n * 6.283; ctx.fillRect(Math.round(p.x + Math.cos(t) * r), Math.round(p.y + Math.sin(t) * r), 1, 1); } break; }
      case 'core': { const e = 1 - k, sz = Math.round(1 + e * 3), pl = 0.6 + 0.4 * Math.sin(p.ph * 4); alpha(0.35 * pl); fill('#b48cff'); ctx.fillRect(x - sz - 1, y - sz - 1, sz * 2 + 3, sz * 2 + 3); alpha(1); fill('#ffffff'); ctx.fillRect(x - Math.max(1, sz - 1), y - Math.max(1, sz - 1), Math.max(1, sz - 1) * 2 + 1, Math.max(1, sz - 1) * 2 + 1); break; }
      case 'tvline': { const k0 = 1 - k; if (k0 > 0.2 && k0 < 0.85) { const wd = k0 < 0.55 ? p.cw : p.cw * (1 - (k0 - 0.55) / 0.3 * 1), hw = Math.max(1, Math.round(wd / 2)); alpha(0.9); fill('#ffffff'); ctx.fillRect(x - hw, y, hw * 2, 1); alpha(0.35); fill('#4af0ff'); ctx.fillRect(x - hw - 2, y - 1, hw * 2 + 4, 3); } break; }
      case 'bolt': { let bx = p.x, by = p.y; fill('#fffbd0'); while (by < p.ty) { const nx = bx + rnd(-3, 3) + (p.tx - bx) * 0.12, ny = by + rnd(3, 6); for (let yy = by; yy < ny; yy++) ctx.fillRect(Math.round(bx + (nx - bx) * (yy - by) / (ny - by)), Math.round(yy), 1, 1); bx = nx; by = ny; } break; }
      default: ctx.fillRect(x, y, p.sz, p.sz);
    }
  }

  /* ---------- the effects ---------- */
  const px = v => v / S;
  /** a shower of coins that bounce once or twice and fade */
  function coins(x, y, n) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y);
    n = sc(n); for (let i = 0; i < n; i++) later(() => add({ x: x + rnd(-4, 4), y, vx: rnd(-1.3, 1.3), vy: rnd(-3.4, -1.6), g: 0.16, floor: y + rnd(6, 16), life: rnd(70, 110), c: pick(GOLD), shape: 'coin', fade: 1 }), i * 22);
  }
  /** a rocket climbs and opens into a twinkling flower (with a smaller ring inside) */
  function firework(tx, ty, pal) {
    if (quiet() || !ensure()) return; tx = px(tx); ty = px(ty); pal = pal || pick(BURSTS);
    const dist = h - ty, fr = 30;
    add({ x: tx, y: h, vy: -dist / fr, life: fr, c: '#ffd9a0', shape: 'sq', sz: 2, trail: '#ff9a3c', die: p => {
      flash = Math.max(flash, 0.12); const n = sc(46);
      for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rnd(-0.05, 0.05), v = rnd(0.7, 1.3); add({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.012, drag: 0.965, life: rnd(46, 70), c: pal[i % 2], shape: 'sq', twinkle: true, fade: 1, trail: lv.trail && i % 5 === 0 ? pal[0] : null }); }
      for (let i = 0, m = sc(16); i < m; i++) { const a = i / m * 6.283, v = 0.45; add({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.01, drag: 0.96, life: rnd(36, 52), c: '#fff', shape: 'sq', twinkle: true, fade: 1 }); }
    } });
  }
  function fireworks(n, W, H) {
    if (quiet() || !ensure()) return; const tw = W || w * S, th = H || h * S;
    for (let i = 0; i < n; i++) later(() => firework(tw * rnd(0.18, 0.82), th * rnd(0.12, 0.42)), i * 340 + rnd(0, 120));
  }
  /** paper confetti drifting down from the top edge */
  function confetti(n) {
    if (quiet() || !ensure()) return;
    n = sc(n); for (let i = 0; i < n; i++) later(() => add({ x: rnd(0, w), y: -2, vy: rnd(0.35, 0.8), vx: rnd(-0.15, 0.15), sway: rnd(0.15, 0.5), life: 400, c: pick(CONF), shape: 'conf', fade: 0 }), rnd(0, 1100));
  }
  /** twinkling four-point stars around a spot */
  function sparkles(x, y, r, n) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y); r = px(r || 40);
    for (let i = 0, m = sc(n || 14); i < m; i++) later(() => add({ x: x + rnd(-r, r), y: y + rnd(-r * 0.8, r * 0.8), life: rnd(22, 34), c: pick(['#fff', '#ffe38a', '#bff4ff']), shape: 'star' }), i * 60);
  }
  /** a little cloud, then rain, then a bolt: for the player who just got sucked out on */
  function storm(x, y) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y) - 14;
    for (let i = 0, m = sc(14); i < m; i++) add({ x: x + rnd(-10, 10), y: y + rnd(-3, 3), vx: rnd(-0.03, 0.03), life: 130, c: pick(['#3a4054', '#4d5570', '#69728f']), shape: 'puff', sz: rnd(1.6, 2.8), fade: 1 });
    for (let i = 0, m = sc(42); i < m; i++) later(() => add({ x: x + rnd(-10, 10), y: y + 4, vy: 2.2, life: 26, c: '#7ab8ff', shape: 'drop', fade: 0 }), i * 38 * (42 / sc(42)));
    later(() => { add({ x: x + 3, y: y + 3, tx: x + rnd(-4, 4), ty: y + 22, life: 7, c: '#fffbd0', shape: 'bolt', keep: true }); flash = 0.4; shake(3); }, 520);
  }
  /** a grey poof (a bluff that got caught, or one that worked) */
  function poof(x, y, tint) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y);
    for (let i = 0, m = sc(10); i < m; i++) { const a = i / m * 6.283 + rnd(-0.2, 0.2), v = rnd(0.3, 0.8); add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.25, drag: 0.97, life: rnd(34, 50), c: tint || pick(['#8a8fa0', '#a9aebd', '#c9cdd8']), shape: 'puff', sz: rnd(2, 3.4) }); }
    for (let i = 0; i < 6; i++) add({ x, y, vx: rnd(-1.2, 1.2), vy: rnd(-1.4, -0.4), g: 0.05, life: 20, c: '#fff', shape: 'sq', fade: 1 });
  }
  /** a ring and a spray of embers for an all-in */
  function shock(x, y) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y);
    add({ x, y, r: 26, life: 24, c: '#ff9a3c', shape: 'ring', fade: 1 }); add({ x, y, r: 16, life: 18, c: '#ffe38a', shape: 'ring', fade: 1 });
    for (let i = 0, m = sc(18); i < m; i++) { const a = i / m * 6.283, v = rnd(0.8, 1.6); add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4, g: 0.05, drag: 0.96, life: rnd(24, 40), c: pick(['#ff9a3c', '#ffd24a', '#ff5a5a']), shape: 'sq', fade: 1 }); }
    shake(2);
  }
  /** a folded hand burns away, a pixel at a time: paper, a creeping white-hot edge, embers, then ash that falls and settles. `cards` = [{x, y, w, h, rot, up}] in table pixels. */
  function incinerate(cards) {
    if (quiet() || !ensure()) return false;
    let need = 0; cards.forEach(c => { const k = lv.stride; need += Math.ceil(Math.max(4, Math.round(c.w / S)) / k) * Math.ceil(Math.max(5, Math.round(c.h / S)) / k) * 1.5; });
    capX += need; setTimeout(() => { capX = Math.max(0, capX - need); }, 4500);
    cards.forEach(c => {
      const k = lv.stride, cw = Math.max(4, Math.round(c.w / S)), ch = Math.max(5, Math.round(c.h / S)), cx = px(c.x), cy = px(c.y), co = Math.cos(c.rot || 0), si = Math.sin(c.rot || 0);
      const ix = (Math.random() < 0.5 ? -0.5 : 0.5) * cw, iy = (Math.random() < 0.65 ? 0.5 : (Math.random() - 0.5)) * ch;   // where the flame starts: usually a bottom corner
      for (let i = 0; i < cw; i += k) for (let j = 0; j < ch; j += k) {
        const lx = (i + k / 2) - cw / 2, ly = (j + k / 2) - ch / 2, d = Math.hypot(lx - ix, ly - iy) + rnd(0, 2.6), t0 = d / 0.34;
        const base = c.up ? (Math.random() < 0.07 ? '#c8323c' : Math.random() < 0.06 ? '#2a2a2a' : pick(['#f4f0e6', '#ece6d6', '#f4f0e6'])) : (Math.random() < 0.1 ? '#c9a24a' : pick(['#322f2f', '#3b342e', '#3f3932']));
        add({ x: cx + lx * co - ly * si - (k > 1 ? 1 : 0), y: cy + lx * si + ly * co - (k > 1 ? 1 : 0), life: t0 + rnd(30, 56), t0, base, sz: k, shape: 'cell', bu: rgba(base), keep: true, die: p => {
          const r = Math.random();
          if (r < 0.2) add({ x: p.x, y: p.y, vx: rnd(-0.2, 0.2), vy: rnd(-0.15, 0.1), g: 0.02, life: rnd(22, 44), c: FL.em, shape: 'sq', twinkle: true, fade: 1 });
          else if (r < (lv.trail ? 0.62 : 0.45)) add({ x: p.x, y: p.y, vx: rnd(-0.22, 0.22), vy: rnd(-0.08, 0.14), g: 0.02, drag: 0.985, floor: p.y + rnd(5, 20), life: rnd(50, 100), c: pick(['#3a3330', '#2a2523', '#4a423c', '#554c45']), shape: 'sq', fade: 1 });
          else if (lv.trail && r < 0.78) add({ x: p.x, y: p.y, vx: rnd(-0.05, 0.05), vy: -rnd(0.1, 0.25), drag: 0.985, life: rnd(36, 60), c: '#6b6560', shape: 'puff', sz: 0.7, fade: 1 });
        } });
      }
      if (lv.glow) add({ x: cx, y: cy + ch * 0.1, r: Math.max(cw, ch) * 1.1, life: 80, c: '#000', shape: 'glow', keep: true });
    });
    return true;
  }

  /* ---------- other ways to lose a hand ----------
     Each takes the same card list as incinerate() and turns the card into its own pixels first (so it never just blinks out), then scatters them in its own way. */
  const cardBase = up => up ? (Math.random() < 0.07 ? '#c8323c' : Math.random() < 0.06 ? '#2a2a2a' : pick(['#f4f0e6', '#ece6d6', '#f4f0e6'])) : (Math.random() < 0.1 ? '#c9a24a' : pick(['#322f2f', '#3b342e', '#3f3932']));
    /** mode: 'explode' | 'stardust' | 'vortex' | 'collapse' | 'tvoff'. `to` = {x, y} (the pot, in table pixels) for the vortex. */
  function scatter(cards, mode, to) {
    if (quiet() || !ensure()) return false;
    let need = 0; cards.forEach(c => { const k = lv.stride; need += Math.ceil(Math.max(4, Math.round(c.w / S)) / k) * Math.ceil(Math.max(5, Math.round(c.h / S)) / k) * 2.2; });
    capX += need; setTimeout(() => { capX = Math.max(0, capX - need); }, 5200);
    cards.forEach(c => {
      const k = lv.stride, cw = Math.max(4, Math.round(c.w / S)), ch = Math.max(5, Math.round(c.h / S)), cx = px(c.x), cy = px(c.y), co = Math.cos(c.rot || 0), si = Math.sin(c.rot || 0);
      const tx = to ? px(to.x) : w / 2, ty = to ? px(to.y) : h / 2;
      if (mode === 'explode') { add({ x: cx, y: cy, r: 14, life: 16, c: '#fff', shape: 'ring', fade: 1 }); add({ x: cx, y: cy, r: 24, life: 22, c: FL.em, shape: 'ring', fade: 1 }); flash = Math.max(flash, 0.1); }
      if (mode === 'collapse') { const R = Math.max(cw, ch) * 0.75; add({ x: cx, y: cy, r: R, life: 34, c: '#b48cff', shape: 'iring', fade: 1, hold: 6 }); add({ x: cx, y: cy, r: R * 0.7, life: 30, c: '#ffffff', shape: 'iring', fade: 1, hold: 14 }); add({ x: cx, y: cy, r: 1, life: 58, c: '#ffffff', shape: 'core', fade: 0, keep: true, die: p => { flash = Math.max(flash, 0.12); add({ x: p.x, y: p.y, r: 9, life: 16, c: '#fff', shape: 'ring', fade: 1 }); add({ x: p.x, y: p.y, life: 14, c: '#e3d0ff', shape: 'star', fade: 1 }); } }); }
      if (mode === 'tvoff') { add({ x: cx, y: cy, r: 1, life: 44, c: '#ffffff', shape: 'tvline', cw, ch, fade: 0, keep: true, die: p => { flash = Math.max(flash, 0.08); add({ x: p.x, y: p.y, life: 12, c: '#fff', shape: 'star', fade: 1 }); } }); }
      for (let i = 0; i < cw; i += k) for (let j = 0; j < ch; j += k) {
        const lx = (i + k / 2) - cw / 2, ly = (j + k / 2) - ch / 2, x0 = cx + lx * co - ly * si - (k > 1 ? 1 : 0), y0 = cy + lx * si + ly * co - (k > 1 ? 1 : 0), base = cardBase(c.up);
        const o = { x: x0, y: y0, sz: k, base, keep: true, shape: 'sq' }, d = Math.hypot(lx, ly) || 1, ang = Math.atan2(y0 - cy, x0 - cx);
        if (mode === 'explode') {            // a blast from the middle of the card: the paper goes outward fast, falls, and the bits closest to the centre turn to fire
          const v = rnd(0.9, 3.1) * (1.15 - Math.min(0.5, d / (cw + ch)));
          Object.assign(o, { hold: d * 0.12, vx: Math.cos(ang) * v + rnd(-0.3, 0.3), vy: Math.sin(ang) * v - rnd(0.2, 1.2), g: 0.07, drag: 0.968, life: rnd(46, 90), c: Math.random() < 0.28 ? pick(FL.sp) : base, fade: 1, floor: y0 + rnd(10, 46), twinkle: Math.random() < 0.3 });
        } else if (mode === 'collapse') {     // a singularity: the card's pixels are pulled into its own centre on tightening spirals, the edges first, glowing violet-white as they fall in
          const dx = x0 - cx, dy = y0 - cy, r0 = Math.hypot(dx, dy) || 1, R = Math.hypot(cw, ch) / 2;
          Object.assign(o, { hold: (1 - r0 / R) * 10 + rnd(0, 4), c: Math.random() < 0.45 ? base : pick(['#e3d0ff', '#ff9be8', '#9fd8ff', '#ffffff', '#b48cff']), life: rnd(34, 52), fade: 1, trail: '#7a5cff', sw: { cx, cy, a: Math.atan2(dy, dx), r0, r: r0, w: 0.2, ys: 1 } });
          o.die = p => { if (Math.random() < 0.25) add({ x: p.x, y: p.y, life: 10, c: '#fff', shape: 'sq', fade: 1 }); };
        } else if (mode === 'tvoff') {        // an old television switching off: the picture squashes flat to a bright line (rows glitching sideways), then the line shrinks to a dot
          const jit = ((j * 7 + (c.x | 0)) % 5 === 0) ? rnd(-2.5, 2.5) : 0;
          Object.assign(o, { hold: 0, c: base, life: rnd(40, 46), fade: 0, tv: { x0, y0, cx, cy, base, jit } });
          o.die = p => { if (Math.random() < 0.4) add({ x: p.x, y: p.y, vx: rnd(-0.5, 0.5), vy: rnd(-0.5, 0.5), life: 12, c: '#bff4ff', shape: 'sq', fade: 1 }); };
        } else if (mode === 'stardust') {    // glittering motes in the table's own colours that curl up and wink out
          Object.assign(o, { hold: rnd(0, 10), vx: rnd(-0.25, 0.25), vy: -rnd(0.3, 0.9), g: -0.006, drag: 0.985, sway: rnd(0.2, 0.7), life: rnd(70, 140), c: Math.random() < 0.5 ? pick(FL.sp) : pick(['#fff', '#fff7c2', '#bff4ff']), fade: 1, twinkle: true });
        } else {                              // vortex: a spiral that winds the whole hand into the pot
          const dx = x0 - tx, dy = (y0 - ty) / 0.8;
          Object.assign(o, { hold: rnd(0, 9), c: Math.random() < 0.55 ? base : pick(FL.sp), life: rnd(46, 70), fade: 0, sw: { cx: tx, cy: ty, a: Math.atan2(dy, dx), r0: Math.hypot(dx, dy), r: Math.hypot(dx, dy), w: (Math.random() < 0.5 ? 1 : 1) * 0.1 } });
          o.die = p => add({ x: p.x, y: p.y, life: 14, c: '#ffe38a', shape: 'sq', fade: 1 });
        }
        add(o);
      }
      if (mode === 'explode') for (let i = 0, m = sc(10); i < m; i++) { const a = rnd(0, 6.283), v = rnd(1.4, 3.2); add({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6, g: 0.06, drag: 0.97, life: rnd(20, 40), c: pick(FL.sp), shape: 'sq', fade: 1, hold: 0 }); }
    });
    if (mode === 'explode') shake(3);
    return true;
  }
  /** a card hits the board: a shock ring along the table, dust that rolls out sideways, a few sparks. strength 1 = a street card, 2 = the river. */
  function impact(x, y, strength) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y); const st = strength || 1;
    add({ x, y, r: 14 * st, life: 14, c: '#fff', shape: 'ring', fade: 1 });
    for (let i = 0, m = sc(8 * st); i < m; i++) { const side = i % 2 ? 1 : -1; add({ x: x + side * rnd(2, 8), y: y + rnd(2, 8), vx: side * rnd(0.5, 1.5), vy: -rnd(0, 0.3), drag: 0.95, life: rnd(22, 36), c: pick(['#e9edf2', '#cfd6e0', '#b9c2d0']), shape: 'puff', sz: rnd(1.2, 2) * (st > 1 ? 1.3 : 1) }); }
    for (let i = 0, m = sc(6 * st); i < m; i++) { const a = -rnd(0.2, 2.9); add({ x, y, vx: Math.cos(a) * rnd(0.8, 2), vy: Math.sin(a) * rnd(0.8, 2), g: 0.08, drag: 0.97, life: rnd(14, 26), c: pick(GOLD), shape: 'sq', fade: 1 }); }
    flash = Math.max(flash, 0.04 * st);
  }
  /** a quick glint across a high card: a couple of stars on its face, and a bigger one for aces */
  function glint(box, big) {
    if (quiet() || !ensure()) return;
    const n = big ? 3 : 2; for (let i = 0; i < n; i++) later(() => add({ x: px(box.x + box.w * rnd(0.15, 0.85)), y: px(box.y + box.h * rnd(0.12, 0.8)), life: rnd(20, 30), c: pick(['#fff', '#fff7c2', '#bff4ff']), shape: 'star' }), i * 150);
  }

  /** a big raise: a streak of fire shoots from the player to the chips and leaves a trail of embers that drifts and fades over a second or two,
      then flames lick up from the chips. (fx, fy) = where the player is, (x, y) = the chips. tier 1 = over a quarter of the pot, 2 = about the pot, 3 = an overbet. */
  function flames(x, y, tier, fx, fy) {
    if (quiet() || !ensure()) return; x = px(x); y = px(y); tier = Math.max(1, Math.min(3, tier | 0));
    const sx = fx === undefined ? x : px(fx), sy = fy === undefined ? y : px(fy), cols = [FL.w, FL.h, FL.m, FL.h, FL.m, FL.d], heads = tier, dist = Math.hypot(x - sx, y - sy), life = Math.max(14, Math.min(34, dist / 3.2));
    for (let n = 0; n < heads; n++) {
      const off = (n - (heads - 1) / 2) * 3, nx = -(y - sy) / (dist || 1), ny = (x - sx) / (dist || 1);   // side-by-side streaks for the bigger raises
      add({ x: sx + nx * off, y: sy + ny * off, vx: (x - sx) / life, vy: (y - sy) / life, life, c: FL.w, shape: 'sq', sz: 2, keep: true,
        emit: (p, dt) => { for (let q = 0, m = sc(3 + tier); q < m; q++) add({ x: p.x + rnd(-1.5, 1.5), y: p.y + rnd(-1.5, 1.5), vx: rnd(-0.07, 0.07), vy: -rnd(0.02, 0.16), g: -0.0015, drag: 0.992, life: rnd(110, 300), c: pick(cols), shape: 'sq', sz: Math.random() < 0.3 ? 2 : 1, fade: 1, twinkle: Math.random() < 0.5 }); },
        die: p => { for (let q = 0, m = sc(8); q < m; q++) add({ x: p.x, y: p.y, vx: rnd(-0.9, 0.9), vy: -rnd(0.2, 1.1), g: 0.012, drag: 0.97, life: rnd(40, 110), c: pick(FL.sp), shape: 'sq', fade: 1, twinkle: true }); } });
    }
    const steps = 8 + tier * 4;
    for (let k = 0; k < steps; k++) later(() => { for (let q = 0, m = sc(3 + tier * 2); q < m; q++) add({ x: x + rnd(-8, 8), y: y + rnd(-1, 5), vx: rnd(-0.18, 0.18), vy: -rnd(0.5, 1.3 + tier * 0.25), g: -0.012, drag: 0.985, life: rnd(14, 26 + tier * 5), c: pick(cols), shape: 'sq', sz: Math.random() < 0.4 ? 2 : 1, fade: 1, twinkle: Math.random() < 0.3 }); }, life * 0.9 + k * 45);
    add({ x, y: y + 2, r: 18 + tier * 6, life: 70 + tier * 20 + life, c: '#000', shape: 'glow', keep: true });
    flash = Math.max(flash, 0.03 * tier); if (tier >= 3) shake(2);
  }
  /** a gold ring (with a few jewel-coloured comets for the very best hands) races around a pair of cards, then twinkles out. `box` = {x, y, w, h} in table pixels; tier 2 = the rainbow one. */
  function ring(box, tier) {
    if (quiet() || !ensure()) return false;
    const cx = px(box.x + box.w / 2), cy = px(box.y + box.h / 2), rx = px(box.w / 2) * 1.1, ry = px(box.h / 2) * 1.1;   // both radii scale together, so the ring keeps the cards' own proportions as it grows
    const cols = tier >= 2 ? ['#fff7c2', '#ffe38a', '#ff7ae0', '#5ae1ff', '#f3b44a', '#8aff7a', '#b58cff'] : ['#fff7c2', '#ffe38a', '#f3b44a', '#ffd24a'];
    const n = sc(10), a0 = rnd(0, 6.28);
    for (let i = 0; i < n; i++) add({ x: cx, y: cy, life: 150, c: cols[i % cols.length], shape: 'sq', sz: 2, keep: true, orb: { cx, cy, rx, ry, a: a0 + i / n * 6.283, w: 0.062 + i * 0.0015 }, die: p => add({ x: p.x, y: p.y, life: 24, c: i % 2 ? '#fff' : p.c, shape: 'star' }) });
    flash = Math.max(flash, 0.06); return true;
  }
  function shake(px_) {
    const t = document.getElementById('board'); if (!t || !t.animate || quiet()) return;
    t.animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(calc(-50% + ${-px_}px),calc(-50% + ${px_ * 0.6}px))` }, { transform: `translate(calc(-50% + ${px_}px),calc(-50% + ${-px_ * 0.6}px))` }, { transform: 'translate(-50%,-50%)' }], { duration: 300, easing: 'ease-out' });
  }
  function clear() { timers.forEach(clearTimeout); timers = []; ps = []; flash = 0; if (ctx) ctx.clearRect(0, 0, w, h); if (dirty) clearBox(); }
  PM.fx = { setLevel, active: () => on && !quiet(), level: () => lvName, theme: n => { FL = FLAME[n] || FLAME.vegas; flameU(); }, incinerate, scatter, flames, impact, glint, coins, firework, fireworks, confetti, sparkles, storm, poof, shock, ring, shake, clear, flash: v => { if (ensure()) { flash = Math.max(flash, v); start(); } }, enable: v => { on = !!v; if (!on) clear(); }, count: () => ps.length };
})(window);
