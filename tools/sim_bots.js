/* Headless bot census: seats six personas from the chosen field, plays N hands with fresh ~100bb stacks each hand, and prints each persona's habits
   (VPIP, PFR, limp, 3-bet, c-bet, aggression, river betting, showdown, bb/100) next to rough live-Vegas $1/$2 ranges.
   usage: node tools/sim_bots.js [hands=6000] [field=mix|weak|regs|sharks] [seats=6] */
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/holdem.js'); require('../js/ai.js');
const A = PM.AI, [, , H = '6000', FIELD = 'mix', SEATS = '6'] = process.argv;
const W = { mix: { Fish: .55, Regular: .33, Nit: .07, Shark: .05 }, weak: { Fish: .7, Regular: .25, Nit: .05, Shark: 0 }, regs: { Fish: .1, Regular: .7, Nit: 0, Shark: .2 }, sharks: { Fish: 0, Regular: .3, Nit: 0, Shark: .7 } }[FIELD] || {};
const rnd = Math.random, S = {};
const st = id => S[id] || (S[id] = { hands: 0, vpip: 0, pfr: 0, limp: 0, open: 0, openOpp: 0, tb: 0, tbOpp: 0, f3: 0, f3Opp: 0, cb: 0, cbOpp: 0, bets: 0, calls: 0, rbet: 0, ract: 0, rsd: 0, flop: 0, sd: 0, sdw: 0, net: 0, openSz: 0, openN: 0 });
function pick(n) {
  const ids = A.ROSTER.map(p => p.id), out = [];
  while (out.length < n) { const pool = ids.filter(i => !out.includes(i)), w = pool.map(i => ((W[A.byId[i].tier] || 0.02) + 0.01) * (A.byId[i].tier === 'Fish' && A.byId[i].aggr > 0.7 ? 0.5 : 1)); let r = rnd() * w.reduce((a, b) => a + b, 0), k = 0; while (k < pool.length - 1 && (r -= w[k]) > 0) k++; out.push(pool[k]); }
  return out;
}
(async () => {
  const n = +SEATS, bb = 10, sb = 5; let played = 0;
  for (let t = 0; played < +H; t++) {
    const ids = pick(n); let cur = null;
    const seats = ids.map(id => ({ name: A.byId[id].name, persona: A.byId[id], stack: bb * (60 + Math.floor(rnd() * 120)) }));
    let pfAgg = -1, raised = 0, seenFlop = {}, bettorFlop = false;
    const g = new PM.Game({ sb, bb, seats, button: 0, hooks: { event: () => { }, runTwice: () => false, act: (s, info) => {
      const a = A.decide(info), p = st(s.persona.id), pre = info.street === 'preflop', R = g.raisesPreflop || 0;
      if (pre) {
        const isBBcheck = info.toCall === 0;
        if (a.type === 'raise') { p.vpip++; p.pfr++; if (R === 0) { p.open++; p.openSz += (a.to || 0) / bb; p.openN++; } if (R === 1) p.tb++; }
        else if (a.type === 'call' && !isBBcheck) { p.vpip++; if (R === 0) p.limp++; }
        if (R === 0 && info.toCall > 0 || (R === 0 && s.id !== undefined)) { }
        if (R === 0 && !isBBcheck) p.openOpp++;
        if (R === 1) { p.tbOpp++; if (pfAgg === s.id) { /* facing a 3-bet handled below */ } }
        if (a.type === 'raise') pfAgg = s.id;
      } else {
        if (info.street === 'flop' && !seenFlop[s.id]) { seenFlop[s.id] = 1; p.flop++; }
        if (info.street === 'flop' && pfAgg === s.id && info.toCall === 0) { p.cbOpp++; if (a.type === 'raise') p.cb++; }
        if (a.type === 'raise') p.bets++; else if (a.type === 'call') p.calls++;
        if (info.street === 'river') { p.rsd++; if (a.type === 'raise') p.rbet++; }
      }
      return a;
    } } });
    for (let h = 0; h < 40 && played < +H; h++, played++) {
      pfAgg = -1; seenFlop = {};
      seats.forEach((s, i) => { s.stack = bb * (60 + Math.floor(rnd() * 120)); g.seats[i].stack = s.stack; st(s.persona.id).hands++; });
      const start = g.seats.map(s => s.stack);
      const res = await g.playHand(); if (!res) continue;
      g.button = (g.button + 1) % n;
      res.results.forEach(r => { const p = st(r.seat.persona.id); p.net += r.net / bb; });
      if (res.showdown) g.seats.forEach(s => { if (!s.folded && !s.out) { const p = st(s.persona.id); p.sd++; const r = res.results.find(x => x.seat === s); if (r && r.net > 0) p.sdw++; } });
    }
  }
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0, rows = Object.keys(S).map(id => ({ id, tier: A.byId[id].tier, style: A.byId[id].style, p: S[id] }));
  const line = r => { const p = r.p; return `${r.id.padEnd(9)} ${r.tier.padEnd(7)} ${r.style.slice(0, 18).padEnd(18)} n${String(p.hands).padStart(5)} VPIP${String(pct(p.vpip, p.hands)).padStart(3)} PFR${String(pct(p.pfr, p.hands)).padStart(3)} limp${String(pct(p.limp, p.hands)).padStart(3)} op${String(pct(p.open, p.hands)).padStart(3)} 3b${String(pct(p.tb, p.tbOpp)).padStart(3)} cb${String(pct(p.cb, p.cbOpp)).padStart(3)} AF${(p.bets / Math.max(1, p.calls)).toFixed(1).padStart(4)} rivBet${String(pct(p.rbet, p.rsd)).padStart(3)} WTSD${String(pct(p.sd, p.flop)).padStart(3)} W$SD${String(pct(p.sdw, p.sd)).padStart(3)} open${(p.openSz / Math.max(1, p.openN)).toFixed(1).padStart(4)}x bb/100${String(Math.round(p.net / p.hands * 100)).padStart(5)}`; };
  console.log(`field=${FIELD} seats=${n} hands=${played}`); rows.sort((a, b) => a.tier.localeCompare(b.tier) || pct(b.p.vpip, b.p.hands) - pct(a.p.vpip, a.p.hands)).forEach(r => console.log(line(r)));
  const T = {}; rows.forEach(r => { const q = T[r.tier] || (T[r.tier] = { hands: 0, vpip: 0, pfr: 0, limp: 0, bets: 0, calls: 0, rbet: 0, rsd: 0 }); ['hands', 'vpip', 'pfr', 'limp', 'bets', 'calls', 'rbet', 'rsd'].forEach(k => q[k] += r.p[k]); });
  console.log('--- by tier'); Object.keys(T).forEach(k => { const q = T[k]; console.log(`${k.padEnd(8)} VPIP${pct(q.vpip, q.hands)} PFR${pct(q.pfr, q.hands)} limp${pct(q.limp, q.hands)} AF${(q.bets / Math.max(1, q.calls)).toFixed(1)} rivBet${pct(q.rbet, q.rsd)}`); });
  const all = Object.values(S).reduce((a, p) => { ['hands', 'vpip', 'pfr', 'limp', 'bets', 'calls', 'rbet', 'rsd'].forEach(k => a[k] = (a[k] || 0) + p[k]); return a; }, {});
  console.log(`TABLE AVG VPIP${pct(all.vpip, all.hands)} PFR${pct(all.pfr, all.hands)} limp${pct(all.limp, all.hands)} AF${(all.bets / Math.max(1, all.calls)).toFixed(1)} rivBet${pct(all.rbet, all.rsd)}   (live $1/$2 rough: VPIP 28-40, PFR 8-14, limp 15-25, AF 1.0-1.6, river bet 20-30)`);
})();
