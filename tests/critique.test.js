global.window = global; require('../js/core.js'); require('../js/critique.js');
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const base = { hands: 60, vpip: 0.5, pfr: 0.12, limps: 6, foldGood: 3, costlyCall: 4, goodFold: 2, goodOpen: 2, sound: 0.55, graded: 14, cb: 2, cbo: 10, fcb: 9, fcbo: 10, stab: 1, stabo: 9, t3: 0, t3o: 10, sd: 8, sdw: 2,
  tilt: { before: 0.3, after: 0.7 }, best: { net: 120, hand: 'Two Pair, Aces and Fives' }, last: { allIn: true, showdown: true, eq: 0.72, net: -200, mine: [0, 1] }, bb: 2, net: -400 };
const seen = new Set(); for (let i = 0; i < 300; i++) { const r = PM.critique.build(base); seen.add(r.headline + '|' + r.findings.join('|') + '|' + r.story + '|' + r.closer); PM.critique.html(r); }
ok(seen.size >= 280, '300 reports for the same player are almost all different (' + seen.size + ' distinct)');
// no-repeat within a pool: the first N picks of an N-item pool are all different
PM.critique._reset(); const pool = ['a', 'b', 'c', 'd', 'e']; const got = new Set(); for (let i = 0; i < 5; i++) got.add(PM.critique._pick('t', pool)); ok(got.size === 5, 'a pool is used up before any phrase repeats');
ok(PM.critique.classify({ vpip: 0.5, pfr: 0.1 }) === 'station' && PM.critique.classify({ vpip: 0.1, pfr: 0.08 }) === 'nit' && PM.critique.classify({ vpip: 0.22, pfr: 0.17 }) === 'tag', 'styles classify as expected');
const r = PM.critique.build(Object.assign({}, base, { limps: 0, foldGood: 0, costlyCall: 0, vpip: 0.22, pfr: 0.17, cbo: 0, fcbo: 0, stabo: 0, t3o: 0, sd: 0, tilt: null, last: null })); ok(r.findings.length >= 1 && !/undefined|\{/.test(r.findings.join(' ')), 'a clean player still gets a sane report');
const html = PM.critique.html(PM.critique.build(base)); ok(!/undefined|\{\w+\}/.test(html), 'no unfilled placeholders in the output');
console.log(bad ? 'CRITIQUE FAILED' : 'critique OK'); process.exit(bad ? 1 : 0);
