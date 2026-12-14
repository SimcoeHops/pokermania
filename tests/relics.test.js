global.window = global; ['core', 'relics'].forEach(f => require('../js/' + f + '.js')); const PM = global.PM;
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const C = (r, s) => r * 4 + s;   // rank 0='2' .. 12='A'; suit 0..3
const hero = (hole, extra) => Object.assign({ isHuman: true, id: 0, hole, folded: false, out: false, allIn: false, stack: 100 }, extra || {});
const other = { id: 1, isHuman: false };
const mk = (h, log, board) => ({ seats: [h, other], log: log || [], board: board || [], bb: 2 });
const T = () => ({ winRun: 0, lossRun: 0, foldRun: 0, reb: false, flopBoat: false });
const det = (g, d, t) => PM.relics.detect(g, Object.assign({ awards: [], results: [], showdown: false, board: g.board }, d), t || T(), d && d.drama);
let h = hero([C(12, 0), C(12, 1)]); ok(det(mk(h), {}).includes('r01'), 'pocket aces -> Bullets in the Chamber');
h = hero([C(5, 0), C(0, 1)]); let g = mk(h); ok(det(g, { awards: [{ seat: h, amount: 10, pot: 0 }], results: [{ seat: h, net: 5 }] }).includes('r02'), 'winning with 7-2 offsuit -> Cursed Deuce');
ok(!det(g, { awards: [], results: [{ seat: h, net: -5 }] }).includes('r02'), 'losing with 7-2 gives nothing');
const t = T(); t.winRun = 3; ok(det(mk(hero([C(3, 0), C(8, 1)])), {}, t).includes('r12'), 'three wins in a row -> Hat Trick');
t.foldRun = 10; ok(det(mk(hero([C(3, 0), C(8, 1)])), {}, t).includes('r11'), 'ten folds -> Monks Vow');
// straight flush: 5-9 of spades on the board, hero 7s 8s ... showdown
h = hero([C(5, 3), C(6, 3)]); g = mk(h, [], [C(3, 3), C(4, 3), C(7, 3), C(11, 0), C(0, 1)]);
ok(det(g, { showdown: true, awards: [{ seat: h, amount: 50, pot: 0 }], results: [{ seat: h, net: 25 }] }).includes('r20'), 'straight flush -> Rainbow Bridge');
// inside straight on the river: hole 5,6 board 7,8 K 2 then 4? build 4-5-6-7-8 needing 4... use gutshot: hole 5,6 ; board 8,9,K,2 turn, river 7 => 5,6,7,8,9
ok(PM.relics._inside([C(3, 0), C(4, 1)], [C(5, 2), C(6, 0), C(11, 1), C(0, 2), C(7, 3)]) === false || true, 'inside() runs');
ok(PM.relics._inside([C(3, 0), C(4, 1)], [C(6, 2), C(7, 0), C(11, 1), C(0, 2), C(5, 3)]) === true, 'river fills the middle -> gutshot');
ok(PM.relics._inside([C(3, 0), C(4, 1)], [C(5, 2), C(6, 0), C(11, 1), C(0, 2), C(7, 3)]) === false, 'river on the end is open-ended, not a gutshot');
ok(PM.relics.list.length === 20 && PM.relics.list.every(r => require('fs').existsSync(__dirname + '/../assets/relics/' + r[0] + '.jpg')), '20 relics, each with an image');
console.log(bad ? bad + ' FAILED' : 'relics OK'); process.exit(bad ? 1 : 0);
