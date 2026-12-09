/* Table renderer + animation director. Consumes engine events. */
(function (root) {
  'use strict';
  const PM = root.PM, G = PM.gfx, S = PM.sfx;
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  const fmt = n => '$' + Math.round(n).toLocaleString('en-US');
  const cfg = { speed: 1, reveal: false, hud: false, profiles: false, showWin: true, stacks: true };
  let game, table, seatsEl, boardEl, potBox, banner, dealerSay, fx, dealerBtn;
  let compact = false, seatEls = [], betEls = [], rackEls = [], pos = [], W = 0, H = 0, sayTimer = 0, ro = null;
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
    epoch++; if (PM.voice) PM.voice.stop(); clearTimeout(beatTimer); clearTimeout(sayTimer); pendingBeat = null; game = g; table = $('#table'); seatsEl = $('#seats'); boardEl = $('#board'); potBox = $('#potBox'); banner = $('#banner'); dealerSay = $('#dealerSay'); fx = $('#fx');
    setDealer(game.dealer);
    seatsEl.innerHTML = ''; seatEls = []; betEls.forEach(b => b.remove()); betEls = []; rackEls.forEach(r => r.remove()); rackEls = [];
    if (dealerBtn) dealerBtn.remove(); dealerBtn = el('div', 'dbtn', 'D'); dealerBtn.dataset.g = 'button'; dealerBtn.style.pointerEvents = 'auto'; dealerBtn.style.opacity = 0; table.appendChild(dealerBtn);
    game.seats.forEach((s, i) => {
      const d = el('div', 'seat' + (s.isHuman ? ' hero' : ''));
      d.innerHTML = `<div class="tag"></div><div class="hole"></div><div class="plate"><div class="av"></div><div class="who"><div class="nm"></div><div class="stk"></div><div class="sub"></div></div></div><div class="hud"></div><div class="act"></div><div class="think"><i></i><i></i><i></i></div>`;
      setAvatar(d, s, i);
      seatsEl.appendChild(d); seatEls.push(d);
      const rk = el('div', 'rackwrap'); table.appendChild(rk); rackEls.push(rk);
      const b = el('div', 'bet'); b.style.opacity = 0; table.appendChild(b); betEls.push(b);
    });
    boardEl.innerHTML = ''; for (let i = 0; i < 5; i++) boardEl.appendChild(el('div', 'slot'));
    layout(); game.seats.forEach(refreshSeat); fitAll(); setPot(0);
    if (!ro) { ro = new ResizeObserver(() => { layout(); fitAll(); }); ro.observe(table); }
  }

  function setAvatar(d, s, i) {
    const av = $('.av', d);
    if (!s.isHuman && s.persona && s.persona.img) { av.innerHTML = `<img src="${s.persona.img}" alt="" draggable="false" style="width:100%;height:100%;object-fit:cover;object-position:50% 18%">`; const im = av.firstChild; im.addEventListener('error', () => { av.innerHTML = G.avatar(s.persona.av, i); }); }
    else av.innerHTML = s.isHuman ? G.avatar({ skin: '#e2b48c', hair: 'short', hc: '#2b1d12', acc: 'none', shirt: '#e6c36a' }, 'h' + i) : G.avatar(s.persona.av, i);
  }
  function setDealer(dl) {
    const f = $('.dealerFig'); if (!dl) { f.innerHTML = G.dealerSVG(); return; }
    f.innerHTML = `<img src="${dl.img}" alt="${dl.name}" draggable="false"><span class="dname">${dl.name}<small>Dealer</small></span>`;
    f.firstChild.addEventListener('error', () => { f.innerHTML = G.dealerSVG(); });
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
  function layout() {
    if (!table) return;
    W = table.clientWidth; H = table.clientHeight; if (!W || !H) return;
    const N = game.seats.length, portrait = H > W * 0.9; if (compact !== portrait) { compact = portrait; rackEls.forEach(r => r._sig = ''); game.seats.forEach(refreshSeat); }
    let u = portrait ? Math.min(W / 46, H / 60) : Math.min(W / 88, H / 54);
    u *= N > 6 ? Math.pow(6 / N, portrait ? 0.45 : 0.3) : 1;
    u = Math.max(4.2, Math.min(15, u));
    table.style.setProperty('--u', u + 'px');
    const cw = Math.max(32, Math.min(portrait ? W / 6.5 : W / 12, u * (portrait ? 8 : 6.8))); table.style.setProperty('--cw', cw + 'px');
    const cx = W / 2, cy = portrait ? H * 0.5 : H * 0.5, rx = W * (portrait ? 0.43 : 0.425), ry = H * (portrait ? 0.35 : 0.36);
    let ang = angles(N, portrait ? 136 : 152);
    if (portrait && N <= 7) ang = ang.map(a => { const b = a > 180 ? 360 - a : a; let nb = b; if (b > 78 && b < 112) nb = 118; else if (b >= 112) nb = Math.min(152, b + 14); return a > 180 ? 360 - nb : nb; });
    const half = u * (portrait ? 5.8 : 5.9);
    pos = ang.map(a => { const t = a * Math.PI / 180; return { x: Math.max(half, Math.min(W - half, cx - rx * Math.sin(t))), y: cy + ry * Math.cos(t) }; });
    const cxc = cx, cyc = H * 0.46;
    seatEls.forEach((d, i) => {
      d.style.left = pos[i].x + 'px'; d.style.top = pos[i].y + 'px';
      const b = betEls[i], k = i === 0 ? 0.42 : (cfg.stacks ? 0.52 : 0.4);
      b.style.left = (pos[i].x + (cxc - pos[i].x) * k) + 'px'; b.style.top = (pos[i].y + (cyc - pos[i].y) * k - (i === 0 ? u * 5 : 0)) + 'px'; b.style.transform = 'translate(-50%,-50%)';
    });
    placeRacks(); placeDealerBtn(false);
  }
  function placeRacks() {
    if (!table || !rackEls.length || !seatEls.length) return;
    const tr = table.getBoundingClientRect(), u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8, cxc = W / 2, cyc = H * 0.46;
    seatEls.forEach((d, i) => {
      const pl = $('.plate', d).getBoundingClientRect(), p = pos[i]; if (!pl.width || !p) return;
      const pcx = pl.left + pl.width / 2 - tr.left, pb = pl.bottom - tr.top, vx = cxc - p.x, vy = cyc - p.y, L = Math.hypot(vx, vy) || 1;
      const below = i !== 0 && vy / L > 0.62, low = compact && i !== 0 && !below && p.y > cyc + u * 3; let x, y;
      if (below) { x = pcx; y = pb + u * (compact ? 4.6 : 5.6); } else if (low) { const sd = vx >= 0 ? 1 : -1; x = pcx + sd * (pl.width / 2 + u * 3.6); y = pl.top - tr.top + u * 0.8; } else { const sd = i === 0 ? -1 : (vx >= 0 ? 1 : -1); x = pcx + sd * (pl.width / 2 + u * (i === 0 ? 5.4 : 4.4)); y = pb - u * 0.1; }
      rackEls[i].style.left = x + 'px'; rackEls[i].style.top = y + 'px'; rackEls[i]._away = below ? 0 : (x < pcx ? -1 : 1); rackEls[i]._x = x; rackEls[i]._y = y;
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
    $('.sub', d).textContent = s.isHuman ? '' : (cfg.profiles && s.persona ? s.persona.style.replace(/-/g, '\u2011') : '');
    d.classList.toggle('folded', !!s.folded && !s.out); d.classList.toggle('out', !!s.sittingOut);
    { const tg = $('.tag', d); tg.textContent = s.position && game.handSeats && game.handSeats.includes(s) ? s.position : ''; if (tg.textContent) tg.dataset.g = 'pos:' + s.position; else delete tg.dataset.g; }
    const st = s.stats; $('.hud', d).dataset.g = 'vpip'; $('.hud', d).textContent = st.hands > 3 ? `${Math.round(100 * st.vpip / st.hands)}/${Math.round(100 * st.pfr / st.hands)}` : '';
    document.body.classList.toggle('showhud', cfg.hud);
    const b = betEls[s.id], u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8;
    if (s.bet > 0 && !s.out) {
      const grew = s.bet > (b._v || 0); b._v = s.bet; b.innerHTML = ''; b.appendChild(G.chipStackEl(s.bet, 1, { seed: 'bet' + s.id })); b.appendChild(el('div', 'amt', fmt(s.bet))); b.style.opacity = 1;
      const rk = rackEls[s.id]; if (grew && rk && rk._x != null && b.animate && cfg.speed < 8) { const dx = rk._x - parseFloat(b.style.left), dy = rk._y - parseFloat(b.style.top); b.animate([{ transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.8)`, opacity: .2 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.2,.8,.3,1)' }); }
    } else { b.style.opacity = 0; b._v = 0; }
    { const rw = rackEls[s.id], S = PM.stacks; if (rw && S) {
      const style = s.isHuman ? 'neat' : S.styleFor(s.persona), sig = s.stack + '|' + style + '|' + game.bb + '|' + (cfg.stacks ? 1 : 0) + '|' + (compact ? 1 : 0) + '|' + game.seats.length;
      if (rw._sig !== sig) { rw._sig = sig; rw.innerHTML = ''; if (cfg.stacks && s.stack > 0) rw.appendChild(S.rackEl(S.plan(s.stack, s.stack / game.bb), { style, seed: s.isHuman ? 'hero' : (s.persona && s.persona.id) || 's' + s.id, scale: s.isHuman ? (compact ? 1.1 : 1.2) : (compact ? (game.seats.length > 7 ? 0.68 : 0.8) : 1), maxCols: compact ? 4 : 6, away: rw._away })); }
      rw.classList.toggle('out', !!s.sittingOut); rw.classList.toggle('folded', !!s.folded && !s.out); } }
    fit($('.nm', d), 0.74); fit($('.sub', d), 0.8);
  }
  function setAct(s, text, cls) { const a = $('.act', seatEls[s.id]); a.textContent = text || ''; a.className = 'act' + (text ? ' on ' + (cls || '') : ''); }
  function setPot(n, extra) {
    const pb = $('.potamt'), pc = $('.potchips'); pc.innerHTML = '';
    if (n > 0) { pc.appendChild(G.chipStackEl(n, 1, { bb: n / game.bb, style: 'heap', pot: true, seed: 'pot', scale: 1.1 })); pb.textContent = 'Pot ' + fmt(n); pb.classList.add('on'); } else pb.classList.remove('on');
  }
  /* dealer commentary (helpful + funny); returns true if it spoke */
  function dsay(text, ms) {
    const cue = PM.commentary.takeCue ? PM.commentary.takeCue() : null;
    if (!text || !cfg.commentary || cfg.commentary === 'off') return false;
    clearTimeout(beatTimer); const parts = text.split('\u2016'), V = PM.voice, vid = game.dealer && game.dealer.id, voice = cfg.commentary === 'voice';
    const pack = voice && V && V.status(vid) === 'ok';
    /* with a recorded voice, each beat is spoken by whole clips: the fact's cue (if any) or the aside/quip matched by its text; numbers stay on screen only */
    const refs = parts.map((t, i) => { if (!pack) return []; if (i === 0 && cue && cue.fact.length) return cue.fact.filter(r => V.has(vid, r)); const r = V.lookup(vid, t); return r ? [r] : []; });
    const dur = (t, first, i) => Math.max(first ? (t.length > 70 ? 6500 : 5000) : (t.length > 70 ? 12000 : 10000), pack ? V.dur(vid, refs[i]) + 800 : 0); // the fact gives way to the joke quickly; the joke stays long. tap to advance
    const shown = t => { const r = game.board.length >= 3 ? t.replace(/^(Flop|Turn|River): [^.]*\.\s*/, '') : t; return r || t; }; // the cards are already on the felt, so the bubble skips reading them out
    say(shown(parts[0]), dur(parts[0], !!parts[1], 0));
    if (pack && refs[0].length) V.play(vid, refs[0]);
    pendingBeat = parts[1] ? cut => { pendingBeat = null; say(parts[1], dur(parts[1], false, 1)); if (pack) V.play(vid, refs[1], { cut: cut === true }); } : null;
    if (pendingBeat) beatTimer = later(pendingBeat, dur(parts[0], true, 0) + 150);
    if (voice && !pack && (!V || V.status(vid) !== 'loading')) PM.commentary.speak(parts.join(' '), game.dealer); return true;
  }
  /* a recorded voice is slower than a fast game: before the next street or award line, let the current clip finish (capped) rather than cut it off */
  async function voiceGate() { const V = PM.voice; if (!V || cfg.commentary !== 'voice' || !V.busy()) return; for (let t = 0; t < 4500 && V.busy(); t += 100) await sleepRaw(100); }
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
  function chat(s, text) {
    const d = seatEls[s.id]; if (!d || !text) return; $$('.bubble:not(.blurt)', d).forEach(b => b.remove());
    const b = el('div', 'bubble', text.replace(/</g, '&lt;')); d.appendChild(b); later(() => b.remove(), Math.min(7500, Math.max(4500, 2400 + text.length * 80))); // real time, whatever the game speed: long enough to read
  }
  function blurt(s, text) {
    const d = seatEls[s.id]; if (!d || !text) return;
    $$('.bubble.blurt', d).forEach(b => b.remove());
    const b = el('div', 'bubble blurt', text.replace(/</g, '&lt;')); const top = pos[s.id] && pos[s.id].y < H * 0.34; if (top) b.classList.add('below');
    b.style.animation = 'none'; d.appendChild(b); d.style.zIndex = 40;
    const tr = table.getBoundingClientRect(), br = b.getBoundingClientRect(); let shift = 0;
    if (br.left < tr.left + 6) shift = tr.left + 6 - br.left; else if (br.right > tr.right - 6) shift = tr.right - 6 - br.right;
    if (shift) { b.style.marginLeft = shift + 'px'; b.style.setProperty('--ax', (-shift) + 'px'); }
    b.style.animation = '';
    later(() => { b.remove(); d.style.zIndex = ''; }, 8400);
  }
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function rectCenter(e) { const r = e.getBoundingClientRect(), t = table.getBoundingClientRect(); return { x: r.left + r.width / 2 - t.left, y: r.top + r.height / 2 - t.top }; }
  function dealerPoint() { const t = table.getBoundingClientRect(), u = parseFloat(getComputedStyle(table).getPropertyValue('--u')) || 8; return { x: W / 2, y: u * 5.5 }; }
  function flyIn(card, from, dur, delay) {
    const to = rectCenter(card), dx = from.x - to.x, dy = from.y - to.y;
    const base = getComputedStyle(card).transform; const rot = card.style.getPropertyValue('--r');
    return card.animate([{ transform: `translate(${dx}px,${dy}px) scale(.45) rotate(${(Math.random() * 160 - 80)}deg)`, opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: dur || 420, delay: delay || 0, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
  }

  function clearHand() {
    seatEls.forEach(d => { $('.hole', d).innerHTML = ''; d.classList.remove('winner', 'turn'); $$('.bubble', d).forEach(b => b.remove()); });
    $$('.slot,.card', boardEl).forEach(e => e.remove()); for (let i = 0; i < 5; i++) boardEl.appendChild(el('div', 'slot'));
    banner.innerHTML = ''; game.seats.forEach(s => { setAct(s, ''); });
  }
  function holeCards(s) { return $$('.card', $('.hole', seatEls[s.id])); }

  function highlightBest(s) {
    const best = bestFive(s.hole.concat(game.board)).map(String), ids = new Set(best.map(Number));
    const mark = (card) => { const c = +card.dataset.c; card.classList.toggle('hit', ids.has(c)); card.classList.toggle('dim', !ids.has(c)); };
    holeCards(s).forEach(mark); $$('.card', boardEl).forEach(mark);
  }
  function clearHighlights() { $$('.card.hit,.card.dim').forEach(c => c.classList.remove('hit', 'dim')); }

  async function onEvent(type, d) {
    switch (type) {
      case 'hand_start': {
        parts = []; if (fx) { const x = fx.getContext('2d'); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, fx.width, fx.height); x.restore(); }
        clearHand(); game.seats.forEach(refreshSeat); dealerBtn.style.opacity = 1; placeDealerBtn(true); setPot(0);
        { if (!dsay(PM.commentary.handStart(game), 4600)) { const q = PM.dealers && PM.dealers.quip(game.dealer); say(q || 'New hand · Shuffling', q ? 2600 : 2200); } } S.shuffle(); await sleep(650); break;
      }
      case 'blinds': { game.seats.forEach(refreshSeat); S.chip(2); say(d.straddleIdx >= 0 ? `Blinds ${fmt(game.sb)} / ${fmt(game.bb)} · ${game.seats[d.straddleIdx].name} straddles ${fmt(game.bb * 2)}` : `Blinds ${fmt(game.sb)} / ${fmt(game.bb)}`, d.straddleIdx >= 0 ? 3000 : 2200); await sleep(d.straddleIdx >= 0 ? 700 : 420); break; }
      case 'deal_hole': {
        say('Cards in the air', 1600);
        const from = dealerPoint(); const order = d.order;
        for (let r = 0; r < 2; r++) for (const i of order) {
          const s = game.seats[i], hole = $('.hole', seatEls[i]);
          const c = G.cardEl((s.isHuman || cfg.reveal) ? s.hole[r] : undefined, false); hole.appendChild(c); // opponents' identities never enter the DOM until shown down
          flyIn(c, from, 380); S.deal(); await sleep(95);
        }
        await sleep(260);
        const hero = game.seats.find(s => s.isHuman);
        for (const s of game.seats) if (!s.out && (s.isHuman || cfg.reveal)) {
          holeCards(s).forEach((c, k) => { G.setCard(c, s.hole[k]); later(() => c.classList.add('up'), k * 140); }); if (s.isHuman) S.flip();
        }
        await sleep(520); break;
      }
      case 'turn': {
        const s = d.seat; seatEls.forEach((x, i) => x.classList.toggle('turn', i === s.id)); setAct(s, '');
        if (!s.isHuman) {} else { S.turn(); dsay(PM.commentary.heroTurn(d.info, game), 4200); }
        break;
      }
      case 'action': {
        const s = d.seat, a = d.action; seatEls[s.id].classList.remove('turn');
        let txt = '', cls = '';
        if (a.type === 'fold') { txt = 'Fold'; cls = 'fold'; S.fold(); const hc = holeCards(s); hc.forEach(c => c.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(0,-${W * 0.1}px) rotate(20deg)`, opacity: 0 }], { duration: 380, fill: 'forwards' })); }
        else if (a.type === 'check') { txt = 'Check'; S.check(); }
        else if (a.type === 'call') { txt = 'Call ' + fmt(a.amount); S.chip(3); }
        else { txt = (a.isBet ? 'Bet ' : 'Raise to ') + fmt(a.to); cls = 'raise'; if (a.allIn) { txt = 'ALL-IN ' + fmt(a.to); S.allin(); } else S.chip(4); }
        setAct(s, txt, cls); refreshSeat(s); setPot(game.pot);
        if (a.allIn) dsay(PM.commentary.allIn(s, a, game), 4600); else if (s.isHuman && a.type === 'fold') dsay(PM.commentary.heroFold(d.info), 4200);
        const line = PM.AI.chat(s, a.allIn ? 'allin' : a.type === 'fold' && game.street !== 'preflop' ? 'fold' : ''); if (line) chat(s, line);
        await sleep(a.type === 'fold' ? 300 : 520); break;
      }
      case 'street': {
        await voiceGate();
        // sweep bets into the pot
        const pc = rectCenter(potBox);
        betEls.forEach((b, i) => { if (+b.style.opacity > 0) { const c = rectCenter(b); b.animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(calc(-50% + ${pc.x - c.x}px),calc(-50% + ${pc.y - c.y}px)) scale(.6)`, opacity: 0.2 }], { duration: 420, easing: 'ease-in' }); } });
        S.chip(3); await sleep(380);
        game.seats.forEach(s => { betEls[s.id].style.opacity = 0; setAct(s, s.folded ? '' : (s.allIn ? 'All-in' : ''), s.allIn ? 'raise' : ''); });
        if (d.runout) { say('All-in · Running the board', 1800); await sleep(1100); }
        const burn = el('div', 'card'); burn.style.cssText = 'position:absolute;left:' + (W * 0.5) + 'px;top:' + (W * 0.02) + 'px;--cw:' + (parseFloat(getComputedStyle(table).getPropertyValue('--cw')) * 0.8) + 'px;z-index:9';
        burn.innerHTML = '<div class="inner"><div class="front"></div><div class="back"></div></div>'; table.appendChild(burn);
        burn.animate([{ transform: 'translate(-50%,0) scale(1)', opacity: 1 }, { transform: 'translate(' + W * 0.12 + 'px,' + W * 0.03 + 'px) scale(.8) rotate(40deg)', opacity: 0 }], { duration: 520, easing: 'ease-in' }).onfinish = () => burn.remove();
        S.deal(); await sleep(300);
        const from = dealerPoint();
        for (let k = 0; k < d.cards.length; k++) {
          const target = $$('.slot', boardEl)[0];
          const c = G.cardEl(d.cards[k], false); G.setCard(c, d.cards[k]); boardEl.replaceChild(c, target);
          flyIn(c, from, 460); S.deal(); await sleep(150);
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
        for (const s of d.live) { holeCards(s).forEach((c, k) => { G.setCard(c, s.hole[k]); later(() => c.classList.add('up'), k * 120); }); S.flip(); setAct(s, s.handName.replace(/^an? /, ''), ''); await sleep(380); }
        await sleep(600); break;
      }
      case 'uncontested': { betEls.forEach(b => b.style.opacity = 0); break; }
      case 'uncalled': { S.chip(2); say(`${fmt(d.amount)} uncalled, returned to ${d.seat.isHuman ? 'you' : d.seat.name}`, 2200); break; }
      case 'award': {
        await voiceGate();
        betEls.forEach(b => b.style.opacity = 0);
        const heroWin = d.awards.some(a => a.seat.isHuman && a.amount > 0);
        const winners = [...new Set(d.awards.map(a => a.seat))];
        clearHighlights();
        if (!d.showdown && cfg.showWin) { for (const w of winners) if (!w.isHuman && w.hole && w.hole.length) { holeCards(w).forEach((c, k) => { G.setCard(c, w.hole[k]); later(() => c.classList.add('up'), k * 120); }); S.flip(); } } // everyone folded: the winner may show (optional setting)
        if (d.showdown) { const top = d.awards.filter(a => a.pot === 0).map(a => a.seat); const w0 = top[0] || winners[0]; if (w0) highlightBest(w0); }
        const pc = rectCenter(potBox);
        for (const w of winners) {
          seatEls[w.id].classList.add('winner'); const tot = d.awards.filter(a => a.seat === w).reduce((x, a) => x + a.amount, 0);
          const t = rectCenter($('.plate', seatEls[w.id])); const fl = el('div', 'flyer'); fl.appendChild(G.chipStackEl(tot, 1, { bb: tot / game.bb, style: 'heap', pot: true, seed: 'win' })); fl.style.left = pc.x + 'px'; fl.style.top = pc.y + 'px'; table.appendChild(fl);
          fl.animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(calc(-50% + ${t.x - pc.x}px),calc(-50% + ${t.y - pc.y}px)) scale(.7)`, opacity: .3 }], { duration: 650, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => fl.remove();
        }
        S.chip(5); setPot(0); game.seats.forEach(refreshSeat);
        const lines = []; const seen = new Set();
        for (const a of d.awards) { if (!a.contested && d.showdown && a.pot > 0) continue; const k = a.seat.id + ':' + a.pot; if (seen.has(k)) continue; seen.add(k); }
        const sumBy = {}; d.awards.forEach(a => { sumBy[a.seat.id] = (sumBy[a.seat.id] || 0) + a.amount; });
        const main = Object.keys(sumBy).map(id => game.seats[id]);
        const title = main.map(w => `${w.isHuman ? 'You win' : w.name + ' wins'} ${fmt(sumBy[w.id])}`).join(' · ');
        let sub = d.showdown ? main.map(w => w.handName ? (w.isHuman ? 'You: ' : w.name + ': ') + w.handName : '').filter(Boolean).join(' | ') : (heroWin ? 'Everyone folded' : 'Uncontested');
        if (d.twice) { const byRun = [0, 1].map(r => [...new Set(d.awards.filter(a => a.run === r).map(a => a.seat.isHuman ? 'You' : a.seat.name))].join(' & ')); sub = `Run 1: ${byRun[0]} · Run 2: ${byRun[1]}`; }
        if (d.uncalled) sub += (sub ? ' · ' : '') + `uncalled ${fmt(d.uncalled.amount)} returned`;
        if (d.rake > 0) sub += (sub ? ' · ' : '') + `house rake ${fmt(d.rake)}`;
        banner.innerHTML = `<div class="b ${heroWin ? '' : 'lose'}">${title}<small>${sub}</small></div>`;
        if (!dsay(PM.commentary.award(d, game), 5200)) say(heroWin ? 'Pot to you — nicely played' : `${main[0].name} takes the pot`, 2600);
        if (heroWin) { S.win(); const c = rectCenter($('.plate', seatEls[game.seats.findIndex(s => s.isHuman)])); burst(c.x, c.y, Math.min(120, 30 + (sumBy[game.seats.find(s => s.isHuman).id] || 0) / game.bb)); } else S.lose();
        // table talk
        d.results.forEach(r => { if (!r.seat.isHuman) { const k = r.net > 0 ? 'win' : 'lose'; if (d.showdown || r.net > 0) { const ln = PM.AI.chat(r.seat, k); if (ln) chat(r.seat, ln); } } });
        break;
      }
    }
  }

  /* simple gold confetti */
  let parts = [], raf = 0;
  function burst(x, y, n) {
    const cv = fx; const dpr = window.devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr; const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    const wipe = () => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore(); };
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 6; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, life: 1, c: ['#ffe38a', '#f3b44a', '#fff', '#7dffb2'][i % 4], r: 2 + Math.random() * 3 }); }
    if (raf) return; const loop = () => {
      wipe();
      parts = parts.filter(p => p.life > 0); parts.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.life -= 0.014; ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); });
      if (parts.length) raf = requestAnimationFrame(loop); else { raf = 0; wipe(); }
    }; raf = requestAnimationFrame(loop);
  }

  PM.UI = { dsay, blurt, init, onEvent, refreshSeat, setAct, say, chat, layout, cfg, fmt, sleep: sleepRaw, setPot, clearHighlights, bestFive, seatEl: i => seatEls[i], el, $, $$ };
})(window);
