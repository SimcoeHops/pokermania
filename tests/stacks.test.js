/* chip stack planning: exact amounts, believable counts that grow with stack depth, layouts stay within bounds */
global.window = global; require('../js/stacks.js');
const S = PM.stacks; let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const sum = p => p.reduce((a, x) => a + x.d * x.n, 0);
for (const bbv of [1, 2, 5, 10, 50]) for (let bbs = 1; bbs <= 600; bbs += 7) { const amt = Math.round(bbs * bbv); const p = S.plan(amt, bbs); ok(sum(p) === amt, `plan ${amt} (${bbs}bb @${bbv}) sums to ${sum(p)}`); ok(p.every(x => x.n > 0), 'no empty columns'); }
let prev = 0, mono = 0; for (let bb = 5; bb <= 400; bb += 5) { const c = S.count(S.plan(bb * 2, bb)); if (c + 2 < prev) mono++; prev = c; } ok(mono === 0, 'chip count should not fall noticeably as the stack deepens (' + mono + ' drops)');
const c20 = S.count(S.plan(40, 20)), c100 = S.count(S.plan(200, 100)), c400 = S.count(S.plan(800, 400));
ok(c20 < c100 && c100 < c400, `volume grows with depth: ${c20} < ${c100} < ${c400}`); ok(c400 <= 40, 'deep stack stays compact (' + c400 + ' chips)');
ok(S.plan(0, 10).length === 0 && S.plan(-5, 10).length === 0, 'nothing for zero');
ok(sum(S.betPlan(37)) === 37 && sum(S.betPlan(2)) === 2 && S.count(S.betPlan(2)) === 2, 'bets are plain change');
for (const st of ['neat', 'towers', 'heap']) for (const amt of [3, 90, 205, 1000, 9000]) { const lay = S.layout(S.plan(amt, amt / 2), st, 'x' + amt, 6); const real = lay.filter(c => !c.loose); ok(real.length <= 6, `${st} ${amt}: ${real.length} columns`); ok(real.reduce((a, c) => a + c.n, 0) === S.count(S.plan(amt, amt / 2)), `${st} ${amt}: chip count preserved`); ok(lay.every(c => Math.abs(c.x) < 3.2 && c.y >= -0.2 && c.y < 0.7), `${st} ${amt}: inside the rack`); }
ok(JSON.stringify(S.layout(S.plan(205, 100), 'heap', 'a', 6)) === JSON.stringify(S.layout(S.plan(205, 100), 'heap', 'a', 6)), 'layout is stable for a seed');
ok(S.styleFor({ aggr: 0.95, tilt: 0.6, loose: 1.7 }) === 'heap' && S.styleFor({ skill: 0.95, aggr: 0.6, loose: 1.1, fold2: 0.4, trap: 0.1 }) === 'neat' && S.styleFor({ skill: 0.45, fold2: 0.8, aggr: 0.2, loose: 0.55, trap: 0.4 }) === 'towers', 'persona styles');
console.log(bad ? 'STACKS FAILED' : 'stacks OK'); process.exit(bad ? 1 : 0);
