/* Table renderer + animation director. Consumes engine events. */
(function (root) {
  'use strict';
  /* prefers-reduced-motion: CSS animations are already collapsed; JS-driven (WAAPI) motion jumps to its end state too */
  try { const mq = window.matchMedia('(prefers-reduced-motion: reduce)'), nativeAnimate = Element.prototype.animate; if (nativeAnimate) Element.prototype.animate = function (kf, o) { if (!mq.matches) return nativeAnimate.call(this, kf, o); return nativeAnimate.call(this, kf, Object.assign({}, typeof o === 'number' ? {} : o, { duration: 1, delay: 0, iterations: 1 })); }; } catch (e) { /* old browser: keep default motion */ }
  const PM = root.PM, G = PM.gfx, S = PM.sfx;
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  const fmt = n => Math.abs(n) >= 1e6 ? '$' + (Math.round(n / 1e4) / 100).toString() + 'M' : '$' + Math.round(n).toLocaleString('en-US');   // seven digits become $1.25M so a big tournament stack still fits a nameplate
  const cfg = { speed: 1, reveal: false, hud: false, profiles: false, showWin: true, showHand: true, fx: true, handSecs: 0, stacks: true, voiceMute: false, faceoff: 'hero' };
  let game, table, seatsEl, boardEl, potBox, banner, dealerSay, fx, dealerBtn;
  let compact = false, seatEls = [], betEls = [], spotEls = [], rackEls = [], pos = [], W = 0, H = 0, sayTimer = 0, ro = null;
  /* every timer belongs to an "epoch" (one table session). init() starts a new epoch, so animations, sleeps and bubbles left over
     from the previous session can never draw onto the new table: sleeps reject with Abort, later() callbacks are dropped. */
  let epoch = 0;
  const wait = (ms) => { const e = epoch; return new Promise((res, rej) => setTimeout(() => e === epoch ? res() : rej(new PM.Abort()), Math.max(0, ms))); };
  const sleep = ms => wait(ms * cfg.speed);
  const sleepRaw = ms => wait(ms);
  const later = (fn, ms) => { const e = epoch; return setTimeout(() => { if (e === epoch) fn(); }, ms); };

  function bestFive(cards) {
    let best = -1, pick = null; const n = cards.length;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { // exclude two cards
      const h = cards.filter((_, i) => i !== a && i !== b); const sc = PM.eval.evalCards(h, 5); if (sc > best) { best = sc; pick = h; }
    }
    return pick;
  }

  function init(g) {
    epoch++; bq.length = 0; clearTimeout(placeT); if (PM.voice) PM.voice.stop(); clearTimeout(beatTimer); clearTimeout(sayTimer); pendingBeat = null; game = g; table = $('#table'); seatsEl = $('#seats'); boardEl = $('#board'); potBox = $('#potBox'); banner = $('#banner'); dealerSay = $('#dealerSay'); fx = $('#fx');
    setDealer(game.dealer);
    heat = {}; seatsEl.innerHTML = ''; seatEls = []; betEls.forEach(b => b.remove()); betEls = []; spotEls.forEach(b => b.remove()); spotEls = []; rackEls.forEach(r => r.remove()); rackEls = [];
    if (dealerBtn) dealerBtn.remove(); dealerBtn = el('div', 'dbtn', 'D'); dealerBtn.dataset.g = 'button'; dealerBtn.style.pointerEvents = 'auto'; dealerBtn.style.opacity = 0; table.appendChild(dealerBtn);
    game.seats.forEach((s, i) => {
      const d = el('div', 'seat' + (s.isHuman ? ' hero' : ''));
      d.innerHTML = `<div class="tag"></div><div class="hole"></div><div class="plate"><div class="heat">${FLAMES}</div><div class="av"></div><div class="who"><div class="nm"></div><div class="stk"></div><div class="sub"></div></div><div class="inv" title="Put in this hand"></div><div class="hl"></div></div><div class="hud"></div><div class="act"></div><div class="think"><i></i><i></i><i></i></div>`;
      setAvatar(d, s, i);
      seatsEl.appendChild(d); seatEls.push(d);
      const rk = el('div', 'rackwrap'); table.appendChild(rk); rackEls.push(rk);
      const sp = el('div', 'betspot'); table.appendChild(sp); spotEls.push(sp);
      const b = el('div', 'bet'); b.style.opacity = 0; table.appendChild(b); betEls.push(b);
    });
    boardEl.innerHTML = ''; for (let i = 0; i < 5; i++) boardEl.appendChild(el('div', 'slot'));
    layout(); game.seats.forEach(refreshSeat); fitAll(); setPot(0);
    clearInterval(avT); avT = setInterval(avTick, 110); setTimeout(() => $$('#seats .av').forEach(a => { if (a.dataset.xs && (PM.avX || {})[a.dataset.pid]) new Image().src = a.dataset.xs; }), 4000);   // the extra-mood sheets load a moment after the table appears
    if (!ro) { ro = new ResizeObserver(() => { layout(); fitAll(); }); ro.observe(table); }
  }

  function setAvatar(d, s, i) {
    const av = $('.av', d);
    if (!s.isHuman && s.persona && s.persona.img) {
      /* the portrait is a stack: the base photo plus eyes-shut, mouth-open, delighted and gutted frames that fade in on top (same trick as the dealer) */
      const base = s.persona.img, st = 'width:100%;height:100%;object-fit:cover;object-position:50% 18%';
      const sh = (PM.avSheets || {})[s.persona.id];   // blink, talk, win, lose live side by side in one sheet; the extra moods (smirk, gasp...) arrive lazily in a second one
      av.innerHTML = `<img class="a0" src="${base}" alt="" draggable="false" style="${st}">` + (sh ? sh.map(k => `<div class="af a-${k}" style="background:url(${base.replace('.jpg', '_anim.jpg')}) ${(AVF.indexOf(k) * 100 / 3).toFixed(3)}% 0/400% auto no-repeat"></div>`).join('') : '');
      av.dataset.pid = s.persona.id; av.dataset.xs = base.replace('.jpg', '_x.jpg');
      $('.a0', av).addEventListener('error', () => { ($('.avi', av) || av).innerHTML = G.avatar(s.persona.av, i); });
      $$('.af', av).forEach(im => im.addEventListener('error', () => im.remove()));
    }
    else if (s.isHuman && PM.me && PM.me.img()) { const HD = { skin: '#e2b48c', hair: 'short', hc: '#2b1d12', acc: 'none', shirt: '#e6c36a' }; av.innerHTML = `<img class="a0" src="${PM.me.img()}" alt="" draggable="false" style="width:100%;height:100%;object-fit:cover;object-position:50% 18%">`; $('.a0', av).addEventListener('error', () => { ($('.avi', av) || av).innerHTML = G.avatar(HD, 'h' + i); }); }
    else av.innerHTML = s.isHuman ? G.avatar({ skin: '#e2b48c', hair: 'short', hc: '#2b1d12', acc: 'none', shirt: '#e6c36a' }, 'h' + i) : G.avatar(s.persona.av, i);
      { const w = el('div', 'avi'); while (av.firstChild) w.appendChild(av.firstChild); av.appendChild(w); }   // the portrait is clipped round inside .avi, so the stack ring can sit outside it
  }
  /* picking a new character mid-game changes the portrait on the table straight away */
  function setHero() { try { if (game && game.seats[0] && seatEls[0]) setAvatar(seatEls[0], game.seats[0], 0); } catch (e) { } }
  if (PM.me) PM.me.onHero(() => setHero());
  /* ---- opponents come alive: blink now and then, move their mouth while a speech bubble is up, grin when they win a pot, wince when they lose one ---- */
  const AVF = ['blink', 'talk', 'win', 'lose']; let avT = 0;
  /* win streaks ("he's heating up"): consecutive hands won, per player; any hand played without winning resets it */
  const FLAMES = [4, 14, 24, 34, 46, 58, 68, 78, 90].map((x, i) => `<i style="--x:${x}%;--r:${(i % 3 - 1) * 7}deg;--d:${(-0.13 * i).toFixed(2)}s;--t:${(0.55 + (i * 37 % 5) * 0.09).toFixed(2)}s;--s:${(0.8 + (i * 53 % 4) * 0.12).toFixed(2)}"></i>`).join('');
  let heat = {};
  const heatKey = s => s.id + '|' + ((s.persona && s.persona.name) || s.name);
  const HEAT = [null, null, ['HEATING UP!', 2], ['ON FIRE!', 3], ['INFERNO!', 4]];
  function heatApply(d) {
    const won = new Set(d.awards.filter(a => a.amount > 0).map(a => a.seat.id)), hs = game.handSeats || [];
    hs.forEach(x => { const k = heatKey(x); heat[k] = won.has(x.id) && !x.out ? (heat[k] || 0) + 1 : 0; });
    game.seats.forEach(x => { if (!hs.includes(x)) heat[heatKey(x)] = 0; });
    later(() => game.seats.forEach(x => {
      const el_ = seatEls[x.id]; if (!el_) return; const n = heat[heatKey(x)] || 0, lv = n >= 4 ? 4 : n, was = +el_.dataset.heat || 0;
      if (lv < 2 && was >= 2) S.snuff();
      if (lv >= 2) { el_.dataset.heat = lv; $('.hl', el_).textContent = '🔥 ' + n; } else { delete el_.dataset.heat; $('.hl', el_).textContent = ''; }
      if (lv >= 2 && (n > was || n >= 4)) {
        const pop = el('div', 'heatpop lv' + lv, n >= 5 ? 'INFERNO ×' + n : HEAT[lv][0]), tr = table.getBoundingClientRect(), pr = $('.plate', el_).getBoundingClientRect(); pop.style.left = Math.max(tr.width * 0.24, Math.min(tr.width * 0.76, pr.left + pr.width / 2 - tr.left)) + 'px'; pop.style.top = Math.max(tr.height * 0.12, pr.top - tr.top) + 'px'; table.appendChild(pop); setTimeout(() => pop.remove(), 1900);
        S.heat(lv);
      }
    }), 1100);
  }
  /* the extra moods live in one lazily loaded sheet per character; the layer for a mood is only created the first time it is needed */
  function avLoad(av, kind) {
    const xk = PM.avXK || [], i = xk.indexOf(kind), have = ((PM.avX || {})[av.dataset.pid] || []);
    if (i < 0 || have.indexOf(kind) < 0 || $('.a-' + kind, av)) return;
    const dv = el('div', 'af a-' + kind); dv.style.background = `url(${av.dataset.xs}) ${(i * 100 / (xk.length - 1)).toFixed(3)}% 0/${xk.length * 100}% auto no-repeat`; ($('.avi', av) || av).appendChild(dv);
  }
  const avHas = (sd, kind) => { const d = seatEls[sd.id], av = d && $('.av', d); return !!(av && !sd.isHuman && ($('.a-' + kind, av) || ((PM.avX || {})[av.dataset.pid] || []).indexOf(kind) >= 0)); };
  /* a passing look (smirk, gasp, side-eye...) that never cuts across a win/lose moment */
  function avReact(sd, kind, ms, p) {
    if (!sd || (p !== undefined && Math.random() > p)) return; const d = seatEls[sd.id], av = d && $('.av', d); if (!av || sd.isHuman || !avHas(sd, kind)) return;
    const now = performance.now(); if (d._mood && now < d._moodUntil && /^(win|lose)$/.test(d._mood)) return;
    avLoad(av, kind); d._mood = kind; d._moodUntil = now + ms;
  }
  const avPick = (sd, kinds) => { const ok = kinds.filter(k => avHas(sd, k)); return ok.length ? ok[Math.floor(Math.random() * ok.length)] : null; };
  function avMood(list, kind, ms) {
    const now = performance.now();
    list.forEach(sd => { const d = seatEls[sd.id], av = d && $('.av', d); if (!av || sd.isHuman || !$('.af', av)) return; avLoad(av, kind); d._mood = kind; d._moodUntil = now + ms; av.classList.remove('m-win', 'm-lose'); void av.offsetWidth; av.classList.add('m-' + kind); });
  }
  function avTick() {
    if (document.hidden || !table || !table.isConnected) return; const now = performance.now();
    seatEls.forEach((d, si) => {
      const av = d && $('.av', d); if (!av || !$('.af', av)) return; let f = null;
      if (d._mood && now < d._moodUntil) f = d._mood;
      else {
        if (d._mood) { d._mood = null; av.classList.remove('m-win', 'm-lose'); }
        if (Math.random() < 0.011 && !d.querySelector('.bubble') && !d.classList.contains('out') && game && game.seats[si]) {   // an idle glance every ten seconds or so
          const sd = game.seats[si], k = avPick(sd, d.classList.contains('folded') ? ['yawn', 'sideL', 'sideR', 'content'] : ['sideL', 'sideR', 'think', 'smirk']); if (k) avReact(sd, k, 1100 + Math.random() * 900);
        }
        if (d._blinkAt === undefined) d._blinkAt = now + 600 + Math.random() * 4200;
        if (now > d._blinkAt) { d._shutUntil = now + 130; d._blinkAt = now + (Math.random() < 0.16 ? 260 : 2600 + Math.random() * 4200); }
        if (now < (d._shutUntil || 0)) f = 'blink'; else if (d.querySelector('.bubble') && Math.random() < 0.6) f = 'talk';
      }
      if (f !== d._f) { d._f = f; $$('.af', av).forEach(im => { im.style.opacity = im.classList.contains('a-' + f) ? 1 : 0; }); }
    });
  }
  /* the dealer is three stacked portraits (base, eyes shut, mouth open) so a still picture can breathe, blink and talk */
  let dTalkUntil = 0, dTick = 0, dBlinkAt = 0, dShutUntil = 0;
  function setDealer(dl) {
    const f = $('.dealerFig'); if (!dl) { f.innerHTML = G.dealerSVG(); return; }
    f.innerHTML = `<div class="dfx"><img class="d0" src="${dl.img}" alt="${dl.name}" draggable="false"><img class="d1" src="${dl.img.replace('.jpg', '_blink.jpg')}" alt="" draggable="false"><img class="d2" src="${dl.img.replace('.jpg', '_talk.jpg')}" alt="" draggable="false"></div><span class="dname">${dl.name}<small>Dealer</small></span>`;
    $$('.d1,.d2', f).forEach(im => im.addEventListener('error', () => im.style.display = 'none'));
    $('.d0', f).addEventListener('error', () => { f.innerHTML = G.dealerSVG(); });
    dTalkUntil = 0; dBlinkAt = performance.now() + 1800;
    clearInterval(dTick); dTick = setInterval(dealerTick, 110);
  }
  function dealerTick() {
    if (document.hidden) return;   // nothing to animate in a background tab
    const f = $('.dealerFig'); if (!f || !table || !table.isConnected) return; const b = $('.d1', f), m = $('.d2', f), now = performance.now();
    if (now > dBlinkAt) { dShutUntil = now + 130; dBlinkAt = now + (Math.random() < 0.16 ? 260 : 2600 + Math.random() * 3800); }
    const talking = now < dTalkUntil || !!(PM.voice && PM.voice.busy && PM.voice.busy() && cfg.commentary === 'voice' && !cfg.voiceMute);
    f.classList.toggle('talking', talking);
    const shut = now < dShutUntil; if (b) b.style.opacity = shut ? 1 : 0;
    if (m) m.style.opacity = !shut && talking && Math.random() < 0.6 ? 1 : 0;
  }
  /* ---- the river in an all-in: the room goes quiet, a drumroll builds, the table leans in, the last card turns over slowly, then a thud ---- */
  let zoomAnim = null;
  const fxOn = () => !!(PM.fx && PM.fx.active() && cfg.fx !== false && cfg.speed >= 0.2);
  async function riverBeat() {
    if (!fxOn()) { table.classList.add('hush'); await sleep(1000); table.classList.remove('hush'); return false; }
    const b = $('#board'); table.classList.add('slowmo'); S.drumroll && S.drumroll(2.2); dealerDo('lean');
    /* only the board leans in (a small element, so it is cheap): scaling the whole table made phones stutter */
    if (b && b.animate) zoomAnim = b.animate([{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: 'translate(-50%,-50%) scale(1.1)' }], { duration: 2200, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    await sleepRaw(1500); return true;   // the card is dealt for the last 0.7 s of the roll, so the cut and the thud land as it arrives
  }
  function riverImpact() {
    S.thud && S.thud(); if (PM.fx) { PM.fx.flash && PM.fx.flash(0.35); }
    table.classList.remove('slowmo');
    if (zoomAnim) { const z = zoomAnim, b = $('#board'); zoomAnim = null; z.cancel(); if (b && b.animate) b.animate([{ transform: 'translate(-50%,-50%) scale(1.1)' }, { transform: 'translate(-50%,-50%) scale(1)' }], { duration: 450, easing: 'ease-out' }); }
    if (PM.fx) PM.fx.shake(4);
  }
  /** a short physical beat from the dealer: 'deal' flick, 'nod', 'shake', 'lean' (big pot / all-in) */
  function dealerDo(kind) {
    const f = $('.dealerFig .dfx'); if (!f || !f.animate || cfg.speed >= 8) return;
    const K = {
      deal: [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(4%) rotate(-2.5deg) scale(1.02)', offset: .4 }, { transform: 'translateY(0) rotate(0)' }],
      nod: [{ transform: 'translateY(0)' }, { transform: 'translateY(6%) scale(1.02)', offset: .25 }, { transform: 'translateY(0)', offset: .5 }, { transform: 'translateY(5%) scale(1.02)', offset: .75 }, { transform: 'translateY(0)' }],
      shake: [{ transform: 'rotate(0)' }, { transform: 'rotate(-3deg) translateX(-2%)', offset: .2 }, { transform: 'rotate(3deg) translateX(2%)', offset: .5 }, { transform: 'rotate(-2deg) translateX(-1%)', offset: .75 }, { transform: 'rotate(0)' }],
      lean: [{ transform: 'scale(1)' }, { transform: 'scale(1.07) translateY(3%)', offset: .3 }, { transform: 'scale(1.07) translateY(3%)', offset: .75 }, { transform: 'scale(1)' }],
    }[kind]; if (!K) return;
    f.animate(K, { duration: kind === 'deal' ? 230 : kind === 'lean' ? 900 : 700, easing: 'ease-in-out' });
  }
  function angles(N, maxA) {
    maxA = maxA || 152;
    const m = N - 1, out = [0]; if (m <= 0) return out;
    if (m === 1) return [0, 150];
    const nl = Math.ceil(m / 2), nr = m - nl, t0 = N >= 6 ? 52 : Math.min(70, 360 / N * 0.95);
    const lin = (n, a, b) => n === 1 ? [(a + b) / 2 + 12] : Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
    lin(nl, t0, maxA).forEach(a => out.push(a)); lin(nr, t0, maxA).reverse().forEach(a => out.push(360 - a));
    return out;
  }
  /* shrink text to fit its box (down to a floor), then wrap as a last resort; never an ellipsis */
  function fit(e, floor) {
    e.style.fontSize = ''; e.style.whiteSpace = 'nowrap'; e.style.lineHeight = ''; if (!e.clientWidth || !e.textContent) return;
    const base = parseFloat(getComputedStyle(e).fontSize); let s = 1;
    while (e.scrollWidth > e.clientWidth + 0.5 && s > floor) { s -= 0.04; e.style.fontSize = (base * s) + 'px'; }
    if (e.scrollWidth > e.clientWidth + 0.5) { e.style.whiteSpace = 'normal'; e.style.lineHeight = '1.05'; }
  }
  function fitAll() { $$('.seat .nm').forEach(e => fit(e, 0.74)); $$('.seat .sub').forEach(e => fit(e, 0.8)); }
  /* Tidy chips: opponents get one small tower hugging their nameplate (folded players show none); you keep your full rack. Default on phones. */
  const tidy = () => !!cfg.stacks && (cfg.stackMode === 'tidy' || (cfg.stackMode !== 'full' && compact));
  const PILL = true;   // desktop/landscape tables are a pill too (set false for the old oval)
  function layout() {
    if (!table) return;
    W = table.clientWidth; H = table.clientHeight; if (!W || !H) return;
    const N = game.seats.length, portrait = H > W * 0.9; document.body.classList.toggle('pp', portrait && W <= 560); if (compact !== portrait) { compact = portrait; rackEls.forEach(r => r._sig = ''); game.seats.forEach(refreshSeat); }
    let u = portrait ? Math.min(W / 42, H / 55) : Math.min(W / 88, H / 54);   // phones: a stadium table, scaled up about 10%
    u *= N > 6 ? Math.pow(6 / N, portrait ? 0.45 : 0.3) : 1;
    if (!portrait && H < 400) u = Math.min(u * 1.12, W / 78);   // a phone on its side: the table is wide and short, so everything on it can grow
    u = Math.max(4.2, Math.min(15, u));
    table.style.setProperty('--u', u + 'px'); table.style.setProperty('--dd', (u * (portrait ? 8.8 : (H < 400 ? 9.4 : 12.4))) + 'px');
    const cw = Math.max(32, Math.min(portrait ? W / 6.5 : W / 12, u * (portrait ? 8 : 6.8))); table.style.setProperty('--cw', cw + 'px');
    const cx = W / 2, cy = H * 0.5, rx = W * (portrait ? 0.44 : 0.425), ry = H * (portrait ? 0.385 : 0.36);
    table.classList.toggle('stadium', portrait); table.classList.toggle('pill', !portrait && PILL);
    if (portrait) { const r = W * 0.46; table.style.setProperty('--rr', r + 'px'); table.style.setProperty('--rr2', (r - W * 0.021) + 'px'); table.style.setProperty('--rf', (r - W * 0.02) + 'px'); table.style.setProperty('--rg', (r - W * 0.094) + 'px'); }
    else ['--rr', '--rr2', '--rf', '--rg'].forEach(k => table.style.removeProperty(k));
    let ang = angles(N, portrait ? 136 : 152);
    if (portrait && N <= 7) ang = ang.map(a => { const b = a > 180 ? 360 - a : a; let nb = b; if (b > 78 && b < 112) nb = 118; else if (b >= 112) nb = Math.min(152, b + 14); return a > 180 ? 360 - nb : nb; });
    const half = u * (portrait ? (W <= 560 ? 4.6 : 6.5) : 6.6);
    /* portrait: seats ride a stadium (two straight sides, round ends); a seat's angle becomes a fraction of the way round from your seat to the dealer. Landscape keeps the ellipse. */
    const rs = Math.min(rx, ry), hs = Math.max(0, ry - rs), qd = Math.PI * rs / 2, Lh = Math.PI * rs + 2 * hs;
    const onStadium = a => { const right = a > 180, s = (right ? 360 - a : a) / 180 * Lh; let x, y;
      if (s <= qd) { const f = s / rs; x = -rs * Math.sin(f); y = hs + rs * Math.cos(f); } else if (s <= qd + 2 * hs) { x = -rs; y = hs - (s - qd); } else { const f = (s - qd - 2 * hs) / rs; x = -rs * Math.cos(f); y = -hs - rs * Math.sin(f); }
      return { x: cx + (right ? -x : x), y: cy + y }; };
    /* landscape is a pill: the same walk round, turned on its side (straight top and bottom, round ends) */
    const hsH = Math.max(0, rx - ry), LhH = Math.PI * ry + 2 * hsH;
    const onPill = a => { const right = a > 180, s = (right ? 360 - a : a) / 180 * LhH; let x, y;
      if (s <= hsH) { x = -s; y = ry; } else if (s <= hsH + Math.PI * ry) { const f = (s - hsH) / ry; x = -hsH - ry * Math.sin(f); y = ry * Math.cos(f); } else { x = -hsH + (s - hsH - Math.PI * ry); y = -ry; }
      return { x: cx + (right ? -x : x), y: cy + y }; };
    pos = ang.map(a => { if (portrait) { const p = onStadium(a); return { x: Math.max(half, Math.min(W - half, p.x)), y: p.y }; } if (PILL) { const p = onPill(a); return { x: Math.max(half, Math.min(W - half, p.x)), y: p.y }; } const t = a * Math.PI / 180; return { x: Math.max(half, Math.min(W - half, cx - rx * Math.sin(t))), y: cy + ry * Math.cos(t) }; });
    relax();
    const cxc = cx, cyc = H * 0.46;
    seatEls.forEach((d, i) => {
      d.style.left = pos[i].x + 'px'; d.style.top = pos[i].y + 'px'; d.classList.toggle('rs', pos[i].x > W / 2);
      const b = betEls[i], k = i === 0 ? 0.42 : 0.52;
      b.style.left = (pos[i].x + (cxc - pos[i].x) * k) + 'px'; b.style.top = (pos[i].y + (cyc - pos[i].y) * k - (i === 0 ? u * 5 : 0)) + 'px'; b.style.transform = 'translate(-50%,-50%)';
    });
    placeRacks(); placeBets(); placeDealerBtn(false);
  }
  /* The ring puts every seat in a sensible place; this pass only fixes collisions (seat on seat, seat on the dealer, the pot or the board) by sliding the smaller offender along the shortest way out. You never move. */
  function relax() {
    const N = pos.length; if (N < 2 || seatEls.length < N) return;
    const tr = table.getBoundingClientRect(), rel = e => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { l: r.left - tr.left, t: r.top - tr.top, r: r.right - tr.left, b: r.bottom - tr.top } : null; };
    const sz = seatEls.map(d => ({ w: d.offsetWidth, h: d.offsetHeight })), obs = [rel($('.dealerFig')), rel($('#board')), rel($('#potBox'))].filter(Boolean).map(o => ({ l: o.l - 4, t: o.t - 3, r: o.r + 4, b: o.b + 3 }));
    const box = i => ({ l: pos[i].x - sz[i].w / 2, r: pos[i].x + sz[i].w / 2, t: pos[i].y - sz[i].h / 2, b: pos[i].y + sz[i].h / 2 });
    const pen = (a, b) => ({ x: Math.min(a.r, b.r) - Math.max(a.l, b.l), y: Math.min(a.b, b.b) - Math.max(a.t, b.t) });
    pos[0].y = Math.min(pos[0].y, H - sz[0].h / 2 - 2 - (document.body.classList.contains('pp') ? (parseFloat(table.style.getPropertyValue('--u')) || 8) * 0.9 : 0));   // you stay on the table even on a short screen
    for (let it = 0; it < 80; it++) {
      let moved = false;
      for (let i = 1; i < N; i++) {
        for (const o of obs) { const a = box(i), p = pen(a, o); if (p.x > 1 && p.y > 1) {
          /* the shortest way out that still leaves the seat on the table */
          const w = sz[i].w, h = sz[i].h, opts = [[o.l - a.r - 1, 0], [o.r - a.l + 1, 0], [0, o.t - a.b - 1], [0, o.b - a.t + 1]].filter(m => { const x = pos[i].x + m[0], y = pos[i].y + m[1]; return x - w / 2 >= 5 && x + w / 2 <= W - 5 && y - h / 2 >= 2 && y + h / 2 <= H - 2; });
          const m = (opts.length ? opts : [[0, o.b - a.t + 1]]).reduce((q, r) => (Math.abs(r[0]) + Math.abs(r[1]) < Math.abs(q[0]) + Math.abs(q[1]) ? r : q)); pos[i].x += m[0]; pos[i].y += m[1]; moved = true; } }
        for (let j = 0; j < N; j++) { if (j === i || (j > 0 && j < i)) continue; const a = box(i), b = box(j), p = pen(a, b); if (p.x > 4 && p.y > 6) {
          const k = j === 0 ? 1 : 0.5, hor = p.x < p.y, sgn = hor ? ((a.l + a.r) / 2 < (b.l + b.r) / 2 ? -1 : 1) : ((a.t + a.b) / 2 < (b.t + b.b) / 2 ? -1 : 1), d = (hor ? p.x : p.y) * k;
          if (hor) { pos[i].x += sgn * d; if (j) pos[j].x -= sgn * d; } else { pos[i].y += sgn * d; if (j) pos[j].y -= sgn * d; } moved = true; } }
        for (let j = 1; j < N; j++) { pos[j].x = Math.max(sz[j].w / 2 + 9, Math.min(W - sz[j].w / 2 - 9, pos[j].x)); pos[j].y = Math.max(sz[j].h / 2 + 3, Math.min(H - sz[j].h / 2 - 3, pos[j].y)); }
      }
      if (!moved) break;
    }
  }
  /* Bet chips sit on the line from each seat to the pot. Keep them clear of the pot label, action tags (RAISE TO / FOLD), name plates, your cards and each other. */
  function placeBets() {
    if (!table || !betEls.length || !pos.length) return;
    const tr = table.getBoundingClientRect(), u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8, cxc = W / 2, cyc = H * 0.46;
    const rel = e => { const r = e.getBoundingClientRect(); return { l: r.left - tr.left, t: r.top - tr.top, r: r.right - tr.left, b: r.bottom - tr.top }; };
    const inter = (a, c) => Math.max(0, Math.min(a.r, c.r) - Math.max(a.l, c.l)) * Math.max(0, Math.min(a.b, c.b) - Math.max(a.t, c.t));
    const vis = e => e && e.getBoundingClientRect().width > 0;
    if (document.body.classList.contains('pp') && vis(boardEl)) { const kids = [...boardEl.children].filter(vis), bb = kids.length ? Math.max(...kids.map(k => rel(k).b)) : rel(boardEl).b; table.style.setProperty('--lane', Math.round(bb + u * 0.9) + 'px'); }
    const plates = seatEls.map(d => $('.plate', d)).map(e => vis(e) ? rel(e) : null);
    const hp = plates[0], zone = hp ? { l: (hp.l + hp.r) / 2 - u * 9.7, r: (hp.l + hp.r) / 2 + u * 9.7, t: hp.t - u * 10, b: hp.t + u * 2.3 } : null;
    const fixed = []; // [rect, weight, owner seat or -1]
    const pot = vis(potBox) ? rel(potBox) : null; if (pot) fixed.push([pot, 3, -1]); { const df = $('.dealerFig'); if (vis(df)) { const r = rel(df); fixed.push([{ l: r.l - u, t: r.t - u, r: r.r + u, b: r.b + u }, 6, -1]); } } { const bd = vis(boardEl) ? rel(boardEl) : null; if (bd) fixed.push([bd, 0.5, -1]); }
    if (zone) fixed.push([zone, 3, -1]);
    seatEls.forEach((d, j) => { if (plates[j]) fixed.push([plates[j], 2, j]); });
    // Fixed painted bet spots: one per seat, found once against plates, pot and your hand zone, so a bet always lands in the same visible ring.
    const done = [], gw = u * 5.6, gh = u * 6;
    betEls.forEach((b, i) => {
      const p = pos[i], sp = spotEls[i]; if (!p || !sp) return;
      const k0 = i === 0 ? 0.42 : 0.52, dy0 = i === 0 ? u * 5 : 0;
      const at = (k, off) => { const dx = cxc - p.x, dy = cyc - p.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L; return [p.x + dx * k + nx * off, p.y + dy * k + ny * off - dy0]; };
      const cands = []; for (let k = 0.28; k <= 0.9; k += 0.06) for (const off of [0, 2.6, -2.6, 4.8, -4.8, 7.5, -7.5]) cands.push([k, off * u]); cands.sort((a, c) => (Math.abs(a[0] - k0) * 6 + Math.abs(a[1]) / u * 0.5) - (Math.abs(c[0] - k0) * 6 + Math.abs(c[1]) / u * 0.5));
      let best = null;
      for (const [k, off] of cands) {
        const [x, y] = at(k, off), r = { l: x - gw / 2, r: x + gw / 2, t: y - gh / 2, b: y + gh / 2 }; let sc = 0;
        fixed.forEach(([f, w, o]) => { sc += inter(r, f) * w; }); done.forEach(d => { sc += inter(r, d) * 2; });
        if (r.l < 2) sc += (2 - r.l) * gh * 3; if (r.r > W - 2) sc += (r.r - W + 2) * gh * 3;
        sc /= gw * gh; if (!best || sc < best.sc) best = { x, y, sc, r }; if (sc < 0.02) break;
      }
      done.push(best.r); sp.style.left = best.x + 'px'; sp.style.top = best.y + 'px'; sp.style.width = sp.style.height = (u * 5.2) + 'px';
      b.style.transition = 'none'; b.style.left = best.x + 'px'; b.style.top = best.y + 'px'; void b.offsetWidth; b.style.transition = '';
    });
  }
  let placeQ = 0; let placeT = 0; const schedPlace = () => { clearTimeout(placeT); placeT = setTimeout(() => { if (game) { placeRacks(); placeBets(); } }, 520);   // after the pot label / tags finish their pop-in, so we measure where they really end up
    if (placeQ) return; placeQ = requestAnimationFrame(() => { placeQ = 0; placeRacks(); placeBets(); }); };
  function placeRacks() {
    if (!table || !rackEls.length || !seatEls.length) return;
    const tr = table.getBoundingClientRect(), u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8, cxc = W / 2, cyc = H * 0.46;
    const rel = e => { const r = e.getBoundingClientRect(); return { l: r.left - tr.left, t: r.top - tr.top, r: r.right - tr.left, b: r.bottom - tr.top }; };
    const union = els => els.map(rel).filter(r => r.r - r.l > 0).reduce((a, r) => a ? { l: Math.min(a.l, r.l), t: Math.min(a.t, r.t), r: Math.max(a.r, r.r), b: Math.max(a.b, r.b) } : r, null);
    const inter = (a, c) => a && c ? Math.max(0, Math.min(a.r, c.r) - Math.max(a.l, c.l)) * Math.max(0, Math.min(a.b, c.b) - Math.max(a.t, c.t)) : 0;
    const plates = seatEls.map(d => { const pl = $('.plate', d); return pl && pl.getBoundingClientRect().width ? rel(pl) : null; });
    const heroCards = plates[0] ? [{ l: (plates[0].l + plates[0].r) / 2 - u * 9.7, r: (plates[0].l + plates[0].r) / 2 + u * 9.7, t: plates[0].t - u * 10, b: plates[0].t + u * 2.3 }] : [];   // where your two cards sit (fixed relative to your plate, so it holds before the deal)
    const put = (i, x, y, away) => { const rk = rackEls[i]; rk.style.left = x + 'px'; rk.style.top = y + 'px'; rk._away = away; rk._x = x; rk._y = y; };
    seatEls.forEach((d, i) => {
      const pl = plates[i], p = pos[i]; if (!pl || !p) return;
      const pcx = (pl.l + pl.r) / 2, pw = pl.r - pl.l, pb = pl.b, vx = cxc - p.x, vy = cyc - p.y, L = Math.hypot(vx, vy) || 1;
      const T = tidy() && i !== 0, below = !T && i !== 0 && vy / L > 0.62, low = !T && compact && i !== 0 && !below && p.y > cyc + u * 3; let x, y;
      if (T) { const sd = vx >= 0 ? 1 : -1; x = pcx + sd * (pw / 2 + u * 1.5); y = pb + u * 0.4; } else if (below) { x = pcx; y = pb + u * (compact ? 4.6 : 5.6); } else if (low) { const sd = vx >= 0 ? 1 : -1; x = pcx + sd * (pw / 2 + u * 3.6); y = pl.t + u * 0.8; } else { const sd = i === 0 ? -1 : (vx >= 0 ? 1 : -1); x = pcx + sd * (pw / 2 + u * (i === 0 ? 5.4 : 4.4)); y = pb - u * 0.1; }
      put(i, x, y, below ? 0 : (x < pcx ? -1 : 1));
    });
    // Never let an opponent's chips cover your cards, your name plate, another plate or leave the table: measure each rack and try nearby spots.
    const heroRack = () => union([...rackEls[0].querySelectorAll('.col')]);
    seatEls.forEach((d, i) => {
      if (i === 0 || !plates[i]) return; const rk = rackEls[i], cols = [...rk.querySelectorAll('.col')]; if (!cols.length) return;
      const pl = plates[i], pcx = (pl.l + pl.r) / 2, pw = pl.r - pl.l, vx = cxc - pos[i].x, sd = vx >= 0 ? 1 : -1, hr = heroRack();
      const forbid = heroCards.map(r => [r, 3]).concat([[plates[0], 3], [hr, 2]], plates.map((r, j) => j === i || j === 0 ? null : [r, 1]).filter(Boolean));
      const score = () => { const r = union(cols); if (!r) return 0; let sc = 0; forbid.forEach(([f, w]) => { sc += inter(r, f) * w; }); const a = (r.r - r.l) * (r.b - r.t) || 1; if (r.l < 2) sc += (2 - r.l) * (r.b - r.t) * 3; if (r.r > W - 2) sc += (r.r - W + 2) * (r.b - r.t) * 3; return sc / a; };
      const x0 = rk._x, y0 = rk._y, r0 = union(cols), h = r0 ? r0.b - r0.t : u * 4;
      const cand = [[x0, y0], [pcx - sd * (pw / 2 + u * 1.5), y0], [pcx, pl.b + h + u * 0.5], [pcx + sd * (pw / 2 - u), pl.b + h + u * 0.5], [pcx - sd * (pw / 2 - u), pl.b + h + u * 0.5], [pcx + sd * (pw / 2 + u * 1.5), pl.b + h + u * 1.4], [pcx, pl.t - u * 0.2]];
      let best = null; for (const [x, y] of cand) { put(i, x, y, x < pcx ? -1 : 1); const sc = score(); if (!best || sc < best.sc) best = { x, y, sc }; if (sc < 0.02) break; }
      put(i, best.x, best.y, best.x < pcx ? -1 : 1);
    });
  }
  function placeDealerBtn(anim) {
    if (!dealerBtn || game.button === undefined || !game.handSeats) return;
    const i = game.button, u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8;
    const p = pos[i], cxc = W / 2, cyc = H * 0.46;
    let vx = cxc - p.x, vy = cyc - p.y; const L = Math.hypot(vx, vy) || 1; vx /= L; vy /= L;
    const px = -vy, py = vx;
    if (i === 0) { dealerBtn.style.left = (p.x + u * 11) + 'px'; dealerBtn.style.top = (p.y - u * 4) + 'px'; return; }
    const side = (p.x < cxc ? 1 : -1) * Math.sign(vx || 1);
    dealerBtn.style.left = (p.x + vx * u * 7.2 + px * u * 3.4 * side - u * 1.2) + 'px';
    dealerBtn.style.top = (p.y + vy * u * 7.2 + py * u * 3.4 * side - u * 1.2) + 'px';
  }

  function refreshSeat(s) {
    const d = seatEls[s.id]; if (!d) return;
    $('.nm', d).textContent = s.isHuman ? 'You' : (s.persona && s.persona.name) || s.name;
    $('.stk', d).textContent = s.out && s.stack <= 0 ? 'Sitting out' : fmt(s.stack);
    { const iv = $('.inv', d); iv.textContent = s.total > 0 && !s.out && game.pot > 0 ? fmt(s.total) : ''; }
    $('.sub', d).textContent = s.isHuman ? '' : (cfg.profiles && s.persona ? s.persona.style.replace(/-/g, '\u2011') : '');
    d.classList.toggle('folded', !!s.folded && !s.out); d.classList.toggle('out', !!s.sittingOut); if (spotEls[s.id]) spotEls[s.id].classList.toggle('on', s.bet > 0 && !s.out); d.classList.toggle('isbtn', game.button === s.id && !!game.handSeats && game.handSeats.includes(s));
    { const tg = $('.tag', d); tg.textContent = s.position && game.handSeats && game.handSeats.includes(s) ? s.position : ''; if (tg.textContent) tg.dataset.g = 'pos:' + s.position; else delete tg.dataset.g; }
    const st = s.stats; $('.hud', d).dataset.g = 'vpip'; $('.hud', d).textContent = st.hands > 3 ? `${Math.round(100 * st.vpip / st.hands)}/${Math.round(100 * st.pfr / st.hands)}` : '';
    document.body.classList.toggle('showhud', cfg.hud);
    const b = betEls[s.id], u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8;
    if (s.bet > 0 && !s.out) {
      const grew = s.bet > (b._v || 0); b._v = s.bet; b.innerHTML = ''; b.appendChild(G.chipStackEl(s.bet, 1, { seed: 'bet' + s.id, scale: compact ? 0.72 : 1 })); b.appendChild(el('div', 'amt', fmt(s.bet))); b.style.opacity = 1; schedPlace();
      const rk = rackEls[s.id]; if (grew && rk && rk._x != null && b.animate && cfg.speed < 8) { const dx = rk._x - parseFloat(b.style.left), dy = rk._y - parseFloat(b.style.top); b.animate([{ transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.8)`, opacity: .2 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1.18)' }); settle(b); }
    } else { b.style.opacity = 0; b._v = 0; }
    { const rw = rackEls[s.id], S = PM.stacks; if (rw && S) {
      const style = s.isHuman || tidy() ? 'neat' : S.styleFor(s.persona), sig = s.stack + '|' + style + '|' + game.bb + '|' + (cfg.stacks ? 1 : 0) + '|' + (compact ? 1 : 0) + '|' + (tidy() ? 1 : 0) + '|' + game.seats.length;
      if (rw._sig !== sig) { const grew = rw._sig && s.stack > (rw._stk || 0); rw._sig = sig; rw._stk = s.stack; rw.innerHTML = ''; if (cfg.stacks && s.stack > 0) rw.appendChild(S.rackEl(S.plan(s.stack, s.stack / game.bb), { style, seed: s.isHuman ? 'hero' : (s.persona && s.persona.id) || 's' + s.id, scale: s.isHuman ? (compact ? 1.1 : 1.2) : tidy() ? (game.seats.length > 7 ? 0.56 : 0.64) : (compact ? (game.seats.length > 7 ? 0.68 : 0.8) : 1), maxCols: s.isHuman ? (compact ? 4 : 6) : tidy() ? 3 : compact ? 4 : 6, away: rw._away })); if (grew) settle(rw); schedPlace(); }
      rw.classList.toggle('out', !!s.sittingOut); rw.classList.toggle('folded', !!s.folded && !s.out); rw.classList.toggle('tidy', tidy() && !s.isHuman); } }
    { const av = $('.av', d); if (av) { let r = $('.ring', av); if (!r) { av.insertAdjacentHTML('beforeend', '<svg class="ring" viewBox="0 0 100 100"><circle class="rb" cx="50" cy="50" r="46.5"/><circle class="rf" cx="50" cy="50" r="46.5" pathLength="100"/></svg>'); r = $('.ring', av); }
      const lead = Math.max.apply(null, game.seats.map(x => x.stack)) || 1, f = Math.max(0, Math.min(1, s.stack / lead)); $('.rf', r).style.strokeDasharray = (f * 100) + ' 100'; r.classList.toggle('low', s.stack < game.bb * 30); } }   // how deep this stack is next to the chip leader
    fit($('.nm', d), 0.74); fit($('.sub', d), 0.8);
  }
  function setAct(s, text, cls) { const a = $('.act', seatEls[s.id]); if (text && document.body.classList.contains('pp')) text = String(text).replace(/^raise to /i, 'Raise ').replace(/^bet to /i, 'Bet '); a.textContent = text || ''; a.className = 'act' + (text ? ' on ' + (cls || '') : ''); schedPlace(); }
  function setPot(n, extra) {
    const pb = $('.potamt'), pc = $('.potchips'); pc.innerHTML = '';
    if (n > 0) { pc.appendChild(G.chipStackEl(n, 1, { bb: n / game.bb, style: 'neat', pot: true, seed: 'pot', scale: 1.1 })); pb.textContent = 'Pot ' + fmt(n); pb.classList.add('on'); if (n > (setPot._n || 0)) settle(pc); } else pb.classList.remove('on');
    setPot._n = n; schedPlace();
  }
  /* dealer commentary (helpful + funny); returns true if it spoke */
  function dsay(text, ms) {
    const cue = PM.commentary.takeCue ? PM.commentary.takeCue() : null;
    if (!text || !cfg.commentary || cfg.commentary === 'off') return false;
    clearTimeout(beatTimer); const parts = text.split('\u2016'), V = PM.voice, vid = game.dealer && game.dealer.id, voice = cfg.commentary === 'voice' && !cfg.voiceMute;
    const pack = voice && V && V.status(vid) === 'ok';
    /* with a recorded voice, each beat is spoken by whole clips: the fact's cue (if any) or the aside/quip matched by its text; numbers stay on screen only */
    const refs = parts.map((t, i) => { if (!pack) return []; if (i === 0 && cue && cue.fact.length) return cue.fact.filter(r => V.has(vid, r)); const r = V.lookup(vid, t); return r ? [r] : []; });
    const dur = (t, first, i) => Math.max(first ? (t.length > 70 ? 6500 : 5000) : (t.length > 70 ? 12000 : 10000), pack ? V.dur(vid, refs[i]) + 800 : 0); // the fact gives way to the joke quickly; the joke stays long. tap to advance
    const shown = t => { const r = game.board.length >= 3 ? t.replace(/^(Flop|Turn|River): [^.]*\.\s*/, '') : t; return r || t; }; // the cards are already on the felt, so the bubble skips reading them out
    say(shown(parts[0]), dur(parts[0], !!parts[1], 0)); if (!pack) dTalkUntil = performance.now() + Math.min(4200, 600 + parts[0].length * 48);
    if (pack && refs[0].length) V.play(vid, refs[0]);
    pendingBeat = parts[1] ? cut => { pendingBeat = null; say(parts[1], dur(parts[1], false, 1)); if (!pack) dTalkUntil = performance.now() + Math.min(4200, 600 + parts[1].length * 48); if (pack) V.play(vid, refs[1], { cut: cut === true }); } : null;
    if (pendingBeat) beatTimer = later(pendingBeat, dur(parts[0], true, 0) + 150);
    if (voice && !pack && (!V || V.status(vid) !== 'loading')) PM.commentary.speak(parts.join(' '), game.dealer); return true;
  }
  /* a recorded voice is slower than a fast game: before the next street or award line, let the current clip finish (capped) rather than cut it off */
  async function voiceGate() { const V = PM.voice; if (!V || cfg.commentary !== 'voice' || cfg.voiceMute || !V.busy()) return; for (let t = 0; t < 4500 && V.busy(); t += 100) await sleepRaw(100); }
  let beatTimer = null, pendingBeat = null;
  document.addEventListener('click', e => { if (!e.target.closest('#dealerSay') || !dealerSay) return; e.stopPropagation(); if (pendingBeat) { clearTimeout(beatTimer); pendingBeat(true); } else dismissSay(); });
  function dismissSay() { if (PM.voice) PM.voice.stop(); clearTimeout(sayTimer); dealerSay.classList.remove('on'); }
  /* Once cards are on the board the bubble drops into the felt band just below them (never over the cards), and shrinks to fit that band. */
  function placeSay() {
    const low = game && game.board.length >= 3, tr = table.getBoundingClientRect();
    dealerSay.style.fontSize = ''; dealerSay.style.top = ''; dealerSay.classList.toggle('low', !!low);
    if (!low) return;
    const br = boardEl.getBoundingClientRect(), hb = $('.seat.hero .hbadge') || $('.seat.hero .plate'), hr = hb ? hb.getBoundingClientRect() : null;
    const top = br.bottom - tr.top + 4, room = Math.max(34, Math.min(64, hr ? hr.top - br.bottom - 8 : 48));
    dealerSay.style.top = top + 'px'; let fs = parseFloat(getComputedStyle(dealerSay).fontSize);
    while (dealerSay.getBoundingClientRect().height > room && fs > 9) { fs -= 0.5; dealerSay.style.fontSize = fs + 'px'; }
  }
  function say(text, ms) {
    clearTimeout(beatTimer); pendingBeat = null; dealerSay.textContent = text; dealerSay.classList.add('on'); placeSay(); clearTimeout(sayTimer); sayTimer = setTimeout(() => dealerSay.classList.remove('on'), ms || 2200);
  }
  /** keep a speech bubble inside the table and off the dealer's face: above the seat by default, below it for seats near the top, nudged sideways at the edges */
  function placeBubble(b, d, s) {
    b.style.animation = 'none';
    const tr = table.getBoundingClientRect(), clamp = () => {
      const br = b.getBoundingClientRect(); let shift = 0;
      if (br.left < tr.left + 6) shift = tr.left + 6 - br.left; else if (br.right > tr.right - 6) shift = tr.right - 6 - br.right;
      if (shift) { b.style.marginLeft = shift + 'px'; b.style.setProperty('--ax', (-shift) + 'px'); }
    };
    const avoid = [$('.dealerFig'), $('#potBox .potamt'), $('#dealerSay.on'), ...$$('.seat.hero .hole .card')].filter(Boolean).map(e => e.getBoundingClientRect());
    const inter = (a, c) => Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
    const tryIt = below => { b.classList.toggle('below', below); b.style.marginLeft = ''; b.style.setProperty('--ax', '0px'); clamp(); const r = b.getBoundingClientRect(); let p = 0;
      if (r.top < tr.top + 2) p += (tr.top + 2 - r.top) * 300; if (r.bottom > tr.bottom - 2) p += (r.bottom - tr.bottom + 2) * 300; avoid.forEach(o => { p += inter(r, o); }); return p; };
    const pref = !!(pos[s.id] && pos[s.id].y < H * 0.34), a = tryIt(pref), c = tryIt(!pref); if (a <= c) tryIt(pref);
    b.style.animation = '';
  }
  /* on a phone one speech bubble at a time: the next waits its turn instead of piling on top of the last */
  const bq = []; const bubbleBusy = () => $$('#seats .bubble').length > 0;
  const pumpBubbles = () => { if (bubbleBusy()) return; const n = bq.shift(); if (n) n(); };
  const queueBubble = fn => { if (W >= 560 || !bubbleBusy()) return false; bq.push(fn); if (bq.length > 2) bq.shift(); return true; };
  function chat(s, text) {
    const d = seatEls[s.id]; if (!d || !text) return; if (queueBubble(() => chat(s, text))) return; $$('.bubble:not(.blurt)', d).forEach(x => x.remove()); PM.talk && PM.talk.noteSpoke();
    const b = el('div', 'bubble chatb', text.replace(/</g, '&lt;')); d.appendChild(b); d.style.zIndex = 40; placeBubble(b, d, s);
    const life = Math.min(13000, Math.max(7000, 3800 + text.length * 95)); b.style.animationDelay = '0s,' + (life - 500) + 'ms';
    later(() => { b.remove(); if (!$$('.bubble', d).length) d.style.zIndex = ''; later(pumpBubbles, 350); }, life); // real time, whatever the game speed: long enough to read
  }
  function blurt(s, text) {
    const d = seatEls[s.id]; if (!d || !text) return; if (queueBubble(() => blurt(s, text))) return;
    $$('.bubble.blurt', d).forEach(b => b.remove()); PM.talk && PM.talk.noteSpoke();
    const b = el('div', 'bubble blurt', text.replace(/</g, '&lt;')); d.appendChild(b); d.style.zIndex = 40; placeBubble(b, d, s);
    b.style.animationDelay = '0s,10300ms'; later(() => { b.remove(); d.style.zIndex = ''; later(pumpBubbles, 350); }, 10800);
  }
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function rectCenter(e) { const r = e.getBoundingClientRect(), t = table.getBoundingClientRect(); return { x: r.left + r.width / 2 - t.left, y: r.top + r.height / 2 - t.top }; }
  function dealerPoint() { const t = table.getBoundingClientRect(), u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8; return { x: W / 2, y: u * 7.2 }; }
  /** flop, turn and river cards are thrown from high above and slam into the felt: a hard drop, a squash on landing, dust and a shake */
  function slamIn(card, from, str) {
    if (!fxOn()) return flyIn(card, from, 460);
    const to = rectCenter(card), dx = from.x - to.x, dy = from.y - to.y, spin = Math.random() * 50 - 25, hi = Math.min(120, W * 0.3), dur = 520;
    dealerDo('deal');
    const a = card.animate([
      { transform: `translate(${dx}px,${dy}px) scale(.4) rotate(${spin * 3}deg)`, '--lift': '40px', opacity: .15, offset: 0 },
      { transform: `translate(${dx * 0.3}px,${dy * 0.3 - hi}px) scale(1.5) rotate(${spin}deg)`, '--lift': '46px', opacity: 1, offset: .42, easing: 'cubic-bezier(.55,0,.9,.4)' },
      { transform: 'translate(0,0) scale(.94,1.1) rotate(0deg)', '--lift': '8px', opacity: 1, offset: .72 },
      { transform: 'translate(0,2px) scale(1.12,.86)', '--lift': '0px', opacity: 1, offset: .8 },
      { transform: 'scale(.98,1.03)', offset: .9 },
      { transform: 'none', opacity: 1, offset: 1 }], { duration: dur, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'backwards' });
    later(() => { try { const c = rectCenter(card); PM.fx.impact(c.x, c.y + card.offsetHeight * 0.35, str); PM.fx.shake(str > 1 ? 4 : 2.2); if (str > 1 && S.thud) S.thud(); } catch (e) { } }, dur * 0.74);
    return a;
  }
  /** now and then a high card (J, Q, K, A) on the board or in a hand glints */
  let glintT = 0;
  function glintLoop() {
    if (glintT) return; glintT = setInterval(() => {
      try {
        if (!fxOn() || document.hidden) return;
        const hi = $$('#board .card.up, .seat .hole .card.up').filter(c => c.dataset.c !== undefined && (c.dataset.c >> 2) >= 9); if (!hi.length || Math.random() < 0.35) return;
        const c = hi[Math.floor(Math.random() * hi.length)], r = c.getBoundingClientRect(), tr = table.getBoundingClientRect();
        PM.fx.glint({ x: r.left - tr.left, y: r.top - tr.top, w: r.width, h: r.height }, (c.dataset.c >> 2) === 12);
      } catch (e) { }
    }, 1500);
  }
  function flyIn(card, from, dur, delay) {
    const to = rectCenter(card), dx = from.x - to.x, dy = from.y - to.y, spin = Math.random() * 120 - 60, lift = Math.min(40, Math.hypot(dx, dy) * 0.12) * (dx > 0 ? -1 : 1);
    dealerDo('deal');
    const tilt = fxOn() ? 52 : 0;   // the card leaves the dealer lying almost flat to the camera and levels out as it lands; its shadow tightens as it comes down
    return card.animate([
      { transform: `translate(${dx}px,${dy}px) scale(.42) rotate(${spin}deg) perspective(700px) rotateX(${tilt}deg)`, '--lift': '34px', opacity: .15, offset: 0 },
      { transform: `translate(${dx * 0.42}px,${dy * 0.42 - 14}px) scale(.8) rotate(${spin * 0.35}deg) perspective(700px) rotateX(${tilt * 0.45}deg)`, '--lift': '24px', opacity: 1, offset: .5 },
      { transform: `translate(${-dx * 0.03}px,${-dy * 0.03}px) scale(1.05) rotate(${-spin * 0.04}deg) perspective(700px) rotateX(${-tilt * 0.08}deg)`, '--lift': '6px', opacity: 1, offset: .86 },
      { transform: 'none', '--lift': '0px', opacity: 1, offset: 1 }], { duration: dur || 420, delay: delay || 0, easing: 'cubic-bezier(.25,.75,.3,1)', fill: 'backwards' });
  }
  /** chips dropping onto the felt one column at a time */
  function settle(box) {
    if (!box || !box.animate) return;
    $$('.col', box).forEach((c, i) => {
      c.animate([{ translate: '0 -0.7em', opacity: 0 }, { translate: '0 0.08em', opacity: 1, offset: .62 }, { translate: '0 0', opacity: 1 }], { duration: 300, delay: i * 55, easing: 'ease-out', fill: 'backwards' });
      if (cfg.speed < 8) { const w = (2.2 + Math.min(2.6, (+getComputedStyle(c).getPropertyValue('--n') || 1) * 0.35)) * (i % 2 ? -1 : 1);   // a tall stack sways more after it lands, then settles
        c.animate([{ rotate: '0deg' }, { rotate: w + 'deg', offset: .22 }, { rotate: -w * 0.62 + 'deg', offset: .5 }, { rotate: w * 0.28 + 'deg', offset: .76 }, { rotate: '0deg' }], { duration: 760, delay: 270 + i * 55, easing: 'ease-out' }); }
    });
  }
  /** the pot stack is shoved off the table toward the winner: the columns tip over and slide away just before the chips fly */
  function tipPot(dir) {
    try {
      const pc = $('.potchips'); if (!pc || !pc.animate || !fxOn() || cfg.speed >= 8 || !pc.querySelector('.col')) return;
      const gh = pc.cloneNode(true); gh.style.pointerEvents = 'none'; pc.parentNode.insertBefore(gh, pc.nextSibling);
      $$('.col', gh).forEach((c, i) => c.animate([{ rotate: '0deg', translate: '0 0', opacity: 1 }, { rotate: dir * (28 + (i % 3) * 9) + 'deg', translate: `${dir * 0.5}em 0`, opacity: 1, offset: .55, easing: 'ease-in' }, { rotate: dir * (86 + (i % 2) * 14) + 'deg', translate: `${dir * 2.4}em 0.9em`, opacity: 0 }], { duration: 520, delay: i * 45, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' }));
      setTimeout(() => gh.remove(), 900);
    } catch (e) { }
  }
  const buzz = p => { try { if (cfg.haptics !== false && navigator.vibrate) navigator.vibrate(p); } catch (e) { } };

  function clearHand() {
    seatEls.forEach(d => { $('.hole', d).innerHTML = ''; d.classList.remove('winner', 'turn'); $$('.bubble', d).forEach(b => b.remove()); });
    $$('.slot,.card', boardEl).forEach(e => e.remove()); for (let i = 0; i < 5; i++) boardEl.appendChild(el('div', 'slot'));
    banner.innerHTML = ''; clearReveal(); game.seats.forEach(s => { setAct(s, ''); });
  }
  /* a folded hand leaves one of five ways, picked at random (never the same twice running); the burn is the original and comes up most often */
  let lastFold = '', foldTake = 0;
  function pickFold() { const bag = ['burn', 'burn', 'explode', 'stardust', 'collapse', 'tvoff'].filter(m => m !== lastFold); return lastFold = bag[Math.floor(Math.random() * bag.length)]; }
  /** fold = the cards burn away (pixel effect); returns false when effects are off so the old fly-away plays instead */
  function burnCards(hc) {
    if (!fxOn() || !hc.length) return false;
    const tr = table.getBoundingClientRect(), list = hc.map(c => { const r = c.getBoundingClientRect(), m = (() => { try { return new DOMMatrix(getComputedStyle(c).transform); } catch (e) { return null; } })(); return { x: r.left + r.width / 2 - tr.left, y: r.top + r.height / 2 - tr.top, w: c.offsetWidth, h: c.offsetHeight, rot: m ? Math.atan2(m.b, m.a) : 0, up: c.classList.contains('up') }; });
    const mode = pickFold(), pr = potBox.getBoundingClientRect(); let ok;
    if (mode === 'burn') ok = PM.fx.incinerate(list); else ok = PM.fx.scatter(list, mode, { x: pr.left + pr.width / 2 - tr.left, y: pr.top + pr.height / 2 - tr.top });
    if (!ok) return false; hc.forEach(c => { c.style.transition = 'none'; c.style.opacity = 0; }); return true;
  }
  /** a strong starting hand (the top ~8%: pairs from 66 up, AJs+, ATs, AQo+, KQs...) gets a gold ring racing around it; the very best (AA, KK, QQ) add jewel-coloured comets */
  function heroShine(hero) {
    try {
      if (!fxOn() || !hero || !hero.hole || hero.hole.length !== 2) return;
      const cls = PM.odds.classKey(hero.hole[0], hero.hole[1]), pre = PM.PREFLOP[cls]; if (!pre || !(pre.pct <= 0.082)) return;
      later(() => {
        const cs = holeCards(hero); if (cs.length < 2) return; const tr = table.getBoundingClientRect(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        cs.forEach(c => { const r = c.getBoundingClientRect(); x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); });
        if (PM.fx.ring({ x: x0 - tr.left, y: y0 - tr.top, w: x1 - x0, h: (y1 - y0) * 0.78 }, pre.rank <= 2 ? 2 : 1)) S.shine();
      }, 700);
    } catch (e) { console.error('heroShine', e); }
  }
  function holeCards(s) { return $$('.card', $('.hole', seatEls[s.id])); }
  /* the all-in face-off: who is in it, and what it must never cover (the board and your own cards) */
  function foPair() {
    const mode = cfg.faceoff || 'hero'; if (mode === 'off' || !PM.faceoff || !fxOn()) return null;
    const live = game.seats.filter(s => !s.folded && !s.out); if (live.length < 2) return null;
    const hero = live.find(s => s.isHuman); if (mode === 'hero' && !hero) return null;
    const rest = live.filter(s => s !== hero).sort((a, b) => (b.total || 0) - (a.total || 0)), list = (hero ? [hero] : []).concat(rest).slice(0, 4);   // everyone still in the hand, up to four, biggest stacks in first
    return list.length >= 2 ? list : null;
  }
  const foKeep = () => { const r = [boardEl.getBoundingClientRect()], h = game.seats[0]; if (h && !h.out && seatEls[h.id]) holeCards(h).forEach(c => r.push(c.getBoundingClientRect())); return r; };
  function foStart() { if (PM.faceoff && PM.faceoff.active()) return false; const pr = foPair(); return !!(pr && PM.faceoff.start(game, pr, foKeep)); }

  function highlightBest(s) {
    const best = bestFive(s.hole.concat(game.board)).map(String), ids = new Set(best.map(Number));
    const mark = (card) => { const c = +card.dataset.c; card.classList.toggle('hit', ids.has(c)); card.classList.toggle('dim', !ids.has(c)); };
    holeCards(s).forEach(mark); $$('.card', boardEl).forEach(mark);
  }
  function clearHighlights() { $$('.card.hit,.card.dim').forEach(c => c.classList.remove('hit', 'dim')); }

  /* ---------- after you fold: the bots' cards face up with live win odds (study view; never another human's cards) ---------- */
  let peekOn = false, peekKey = '';
  const isHumanSeat = s => s.isHuman || s.remote || (s.persona && /^(friend\d|host$)/.test(s.persona.id));
  const peekClear = () => { peekOn = false; peekKey = ''; $$('.peq').forEach(e => e.parentNode && e.parentNode.removeChild(e)); };
  function peekRender() {
    if (!peekOn || !cfg.foldReveal || !game) return;
    if (!game.seats[0].folded) { peekClear(); return; }   // a stale flag must never turn the bots' cards over while you are still in
    const strip = () => $$('.peq').forEach(e => e.parentNode && e.parentNode.removeChild(e));
    const live = game.seats.filter(s => !s.folded && !s.out); if (live.length < 2) { strip(); return; }
    const known = s => !isHumanSeat(s) && s.hole && s.hole.length === 2 && s.hole.every(c => typeof c === 'number' && c >= 0);
    live.forEach(s => { if (!known(s)) return; holeCards(s).forEach((c, k) => { if (!c.classList.contains('up')) { G.setCard(c, s.hole[k]); later(() => c.classList.add('up'), k * 140); } }); });
    if (!live.every(known)) { strip(); return; }   // a human is still live and their cards are secret, so any percentage would be a guess
    const deadCards = []; game.seats.forEach(s => { if ((s.folded || s.out) && s.hole && s.hole.length) s.hole.forEach(c => { if (typeof c === 'number' && c >= 0) deadCards.push(c); }); });   // cards that are out of play can't come on the board
    const pkey = live.map(s => s.id).join() + '|' + game.board.join() + '|' + deadCards.join(); if (pkey === peekKey && $('.peq')) return;   // nothing changed since the last calculation (checks, calls, bets): don't re-run 1,400 simulations
    peekKey = pkey;
    const eq = PM.odds.knownEq(live.map(s => s.hole), game.board, 1400, deadCards);
    live.forEach((s, i) => { const d = seatEls[s.id]; let b = $('.peq', d); if (!b) { b = document.createElement('div'); b.className = 'peq'; d.appendChild(b); } const pct = Math.round(eq[i] * 100); b.textContent = pct + '%'; b.dataset.lv = pct >= 60 ? 'hi' : pct <= 25 ? 'lo' : 'mid'; });
  }
  async function onEvent(type, d) {
    if (type === 'hand_start' || type === 'showdown' || type === 'award') peekClear();   // before the animation, so no percentage hangs over the result
    await onEvent0(type, d);
    if (type === 'hand_start' || type === 'showdown' || type === 'hand_end' || type === 'award') peekClear();
    else if (type === 'action' && d.seat && d.seat.isHuman && d.action.type === 'fold' && cfg.foldReveal) { peekOn = true; peekRender(); }
    else if (peekOn && (type === 'action' || type === 'street')) peekRender();
  }
  async function onEvent0(type, d) {
    switch (type) {
      case 'hand_start': {
        if (PM.faceoff) PM.faceoff.end(true);
        foldTake = Math.floor(Math.random() * 4);
        parts = []; if (fx) { const x = fx.getContext('2d'); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, fx.width, fx.height); x.restore(); }
        clearHand(); clearSpot(); PM.fx && PM.fx.clear(); game.seats.forEach(refreshSeat); dealerBtn.style.opacity = 1; placeDealerBtn(true); setPot(0);
        { if (!dsay(PM.commentary.handStart(game), 4600)) { const q = PM.dealers && PM.dealers.quip(game.dealer); say(q || 'New hand · Shuffling', q ? 2600 : 2200); } } S.shuffle(); await sleep(650); break;
      }
      case 'blinds': { game.seats.forEach(refreshSeat); S.chip(2); say(d.straddleIdx >= 0 ? `Blinds ${fmt(game.sb)} / ${fmt(game.bb)} · ${game.seats[d.straddleIdx].name} straddles ${fmt(game.bb * 2)}` : `Blinds ${fmt(game.sb)} / ${fmt(game.bb)}`, d.straddleIdx >= 0 ? 3000 : 2200); await sleep(d.straddleIdx >= 0 ? 700 : 420); break; }
      case 'deal_hole': {
        say('Cards in the air', 1600);
        const from = dealerPoint(); const order = d.order;
        for (let r = 0; r < 2; r++) for (const i of order) {
          const s = game.seats[i], hole = $('.hole', seatEls[i]);
          const c = G.cardEl((s.isHuman || (cfg.reveal && !s.remote)) ? s.hole[r] : undefined, false); hole.appendChild(c); // opponents' identities never enter the DOM until shown down
          flyIn(c, from, 380); S.deal(); await sleep(95);
        }
        await sleep(260);
        const hero = game.seats.find(s => s.isHuman);
        for (const s of game.seats) if (!s.out && (s.isHuman || (cfg.reveal && !s.remote))) {
          holeCards(s).forEach((c, k) => { G.setCard(c, s.hole[k]); later(() => c.classList.add('up'), k * 140); }); if (s.isHuman) S.flip();
        }
        glintLoop(); heroShine(hero); await sleep(520); break;
      }
      case 'turn': {
        const s = d.seat; seatEls.forEach((x, i) => x.classList.toggle('turn', i === s.id)); setAct(s, '');
        if (!s.isHuman) { const big = d.info && d.info.toCall > 0 && d.info.toCall >= (d.info.pot || game.pot || 1) * 0.5; avReact(s, big ? 'worry' : 'think', 1500 + Math.random() * 900, big ? 0.7 : 0.55); } else { buzz(18);   // (the chime itself is played by app.js, once the coach has an opinion to colour it with)
           if (!(PM.panel && PM.panel.state.level === 'blind' && !PM.panel.state.peek)) dsay(PM.commentary.heroTurn(d.info, game), 4200); }
        break;
      }
      case 'action': {
        const s = d.seat, a = d.action; seatEls[s.id].classList.remove('turn');
        let txt = '', cls = '';
        if (a.type === 'fold') { txt = 'Fold'; cls = 'fold'; S.hiss(foldTake); const hc = holeCards(s); if (!burnCards(hc)) hc.forEach(c => c.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(0,-${W * 0.1}px) rotate(20deg)`, opacity: 0 }], { duration: 380, fill: 'forwards' })); }
        else if (a.type === 'check') { txt = 'Check'; S.check(); }
        else if (a.type === 'call') { txt = 'Call ' + fmt(a.amount); S.chip(3); }
        else { txt = (a.isBet ? 'Bet ' : 'Raise to ') + fmt(a.to); cls = 'raise'; if (a.allIn) { txt = 'ALL-IN ' + fmt(a.to); S.allin(); } else S.chip(4); }
        setAct(s, txt, cls); refreshSeat(s); setPot(game.pot);
        { const rest = game.seats.filter(x => x !== s && !x.isHuman && !x.out && !x.folded);
          if (a.allIn) { avReact(s, 'glare', 2200, 0.6); rest.forEach(x => later(() => avReact(x, 'gasp', 1500, 0.4), 150 + Math.random() * 500)); }
          else if (cls === 'raise') avReact(s, 'smirk', 1700, 0.3);
          else if (a.type === 'fold') avReact(s, game.street === 'preflop' ? 'yawn' : avPick(s, ['sideL', 'sideR', 'yawn']), 1600, 0.3);
          else if (a.type === 'check') avReact(s, 'content', 1300, 0.12); }
        if (cls === 'raise' && !a.allIn && fxOn()) { const add = a.amount || 0, before = game.pot - add; if (before >= game.bb * 4 && add > before * 0.25) { const tier = add >= before * 1.5 ? 3 : add >= before * 0.75 ? 2 : 1, b = betEls[s.id]; later(() => { try { const c = rectCenter(b), f = rectCenter($('.plate', seatEls[s.id]) || seatEls[s.id]); PM.fx.flames(c.x, c.y, tier, f.x, f.y); b.classList.add('hot'); later(() => b.classList.remove('hot'), 1900); if (tier >= 2 && S.sizzle) S.sizzle(); } catch (e) { } }, 90); } }
        if (a.allIn) { if (fxOn()) { const c = rectCenter($('.plate', seatEls[s.id])); PM.fx.shock(c.x, c.y); } dealerDo('lean'); dsay(PM.commentary.allIn(s, a, game), 4600); } else if (s.isHuman && a.type === 'fold') dsay(PM.commentary.heroFold(d.info), 4200);
        const line = PM.AI.chat(s, a.allIn ? 'allin' : a.type === 'fold' && game.street !== 'preflop' ? 'fold' : ''); if (line) chat(s, line);
        await sleep(a.type === 'fold' ? 300 : 520); break;
      }
      case 'street': {
        await voiceGate(); let slow = false; S.street(d.cards ? d.cards.length : 1);
        // sweep bets into the pot
        const pc = rectCenter(potBox);
        betEls.forEach((b, i) => { if (+b.style.opacity > 0) { const c = rectCenter(b); b.animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(calc(-50% + ${pc.x - c.x}px),calc(-50% + ${pc.y - c.y}px)) scale(.6)`, opacity: 0.2 }], { duration: 420, easing: 'ease-in' }); } });
        S.chip(3); await sleep(380);
        game.seats.forEach(s => { betEls[s.id].style.opacity = 0; setAct(s, s.folded ? '' : (s.allIn ? 'All-in' : ''), s.allIn ? 'raise' : ''); });
        if (d.runout) {   // no more betting is possible: everyone still in turns their cards face up before the board runs out, like on TV
          let any = false;
          for (const s of game.seats) { if (s.folded || s.out || s.isHuman || !s.hole || s.hole.length < 2 || s.hole[0] == null) continue; holeCards(s).forEach((c, k) => { if (c.classList.contains('up') || s.hole[k] == null) return; G.setCard(c, s.hole[k]); later(() => c.classList.add('up'), k * 120); any = true; }); }
          if (any) { S.reveal(); await sleep(700); }
        }
        if (d.runout) { if (foStart()) await sleep(1700); if (PM.faceoff && PM.faceoff.active()) PM.faceoff.street(d.street); }
        if (d.runout) { say('All-in · Running the board', 1800); await sleep(1100); if (d.street === 'river') slow = await riverBeat(); }
        const burn = el('div', 'card'); burn.style.cssText = 'position:absolute;left:' + (W * 0.5) + 'px;top:' + (W * 0.02) + 'px;--cw:' + (parseFloat(getComputedStyle(table).getPropertyValue('--cw')) * 0.8) + 'px;z-index:9';
        burn.innerHTML = '<div class="inner"><div class="front"></div><div class="back"></div></div>'; table.appendChild(burn);
        burn.animate([{ transform: 'translate(-50%,0) scale(1)', opacity: 1 }, { transform: 'translate(' + W * 0.12 + 'px,' + W * 0.03 + 'px) scale(.8) rotate(40deg)', opacity: 0 }], { duration: 520, easing: 'ease-in' }).onfinish = () => burn.remove();
        S.deal(); await sleep(300);
        const from = dealerPoint();
        for (let k = 0; k < d.cards.length; k++) {
          const target = $$('.slot', boardEl)[0];
          const c = G.cardEl(d.cards[k], false); G.setCard(c, d.cards[k]); boardEl.replaceChild(c, target);
          if (slow) { c.classList.add('slowflip'); flyIn(c, from, 600); S.deal(); await sleepRaw(150); later(() => { c.classList.add('up'); S.flip(); }, 560); later(riverImpact, 700); await sleepRaw(1500); continue; }
          slamIn(c, from, d.street === 'river' ? 2 : 1); S.deal(); await sleep(150);
          later(() => { c.classList.add('up'); S.flip(); }, 380 + k * 40);
        }
        const names = d.cards.map(c => PM.cards.RANKS[c >> 2].replace('T', '10') + PM.cards.SUIT_SYM[c & 3]).join(' ');
        if (!dsay(PM.commentary.street(game, d), 5200)) say((d.street === 'flop' ? 'Flop' : d.street === 'turn' ? 'Turn' : 'River') + ': ' + names, 2600);
        game.seats.forEach(refreshSeat); setPot(game.pot);
        await sleep(d.runout ? 1500 : 700); break;
      }
      case 'run_two': {
        clearHighlights(); game.seats.forEach(s => { setAct(s, s.folded ? '' : (s.allIn ? 'All-in' : ''), s.allIn ? 'raise' : ''); });
        const kids = Array.from(boardEl.children); for (let i = d.keep; i < kids.length; i++) boardEl.replaceChild(el('div', 'slot'), kids[i]);
        say('Run it twice · second board', 2200); await sleep(1200); break;
      }
      case 'showdown': {
        betEls.forEach(b => b.style.opacity = 0); say(d.run ? 'Showdown · run ' + d.run + ' of 2' : 'Showdown', 1800);
        if (d.live.some(x => x.allIn) && foStart()) await sleep(1500);
        for (const s of d.live) { holeCards(s).forEach((c, k) => { G.setCard(c, s.hole[k]); later(() => c.classList.add('up'), k * 120); }); S.reveal(); setAct(s, s.handName.replace(/^an? /, ''), ''); await sleep(380); }
        if (PM.faceoff && PM.faceoff.active()) PM.faceoff.hands();
        await sleep(600); break;
      }
      case 'uncontested': { betEls.forEach(b => b.style.opacity = 0); break; }
      case 'uncalled': { S.chip(2); say(`${fmt(d.amount)} uncalled, returned to ${d.seat.isHuman ? 'you' : d.seat.name}`, 2200); break; }
      case 'award': {
        await voiceGate();
        betEls.forEach(b => b.style.opacity = 0);
        const heroWin = d.awards.some(a => a.seat.isHuman && a.amount > 0);
        const winners = [...new Set(d.awards.map(a => a.seat))];
        if (PM.faceoff && PM.faceoff.active()) PM.faceoff.verdict(d.awards.filter(a => a.pot === 0).map(a => a.seat));
        clearHighlights();
        { const bigPot = d.awards.some(a => a.amount >= game.bb * 12); game.seats.forEach(x => { if (!winners.includes(x) && !x.isHuman && !x.out && x.folded) later(() => avReact(x, bigPot ? 'gasp' : 'laugh', 1800, 0.3), 300 + Math.random() * 900); }); }
        avMood(winners, 'win', 3400); if (d.showdown) avMood(game.seats.filter(x => !winners.includes(x) && seatEls[x.id] && !seatEls[x.id].classList.contains('folded') && !seatEls[x.id].classList.contains('out') && x.hole && x.hole.length), 'lose', 3400);
        if (!d.showdown && cfg.showWin) { for (const w of winners) if (!w.isHuman && !w.remote && w.hole && w.hole.length) { holeCards(w).forEach((c, k) => { G.setCard(c, w.hole[k]); later(() => c.classList.add('up'), k * 120); }); S.flip(); } } // everyone folded: the winner may show (optional setting)
        if (d.showdown) { const top = d.awards.filter(a => a.pot === 0).map(a => a.seat); const w0 = top[0] || winners[0]; if (w0) highlightBest(w0); }
        heatApply(d);
        const pc = rectCenter(potBox), bigPot = d.awards.reduce((x, a) => x + a.amount, 0) / game.bb;
        for (const w of winners) {
          seatEls[w.id].classList.add('winner'); const tot = d.awards.filter(a => a.seat === w).reduce((x, a) => x + a.amount, 0);
          const rk = rackEls[w.id], t = rk && rk._x != null ? { x: rk._x, y: rk._y - 8 } : rectCenter($('.plate', seatEls[w.id]));
          const K = Math.max(2, Math.min(7, Math.round(2 + tot / game.bb / 9))), dx = t.x - pc.x, dy = t.y - pc.y, sd = dx >= 0 ? -1 : 1;
          for (let k = 0; k < K; k++) {
            const fl = el('div', 'flyer'); fl.appendChild(G.chipStackEl(Math.max(1, tot / K), 1, { seed: 'w' + k + w.id, scale: .8 })); fl.style.left = pc.x + 'px'; fl.style.top = pc.y + 'px'; table.appendChild(fl);
            const arc = (k % 2 ? 1 : -1) * (14 + k * 4);
            fl.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${dx * 0.5 + arc * sd}px),calc(-50% + ${dy * 0.5 - 26}px)) scale(1.08)`, opacity: 1, offset: .5 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.85)`, opacity: 1 }], { duration: 560, delay: k * 75, easing: 'cubic-bezier(.35,.1,.3,1)', fill: 'both' }).onfinish = () => fl.remove();
          }
          later(() => { refreshSeat(w); const r2 = rackEls[w.id]; if (r2) settle(r2); S.chip(2); }, 560 + K * 75);
        }
        tipPot(winners.length && rectCenter($('.plate', seatEls[winners[0].id])).x >= pc.x ? 1 : -1); S.potpush(bigPot); setPot(0); game.seats.forEach(s => { if (!winners.includes(s)) refreshSeat(s); });
        spotlight(winners.map(w => rectCenter($('.plate', seatEls[w.id]))), bigPot);
        dealerDo(heroWin ? 'nod' : bigPot > 20 ? 'shake' : 'nod');
        const lines = []; const seen = new Set();
        for (const a of d.awards) { if (!a.contested && d.showdown && a.pot > 0) continue; const k = a.seat.id + ':' + a.pot; if (seen.has(k)) continue; seen.add(k); }
        const sumBy = {}; d.awards.forEach(a => { sumBy[a.seat.id] = (sumBy[a.seat.id] || 0) + a.amount; });
        const main = Object.keys(sumBy).map(id => game.seats[id]);
        const title = main.map(w => `${w.isHuman ? 'You win' : w.name + ' wins'} ${fmt(sumBy[w.id])}`).join(' · ');
        let sub = d.showdown ? main.map(w => w.handName ? (w.isHuman ? 'You: ' : w.name + ': ') + w.handName : '').filter(Boolean).join(' | ') : (heroWin ? 'Everyone folded' : 'Uncontested');
        if (d.twice) { const byRun = [0, 1].map(r => [...new Set(d.awards.filter(a => a.run === r).map(a => a.seat.isHuman ? 'You' : a.seat.name))].join(' & ')); sub = `Run 1: ${byRun[0]} · Run 2: ${byRun[1]}`; }
        if (d.uncalled) sub += (sub ? ' · ' : '') + `uncalled ${fmt(d.uncalled.amount)} returned`;
        if (d.rake > 0) sub += (sub ? ' · ' : '') + `house rake ${fmt(d.rake)}`;
        const DR = PM.talk && PM.talk.drama ? PM.talk.drama() : null;
        fxAward(winners, bigPot, heroWin, DR);
        const TAG = { bad_beat: 'BAD BEAT', cooler: 'COOLER', caught_bluff: 'CAUGHT BLUFFING', hero_call: 'HERO CALL', bluff_worked: 'BLUFF WORKED' };
        const tag = DR && TAG[DR.primary] ? `<em class="tag ${DR.primary}">${TAG[DR.primary]}</em>` : '';
        banner.innerHTML = `<div class="b ${heroWin ? '' : 'lose'}${tag ? ' drama' : ''}">${tag}${title}<small>${sub}</small></div>`;
        if (PM.faceoff && PM.faceoff.active()) PM.faceoff.onEnd(() => showReveal(d)); else showReveal(d);   // the winning-hand card waits until the portraits leave, so it is never covered
        if (!dsay(PM.commentary.award(d, game), 5200)) say(heroWin ? 'Pot to you — nicely played' : `${main[0].name} takes the pot`, 2600);
        for (const w of winners) { const c = rectCenter($('.plate', seatEls[w.id])), amt = sumBy[w.id] || 0; burst(c.x, c.y, Math.min(130, (w.isHuman ? 34 : 14) + amt / game.bb * 1.2)); }
        if (heroWin) { S.win(); buzz([24, 50, 36]); } else if (!game.seats[0].folded) { S.lose(); if (d.awards.length) buzz(46); }   // no sad sound for a hand you correctly folded
        // table talk
        d.results.forEach(r => { if (!r.seat.isHuman) { const k = r.net > 0 ? 'win' : 'lose'; if (d.showdown || r.net > 0) { const ln = PM.AI.chat(r.seat, k); if (ln) chat(r.seat, ln); } } });
        break;
      }
    }
  }

  /* simple gold confetti */
  let parts = [], raf = 0;
  /* ---- the winning five, laid out the way a poker textbook shows them ---- */
  const RULE = ['High card: no pair, so the highest card plays and the rest break ties.', 'One pair: two cards of the same rank. The other three are kickers.', 'Two pair: two different pairs, plus one kicker.', 'Three of a kind: three cards of the same rank, plus two kickers.', 'Straight: five cards in a row. An ace can be high or low.', 'Flush: five cards of the same suit.', 'Full house: three of one rank and two of another.', 'Four of a kind: four cards of the same rank, plus one kicker.', 'Straight flush: five in a row, all of one suit.'];
  /** pairs/sets first (biggest group first), then kickers high to low; straights and flushes run high to low (a wheel ends with its ace) */
  function textbookOrder(five) {
    const cnt = {}; five.forEach(c => { cnt[c >> 2] = (cnt[c >> 2] || 0) + 1; });
    const cat = PM.eval.evalCards(five, 5) >> 20, r = c => c >> 2;
    let list = five.slice().sort((x, y) => (cnt[r(y)] - cnt[r(x)]) || (r(y) - r(x)) || (x - y));
    if ((cat === 4 || cat === 8) && list.some(c => r(c) === 12) && list.some(c => r(c) === 3) && !list.some(c => r(c) === 11)) list = list.filter(c => r(c) !== 12).concat(list.filter(c => r(c) === 12));   // 5-4-3-2-A
    return list;
  }
  let revealT = 0, revealCbs = [];
  const clearReveal = () => { clearTimeout(revealT); const rv = $('#reveal'); if (rv) rv.remove(); const cbs = revealCbs; revealCbs = []; cbs.forEach(f => { try { f(); } catch (e) { /* a listener must not break the table */ } }); };
  /** "rabbit hunt": show the board cards that never came out, and (if you folded) what your hand would have made */
  function rabbit(cards, hole) {
    clearReveal();
    const rv = el('div', 'opp'); rv.id = 'reveal';   // it borrows the winning-hand card's look, and goes away the same ways
    const hd = el('div', 'rv-h'); hd.appendChild(el('span', 'rv-who')).textContent = '🐇 Rabbit hunt · it would have come'; rv.appendChild(hd);
    const row = el('div', 'rv-cards'); cards.forEach((c, i) => { const cell = el('div', 'rv-c'), k = G.cardEl(c, false); G.setCard(k, c); k.classList.add('up'); k.style.setProperty('--i', i); cell.appendChild(k); row.appendChild(cell); }); rv.appendChild(row);
    if (hole && hole.length === 2) { const all = game.board.concat(cards); if (all.length >= 5) { const five = bestFive(hole.concat(all)), nm = PM.eval.describe(PM.eval.evalCards(five, 5)).replace(/^an? /, ''); rv.appendChild(el('div', 'rv-why')).textContent = 'You would have made ' + nm + '.'; } }
    rv.onclick = clearReveal; table.appendChild(rv); revealT = setTimeout(clearReveal, 6500);
  }
  const revealActive = () => !!$('#reveal');
  const onRevealGone = f => { if (!revealActive()) f(); else revealCbs.push(f); };   // the pace of the next hand waits for the reveal to be read
  function showReveal(d) {
    clearReveal(); if (!d.showdown || d.twice || cfg.showHand === false) return;   // (switched off in Settings)
    const tops = d.awards.filter(a => a.pot === 0).map(a => a.seat), w = tops[0] || (d.awards[0] && d.awards[0].seat); if (!w || !w.hole || w.hole.length < 2 || game.board.length < 5) return;
    const five = textbookOrder(bestFive(w.hole.concat(game.board))), sc = PM.eval.evalCards(five, 5), cat = sc >> 20, mine = new Set(w.hole);
    const won = d.awards.filter(a => a.seat === w).reduce((x, a) => x + a.amount, 0), DR = PM.talk && PM.talk.drama ? PM.talk.drama() : null, TAGS = { bad_beat: 'BAD BEAT', cooler: 'COOLER', caught_bluff: 'CAUGHT BLUFFING', hero_call: 'HERO CALL', bluff_worked: 'BLUFF WORKED' };
    const who = w.isHuman ? 'You' : w.name, name = PM.eval.describe(sc).replace(/^an? /, ''), rv = el('div', w.isHuman ? 'win' : 'opp'); rv.id = 'reveal';
    const hd = el('div', 'rv-h'); if (DR && TAGS[DR.primary]) { const t = el('em', 'tag ' + DR.primary); t.textContent = TAGS[DR.primary]; hd.appendChild(t); } hd.appendChild(el('span', 'rv-who')).textContent = (w.isHuman ? 'You win ' : who + ' wins ') + fmt(won) + ' with'; hd.appendChild(el('b', 'rv-name')).textContent = name.charAt(0).toUpperCase() + name.slice(1); rv.appendChild(hd);
    const row = el('div', 'rv-cards'); five.forEach((c, i) => { const cell = el('div', 'rv-c' + (mine.has(c) ? ' mine' : '')), k = G.cardEl(c, false); G.setCard(k, c); k.classList.add('up'); if (mine.has(c)) k.classList.add('mine'); k.style.setProperty('--i', i); cell.appendChild(k); cell.appendChild(el('span', 'rv-l')).textContent = mine.has(c) ? (w.isHuman ? 'YOURS' : 'THEIRS') : 'BOARD'; row.appendChild(cell); }); rv.appendChild(row);
    { const cnt = {}; five.forEach(c => { cnt[c >> 2] = (cnt[c >> 2] || 0) + 1; });
      const grp = five.filter(c => cnt[c >> 2] > 1), kick = five.filter(c => mine.has(c) && cnt[c >> 2] === 1), RN = '23456789TJQKA';
      const shared = cat >= 1 && cat <= 3 && grp.length && grp.every(c => !mine.has(c)) && kick.length;   // the made hand is on the board: everyone has it, so the side cards decided
      rv.appendChild(el('div', 'rv-why')).textContent = shared ? `The ${['', 'pair', 'two pair', 'three of a kind'][cat]} is on the board, so everyone shares it. ${w.isHuman ? 'Your' : 'Their'} ${kick.map(c => RN[c >> 2]).join(' and ')} ${kick.length > 1 ? 'kickers' : 'kicker'} decided the pot.` : RULE[cat]; }
    const me = game.seats[0];
    if (!w.isHuman && me && !me.folded && me.hole && me.hole.length === 2 && !tops.includes(me)) {   // you lost at showdown: show what you were holding too
      const yh = el('div', 'rv-you'); yh.appendChild(el('span', '')).textContent = 'You held'; me.hole.forEach(c => { const k = G.cardEl(c, false); G.setCard(k, c); k.classList.add('up'); yh.appendChild(k); }); if (me.handName) yh.appendChild(el('span', '')).textContent = me.handName.replace(/^an? /, ''); rv.appendChild(yh);
    }
    const beat = game.seats.filter(x => x !== w && !x.folded && !tops.includes(x) && x.handName && x.hole && x.hole.length).slice(0, 3);
    if (beat.length) rv.appendChild(el('div', 'rv-beat')).textContent = 'Beat: ' + beat.map(x => (x.isHuman ? 'You' : x.name) + ' ' + x.handName.replace(/^an? /, '')).join(' · ');
    if (tops.length > 1) rv.appendChild(el('div', 'rv-beat')).textContent = 'Split with ' + tops.filter(x => x !== w).map(x => x.isHuman ? 'you' : x.name).join(' & ');
    const cr = $('#critique'); if (cr && cr.classList.contains('on')) { cr.classList.remove('on'); revealCbs.push(() => { cr.classList.add('on'); setTimeout(() => cr.classList.remove('on'), 6000); }); }   // the coach's note waits until the winning hand has been read
    rv.onclick = clearReveal; table.appendChild(rv); { const secs = cfg.handSecs > 0 ? cfg.handSecs : (PM.pnet && PM.pnet.role !== 'solo' ? 8 : (me && (me.folded || me.out) ? 3.2 : 0)); if (secs > 0) revealT = setTimeout(clearReveal, secs * 1000); }   // at a shared table the winning hand never holds everyone up   // stays up until you tap or click it, or for the number of seconds chosen in Settings
  }
  /** pixel effects for how a hand ended: coins for every pot, then fireworks, confetti, storm clouds or poofs when the story calls for it */
  function fxAward(winners, bigPot, heroWin, DR) {
    const F = PM.fx; if (!fxOn()) return;
    const at = s => rectCenter($('.plate', seatEls[s.id])), k = DR && DR.primary, wc = DR && DR.winCat != null ? DR.winCat : -1;
    winners.forEach(w => { const c = at(w); F.coins(c.x, c.y - 6, Math.round(Math.min(34, 5 + bigPot * 1.1))); });
    if (heroWin && (bigPot >= 25 || wc >= 5 || k === 'hero_call')) { F.confetti(Math.round(Math.min(110, 40 + bigPot))); }
    if (wc >= 7 || (heroWin && (wc >= 6 || bigPot >= 60))) F.fireworks(wc >= 8 ? 5 : wc >= 7 ? 3 : 2);
    if (DR && (k === 'bad_beat' || k === 'cooler') && DR.loser) { const c = at(DR.loser); F.storm(c.x, c.y); }
    if (DR && k === 'caught_bluff' && DR.bluffer) { const c = at(DR.bluffer); F.poof(c.x, c.y); }
    if (DR && k === 'bluff_worked') { const c = at(game.seats[0]); F.poof(c.x, c.y - 10, '#8fe3a8'); F.sparkles(c.x, c.y, 50, 10); }
    if (k === 'hero_call') { const c = at(game.seats[0]); F.sparkles(c.x, c.y, 70, 16); }
  }
  /** a soft pool of light on the winner and a gentle vignette; cleared when the next hand starts */
  function spotlight(pts, big) {
    let sp = $('#spot'); if (!sp) { sp = el('div'); sp.id = 'spot'; table.appendChild(sp); }
    const u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8, glow = pts.map(p => `radial-gradient(circle at ${p.x}px ${p.y}px,#ffe9a066 0,#ffd05e30 ${u * 6}px,transparent ${u * 14}px)`).join(',');
    sp.style.background = glow + ',radial-gradient(ellipse at 50% 46%,transparent 0,transparent 34%,#000000' + (big > 20 ? '9a' : '70') + ' 92%)';
    sp.classList.remove('on'); void sp.offsetWidth; sp.classList.add('on');
  }
  function clearSpot() { const sp = $('#spot'); if (sp) sp.classList.remove('on'); }
  function burst(x, y, n) {
    n = Math.min(n, 60); const cv = fx; const dpr = 1; cv.width = W * dpr; cv.height = H * dpr; const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    const wipe = () => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore(); };
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 6; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, life: 1, c: ['#ffe38a', '#f3b44a', '#fff', '#ffd24a'][i % 4], r: 2 + Math.random() * 3, star: i % 3 === 0 }); }
    if (raf) return; const loop = () => {
      wipe();
      parts = parts.filter(p => p.life > 0); parts.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.life -= 0.014; p.a = (p.a || 0) + 0.12; ctx.globalAlpha = Math.max(0, p.life) * (p.star ? 0.6 + 0.4 * Math.sin(p.a * 3) : 1); ctx.fillStyle = p.c; ctx.beginPath(); if (p.star) { const r = p.r * 2.2; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a * 0.4); ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * .12, -r * .12, r, 0); ctx.quadraticCurveTo(r * .12, r * .12, 0, r); ctx.quadraticCurveTo(-r * .12, r * .12, -r, 0); ctx.quadraticCurveTo(-r * .12, -r * .12, 0, -r); ctx.fill(); ctx.restore(); } else { ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); } });
      if (parts.length) raf = requestAnimationFrame(loop); else { raf = 0; wipe(); }
    }; raf = requestAnimationFrame(loop);
  }

  /* a table joined (or rejoined) mid-hand: put the board, the pot and the cards that are live on the felt, face up where they are yours */
  function hydrate(g) {
    if (!g || !g.board || g.street === 'idle') return; game = g;
    const slots = $$('.slot', boardEl); g.board.forEach((card, i) => { if (!slots[i]) return; const c = G.cardEl(card, false); G.setCard(c, card); c.classList.add('up'); boardEl.replaceChild(c, slots[i]); });
    for (const s of g.seats) {
      const hole = $('.hole', seatEls[s.id]); if (!hole || hole.children.length || s.out || s.folded || !(g.handSeats || []).includes(s)) continue;
      for (let k = 0; k < 2; k++) { const mine = s.isHuman && s.hole && s.hole[k] != null && s.hole[k] >= 0; const c = G.cardEl(mine ? s.hole[k] : undefined, false); if (mine) { G.setCard(c, s.hole[k]); c.classList.add('up'); } hole.appendChild(c); }
    }
    g.seats.forEach(refreshSeat); setPot(g.pot);
  }

  /* a broke bot leaves and a new player sits down: the old seat shuffles off toward the rail, an "Open seat" tag holds the spot, then the newcomer drops in with a sparkle and the dealer says hello */
  const BYE = ['{o} is out of chips.', '{o} is tapped out. Seat\'s open.', '{o} racks up and heads for the door.'], HELLO = ['{n} takes the open seat.', 'Fresh blood. Welcome, {n}.', 'Seat\'s open. {n}, you\'re up.', 'New player: {n}. Be gentle, folks.'];
  const pickOf = (a, o) => a[Math.floor(Math.random() * a.length)].replace('{o}', o.old || '').replace('{n}', o.name || '');
  const UI_FAST = () => !(cfg.speed > 0.1);
  async function seatLeave(list) {
    const gone = list.filter(x => x.kind === 'new'); if (!gone.length || !table || UI_FAST()) return;
    gone.forEach(x => {
      const el = seatEls[x.id]; if (!el || !pos[x.id]) return; const dir = pos[x.id].x < W / 2 ? -1 : 1, u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8;
      if (el.animate) el.animate([{ opacity: 1 }, { opacity: 0, transform: `translate(-50%,-50%) translateX(${dir * u * 5}px) scale(.55)` }], { duration: 650, easing: 'ease-in', fill: 'forwards' });
      const g = document.createElement('div'); g.className = 'openseat'; g.textContent = 'Open seat'; g.style.left = pos[x.id].x + 'px'; g.style.top = pos[x.id].y + 'px'; table.appendChild(g);
    });
    const t = pickOf(BYE, gone[0]); if (!dsay(t, 2400)) say(t, 2200);
    await sleepRaw(900);
  }
  function seatArrive(list) {
    $$('.openseat', table).forEach(g => g.remove());
    list.forEach((x, k) => {
      const el = seatEls[x.id]; if (!el) return;
      if (x.kind === 'new' && el.animate && !UI_FAST()) {
        el.animate([{ opacity: 0, transform: 'translate(-50%,-50%) translateY(-60px) scale(.5)' }, { offset: .65, opacity: 1, transform: 'translate(-50%,-50%) translateY(6px) scale(1.07)' }], { duration: 620, delay: k * 120, easing: 'cubic-bezier(.3,.8,.4,1)', fill: 'backwards' });
        setTimeout(() => { try { const r = el.getBoundingClientRect(); PM.fx.sparkles(r.left + r.width / 2, r.top + r.height / 2, Math.max(30, r.width * .45), 26); S.chip && S.chip(2); } catch (e) { } }, 380 + k * 120);
      } else if (x.kind === 'rebuy') {
        setTimeout(() => { try { const r = el.getBoundingClientRect(); PM.fx.coins(r.left + r.width / 2, r.top + r.height / 2, 8); } catch (e) { } }, 150 + k * 120);
      }
    });
    const n = list.find(x => x.kind === 'new'); if (n) { const t = pickOf(HELLO, n); if (!dsay(t, 3000)) say(t, 2800); }
  }
  /* stop everything the table is still doing (animations, sleeps, bubbles, voice) without starting a new table; used when a lesson leaves a scene */
  function halt() { epoch++; bq.length = 0; clearTimeout(placeT); clearTimeout(beatTimer); clearTimeout(sayTimer); pendingBeat = null; if (PM.voice) PM.voice.stop(); }
  PM.UI = { halt, avReact, rabbit, seatLeave, seatArrive, hydrate, avMood, revealActive, onRevealGone, setDealer, tidy, dsay, blurt, init, onEvent, refreshSeat, setAct, say, chat, layout, cfg, fmt, sleep: sleepRaw, setPot, clearHighlights, bestFive, seatEl: i => seatEls[i], el, $, $$ };
})(window);
