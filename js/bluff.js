/* "Bluff ideas": in spots where a bluff is actually reasonable, a short, funny, situation-aware suggestion for how you might sell it at a real table
   (the story your bet tells + how to act while betting). If the table is full of players who won't fold, it says so instead. */
(function (root) {
  'use strict';
  const PM = root.PM, R = PM.rng;
  const deck = a => { let d = []; return () => { if (!d.length) d = R.shuffle(a.slice()); return d.pop(); }; };

  /* ---- how to act: tagged by the story they sell (act relaxed / thoughtful / confident / annoyed / chatty) ---- */
  const ACT = {
    relaxed: [
      'Look bored: glance at the TV in the corner as you bet, as if this decision cost you nothing and the nachos are more interesting.',
      'Toss the chips in without looking at them, the way a person does who has been dealt this exact hand forty times and is mildly tired of winning.',
      'Stretch, yawn, scratch your neck, then bet. Nothing says "I have it" like a body that has stopped caring.',
      'Hum something under your breath while you bet. Nobody hums with a bluff. That is exactly why it works.'
    ],
    thoughtful: [
      'Stare at the board for a long, theatrical beat, tilt your head, then bet like someone who did the math and the math was kind.',
      'Count your chips slowly, whisper "okay, okay," and bet as though you are talking yourself into good news.',
      'Pretend to calculate something enormous, nod once, and push the bet out with two fingers like it is a delicate decision made by a surgeon.',
      'Do the long thoughtful pause, then bet quickly right at the end, so it looks like the decision was always going to be this one.'
    ],
    confident: [
      'Sit up half an inch, say nothing, and bet firmly. Do not under any circumstances say "trust me."',
      'Make eye contact for exactly one second, then look at the pot as if the argument is over and you have been told the result.',
      'Stack the chips neatly before you bet. Tidy people never bluff. This is a lie, but it is a convincing one.',
      'Bet at your normal speed, with your normal face, and breathe like a person who has never been in trouble.'
    ],
    annoyed: [
      'Sigh heavily, mutter "fine, fine," and slide the bet in like you are conceding to a hand you happen to hold. Reluctance reads as strength.',
      'Shake your head slightly at the board as if it is a personal inconvenience, then bet. Professionals call this a reverse tell. Your family calls it Tuesday.',
      'Look mildly irritated that you are being asked to bet again, as if somebody has interrupted a very good hand with paperwork.'
    ],
    chatty: [
      'Compliment the dealer, ask about their weekend, and bet mid-sentence. Nobody suspects a person discussing parking.',
      'Start telling a story about your cousin, bet in the middle of it, and finish the story. The more boring the story, the better.'
    ]
  };
  const pickAct = {}; Object.keys(ACT).forEach(k => { pickAct[k] = deck(ACT[k]); });

  const DONT = [
    'Nothing to sell here, and nobody to sell it to: this is a charity donation with extra steps. Check, keep your chips, and save the acting for when you actually hold something.',
    'Bluffing a player who has never folded is like selling ice to a freezer. Check it down, then bet big when your hand is real.',
    'I could give you a performance note, but anyone left in this hand would call a bet with a shoe. Value-bet when you have it, check when you do not.'
  ];
  const pickDont = deck(DONT);
  const SIGN = ['Reminder: none of the bots can see your face. This is for practice, and for the dog.', 'The bots cannot see your face, but your spouse can, so practise anyway.', 'Strictly speaking, nobody here can see you. Do it anyway; it is good for morale.'];
  const pickSign = deck(SIGN);

  /* ---- the story your bet tells, from the board ---- */
  function boardStory(tx, board) {
    if (tx.maxSuit >= 4) return 'with four of one suit out there you can credibly represent the flush';
    if (tx.maxSuit === 3) return 'three of one suit means you can represent the flush';
    if (tx.paired) return 'a paired board lets you represent trips';
    if (tx.conn >= 1.5) return 'a connected board lets you represent a straight';
    if (tx.high >= 12) return 'an ace on board is a card you can always claim to have';
    if (tx.high >= 10) return 'a high card on board is easy to claim you connected with';
    return 'a dry board is hard for anyone to have hit, so one bet looks real';
  }
  const hasAce = tx => tx.high >= 12;

  /**
   * ctx: { street, pos, board, toCall, pot, eq, outsCount, nOpp, hasInitiative, unopened, inRange, bb, opps:[persona…] (only when play-styles are revealed) }
   * returns null (don't show) or { kind:'bluff'|'dont', title, text }
   */
  function suggest(ctx) {
    const pre = ctx.street === 'preflop', tx = ctx.board.length >= 3 ? PM.odds.texture(ctx.board) : null; let kind = null, story = '', style = 'relaxed';
    if (pre) {
      if (ctx.unopened && ['CO', 'BTN', 'SB'].includes(ctx.pos) && !ctx.inRange && ctx.toCall >= 0) {
        kind = 'steal'; story = `Everyone folded to you in ${ctx.pos}, so only the blinds are left, and they are not thrilled to be there. A raise to ${Math.round(2.5 * ctx.bb)} says "I have been waiting for this seat all night"`;
        style = pickRandom(['relaxed', 'confident']);
      } else return null;
    } else if (ctx.nOpp <= 2 && ctx.toCall === 0 && ctx.eq < 0.4) {
      if (ctx.street === 'river') { kind = 'river'; story = `If you were drawing, it missed, but the story can still work: ${boardStory(tx, ctx.board)}, so a bet can tell the tale of the card that "got there"`; style = pickRandom(['thoughtful', 'annoyed']); }
      else if (ctx.hasInitiative) { kind = 'cbet'; story = `You raised before the flop, so you can keep telling that story: ${boardStory(tx, ctx.board)}`; style = pickRandom(['confident', 'relaxed']); }
      else { kind = 'stab'; story = `Everyone checked, which usually means nobody loves their hand, and ${boardStory(tx, ctx.board)}`; style = pickRandom(['chatty', 'thoughtful', 'confident']); }
    } else if (ctx.toCall > 0 && ctx.nOpp <= 2 && ctx.outsCount >= 8 && ctx.street !== 'river') {
      kind = 'semi'; story = `Raising here has two ways to win: they fold now, or you hit your draw later, and ${boardStory(tx, ctx.board)}`; style = pickRandom(['annoyed', 'confident']);
    } else return null;

    // players who will not fold make bluffing a bad idea (only when play styles are revealed, so hidden info stays hidden)
    const callers = (ctx.opps || []).filter(p => (p.station || 0) >= 0.6 || (p.fold2 !== undefined && p.fold2 < 0.25));
    if (callers.length && callers.length === ctx.opps.length) {
      const who = callers.length === 1 ? callers[0].name : 'The people left';
      return { kind: 'dont', title: 'Bluff ideas: skip it', text: `${who} ${callers.length === 1 ? 'is' : 'are'} not folding, so don't bluff. ${pickDont()}` };
    }
    const lead = story.charAt(0).toUpperCase() + story.slice(1) + '. ';
    return { kind, title: 'Bluff ideas', text: lead + pickAct[style](), sign: pickSign() };
  }
  const pickRandom = a => a[R.randInt(a.length)];
  PM.bluff = { suggest, ACT, DONT };
})(typeof window !== 'undefined' ? window : globalThis);
