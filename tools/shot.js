// Headless screenshot + console error check. usage: node tools/shot.js out.png [W H] [waitMs]
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [out, W, H, wait, opps] = [process.argv[2] || '/tmp/shot.png', +process.argv[3] || 1440, +process.argv[4] || 900, +process.argv[5] || 9000, process.argv[6] || '5'];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto('file://' + path.resolve(__dirname, '../poker.html'));
  await p.evaluate(o => { localStorage.setItem('pokermania.v1', JSON.stringify({ opps: +o })); }, opps); await p.reload();
  await p.click('#goBtn'); await p.waitForTimeout(wait);
  await p.screenshot({ path: out }); console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();
