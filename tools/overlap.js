// Layout check: on phone-sized viewports, no opponent chip rack may cover the hero's cards/plate (or another player's plate).
// usage: (python3 -m http.server 8123 &) ; node tools/overlap.js   -> exit 1 on any overlap
const { chromium } = require('playwright');
const QUICK = process.argv[2] === "quick", VIEW = QUICK ? [[393, 659], [360, 640], [430, 739]] : [[393, 659], [393, 759], [375, 667], [430, 739], [360, 640], [390, 700]], OPPS = QUICK ? [2, 5, 8, 9] : [2, 3, 4, 5, 6, 7, 8, 9], MODES = QUICK ? ["auto"] : ["auto", "full"];
(async () => {
  const b = await chromium.launch(); let bad = 0, n = 0;
  for (const [w, h] of VIEW) for (const o of OPPS) for (const m of MODES) {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }); const p = await c.newPage();
    await p.goto('http://localhost:' + (process.env.PORT || 8123) + '/poker.html');
    await p.evaluate(([o, m]) => localStorage.setItem('pokermania.v1', JSON.stringify({ opps: o, speed: 'turbo', stackMode: m })), [o, m]); await p.reload(); await p.waitForTimeout(250);
    await p.click('#wFast').catch(() => {}); await p.evaluate(o => PM.app.restart(o), o);
    for (let i = 0; i < 40; i++) { await p.waitForTimeout(150); if (await p.evaluate(() => PM.game && PM.game.street === 'preflop' && PM.game.seats[0].hole.length === 2)) break; }
    for (let i = 0; i < 40; i++) { if (await p.evaluate(() => { const a = document.getElementById('actionBar'); return a && !a.classList.contains('hidden'); })) break; await p.waitForTimeout(150); }
    await p.waitForTimeout(900);
    { const snap = () => p.evaluate(() => [...document.querySelectorAll('#seats .seat .hole .card')].map(c => { const r = c.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top); }).join('|'));
      let prev = await snap(); for (let i = 0; i < 40; i++) { await p.waitForTimeout(200); const cur = await snap(); if (cur === prev) break; prev = cur; } }   // let the deal land: a card in flight is not a layout bug
    const res = await p.evaluate(() => {
      const R = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const U = els => els.map(R).filter(r => r.r - r.l > 0).reduce((a, r) => a ? { l: Math.min(a.l, r.l), t: Math.min(a.t, r.t), r: Math.max(a.r, r.r), b: Math.max(a.b, r.b) } : r, null);
      const I = (a, c) => a && c ? Math.max(0, Math.min(a.r, c.r) - Math.max(a.l, c.l)) * Math.max(0, Math.min(a.b, c.b) - Math.max(a.t, c.t)) : 0;
      const seats = [...document.querySelectorAll('#seats .seat')], racks = [...document.querySelectorAll('#table > .rackwrap')];
      const hero = seats[0], cards = [...hero.querySelectorAll('.hole .card')], heroPlate = R(hero.querySelector('.plate'));
      const out = []; const cs = cards.map(R);
      racks.forEach((rk, i) => { if (i === 0) return; const cols = [...rk.querySelectorAll('.col')]; if (!cols.length || getComputedStyle(rk).opacity === '0') return; const r = U(cols); if (!r) return;
        const area = (r.r - r.l) * (r.b - r.t); let hit = 0; cs.forEach(cr => hit += I(r, cr)); const hp = I(r, heroPlate);
        if (hit > area * 0.04 || hp > area * 0.04) out.push({ seat: i, vsHeroCards: Math.round(hit), vsHeroPlate: Math.round(hp), rack: area | 0 });
        seats.forEach((s, j) => { if (j === i || j === 0) return; const pl = R(s.querySelector('.plate')), x = I(r, pl); if (x > area * 0.35) out.push({ seat: i, vsPlateOf: j, px: Math.round(x), rack: area | 0 }); });
      });
      // bet chips: clear of the pot label, action tags (RAISE TO / FOLD), your cards, plates and each other
      const bets = [...document.querySelectorAll('#table > .bet')].map((e, i) => ({ i, e })).filter(x => parseFloat(getComputedStyle(x.e).opacity) > 0.5 && x.e.querySelector('.col')).map(x => ({ i: x.i, r: U([...x.e.querySelectorAll('.col')]) })).filter(x => x.r);
      const pot = document.getElementById('potBox') && R(document.getElementById('potBox').querySelector('.potamt')), tags = [...document.querySelectorAll('#seats .act.on')].map(R);
      bets.forEach(({ i, r }) => { const a = (r.r - r.l) * (r.b - r.t) || 1; const why = [];
        if (pot && I(r, pot) > a * 0.08) why.push('pot label'); tags.forEach(t => { if (I(r, t) > a * 0.08) why.push('action tag'); }); cs.forEach(cr => { if (I(r, cr) > a * 0.04) why.push('your cards'); });
        seats.forEach((s, j) => { if (j !== i && I(r, R(s.querySelector('.plate'))) > a * 0.08) why.push('plate ' + j); }); bets.forEach(o => { if (o.i < i && I(r, o.r) > a * 0.2) why.push('bet ' + o.i); });
        if (why.length) out.push({ bet: i, overlaps: [...new Set(why)] }); });
      // the table itself: every plate and every pair of hole cards stays on screen, plates do not sit on each other, the dealer, the board or the pot
      const tr = R(document.getElementById('table')), dealer = document.querySelector('.dealerFig') && R(document.querySelector('.dealerFig')), pbox = document.getElementById('potBox') && R(document.getElementById('potBox')), brd = document.getElementById('board') && R(document.getElementById('board'));
      const outside = r => r.l < tr.l - 1 || r.r > tr.r + 1 || r.t < tr.t - 1 || r.b > tr.b + 1;
      const pls = seats.map(s => s.querySelector('.plate')).map(e => e && getComputedStyle(e).display !== 'none' ? R(e) : null);
      seats.forEach((s, i) => { const pl = pls[i]; if (!pl) return; if (outside(pl)) out.push({ seat: i, plateOffscreen: true });
        const hole = s.querySelector('.hole'), holes = hole && getComputedStyle(hole).opacity !== '0' ? [...s.querySelectorAll('.hole .card')].map(R).filter(r => r.r - r.l > 0) : [];   // (a folded player's cards are invisible) const hu = U(holes.map(r => ({ getBoundingClientRect: () => ({ left: r.l, top: r.t, right: r.r, bottom: r.b }) }))); if (hu && outside(hu)) out.push({ seat: i, cardsOffscreen: [Math.round(hu.l), Math.round(hu.t), Math.round(hu.r), Math.round(hu.b)], table: [Math.round(tr.l), Math.round(tr.t), Math.round(tr.r), Math.round(tr.b)], seatRect: (r => [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)])(s.getBoundingClientRect()) });
        if (holes.length) s.querySelectorAll('.hole .card').forEach(c => { const ar = c.offsetWidth / c.offsetHeight; if (ar < 0.66 || ar > 0.76) out.push({ seat: i, cardAspect: +ar.toFixed(2) }); });   // a playing card is 5:7 (0.71): never stretched
        if (dealer && I(pl, dealer) > 40) out.push({ seat: i, plateOnDealer: Math.round(I(pl, dealer)) });
        if (pbox && I(pl, pbox) > 40) out.push({ seat: i, plateOnPot: Math.round(I(pl, pbox)) });
        if (brd && i !== 0 && I(pl, brd) > 40) out.push({ seat: i, plateOnBoard: Math.round(I(pl, brd)) });
        for (let j = i + 1; j < seats.length; j++) { if (pls[j] && I(pl, pls[j]) > 40) out.push({ plates: [i, j], overlap: Math.round(I(pl, pls[j])) }); } });
      // speech: a long line from each opponent must stay on the table, off the dealer, off the pot and off your cards
      const say = document.getElementById('dealerSay'), sayR = say && say.classList.contains('on') ? R(say) : null;
      for (let i = 1; i < seats.length; i++) { if (PM.game.seats[i].out) continue;
        document.querySelectorAll('.bubble').forEach(b => b.remove()); const txt = 'Test line ' + i + ': that river card was not what I wanted at all, my friend, not one bit.';
        PM.UI.chat(PM.game.seats[i], txt); const b = [...document.querySelectorAll('.bubble.chatb')].find(x => x.textContent.startsWith('Test line ' + i + ':')); if (!b) { out.push({ seat: i, bubble: 'did not appear' }); continue; }
        b.style.animation = 'none'; const br = R(b), why = [];   // (measure the settled bubble, not the pop-in) if (outside(br)) why.push('off the table'); if (dealer && I(br, dealer) > 20) why.push('on the dealer'); if (sayR && I(br, sayR) > 20) why.push('on the dealer line'); if (pbox && I(br, pbox) > 20) why.push('on the pot');
        cs.forEach(cr => { if (I(br, cr) > 20 && !why.includes('on your cards')) why.push('on your cards'); }); if (why.length) out.push({ seat: i, bubble: why }); b.remove(); }
      document.querySelectorAll('.bubble').forEach(b => b.remove());
      return out;
    });
    n++; if (res.length) { bad += res.length; console.log(`${w}x${h} opps=${o} mode=${m}:`, JSON.stringify(res)); }
    await c.close();
  }
  console.log(`${n} layouts checked, ${bad} overlaps`); await b.close(); process.exit(bad ? 1 : 0);
})();
