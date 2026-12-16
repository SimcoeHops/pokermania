/* Coach rules: small, pure helpers the advice and grading code share.
   Kept separate from panel.js so the rules can be unit-tested without a DOM. */
(function (root) {
  const PM = root.PM, E = PM.eval;

  /* how strong is the hand YOU hold, ignoring what the board makes on its own?
       'nothing'   : high card, or a pair/two pair that sits entirely on the board
       'one-pair'  : a pair that uses at least one of your cards
       'two-pair+' : two pair or better that uses your cards */
  function boardCat(board) { return PM.odds.boardCat(board); }
  function madeTier(hole, board) {
    if (!hole || hole.length < 2) return 'nothing';
    if (!board || board.length < 3) return (hole[0] >> 2) === (hole[1] >> 2) ? 'one-pair' : 'nothing';
    const s = E.evalCards(hole.concat(board)), cat = s >> 20, bc = boardCat(board);
    if (cat > bc) return cat === 1 ? 'one-pair' : 'two-pair+';
    // same category as the board alone: it only counts if your cards make it better
    if (cat === 2) {   // two pair on both sides: it is yours unless BOTH of your pairs are pairs the board already has (a pocket pair under the board's two pairs, or kickers only, plays the board)
      const cnt = {}; board.forEach(c => { cnt[c >> 2] = (cnt[c >> 2] || 0) + 1; });
      return (cnt[(s >> 16) & 15] >= 2 && cnt[(s >> 12) & 15] >= 2) ? 'nothing' : 'two-pair+';
    }
    if (cat >= 4 && board.length === 5 && s > E.evalCards(board, 5)) return 'two-pair+';
    return 'nothing';
  }

  /* is the pair you hold the top pair (or an overpair)? */
  function topPair(hole, board) {
    if (madeTier(hole, board) !== 'one-pair') return false;
    const top = Math.max.apply(null, board.map(c => c >> 2)), r0 = hole[0] >> 2, r1 = hole[1] >> 2;
    return r0 === r1 ? r0 > top : (r0 === top || r1 === top);
  }

  function overpair(hole, board) { return (hole[0] >> 2) === (hole[1] >> 2) && (hole[0] >> 2) > Math.max.apply(null, board.map(c => c >> 2)); }

  /* the bet as a fraction of the pot it was made into. callPot already includes the bet you face. */
  function betFrac(toCall, callPot) { return toCall / Math.max(1, callPot - toCall); }

  /* outs to a straight/flush (the draws that are worth calling a big bet with) */
  function drawOuts(outs) {
    if (!outs) return 0;
    if (typeof outs === 'number') return outs;
    const b = outs.byCat || {}; let n = 0; [4, 5, 8].forEach(k => { if (b[k]) n += b[k].length; });
    return Math.max(n, 0);
  }

  /* "bluff-catcher" spot: a big bet on the turn or river that only a bluff-catching hand can call.
     At low stakes a big late bet is usually real, so these calls rarely pay. */
  /* on the river: can ANY two cards beat what you hold? (false when the board itself is the nuts, e.g. a Broadway straight on the table) */
  function beatable(hole, board) {
    const mine = E.evalCards(hole.concat(board)), dead = new Set(hole.concat(board)), pool = [];
    for (let c = 0; c < 52; c++) if (!dead.has(c)) pool.push(c);
    for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) if (E.evalCards([pool[i], pool[j]].concat(board)) > mine) return true;
    return false;
  }
  function bluffCatch(x) {
    const st = x.street; if (st !== 'turn' && st !== 'river') return false;
    if (!(x.toCall > 0)) return false;
    if (st === 'river' && x.board.length === 5 && !beatable(x.hole, x.board)) return false;   // nobody can beat you: calling can't lose
    const f = betFrac(x.toCall, x.callPot), tier = madeTier(x.hole, x.board), multi = (x.nOpp || 1) >= 2;   // crowded pots: more people, more real hands, fewer bluffs, so a smaller bet is already enough to fold to
    if (st === 'turn' && drawOuts(x.outsClean !== undefined ? x.outsClean : x.outs) >= 8) return false;   // a real draw has its own price
    if (f >= (multi ? 0.33 : 0.5) && tier === 'nothing') return true;
    if (st === 'river' && f >= (multi ? 0.5 : 0.66) && tier === 'one-pair' && !overpair(x.hole, x.board)) return true;   // an overpair beats most of what bets big here, so it stays a call
    if (st === 'turn' && f >= (multi ? 0.5 : 0.66) && tier === 'one-pair' && !topPair(x.hole, x.board)) return true;
    return false;
  }

  /* preflop, facing a raise. Plain rules a low-stakes player can follow, in place of an equity guess against a made-up range.
     cls is a class key such as 'AKs', '88', 'T9o'; toCall and effStack are in chips (effStack = the smaller of your stack and the biggest stack you could lose).
     Returns { act: 'raise' | 'call' | 'fold', head, why }. */
  const RK = 'AKQJT98765432';
  function preVsRaise(x) {
    const cls = x.cls, r1 = RK.indexOf(cls[0]), r2 = RK.indexOf(cls[1]), pair = r1 === r2, suited = cls[2] === 's';
    const hi = cls[0], lo = cls[1], bb = x.bb || 1, eff = x.effStack, tc = x.toCall, late = x.pos === 'BTN' || x.pos === 'CO' || x.pos === 'BB';
    const ak = cls[0] === 'A' && cls[1] === 'K', big = pair && r1 <= 2;   // QQ+
    const kk = pair && r1 <= 1, raises = Math.max(1, x.raises || 1);
    const R = (head, why) => ({ act: 'raise', head, why }), Cl = (head, why) => ({ act: 'call', head, why }), F = (why) => ({ act: 'fold', head: 'Fold', why });
    if (raises >= 3) {
      if (kk) return R('Get it all in', `${cls} is one of the two best hands there is. Against a 4-bet, put the rest of your chips in.`);
      if (big && eff <= 40 * bb) return R('Get it all in', `${cls} is a premium pair and your stack is short (about ${Math.round(eff / bb)} big blinds), so against a 4-bet getting it in is right.`);
      if (ak && eff <= 40 * bb) return R('Get it all in', `${cls} is a strong hand and your stack is short enough (about ${Math.round(eff / bb)} big blinds) that getting it in is right.`);
      if (ak && x.need <= 0.3 && late && eff > 40 * bb) return Cl('Call', `${cls} is ahead of a lot of 4-bet hands and the price is only ${Math.round(x.need * 100)}% of the pot. Call and see a flop in position; do not stack off without a strong hit.`);
      return F(`Someone re-raised a re-raise. At a low-stakes table that is almost always aces or kings, and ${cls} is a long way behind it. Let this one go.`);
    }
    if (raises === 2) {
      if (kk || ak) return R('Re-raise for value', `${cls} is strong enough to raise again, even against a re-raise: you want the money in while you’re ahead.`);
      if ((pair && r1 <= 3 || cls === 'AQs') && (late || big || pair && r1 <= 3) && tc * 10 <= eff) return Cl('Call', `${cls} plays well enough to call a re-raise when you have position or a good price, and you can still see the flop without risking much of your stack.`);
      return F(`A re-raise shows a strong hand, and ${cls} isn’t strong enough to pay it. Let this one go.`);
    }
    // one raise in front of you
    if (pair && (r1 === 3 || r1 === 4) && !['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ'].includes(x.raiserPos) ) return R('3-bet for value', `${cls} is ahead of most raising ranges, so re-raise for value. Calling just lets weaker hands see a cheap flop and outdraw you.`);
    if (pair && (r1 === 3 || r1 === 4) && (x.pos === 'BTN' || x.pos === 'CO') && tc * 8 <= eff) return Cl('Call', `${cls} is strong, but an early-position raiser is usually tight. Call with position and see a flop; re-raising mostly gets called by better hands.`);
    if (big || ak || (hi === 'A' && lo === 'K')) return R('3-bet for value', `${cls} is among the best starting hands, so re-raise. Build the pot now while you’re the favorite.`);
    if (pair && tc * 15 <= eff) return Cl('Call (set-mine)', `${cls} is a small or medium pair. Call the raise cheaply and hope to flop a set (about 1 time in 8), which wins a big pot. The raise is small enough, compared with your stack, to make that pay.`);
    if (pair && r1 >= 3 && r1 <= 7 && late && tc * 10 <= eff) return Cl('Call', `${cls} is a good pair and you have ${x.pos === 'BB' ? 'a discount' : 'position'}, so call the raise and see a flop.`);
    if (pair && !(tc * 15 <= eff)) return F(`The raise is too big compared with your stack to chase a set with ${cls}. You’d win too little on the times you hit. Let this one go.`);
    const strong = ['AQs', 'AJs', 'ATs', 'KQs', 'KJs', 'QJs', 'JTs', 'T9s', '98s', 'AQo'].includes(cls) || ((x.pos === 'BTN' || x.pos === 'CO') && ['KQo', 'KTs', 'QTs', 'A5s', '87s', '76s'].includes(cls));
    if (strong && late) return Cl('Call', `${cls} plays well after a raise, especially with ${x.pos === 'BB' ? 'a discount from the big blind' : 'position'}. Call and see a flop; re-raising here just folds out the hands you beat.`);
    if (x.pos === 'BB' && x.need <= 0.3) {
      const diff = Math.abs(r1 - r2), conn = diff <= 2 && Math.max(r1, r2) <= 10 && Math.min(r1, r2) <= 10 && RK.indexOf(lo) <= 9;   // low card 5 or better
      const t = [hi, lo].every(c => 'AKQJT'.includes(c));
      if (suited || t || conn) return Cl('Call (defend)', `You already have a blind in, so the price is cheap (only ${Math.round(x.need * 100)}% to call). ${cls} is playable enough to see a flop.`);
    }
    return F(x.pos === 'BTN' || x.pos === 'CO' ? `Someone raised, which shows a real hand, and ${cls} isn’t strong enough to call even with position. Fold and wait for a better spot.` : `Someone raised, which shows a real hand, and ${cls} isn’t strong enough to pay for out of position. Fold and wait for a better spot.`);
  }

  /* ---------- how much to bet when you are ahead ----------
     The idea: bet the most that worse hands will still call. People defend about 1/(1+S)^2 of their range against a bet of S x pot (a little less than the "break-even" 1/(1+S),
     because real players fold more to big bets), and they call with the best part of their range. So a bigger bet is called less often, and only by stronger hands.
     On the river we can price each size: EV ~ (share that calls) x (bet) x (how much of the calling hands you beat, as win minus lose). We pick the SMALLEST size that is nearly as good as the best,
     so you never scare hands away for a tiny gain. Earlier streets have cards still to come, so there it is a board-texture rule: wet boards charge the draws, dry ones keep worse hands in. */
  const SIZES = [0.33, 0.5, 0.66, 0.75, 1];
  const CATW = { 1: 'weaker pairs', 2: 'two pair', 3: 'trips', 4: 'straights', 5: 'flushes', 6: 'full houses' };
  const fracWords = f => f <= 0.3 ? 'about a quarter of the pot' : f <= 0.4 ? 'about a third of the pot' : f <= 0.55 ? 'about half the pot' : f <= 0.7 ? 'about two-thirds of the pot' : f <= 0.85 ? 'about three-quarters of the pot' : 'about the size of the pot';
  const nice = x => { const st = x < 30 ? 1 : x < 200 ? 5 : 25; return Math.max(st, Math.round(x / st) * st); };
  /** x: { hole, board, pot (chips already in the middle), bb, maxBet (most you can bet), w (share of hands they would still be playing, 0..1), fmt } -> { best, lo, hi, frac, words, reason, range } */
  function valueSize(x) {
    const board = x.board, st = board.length === 5 ? 'river' : board.length === 4 ? 'turn' : 'flop', pot = Math.max(1, x.pot), cap = Math.max(1, x.maxBet || 1e9), bb = x.bb || 1;
    const out = (frac, why, extra) => {
      const raw = Math.min(cap, Math.max(bb, nice(frac * pot))), best = raw, lo = Math.min(best, Math.max(bb, nice((extra && extra.lo || frac * 0.75) * pot))), hi = Math.min(cap, Math.max(best, nice((extra && extra.hi || frac * 1.2) * pot)));
      return { best, lo, hi, frac: best / pot, words: best >= cap ? 'all-in' : fracWords(best / pot), reason: why, range: lo < hi ? [lo, hi] : null };
    };
    if (st !== 'river') {
      const tx = PM.odds.texture(board), wet = tx.wet >= 0.3 || tx.flushy;
      return wet ? out(0.75, 'The board has draws out there, so charge them: a small bet lets them chase cheaply.', { lo: 0.6, hi: 0.9 })
        : out(0.5, 'The board is dry, so worse hands have little to chase. A modest bet keeps them in.', { lo: 0.33, hi: 0.66 });
    }
    const dead = new Set(x.hole.concat(board)), pool = []; for (let c = 0; c < 52; c++) if (!dead.has(c)) pool.push(c);
    const mine = E.evalCards(x.hole.concat(board)), range = [];
    for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) range.push(E.evalCards([pool[i], pool[j]].concat(board)));
    range.sort((a, b) => b - a);
    const keep = Math.max(8, Math.round(range.length * Math.min(1, Math.max(0.05, x.w == null ? 0.5 : x.w)))), rng = range.slice(0, keep);   // the strongest share of hands they would still be playing
    // where does your hand rank among the hands they could hold, and how many strong-but-beaten hands could pay you?
    let beat = 0, payers = 0; const cats = {}, medianV = rng[Math.floor(rng.length * 0.4)];
    for (const v of rng) { if (v < mine) { beat++; if (v >= medianV) { payers++; const k = v >> 20; if (k >= 1) cats[k] = (cats[k] || 0) + 1; } } else if (v === mine) beat += 0.5; }
    const r = beat / rng.length, sp = payers / rng.length;
    if (r < 0.7) { const t = out(0.33, 'A thin spot: more than a quarter of their hands beat you, so keep it small or just check.', { lo: 0.25, hi: 0.4 }); t.thin = true; t.rank = r; return t; }
    let f = r >= 0.95 ? 0.66 : r >= 0.85 ? 0.5 : 0.4, why;
    const names = Object.keys(cats).map(Number).filter(k => cats[k] / Math.max(1, payers) >= 0.08 && CATW[k]).sort((a, b) => b - a).slice(0, 3).map(k => CATW[k]);
    const pay = names.length ? names.slice(0, -1).join(', ') + (names.length > 1 ? ' and ' : '') + names[names.length - 1] : 'weaker hands';
    if (r >= 0.95 && sp >= 0.5) { f = 0.75; why = `Plenty of strong hands (${pay}) can still call, so you can bet big.`; }
    else if (r >= 0.95 && sp < 0.04) { f = 0.5; why = 'Only weak hands are left to call, and a big bet would chase them away: bet about half.'; }
    else if (r >= 0.95) why = `Hands like ${pay} can still pay you. Much bigger starts to scare them off.`;
    else why = 'Good, not unbeatable: a modest bet keeps worse hands calling, while a big one is mostly called by better.';
    const res = out(f, why, { lo: f * 0.78, hi: f * 1.3 }); res.rank = r; res.payers = sp; return res;
  }

  PM.coachRules = { valueSize, madeTier, topPair, betFrac, drawOuts, bluffCatch, preVsRaise };
})(typeof window !== 'undefined' ? window : globalThis);
