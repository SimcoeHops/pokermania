// Plays through a few hero decisions headlessly and snapshots states. usage: node tools/play.js prefix W H opps
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [pre, W, H, opps] = [process.argv[2], +process.argv[3] || 1440, +process.argv[4] || 900, process.argv[5] || '5'];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 700 });
  const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto('file://' + path.resolve(__dirname, '../poker.html'));
  await p.evaluate(o => { localStorage.setItem('pokermania.v1', JSON.stringify({ opps: +o, speed: 'fast' })); }, opps); await p.reload();
  await p.click('#wFast'); let shots = 0, n = 0;
  for (let i = 0; i < 160 && shots < 4; i++) {
    await p.waitForTimeout(500);
    const visible = await p.isVisible('#actionBar');
    if (visible) {
      n++; const street = await p.evaluate(() => PM.game.street);
      if (street !== 'preflop' && shots < 3 && (street === 'turn' || street === 'flop' || street === 'river')) { await p.waitForTimeout(1500); await p.screenshot({ path: `${pre}_${street}.png` }); shots++; }
      await p.keyboard.press('c');
    }
  }
  await p.screenshot({ path: `${pre}_end.png` });
  console.log('hero decisions', n, 'errors:', errs.length ? errs : 'none'); await b.close();
})();
