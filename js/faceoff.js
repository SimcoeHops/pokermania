/* PokerMania face-off: when players are all in (two, or up to four), their portraits blow up to fill most of the screen in a loud, over-the-top "versus" sequence
   (spinning speed lines, sweat, veins, menacing katakana, screen flashes) while the board is dealt and a winner and loser are declared.
   The portraits are laid out AROUND the real board and the player's own cards, never on top of them: ui.js passes a `keep()` function that
   returns the rectangles to leave clear. Pure DOM + CSS transforms, nothing downloaded. A tap anywhere on a portrait skips it. */
(function (root) {
  'use strict';
  const PM = root.PM = root.PM || {};
  let el = null, timers = [], drops = null, pair = null, keepFn = null;   // pair: everyone shown (two to four players)
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const faceOf = s => (s.isHuman ? (PM.me && PM.me.img && PM.me.img()) : s.persona && s.persona.img) || '';
  const nameOf = s => s.isHuman ? 'YOU' : String((s.persona && s.persona.short) || s.name || '?').toUpperCase();
  const mood = (s, kind) => { const img = faceOf(s), id = s.persona && s.persona.id; return !s.isHuman && img && /\.jpg$/.test(img) && ((PM.avFrames || {})[id] || []).indexOf(kind) >= 0 ? img.replace(/\.jpg$/, '_' + kind + '.jpg') : img; };
  const fmt = n => (PM.fmt ? PM.fmt(n) : '$' + Math.round(n).toLocaleString());
  const reduced = () => { try { return root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

  function side(s, k, i) {
    const img = faceOf(s);
    return `<div class="fo-p ${k}" data-i="${i}"><div class="fo-rays"></div><div class="fo-menace">ゴゴゴゴゴゴゴゴゴゴ</div>
      <div class="fo-pic">${img ? `<img src="${esc(img)}" alt="" draggable="false">` : `<span class="fo-ini">${esc(nameOf(s)[0])}</span>`}<div class="fo-crack"></div></div><i class="fo-vein">💢</i>
      <div class="fo-nm"><b>${esc(nameOf(s))}</b><span>${fmt(s.total || 0)} in</span></div><div class="fo-hole"></div><div class="fo-stamp"></div></div>`;
  }
  function puff(txt, cls, x, y, box) { const host = box || el; if (!host) return; const n = document.createElement('i'); n.className = 'fo-fx ' + (cls || ''); n.textContent = txt; n.style.left = x + '%'; n.style.top = y + '%'; host.appendChild(n); later(() => n.remove(), 1500); }

  /** work out where the portraits and the VS zone go so that everything in `keep` stays clear */
  function layout() {
    if (!el) return false;
    const T = document.getElementById('table'); if (!T) return false;
    const t = T.getBoundingClientRect(), keep = (keepFn ? keepFn() : []).filter(r => r && r.width > 0 && r.height > 0);
    const kl = keep.length ? Math.min.apply(null, keep.map(r => r.left)) : t.left + t.width * 0.35, kr = keep.length ? Math.max.apply(null, keep.map(r => r.right)) : t.left + t.width * 0.65;
    const kt = keep.length ? Math.min.apply(null, keep.map(r => r.top)) : t.top + t.height * 0.4, gap = 10;
    const tall = t.height > t.width * 1.05, P = Array.from(el.querySelectorAll('.fo-p')), n = P.length, Z = el.querySelector('.fo-zone');
    const put = (nd, x, y, w, h) => { nd.style.left = Math.round(x) + 'px'; nd.style.top = Math.round(y) + 'px'; nd.style.width = Math.round(w) + 'px'; nd.style.height = Math.round(h) + 'px'; };
    el.classList.toggle('tall', tall); el.classList.toggle('many', n > 2);
    if (tall) {   // phone portrait: the faces share the band above the board (one row for two or three, two rows for four)
      const h = kt - t.top - gap, cols = n <= 3 ? n : 2, rows = Math.ceil(n / cols); if (h < 120 || h / rows < 96) return false;
      const w = n === 2 ? t.width / 2 + 14 : t.width / cols + 8, ph = h / rows;
      P.forEach((p, i) => { const c = i % cols, r = Math.floor(i / cols); put(p, n === 2 ? (c ? t.left + t.width - w + 2 : t.left - 2) : t.left - 4 + c * (t.width / cols), t.top + r * ph, w, ph); });
      put(Z, t.left + t.width * 0.5 - 90, t.top + h * 0.34, 180, h * 0.34);
    } else {      // wide screen: faces down each side of the board and your cards, full height (the 1st, 3rd... on the left, the 2nd, 4th... on the right)
      const wl = kl - t.left - gap, wr = t.right - kr - gap, nl = Math.ceil(n / 2), nr = Math.floor(n / 2); if (wl < 110 || wr < 110) return false;
      // each side holds its faces either stacked or side by side, whichever keeps them closest to square (a flattened box shows only a forehead)
      const arr = (w, cnt) => { const stack = Math.abs(Math.log(w / (t.height / cnt))), row = Math.abs(Math.log((w / cnt) / t.height)); return row < stack && w / cnt >= 110 ? 'row' : 'stack'; };
      const ml = arr(wl, nl), mr = arr(wr, nr); if (ml === 'stack' && t.height / nl < 105) return false;
      P.forEach((p, i) => { const left = i % 2 === 0, k = Math.floor(i / 2), cnt = left ? nl : nr, w = left ? wl : wr, x0 = left ? t.left : kr + gap, mode = left ? ml : mr;
        if (mode === 'row') put(p, x0 + k * (w / cnt), t.top, w / cnt, t.height); else put(p, x0, t.top + k * (t.height / cnt), w, t.height / cnt); });
      put(Z, (kl + kr) / 2 - 140, t.top + 6, 280, Math.max(60, kt - t.top - 14));
    }
    return true;
  }

  /** returns true if the screen was shown. `keep()` returns the rectangles (board, your cards) that must stay uncovered */
  function start(game, list, keep) {
    if (reduced() || typeof document === 'undefined' || !list || list.length < 2) return false;
    end(true); keepFn = keep || null; list = list.slice(0, 4);
    for (;;) {   // if there is no room for everyone, show fewer faces rather than none
      pair = list; const more = game && game.seats ? game.seats.filter(q => !q.folded && !q.out && list.indexOf(q) < 0).length : 0;
      el = document.createElement('div'); el.id = 'fo'; el.dataset.lvl = '0'; el.setAttribute('role', 'presentation');
      el.innerHTML = `${list.map((q, i) => side(q, i % 2 ? 'R' : 'L', i)).join('')}<div class="fo-zone"><div class="fo-vs">VS</div><div class="fo-ban"><b>ALL&nbsp;IN!!</b></div></div><div class="fo-skip">${more ? `+${more} more in the pot · ` : ''}tap a face to skip</div>`;
      document.body.appendChild(el);
      if (layout()) break;
      el.remove(); el = null; if (list.length <= 2) { pair = null; return false; } list = list.slice(0, list.length - 1);
    }
    el.querySelectorAll('.fo-p').forEach(p => { p.onclick = () => end(false); });
    void el.offsetWidth; el.classList.add('on'); hands(true);   // all-in hands are face up: show them in the portraits straight away
    drops = setInterval(() => { if (!el) return; const lvl = +el.dataset.lvl || 0, ps = el.querySelectorAll('.fo-p'), p = ps[Math.floor(Math.random() * ps.length)]; if (!p || el.querySelectorAll('.fo-fx').length > 16) return;
      puff(Math.random() < .7 ? '💦' : Math.random() < .5 ? '💢' : '⚡', 'sw', 8 + Math.random() * 78, 4 + Math.random() * 50, p); if (lvl >= 2 && Math.random() < .35) puff('ドン!', 'don', 10 + Math.random() * 60, 25 + Math.random() * 40, p); }, 240);
    try { if (PM.sfx && PM.sfx.shock) PM.sfx.shock(); } catch (e) { /* silent */ }
    try { root.addEventListener('resize', relayout); } catch (e) { /* ignore */ }
    return true;
  }
  const relayout = () => { if (el) layout(); };
  const active = () => !!el;
  function flash() { if (!el) return; el.classList.remove('fl'); void el.offsetWidth; el.classList.add('fl'); }
  function hit(word) { if (!el) return; const z = el.querySelector('.fo-zone'), n = document.createElement('div'); n.className = 'fo-hit'; n.textContent = word; z.appendChild(n); later(() => n.remove(), 1100); flash(); }

  /** a new street is being dealt on the real table: the screen reacts (the cards themselves are the table's own) */
  function street(name) { if (!el) return; el.dataset.lvl = name === 'flop' ? '1' : name === 'turn' ? '2' : '3'; el.classList.add('beat'); hit(name === 'flop' ? 'FLOP!' : name === 'turn' ? 'TURN!!' : 'RIVER!!!'); }
  /** at showdown: both hands flip inside their portraits */
  function hands(namesOnly) {
    if (!el || !pair) return; const G = PM.gfx;
    pair.forEach((s, i) => { const box = el.querySelector('.fo-p[data-i="' + i + '"] .fo-hole'); if (!box || !G || !s.hole || s.hole.length < 2 || s.hole[0] == null || s.hole[1] == null) return;
      if (!box.querySelector('.card')) s.hole.forEach((c, k) => { const card = G.cardEl(c, false); G.setCard(card, c); box.appendChild(card); later(() => card.classList.add('up'), 160 + k * 140); });
      if (s.handName && !box.querySelector('em')) { const t = document.createElement('em'); t.textContent = String(s.handName).replace(/^an? /, ''); box.appendChild(t); } });
    if (!namesOnly) { el.dataset.lvl = '4'; flash(); }
  }
  /** winner and loser. `winners` are the seats that won a share of the main pot */
  function verdict(winners) {
    if (!el || !pair) return;
    const won = pair.map(s => winners.indexOf(s) >= 0), nw = won.filter(Boolean).length, chop = nw > 1;
    const third = nw === 0 ? winners.find(w => w && w.name) : null;   // someone outside the face-off took the pot
    if (third) { const ban = el.querySelector('.fo-ban b'); if (ban) ban.textContent = (third.name + ' TAKES IT!').toUpperCase(); }
    el.dataset.lvl = '5'; flash(); el.classList.add('done'); try { if (PM.sfx && PM.sfx.reveal) PM.sfx.reveal(); } catch (e) { /* silent */ }
    pair.forEach((s, i) => {
      const p = el.querySelector('.fo-p[data-i="' + i + '"]'), img = p.querySelector('.fo-pic img'), st = p.querySelector('.fo-stamp'), w = won[i];
      p.classList.add(chop && w ? 'chop' : w ? 'win' : 'lose'); st.textContent = chop && w ? 'SPLIT!' : w ? 'WINNER!!' : 'K.O.';
      if (img) { const u = mood(s, w ? 'win' : 'lose'); if (u && u !== img.getAttribute('src')) { const pre = new Image(); pre.onload = () => { img.src = u; }; pre.src = u; } }
      if (w) for (let k = 0; k < 9; k++) later(() => puff('✨', 'spk', 6 + Math.random() * 80, 8 + Math.random() * 60, p), k * 90);
    });
    later(() => end(false), 3600);
  }
  let afterCbs = [];
  /** run `f` once the face-off has finished on its own (dropped if the hand is cut short) */
  function onEnd(f) { if (!el) f(); else afterCbs.push(f); }
  function end(instant) {
    const cbs = instant ? [] : afterCbs; afterCbs = [];
    timers.forEach(clearTimeout); timers = []; if (drops) { clearInterval(drops); drops = null; } try { root.removeEventListener('resize', relayout); } catch (e) { /* ignore */ }
    const e = el; el = null; pair = null; keepFn = null; if (!e) return;
    if (instant) { e.remove(); return; }
    e.classList.add('out'); setTimeout(() => { e.remove(); cbs.forEach(f => { try { f(); } catch (err) { /* a listener must not break the table */ } }); }, 450);
  }
  PM.faceoff = { start, street, hands, verdict, end, active, onEnd };
})(typeof window !== 'undefined' ? window : globalThis);
