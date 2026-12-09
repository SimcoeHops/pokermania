/* the pot you are playing for when you call: contributions above what you can match must not count (multiway too) */
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/holdem.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const mk = (stacks) => new PM.Game({ sb: 5, bb: 10, button: 0, seats: stacks.map(s => ({ stack: s })), hooks: {} });
{ // hero (seat 0) has 100 behind; two deeper opponents each put 1000 in this street on top of 100 already in the pot
  const g = mk([100, 5000, 5000]); const [h, a, b] = g.seats;
  h.total = 100; h.bet = 0; a.total = 1100; a.bet = 1000; b.total = 1100; b.bet = 1000; g.pot = 2300; g.currentBet = 1000;
  const info = g.info(h);
  ok(info.toCall === 100, 'toCall capped to the stack (' + info.toCall + ')');
  ok(info.callPot === 500, 'hero 100 in + each opponent capped at 200 (hero total 100 + call 100) = 500, not the raw 2300 (got ' + info.callPot + ')');
  ok(Math.abs(info.toCall / (info.callPot + info.toCall) - 1 / 6) < 1e-9, 'break-even equity is 100/600 = 16.7%, not 100/2400 or 100/1300');
}
{ // ordinary spot: nothing to cap
  const g = mk([1000, 1000, 1000]); const [h, a, b] = g.seats; h.total = 0; a.total = 60; a.bet = 60; b.total = 15; b.bet = 15; g.pot = 75; g.currentBet = 60;
  ok(g.info(h).callPot === 75, 'uncapped spot keeps the whole pot (' + g.info(h).callPot + ')');
}
{ // folded dead money above the cap is capped too
  const g = mk([100, 5000, 5000]); const [h, a, b] = g.seats; h.total = 0; a.total = 400; a.bet = 400; b.total = 400; b.folded = true; g.pot = 800; g.currentBet = 400;
  ok(g.info(h).callPot === 200, 'hero can win at most 100 from each contributor (got ' + g.info(h).callPot + ')');
}
{ // numPending counts only players who still have to act this round
  const g = mk([1000, 1000, 1000]); g.seats.forEach(s => { s.acted = true; }); g.seats[2].acted = false;
  ok(g.info(g.seats[0]).numPending === 1, 'one player still to act');
  g.seats[2].acted = true; ok(g.info(g.seats[0]).numPending === 0, 'last to act: nobody pending');
}
process.exit(fail ? 1 : 0);
