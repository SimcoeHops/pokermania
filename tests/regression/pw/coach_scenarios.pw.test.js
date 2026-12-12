/* Real-page coach scenarios (needs a static server: `python3 -m http.server 8130`, then `PORT=8130 node tests/regression/pw/coach_scenarios.pw.test.js`).
   pw/harness.js plays one real hand with a real PM.Game and asks the real coach panel for advice at each hero decision. */
const { chromium } = require('playwright'); const path = require('path');
const PORT = process.env.PORT || 8123; let bad = 0;
const check = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
  p.on('pageerror', e => { bad++; console.log('PAGEERROR', e.message); });
  await p.goto('http://localhost:' + PORT + '/poker.html'); await p.waitForTimeout(400); await p.addScriptTag({ path: path.join(__dirname, 'harness.js') });
  const run = (cfg) => p.evaluate(async (cfg) => { const parse = s => s.split(' ').map(PM.cards.parse); return H.run({ n: cfg.n, stacks: cfg.stacks, button: cfg.button, straddle: cfg.straddle, hole: parse(cfg.hole), board: cfg.board ? parse(cfg.board) : null, vbet: cfg.vbet, villain: cfg.fold ? (info) => ({ type: info.toCall ? 'fold' : 'check' }) : undefined, hero: (info) => ({ type: info.toCall ? 'call' : 'check' }) }); }, cfg);

  // 1. A live straddle is a bet to face, not a limp: the coach shows 'Call (set-mine)' / 'Call (defend)', so the grader must not call that call "a limp".
  for (const button of [0, 1, 3]) {
    const [r] = await run({ n: 6, stacks: [400, 400, 400, 400, 400, 400], button, straddle: 1, hole: '9s 9d', fold: true });
    if (r.currentBet === 4 && r.raisesPreflop === 0) check(!(r.grade && /limp/i.test(r.grade.head)), 'straddle live (hero ' + r.pos + ', advice "' + r.advice.head + '"): calling the straddle is not graded as a limp (got ' + (r.grade && r.grade.head) + ')');
  }
  // 2. an honest limp (no straddle) is still a limp
  { const [r] = await run({ n: 6, stacks: [400, 400, 400, 400, 400, 400], button: 0, hole: '7h 2d', fold: true }); check(r.currentBet === 2 && r.grade && /limp/i.test(r.grade.head), 'a plain limp is still called a limp (' + (r.grade && r.grade.head) + ')'); }
  // 3. nobody can beat Broadway on the board: no "Fold (bluff-catcher)"
  { const rs = await run({ n: 2, stacks: [400, 400], hole: '2s 3d', board: 'Ac Kd Qs Jh Th', vbet: { river: 1.0 } }); const r = rs.find(x => x.street === 'river' && x.toCall > 0);
    check(r && !/bluff-catcher|^Fold/.test(r.advice.head), 'playing a Broadway board facing a pot-size river bet is not a fold (' + (r && r.advice.head) + ')'); }
  // 4. the numbers the coach quotes are the numbers on the table
  { const rs = await run({ n: 2, stacks: [400, 400], hole: 'Ah Jh', board: '2s 2c 7d 7s 6d', vbet: { flop: 0.5, turn: 0.66, river: 1.0 } });
    for (const r of rs.filter(x => x.toCall > 0 && x.street !== 'preflop')) { const need = r.toCall / (r.callPot + r.toCall); check(Math.abs(r.coach.need - need) < 1e-9, r.street + ': coach need = toCall/(pot+toCall) (' + r.coach.need.toFixed(3) + ')');
      const m = /Pay \$(\d+) to win a pot of \$(\d+)/.exec(r.advice.plain || ''); if (m) check(+m[1] === r.toCall && +m[2] === r.callPot + r.toCall, r.street + ': "Pay $X to win $Y" matches the engine (' + m[0] + ')'); }
    const last = rs.filter(x => x.street === 'river')[0]; check(last && /bluff-catcher/.test(last.advice.head), 'known problem spot A-J on 2-2-7-7-6 vs a big river bet still says fold (bluff-catcher)'); }
  await b.close(); console.log(bad ? 'coach_scenarios FAILED' : 'coach_scenarios OK'); process.exit(bad ? 1 : 0);
})();
