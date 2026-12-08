// Headless bot-vs-bot simulation: checks chip conservation and prints observed play-style stats per persona.
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/holdem.js'); require('../js/ai.js');
const N = +process.argv[2] || 1500, ids = (process.argv[3] || 'marty,dolores,vinny,sam,kaito,gus').split(',');
const seats = ids.map(id => ({ name: id, persona: PM.AI.byId[id], stack: 2000 }));
let startTotal = 0, bad = 0;
const g = new PM.Game({ sb: 10, bb: 20, seats, hooks: {
  act: async (s, info) => PM.AI.decide(info),
  event: async (t, d, game) => { if (t === 'hand_end') PM.AI.onHandEnd(game, d); }
} });
startTotal = g.totalChips();
(async () => {
  const t0 = Date.now();
  for (let h = 0; h < N; h++) {
    g.seats.forEach(s => { if (s.stack < 40) s.stack = 2000; });
    startTotal = g.totalChips();
    await g.playHand();
    if (g.totalChips() !== startTotal) { bad++; console.log('CHIP LEAK hand', h, g.totalChips(), startTotal); break; }
  }
  console.log(N, 'hands in', Date.now() - t0, 'ms; leaks:', bad);
  console.log('name      VPIP  PFR   AF   WTSD  bb/100');
  g.seats.forEach(s => { const t = s.stats; console.log(s.name.padEnd(9), (100 * t.vpip / t.hands).toFixed(0).padStart(4), (100 * t.pfr / t.hands).toFixed(0).padStart(5), ((t.bets) / Math.max(1, t.calls)).toFixed(2).padStart(5), (100 * t.wtsd / Math.max(1, t.saw_flop)).toFixed(0).padStart(5), (t.net / g.bb / t.hands * 100).toFixed(0).padStart(7)); });
})();
