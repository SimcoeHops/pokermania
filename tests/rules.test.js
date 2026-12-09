/* betting-rule edge cases that chip-conservation tests cannot see: short big blind, cumulative short all-ins, flop-seen stats, zero-chip awards */
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/holdem.js');
const { parseHand } = PM.cards; let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
(async () => {
  { // short big blind: the price to enter is still the full big blind
    let first = null;
    const g = new PM.Game({ sb: 5, bb: 10, button: 3, seats: [{ stack: 1000 }, { stack: 1000 }, { stack: 3 }, { stack: 1000 }], hooks: { act: async (s, info) => { if (!first) first = { id: s.id, toCall: info.toCall, minTo: info.minTo }; return { type: 'fold' }; } } });
    await g.playHand();
    ok(first && first.id === 3 && first.toCall === 10, 'UTG still faces the full 10 against a 3-chip big blind (got ' + (first && first.toCall) + ')');
    ok(first && first.minTo === 20, 'and the minimum raise is to 20 (got ' + (first && first.minTo) + ')');
  }
  { // heads-up, short big blind all-in: the small blind needs no extra action, the unmatched part comes back
    const g = new PM.Game({ sb: 5, bb: 10, button: 1, seats: [{ stack: 1000 }, { stack: 3 }], hooks: { act: async () => { throw new Error('nobody should have to act'); } } });
    let threw = false; try { await g.playHand(); } catch (e) { threw = true; }
    ok(!threw, 'heads-up vs a short all-in big blind: no action needed'); ok(g.totalChips() === 1003, 'chips conserved (' + g.totalChips() + ')');
  }
  const cumulative = async (shoves) => {
    // seats: 0 BTN, 1 SB, 2 BB, 3 UTG (A). A opens to 100; short shoves follow; A's second decision is recorded
    let aInfo = null, aCount = 0;
    const g = new PM.Game({ sb: 5, bb: 10, button: 3, seats: [{ stack: shoves[0] }, { stack: shoves[1] - 0 }, { stack: 1000 }, { stack: 1000 }], hooks: { act: async (s, info) => {
      if (s.id === 3) { aCount++; if (aCount === 1) return { type: 'raise', to: 100 }; aInfo = info; return { type: 'fold' }; }
      if (s.id === 2) return { type: info.toCall ? 'call' : 'check' };
      return info.canRaise ? { type: 'raise', to: 1e9 } : { type: info.toCall ? 'call' : 'check' }; } } });
    await g.playHand(); return aInfo;
  };
  { // A raises to 100 (a 90 raise). B shoves to 150 (+50, short), C shoves to 190 (+40 more, 90 cumulative): A may raise again, to at least 280
    const i = await cumulative([150, 190]);
    ok(i && i.canRaise && i.minTo === 280, 'two short shoves that add up to a full raise re-open the betting (canRaise=' + (i && i.canRaise) + ', minTo=' + (i && i.minTo) + ')');
  }
  { // one short shove (+50) is not enough: A may only call or fold
    const i = await cumulative([150, 1000 - 1000 + 5 + 95]);
    ok(i && !i.canRaise, 'a single short shove does not re-open the betting (canRaise=' + (i && i.canRaise) + ')');
  }
  { // a preflop all-in still means the flop was seen: showdown rate can never exceed flops seen
    const g = new PM.Game({ sb: 5, bb: 10, button: 1, seats: [{ stack: 100 }, { stack: 100 }], hooks: { act: async (s, info) => info.canRaise ? { type: 'raise', to: 1e9 } : { type: info.toCall ? 'call' : 'check' } } });
    await g.playHand();
    ok(g.seats.every(s => s.stats.saw_flop === 1 && s.stats.wtsd === 1), 'saw_flop and wtsd both recorded after a preflop all-in (' + g.seats.map(s => s.stats.saw_flop + '/' + s.stats.wtsd) + ')');
  }
  { // an odd chip split across a tie never produces a zero-chip award
    const g = new PM.Game({ sb: 5, bb: 10, button: 0, seats: [{ stack: 0 }, { stack: 0 }] });
    const board = parseHand('As Ks Qs Js Ts'); g.seats[0].hole = parseHand('2c 3d'); g.seats[1].hole = parseHand('2d 3c');
    const awards = []; g.awardPots([{ amount: 1, eligible: g.seats }], g.seats, board, awards, 1, 2);
    ok(awards.length === 1 && awards[0].amount === 1, 'one chip between two tied players: one award of 1, no empty award (' + awards.map(a => a.amount) + ')');
  }
  process.exit(fail ? 1 : 0);
})();
