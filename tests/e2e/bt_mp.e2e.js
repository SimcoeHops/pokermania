/* Two real browsers play a hand of Big Two together over the local relay (node tools/relay_dev.mjs). Needs a static server on :8099 and the relay on :8787. Not part of npm test. */
const { chromium } = require('playwright');
const URL = 'http://localhost:8099/bigtwo/index.html';
(async () => {
  const br = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const mk = async name => { const c = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); await c.addInitScript(n => { window.PM_RELAY = 'http://localhost:8787'; localStorage.setItem('pm.bt.v1.cfg', JSON.stringify({ seen: true, speed: 'fast', talk: false })); localStorage.setItem('pm.pnet.name', n); }, name); const p = await c.newPage(); p.on('pageerror', e => console.log(name, 'PAGEERROR', e.message)); p.on('console', m => { if (m.type() === 'error') console.log(name, 'CONSOLE', m.text()); }); return p; };
  const host = await mk('Hana'), guest = await mk('Gus');
  await host.goto(URL); await host.waitForSelector('#sheet .act');
  await host.click('#gTog'); await host.click('#mpHost');
  await host.waitForSelector('.pt-link code'); const link = await host.textContent('.pt-link code'); console.log('link', link);
  await guest.goto(link); await guest.waitForSelector('#mpGo'); await guest.click('#mpGo');
  await guest.waitForFunction(() => /Waiting for the host to deal|dealt in/.test(document.querySelector('#sheet') ? document.querySelector('#sheet').textContent : ''), null, { timeout: 30000 });
  console.log('guest seated, host sees:', (await host.textContent('#mpSeats')).replace(/\s+/g, ' '));
  await host.click('#mpDone'); await host.evaluate(() => { PM.bigtwo._runHand(); });
  const play = async (pg, tag) => {
    for (let i = 0; i < 1200; i++) {
      const st = await pg.evaluate(() => ({ live: PM.bigtwo.state().humanLive, res: !!document.querySelector('#rNext'), turn: PM.bigtwo.G.turn }));
      if (st.res) return;
      if (i % 150 === 0) console.log(tag, 'i', i, JSON.stringify(await pg.evaluate(() => ({ turn: PM.bigtwo.G.turn, live: PM.bigtwo.state().humanLive, inHand: PM.bigtwo.state().inHand, hands: PM.bigtwo.G.hands.map(h => h.length), chip: document.querySelector('#statusChip').textContent.slice(0, 60) }))));
      if (st.live) { await pg.click('#bHint'); await pg.waitForTimeout(30); const off = await pg.evaluate(() => document.querySelector('#bPlay').classList.contains('off')); if (off) await pg.click('#bPass', { force: true }); else await pg.click('#bPlay'); }
      await pg.waitForTimeout(60);
    }
    throw new Error(tag + ' never finished');
  };
  await Promise.all([play(host, 'host'), play(guest, 'guest')]);
  const hs = await host.evaluate(() => ({ btn: document.querySelector('#rNext').textContent, head: document.querySelector('.winhead').textContent, score: document.querySelector('.mpscore') && document.querySelector('.mpscore').textContent, hands: PM.bigtwo.G.hands.map(h => h.length), win: PM.bigtwo.G.winner }));
  const gs = await guest.evaluate(() => ({ btn: document.querySelector('#rNext').textContent, head: document.querySelector('.winhead').textContent, score: document.querySelector('.mpscore') && document.querySelector('.mpscore').textContent, hands: PM.bigtwo.G.hands.map(h => h.length), win: PM.bigtwo.G.winner, off: document.querySelector('#rNext').classList.contains('off') }));
  console.log('host ', JSON.stringify(hs)); console.log('guest', JSON.stringify(gs));
  // second hand: host presses Next, guest must be dealt a new hand
  await host.click('#rNext'); await guest.waitForFunction(() => !document.querySelector('#rNext'), null, { timeout: 15000 });
  await guest.waitForFunction(() => PM.bigtwo.G.hands[0].length === 13, null, { timeout: 15000 });
  console.log('second hand dealt to guest: OK');
  await Promise.all([play(host, 'host2'), play(guest, 'guest2')]);
  const g2 = await guest.evaluate(() => document.querySelector('.mpscore').textContent), h2 = await host.evaluate(() => document.querySelector('.mpscore').textContent);
  console.log('scores after two hands  host:', h2, ' guest:', g2);
  console.log('MP E2E OK'); await br.close();
})().catch(e => { console.log('MP E2E FAIL', e); process.exit(1); });
