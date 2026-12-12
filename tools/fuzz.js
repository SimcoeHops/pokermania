// Plays hands as a random hero (needs: python3 -m http.server 8123), taps the coach at awkward moments and flags inconsistent advice/UI.  usage: node tools/fuzz.js [turbo|fast] [games] [decisions]
const { chromium, devices } = require('playwright');
const [,, MODE = 'fast', GAMES = '3', DEC = '60'] = process.argv;
(async () => {
  const b = await chromium.launch(); const issues = new Map(); let total = 0;
  const note = (k, d) => { if (!issues.has(k)) issues.set(k, []); const a = issues.get(k); if (a.length < 3) a.push(d); };
  for (let gi = 0; gi < +GAMES; gi++) {
    const c = await b.newContext(gi % 2 ? { ...devices['iPhone 13'] } : { viewport: { width: 1300, height: 800 } });
    const p = await c.newPage();
    p.on('pageerror', e => note('PAGEERROR', e.message)); p.on('console', m => { if (m.type() === 'error') note('console.error', m.text().slice(0, 200)); });
    await p.goto('http://localhost:8123/poker.html');
    await p.evaluate(([m, o]) => { localStorage.setItem('pokermania.v1', JSON.stringify({ opps: o, speed: m, coach: 'coach', buyin: 100 })); }, [MODE, [3, 5, 8][gi % 3]]);
    await p.reload(); await p.waitForTimeout(300);
    await p.click('#wFast');
    let decisions = 0, idle = 0, lastKey = '';
    while (decisions < +DEC && idle < 300) {
      await p.waitForTimeout(MODE === 'turbo' ? 60 : 150);
      const st = await p.evaluate(() => {
        const bar = document.getElementById('actionBar'), g = PM.game; if (!g) return null;
        const h = g.seats[0];
        return { vis: bar && !bar.classList.contains('hidden') && bar.offsetHeight > 0, street: g.street, hand: g.handNo, cb: g.currentBet, hb: h.bet, pot: g.pot, rp: g.raisesPreflop, stack: h.stack, out: h.out, folded: h.folded,
          callTxt: (document.getElementById('aCall') || {}).textContent, pos: h.position, bb: g.bb, board: g.board.length };
      });
      if (!st) { idle++; continue; }
      if (!st.vis) { idle++; // maybe game over / rebuy
        if (st.out) { await p.evaluate(() => { const b = document.querySelector('#rebuyBtn,#newGameBtn,[data-act=rebuy]'); b && b.click(); }); }
        continue; }
      idle = 0; decisions++; total++;
      const toCall = Math.max(0, st.cb - st.hb);
      const key = st.hand + ':' + st.street + ':' + st.cb; if (key === lastKey) continue; lastKey = key;
      // UI sanity
      const label = (st.callTxt || '').replace(/\s+/g, ' ').trim();
      if (toCall > 0 && /check/i.test(label)) note('UI: call label says Check while facing a bet', JSON.stringify({ label, toCall, street: st.street }));
      if (toCall === 0 && /call/i.test(label)) note('UI: label says Call with nothing to call', JSON.stringify({ label, street: st.street }));
      // Race: tap coach at a random delay after our turn starts
      const delay = [0, 30, 120, 400, 1200][Math.floor(Math.random() * 5)];
      await p.waitForTimeout(delay);
      const tapped = await p.evaluate(() => { const b = document.querySelector('.hbadge'); if (b) { b.click(); return true; } return false; });
      for (let w = 0; w < 40; w++) { await p.waitForTimeout(150); const ok = await p.evaluate(() => !!PM.panel.state.lastAdvice || PM.game.street === 'idle'); if (ok) break; }
      await p.waitForTimeout(250);
      const res = await p.evaluate(() => {
        const g = PM.game, h = g.seats[0], pop = document.getElementById('coachPop'), a = PM.panel.state.lastAdvice;
        return { pop: pop ? pop.innerText : null, adv: a, cb: g.currentBet, hb: h.bet, rp: g.raisesPreflop, street: g.street, hand: g.handNo, pos: h.position, pot: g.pot, stack: h.stack,
          advBox: (document.getElementById('advBox') || {}).innerText || '', legal: (() => { try { const i = g.info(h); return { can: i.canRaise, min: i.minTo, max: i.maxTo }; } catch (e) { return null; } })() };
      });
      const tc = Math.max(0, res.cb - res.hb), a = res.adv;
      const ctx = JSON.stringify({ mode: MODE, tc, rp: res.rp, street: res.street, pos: res.pos, delay, stack: res.stack, head: a && a.head, plain: a && (a.plain || '').slice(0, 110) });
      if (res.hand !== st.hand || res.street !== st.street) { /* moved on; skip */ }
      else if (!a) note('advice missing at hero decision', ctx);
      else {
        if (a.handNo !== res.hand || a.street !== res.street) note('advice from a different hand/street', ctx);
        if (res.street === 'preflop') {
          if (res.rp > 0 && /open/i.test(a.head)) note('open-raise advice although someone already raised', ctx);
          if (res.rp > 0 && /everyone folded to you|limped/i.test(a.plain || '')) note('"folded to you/limped" story when raised', ctx);
          if (res.rp === 0 && tc === 0 && /^(call|fold)/i.test(a.head)) note('Call/Fold advice with nothing to call (preflop)', ctx);
        } else {
          if (tc === 0 && /^(call|fold|raise for value)/i.test(a.head)) note('postflop: Call/Fold/Raise advice with nothing to call', ctx);
          if (tc > 0 && /^(bet for value|check|semi)/i.test(a.head)) note('postflop: Bet/Check advice while facing a bet', ctx);
        }
        // every size the coach quotes must be one the table accepts, and it must never suggest raising when raising is closed
        if (res.legal) {
          if (!res.legal.can && /raise|bet for value|semi|3-bet|open/i.test(a.head)) note('coach suggests raising/betting although raising is closed', ctx);
          const q = /(?:raise|bet|re-raise) (?:to|about) \$?([\d,]+)/i.exec(a.plain || ''); if (q && res.legal.can) { const v = +q[1].replace(/,/g, ''); if (v < res.legal.min - 1 || v > res.legal.max + 1) note('quoted size outside the legal raise range', ctx + ' said ' + v + ' legal ' + res.legal.min + '-' + res.legal.max); }
        }
        // amounts in the text must match the real price
        const m = /(?:call|Pay)\s+\$?([\d,]+)/i.exec(a.plain || ''); if (m && tc > 0) { const v = +m[1].replace(/,/g, ''); if (Math.abs(v - Math.min(tc, res.stack)) > 1) note('call amount in advice != actual to-call', ctx + ' said ' + v); }
        if (tapped && res.pop && /No decision to coach/.test(res.pop) && st.vis) note('coach popup says "no decision" on hero turn', ctx);
        if (tapped && res.pop && a.head && !res.pop.includes(a.head) && !/Vegas|No decision/.test(res.pop)) note('popup head != current advice head', ctx + ' pop=' + res.pop.slice(0, 60));
      }
      await p.evaluate(() => document.dispatchEvent(new Event('pointerdown')));
      // act randomly
      const r = Math.random(); const key2 = r < 0.3 ? 'f' : r < 0.8 ? 'c' : 'r';
      await p.keyboard.press(key2); await p.keyboard.press('Escape').catch(() => {});
    }
    console.log(`game ${gi} (${gi % 2 ? 'phone' : 'desktop'}): ${decisions} hero decisions`);
    await c.close();
  }
  console.log('total decisions', total);
  if (!issues.size) console.log('NO ISSUES'); for (const [k, v] of issues) console.log('\n• ' + k + '\n   ' + v.join('\n   '));
  await b.close(); if (issues.size) process.exit(1);
})();
