// Layout check: on phone-sized viewports, no opponent chip rack may cover the hero's cards/plate (or another player's plate).
// usage: (python3 -m http.server 8123 &) ; node tools/overlap.js   -> exit 1 on any overlap
const { chromium } = require('playwright');
const VIEW = [[393, 659], [393, 759], [375, 667], [430, 739], [360, 640], [390, 700]], OPPS = [2, 3, 4, 5, 6, 7, 8], MODES = ['auto', 'full'];
(async () => {
  const b = await chromium.launch(); let bad = 0, n = 0;
  for (const [w, h] of VIEW) for (const o of OPPS) for (const m of MODES) {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }); const p = await c.newPage();
    await p.goto('http://localhost:8123/');
    await p.evaluate(([o, m]) => localStorage.setItem('pokermania.v1', JSON.stringify({ opps: o, speed: 'turbo', stackMode: m })), [o, m]); await p.reload(); await p.waitForTimeout(250);
    await p.click('#wFast').catch(() => {});
    for (let i = 0; i < 40; i++) { await p.waitForTimeout(150); if (await p.evaluate(() => PM.game && PM.game.street === 'preflop' && PM.game.seats[0].hole.length === 2)) break; }
    for (let i = 0; i < 40; i++) { if (await p.evaluate(() => { const a = document.getElementById('actionBar'); return a && !a.classList.contains('hidden'); })) break; await p.waitForTimeout(150); }
    await p.waitForTimeout(900);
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
      return out;
    });
    n++; if (res.length) { bad += res.length; console.log(`${w}x${h} opps=${o} mode=${m}:`, JSON.stringify(res)); }
    await c.close();
  }
  console.log(`${n} layouts checked, ${bad} overlaps`); await b.close(); process.exit(bad ? 1 : 0);
})();
