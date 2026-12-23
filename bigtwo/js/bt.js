/* PokerMania Big Two: the table, the hand, the bots' moods and mouths, the effects, the panel and the settings.
   The rules live in engine.js, the opponents' brains in ai.js, everything they say in lines.js. This file is the stage. */
(function () {
  'use strict';
  const E = BT.engine, AI = BT.ai, CASTX = BT.cast, CAST = CASTX.CAST;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const later = (fn, ms) => { const t = TOK; return setTimeout(() => { if (t === TOK) fn(); }, ms); };   /* a timer that dies with its hand */
  const sleepRaw = ms => new Promise(r => setTimeout(r, ms));
  const fmt = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString();
  const sg = n => (n > 0 ? '+' : n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString();
  const rnd = (a, b) => a + Math.random() * (b - a), chance = p => Math.random() < p, pickOne = a => a[Math.floor(Math.random() * a.length)];
  const sfx = (n, a) => { try { PM.sfx[n] && PM.sfx[n](a); } catch (e) { } };
  const MOTION = ['shake', 'fireworks', 'firework', 'storm', 'flames', 'confetti', 'shock', 'impact', 'coins', 'poof', 'ring'];
  const fx = (n, ...a) => { if (reduce && MOTION.indexOf(n) >= 0) return; try { PM.fx[n] && PM.fx[n](...a); } catch (e) { } };
  const mql = matchMedia('(prefers-reduced-motion: reduce)'); let reduce = mql.matches; try { mql.addEventListener('change', e => { reduce = e.matches; }); } catch (e) { }
  const KEY = 'pm.bt.v1';

  /* ---------- saved settings and stats ---------- */
  const DEFS = { rules: {}, theme: 'classic', announcer: 'bubbles', speed: 'normal', stake: 5, ghost: true, autopass: true, sort: 'rank', sound: true, fx: true, coach: 'ask', opps: null, bank: 500, seen: false, talk: true };
  /* valid JSON of the wrong shape must never stop the game from starting: keep only fields whose type matches the default */
  const load = (k, d) => {
    let o = {}; try { const j = JSON.parse(localStorage.getItem(KEY + '.' + k) || '{}'); if (j && typeof j === 'object' && !Array.isArray(j)) o = j; } catch (e) { }
    const r = Object.assign({}, d);
    Object.keys(d).forEach(f => { const v = o[f], t = d[f]; if (v === undefined || v === null) return; if (Array.isArray(t)) { if (Array.isArray(v)) r[f] = v; } else if (typeof t === 'number') { if (typeof v === 'number' && isFinite(v)) r[f] = v; } else if (typeof t === 'object') { if (typeof v === 'object' && !Array.isArray(v)) r[f] = v; } else if (typeof v === typeof t) r[f] = v; });
    if (Array.isArray(r.hist)) r.hist = r.hist.filter(x => typeof x === 'number' && isFinite(x));
    if (r.opps === null && Array.isArray(o.opps)) r.opps = o.opps;
    return r;
  };
  let cfg = load('cfg', DEFS);
  let stats = load('stats', { hands: 0, wins: 0, losses: 0, net: 0, streak: 0, best: 0, bigWin: 0, lostCards: 0, hist: [], quads: 0, twos: 0 });
  const save = () => { try { localStorage.setItem(KEY + '.cfg', JSON.stringify(cfg)); localStorage.setItem(KEY + '.stats', JSON.stringify(stats)); } catch (e) { } };
  let rules = E.makeRules(cfg.rules);
  if (!Array.isArray(cfg.opps) || cfg.opps.length !== 3 || cfg.opps.some(i => !CASTX.byId[i])) cfg.opps = pickOpps();
  function pickOpps() { const ids = CAST.map(p => p.id); PM.rng.shuffle(ids); return ids.slice(0, 3); }

  /* ---------- state ---------- */
  const G = new E.Game(rules, PM.rng);
  let TOK = 0, humanLive = false, sel = new Set(), hintSet = null, myTurnPending = null, sortMode = cfg.sort, busy = false, inHand = false, handLeader, streakShown = 0;
  let dreaded = new Set(), cardEls = new Map(), lastRows = [], seatFace = {}, bubTimer = {}, anTimer = 0, anFlick = 0, lastRoast = 0, sheetOpen = false;
  /* iOS Safari ignores user-scalable=no: stop pinch gestures explicitly (double-tap zoom is off via touch-action: manipulation) */
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault()));
  const onTap = (el, fn) => el.addEventListener('click', fn);
  let handOpps = cfg.opps.slice();   /* the faces at the table for the hand in progress; a reroll waits for the next deal */
  let MODE = 'solo', humans = {}, MPI = null, GR = null, mpScore = 0, mpStreak = 0;   /* MODE: solo, host (friends share the table) or guest (the host runs the game). humans: local seat -> a real person's face */
  const persona = i => humans[i] || CASTX.byId[handOpps[i - 1]];
  const sleep = ms => { const t = TOK; return sleepRaw(ms * ({ chill: 1.5, normal: 1, fast: 0.45 }[cfg.speed] || 1)).then(() => { if (t !== TOK) throw 'stale'; }); };
  const SEATN = ['You', 'p1', 'p2', 'p3'], nameOf = s => s === 0 ? 'You' : persona(s).name;

  /* ---------- faces (the portrait plus a mood layer cropped from the avatar sprite sheets, same trick as the other games) ---------- */
  const AK = ['blink', 'talk', 'win', 'lose'];
  const avHas = (id, k) => !!(PM.avSheets && PM.avSheets[id] && PM.avSheets[id].indexOf(k) >= 0) || !!(PM.avX && PM.avX[id] && PM.avX[id].indexOf(k) >= 0);
  function avFace(id, k) {
    const a = AK.indexOf(k), x = PM.avXK ? PM.avXK.indexOf(k) : -1;
    if (a >= 0 && PM.avSheets && PM.avSheets[id] && PM.avSheets[id].indexOf(k) >= 0) return 'url(assets/avatars/' + id + '_anim.jpg) ' + (a * 100 / 3) + '% 0/400% auto';
    if (x >= 0 && PM.avX && PM.avX[id] && PM.avX[id].indexOf(k) >= 0) return 'url(assets/avatars/' + id + '_x.jpg) ' + (x * 100 / 9) + '% 0/1000% auto';
    return '';
  }
  const avHtml = (id, k) => { const f = k ? avFace(id, k) : ''; return '<span class="bjav" style="background-image:url(assets/avatars/' + id + '.jpg)">' + (f ? '<b class="af" style="background:' + f + '"></b>' : '') + '</span>'; };
  const pickFace = (id, list) => { const ok = list.filter(k => avHas(id, k)); return ok.length ? pickOne(ok) : ''; };
  function mood(seat, kinds, ms) {
    if (seat < 1) return; const id = persona(seat).id, k = pickFace(id, [].concat(kinds)); if (!k) return;
    seatFace[seat] = k; paintAvatar(seat); clearTimeout(seatFace['t' + seat]);
    seatFace['t' + seat] = setTimeout(() => { if (seatFace[seat] === k) { seatFace[seat] = ''; paintAvatar(seat); } }, ms || 1800);
  }
  const paintAvatar = seat => { const el = $('#seat' + seat + ' .bjav'); if (!el) return; const id = persona(seat).id; el.outerHTML = avHtml(id, seatFace[seat] || ''); };
  function moodAll(kinds, ms, p, except) { for (let s = 1; s < 4; s++) if (s !== except && chance(p == null ? 1 : p)) mood(s, kinds, ms); }

  /* ---------- seats ---------- */
  function buildSeats() {
    for (let s = 1; s < 4; s++) {
      const p = persona(s), el = $('#seat' + s);
      el.className = 'btseat s' + s;
      el.innerHTML = '<div class="bub" id="bub' + s + '"></div><div class="plate2">' + avHtml(p.id, '') + '<div><span class="nm">' + p.name + '</span><span class="sub">' + p.tag + '</span></div><span class="think">···</span></div>' +
        '<div class="cnt"><div class="stackback"></div><span class="n">0</span></div><span class="ptag">PASS</span>';
    }
  }
  function paintCount(s) {
    const el = $('#seat' + s), n = G.hands[s].length; if (!el) return;
    const sb = $('.stackback', el), k = Math.min(4, Math.max(n ? 1 : 0, Math.ceil(n / 4)));
    if (sb.children.length !== k) { sb.innerHTML = ''; for (let i = 0; i < k; i++) { const b = document.createElement('i'); b.style.transform = 'translate(' + (i * 3 - k * 1.5) + 'px,' + (i * -1.5) + 'px) rotate(' + ((i - k / 2) * 4) + 'deg)'; sb.appendChild(b); } }
    $('.n', el).textContent = n; el.classList.toggle('low', n > 0 && n <= 2); el.classList.toggle('low1', n === 1);
  }
  function paintTurn() {
    for (let s = 1; s < 4; s++) { const el = $('#seat' + s); el.classList.toggle('turn', G.turn === s && !G.done && inHand); el.classList.toggle('passed', G.passed[s] && G.R.pass === 'lock' && !G.done); }
  }
  const talkIv = {};
  function bubble(s, text, ms) {
    if (!text || !cfg.talk) return; const el = $('#bub' + s); if (!el) return; el.textContent = text; el.classList.add('on'); clearTimeout(bubTimer[s]);
    const dur = ms || Math.min(4200, 1700 + text.length * 48); bubTimer[s] = setTimeout(() => el.classList.remove('on'), dur / ({ chill: 0.8, normal: 1, fast: 1.3 }[cfg.speed] || 1));
    const id = persona(s).id; if (avHas(id, 'talk')) { let k = 0; const base = seatFace[s] || ''; clearInterval(talkIv[s]); const iv = talkIv[s] = setInterval(() => { k++; seatFace[s] = k % 2 ? 'talk' : base; paintAvatar(s); if (k > Math.min(14, text.length / 4)) { clearInterval(iv); seatFace[s] = base; paintAvatar(s); } }, 150); }
  }
  const say = (s, ev, ctx, p) => { if (!cfg.talk || s < 1 || humans[s]) return; if (p != null && !chance(p)) return; const t = CASTX.say(persona(s).id, ev, ctx); if (t) bubble(s, t); };
  /* the announcer strip */
  function announce(ev, ctx, p) {
    if (!cfg.talk || cfg.announcer === 'off') return; if (p != null && !chance(p)) return;
    const a = CASTX.ANN[cfg.announcer] || CASTX.ANN.bubbles, t = CASTX.announce(cfg.announcer in CASTX.ANN ? cfg.announcer : 'bubbles', ev, ctx); if (!t) return;
    const box = $('#annc'), img = $('#anImg'); $('#anTx').textContent = t; box.classList.add('on'); img.src = a.img;
    clearTimeout(anTimer); clearInterval(anFlick); let k = 0; anFlick = setInterval(() => { k++; img.src = k % 2 ? a.talk : a.img; if (k > Math.min(14, t.length / 4)) { clearInterval(anFlick); img.src = a.img; } }, 150);
    anTimer = setTimeout(() => box.classList.remove('on'), Math.min(7000, 3200 + t.length * 55));
  }

  /* ---------- cards ---------- */
  const cardNode = c => { const e = PM.gfx.cardEl(E.toCore(c), true); e.dataset.bc = c; e.title = E.RNAME[c >> 2] + ' of ' + ['clubs', 'diamonds', 'hearts', 'spades'][c & 3]; e.setAttribute('aria-label', e.title); return e; };
  const rectOf = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; };
  const tRect = () => $('#table').getBoundingClientRect();
  const tPos = el => { const t = tRect(), r = el.getBoundingClientRect(); return { x: r.left - t.left + r.width / 2, y: r.top - t.top + r.height / 2, w: r.width, h: r.height }; };

  /* ---------- the hand row ---------- */
  function handOrder() {
    const h = G.hands[0].slice();
    if (sortMode === 'suit') return h.sort((a, b) => (G.R.sr[a & 3] - G.R.sr[b & 3]) || (E.key(a, G.R) - E.key(b, G.R))).map(c => ({ c }));
    if (sortMode === 'smart' && h.length >= 2) {
      const pl = AI.planner(h, G.R), parts = pl.partition(); const rank = cb => cb.n >= 5 ? 0 : cb.n === 3 ? 1 : cb.n === 4 ? 1 : cb.n === 2 ? 2 : 3;
      const labels = { 0: '', 1: 'Triple', 2: 'Pair', 3: 'Singles' }, groups = [{ k: 3, cards: [] }];
      parts.filter(cb => cb.n > 1).sort((a, b) => rank(a) - rank(b) || a.key - b.key).forEach(cb => groups.push({ k: rank(cb), cb, cards: cb.cards.slice() }));
      parts.filter(cb => cb.n === 1).forEach(cb => groups[0].cards.push(cb.cards[0]));
      groups[0].cards.sort((a, b) => E.key(a, G.R) - E.key(b, G.R));
      const out = []; const ordered = groups.slice(1).concat(groups[0]).filter(g => g.cards.length);
      ordered.forEach((g, gi) => g.cards.forEach((c, i) => out.push({ c, gap: i === 0 && gi > 0, label: i === 0 ? (g.cb ? ({ straight: 'Run', flush: 'Flush', full: 'Full house', quad: 'Four+1', sflush: 'Str. flush', bomb: 'Bomb', pair: 'Pair', triple: 'Triple' })[g.cb.type] : 'Singles') : '' })));
      return out;
    }
    return h.sort((a, b) => E.key(a, G.R) - E.key(b, G.R)).map(c => ({ c }));
  }
  let fitCW = 60, slots = [];   /* slots: the strip of the row each card owns, so a tap is matched by position and not by whichever card happens to be on top */
  function layoutHand(animateIn) {
    const row = $('#handRow'), A = row.clientWidth || 360, order = handOrder(), n = order.length, gaps = order.filter(o => o.gap).length;
    const land = innerHeight <= 560 && innerWidth > innerHeight;   /* a phone on its side: the hand must leave room for the table */
    const cw = Math.max(land ? 34 : 40, Math.min(land ? Math.max(34, innerHeight * 0.17) : sortMode === 'smart' ? 74 : 84, A / (1 + 0.46 * 12 + (sortMode === 'smart' ? 0.3 * 4 : 0))));
    fitCW = cw; $('#handBar').style.setProperty('--cw', cw + 'px');
    const gap = sortMode === 'smart' ? cw * 0.3 : 0, step = n > 1 ? Math.min(cw * 0.78, (A - cw - gaps * gap) / (n - 1)) : 0, total = cw + (n - 1) * step + gaps * gap, x0 = Math.max(0, (A - total) / 2);
    const want = new Set(order.map(o => o.c));
    cardEls.forEach((el, c) => { if (!want.has(c)) { el.remove(); cardEls.delete(c); } });
    $$('.glbl', row).forEach(e => e.remove());
    let x = x0; slots = [];
    order.forEach((o, i) => {
      let el = cardEls.get(o.c), fresh = false;
      if (!el) { el = cardNode(o.c); el.style.setProperty('--cw', cw + 'px'); row.appendChild(el); cardEls.set(o.c, el); fresh = true; }
      el.style.setProperty('--cw', cw + 'px'); if (o.gap) x += gap; el.style.setProperty('--x', x.toFixed(1) + 'px'); el.style.zIndex = i + 1; el.classList.toggle('sel', sel.has(o.c));
      if (o.label) { const l = document.createElement('div'); l.className = 'glbl'; l.textContent = o.label; l.style.left = x.toFixed(1) + 'px'; row.appendChild(l); }
      if (fresh && animateIn && !reduce) { el.style.transition = 'none'; el.animate([{ opacity: 0, transform: 'translate(' + x + 'px,-90px) rotate(-8deg) scale(.7)' }, { opacity: 1, transform: 'translate(' + x + 'px,0)' }], { duration: 380, delay: i * 45, easing: 'cubic-bezier(.2,.9,.3,1.1)', fill: 'backwards' }); setTimeout(() => { el.style.transition = ''; }, 420 + i * 45); }
      slots.push({ c: o.c, x0: x }); x += step;
    });
    slots.forEach((sl, i) => { sl.x1 = i < slots.length - 1 ? slots[i + 1].x0 : sl.x0 + cw; });
    paintHandStates();
  }
  /* everything derived from the game position is computed once per position, not once per tap */
  let TD = { k: '' };
  function turnData() {
    const k = G.handNo + ':' + G.log.length + ':' + G.turn + ':' + (G.done ? 1 : 0);
    if (TD.k !== k) {
      TD = { k, _legal: null, _play: null, _adv: null,
        get legal() { return this._legal || (this._legal = G.legal(0)); },
        get playable() { if (!this._play) { this._play = new Set(); this.legal.forEach(cb => cb.cards.forEach(c => this._play.add(c))); } return this._play; },
        get advice() { return this._adv || (this._adv = AI.choose(G, 0, { skill: 1, bold: 0.45, patience: 0.5 })); } };
    }
    return TD;
  }
  const perf = []; const timed = (name, fn) => { const t0 = performance.now(); const r = fn(); perf.push([name, +(performance.now() - t0).toFixed(2)]); if (perf.length > 80) perf.shift(); return r; };
  function paintHandStates() {
    const my = humanLive && inHand && !G.done; let playable = null;
    if (my && cfg.ghost && G.table) playable = turnData().playable;
    cardEls.forEach((el, c) => { el.classList.toggle('sel', sel.has(c)); el.classList.toggle('hintc', !!(hintSet && hintSet.has(c))); el.classList.toggle('dimc', !!(playable && !playable.has(c))); });
  }
  /* Cards are picked by where the finger is along the row. On a phone a held finger shows a magnified copy of the card under it;
     slide to the one you want and let go to select it. Lifted cards no longer steal taps from their neighbours. */
  function slotAt(clientX) {
    const r = $('#handRow').getBoundingClientRect(), x = clientX - r.left; if (!slots.length) return null;
    if (x < slots[0].x0 - 10 || x > slots[slots.length - 1].x1 + 10) return null;
    for (let i = 0; i < slots.length; i++) if (x < slots[i].x1) return slots[i];
    return slots[slots.length - 1];
  }
  let peekC = -1, pressId = null;
  function peek(c, clientX) {
    let el = $('#peek');
    if (c < 0 || c == null) { if (el) el.remove(); cardEls.forEach(e => e.classList.remove('peeked')); peekC = -1; return; }
    if (!el) { el = document.createElement('div'); el.id = 'peek'; $('#handBar').appendChild(el); }
    if (peekC !== c) { peekC = c; el.textContent = ''; const n = cardNode(c); n.style.setProperty('--cw', Math.min(110, fitCW * 1.7) + 'px'); el.appendChild(n); cardEls.forEach((e, k) => e.classList.toggle('peeked', k === c)); }
    const hb = $('#handBar').getBoundingClientRect(), w = el.offsetWidth || 90;
    el.style.left = Math.max(4, Math.min(hb.width - w - 4, clientX - hb.left - w / 2)) + 'px';
  }
  const rowEl = $('#handRow');
  rowEl.addEventListener('pointerdown', e => {
    if (!inHand || (e.pointerType === 'mouse' && e.button !== 0)) return;
    pressId = e.pointerId; try { rowEl.setPointerCapture(e.pointerId); } catch (er) { }
    const sl = slotAt(e.clientX); if (e.pointerType !== 'mouse' && sl) peek(sl.c, e.clientX);
  });
  rowEl.addEventListener('pointermove', e => { if (e.pointerId !== pressId || e.pointerType === 'mouse') return; const sl = slotAt(e.clientX); peek(sl ? sl.c : -1, e.clientX); });
  rowEl.addEventListener('pointercancel', e => { if (e.pointerId === pressId) { pressId = null; peek(-1); } });
  rowEl.addEventListener('pointerup', e => {
    if (e.pointerId !== pressId) return; pressId = null; peek(-1);
    if (!inHand) return; const sl = slotAt(e.clientX); if (!sl) return; const c = sl.c;
    if (sel.has(c)) sel.delete(c); else { if (sel.size >= 5) { toast('Five cards is the most you can play at once.'); return; } sel.add(c); }
    hintSet = null; sfx('flip'); timed('tap', () => { paintHandStates(); updateChip(); updateButtons(); renderCoach(); });
  });

  /* ---------- the middle of the table ---------- */
  function seatCenter(s) { if (s === 0) { const r = rectOf($('#handRow')); return { cx: r.cx, cy: r.y + r.h * 0.4 }; } return rectOf($('#seat' + s)); }
  /* a play is shown in the order a person reads it: A-2-3-4-5 and 2-3-4-5-6 lead with the low cards, not with the engine's rank order */
  function displayOrder(cb) {
    const cs = cb.cards.slice(); if (cb.n !== 5 || (cb.type !== 'straight' && cb.type !== 'sflush')) return cs;
    const rk = cs.map(c => c >> 2); if (rk.indexOf(12) < 0) return cs;
    const wheel = rk.indexOf(11) >= 0, k = c => { const r = c >> 2; return r === 12 ? -1 : (r === 11 && wheel) ? -2 : r; };
    return cs.sort((a, b) => k(a) - k(b));
  }
  function showPlay(seat, cb, from) {
    const cur = $('#curPlay'), old = $('#oldPlays');
    if (cur.children.length) { const g = document.createElement('div'); g.className = 'grp'; while (cur.firstChild) g.appendChild(cur.firstChild); g.style.setProperty('--ox', rnd(-46, 46) + 'px'); g.style.setProperty('--oy', rnd(-26, 26) + 'px'); g.style.setProperty('--or', rnd(-12, 12) + 'deg'); old.appendChild(g); while (old.children.length > 2) old.removeChild(old.firstChild); }
    cur.className = cb.n >= 5 ? 'five' : ''; cur.textContent = '';
    const ord = displayOrder(cb); ord.forEach(c => cur.appendChild(cardNode(c)));
    if (from) { const m = new Map(cb.cards.map((c, i) => [c, from[i]])); from = ord.map(c => m.get(c)); }
    const o = from || seatCenter(seat), els = $$('.card', cur);
    els.forEach((e, i) => {
      const r = rectOf(e), f = from && from[i] ? from[i] : o, dx = f.cx - r.cx, dy = f.cy - r.cy, sc = from && from[i] ? Math.max(.6, f.w / r.w) : .45;
      if (!reduce) e.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sc + ') rotate(' + (seat === 0 ? 0 : (seat === 1 ? -20 : seat === 3 ? 20 : 0)) + 'deg)', opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 360, delay: i * 40, easing: 'cubic-bezier(.2,.85,.25,1.08)' });
    });
    const tag = $('#playTag'); tag.textContent = nameOf(seat) + ' · ' + E.name(cb); tag.classList.add('on');
    return sleepRaw(reduce ? 0 : 280);
  }
  async function sweep(winner) {
    const els = $$('#curPlay .card, #oldPlays .card'); $('#playTag').classList.remove('on'); if (!els.length) return;
    const to = seatCenter(winner); sfx('fold');
    els.forEach((e, i) => { const r = rectOf(e); if (!reduce) e.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (to.cx - r.cx) + 'px,' + (to.cy - r.cy) + 'px) scale(.35) rotate(' + rnd(-40, 40) + 'deg)', opacity: 0 }], { duration: 480, delay: i * 18, easing: 'cubic-bezier(.5,0,.8,.5)', fill: 'forwards' }); });
    await sleep(reduce ? 0 : 520); $('#curPlay').textContent = ''; $('#oldPlays').textContent = '';
  }
  function clearBoard() { $('#curPlay').textContent = ''; $('#oldPlays').textContent = ''; $('#playTag').classList.remove('on'); }

  /* ---------- the human's controls ---------- */
  function updateChip() {
    const el = $('#statusChip'), my = humanLive && inHand && !G.done; let h = '';
    if (!inHand || G.done) h = '';
    else if (!my) { const s = G.turn; h = '<span>' + nameOf(s) + ' is thinking…</span>'; }
    else {
      const guardNote = G.guardOn(0) ? ' · ' + nameOf(G.peekNext(0)) + ' has one card: singles must be your highest' : '';
      if (!sel.size) h = '<span class="you">' + (G.openPending ? 'You start. Include the ' + E.label(E.lowestCard(G.R)) : G.table ? 'Beat ' + E.name(G.table) + ' or pass' : 'You lead — play anything') + guardNote + '</span>';
      else { const cb = E.classify([...sel], G.R), why = G.why(0, [...sel]);
        if (!cb) h = '<span>' + (why || 'Not a play yet') + '</span>';
        else if (why) h = '<span class="bad">' + E.name(cb) + ' — ' + why + '</span>';
        else h = '<span class="good">✓ ' + E.name(cb) + (G.table ? ' beats ' + E.name(G.table) : '') + '</span>'; }
    }
    el.innerHTML = h;
  }
  function updateButtons() {
    const my = humanLive && inHand && !G.done, why = my && sel.size ? G.why(0, [...sel]) : 'x';
    $('#bPlay').classList.toggle('off', !(my && sel.size && !why)); $('#bPass').classList.toggle('off', !(my && G.canPass(0))); $('#bClear').disabled = !sel.size; $('#bHint').classList.toggle('off', !my);
    ['#bPlay', '#bPass', '#bHint'].forEach(q => { const b = $(q); b.setAttribute('aria-disabled', b.classList.contains('off') ? 'true' : 'false'); });
    $('#bPlay span').textContent = sel.size ? (innerWidth < 400 && !(innerHeight <= 560 && innerWidth > innerHeight) ? 'Play ' + sel.size : 'Play ' + sel.size + (sel.size === 1 ? ' card' : ' cards')) : 'Play';
    $('#turnTag').textContent = my ? (G.table ? 'YOUR TURN' : 'YOU LEAD') : ''; $('#turnTag').classList.toggle('on', my);
  }
  function waitHuman() { return new Promise(res => { myTurnPending = res; }); }
  let idleTimer = 0;
  function submit(mv) { clearTimeout(idleTimer); if (myTurnPending) { const r = myTurnPending; myTurnPending = null; humanLive = false; updateButtons(); updateChip(); paintHandStates(); r(mv); } }
  function whyNot(what) {
    if (!inHand || G.done) return;
    if (!humanLive) { toast('Hold on, it is not your turn yet.'); return; }
    if (what === 'pass') { toast(G.table ? 'You cannot pass here.' : 'You have the lead, so you have to play something.'); return; }
    if (!sel.size) { toast('Tap the cards you want to play first.'); return; }
    toast(G.why(0, [...sel]) || 'That is not a legal play.'); sfx('fold');
  }
  function tryPlay() {
    const cards = [...sel];
    if (!humanLive || !inHand || G.done || !cards.length || G.why(0, cards)) return whyNot('play');
    submit({ cards });
  }
  onTap($('#bPlay'), tryPlay);
  onTap($('#bPass'), () => { if (!humanLive || !inHand || G.done || !G.canPass(0)) return whyNot('pass'); submit({ pass: true }); });
  onTap($('#bClear'), () => { sel.clear(); hintSet = null; paintHandStates(); updateChip(); updateButtons(); renderCoach(); });
  onTap($('#bHint'), () => hint());
  $$('#sortRow button').forEach(b => b.onclick = () => { sortMode = b.dataset.sort; cfg.sort = sortMode; save(); paintSort(); layoutHand(); });
  const paintSort = () => $$('#sortRow button').forEach(b => b.classList.toggle('on', b.dataset.sort === sortMode));
  let hintTimer = 0;
  function hint() {
    if (!(humanLive && inHand && !G.done)) return;
    const r = turnData().advice;
    if (r.pass) { hintSet = null; $('#statusChip').innerHTML = '<span class="you">💡 Coach says: pass. ' + r.why + '</span>'; }
    else { hintSet = new Set(r.cards); sel.clear(); r.cards.forEach(c => sel.add(c)); paintHandStates(); $('#statusChip').innerHTML = '<span class="you">💡 ' + E.name(r.combo) + '. ' + r.why + '</span>'; }
    paintHandStates(); updateButtons(); sfx('shine'); coachShown = r; renderCoach(); try { $('#panel').querySelector('[data-t=coach]').click(); } catch (e) { }
    clearTimeout(hintTimer); hintTimer = setTimeout(() => { hintSet = null; paintHandStates(); if (humanLive) updateChip(); }, 5200);
  }
  document.addEventListener('keydown', e => {
    if (sheetOpen) { if (e.key === ' ' || e.key === 'Enter') { const b = $('#sheet .act.raise, #sheet .act.call'); if (b && e.target.tagName !== 'BUTTON') { e.preventDefault(); b.click(); } } return; }
    if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) return;
    if (e.key === 'Enter') { if (e.target.closest && e.target.closest('button,a,select,textarea')) return; e.preventDefault(); tryPlay(); } else if (e.key === 'p' || e.key === 'P') $('#bPass').click(); else if (e.key === 'Escape') $('#bClear').click(); else if (e.key === 'h' || e.key === 'H') $('#bHint').click();
  });

  /* ---------- panel ---------- */
  let coachShown = null;
  function renderCoach() {
    const box = $('#t-coach'), my = humanLive && inHand && !G.done; let h = '';
    if (!inHand || !G.hands[0].length) { box.innerHTML = '<div class="card-b"><h4>Coach</h4><p>Deal a hand and the coach will tell you the cheapest way to win a trick, when to pass, and who is about to go out.</p></div>'; return; }
    const left = [1, 2, 3].map(s => ({ s, n: G.hands[s].length })), danger = left.filter(x => x.n <= 2);
    if (danger.length) h += '<div class="card-b" style="border-color:#b4352e;background:#32140f"><h4 style="color:#ff9a90">Watch out</h4>' + danger.map(x => '<p><b>' + nameOf(x.s) + '</b> has ' + (x.n === 1 ? '<b class="bad">ONE card</b>' : '<b class="bad">two cards</b>') + '. ' + (x.n === 1 ? 'Do not lead a low single. ' + ((G.guardOn(0) && G.peekNext(0) === x.s) ? 'The guard rule: any single you play must be your highest.' : '') : 'They may be holding a pair: do not lead a low one.') + '</p>').join('') + '</div>';
    if (my) {
      const legal = turnData().legal, show = cfg.coach === 'live' || coachShown;
      if (cfg.coach === 'live' && !coachShown) coachShown = turnData().advice;
      h += '<div class="card-b"><h4>Your move <em>' + (G.table ? 'beat ' + E.name(G.table) : 'you lead') + '</em></h4>';
      if (show && coachShown) { const r = coachShown; h += '<div class="playrow"><div class="minis">' + (r.pass ? '<b class="mut">PASS</b>' : r.cards.map(c => cardNode(c).outerHTML).join('')) + '</div><small>' + (r.pass ? 'pass' : 'best') + '</small></div><p style="margin-top:8px">' + r.why + '</p>'; }
      else h += '<p>' + legal.length + ' play' + (legal.length === 1 ? '' : 's') + ' available' + (G.canPass(0) ? ', or you can pass.' : '.') + '</p><button class="btn-s" id="cShow">Show me the best play</button>';
      h += '</div>';
      if (show && legal.length > 1) { const r = turnData().advice; const top = (r.scored || []).filter(x => x.cb).sort((a, b) => b.v - a.v).slice(0, 5); h += '<div class="card-b"><h4>Other options</h4>' + top.map((x, i) => '<div class="playrow"><div class="minis">' + x.cb.cards.map(c => cardNode(c).outerHTML).join('') + '</div><small>' + (i === 0 ? 'top pick' : E.short(x.cb)) + '</small></div>').join('') + '</div>'; }
    } else if (!danger.length) h += '<div class="card-b"><h4>Coach</h4><p>Watching the table. On your turn this shows your cheapest winning play, and tells you when passing is smarter.</p></div>';
    box.innerHTML = h; const b = $('#cShow', box); if (b) b.onclick = () => hint();
  }
  function renderCardsTab() {
    const box = $('#t-cards'); if (!inHand && !G.played) { box.innerHTML = ''; return; }
    const mine = new Set(G.hands[0]), gone = new Set(G.played || []); let h = '<div class="card-b"><h4>Card tracker <em>' + (52 - mine.size - gone.size) + ' unseen</em></h4><div class="trk" style="grid-template-columns:16px repeat(13,1fr)"><span class="hd"></span>' + E.RNAME.map(r => '<span class="hd">' + r + '</span>').join('');
    const order = [0, 1, 2, 3].sort((a, b) => rules.sr[b] - rules.sr[a]);
    order.forEach(s => { h += '<span class="hd' + (s === 1 || s === 2 ? ' r' : '') + '" style="color:' + (s === 1 || s === 2 ? '#ff8a80' : '#cfd6d2') + '">' + E.SSYM[s] + '</span>'; for (let r = 0; r < 13; r++) { const c = r * 4 + s; h += '<span class="' + (mine.has(c) ? 'mine' : gone.has(c) ? 'gone' : '') + '">' + E.RN[r].replace('T', '10') + '</span>'; } });
    h += '</div><div class="legend"><span><i style="background:#e6c36a"></i>yours</span><span><i style="background:#00000060"></i>played</span><span><i style="background:#ffffff20"></i>unseen</span></div></div>';
    const unseen = G.unseen ? G.unseen(0) : [], twos = unseen.filter(c => (c >> 2) === 12).length, aces = unseen.filter(c => (c >> 2) === 11).length;
    h += '<div class="card-b"><h4>Still out there</h4><p><b>' + twos + '</b> two' + (twos === 1 ? '' : 's') + ' and <b>' + aces + '</b> ace' + (aces === 1 ? '' : 's') + ' unseen. ' + (() => { const mine = G.hands[0], hiMine = mine.length ? Math.max.apply(null, mine.map(c => E.key(c, G.R))) : -1, hiOut = unseen.length ? Math.max.apply(null, unseen.map(c => E.key(c, G.R))) : -1; return !mine.length ? '' : hiMine > hiOut ? 'Nothing out there beats your best single. You hold the boss card.' : 'Somebody is still holding a single that beats your best.'; })() + '</p><p class="mut">Cards left: ' + [1, 2, 3].map(s => nameOf(s) + ' ' + G.hands[s].length).join(' · ') + '</p></div>';
    box.innerHTML = h;
  }
  function renderRulesTab() {
    const R = rules, pn = E.presetOf(R) === 'custom' ? 'Custom rules' : E.PRESETS[E.presetOf(R)].name, ord = R.suits.split('').map(ch => E.SSYM['cdhs'.indexOf(ch)]).join(' < ');
    $('#t-rules').innerHTML = '<div class="card-b"><h4>How to win <em>' + pn + '</em></h4><p>Be the first to get rid of all 13 of your cards. Play a single card, a pair, three of a kind or a five-card hand, and everyone after you must play the same number of cards, only higher, or pass.</p><p>The <b>2</b> is the highest card, then A K Q… down to the 3. Suits break ties: <b>' + ord + '</b>.</p></div>' +
      '<div class="card-b"><h4>Five-card hands <em>low → high</em></h4><table class="rk"><tr><td>Straight</td><td>five in a row' + (R.straights === 'hk' ? ' (2 can sit at either end of the low ones)' : ', no 2s') + '</td></tr><tr><td>Flush</td><td>five of one suit' + (R.flush === 'suit' ? ' — the suit decides first' : '') + '</td></tr><tr><td>Full house</td><td>three + two</td></tr><tr><td>Four of a kind</td><td>four + any card</td></tr><tr><td>Straight flush</td><td>the royalty</td></tr></table>' + (R.bombs ? '<p style="margin-top:8px"><b>Bombs are on:</b> four of a kind as four cards beats anything except a straight flush or a bigger bomb.</p>' : '') + '</div>' +
      '<div class="card-b"><h4>This table</h4><table class="rk"><tr><td>Opening</td><td>' + (R.open ? 'must include the ' + E.label(E.lowestCard(R)) : 'any play') + '</td></tr><tr><td>Passing</td><td>' + (R.pass === 'lock' ? 'locks you out of the trick' : 'you can jump back in') + '</td></tr><tr><td>One card left</td><td>' + (R.guard ? 'if the next player is down to one card, any single you play must be your highest' : 'no guard rule') + '</td></tr><tr><td>Payout</td><td>per card left' + (R.mult ? ', bigger when stuck' : '') + (R.twos ? ', 2s count double' : '') + '</td></tr></table><p class="mut" style="margin-top:8px">Change any of this in ⚙ settings. Changes apply from the next hand.</p></div>';
  }
  function renderStatsTab() {
    const s = stats, wr = s.hands ? Math.round(100 * s.wins / s.hands) : 0, avgLeft = s.losses ? (s.lostCards / s.losses).toFixed(1) : '–';
    $('#t-stats').innerHTML = '<div class="card-b"><h4>Session <em>' + fmt(cfg.bank) + ' bankroll</em></h4><div class="statg"><div><b>' + s.hands + '</b><span>hands</span></div><div><b>' + wr + '%</b><span>won</span></div><div><b class="' + (s.net >= 0 ? 'good' : 'bad') + '">' + sg(s.net) + '</b><span>net</span></div><div><b>' + s.streak + '</b><span>streak</span></div><div><b>' + s.best + '</b><span>best streak</span></div><div><b>' + avgLeft + '</b><span>avg left</span></div></div>' +
      '<div class="spark">' + s.hist.slice(-24).map(x => '<i class="' + (x > 0 ? 'w' : 'l') + '" style="height:' + Math.min(100, 14 + Math.abs(x) * 3) + '%"></i>').join('') + '</div><p class="mut" style="margin:6px 0 0;font-size:11.5px">Last hands: green = win, red = loss (taller = bigger).</p></div>' +
      '<div class="card-b"><h4>Fun facts</h4><p>Biggest win: <b>' + sg(s.bigWin) + '</b> · Quads played: <b>' + s.quads + '</b> · Twos thrown: <b>' + s.twos + '</b></p><button class="btn-s" id="resetStats">Reset stats and bankroll</button></div>';
    const b = $('#resetStats'); if (b) b.onclick = () => { if (confirm('Reset your stats and put the bankroll back to $500?')) { stats = { hands: 0, wins: 0, losses: 0, net: 0, streak: 0, best: 0, bigWin: 0, lostCards: 0, hist: [], quads: 0, twos: 0 }; cfg.bank = 500; save(); paintBank(); renderStatsTab(); } };
  }
  const paintBank = () => { $('#pBank').textContent = MODE === 'solo' ? fmt(cfg.bank) : 'Table ' + sg(mpScore); const id = E.presetOf(rules); $('#pRules').textContent = id === 'custom' ? 'Custom rules' : E.PRESETS[id].name; };
  const refreshPanel = () => { renderCoach(); renderCardsTab(); renderRulesTab(); renderStatsTab(); };
  $$('.tabs button[data-t]').forEach(b => b.onclick = () => { $$('.tabs button[data-t]').forEach(x => x.classList.toggle('on', x === b)); $$('.pbody .tab').forEach(t => t.classList.toggle('on', t.id === 't-' + b.dataset.t)); refreshPanel(); });
  $('#bPanel').onclick = () => $('#panel').classList.toggle('open'); $('#pClose').onclick = () => $('#panel').classList.remove('open');

  /* ---------- toast / sheets ---------- */
  let sheetClosable = false, lastRes = null;
  let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }
  function openSheet(html, cls, closable) { sheetClosable = !!closable; $('#sheet').className = 'sheet ' + (cls || 'bts'); $('#sheet').innerHTML = html; $('#modal').classList.remove('hidden'); sheetOpen = true; }
  function closeSheet() { $('#modal').classList.add('hidden'); $('#sheet').textContent = ''; sheetOpen = false; }

  /* ---------- effects and sounds for what just happened ---------- */
  const centerPos = () => tPos($('#board'));
  function playFx(seat, cb, ev) {
    const c = centerPos(), W = $('#table').clientWidth, H = $('#table').clientHeight;
    const two = cb.cards.some(x => (x >> 2) === 12);
    if (cb.type === 'sflush') { sfx('shine'); sfx('thud'); fx('fireworks', 3, W, H); fx('confetti', 50); fx('shock', c.x, c.y); sfx('drumroll'); }
    else if (cb.type === 'bomb' || cb.type === 'quad') { sfx('allin'); sfx('thud'); fx('shock', c.x, c.y); fx('impact', c.x, c.y, 2); fx('shake', 4); }
    else if (cb.type === 'full') { sfx('potpush'); fx('coins', c.x, c.y, 12); fx('sparkles', c.x, c.y, 70, 16); }
    else if (cb.type === 'flush') { sfx('shine'); fx('sparkles', c.x, c.y, 90, 22); }
    else if (cb.type === 'straight') { sfx('shine'); fx('sparkles', c.x, c.y, 80, 16); }
    else if (two) { sfx('check'); fx('impact', c.x, c.y, 1); fx('sparkles', c.x, c.y, 40, 10); }
    else if (cb.n === 3) { sfx('street', 2); fx('impact', c.x, c.y, 1); }
    else if (cb.n === 2) sfx('street', 2); else sfx('deal');
  }
  const SPECIAL = { straight: 'run', flush: 'flush', full: 'full', quad: 'quad', sflush: 'sflush', bomb: 'quad' };

  /* the humor: who says what, and how often */
  function react(seat, ev) {
    const cb = ev.combo, two = cb.cards.some(c => (c >> 2) === 12), isBig = cb.n === 5 || cb.type === 'bomb';
    // the speaker's own line
    if (seat > 0) {
      if (cb.type === 'quad' || cb.type === 'bomb') say(seat, 'quad', null, 1); else if (cb.type === 'sflush') say(seat, 'sflush', null, 1);
      else if (isBig) say(seat, 'big', null, 0.5);
      else if (two) say(seat, 'two', null, 0.4);
      else if (ev.leading && chance(0.12)) say(seat, 'lead');
      mood(seat, isBig || two ? ['smirk', 'content', 'laugh'] : [], 1700);
    } else {
      if (isBig || two) { const s = 1 + Math.floor(Math.random() * 3); say(s, 'youBig', null, 0.55); moodAll(['gasp', 'worry', 'glare'], 1700, 0.5); }
    }
    // the announcer
    const sp = SPECIAL[cb.type];
    if (sp) announce(sp, null, sp === 'run' ? 0.35 : 0.7); else if (two) announce('two', null, 0.4); else announce('play', null, 0.05);
    // beaten-by-you reactions
    if (seat === 0 && G.table && ev.trick === (G.log.slice(-2)[0] || {}).trick) { const prev = G.log.slice(-2)[0]; if (prev && prev.type === 'play' && prev.seat > 0 && chance(0.28)) { say(prev.seat, 'beaten'); mood(prev.seat, ['glare', 'gasp', 'worry'], 1800); } }
    else if (seat > 0) { const prev = G.log.slice(-2)[0]; if (prev && prev.type === 'play' && prev.seat === 0 && chance(0.12)) { mood(seat, ['smirk', 'laugh'], 1500); } }
  }
  let dreadTimer = 0;
  function dread(seat) {
    const t = $('#table'); let x, y;
    if (seat === 0) { const p = tPos($('#handRow')); x = p.x; y = p.y; } else { const p = tPos($('#seat' + seat)); x = p.x; y = p.y; }
    t.style.setProperty('--dx', (100 * x / t.clientWidth) + '%'); t.style.setProperty('--dy', (100 * y / t.clientHeight) + '%');
    $$('.btseat').forEach(e => e.classList.remove('dreadseat')); if (seat > 0) $('#seat' + seat).classList.add('dreadseat');
    $('#dreadBan').textContent = seat === 0 ? 'YOU HAVE ONE CARD' : nameOf(seat).toUpperCase() + ' HAS ONE CARD';
    t.classList.add('dread'); sfx(seat === 0 ? 'shine' : 'drumroll'); fx('shock', x, y);
    clearTimeout(dreadTimer); dreadTimer = setTimeout(() => { t.classList.remove('dread'); $$('.btseat').forEach(e => e.classList.remove('dreadseat')); }, reduce ? 800 : 2600);
  }

  /* ---------- a move happens ---------- */
  async function doPlay(seat, cards) {
    const cb = E.classify(cards, G.R); let from = null;
    if (!cb || (MODE !== 'guest' && G.why(seat, cards))) throw new Error('rejected play');
    if (seat === 0) from = cb.cards.map(c => cardEls.get(c) ? rectOf(cardEls.get(c)) : null);
    if (from && from.some(x => !x)) from = null;
    const ev = G.play(seat, cards, MODE === 'guest');
    if (MODE === 'guest' && ev.out && GR) { ev.result = GR.result; G.hands = GR.hands; }
    if (MPI) MPI.played(seat, cards, ev, handStake);
    if (seat === 0) { cb.cards.forEach(c => { const el = cardEls.get(c); if (el) { el.remove(); cardEls.delete(c); } }); sel.clear(); hintSet = null; coachShown = null; layoutHand(); }
    $('#seat' + seat) && $('#seat' + seat).classList.remove('passed');
    const was = $('#playTag'); was.classList.remove('on');
    await showPlay(seat, cb, from); playFx(seat, cb, ev);
    if (seat > 0) paintCount(seat);
    if (seat === 0) { if (cb.type === 'quad' || cb.type === 'bomb') stats.quads++; stats.twos += cb.cards.filter(c => (c >> 2) === 12).length; }
    react(seat, ev);
    if (!ev.out) {
      const left = G.hands[seat].length;
      if (left === 1 && !dreaded.has(seat)) { dreaded.add(seat); dread(seat); say(seat, 'last1', null, 1); announce('last1', null, 1); if (seat === 0) { const s = 1 + Math.floor(Math.random() * 3); later(() => say(s, 'youLast1', null, 0.8), 900); moodAll(['worry', 'gasp'], 2000, 0.8); } else { moodAll(['worry', 'gasp'], 1800, 0.5, seat); } }
      else if (left === 2 && !dreaded.has(seat + 10)) { dreaded.add(seat + 10); say(seat, 'last2', null, 0.7); announce('last2', null, 0.6); }
    }
    return ev;
  }
  async function doPass(seat) {
    const ev = G.pass(seat); if (MPI) MPI.passed(seat, ev); $('#seat' + seat) && seat > 0 && $('#seat' + seat).classList.add('passed'); sfx('check');
    if (seat > 0) { say(seat, 'pass', null, 0.1); mood(seat, ['sideL', 'sideR', 'yawn', 'content'], 1200); } else if (chance(0.15)) say(1 + Math.floor(Math.random() * 3), 'pass', null, 1);
    if (ev.trickOver) { await sleep(280); await sweep(ev.winner); for (let s = 1; s < 4; s++) $('#seat' + s).classList.remove('passed'); if (chance(0.18)) announce('play'); }
    return ev;
  }

  /* ---------- the game loop ---------- */
  async function botMove(seat) {
    const p = persona(seat); let mv;
    try { mv = AI.choose(G, seat, p); } catch (e) { mv = null; }
    if (!mv || (!mv.pass && !mv.cards)) { const L = G.legal(seat); mv = L.length ? { cards: L[0].cards } : { pass: true }; }
    if (mv.pass && !G.canPass(seat)) { const L = G.legal(seat); mv = { cards: L[0].cards }; }
    return mv;
  }
  async function humanMove() {
    hintSet = null; coachShown = null; humanLive = true; layoutHand();
    const L = turnData().legal;
    sfx('turn', L.length && L.some(cb => cb.cards.some(c => (c >> 2) >= 11)) ? 'hi' : undefined);
    updateChip(); updateButtons(); renderCoach(); paintHandStates();
    if (!L.length && G.canPass(0)) {
      $('#statusChip').innerHTML = '<span class="bad">Nothing in your hand beats ' + E.name(G.table) + '.' + (cfg.autopass ? ' Passing…' : '') + '</span>';
      if (cfg.autopass) { humanLive = false; updateButtons(); paintHandStates(); await sleep(1100); return { pass: true }; }
    }
    clearTimeout(idleTimer); idleTimer = later(() => { if (humanLive) say(1 + Math.floor(Math.random() * 3), 'idle', null, 1); }, 25000);
    return waitHuman();
  }
  let handStake = cfg.stake, home = () => { };
  async function presentDeal() {
    const first = G.starter;
    cardEls.forEach(el => el.remove()); cardEls.clear(); $('#handRow').textContent = '';
    for (let s = 1; s < 4; s++) { seatFace[s] = ''; paintAvatar(s); $('#seat' + s).classList.remove('passed', 'turn', 'dreadseat'); $('#bub' + s).classList.remove('on'); const n = $('#seat' + s + ' .n'); n.textContent = '0'; $('#seat' + s + ' .stackback').textContent = ''; }
    paintBank(); sfx('shuffle'); announce('deal', null, 0.9); say(1 + Math.floor(Math.random() * 3), 'deal', null, 0.6);
    layoutHand(true);
    for (let k = 1; k <= 13; k++) { for (let s = 1; s < 4; s++) { const e = $('#seat' + s + ' .n'); e.textContent = k; } if (k % 3 === 1) sfx('deal'); await sleep(reduce ? 0 : 45); }
    for (let s = 1; s < 4; s++) paintCount(s);
    await sleep(350);
    inHand = true; busy = false; refreshPanel(); paintTurn();
    { const t = $('#playTag'); t.textContent = G.openPending ? nameOf(first) + (first === 0 ? ' start' : ' starts') + ' with the ' + E.label(E.lowestCard(G.R)) : nameOf(first) + (first === 0 ? ' lead' : ' leads'); t.classList.add('on'); }
  }
  function runHand() { return runHandInner().catch(e => { if (e !== 'stale') console.error(e); }); }
  async function runHandInner() {
    const my = ++TOK; inHand = false; humanLive = false; sel.clear(); hintSet = null; coachShown = null; dreaded = new Set(); clearBoard(); busy = true;
    humans = MPI ? (MPI.beforeDeal() || {}) : {};
    G.R = E.makeRules(rules); handStake = cfg.stake; handOpps = cfg.opps.slice(); buildSeats(); G.deal(handLeader); if (MPI) MPI.dealt(handStake);
    await presentDeal();
    try {
      while (!G.done) {
        const s = G.turn; paintTurn(); updateChip(); updateButtons(); renderCardsTab(); paintHandStates();
        let mv;
        if (s === 0) mv = await humanMove();
        else if (MPI && MPI.isRemote(s)) mv = await MPI.move(s, () => botMove(s));
        else {
          if (avHas(persona(s).id, 'think') && chance(0.6)) mood(s, ['think', 'sideL', 'sideR'], 1100);
          await sleep(rnd(650, 1350) * (G.hands[s].length <= 3 ? 1.25 : 1)); mv = await botMove(s);
        }
        if (TOK !== my) return;
        if (s === 0 && !mv.pass && (!mv.cards || !mv.cards.length || G.why(0, mv.cards))) { toast('That is not a legal play. Pick again.'); continue; }
        if (mv.pass) await doPass(s); else { const ev = await doPlay(s, mv.cards); if (ev.out) { await finish(ev); return; } }
        if (TOK !== my) return;
        await sleep(160);
      }
    } catch (e) { if (e !== 'stale') { console.error(e); toast('Something odd happened. Dealing again.'); setTimeout(() => { if (TOK === my) runHand(); }, 800); } }
  }


  /* ---------- playing together: the guest's side. The host runs the game; this phone shows it from its own seat and sends this player's moves. ---------- */
  function setRoster(roster) {
    humans = {}; handOpps = [null, null, null];
    roster.forEach((r, i) => { if (!i) return; if (r.human) humans[i] = { id: r.img, name: r.name, tag: r.host ? 'the host' : 'friend', human: true }; else handOpps[i - 1] = r.pid; });
  }
  function guestReset() { const my = ++TOK; inHand = false; humanLive = false; myTurnPending = null; sel.clear(); hintSet = null; coachShown = null; dreaded = new Set(); clearBoard(); busy = true; closeSheet(); GR = null; return my; }
  function guestRefresh() { paintTurn(); updateChip(); updateButtons(); renderCardsTab(); paintHandStates(); }
  async function guestDeal(m) {
    try { guestReset(); rules = E.makeRules(m.rules); G.R = E.makeRules(m.rules); handStake = m.stake; setRoster(m.roster); buildSeats(); G.loadView(m.view); mpScore = m.scores ? m.scores[0] : mpScore; paintBank(); await presentDeal(); guestRefresh(); }
    catch (e) { if (e !== 'stale') console.error(e); }
  }
  async function guestEvent(m) {
    const my = TOK; if (!inHand) return;
    try {
      if (m.k === 'pass') await doPass(m.seat);
      else { GR = m.result ? { result: m.result, hands: m.hands } : null; const ev = await doPlay(m.seat, m.cards); if (ev.out) { await finish(ev); return; } }
      if (TOK !== my) return; await sleep(160); guestRefresh();
    } catch (e) { if (e !== 'stale') console.error(e); }
  }
  async function guestTurn(m) {
    if (!inHand || G.done || G.turn !== 0) return; const my = TOK; guestRefresh(); if (m.err) { toast(m.err); sfx('fold'); }
    try { const mv = await humanMove(); if (TOK !== my) return; if (MPI) MPI.send({ t: 'mv', tid: m.tid, mv }); } catch (e) { if (e !== 'stale') console.error(e); }
  }
  async function guestSync(m) {   /* rejoining in the middle of a hand: rebuild the table from the host's view */
    try {
      guestReset(); rules = E.makeRules(m.rules); G.R = E.makeRules(m.rules); handStake = m.stake; setRoster(m.roster); buildSeats(); G.loadView(m.view); mpScore = m.scores ? m.scores[0] : mpScore; paintBank();
      cardEls.forEach(el => el.remove()); cardEls.clear(); $('#handRow').textContent = ''; for (let s = 1; s < 4; s++) { seatFace[s] = ''; paintAvatar(s); paintCount(s); }
      layoutHand(); inHand = true; busy = false; refreshPanel();
      if (G.table) await showPlay(G.lastBy, G.table, null);
      guestRefresh();
    } catch (e) { if (e !== 'stale') console.error(e); }
  }

  /* ---------- the end of a hand ---------- */
  async function finish(ev) {
    inHand = false; humanLive = false; const res = ev.result, w = res.winner, stake = handStake; res.stake = stake; paintTurn(); updateButtons(); updateChip();
    const net = res.delta[0] * stake; let refilled = false, streak = 0;
    if (MODE === 'solo') {
      cfg.bank += net; stats.hands++; stats.net += net;
      if (w === 0) { stats.wins++; stats.streak++; stats.best = Math.max(stats.best, stats.streak); stats.bigWin = Math.max(stats.bigWin, net); } else { stats.losses++; stats.streak = 0; stats.lostCards += G.hands[0].length; }
      stats.hist.push(w === 0 ? Math.max(1, Math.round(net / stake)) : -Math.max(1, Math.round(-net / stake))); stats.hist = stats.hist.slice(-40);
      if (cfg.bank <= 0) { cfg.bank = 500; refilled = true; }
      streak = stats.streak;
    } else { mpStreak = w === 0 ? mpStreak + 1 : 0; streak = mpStreak; if (res.scores) mpScore = res.scores[0]; }
    res.streak = streak;
    if (MODE !== 'guest') handLeader = w; save(); paintBank();
    for (let s = 1; s < 4; s++) { $('#seat' + s).classList.remove('turn'); paintCount(s); }
    const wc = w === 0 ? { x: tPos($('#handRow')).x, y: tPos($('#handRow')).y } : tPos($('#seat' + w)), W = $('#table').clientWidth, H = $('#table').clientHeight;
    if (w === 0) {
      sfx('win'); sfx('potpush', net / stake); fx('fireworks', 3 + Math.min(3, streak), W, H); fx('confetti', 90); fx('coins', wc.x, wc.y - 40, 16);
      if (streak >= 2) { sfx('heat', Math.min(4, streak + 1)); fx('flames', wc.x, wc.y, Math.min(3, streak - 1), wc.x, wc.y); }
      announce('youWin', null, 1); if (streak >= 2) later(() => announce('streak'), 2500);
      for (let s = 1; s < 4; s++) { mood(s, ['lose', 'worry', 'glare', 'gasp'], 3000); }
      say(1 + Math.floor(Math.random() * 3), 'youWin', null, 1);
    } else {
      sfx('lose'); mood(w, ['win', 'laugh', 'smirk'], 4000); say(w, 'win', { n: 0 }, 1); announce('win', null, 0.8); fx('sparkles', wc.x, wc.y, 60, 20); fx('coins', wc.x, wc.y, 10);
      const stuck = G.hands[0].length >= 8; if (stuck) { later(() => { fx('storm', tPos($('#handRow')).x, tPos($('#handRow')).y - 60); }, 400); const o = 1 + Math.floor(Math.random() * 3); later(() => say(o === w ? (w % 3) + 1 : o, 'youStuck', null, 1), 1600); announce('youStuck', null, 1); }
      for (let s = 1; s < 4; s++) if (s !== w) { const stuckLeft = G.hands[s].length >= 8; if (stuckLeft && chance(0.6)) later(() => say(s, 'stuck', null, 1), 800 + s * 500); else if (chance(0.45)) later(() => say(s, 'lose', { w: nameOf(w) }, 1), 800 + s * 500); mood(s, ['lose', 'worry'], 2500); }
    }
    await sleepRaw(reduce ? 200 : 2300);
    showResult(res, net, refilled);
  }
  function showResult(res, net, refilled) {
    lastRes = [res, net, refilled]; const w = res.winner, y = w === 0;
    let rows = '';
    for (let s = 0; s < 4; s++) {
      const p = s === 0 ? null : persona(s), d = res.delta[s] * (res.stake || handStake), det = res.detail[s];
      rows += '<tr><td><div class="who">' + (p ? '<img src="assets/avatars/' + p.id + '.jpg" alt="">' : '<img src="assets/avatars/hero_pro.jpg" alt="" onerror="this.style.visibility=\'hidden\'">') + '<span>' + (p ? p.name : 'You') + (s === w ? ' 🏆' : '') + '</span></div></td><td class="left">' +
        (s === w ? '<span class="good">out</span>' : '<div class="minis">' + G.hands[s].map(c => cardNode(c).outerHTML).join('') + '</div>') + '</td><td class="amt ' + (d > 0 ? 'good' : d < 0 ? 'bad' : '') + '">' + (s === w ? sg(d) : sg(d) + '<br><small class="mut" style="font:600 10px Inter">' + det.left + ' left' + (det.mult > 1 ? ' ×' + det.mult : '') + '</small>') + '</td></tr>';
    }
    const kind = y ? 'youWin' : G.hands[0].length >= 8 ? 'youLoseBig' : 'youLoseSmall';
    const bonus = y && (res.streak || 0) >= 3 ? CASTX.summary('streak', { n: res.streak }) : refilled ? CASTX.summary('broke') : y && res.delta[0] >= 20 ? CASTX.summary('bigWin') : '';
    openSheet('<h2 class="winhead ' + (y ? 'y' : 'n') + '">' + (y ? 'You went out first!' : nameOf(w) + ' goes out') + '</h2><p class="lead">' + (net >= 0 ? 'You collect ' : 'You pay ') + '<b class="' + (net >= 0 ? 'good' : 'bad') + '">' + sg(net) + '</b> · ' + (MODE === 'solo' ? 'bankroll ' + fmt(cfg.bank) : 'table score ' + sg(mpScore)) + '</p>' +
      '<table class="tally">' + rows + '</table>' + (res.scores ? '<div class="mpscore">' + res.scores.map((v, i) => '<span class="' + (v > 0 ? 'good' : v < 0 ? 'bad' : '') + '">' + nameOf(i) + ' <b>' + sg(v) + '</b></span>').join('') + '</div>' : '') + '<div class="bigline">' + CASTX.summary(kind) + (bonus ? ' ' + bonus : '') + '</div><div class="tipline"><b>Tip:</b> ' + CASTX.tip() + '</div>' +
      '<div class="sheetbtns"><button class="act ghost" id="rSet"><span>⚙ Rules</span></button>' + (MODE === 'guest' ? '<button class="act raise off" id="rNext" aria-disabled="true"><span>Waiting for the host…</span></button>' : '<button class="act raise" id="rNext"><span>Next hand</span><kbd>Space</kbd></button>') + '</div>');
    $('#rNext').onclick = () => { if (MODE === 'guest') return; closeSheet(); refreshPanel(); runHand(); }; $('#rSet').onclick = () => settings(() => showResult(res, net, refilled));
    refreshPanel(); sheetOpen = true;
  }

  /* ---------- settings ---------- */
  function settings(after) {
    const R = rules, pid = E.presetOf(R);
    const seg = (id, opts, cur) => '<div class="seg" data-k="' + id + '">' + opts.map(o => '<button data-v="' + o[0] + '"' + (String(cur) === String(o[0]) ? ' class="on"' : '') + '>' + o[1] + '</button>').join('') + '</div>';
    const tog = (id, on) => '<button class="tog' + (on ? ' on' : '') + '" data-k="' + id + '" aria-pressed="' + !!on + '"></button>';
    openSheet('<h2>Big Two <em>rules &amp; style</em></h2><p class="lead">Pick a preset, then tweak anything. Rule changes start with the next hand.</p>' +
      '<div class="pres">' + Object.keys(E.PRESETS).map(id => '<button data-pre="' + id + '"' + (pid === id ? ' class="on"' : '') + '>' + E.PRESETS[id].name + '<small>' + E.PRESETS[id].blurb + '</small></button>').join('') + '</div>' +
      '<div class="row2"><div>Suit order<small>Low → high. Breaks ties between equal cards.</small></div>' + seg('suits', [['dchs', '♦ ♣ ♥ ♠'], ['cdhs', '♣ ♦ ♥ ♠'], ['cshd', '♣ ♠ ♥ ♦']], R.suits) + '</div>' +
      '<div class="row2"><div>Straights<small>Whether a 2 can sit in a straight</small></div>' + seg('straights', [['hk', 'A-2-3-4-5 &amp; 2-3-4-5-6'], ['plain', '3 to A only']], R.straights) + '</div>' +
      '<div class="row2"><div>Flushes<small>Ranks first: compare the cards from the top down, suit last. Suit first: suit decides, then ranks.</small></div>' + seg('flush', [['rank', 'Ranks first'], ['suit', 'Suit first']], R.flush) + '</div>' +
      '<div class="row2"><div>Bombs<small>Four of a kind as four cards beats anything but a straight flush</small></div>' + tog('bombs', R.bombs) + '</div>' +
      '<div class="row2"><div>Passing<small>Locked out for the trick, or free to jump back in</small></div>' + seg('pass', [['lock', 'Locked out'], ['free', 'Free']], R.pass) + '</div>' +
      '<div class="row2"><div>Guard rule<small>Next player on one card: a single must be your highest</small></div>' + tog('guard', R.guard) + '</div>' +
      '<div class="row2"><div>Opening play includes the lowest card<small>The ' + E.label(E.lowestCard(R)) + ' under the current suit order</small></div>' + tog('open', R.open) + '</div>' +
      '<div class="row2"><div>Who leads the next hand<small>The last winner, or whoever holds the lowest card</small></div>' + seg('lead', [['winner', 'Winner'], ['lowest', 'Lowest card']], R.lead) + '</div>' +
      '<div class="row2"><div>Stuck hands pay extra<small>8–9 cards ×2, 10–12 ×3, all 13 ×4</small></div>' + tog('mult', R.mult) + '</div>' +
      '<div class="row2"><div>2s count double<small>When settling up, each 2 left in your hand costs two cards</small></div>' + tog('twos', R.twos) + '</div>' +
      '<h3>Table</h3><div class="themes">' + [['classic', 'CLASSIC FELT'], ['jade', 'JADE &amp; LACQUER'], ['night', 'MACAU NIGHT']].map(t => '<button class="t-' + t[0] + (cfg.theme === t[0] ? ' on' : '') + '" data-th="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
      '<div class="row2"><div>Stake per card</div>' + seg('stake', [[1, '$1'], [5, '$5'], [10, '$10'], [25, '$25']], cfg.stake) + '</div>' +
      '<div class="row2"><div>Announcer</div>' + seg('announcer', [['bubbles', 'Bubbles'], ['sal', 'Sal'], ['vex', 'Vex'], ['off', 'Off']], cfg.announcer) + '</div>' +
      '<div class="row2"><div>Table talk<small>Speech bubbles and the announcer</small></div>' + tog('talk', cfg.talk) + '</div>' +
      '<div class="row2"><div>Opponent speed</div>' + seg('speed', [['chill', 'Chill'], ['normal', 'Normal'], ['fast', 'Fast']], cfg.speed) + '</div>' +
      '<div class="row2"><div>Coach<small>Ask = on demand · Live = always shows the best play</small></div>' + seg('coach', [['ask', 'Ask'], ['live', 'Live']], cfg.coach) + '</div>' +
      '<div class="row2"><div>Dim cards that cannot play</div>' + tog('ghost', cfg.ghost) + '</div>' +
      '<div class="row2"><div>Auto-pass when nothing beats it</div>' + tog('autopass', cfg.autopass) + '</div>' +
      '<div class="row2"><div>Sound</div>' + tog('sound', cfg.sound) + '</div><div class="row2"><div>Particle effects</div>' + tog('fx', cfg.fx) + '</div>' +
      '<h3>Your opponents</h3><div class="opps">' + cfg.opps.map(i => '<figure><img src="assets/avatars/' + i + '.jpg" alt="">' + CASTX.byId[i].name + '</figure>').join('') + '<button class="btn-s" id="shufOpps">🔀 New opponents</button></div>' +
      '<div class="sheetbtns"><button class="act raise" id="sDone"><span>Done</span></button></div>', 'bts', !after);
    const sheet = $('#sheet'), setRule = (k, v) => { const o = Object.assign({}, cfg.rules, rules, {}); o[k] = v; delete o.sr; cfg.rules = Object.assign({}, o); rules = E.makeRules(cfg.rules); save(); paintBank(); renderRulesTab(); };
    $$('[data-pre]', sheet).forEach(b => b.onclick = () => { cfg.rules = Object.assign({}, E.presetRules(b.dataset.pre)); delete cfg.rules.sr; rules = E.makeRules(cfg.rules); save(); paintBank(); renderRulesTab(); settings(after); });
    $$('.seg', sheet).forEach(sg0 => $$('button', sg0).forEach(b => b.onclick = () => {
      const k = sg0.dataset.k, v = b.dataset.v; const n = /^\d+$/.test(v) ? +v : v;
      if (['suits', 'straights', 'flush', 'pass', 'lead'].indexOf(k) >= 0) { setRule(k, v); settings(after); return; }
      cfg[k] = n; save(); if (k === 'speed' || k === 'announcer' || k === 'coach' || k === 'stake') { $$('button', sg0).forEach(x => x.classList.toggle('on', x === b)); if (k === 'coach') { coachShown = null; renderCoach(); } if (k === 'announcer') announce('deal', null, 1); }
    }));
    $$('.tog', sheet).forEach(b => b.onclick = () => {
      const k = b.dataset.k, on = !b.classList.contains('on');
      if (['bombs', 'guard', 'open', 'mult', 'twos'].indexOf(k) >= 0) { setRule(k, on); settings(after); return; }
      cfg[k] = on; if (k === 'sound') { PM.sfx.set(on); $('#bSound').textContent = on ? '🔊' : '🔇'; } if (k === 'fx') fx('enable', on); save(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); paintHandStates();
    });
    $$('[data-th]', sheet).forEach(b => b.onclick = () => { cfg.theme = b.dataset.th; save(); applyTheme(); $$('[data-th]', sheet).forEach(x => x.classList.toggle('on', x === b)); });
    $('#shufOpps').onclick = () => { cfg.opps = pickOpps(); save(); settings(after); toast('New faces arrive with the next hand.'); };
    $('#sDone').onclick = () => { closeSheet(); refreshPanel(); after && after(); };
    if (MODE === 'guest') {   /* the host sets the rules and the stake; a guest only sets what is theirs */
      $$('.pres', sheet).forEach(e => e.remove());
      $$('.row2', sheet).forEach(r => { const k = $('[data-k]', r); if (k && ['suits', 'straights', 'flush', 'bombs', 'pass', 'guard', 'open', 'lead', 'mult', 'twos', 'stake'].indexOf(k.dataset.k) >= 0) r.remove(); });
      $$('.opps', sheet).forEach(e => { if (e.previousElementSibling && e.previousElementSibling.tagName === 'H3') e.previousElementSibling.remove(); e.remove(); });
      const ld = $('.lead', sheet); if (ld) ld.textContent = 'The host sets the rules and the stake. These are your own table and sound settings.';
    }
  }
  function applyTheme() { document.body.classList.remove('th-classic', 'th-jade', 'th-night'); document.body.classList.add('th-' + cfg.theme); fx('theme', { classic: 'vegas', jade: 'jade', night: 'royal' }[cfg.theme]); }

  /* ---------- first-run welcome ---------- */
  function howto(done) {
    openSheet('<div class="howto"><h2>Welcome to <em>Big Two</em></h2><p class="lead">Be the first to get rid of all 13 of your cards. That is the whole game. The rest is pride.</p><ol>' +
      '<li><b>Tap cards</b> to pick them, then <b>Play</b>. A single, a pair, three of a kind, or a five-card hand (straight, flush, full house…).</li>' +
      '<li><b>Beat the table.</b> Whatever is in the middle, answer with the same number of cards, only higher (among five-card hands a flush beats a straight, and so on up). Or <b>Pass</b>.</li>' +
      '<li><b>The 2 is the highest card.</b> Yes. Then Ace, King, down to 3. Suits break ties: ♦ ♣ ♥ ♠.</li>' +
      '<li><b>Smart sort</b> groups your hand into pairs and runs. The <b>💡 Hint</b> button shows the cheapest winning play. The bots are rude about it either way.</li></ol>' +
      '<div class="sheetbtns"><button class="act ghost" id="hRules"><span>⚙ House rules</span></button><button class="act raise" id="hGo"><span>Deal me in</span></button></div></div>');
    $('#hGo').onclick = () => { cfg.seen = true; save(); closeSheet(); done(); }; $('#hRules').onclick = () => settings(() => howto(done));
  }

  /* ---------- start up ---------- */
  function resize() { if (!cardEls.size && !G.hands[0].length) return; layoutHand(); }
  let rz = 0; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(resize); });
  function init() {
    document.body.insertAdjacentHTML('afterbegin', PM.gfx.DEFS);
    applyTheme(); fx('enable', cfg.fx); PM.sfx.set(cfg.sound); $('#bSound').textContent = cfg.sound ? '🔊' : '🔇';
    $('#bSound').onclick = () => { cfg.sound = !cfg.sound; PM.sfx.set(cfg.sound); $('#bSound').textContent = cfg.sound ? '🔊' : '🔇'; save(); };
    $('#bSettings').onclick = () => settings();
    $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && sheetClosable) closeSheet(); });
    paintSort(); buildSeats(); paintBank(); refreshPanel();
    const a = CASTX.ANN[cfg.announcer]; if (a) $('#anImg').src = a.img;
    const go = () => { PM.sfx.unlock(); runHand(); };
    const ready = () => { openSheet('<h2>Ready to <em>climb</em>?</h2><p class="lead">' + fmt(cfg.bank) + ' bankroll · ' + (E.presetOf(rules) === 'custom' ? 'house rules' : E.PRESETS[E.presetOf(rules)].name) + ' · ' + cfg.opps.map(i => CASTX.byId[i].name).join(', ') + ' are waiting.</p><div class="sheetbtns"><button class="act ghost" id="gSet"><span>⚙ Rules</span></button><button class="act ghost" id="gTog"><span>👥 Friends</span></button><button class="act raise" id="gGo"><span>Deal</span><kbd>Space</kbd></button></div>'); $('#gGo').onclick = () => { closeSheet(); go(); }; $('#gSet').onclick = () => settings(ready); $('#gTog').onclick = () => { if (PM.bigtwo.mpApi) PM.bigtwo.mpApi.lobby(); else toast('Playing together is not available here.'); }; };
    home = () => { if (!cfg.seen) howto(go); else ready(); };
    if (/[#&]join=/.test(location.hash)) return;   /* arriving from a friend's link: mp.js takes it from here */
    if (!cfg.seen) howto(go); else ready();
  }
  PM.bigtwo = { perf, displayOrder, G, cfg: () => cfg, stats: () => stats, rules: () => rules, layoutHand, sel, state: () => ({ inHand, busy, TOK, humanLive }), _runHand: runHand, _dread: dread };
  /* the seam that mp.js plugs into (the network side of playing together) */
  PM.bigtwo.mp = {
    install: m => { MPI = m; }, reset: () => guestReset(), mode: () => MODE, setMode: m => { MODE = m; if (m === 'solo') { mpScore = 0; mpStreak = 0; humans = {}; } paintBank(); },
    guest: { deal: guestDeal, event: guestEvent, turn: guestTurn, sync: guestSync }, G, rules: () => rules, stake: () => handStake, opps: () => handOpps.slice(), humans: () => humans, inHand: () => inHand,
    openSheet, closeSheet, toast, bubble, sfx, home: () => home(), cfg: () => cfg, runHand, resetScore: () => { mpScore = 0; mpStreak = 0; paintBank(); }, persona
  };
  init();
})();
