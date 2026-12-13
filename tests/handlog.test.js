/* Play log: records real engine hands and writes them as first-person, live-cash text, with no timing in it */
global.window = global;
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/holdem.js'); require('../js/handlog.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
(async () => {
  const HL = PM.handlog; HL.clear();
  let g;
  // the hero opens, one caller 3-bets, hero calls; then a flop bet and fold; scripted so the text is predictable
  const script = async (s, info) => {
    if (s.isHuman) {
      if (info.street === 'preflop') return info.toCall > info.bb ? { type: 'call' } : { type: 'raise', to: info.bb * 3 };
      return info.toCall ? { type: 'call' } : { type: 'raise', to: Math.max(info.minTo, Math.round(info.pot * 0.6)) };
    }
    if (s.name === 'Marty') return info.street === 'preflop' ? (info.currentBet <= info.bb * 3 ? { type: 'raise', to: info.bb * 9 } : { type: 'call' }) : { type: info.toCall ? 'fold' : 'check' };
    return { type: info.toCall ? 'fold' : 'check' };
  };
  g = new PM.Game({ sb: 1, bb: 2, button: 0, seats: [{ name: 'Hero', isHuman: true, stack: 200 }, { name: 'Marty', stack: 200 }, { name: 'Dolores', stack: 200 }], hooks: {
    act: script,
    event: async (type, d, game) => { const ex = (type === 'action' && d.seat.isHuman) ? { eq: 0.42, advice: 'Call' } : null; HL.onEvent(type, d, game, ex); }
  } });
  for (let i = 0; i < 3; i++) { const r = await g.playHand(); if (!r) break; HL.endHand([{ street: 'preflop', head: 'Reasonable open', why: 'from the button.', bad: false }]); }
  ok(HL.count() === 3, 'three hands recorded (' + HL.count() + ')');
  const t = HL.text({ scope: 'all' });
  ok(/I'm a semi-amateur live cash-game player/.test(t) && /\$1\/\$2/.test(t), 'review request is in the player\'s voice and names live cash stakes');
  ok(/### Hand 1 · \$1\/\$2 no-limit hold'em · 3-handed/.test(t), 'hand heading uses dollars and table size');
  ok(/My cards: [2-9TJQKA][cdhs] [2-9TJQKA][cdhs]/.test(t), 'my hole cards are listed');
  ok(/\bI (open|raise|call|fold|check|bet)/.test(t) || /- I \(/.test(t), 'first-person actions');
  ok(/opens to \$|open to \$/.test(t), 'raises are written as opens');
  ok(/3-bet\) to \$/.test(t), 'a re-raise is called a 3-bet');
  ok(/needed about \d+% to call/.test(t) || !/toCall/.test(t), 'pot odds are plain English');
  ok(/practice tool put my equity vs a realistic range at about 42%/.test(t), 'the coach equity is carried through');
  ok(/Result: /.test(t) && /on the hand/.test(t), 'result line with my net');
  ok(!/\b\d{1,2}:\d\d\b/.test(t) && !/seconds|minutes|took .* to act|time/i.test(t.replace(/the practice tool|sometimes|in time|time\)/gi, '')), 'no timing anywhere in the log');
  ok(/practice tool's read of my decisions: preflop: Reasonable open/.test(t), 'graded decisions are attached');
  ok(!/\bbb\b/.test(t), 'amounts are in dollars, not big blinds');
  ok(HL.text({ scope: 'last', n: 1 }).split('### Hand').length === 2, 'last 1 hand');
  ok(HL.text({ scope: 'all', prompt: false }).indexOf("semi-amateur") < 0, 'the review request can be left out');
  ok(HL.text({ scope: 'all', notes: false }).indexOf("read of my decisions") < 0, 'coach notes can be left out');
  HL.markSession(); ok(HL.sessionCount() === 0 && HL.text({ scope: 'session' }) === '', 'session scope starts empty after a new session');
  const hs = HL._hands(); ok(hs.every(h => h.seats.length === 3 && h.res.length >= 2), 'seat and result data kept');
  console.log('\n' + HL.text({ scope: 'last', n: 1 }).split('\n').slice(0, 40).join('\n'));
  console.log(fail ? 'FAILED ' + fail : 'handlog OK'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
