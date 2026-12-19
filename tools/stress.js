// Random-clicking soak test. Needs the site served: python3 -m http.server 8123   usage: node tools/stress.js [seconds=40]
const { chromium } = require('playwright'); const SECS = +process.argv[2] || 40;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto('http://localhost:8123/poker.html');
  await p.evaluate(() => localStorage.setItem('pokermania.v1', JSON.stringify({ opps: 8, speed: 'turbo', auto: true, coach: 'coach' }))); await p.reload();
  await p.click('#wFast, #goBtn'); await p.waitForTimeout(500); const total0 = await p.evaluate(() => PM.game.totalChips()), t0 = Date.now();
  while (Date.now() - t0 < SECS * 1000) {
    await p.waitForTimeout(40);
    if (await p.isVisible('#actionBar')) { const k = ['c', 'c', 'r', 'f', 'a'][Math.floor(Math.random() * (Math.random() < 0.05 ? 5 : 4))]; await p.keyboard.press(k); }
    if (await p.isVisible('#nextBar')) await p.keyboard.press('Space');
    if (await p.isVisible('#modal') ) { await p.click('#rebuy').catch(() => {}); }
  }
  const r = await p.evaluate(() => ({ hands: PM.game.handNo, chips: PM.game.totalChips(), stacks: PM.game.seats.map(s => s.stack) }));
  const rebought = r.chips !== total0;   // a rebuy adds chips, so only a drop is a leak
console.log(r, 'chips at start', total0, 'errors:', errs.length ? errs.slice(0, 5) : 'none'); await b.close();
  if (errs.length || r.chips < total0 || r.hands < 5) { console.log('STRESS FAILED', { rebought }); process.exit(1); } else console.log('STRESS OK');
})();
