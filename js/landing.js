/* PokerMania lobby: floating embers, tilting game tiles, card fans, sparkle rings and the launch into a game. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.body.insertAdjacentHTML('afterbegin', PM.gfx.DEFS);

  /* card fans: a royal flush for poker, a natural for blackjack */
  function fan(el, cards, spread, lift) {
    cards.forEach((c, i) => { const k = cards.length === 1 ? 0 : i / (cards.length - 1) - .5, n = PM.gfx.cardEl(c, true); n.style.setProperty('--a', (k * spread) + 'deg'); n.style.setProperty('--x', (k * lift) + 'px'); n.style.zIndex = i; el.appendChild(n); });
  }
  fan($('#fanP'), [35, 39, 43, 47, 51], 46, 54);      // T J Q K A of spades
  fan($('#fanB'), [51, 46], 20, 56);                  // A spades + K hearts
  fan($('#fanT'), [0, 1, 2, 3], 36, 44);              // the four 2s: the highest cards in Big Two

  /* a few of the table characters */
  const who = (id, ids) => { const w = $(id); ids.forEach(a => { const i = document.createElement('img'); i.src = 'assets/avatars/' + a + '.jpg'; i.alt = ''; i.loading = 'lazy'; w.appendChild(i); }); };
  who('#whoP', ['ana', 'gus', 'chad', 'zora', 'rex']); who('#whoB', ['sal', 'vex', 'dale']); who('#whoT', ['mei', 'hank', 'brock', 'gloria']);

  /* what you did last time */
  try {
    const st = JSON.parse(localStorage.getItem('pm.bj.v1.stats') || 'null');
    if (st && st.hands) $('#metaB').textContent = 'Last session: ' + st.hands + ' hands · ' + (st.net >= 0 ? '+' : '−') + '$' + Math.abs(Math.round(st.net));
    const bt = JSON.parse(localStorage.getItem('pm.bt.v1.stats') || 'null');
    if (bt && bt.hands) $('#metaT').textContent = bt.hands + ' hands · ' + (bt.wins || 0) + ' wins';
    const pk = JSON.parse(localStorage.getItem('pokermania.v1') || 'null'); if (pk && Object.keys(pk).length) $('#metaP').textContent = 'Welcome back';
    const ln = JSON.parse(localStorage.getItem('pm.learn.v1') || 'null'); if (ln) { const m = $('#metaL'); if (ln.grad) m.textContent = 'Replay'; else if (ln.at) m.textContent = 'Continue · Ch ' + (ln.at.c + 1); }
  } catch (e) { }

  /* tilt + glare following the pointer, and the sparkle ring on hover */
  const lastRing = new WeakMap();
  $$('.tile').forEach(t => {
    const art = $('.art', t), tier = t.classList.contains('poker') ? 1 : 2;
    const move = e => { const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; t.style.setProperty('--ry', ((x - .5) * 10).toFixed(2) + 'deg'); t.style.setProperty('--rx', ((.5 - y) * 8).toFixed(2) + 'deg'); t.style.setProperty('--mx', (x * 100) + '%'); t.style.setProperty('--my', (y * 100) + '%'); };
    const enter = () => { const now = Date.now(); if (reduce || now - (lastRing.get(t) || 0) < 2600) return; lastRing.set(t, now); try { const r = $('.cta', t).getBoundingClientRect(); const w = r.width * 1.05, h = r.height * 1.5; PM.fx.ring({ x: r.left + r.width / 2 - w / 2, y: r.top + r.height / 2 - h / 2, w, h }, tier); PM.sfx.shine(); } catch (e) { } };
    if (!reduce) { t.addEventListener('pointermove', move); t.addEventListener('pointerleave', () => { t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg'); }); }
    t.addEventListener('pointerenter', enter); t.addEventListener('focus', enter);
    t.addEventListener('click', e => {
      const ll = e.target.closest && e.target.closest('.learnlink'); if (ll) { e.preventDefault(); if (e.metaKey || e.ctrlKey || e.shiftKey) window.open(ll.dataset.href, '_blank'); else location.href = ll.dataset.href; return; }
      if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); if (t.classList.contains('go')) return; t.classList.add('go'); document.body.classList.add('leaving');
      try { PM.sfx.unlock(); PM.sfx.deal(); setTimeout(() => PM.sfx.potpush && PM.sfx.potpush(), 120); const r = art.getBoundingClientRect(); PM.fx.sparkles(r.left + r.width / 2, r.top + r.height / 2, 90, 60); PM.fx.coins(r.left + r.width / 2, r.top + r.height * .7, 12); } catch (er) { }
      setTimeout(() => { location.href = t.getAttribute('href'); }, reduce ? 0 : 520);
    });
  });
  $$('.learnlink').forEach(l => l.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); location.href = l.dataset.href; } }));
  try { PM.fx.enable(true); } catch (e) { }

  /* embers: warm sparks and drifting suit marks */
  const cv = $('#embers'), cx = cv.getContext('2d'); let W = 0, H = 0, dpr = 1, ps = [], run = !reduce;
  const SUIT = ['♠', '♥', '♣', '♦'];
  const mk = (init) => { const suit = Math.random() < .18; return { x: Math.random() * W, y: init ? Math.random() * H : H + 20, v: (suit ? 8 : 14) + Math.random() * 30, s: suit ? 14 + Math.random() * 22 : .8 + Math.random() * 2.2, ph: Math.random() * 6.28, sw: 10 + Math.random() * 30, a: suit ? .05 + Math.random() * .07 : .35 + Math.random() * .55, suit: suit ? SUIT[(Math.random() * 4) | 0] : null, hue: Math.random() < .75 ? 42 : Math.random() < .5 ? 8 : 215 }; };
  function size() { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); const n = Math.round(Math.min(90, W * H / 14000)); while (ps.length < n) ps.push(mk(true)); ps.length = n; }
  size(); addEventListener('resize', size); let last = performance.now();
  function frame(t) {
    if (!run) return; const dt = Math.min(.05, (t - last) / 1000); last = t; cx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.y -= p.v * dt; p.ph += dt; const x = p.x + Math.sin(p.ph) * p.sw; if (p.y < -30) Object.assign(p, mk(false));
      const fade = Math.min(1, p.y / 140, (H - p.y) / 60 + .3);
      if (p.suit) { cx.font = p.s + 'px serif'; cx.fillStyle = (p.suit === '♥' || p.suit === '♦' ? 'rgba(224,72,63,' : 'rgba(230,195,106,') + (p.a * fade) + ')'; cx.fillText(p.suit, x, p.y); }
      else { const g = cx.createRadialGradient(x, p.y, 0, x, p.y, p.s * 5); g.addColorStop(0, 'hsla(' + p.hue + ',95%,68%,' + (p.a * fade) + ')'); g.addColorStop(1, 'hsla(' + p.hue + ',95%,55%,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(x, p.y, p.s * 5, 0, 6.283); cx.fill(); }
    }
    requestAnimationFrame(frame);
  }
  if (run) requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { run = !reduce && !document.hidden; if (run) { last = performance.now(); requestAnimationFrame(frame); } });
  /* a welcome flourish once the page is up */
  if (!reduce) setTimeout(() => { try { const r = $('.hero h1').getBoundingClientRect(); PM.fx.sparkles(r.left + r.width / 2, r.top + r.height / 2, Math.min(260, r.width / 2), 40); } catch (e) { } }, 500);
})();
