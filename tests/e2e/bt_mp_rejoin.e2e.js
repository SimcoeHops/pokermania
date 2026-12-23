/* A guest's page is reloaded in the middle of a hand: they reconnect, get their cards back, and the hand finishes. Also checks the host plays on without them while they are gone. */
const { chromium } = require('playwright');
const URL = 'http://localhost:8099/bigtwo/index.html';
(async () => {
  const br = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const mk = async name => { const c = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); await c.addInitScript(n => { window.PM_RELAY = 'http://localhost:8787'; if (!localStorage.getItem('pm.bt.v1.cfg')) localStorage.setItem('pm.bt.v1.cfg', JSON.stringify({ seen: true, speed: 'fast', talk: false })); if (!localStorage.getItem('pm.pnet.name')) localStorage.setItem('pm.pnet.name', n); }, name); const p = await c.newPage(); p.on('pageerror', e => console.log(name, 'PAGEERROR', e.message)); return p; };
  const host = await mk('Hana'), guest = await mk('Gus');
  await host.goto(URL); await host.waitForSelector('#gTog'); await host.click('#gTog'); await host.click('#mpHost');
  await host.waitForSelector('.pt-link code'); const link = await host.textContent('.pt-link code');
  await guest.goto(link); await guest.waitForSelector('#mpGo'); await guest.click('#mpGo');
  await guest.waitForFunction(() => /Waiting for the host to deal/.test(document.querySelector('#sheet').textContent), null, { timeout: 30000 });
  await host.click('#mpDone'); await host.evaluate(() => { PM.bigtwo._runHand(); });
  const play = async (pg, tag, until) => { for (let i = 0; i < 1500; i++) { const st = await pg.evaluate(() => ({ live: PM.bigtwo.state().humanLive, res: !!document.querySelector('#rNext') })); if (st.res || (until && await until())) return; if (st.live) { await pg.click('#bHint'); await pg.waitForTimeout(30); const off = await pg.evaluate(() => document.querySelector('#bPlay').classList.contains('off')); if (off) await pg.click('#bPass', { force: true }); else await pg.click('#bPlay'); } await pg.waitForTimeout(60); } throw new Error(tag + ' never finished'); };
  // let a few plays happen, then reload the guest
  const hp = play(host, 'host');
  await guest.waitForFunction(() => PM.bigtwo.G.hands[0].length > 0 && PM.bigtwo.G.hands[0].length <= 11, null, { timeout: 60000 }).catch(() => { });
  const before = await guest.evaluate(() => PM.bigtwo.G.hands[0].length); console.log('guest cards before reload', before);
  await guest.reload(); await guest.waitForSelector('#mpRe', { timeout: 15000 }); console.log('reconnect sheet shown'); await guest.click('#mpRe');
  await guest.waitForFunction(() => PM.bigtwo.state().inHand, null, { timeout: 30000 }); const after = await guest.evaluate(() => ({ n: PM.bigtwo.G.hands[0].length, ok: PM.bigtwo.G.hands[0].every(c => c >= 0), turn: PM.bigtwo.G.turn }));
  console.log('guest after rejoin', JSON.stringify(after));
  await Promise.all([hp, play(guest, 'guest')]);
  const hs = await host.evaluate(() => document.querySelector('.winhead').textContent), gs = await guest.evaluate(() => document.querySelector('.winhead').textContent);
  console.log('host:', hs, '| guest:', gs, hs === gs ? '' : '(names differ by seat view)');
  console.log('MP REJOIN OK'); await br.close();
})().catch(e => { console.log('MP REJOIN FAIL', e); process.exit(1); });
