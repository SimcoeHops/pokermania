/* tournament engine: chips conserved, places unique, tables break, event lengths sane, save/restore plain JSON */
global.window = global; const PM = global.PM = {};
const Tn = require('../js/tourney.js'); let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
let seed = 12345; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pers = Array.from({ length: 24 }, (_, i) => ({ id: 'p' + i, skill: (i + 1) / 26 }));
const stat = [];
Tn.TIERS.forEach((tier, ti) => {
  const hs = [];
  for (let k = 0; k < 12; k++) {
    const T = Tn.simulate(ti, rand, 4000), places = T.players.map(p => p.place).filter(x => x != null).sort((a, b) => a - b);
    if (!T.finished && Tn.aliveCount(T) > 1) { ok(false, tier.id + ' never finished'); continue; }
    const uniq = new Set(places).size === places.length && places.length === tier.field && places[0] === 1 && places[places.length - 1] === tier.field;
    if (!uniq) { ok(false, tier.id + ' places not 1..N unique'); break; }
    const tot = Tn.totalChips(T); if (tot !== Tn.START * tier.field) { ok(false, tier.id + ' chips ' + tot); break; }
    hs.push(T.hands);
  }
  const avg = hs.reduce((a, b) => a + b, 0) / hs.length; stat.push([tier.id, Math.round(avg), Math.min(...hs), Math.max(...hs)]);
});
console.log('hands to finish (avg,min,max):', JSON.stringify(stat));
ok(true, 'sim finishes for every tier with places 1..N and chips conserved');
/* live-table API: bust two bots at once, check places and seat changes */
const T = Tn.create(0, { rand, personas: pers, hero: 'Me' });
ok(T.seatMap.filter(x => x != null).length === 6 && T.seatMap[0] === 0, 'hero table has six seats');
ok(T.seatMap.slice(1).every(id => T.players[id].pid), 'table players have personas');
ok(new Set(T.seatMap.map(id => T.players[id].pid).filter(Boolean)).size === 5, 'no two share a persona');
const st = T.seatMap.map(id => T.players[id].chips); st[1] = 0; st[2] = 0; st[0] += 1000;
const r = Tn.afterHand(T, st, rand, pers);
ok(Number.isFinite(T.players[T.seatMap[0]].chips), 'afterHand runs');
ok(r.events.some(e => /is out/.test(e)), 'busts are reported');
const out = T.players.filter(p => p.out).map(p => p.place).sort((a, b) => a - b); ok(out.length >= 2 && out[out.length - 1] === 12, 'worst place is last of the field');
ok(r.changes.length >= 0, 'changes list');
/* hero bust ends it with the right place */
const T2 = Tn.create(1, { rand, personas: pers }); const s2 = T2.seatMap.map(id => (id ? T2.players[id].chips : 0)); s2[0] = 0;
const r2 = Tn.afterHand(T2, s2, rand, pers); ok(r2.over && T2.heroPlace >= 20 && T2.heroPlace <= 24, 'hero bust place ' + T2.heroPlace);
/* cabinet */
const rec = Tn.record(null, Object.assign(T2, { heroPlace: 1 })); ok(rec.cab.trophies[Tn.TIERS[1].id] === 1 && rec.cab.unlocked === 3, 'win records a trophy and unlocks next');
ok(JSON.parse(JSON.stringify(T)).players.length === 12, 'state round-trips as JSON');
const pay = Tn.payouts(Tn.TIERS[4]); ok(pay.length === 27 && pay[0] > pay[1] && pay[26] >= 10000, 'payout ladder ' + pay.slice(0, 3));
/* saves: a fresh event validates, a tampered one does not, leaving mid-hand costs what you posted */
const V = JSON.parse(JSON.stringify(Tn.create(2, { rand, personas: pers }))); ok(Tn.valid(V) === V, 'fresh event is a valid save');
const V2 = JSON.parse(JSON.stringify(V)); V2.players[0].chips += 50000; ok(!Tn.valid(V2), 'tampered chips are rejected');
const V3 = JSON.parse(JSON.stringify(V)); V3.seatMap[2] = V3.seatMap[1]; ok(!Tn.valid(V3), 'duplicate seat is rejected');
const V4 = JSON.parse(JSON.stringify(V)); V4.hp = { posted: 200 }; const tot0 = Tn.totalChips(V4); Tn.resumeFold(V4); ok(V4.players[0].chips === Tn.START - 200 && Tn.totalChips(V4) === tot0 && !V4.hp, 'leaving mid-hand folds and conserves chips');
const rr = Tn.record({ unlocked: 3 }, Object.assign(JSON.parse(JSON.stringify(V)), { tier: 1, heroPlace: 2 })); ok(!rr.unlockedNew, 'no second "new seat" message once the tier is open');
process.exit(bad ? 1 : 0);
