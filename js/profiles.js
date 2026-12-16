/* Persona profile cards: a cringe-worthy bio always, plus a dry-witted "how they play" explainer when profiles are enabled. */
(function (root) {
  'use strict';
  const PM = root.PM;
  // cringe: always shown (adult humor). play: only when "reveal play styles" is on.
  const BIO = {
    marty: { cringe: ['Retired after 38 years of selling gutters. Has never once been on the roof, yet speaks of it like a war.', 'Shows every dealer a photo of “his girl.” It is a Labrador. He is right to be proud.'],
      play: 'Plays roughly every hand, folds roughly never, and treats a pair of fours like a signed contract. Easy to read, hard to scare. Value-bet him until he stops answering, then keep going.' },
    dolores: { cringe: ['Hasn’t been surprised since 1994, and that was the hip replacement.', 'Her last words to her ex-husband were “you’re calling with THAT?” He did. He was wrong. She still brings it up.'],
      play: 'Folds nearly everything, then ships a big bet with a hand that has a deed to a house on it. If Dolores wakes up, run. If she checks, steal everything she owns.' },
    vinny: { cringe: ['Has been “between jobs” since the Obama administration and “between wives” since Tuesday.', 'Calls himself a high-roller. His stack disagrees; so does the 7-Eleven he owes.'],
      play: 'Raises anything with a pulse, bets like the pot is on fire, and tilts when beaten. The trick is patience: let him bluff into you and be a hero. Pray he doesn’t hit the miracle river, which he will.' },
    sam: { cringe: ['Dresses like a man who owns a boat he’s never taken out. Does own a boat. Hasn’t.', 'Thinks “solid” is a personality. Everyone at his office agrees, and none of them were asked.'],
      play: 'Tight, aggressive, positionally competent. Boring on purpose. He folds to heat, bets for value, and will cheerfully take your lunch money if you give him the chance.' },
    kaito: { cringe: ['Hasn’t blinked since 2019. Speaks four languages and uses none of them to make friends.', 'Lives off poker and ramen. The ramen is nicer to him.'],
      play: 'Loose, aggressive, adaptive, and annoyingly good. He’ll bluff the river when you look weak and fold when you don’t. Treat him as a mirror: stop looking weak, and he stops looking like a genius.' },
    gus: { cringe: ['Has outlived two casinos, three wives, and one pair of kidneys. Complains about all of them equally.', 'Takes so long to act that dealers have been promoted in the interim.'],
      play: 'Limps with pairs, slow-plays monsters, acts like he’s thinking while he is clearly asleep. If Gus suddenly wakes up and raises, believe him: he has been planning this since lunch.' },
    priya: { cringe: ['Her pre-nup has a section on bet sizing. Her dating profile has a range chart.', 'Uses the word “equilibrium” in conversation. Her sister has asked her to stop.'],
      play: 'Mixes her plays like a bartender with a grudge. Sizes with purpose, bluffs at the right frequency, and gets paid when she’s strong. Don’t try to read her; try to play better. Good luck.' },
    chad: { cringe: ['Owns three hoodies and a podcast. Has never finished either one, and the podcast has two listeners (both bots).', 'Says “let’s gooo” after winning a $9 pot. Says it quieter after losing a $400 one.'],
      play: 'Fast, aggressive, and fragile. One bad beat and he starts shoving with the confidence of a man who just discovered crypto. Sit on his left and let him do the hard work of lighting his own stack on fire.' },
    linda: { cringe: ['Here for the free drinks, stayed for the people-watching, will leave with a story about a man named “Dale.”', 'Asked if the cards were “organic.” The dealer is still deciding.'],
      play: 'Limps, min-raises, and falls in love with any draw like it’s a coworker she shouldn’t. Calls too much and bets too little. Bet your good hands and enjoy your good fortune.' },
    hank: { cringe: ['Has said “back in my day” 14 times tonight. His day, per the receipts, was a Tuesday.', 'Wears a belt buckle the size of a hubcap. It is, in fact, a hubcap.'],
      play: 'Tight before the flop, stubborn after it. Hank would rather be wrong with top pair than right with a fold, and he never admits which. Bluff him rarely; bet him thinly for value; keep a straight face while he sighs.' },
    mei: { cringe: ['Has a spreadsheet for her spreadsheets. Her therapist has a spreadsheet for her.', 'Bakes sourdough on weekends and sourly judges everyone else’s on weekdays.'],
      play: 'Notices your patterns and punishes them. Plays tight, thoughtful poker and adjusts quickly if you do the same thing twice. Vary your lines or become a data point in her notebook.' },
    rex: { cringe: ['Calls himself “a self-made man” with a straight face and a very specific trust fund.', 'Tips the dealer in chips he borrowed from the dealer.'],
      play: 'Big stack, bigger ego. He bullies with raises, calls too wide when pushed back, and treats pot odds like a suggestion from his accountant. Punish him with strong hands and let him pay for the speech.' },
    ana: { cringe: ['Her Instagram bio says “catch me at the tables.” Her bank says “catch her at the ATM.”', 'Has been described as “fun at parties” by exactly one ex and “a lot” by the other seven.'],
      play: 'Calls the flop, bets the turn, steals when you show weakness. Aggro floater energy: she’ll rep a hand she doesn’t have until you prove she doesn’t have it. Fight back with a check-raise and watch the confidence wobble.' },
    tony: { cringe: ['Former pit boss who “reads people like menus.” Last night he ordered the wrong one.', 'Says “I’ve seen it all” every ten minutes, usually right before seeing something new.'],
      play: 'Thinks he can read you, can’t, and bets accordingly. Mid-tight with a steady stream of narration. Take advantage of his overconfidence: let him talk himself into calling with the second-best hand.' },
    brenda: { cringe: ['Bachelorette sash still on, bachelorette still unclear. Keeps saying the bride is “SO lucky tonight.” The bride is at craps. Brenda is holding her chips.', 'Cheered for a hand she folded. Cheered louder for the one she won, which she also didn’t know she was in.'],
      play: 'Plays almost every hand, calls almost every bet, and is here for the vibes. Don’t bluff her; she won’t go anywhere. Bet big when you’re strong and let her ruin her own night.' },
    feelgood: { cringe: ['A dentist who’s “just here to relax,” which explains the white-knuckle grip on his drink.', 'Apologizes before every bluff, which is the most honest tell in Nevada.'],
      play: 'Wild, aggressive, and sorry about it. He bluffs too much, folds too little, and says “sorry” a lot. Catch him with a decent hand and watch him pay with remorse.' },
    colonel: { cringe: ['Fought in zero wars. Still holds himself like the 5th Infantry owes him a favor.', 'Introduced himself as “Colonel.” Last name “Colonel.” First name, apparently, “The.”'],
      play: 'Tight, patient, and deliberate. When The Colonel finally bets big, believe him: his bluffs are as rare as his sense of humor. Don’t pay him off; pay him respect from a distance.' },
    skeet: { cringe: ['Drove nine hours for “a good feeling.” The good feeling ran out around Laramie. The beef jerky did not.', 'Owns a lucky boot. Has never once won in the boot, but he keeps it for the memories.'],
      play: 'Plays hunches, shoves often, never lays down a draw. A gambler in the purest, financially disastrous sense. Wait for a real hand and let his “vibes” do the rest.' },
    lou: { cringe: ['Won’t sit anywhere but seat 4, wears one lucky sock, and has been wrong about both for 40 years.', 'Rubs the felt before every hand like it owes him an apology. It does not.'],
      play: 'Calls far too much, believes in luck over math, and defends it with stories from 1987. A loyal customer of the casino. Value-bet him until the superstition runs out of material.' },
    xander: { cringe: ['Has “cofounder” on three different LinkedIn profiles, two of which are the same startup.', 'Says “this is a long-term hold” about everything, including his poker hands, which he’s calling.'],
      play: 'Three-bets light, fires every street, hates to fold because “conviction.” Overconfident and aggressive. Let him bluff and keep a call in your pocket for the river.' },
    zora: { cringe: ['Claims to see your cards. Has told four people their cards are “a message from the ancestors.” Those people were all holding queens.', 'Charges $20 for a reading. Plays for free. Both are bad business.'],
      play: 'Calls down with anything and trusts the universe more than the pot odds. A pure station with a flair for dramatics. Bet your good hands, fold your bluffs, and ignore the crystals.' },
    kevin: { cringe: ['Vacation dad: sunscreen on the nose, fanny pack on the hip, regret on the soul.', 'Says “I’m just gonna sneak a quick hand in” every hour while his family wanders the casino looking for him.'],
      play: 'Limps, calls, rarely raises, and folds under real pressure like a man who needs to get back to his hotel. Value-bet thin and steal when he’s scared.' },
    gloria: { cringe: ['Retired showgirl who is “80 and proud.” Has been proud since the Reagan administration.', 'Winks at the dealer. Winks at the pit boss. Winks at you. You’ve already lost the hand.'],
      play: 'Looks sweet, plays sharp. Loves a slow-play and has the patience of a woman who’s outlasted three husbands. Respect her bets or enjoy the education.' },
    plum: { cringe: ['Professor of something “theoretical.” Cites studies at the table. Nobody has ever verified them.', 'Takes four minutes to fold and six to explain why. His students are still waiting for office hours.'],
      play: 'Disciplined, mathematical, and glacially slow. Plays tight, bets for sound reasons, and will explain them afterward whether or not you asked. Beat him on position and patience.' }
  };
  const FALLBACK = { cringe: ['A person. At a table. Making choices.'], play: 'Plays poker, probably. Details forthcoming.' };
  function bio(id) { return BIO[id] || (PM.cast && PM.cast.BIO[id]) || FALLBACK; }
  const bar = (label, v) => `<div class="pf-bar"><span>${label}</span><i><b style="width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%"></b></i></div>`;
  const EMPTY = [['Currently unoccupied. The chair has no opinions, no tells and, frankly, no stack.', 'Still warm from the last person. Or maybe that is just the casino air conditioning working in reverse.'],
    ['A fine seat. Great lumbar support, zero bluffing, and it has never once slow-rolled anyone.', 'Statistically the most disciplined player at the table: it folds every single hand.'],
    ['Nobody here but us chairs. It is playing a very tight, very patient game.', 'Its VPIP is a perfect zero, and it still has a better win rate than your cousin.'],
    ['This seat is reserved for a future legend. Or a past mistake. Hard to tell.', 'It has seen things: spilled drinks, bad beats, one tragic hat. It says nothing.'],
    ['Empty, like the sandwich tray at 2 a.m. Come back with chips.', 'Has no cards, no tells, and no idea what a flush is. Honestly, relatable.'],
    ["It is a chair. You have examined it closely, and you are now a person who has examined a chair closely.", "It does not appear to be going anywhere. In this casino, that makes it a rare find."],
    ["The seat is empty. Its stack is empty. Its dreams are, mercifully, also empty.", "It occupies exactly the room it deserves."],
    ["You look at the chair. The chair does not look back. This is the most honest relationship you will have all night.", "It never bluffs. It also never calls. Nobody has ever been this consistent."],
    ["A chair of modest ambition. It has set no goals, tracked no metrics and has no five-year plan.", "You find this oddly inspiring, and then you check your own stack."],
    ["There is a faint outline in the cushion where a hopeful person used to sit.", "Hope, as you can see, did not survive the third orbit."],
    ["This chair has been vacated by a person with excellent reasons and no forwarding address.", "The reasons are mostly on the felt, face down, in the muck."],
    ["You poke the chair. Nothing happens. You feel strangely judged by the nothing.", "Consider the possibility that you are the one being observed."],
    ["It is a good seat. Close to the action, far from the consequences.", "Most players only manage one of those."],
    ["The chair is available for immediate occupancy. No references required, which explains the clientele.", "Bring chips. Dignity is optional and not accepted as currency."],
    ["Seat vacant. Last occupant reported feeling 'due', then felt a different way, then left.", "Statisticians have no comment. Statisticians are also gone."],
    ["Somewhere behind you, a cocktail waitress wonders whether this chair wants a drink.", "It does not. It has never tilted, and it intends to keep it that way."],
    ["The chair has seen things. A bad beat, a slow roll, and one gentleman who proposed to his own pocket aces.", "It has chosen to stay silent. The rest of us should be so lucky."],
    ["You are looking at the only player at the table who has never complained about the deck.", "It is also the only one who has never touched it."],
    ["An empty chair: nature's way of saying someone else's bankroll had a rough evening.", "Yours is next. Not tonight, probably. Look at the chair again, though."],
    ["This seat has a lovely view of the dealer, the pot and the exit. All three get used.", "The exit most of all."],
    ["It is rumored that if you sit here with a pair of sevens, the universe reconsiders.", "The universe has been unavailable for comment since 1998."],
    ["Vacated moments ago. The seat is still warm, which is mostly the lamp.", "Do not read anything into the lamp."],
    ["There is no one in this chair, but the legend of the player who sat here grows by the minute.", "By morning he will have been a champion. In truth he left holding queens and a coupon."],
    ["The chair is occupied by an unmistakable absence of problems.", "Do not sit down. Everything you touch becomes a problem."],
    ["You consider sitting in the chair. The chair considers its warranty.", "Both of you decide to wait and see how the rest of the hand goes."],
    ["It is a beautifully upholstered nothing.", "Frankly, it holds up better under pressure than most of your opponents."],
    ["An empty seat. The mathematical equivalent of a player who has folded forever.", "Sound strategy, actually. Nobody has ever beaten it heads-up."],
    ["It is not clear who used to sit here, and the chair is not saying.", "It has a code of honor, and a cushion, and nothing else to offer you."],
    ["A seat with no history, no opinion and no stack. In poker, this is called a tight player.", "In life, it is called a chair."],
    ["Press any key to continue, or sit down and press your luck.", "The chair recommends the first option, and will not be taking questions."]];
  const ghost = '<svg viewBox="0 0 100 100" aria-hidden="true" style="width:100%;height:100%"><rect width="100" height="100" fill="#14241c"/><circle cx="50" cy="38" r="17" fill="#2a3d33"/><path d="M16 96c2-24 16-36 34-36s32 12 34 36z" fill="#2a3d33"/><text x="50" y="30" font-size="14" fill="#6f8a7c" text-anchor="middle" font-family="Inter,sans-serif">?</text></svg>';
  function emptyHtml() {
    const e = EMPTY[Math.floor(Math.random() * EMPTY.length)];
    return `<div class="pf"><div class="pf-top"><div class="pf-av">${ghost}</div><div><h2>Empty seat</h2><div class="pf-sub">Nobody home</div></div></div><div class="pf-cringe">${e.map(l => `<p>${l}</p>`).join('')}</div></div>`;
  }
  function html(persona, showPlay) {
    if (persona && persona.empty) return emptyHtml();
    const b = bio(persona.id), p = persona;
    const img = p.img ? `<img src="${p.img}" alt="" draggable="false">` : '';
    let h = `<div class="pf"><div class="pf-top"><div class="pf-av">${img}</div><div><h2>${p.name}</h2><div class="pf-sub">${p.age} · ${p.from}</div><span class="pf-tier t-${(p.tier || '').toLowerCase()}">${p.tier}</span></div></div>`;
    h += `<div class="pf-cringe">${b.cringe.map(l => `<p>${l}</p>`).join('')}</div>`;
    if (showPlay) {
      h += `<div class="pf-play"><h4>${p.style}</h4><p>${b.play}</p>` +
        bar('Looseness', (p.loose || 1) / 2) + bar('Aggression', p.aggr) + bar('Bluffing', p.bluff) + bar('Stubbornness', p.station) + bar('Skill', p.skill) + `</div>`;
    } else {
      h += `<div class="pf-play off"><p>Turn on <b>Show opponent play styles</b> in Settings to see how this one actually plays (and how to exploit it).</p></div>`;
    }
    return h + '</div>';
  }
  PM.profiles = { bio, html };
})(window);
