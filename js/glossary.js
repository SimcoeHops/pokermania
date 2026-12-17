/* Poker glossary: hover (desktop) / long-press or tap (mobile) explanations for any element with data-g="key". */
(function (root) {
  'use strict';
  const PM = root.PM;
  const D = {}; // key -> [title, text, group, example?]
  const add = (group, items) => Object.entries(items).forEach(([k, v]) => D[k] = [v[0], v[1], group, v[2]]);

  add('Table & basics', {
    nlh: ["No-Limit Hold'em", "The most common poker game. Everyone gets 2 private cards (hole cards); 5 shared cards come face-up in the middle. Make the best 5-card hand from any 7. “No-limit” means you can bet any amount up to your whole stack at any time.", '$1/$2 means the small blind is $1 and the big blind is $2.'],
    blinds: ['Blinds', "Forced bets posted by the two players left of the dealer button before cards are dealt. They create something to win. Small blind (SB) is half the big blind (BB).", ''],
    sb: ['Small blind (SB)', "The player left of the button posts half a big blind before the deal. Acts first after the flop, so it's a difficult seat.", ''],
    bb: ['Big blind (BB)', "Posts the full forced bet. Gets the last say preflop (the “option”) if nobody raises. Also the unit poker players measure money in: “100 bb” = 100 big blinds.", ''],
    button: ['Dealer button', "A “BTN” tag (or, on wider screens, a white “D” disc) marks the nominal dealer. It moves one seat clockwise each hand. The player on it acts last after the flop, the best seat in poker.", ''],
    stack: ['Stack', "The chips you have in front of you. Most players think about it in big blinds (bb): $200 at $1/$2 is 100 bb.", ''],
    pot: ['Pot', "All the chips bet so far this hand. The winner of the showdown takes it.", ''],
    handno: ['Hand number', 'How many hands have been dealt this session.', ''],
    board: ['Board', 'The shared community cards in the middle of the table.', ''],
    holecards: ['Hole cards', 'Your two private cards. Only you see them until showdown.', ''],
    flop: ['Flop / Turn / River', "The flop is the first 3 shared cards, the turn is the 4th, and the river is the 5th and last. There is a betting round after each.", ''],
    showdown: ['Showdown', "When betting is over and players still in the hand turn their cards over. The best 5-card hand wins.", ''],
    burn: ['Burn card', "The dealer discards the top card face-down before each street to prevent cheating. Nobody sees it.", ''],
    sidepot: ['Side pot', "When a player is all-in for less than the others, a separate pot is built from the extra chips the other players keep betting. The short stack can only win the main pot.", ''],
    chop: ['Chop / split pot', "When two players have exactly equal hands, they share the pot.", ''],
    muck: ['Muck', 'To discard your hand face-down without showing it.', ''],
    tilt: ['Tilt', "Playing worse because you're upset (usually after a bad beat). Some opponents here tilt too, so look out for wild play after they lose a big pot.", ''],
    nuts: ['The nuts', 'The best possible hand given the board right now. Nobody could have better.', ''],
    stakes: ['Stakes', "$1/$2 means blinds of $1 and $2. Typical Vegas buy-in is $100–$300.", ''],
  });
  add('Actions', {
    fold: ['Fold', "Give up your hand and the chips you've already put in. You're out until the next hand. Use it when your chances don't justify the price.", ''],
    check: ['Check', "Pass the action without betting. Only possible when nobody has bet in front of you.", ''],
    call: ['Call', "Match the current bet to stay in the hand.", ''],
    raise: ['Raise', "Increase the bet. Others must call the new amount, raise again, or fold. The minimum raise is at least the size of the previous bet/raise.", ''],
    bet: ['Bet', "Put chips in first on a street (when no one has bet yet).", ''],
    allin: ['All-in', "Bet every chip you have. You can't be forced to fold, and you can only win as much from each opponent as you put in.", ''],
    minraise: ['Min-raise', "The smallest raise allowed.", ''],
    potbet: ['Pot-sized bets', "Quick bet sizes as a fraction of what's in the pot: ½ pot, ¾ pot, or full pot. Bigger bets put more pressure on opponents and charge draws more.", ''],
    openraise: ['Open-raise', "Being the first to raise preflop. Usually about 2.5–3 big blinds. Limping (just calling the big blind) is generally weaker.", ''],
    limp: ['Limp', "Just calling the big blind preflop instead of raising. Common with weak players and usually a mistake.", ''],
    '3bet': ['3-bet', "The third bet in a preflop sequence: blind = 1st bet, a raise = 2nd, a re-raise = 3rd. Shows a very strong hand, or a bluff.", 'Player A raises to $6. You re-raise to $18: that is a 3-bet.'],
    '4bet': ['4-bet', "A re-raise of a 3-bet. Usually the very best hands (AA, KK, AK).", ''],
    cbet: ['C-bet (continuation bet)', "A bet on the flop by the player who raised before the flop, whether or not the flop helped them.", ''],
    bluff: ['Bluff', "Betting with a weak hand to make better hands fold.", ''],
    semibluff: ['Semi-bluff', "A bet or raise with a hand that's probably behind but can improve to the best hand (like a flush draw). You win if they fold, and still have outs if they call.", ''],
    value: ['Value bet', "Betting a strong hand to get paid by worse hands.", ''],
    slowplay: ['Slow-play', "Playing a very strong hand passively (checking or just calling) to trap opponents into betting or to keep them in.", ''],
    position: ['Position', "Where you sit relative to the button. Acting later (“in position”) is a big advantage because you see what everyone else does first.", ''],
    impliedodds: ['Implied odds', "Extra money you expect to win on later streets if you hit your draw. Makes some calls profitable even when pot odds alone aren't enough.", ''],
    protection: ['Protection bet', "Betting a good-but-vulnerable hand so draws have to pay to see the next card.", ''],
    stab: ['Stab', "A bet at the pot when everyone checked, hoping to win it uncontested.", ''],
    coach: ['Coach', "The advice box compares your equity to what you need to call (pot odds) and to a guess of your opponents' ranges. It's a study aid, not a perfect solver.", ''],
  });
  add('Hands', {
    suited: ['Suited (s)', "Both hole cards are the same suit, for example A♠K♠ is “AKs”. Suited hands can make flushes, so they're worth a bit more than offsuit.", ''],
    offsuit: ['Offsuit (o)', "Hole cards of different suits. “AQo” = Ace + Queen of different suits.", ''],
    pair: ['Pocket pair', "Two hole cards of the same rank, like “KK” (pocket kings). A pair in the hole is strong because you start with a made hand.", ''],
    broadway: ['Broadway', "The five highest ranks: T-J-Q-K-A. Ten-to-Ace is also the highest possible straight.", ''],
    connectors: ['Connectors', "Two cards with consecutive ranks, like 8-9. Good for making straights.", ''],
    kicker: ['Kicker', "Your highest side card that doesn't make a pair. Breaks ties: A-K vs A-Q on an Ace-high board, the King kicker wins.", ''],
    draw: ['Draw', "A hand that needs one more card to become strong (flush draw, straight draw).", ''],
    flushdraw: ['Flush draw', "4 cards of one suit; one more makes a flush. 9 outs.", ''],
    oesd: ['Open-ended straight draw', "Four cards in a row that can be completed at either end, 8 outs.", ''],
    gutshot: ['Gutshot', "A straight draw missing one card in the middle, 4 outs.", ''],
    overcards: ['Overcards', "Hole cards higher than every card on the board.", ''],
    set: ['Set vs trips', "Three of a kind using a pocket pair + one board card is a set (disguised, very strong). Using one hole card + two board cards is trips.", ''],
    toppair: ['Top pair', "Pairing the highest card on the board.", ''],
    'cat:0': ['High Card', 'No pair or better; you play your highest cards. Rank 9 of 9.', 'A K 9 6 2 = Ace-high.'],
    'cat:1': ['Pair', 'Two cards of the same rank. Rank 8 of 9.', ''],
    'cat:2': ['Two Pair', 'Two different pairs. Rank 7 of 9.', ''],
    'cat:3': ['Three of a Kind', 'Three cards of the same rank. Rank 6 of 9.', ''],
    'cat:4': ['Straight', 'Five cards in a row, mixed suits. Ace can be high or low. Rank 5 of 9.', '5-6-7-8-9'],
    'cat:5': ['Flush', 'Any five cards of the same suit. Rank 4 of 9.', ''],
    'cat:6': ['Full House', 'Three of one rank + a pair of another. Rank 3 of 9.', ''],
    'cat:7': ['Four of a Kind', 'Four cards of the same rank. Rank 2 of 9.', ''],
    'cat:8': ['Straight Flush', 'Five in a row, all the same suit. The Royal Flush (T-J-Q-K-A suited) is the best hand. Rank 1 of 9.', ''],
  });
  add('Odds & math', {
    equity: ['Equity', "Your share of the pot if the hand were played out to the end many times. 40% equity means you win (or tie) about 4 times out of 10.", ''],
    vsrandom: ['Equity vs random hands', "How often you win if opponents held random cards. A baseline for hand strength.", ''],
    range: ['Range', "The set of hands an opponent could have given how they played. When someone bets big, their range shrinks toward strong hands. “vs likely range” is a more realistic equity.", ''],
    outs: ['Outs', "Unseen cards that would improve your hand. 9 outs to a flush = 9 of the remaining cards help.", ''],
    rule24: ['Rule of 2 and 4', "Shortcut: multiply outs by 4 on the flop (two cards to come) or by 2 on the turn to estimate your chance of hitting.", '9 outs on the flop ≈ 36% by the river.'],
    potodds: ['Pot odds', "The price of a call compared with the pot. If you must call $10 to win $30, you're getting 3:1, so you need to win more than 25% of the time.", ''],
    needed: ['Equity needed', "The minimum chance of winning that makes a call break even: call ÷ (pot + call).", ''],
    ev: ['Expected value (EV)', "The average profit or loss of a decision if you could repeat it forever. + means it makes money long-term.", ''],
    exact: ['Exact', "Every possible runout and opponent hand was counted, so the percentage is mathematically exact.", ''],
    montecarlo: ['Monte-Carlo (MC)', "Thousands of random simulated runouts. The simulation error is small (about ±1%), but it is only as good as the assumed opponent hands, which is the bigger uncertainty. Used when exact counting would be too slow.", ''],
    finalodds: ['Final hand odds', "The chance your best 7-card hand ends up as each hand type by the river. Same idea as a video-poker odds table.", ''],
    toppct: ['Top X% of starting hands', "How your two cards rank among all possible starting hands. “Top 5%” is premium.", ''],
    rank169: ['Rank of 169', "There are 169 distinct starting hands (ignoring exact suits). #1 = pocket aces.", ''],
    ahead: ['Currently ahead of', "Of all possible two-card hands an opponent could hold with the current board, this is the share you beat right now. It's your strength today, not your chance by the river.", ''],
    unseen: ['Unseen cards', "Cards you can't see: the rest of the deck plus opponents' hands and burn cards. For you they are all equally unknown.", ''],
  });
  add('Stats', {
    vpip: ['VPIP', "Voluntarily Put $ In Pot: % of hands a player chooses to enter. ~20–27% is solid at 6-max; 50%+ is a very loose player.", ''],
    pfr: ['PFR', "Preflop Raise %: how often they raise before the flop. A big gap between VPIP and PFR = passive player.", ''],
    af: ['Aggression factor (AF)', "Bets and raises divided by calls. Above 2 = aggressive; below 1 = passive.", ''],
    bb100: ['bb/100', "Big blinds won per 100 hands, the standard way to measure win rate. +5 bb/100 is a good winner.", ''],
    hud: ['HUD', "Heads-up display: tracking software online players use to see opponents' stats. Real casinos have none, so it's study-only here.", ''],
    chi2: ['χ² shuffle test', "A statistical test that checks if card frequencies look uniform. A fair shuffle gives p-values spread between 0 and 1.", ''],
    wtsd: ['WTSD', 'Went To ShowDown: how often a player who saw the flop goes all the way.', ''],
  });
  add('Positions', {
    'pos:BTN': ['Button (BTN)', "The dealer seat: acts last after the flop. The most profitable position; play lots of hands here.", ''],
    'pos:SB': ['Small blind (SB)', "Posted half a big blind. Acts first after the flop: hard position.", ''],
    'pos:BB': ['Big blind (BB)', "Posted the full blind; gets a discount to call, acts last preflop.", ''],
    'pos:UTG': ['Under the gun (UTG)', "First to act preflop: the toughest seat. Play only strong hands.", ''],
    'pos:UTG+1': ['UTG+1', "Second to act preflop. Still early position.", ''],
    'pos:UTG+2': ['UTG+2', "Third to act preflop. Still early position.", ''],
    'pos:MP': ['Middle position (MP)', "In the middle of the pack. A bit wider than early position.", ''],
    'pos:LJ': ['Lojack (LJ)', "Two seats before the button. Starting to be late-ish.", ''],
    'pos:HJ': ['Hijack (HJ)', "Two to the right of the button. Late position, opens a wider range.", ''],
    'pos:CO': ['Cutoff (CO)', "Seat right before the button. Second-best position.", ''],
  });

  const NAMES = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: 'Ten', 9: 'Nine', 8: 'Eight', 7: 'Seven', 6: 'Six', 5: 'Five', 4: 'Four', 3: 'Three', 2: 'Two' };
  const PL = { A: 'Aces', K: 'Kings', Q: 'Queens', J: 'Jacks', T: 'Tens', 9: 'Nines', 8: 'Eights', 7: 'Sevens', 6: 'Sixes', 5: 'Fives', 4: 'Fours', 3: 'Threes', 2: 'Twos' };
  function lookup(key) {
    if (D[key]) return { title: D[key][0], text: D[key][1], example: D[key][3] };
    if (key.startsWith('hand:')) {
      const c = key.slice(5), a = c[0], b = c[1], k = c[2]; const pre = PM.PREFLOP && PM.PREFLOP[c];
      let t, text;
      if (!k) { t = `${c} — pocket ${PL[a]}`; text = `A pocket pair: both hole cards are ${PL[a]}.`; }
      else { t = `${c} — ${NAMES[a]}-${NAMES[b]} ${k === 's' ? 'suited' : 'offsuit'}`; text = `${NAMES[a]} and ${NAMES[b]} ${k === 's' ? 'of the same suit. Suited hands can also make flushes, so they are stronger than the offsuit version.' : 'of different suits. “o” = offsuit. The suited version (' + c.slice(0, 2) + 's) is a bit stronger because it can make flushes.'}`; }
      if (pre) text += ` Among the 169 starting hands it ranks #${pre.rank + 1}: top ${(pre.pct * 100).toFixed(1)}%. (Heads-up all-in equity vs a random hand: ${(pre.eq * 100).toFixed(0)}%.)`;
      return { title: t, text, example: 'Notation: letters are ranks (A K Q J T=10 … 2); s = suited, o = offsuit, no letter = pair.' };
    }
    return null;
  }
  const g = (k, t) => `<span class="gl" data-g="${k}" tabindex="0">${t}</span>`;
  // auto-link terms inside advice text
  const AUTO = [['semi-bluff', 'semibluff'], ['implied odds', 'impliedodds'], ['pot odds', 'potodds'], ['3-bet', '3bet'], ['4-bet', '4bet'], ['value', 'value'], ['equity', 'equity'], ['outs', 'outs'], ['kicker', 'kicker'], ['range', 'range'], ['limping', 'limp'], ['position', 'position'], ['draws', 'draw'], ['draw', 'draw'], ['bluff', 'bluff'], ['all-in', 'allin'], ['big blind', 'bb'], ['probe bet', 'bet'], ['protection', 'protection'], ['EV', 'ev']];
  const re = new RegExp('(^|[^\\w-])(' + AUTO.map(a => a[0].replace(/[-]/g, '\\-')).join('|') + ')(?![\\w-])', 'gi'); /* no lookbehind: it throws on Safari < 16.4 */ const map = Object.fromEntries(AUTO.map(a => [a[0].toLowerCase(), a[1]]));
  const link = html => html.split(/(<[^>]+>)/).map(seg => seg.startsWith('<') ? seg : seg.replace(re, (m, pre, w) => pre + g(map[w.toLowerCase()], w))).join('');

  /* ---------- tooltip behaviour ---------- */
  let tip, cur = null, timer = 0, hide = 0, suppress = 0;
  function ensure() { if (tip) return; tip = document.createElement('div'); tip.id = 'gtip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
  function show(el, sticky) {
    const k = el.dataset.g; const e = k && lookup(k); if (!e) return; ensure(); cur = el; clearTimeout(hide);
    tip.innerHTML = `<b>${e.title}</b><p>${e.text}</p>${e.example ? `<i>${e.example}</i>` : ''}${sticky ? '<small>tap anywhere to close</small>' : ''}`;
    tip.classList.add('on'); const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight, vw = innerWidth, vh = innerHeight;
    let x = Math.min(vw - tw - 8, Math.max(8, r.left + r.width / 2 - tw / 2)); let y = r.top - th - 10; if (y < 8) y = Math.min(vh - th - 8, r.bottom + 10);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    if (sticky) hide = setTimeout(close, 9000);
  }
  function close() { if (tip) tip.classList.remove('on'); cur = null; }
  const target = e => e.target.closest && e.target.closest('[data-g]');
  function init() {
    const coarse = matchMedia('(pointer:coarse)');
    document.addEventListener('mouseover', e => { if (coarse.matches) return; const t = target(e); if (t && t !== cur) { clearTimeout(timer); timer = setTimeout(() => show(t), 280); } });
    document.addEventListener('mouseout', e => { const t = target(e); if (t) { clearTimeout(timer); if (!e.relatedTarget || !t.contains(e.relatedTarget)) close(); } });
    document.addEventListener('focusin', e => { const t = target(e); if (t && !coarse.matches) show(t); }); document.addEventListener('focusout', close);
    // touch: long-press anything; plain tap on non-buttons
    let sx = 0, sy = 0, lp = 0;
    document.addEventListener('touchstart', e => {
      const t = target(e); if (tip && tip.classList.contains('on') && !(t && t === cur)) close(); if (!t) return; const p = e.touches[0]; sx = p.clientX; sy = p.clientY;
      clearTimeout(lp); lp = setTimeout(() => { suppress = Date.now() + 700; if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) { } show(t, true); }, 480);
    }, { passive: true });
    const cancel = () => clearTimeout(lp);
    document.addEventListener('touchmove', e => { const p = e.touches[0]; if (Math.abs(p.clientX - sx) + Math.abs(p.clientY - sy) > 10) cancel(); }, { passive: true });
    document.addEventListener('touchend', cancel); document.addEventListener('touchcancel', cancel);
    document.addEventListener('click', e => {
      if (Date.now() < suppress) { e.stopPropagation(); e.preventDefault(); return; }
      const t = target(e); if (coarse.matches && t && t.classList.contains('gl') && !t.closest('button')) { show(t, true); e.stopPropagation(); }
    }, true);
    document.addEventListener('contextmenu', e => { if (target(e)) e.preventDefault(); });
    document.addEventListener('scroll', close, true); document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    document.addEventListener('touchstart', e => { if (tip && tip.classList.contains('on') && !target(e)) close(); }, { passive: true });
  }
  function listAll() { const groups = {}; Object.keys(D).forEach(k => { if (k.startsWith('cat:') && false) return; (groups[D[k][2]] = groups[D[k][2]] || []).push([k, D[k]]); }); return groups; }
  PM.gloss = { g, link, lookup, init, listAll, show, close };
})(window);
