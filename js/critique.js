/* Session critique: a rule-based "what kind of player are you" report, built from the stats the game already records. No LLM.
   Variety: every sentence is assembled from interchangeable parts (opener + body + tail, several phrasings of each number),
   and a persistent no-repeat memory (localStorage) makes sure a heavy user doesn't see the same phrasing again until the pool is used up. */
(function (root) {
  'use strict';
  const PM = root.PM, R = PM.rng, KEY = 'pokermania.crit.v1';
  let mem = {}; try { mem = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { mem = {}; }
  const saveMem = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* storage blocked */ } };

  /** choose a phrasing that this browser has not shown yet (per pool key); reshuffles once the pool is exhausted */
  function pick(key, arr) {
    if (!arr.length) return '';
    let used = Array.isArray(mem[key]) ? mem[key].filter(i => i < arr.length) : [];
    if (used.length >= arr.length) used = [];
    const free = []; for (let i = 0; i < arr.length; i++) if (!used.includes(i)) free.push(i);
    const i = free[R.randInt(free.length)]; used.push(i); mem[key] = used; saveMem(); return arr[i];
  }
  const fill = (t, m) => t.replace(/\{(\w+)\}/g, (_, k) => m[k] !== undefined ? m[k] : '');
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const P = x => Math.round(x * 100);

  /* ---- ways to say a number (so "41%" is not always "41%") ---- */
  function rate(key, x) {
    const p = P(x), nearly = Math.round(x * 10) * 10, oneIn = Math.max(2, Math.round(1 / Math.max(0.02, x)));
    const opts = [`${p}%`, `${p} percent`, `roughly ${nearly}%`, `about ${p}%`];
    if (x <= 0.4 && x >= 0.05) opts.push(`about one in ${oneIn}`, `roughly one time in ${oneIn}`);
    if (x >= 0.6) opts.push(`nearly ${Math.min(95, Math.ceil(x * 10) * 10)}%`);
    if (x >= 0.45 && x <= 0.55) opts.push('about half the time');
    return pick(key + '.rate', opts);
  }
  const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times';
  const bbs = (n, bb) => { const v = Math.round(Math.abs(n) / bb); return v + (v === 1 ? ' big blind' : ' big blinds'); };

  /* ---- player styles (each also names an opponent persona you resemble) ---- */
  const STYLES = {
    station: { name: 'Calling Station', twin: 'Marty', head: [
      'You play like a person who has never met a flop they didn\'t like.', 'Your style: "I\'ll just see one more card." Repeated, with feeling.', 'You called your way through this session, which is generous of you.', 'The table\'s chips were very glad to meet you.'],
      blurb: ['You enter a lot of pots and rarely raise, so you pay a lot of tolls and collect few.', 'You see plenty of flops but rarely take the lead, so you mostly win by luck and lose by arithmetic.'] },
    nit: { name: 'Rock', twin: 'Dolores', head: [
      'You fold with the confidence of someone who has read the terms and conditions.', 'Your style: patience, a pension, and a deep respect for the fold button.', 'You waited for premium hands like they were a bus that might not come.', 'A very disciplined session, in the sense that very little happened.'],
      blurb: ['You play very few hands, which keeps you safe and also makes you readable: a bet from you means a real hand.', 'You avoid trouble well but also avoid profit; the blinds quietly eat you while you wait.'] },
    tag: { name: 'Tight-Aggressive', twin: 'Sam', head: [
      'You played the style the books recommend, which is annoying for the rest of us.', 'Your style: choose good hands, play them hard. Textbook, in a good way.', 'You look like a person who has read at least one poker book and finished it.', 'Solid. Selective. Mildly insufferable.'],
      blurb: ['You play a sensible number of hands and raise most of them, the shape of a winning low-stakes player.', 'Your ranges look healthy; the leaks below are the fine print, not the headline.'] },
    lag: { name: 'Loose-Aggressive', twin: 'Kaito', head: [
      'You played like someone who thinks pressure is a personality.', 'Your style: more hands, more bets, more chances to be wrong at speed.', 'You applied constant pressure, which works until somebody has a hand.', 'Bold. Occasionally brilliant. Often just bold.'],
      blurb: ['You play a lot of hands and bet most of them; that wins pots, but it needs good timing and you give the table plenty of chances to trap you.', 'High aggression is a real weapon, and a real expense when it points at the wrong hand.'] },
    maniac: { name: 'Maniac', twin: 'Vinny', head: [
      'You raised so much that the dealer asked whether you were okay.', 'Your style: yes. To everything. At full volume.', 'You treated every pot as a personal invitation.', 'A thrilling session for spectators and a stressful one for your stack.'],
      blurb: ['You raise a huge share of your hands, which makes you easy to trap and expensive to be near.', 'Fearless, certainly, but without a plan the chips find their way to the calm people.'] },
    passive: { name: 'Passive-Tight', twin: 'Gus', head: [
      'You wait for hands and then play them like you\'re apologising to the table.', 'Your style: tight, polite, and slightly afraid of raising.', 'You pick decent hands and then let others do the betting.'],
      blurb: ['You choose reasonable hands but rarely raise them, which gives opponents cheap cards and hides your strength.', 'Good selection, timid execution: the same hands with a raise would earn noticeably more.'] },
    mixed: { name: 'Hard to Pin Down', twin: 'Priya', head: [
      'Your style is difficult to classify, which at this sample size is either mystery or noise.', 'You played a bit of everything, which is either balance or indecision.'],
      blurb: ['Nothing in your numbers screams one type of player; with more hands a clearer picture will form.'] }
  };

  function classify(m) {
    const v = m.vpip, pf = m.pfr, ratio = v > 0 ? pf / v : 0;
    if (v >= 0.45 && pf >= 0.35) return 'maniac';
    if (v >= 0.3 && ratio < 0.4) return 'station';
    if (v < 0.14) return 'nit';
    if (v >= 0.28 && ratio >= 0.55) return 'lag';
    if (v < 0.28 && ratio >= 0.6) return 'tag';
    if (v < 0.22 && ratio < 0.5) return 'passive';
    return 'mixed';
  }

  /* ---- findings: each has a severity (how much it likely cost you) and a text builder with several interchangeable parts ---- */
  const F = [];
  const add = (id, sev, text) => F.push({ id, sev, text });

  add('limp', m => m.limps >= 3 ? 2 + m.limps * 1.2 : 0, m => {
    const lead = pick('limp.lead', ['You limped {n}.', 'I counted {n} limps.', 'Limping showed up {n}.', 'Your notes will show {n} limps.', 'There were {n} limps.']);
    const body = pick('limp.body', ['Calling the big blind instead of raising gives up the initiative and invites everyone else in cheaply.', 'A limp is a raise that lost its nerve: it rarely wins the pot outright and it builds nothing when you\'re ahead.', 'Limping wins small pots slowly and loses big pots quickly; raise or fold is almost always better.', 'Every limp is a free card for the player behind you. Be less generous.']);
    const tail = pick('limp.tail', ['Next session: raise it or fold it.', 'Try a one-word rule: raise.', 'Pick a side. Limping is the third option, and it is usually the wrong one.', 'Even a minimum raise beats a limp.']);
    return fill(lead, { n: times(m.limps) }) + ' ' + body + ' ' + tail;
  });
  add('foldGood', m => m.foldGood >= 2 ? 3 + m.foldGood * 1.5 : 0, m => {
    const lead = pick('foldGood.lead', ['You folded {n} hands that were worth playing.', 'On {n} occasions you threw away a hand the numbers liked.', '{N} folds gave up good value.', 'The fold button got {n} hands it didn\'t deserve.']);
    const body = pick('foldGood.body', ['Folding feels safe, but a fold has a cost too: the profit you never saw.', 'When the price is right, folding quietly donates your share of the pot to someone else.', 'You were paying less than your hand was worth, which is the single best deal in poker.', 'These were spots where calling or raising was a good bet, not a gamble.']);
    const tail = pick('foldGood.tail', ['Check the pot-odds line before you fold next time.', 'If the coach said call, try believing it.', 'Compare the price to your chance to win before you let go.']);
    return fill(lead, { n: times(m.foldGood), N: cap(times(m.foldGood)) }) + ' ' + body + ' ' + tail;
  });
  add('costlyCall', m => m.costlyCall >= 2 ? 3 + m.costlyCall * 1.6 : 0, m => {
    const lead = pick('costlyCall.lead', ['You made {n} calls that were too expensive for what you were holding.', '{N} calls needed more equity than you had.', 'You paid too much to see the next card {n}.', 'The calling station in you appeared {n}.']);
    const body = pick('costlyCall.body', ['Each of those was a small bet that you would get lucky, and over time luck charges interest.', 'A call is only good when you win often enough for the price; these did not clear that bar.', 'Hope is not an odds calculator, though it is a popular substitute.', 'Pot odds are the price tag. You were paying a luxury price for a clearance hand.']);
    const tail = pick('costlyCall.tail', ['Before calling, compare "need" and "have".', 'The odds panel will tell you the price: read it before you pay.', 'Fold more of these, and watch your stack hold up.']);
    return fill(lead, { n: times(m.costlyCall), N: cap(times(m.costlyCall)) }) + ' ' + body + ' ' + tail;
  });
  add('loose', m => m.hands >= 15 && m.vpip > 0.32 ? (m.vpip - 0.27) * 60 : 0, m => {
    const lead = pick('loose.lead', ['You played {r} of your hands.', 'You entered the pot {r}.', 'Your hands-played number came out at {r}.']);
    const body = pick('loose.body', ['A solid player at this table plays roughly one hand in four. The extra hands are mostly where your chips went.', 'Most of the weak hands you add lose to the better hands that are always waiting for them.', 'Every extra marginal hand is a small bet against yourself, and it adds up.']);
    const tail = pick('loose.tail', ['Fold the bottom of your range and the leaks mostly fix themselves.', 'Try folding anything you would be embarrassed to show down.', 'Tighten up by a third and see what happens.']);
    return fill(lead, { r: rate('loose', m.vpip) }) + ' ' + body + ' ' + tail;
  });
  add('tight', m => m.hands >= 20 && m.vpip < 0.13 ? (0.2 - m.vpip) * 55 : 0, m => {
    const lead = pick('tight.lead', ['You played only {r} of your hands.', 'You entered a mere {r} of pots.', 'Only {r} of hands saw you voluntarily put chips in.']);
    const body = pick('tight.body', ['That keeps you out of trouble, but the blinds cost you every orbit and the table learns that a bet from you means something real.', 'You are paying blinds to play almost nothing, which is the world\'s slowest way to lose.', 'Good hands come to everyone eventually, but you can\'t win with a hand you never entered.']);
    const tail = pick('tight.tail', ['Add some suited connectors and a few steals from the button.', 'Open up from late position first; it\'s the safest place to play more.', 'A few more raises on the button would help more than anything else.']);
    return fill(lead, { r: rate('tight', m.vpip) }) + ' ' + body + ' ' + tail;
  });
  add('passive', m => m.hands >= 15 && m.vpip >= 0.15 && m.pfr / Math.max(0.01, m.vpip) < 0.45 ? 3 + (0.6 - m.pfr / m.vpip) * 12 : 0, m => {
    const lead = pick('passive.lead', ['Your raise-to-play ratio is low.', 'You called far more often than you raised.', 'You raised preflop {r} of hands but played {v}.', 'Plenty of calls, very few raises.']);
    const body = pick('passive.body', ['A raise wins the pot right now or makes the hand bigger when you\'re ahead; a call does neither.', 'Calling lets opponents see cheap cards and decide whether to bluff you; raising makes them decide first.', 'Raise or fold, and you will find the game gets simpler and your results better.']);
    const tail = pick('passive.tail', ['Take the hands you call with and raise the better half.', 'Make "raise" your default and "call" your exception.', 'When in doubt, raise it or fold it.']);
    return fill(lead, { r: rate('passive.r', m.pfr), v: rate('passive.v', m.vpip) }) + ' ' + body + ' ' + tail;
  });
  add('cbetLow', m => m.cbo >= 6 && m.cb / m.cbo < 0.4 ? 3 + (0.6 - m.cb / m.cbo) * 10 : 0, m => {
    const lead = pick('cbetLow.lead', ['After raising preflop, you only followed up with a bet {r}.', 'You gave up on {r} of your continuation bets.', 'Your flop follow-up bet showed up just {r}.']);
    const body = pick('cbetLow.body', ['The flop misses most hands, so a continuation bet usually just wins; skipping it hands the pot back to the table.', 'Without the follow-up bet your preflop raise often ends up buying nothing at all.', 'You did the hard part (raising) and then walked away from the reward.']);
    const tail = pick('cbetLow.tail', ['Bet at least half the time when you raised and nobody likes the flop.', 'On dry boards, just bet.', 'Keep the story going unless the board is obviously bad for you.']);
    return fill(lead, { r: rate('cbetLow', m.cb / m.cbo) }) + ' ' + body + ' ' + tail;
  });
  add('foldFlop', m => m.fcbo >= 6 && m.fcb / m.fcbo > 0.68 ? 3 + (m.fcb / m.fcbo - 0.6) * 12 : 0, m => {
    const lead = pick('foldFlop.lead', ['You folded to a flop bet {r}.', 'When someone bet the flop, you let go {r}.', 'You gave up against flop bets {r}.']);
    const body = pick('foldFlop.body', ['Your opponents can bet any two cards at you and expect to win.', 'A bet is just a story; if you never check the story, the storytellers win.', 'Players who fold this often are the favourite target of anyone who has noticed.']);
    const tail = pick('foldFlop.tail', ['Call a little more with draws and middle pairs.', 'Float more, and raise sometimes just to confuse them.', 'Next time ask yourself: could they really have it?']);
    return fill(lead, { r: rate('foldFlop', m.fcb / m.fcbo) }) + ' ' + body + ' ' + tail;
  });
  add('callFlop', m => m.fcbo >= 6 && m.fcb / m.fcbo < 0.28 ? 3 + (0.4 - m.fcb / m.fcbo) * 10 : 0, m => {
    const lead = pick('callFlop.lead', ['You called flop bets nearly every time: you folded only {r}.', 'A flop bet got a fold from you just {r}.', 'You rarely folded to a flop bet ({r}).']);
    const body = pick('callFlop.body', ['If someone bets, sometimes they simply have it, and you paid to find out.', 'Those calls add up to a very large tab by the river.', 'You are a hard player to bluff, which is also a hard player to make money with.']);
    const tail = pick('callFlop.tail', ['Fold the hands that only catch a little piece.', 'Bring a plan to the turn before you call the flop.', 'Save calls for hands that can improve.']);
    return fill(lead, { r: rate('callFlop', m.fcb / m.fcbo) }) + ' ' + body + ' ' + tail;
  });
  add('stab', m => m.stabo >= 6 && m.stab / m.stabo < 0.2 ? 2.5 + (0.3 - m.stab / m.stabo) * 10 : 0, m => {
    const lead = pick('stab.lead', ['You bet when checked to just {r}.', 'When everyone checked, you almost always checked too ({r} bets).', 'Free pots were available and you bet only {r}.']);
    const body = pick('stab.body', ['When nobody wants the pot, a small bet usually takes it.', 'Weakness in front of you is an invitation; you declined most of them.', 'Check-check-check wins nothing for anyone, least of all the person who could have bet.']);
    const tail = pick('stab.tail', ['Bet a third of the pot when it is checked to you in position.', 'Take more free pots.', 'Try a small stab every time everyone checks.']);
    return fill(lead, { r: rate('stab', m.stab / m.stabo) }) + ' ' + body + ' ' + tail;
  });
  add('threeLow', m => m.t3o >= 8 && m.t3 / m.t3o < 0.03 ? 2.5 : 0, m => {
    const lead = pick('threeLow.lead', ['You almost never re-raised a raise.', 'Facing a raise, you called or folded and rarely re-raised.', 'Your 3-bet count was close to zero.']);
    const body = pick('threeLow.body', ['Without re-raises, one player at the table can open as wide as they like and never face a consequence.', 'A 3-bet with your best hands makes the pot bigger when you are far ahead.', 'You miss out on the best profit in preflop poker.']);
    const tail = pick('threeLow.tail', ['Start with aces, kings, queens and AK.', 'Re-raise your strongest hands, always.', 'Add a few bluff 3-bets later; start with the value ones.']);
    return lead + ' ' + body + ' ' + tail;
  });
  add('threeHigh', m => m.t3o >= 8 && m.t3 / m.t3o > 0.15 ? 2.5 : 0, m => {
    const lead = pick('threeHigh.lead', ['You 3-bet a lot ({r}).', 'You re-raised often: {r} of the time.']);
    const body = pick('threeHigh.body', ['Good players will 4-bet you, and then you have to fold the hands you invested in.', 'Frequent re-raises work until someone shows up with a real hand.']);
    const tail = pick('threeHigh.tail', ['Keep 3-bets for premium hands and a few well-chosen bluffs.', 'Narrow the range a little and watch the 4-bets disappear.']);
    return fill(lead, { r: rate('threeHigh', m.t3 / m.t3o) }) + ' ' + body + ' ' + tail;
  });
  add('showdownLose', m => m.sd >= 5 && m.sdw / m.sd < 0.4 ? 3 + (0.5 - m.sdw / m.sd) * 10 : 0, m => {
    const lead = pick('showdownLose.lead', ['You won only {w} of {s} showdowns.', 'At showdown you were behind more often than ahead ({w} of {s}).', 'You reached showdown {s} times and won {w}.']);
    const body = pick('showdownLose.body', ['That means you are calling down with hands that are not good enough, so the last bet on the river is where your chips leak.', 'Showdowns are where weak calls get exposed; yours were exposed rather often.', 'Reaching the end of the hand and being beaten is the most expensive way to find out.']);
    const tail = pick('showdownLose.tail', ['Fold more rivers when someone fires a big bet.', 'Ask yourself what hands you actually beat.', 'Pay off less often when the board has gotten scary.']);
    return fill(lead, { w: m.sdw, s: m.sd }) + ' ' + body + ' ' + tail;
  });
  add('tilt', m => m.tilt ? 5 : 0, m => {
    const lead = pick('tilt.lead', ['After your biggest loss, your play changed.', 'Something happened after that big hand: you started playing differently.', 'The hand that cost you most seems to have stayed with you.']);
    const body = pick('tilt.body', ['You played about {a} of hands before it and {b} after, which is the classic shape of tilt.', 'Hands played went from {a} before to {b} after, the usual footprint of tilt.', 'Before it you played {a} of hands; afterwards {b}.']);
    const tail = pick('tilt.tail', ['Take a breath after a big loss and tighten up for the next ten hands.', 'The next hand does not know you lost the last one; play it fresh.', 'If you notice it happening, step away for a minute.']);
    return lead + ' ' + fill(body, { a: P(m.tilt.before) + '%', b: P(m.tilt.after) + '%' }) + ' ' + tail;
  });
  // positives
  const POS = [
    [m => m.sound >= 0.7 && m.graded >= 6, m => pick('pos.sound', [`Credit where it's due: ${P(m.sound)}% of your graded decisions were sound.`, `Your graded decisions came out ${P(m.sound)}% sound, which is a real strength.`, `${P(m.sound)}% of your graded calls and folds held up, which is better than the average player at this level.`])],
    [m => m.goodFold >= 2, m => pick('pos.fold', [`You made ${times(m.goodFold)} sharp folds, which is the cheapest way to win money.`, `${cap(times(m.goodFold))} you laid down a hand you should have laid down. That is real skill.`, `Folding well ${m.goodFold} times is how stacks survive.`])],
    [m => m.goodOpen >= 2, m => pick('pos.open', [`You opened with raises in good spots ${times(m.goodOpen)}, which is exactly how to start a hand.`, `${cap(times(m.goodOpen))} you raised first with a proper hand: textbook.`])],
    [m => m.best && m.best.net > 0, m => pick('pos.best', [`Your best hand won ${bbs(m.best.net, m.bb)}${m.best.hand ? ' with ' + m.best.hand.toLowerCase() : ''}. Do that more.`, `Highlight of the session: a win of ${bbs(m.best.net, m.bb)}${m.best.hand ? ' with ' + m.best.hand.toLowerCase() : ''}.`])]
  ];

  /* ---- how it ended ---- */
  function bustStory(m) {
    const h = m.last; if (!h) return '';
    const mine = h.mine || [], eq = h.eq, hand = h.hand ? h.hand.toLowerCase() : null;
    if (h.allIn && h.showdown && eq !== null && eq !== undefined) {
      const p = P(eq);
      if (eq >= 0.6) return fill(pick('bust.fav', ['You went all-in as a {p}% favourite and lost. That one is variance, not a mistake: the decision was good and the cards were rude.', 'Getting it in with about {p}% to win and losing is the sort of beat that happens roughly {o} times in ten. Not your fault.', 'You had about {p}% to win when the chips went in. It was the cards that went wrong, not you.']), { p, o: Math.round((1 - eq) * 10) });
      if (eq <= 0.35) return fill(pick('bust.dog', ['You put your stack in with only about {p}% to win. That is a decision, not a bad beat.', 'About {p}% to win when you called it all: the bust started with that decision, not the river.', 'With only {p}% equity, the all-in was a big gamble; it lost, as these tend to.']), { p });
      return fill(pick('bust.flip', ['It was close to a coin flip: roughly {p}% to win when you got it in. These are fine to play and fine to lose.', 'About {p}% to win at the moment the chips went in; a gamble that could have gone either way.']), { p });
    }
    if (h.allIn) return pick('bust.allin', ['You busted in an all-in, so the decision that mattered came right at the end.', 'The final hand was an all-in; look at what led up to it.']);
    if (h.net < 0) return pick('bust.plain', [`You busted by losing a pot worth ${bbs(h.net, m.bb)}${hand ? ' while holding ' + hand : ''}.`, `The last hand cost you ${bbs(h.net, m.bb)}, and that was the end.`, 'It was a gradual leak rather than one explosion, which is easier to fix.']);
    return '';
  }

  /* ---- closers and homework ---- */
  const CLOSE = ['Bust is not a verdict, only a data point. Go again.', 'The chips are gone; the information is yours for free.', 'Nobody remembers the session you busted. Come back and have a better one.', 'A rebuy is a fresh buy-in on the lesson.', 'Poker is a long game, and this was a short chapter.', 'The great players have all busted. Several of them did it on purpose.'];
  const SMALL = ['Small sample, so treat this as an early read.', 'Only a handful of hands so far, so take this with salt.', 'A short session: the picture will sharpen with more hands.'];

  /** m: metrics gathered by the panel */
  function build(m) {
    const style = classify(m), S = STYLES[style];
    const found = F.map(f => ({ id: f.id, sev: f.sev(m), text: f.text })).filter(f => f.sev > 0).sort((a, b) => b.sev - a.sev).slice(0, 3);
    const pos = POS.find(p => p[0](m));
    const lines = found.map(f => f.text(m));
    if (!lines.length) lines.push(pick('none', ['Nothing in your numbers stands out as a leak yet, which at this sample size is the nicest thing I can say.', 'No big leaks showed up. Keep playing and the picture will sharpen.']));
    return {
      style: S.name, twin: S.twin, hands: m.hands,
      headline: pick('head.' + style, S.head), blurb: pick('blurb.' + style, S.blurb),
      twinLine: pick('twin', [`You resemble ${S.twin} at the table.`, `Style twin: ${S.twin}.`, `Closest to ${S.twin} among today's opponents.`, `${S.twin} would nod at your style.`]),
      findings: lines, positive: pos ? pos[1](m) : '', story: bustStory(m), small: m.hands < 25 ? pick('small', SMALL) : '', closer: pick('close', CLOSE)
    };
  }

  /** HTML for the Busted dialog / Session report */
  function html(rep) {
    const li = a => a.map(t => `<li>${t}</li>`).join('');
    return `<div class="crit"><div class="crit-h"><b>${rep.style}</b><span>${rep.twinLine}</span></div><p class="crit-q">${rep.headline}</p><p>${rep.blurb}</p>${rep.story ? `<p class="crit-s">${rep.story}</p>` : ''}
      <ul>${li(rep.findings)}</ul>${rep.positive ? `<p class="crit-p">👍 ${rep.positive}</p>` : ''}<p class="mut">${rep.small ? rep.small + ' ' : ''}${rep.closer}</p></div>`;
  }
  PM.critique = { build, html, classify, STYLES, _pick: pick, _reset() { mem = {}; saveMem(); } };
})(typeof window !== 'undefined' ? window : globalThis);
