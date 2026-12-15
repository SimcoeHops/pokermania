/* tournament pressure on the bots: short stacks play push/fold, the bubble tightens medium stacks, nothing crashes or leaks chips */
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/holdem.js'); require('../js/ai.js'); require('../js/tourney.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const ids = ['sam', 'kaito', 'gus', 'mei', 'chad', 'hank'];
/* how often does the first voluntary preflop action put chips in, at a given M and bubble state? */
async function run(stackBB, ctx, hands) {
  const bb = 100, seats = ids.map(id => ({ name: id, persona: PM.AI.byId[id], stack: bb * stackBB })); let vol = 0, shoves = 0, total = 0, bad = 0, calls = 0;
  const g = new PM.Game({ sb: 50, bb, seats, hooks: { act: async (s, info) => { const a = PM.AI.decide(info); if (info.street === 'preflop' && info.raisesPreflop === 0 && info.toCall > 0) { total++; if (a.type !== 'fold') vol++; if (a.type === 'raise' && a.to >= info.maxTo) shoves++; } return a; }, event: async (t, d, game) => { if (t === 'hand_end') PM.AI.onHandEnd(game, d); } } });
  g.tnCtx = ctx; for (let i = 0; i < hands; i++) { g.seats.forEach(s => { s.stack = bb * stackBB; }); const t0 = g.totalChips(); await g.playHand(); if (g.totalChips() !== t0) bad++; }
  return { vol: vol / total, shove: shoves / total, bad };
}
(async () => {
  const cash = await run(6, null, 400), tn = await run(6, { n: 30, paid: 10, avg: 600 }, 400);
  ok(tn.bad === 0 && cash.bad === 0, 'chips conserved with and without tournament context');
  ok(tn.shove > cash.shove + 0.12, 'M~4 stacks shove far more in a tournament (' + tn.shove.toFixed(2) + ' vs cash ' + cash.shove.toFixed(2) + ')');
  ok(tn.shove > 0.15 && tn.shove < 0.7, 'but not every hand (shove rate ' + tn.shove.toFixed(2) + ')');
  const deepFar = await run(40, { n: 100, paid: 10, avg: 4000 }, 300), deepBub = await run(40, { n: 11, paid: 10, avg: 4000 }, 300);
  ok(deepBub.vol < deepFar.vol - 0.02, 'medium stacks tighten on the bubble (' + deepBub.vol.toFixed(3) + ' vs ' + deepFar.vol.toFixed(3) + ')');
  const P = PM.tourney; ok(P.pushPct(2, 'BTN') > P.pushPct(7, 'BTN') && P.pushPct(7, 'BTN') > P.pushPct(7, 'UTG') && P.pushPct(15, 'BTN') < 0.25, 'push chart shrinks with depth and grows with position');
  ok(P.callPct(6, 'BB') < P.pushPct(6, 'BB'), 'calling range is tighter than the shoving range');
  process.exit(fail ? 1 : 0);
})();
