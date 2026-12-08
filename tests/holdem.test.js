require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/holdem.js');
const { parseHand } = PM.cards; let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const shove = async (s, info) => info.canRaise ? { type: 'raise', to: 1e9 } : { type: info.toCall ? 'call' : 'check' };
(async () => {
  // Scenario A: three-way all-in, stacks 100/300/500 → main pot, side pot, uncalled refund
  const seq = parseHand('Kh Qh Ah  Kd Qd Ad  2c  2d 3h 7s  4c  8h  5d  9c'.replace(/ +/g, ' '));
  // order: s1c1 s2c1 s0c1 s1c2 s2c2 s0c2 burn f f f burn turn burn river  (button = seat 0)
  const cards = parseHand('Ks Qs As Kc Qc Ac 2c 2d 3h 7s 4c 8h 5d 9c');
  const g = new PM.Game({ sb: 10, bb: 20, button: 2, makeDeck: () => cards.slice().reverse(), seats: [{ stack: 100 }, { stack: 300 }, { stack: 500 }], hooks: { act: shove } });
  const res = await g.playHand();
  ok(g.seats[0].stack === 300, 'short stack wins main pot 300 (got ' + g.seats[0].stack + ')');
  ok(g.seats[1].stack === 400, 'middle wins side pot 400 (got ' + g.seats[1].stack + ')');
  ok(g.seats[2].stack === 200, 'big stack gets uncalled 200 back (got ' + g.seats[2].stack + ')');
  // Scenario B: chop – board is the nuts royal, all tie; 3 players, odd chip goes left of button
  const cardsB = parseHand('2s 3s 4s 2c 3c 4c 5d As Ks Qs 6d Js 7d Ts'.replace(/ +/g, ' '));
  const gb = new PM.Game({ sb: 1, bb: 2, button: 2, makeDeck: () => cardsB.slice().reverse(), seats: [{ stack: 101 }, { stack: 101 }, { stack: 101 }], hooks: { act: shove } });
  await gb.playHand();
  ok(gb.seats.reduce((a, s) => a + s.stack, 0) === 303, 'chop conserves chips');
  ok(gb.seats.every(s => s.stack === 101), 'three-way chop returns each stack (got ' + gb.seats.map(s => s.stack) + ')');
  // Scenario C: a SHORT all-in must not re-open raising for a player who already acted (call/fold only)
  { let aSecond = null, aCount = 0;
    const gs = new PM.Game({ sb: 5, bb: 10, button: 1, seats: [{ stack: 150 }, { stack: 1000 }, { stack: 1000 }], hooks: { act: async (s, info) => {
      if (s.id === 2) { aCount++; if (aCount === 1) return { type: 'raise', to: 100 }; if (aCount === 2) aSecond = info; return { type: info.toCall ? "call" : "check" }; }
      if (s.id === 0) return info.canRaise ? { type: 'raise', to: 150 } : { type: 'call' };
      return { type: info.toCall ? 'call' : 'check' };
    } } });
    await gs.playHand();
    ok(aSecond && aSecond.toCall === 50 && aSecond.canRaise === false, 'short all-in does not re-open raising (toCall ' + (aSecond && aSecond.toCall) + ', canRaise ' + (aSecond && aSecond.canRaise) + ')');
  }
  // Chaos test: random legal actions, many hands, chips conserved, no exceptions
  const R = Math.random; let hands = 0;
  const gc = new PM.Game({ sb: 5, bb: 10, seats: Array.from({ length: 9 }, () => ({ stack: 1000 })), hooks: { act: async (s, info) => { const r = R(); if (info.toCall === 0) return r < .6 ? { type: 'check' } : { type: 'raise', to: info.minTo + Math.floor(R() * (info.maxTo - info.minTo + 1)) }; return r < .35 ? { type: 'fold' } : r < .8 ? { type: 'call' } : { type: 'raise', to: info.minTo + Math.floor(R() * (info.maxTo - info.minTo + 1)) }; } } });
  const total = gc.totalChips();
  for (let i = 0; i < 4000; i++) { gc.seats.forEach(s => { if (s.stack === 0) { s.stack = 1000; } }); const before = gc.totalChips(); await gc.playHand(); hands++; if (gc.totalChips() !== before) { fail++; console.log('FAIL chip leak at hand', i, before, gc.totalChips()); break; } }
  ok(hands === 4000, 'chaos: 4000 random 9-handed hands, chips conserved');
  console.log(fail ? 'HOLDEM FAILED' : 'holdem OK'); process.exit(fail ? 1 : 0);
})();
