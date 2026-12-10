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
      if (ak && eff <= 40 * bb) return R('Get it all in', `${cls} is a strong hand and your stack is short enough (about ${Math.round(eff / bb)} big blinds) that getting it in is right.`);
      return F(`Someone re-raised a re-raise. At a low-stakes table that is almost always aces or kings, and ${cls} is a long way behind it. Let this one go.`);
    }
    if (raises === 2) {
      if (kk || ak) return R('Re-raise for value', `${cls} is strong enough to raise again, even against a re-raise: you want the money in while you’re ahead.`);
      if ((pair && r1 <= 3 || cls === 'AQs') && late && tc * 10 <= eff) return Cl('Call', `${cls} plays well enough to call a re-raise when you have position or a good price, and you can still see the flop without risking much of your stack.`);
      return F(`A re-raise shows a strong hand, and ${cls} isn’t strong enough to pay it. Let this one go.`);
    }
    // one raise in front of you
    if (big || ak || (hi === 'A' && lo === 'K')) return R('3-bet for value', `${cls} is among the best starting hands, so re-raise. Build the pot now while you’re the favorite.`);
    if (pair && tc * 15 <= eff) return Cl('Call (set-mine)', `${cls} is a small or medium pair. Call the raise cheaply and hope to flop a set (about 1 time in 8), which wins a big pot. The raise is small enough, compared with your stack, to make that pay.`);
    if (pair && r1 >= 3 && r1 <= 7 && late && tc * 10 <= eff) return Cl('Call', `${cls} is a good pair and you have ${x.pos === 'BB' ? 'a discount' : 'position'}, so call the raise and see a flop.`);
    if (pair && !(tc * 15 <= eff)) return F(`The raise is too big compared with your stack to chase a set with ${cls}. You’d win too little on the times you hit. Let this one go.`);
    const strong = ['AQs', 'AJs', 'ATs', 'KQs', 'KJs', 'QJs', 'JTs', 'T9s', '98s', 'AQo'].includes(cls);
    if (strong && late) return Cl('Call', `${cls} plays well after a raise, especially with ${x.pos === 'BB' ? 'a discount from the big blind' : 'position'}. Call and see a flop; re-raising here just folds out the hands you beat.`);
    if (x.pos === 'BB' && x.need <= 0.3) {
      const diff = Math.abs(r1 - r2), conn = diff <= 2 && Math.max(r1, r2) <= 10 && Math.min(r1, r2) <= 10 && RK.indexOf(lo) <= 9;   // low card 5 or better
      const t = [hi, lo].every(c => 'AKQJT'.includes(c));
      if (suited || t || conn) return Cl('Call (defend)', `You already have a blind in, so the price is cheap (only ${Math.round(x.need * 100)}% to call). ${cls} is playable enough to see a flop.`);
    }
    return F(`Someone raised, which shows a real hand, and ${cls} isn’t strong enough to pay for out of position. Fold and wait for a better spot.`);
  }

  PM.coachRules = { madeTier, topPair, betFrac, drawOuts, bluffCatch, preVsRaise };
})(typeof window !== 'undefined' ? window : globalThis);
