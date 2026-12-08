const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto('file://' + path.resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('pokermania.v1', JSON.stringify({ opps: 8, speed: 'turbo', auto: true, coach: 'coach' }))); await p.reload();
  await p.click('#goBtn'); const t0 = Date.now(); let last = 0;
  while (Date.now() - t0 < 100000) {
    await p.waitForTimeout(40);
    if (await p.isVisible('#actionBar')) { const k = ['c', 'c', 'r', 'f', 'a'][Math.floor(Math.random() * (Math.random() < 0.05 ? 5 : 4))]; await p.keyboard.press(k); }
    if (await p.isVisible('#nextBar')) await p.keyboard.press('Space');
    if (await p.isVisible('#modal') ) { await p.click('#rebuy').catch(() => {}); }
  }
  const r = await p.evaluate(() => ({ hands: PM.game.handNo, chips: PM.game.totalChips(), stacks: PM.game.seats.map(s => s.stack) }));
  console.log(r, 'errors:', errs.length ? errs.slice(0, 5) : 'none'); await b.close();
})();
