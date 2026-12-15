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
  // Scenario F: an uncalled bet is returned, never "won"; rake ignores it
  { const gu = new PM.Game({ sb: 1, bb: 2, button: 1, seats: [{ stack: 500 }, { stack: 100 }], hooks: { act: shove } });
    const ru = await gu.playHand(); const tot = gu.seats[0].stack + gu.seats[1].stack;
    ok(ru.uncalled && ru.uncalled.amount === 400 && ru.uncalled.seat.id === 0, 'uncalled 400 returned to the big stack (' + (ru.uncalled && ru.uncalled.amount) + ')');
    ok(ru.pots.length === 1 && ru.pots[0].eligible.length === 2 && ru.awards.every(a => a.pot === 0), 'only the contested 200 is a pot (' + ru.pots.length + ' pot)');
    ok(tot === 600 && [[600, 0], [500, 100], [400, 200]].some(x => x[0] === gu.seats[0].stack && x[1] === gu.seats[1].stack), 'stacks are win/chop/lose of the 200 pot plus the 400 back (' + gu.seats.map(x => x.stack) + ')');
    let flop = false; const gr = new PM.Game({ sb: 1, bb: 2, button: 1, rake: { pct: 0.5, cap: 100 }, seats: [{ stack: 100 }, { stack: 100 }], hooks: { act: async (s, info) => {
      if (info.toCall) return { type: gr.street === 'preflop' && s.id === 0 ? 'call' : gr.street === 'preflop' ? 'fold' : 'fold' };
      if (gr.street === 'preflop') return { type: 'check' };
      return s.id === 1 ? { type: 'raise', to: 40 } : { type: 'check' }; } } });
    const rr = await gr.playHand();
    ok(rr.rake === 2 && gr.totalChips() === 200, 'rake is taken on the 4 contested chips, not the 40 uncalled (rake ' + rr.rake + ')'); }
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
  // Scenario D: rake ("no flop, no drop"), capped, with chips conserved incl. the house take
  { const g1 = new PM.Game({ sb: 1, bb: 2, button: 1, rake: { pct: 0.1, cap: 5 }, seats: [{ stack: 100 }, { stack: 100 }], hooks: { act: shove } });
    const r = await g1.playHand();
    ok(r.rake === 5 && g1.rakeTotal === 5 && g1.seats[0].stack + g1.seats[1].stack === 195 || (g1.seats[0].stack === 97 && g1.seats[1].stack === 98), 'rake capped at $5 on a $200 pot (rake ' + r.rake + ', stacks ' + g1.seats.map(s => s.stack) + ')');
    ok(g1.totalChips() === 200, 'rake: chips + house take conserved');
    const g2 = new PM.Game({ sb: 1, bb: 2, button: 1, rake: { pct: 0.1, cap: 5 }, seats: [{ stack: 100 }, { stack: 100 }, { stack: 100 }], hooks: { act: async (s, i) => i.toCall && s.id !== 1 ? { type: 'fold' } : { type: 'check' } } });
    const r2 = await g2.playHand(); ok(r2.rake === 0, 'no flop, no drop: pre-flop fold-out is not raked (rake ' + r2.rake + ')'); }
  // Scenario E: straddle (UTG posts 2xBB, acts last pre-flop) and run-it-twice
  { let sawStr = -1, strBet = 0, firstActor = -1; const gs = new PM.Game({ sb: 5, bb: 10, button: 5, straddle: 1, seats: Array.from({ length: 6 }, () => ({ stack: 1000, persona: { loose: 1 } })), hooks: {
      event: async (t, d, g) => { if (t === 'blinds') { sawStr = d.straddleIdx; if (sawStr >= 0) strBet = g.seats[sawStr].bet; } },
      act: async (s, info) => { if (firstActor < 0) firstActor = s.id; return { type: 'fold' }; } } });
    await gs.playHand();
    ok(sawStr >= 0 && strBet === 20, 'straddle posts 2xBB (idx ' + sawStr + ', bet ' + strBet + ')');
    ok(firstActor === (sawStr + 1) % 6, 'first to act is left of the straddle (' + firstActor + ')');
  }
  { let offered = 0, runs = 0; const gt = new PM.Game({ sb: 1, bb: 2, button: 1, runTwice: true, seats: [{ stack: 100 }, { stack: 100 }], hooks: { act: shove, runTwice: async () => { offered++; return true; }, event: async (t, d) => { if (t === 'street' && d.runout) runs++; } } });
    const r = await gt.playHand();
    ok(offered === 1 && r.twice && r.runBoards.length === 2, 'run-it-twice offered and used');
    ok(new Set(r.runBoards[0].concat(r.runBoards[1])).size === 10, 'two runs deal 10 distinct board cards');
    ok(r.awards.reduce((a, x) => a + x.amount, 0) === 200 && gt.totalChips() === 200, 'run-it-twice pays out the whole pot (' + r.awards.map(a => a.seat.id + ':' + a.amount + '@' + a.run) + ')');
    ok(runs === 6, 'six runout street events (3 + 1 + 1 per run → 3 events x2)'); }
  // Big-blind ante: dead money from the BB only, never part of the bet to call, chips conserved, short stacks handled
  { let seen = null; const ga = new PM.Game({ sb: 10, bb: 20, ante: 20, button: 1, seats: [{ stack: 1000 }, { stack: 1000 }, { stack: 1000 }, { stack: 1000 }], hooks: { event: async (t, d, g) => { if (t === 'blinds') seen = { pot: g.pot, cur: g.currentBet, bbBet: g.seats[g.bbIdx].bet }; }, act: async (s, info) => ({ type: 'fold' }) } });
    const r0 = ga.totalChips(); await ga.playHand();
    ok(seen && seen.pot === 50 && seen.cur === 20 && seen.bbBet === 20, 'ante: pot 50 after blinds (ante 20 + 10 + 20), price to call still 20');
    ok(ga.totalChips() === r0, 'ante hand conserves chips');
    { let unc = null, pot = 0; const gc = new PM.Game({ sb: 10, bb: 20, ante: 20, button: 2, seats: [{ stack: 1000 }, { stack: 1000 }, { stack: 1000 }], hooks: { act: async (s, info) => ({ type: info.toCall ? 'call' : 'check' }), event: async (t, d) => { if (t === 'uncalled') unc = d; if (t === 'award') pot += d.amount || 0; } } });
      const rr = await gc.playHand(); ok(!unc && rr.awards.reduce((a, x) => a + x.amount, 0) === 80, 'ante: a limped, checked-down pot is 80 and nothing is "uncalled" (' + (unc && unc.amount) + ')');
      const gd = new PM.Game({ sb: 10, bb: 20, ante: 20, button: 1, seats: [{ stack: 1000 }, { stack: 1000 }, { stack: 1000 }], hooks: { act: async (s, info) => ({ type: 'fold' }) } }); await gd.playHand();
      ok(gd.totalChips() === 3000, 'ante: fold-around conserves chips'); }
    { const gp = new PM.Game({ sb: 10, bb: 20, seats: [{ stack: 0 }, { stack: 0 }, { stack: 0 }] });   // direct pot layering: BTN 20, SB folded 10, BB 20 + 10 ante, check-down
      gp.seats[0].total = 20; gp.seats[1].total = 10; gp.seats[1].folded = true; gp.seats[2].total = 30; gp.seats[2].dead = 10;
      const pp = gp.buildPots(); ok(pp.length === 1 && pp[0].amount === 60 && pp[0].eligible.length === 2, 'ante: one 60 pot, the ante is never split back to the big blind (' + pp.map(x => x.amount) + ')');
      const g2 = new PM.Game({ sb: 10, bb: 20, seats: [{ stack: 0 }, { stack: 0 }] }); g2.seats[0].total = 10; g2.seats[0].dead = 10; g2.seats[0].allIn = true; g2.seats[1].total = 30; g2.seats[1].dead = 10;
      const p2 = g2.buildPots(); ok(p2.reduce((a, x) => a + x.amount, 0) === 40 && p2[0].eligible.length === 2, 'ante: a player all-in for only the ante still contests the dead money (' + p2.map(x => x.amount + '/' + x.eligible.length) + ')'); }
    const gb = new PM.Game({ sb: 10, bb: 20, ante: 20, seats: Array.from({ length: 7 }, (_, i) => ({ stack: i % 3 === 0 ? 15 : 400, persona: { loose: 1 } })), hooks: { act: async (s, info) => (Math.random() < 0.3 ? { type: 'fold' } : Math.random() < 0.5 ? { type: info.toCall ? 'call' : 'check' } : { type: info.canRaise ? 'raise' : 'call', to: info.maxTo }) } });
    let bad = 0; for (let i = 0; i < 800; i++) { gb.seats.forEach(s => { if (s.stack <= 0) s.stack = i % 2 ? 15 : 300; }); const b4 = gb.totalChips(); await gb.playHand(); if (gb.totalChips() !== b4) bad++; }
    ok(bad === 0, 'ante chaos: 800 hands with tiny stacks conserve chips (bad ' + bad + ')'); }
  // Chaos with every option on
  { const R2 = Math.random; const gz = new PM.Game({ sb: 5, bb: 10, rake: { pct: 0.05, cap: 12 }, straddle: 0.3, runTwice: true, seats: Array.from({ length: 8 }, () => ({ stack: 1000, persona: { loose: 1 } })), hooks: { runTwice: async () => R2() < 0.5, act: async (s, info) => { const r = R2(); if (info.toCall === 0) return r < .6 ? { type: 'check' } : (info.canRaise ? { type: 'raise', to: info.minTo } : { type: 'check' }); return r < .35 ? { type: 'fold' } : r < .85 ? { type: 'call' } : (info.canRaise ? { type: 'raise', to: info.maxTo } : { type: 'call' }); } } });
    const tot = gz.totalChips(); let bad = 0; for (let i = 0; i < 1500; i++) { gz.seats.forEach(s => { if (s.stack === 0) s.stack = 1000; }); const b4 = gz.totalChips(); await gz.playHand(); if (gz.totalChips() !== b4) { bad++; } }
    ok(bad === 0 && gz.rakeTotal > 0, 'chaos: 1500 hands with rake+straddle+run-twice conserve chips (bad ' + bad + ', rake taken ' + gz.rakeTotal + ')'); }
  // Chaos test: random legal actions, many hands, chips conserved, no exceptions
  const R = Math.random; let hands = 0;
  const gc = new PM.Game({ sb: 5, bb: 10, seats: Array.from({ length: 9 }, () => ({ stack: 1000 })), hooks: { act: async (s, info) => { const r = R(); if (info.toCall === 0) return r < .6 ? { type: 'check' } : { type: 'raise', to: info.minTo + Math.floor(R() * (info.maxTo - info.minTo + 1)) }; return r < .35 ? { type: 'fold' } : r < .8 ? { type: 'call' } : { type: 'raise', to: info.minTo + Math.floor(R() * (info.maxTo - info.minTo + 1)) }; } } });
  const total = gc.totalChips();
  for (let i = 0; i < 4000; i++) { gc.seats.forEach(s => { if (s.stack === 0) { s.stack = 1000; } }); const before = gc.totalChips(); await gc.playHand(); hands++; if (gc.totalChips() !== before) { fail++; console.log('FAIL chip leak at hand', i, before, gc.totalChips()); break; } }
  ok(hands === 4000, 'chaos: 4000 random 9-handed hands, chips conserved');
  console.log(fail ? 'HOLDEM FAILED' : 'holdem OK'); process.exit(fail ? 1 : 0);
})();
