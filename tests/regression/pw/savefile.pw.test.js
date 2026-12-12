/* Corrupt / hostile save files must be cleaned or refused, never wedge the game or reach the page as HTML.
   needs a static server:  python3 -m http.server 8130  &&  PORT=8130 node tests/regression/pw/savefile.pw.test.js */
const { chromium } = require('playwright'); const PORT = process.env.PORT || 8123; let bad = 0;
const base = () => ({ v: 1, t: Date.now(), cfg: { opps: 1, stakeIdx: 0, buyin: 100, coach: 'coach', speed: 'turbo', session: 'free' }, dealer: 'vex', handNo: 5, button: 0, sb: 1, bb: 2,
  seats: [{ isHuman: true, stack: 200, stats: {} }, { pid: 'sam', stack: 200, stats: {} }], sess: null, standings: [], panel: { hist: [], bank: [], decisions: [], leakAgg: {}, audit: { rank: new Array(13).fill(0), suit: [0, 0, 0, 0], n: 0 } } });
const X = '<img src=x onerror=window.__pwn=1>';
const V = {
  'valid save resumes': s => s,
  'card numbers outside 0..51 in the hand log': s => { s.panel.hist = [{ no: 1, mine: [999, -5], board: [1000], net: 5, winners: 'x', pot: 1 }]; return s; },
  'shuffle-audit arrays that are not arrays': s => { s.panel.audit = { rank: 'abc', suit: 5, n: 1000 }; return s; },
  'persona id "__proto__"': s => { s.seats[1].pid = '__proto__'; return s; },
  'dealer id "__proto__" and face "__proto__"': s => { s.dealer = '__proto__'; s.seats[1].face = '__proto__'; return s; },
  'a billion chips (a DOM node per $1000 of a bet)': s => { s.seats[0].stack = 1e9; s.seats[1].stack = 1e9; return s; },
  'settings with HTML and absurd numbers': s => { s.cfg = { opps: 1e9, stakeIdx: 99, buyin: -5, coach: X, theme: '"><' + X, dealer: X, speed: {}, custom: [X], field: 'zzz', session: '12' }; return s; },
  'html in names, history, decisions, session, standings': s => { s.seats[1].name = X; s.panel.hist = [{ no: 1, mine: [1, 2], board: [], winners: X, hand: X, net: 1, pot: 1 }]; s.panel.decisions = [{ hand: 1, street: 'flop', bad: true, head: X, why: X, text: X }]; s.sess = { v: 1, played: 3, goals: [{ id: 'floor' }, { id: 'open2' }, { id: 'cbet' }], bb: 2, hands: [], moments: [{ text: X }], rivalName: X }; s.standings = [{ key: X, name: X, img: 'javascript:alert(1)', stack: 1, invested: 1 }]; return s; },
};
(async () => {
  const b = await chromium.launch();
  for (const [name, fn] of Object.entries(V)) {
    const c = await b.newContext({ viewport: { width: 1000, height: 800 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 100))); p.on('dialog', d => d.dismiss());
    await p.goto('http://localhost:' + PORT + '/poker.html'); await p.waitForTimeout(250);
    await p.evaluate(s => localStorage.setItem('pokermania.save.v1', JSON.stringify(s)), fn(base())); await p.reload(); await p.waitForTimeout(400);
    let verdict = 'refused', ok = true;
    try {
      if (await p.evaluate(() => !!document.getElementById('wResume'))) {
        await p.click('#wResume', { timeout: 4000 }); await p.waitForTimeout(2500);
        await p.evaluate(() => { document.querySelector('.tabs button[data-t=stats]').click(); document.querySelector('.tabs button[data-t=log]') && document.querySelector('.tabs button[data-t=log]').click(); }); await p.waitForTimeout(300);
        const st = await p.evaluate(() => PM.game ? { hand: PM.game.handNo, street: PM.game.street } : null);
        verdict = 'resumed'; if (!st || st.hand < 6) ok = false;   // the game must actually be running again (hand 6 = next hand)
        const inj = await p.evaluate(() => !!window.__pwn || !!document.querySelector('img[src="x"]')); if (inj) ok = false;
        const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('pokermania.v1') || '{}')); if ((saved.opps !== undefined && !(saved.opps <= 1000)) || /[<>]/.test(JSON.stringify(saved))) { ok = false; verdict += ' (bad saved cfg: ' + JSON.stringify(saved).slice(0, 80) + ')'; }
      } else if (name === 'valid save resumes') ok = false;
    } catch (e) { ok = false; verdict = 'HUNG/ERR ' + e.message.slice(0, 60); }
    if (errs.length) ok = false;
    if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, '->', verdict, errs.length ? '| page errors: ' + errs.slice(0, 2).join(' / ') : '');
    await c.close().catch(() => { });
  }
  await b.close(); console.log(bad ? 'savefile FAILED' : 'savefile OK'); process.exit(bad ? 1 : 0);
})();
