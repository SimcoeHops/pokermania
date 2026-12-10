/* session goals: old saves migrate, and the process goals count what they say they count */
global.window = global; global.document = undefined;
require('../js/core.js'); require('../js/session.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const S = PM.session, base = { v: 1, played: 3, startStack: 200, bb: 2, net: 0, hands: [], moments: [] };
const old = S.clean(Object.assign({}, base, { goals: [{ id: 'ahead', have: 1 }, { id: 'raise3', have: 2 }, { id: 'herocall', have: 1, done: true }] }));
ok(old && old.goals.map(g => g.id).join() === 'floor,open2,cbet', 'an old save cleans to ' + (old && old.goals.map(g => g.id)));
ok(old && old.goals.every(g => g.have === 0 && !g.done), 'migrated goals restart at zero');
const cur = S.clean(Object.assign({}, base, { goals: [{ id: 'fold8', have: 5 }, { id: 'sound', have: 2 }, { id: 'cbet', have: 0 }] }));
ok(cur && cur.goals[0].have === 5 && cur.goals[0].need === 8, 'a current goal keeps its progress');
ok(!S.clean(Object.assign({}, base, { goals: [{ id: 'floor' }, { id: 'floor' }, { id: 'cbet' }] })), 'wrong slots are rejected');
/* a minimal fake hand */
const mkGame = log => ({ handNo: 1, bb: 2, raisesPreflop: log.filter(a => a.street === 'preflop' && a.type === 'raise').length, seats: [{ id: 0, isHuman: true, folded: false, stack: 200 }, { id: 1, persona: { id: 'sam' }, stack: 200, invested: 0 }], log });
const result = { results: [{ seat: { isHuman: true }, net: 0 }], awards: [{ seat: { id: 9 }, amount: 10 }], showdown: false };
const s = S.start(mkGame([]), { rand: () => 0 });
const run = (log) => { const g = mkGame(log); return S.onHandEnd(s, g, result, {}); };
let h = run([{ seat: 0, street: 'preflop', type: 'call', to: 2, toCall: 2 }, { seat: 1, street: 'preflop', type: 'raise' }]);
ok(h.limped === true, 'a limp followed by a raise still counts as a limp');
h = run([{ seat: 0, street: 'preflop', type: 'raise' }, { seat: 0, street: 'flop', type: 'raise' }]);
ok(h.rfi && h.cbet && h.raisedPre, 'raise first in, then bet the flop');
h = run([{ seat: 1, street: 'preflop', type: 'raise' }, { seat: 0, street: 'preflop', type: 'raise' }, { seat: 0, street: 'flop', type: 'raise' }]);
ok(!h.rfi && h.cbet, '3-betting is not raising first in');
const html = S.summaryHtml(Object.assign(S.start(mkGame([]), { rand: () => 0 }), { hands: [{ no: 1, net: 0, foldedPre: true, kinds: [] }, { no: 2, net: 0, foldedPre: true, kinds: [] }] }));
ok(/three hands in four/.test(html), 'a tight session gets the reassurance line');
console.log(fail ? 'session FAIL' : 'session OK'); process.exit(fail ? 1 : 0);
