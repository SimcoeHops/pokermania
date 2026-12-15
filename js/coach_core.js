/* Coach core: ONE decision function for every postflop spot, and the equity numbers it needs.
   Why it exists: the coach used to turn the same equity number into verdicts in five places with five sets of constants. Here:
     analyze()  builds, per opponent, a range that knows the BOARD and the LINE they took (bets narrow it, calls cap it, checks remove the top of it),
                then runs one Monte Carlo against those ranges (and against the hands that would call, and the bluffs that sometimes bet).
     decide()   turns those numbers plus price, position, stack depth and initiative into { action, size, reason, close, soft }.
   The grader compares what you did with this same recommendation, so advice and grading can never disagree.
   Pure functions (no DOM) so tests can run them. Starting values are tuned for low-stakes live cash; they are marked so they can be adjusted. */
(function (root) {
  'use strict';
  const PM = root.PM, E = PM.eval;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  /* ---------- hand strength helpers ---------- */
  const rk = c => c >> 2, su = c => c & 3;
  /** a flush draw or an open-ended/inside straight draw that uses at least one of the two cards */
  function isDraw(a, b, board) {
    if (board.length >= 5) return false;
    const cs = [a, b].concat(board), cnt = [0, 0, 0, 0]; cs.forEach(c => { cnt[su(c)]++; });
    for (let s = 0; s < 4; s++) if (cnt[s] === 4 && (su(a) === s || su(b) === s)) return true;
    const has = new Array(15).fill(false); cs.forEach(c => { has[rk(c) + 1] = true; if (rk(c) === 12) has[0] = true; });
    for (let lo = 0; lo <= 9; lo++) { let n = 0, mine = false; for (let k = 0; k < 5; k++) if (has[lo + k]) { n++; if (rk(a) + 1 === lo + k || rk(b) + 1 === lo + k || (rk(a) === 12 && lo + k === 0) || (rk(b) === 12 && lo + k === 0)) mine = true; } if (n >= 4 && mine) return true; }
    return false;
  }
  /** how strong the two cards are on this board right now (a draw counts as about a middling pair before the river) */
  function strength(a, b, board) {
    const cs = [a, b].concat(board); let s = E.evalCards(cs, cs.length);
    if (board.length < 5 && isDraw(a, b, board)) s = Math.max(s, (1 << 20) | (9 << 16));   // a draw ranks about like a middling pair: it bets and raises less than made hands do
    return s;
  }

  /* ---------- the range of one opponent ---------- */
  /** where an opponent's range sits, from their line this hand.
      pre: how much of all starting hands they began with; [lo, hi]: the slice of that, ranked by strength on this board, that still fits their line. */
  function oppWindow(info, o) {
    const rp = info.raisesPreflop || 0, pre = info.preflopAggressor === o.id ? (rp >= 3 ? 0.05 : rp === 2 ? 0.11 : 0.30) : rp === 0 ? 0.80 : rp >= 2 ? 0.22 : 0.42;   // starting values (a 3-bettor or 4-bettor has a much narrower hand)
    let lo = 0, hi = 1, barrels = 0, last = '';
    for (const st of ['flop', 'turn', 'river']) {
      const k = st === 'flop' ? 0.3 : st === 'turn' ? 0.55 : 0.7;   // how hard a bet narrows the range on each street
      for (const a of info.log.filter(x => x.seat === o.id && x.street === st)) {
        const frac = clamp((a.amount || 0) / Math.max(1, a.pot || 1), 0.15, 1.5);
        if (a.type === 'raise') { hi *= a.isBet ? 1 - Math.min(0.8, k * 1.35 * Math.min(1, frac)) : 0.5; barrels++; last = 'bet'; }   // a big bet narrows more than a small one: live players bet big with real hands
        else if (a.type === 'call') { lo = Math.max(lo, 0.06); hi *= 0.8; last = 'call'; }   // a call: rarely the nuts, never the trash
        else if (a.type === 'check') { lo = Math.max(lo, 0.15); last = 'check'; }            // a check: the top of the range would have bet
      }
      if (st === info.street) break;
    }
    if (barrels >= 3) hi *= 0.75;   // three bets in a row is a very strong line at this level
    return { pre, lo: Math.min(lo, hi * 0.9), hi: Math.max(0.04, hi), barrels, last };
  }
  const cache = new Map();
  /** the combos in that window, as [a, b] pairs */
  function windowCombos(board, dead, win, lo, hi) {
    const key = [board.join(','), dead.join(','), win.pre.toFixed(2)].join('|'); let all = cache.get(key);
    if (!all) {
      all = []; const used = new Uint8Array(52); dead.forEach(c => { used[c] = 1; });
      for (let a = 0; a < 52; a++) { if (used[a]) continue; for (let b = a + 1; b < 52; b++) { if (used[b]) continue; if (PM.odds.prePct(a, b) <= win.pre) all.push([a, b, strength(a, b, board)]); } }
      all.sort((x, y) => y[2] - x[2]); if (cache.size > 60) cache.clear(); cache.set(key, all);
    }
    const n = all.length, from = Math.floor(lo * n), to = Math.max(from + 6, Math.ceil(hi * n)); return all.slice(from, Math.min(n, to));
  }
  /** hero's pot share against those ranges (Monte Carlo over the cards still to come) */
  function equityVs(hole, board, lists, sims) {
    const used = new Uint8Array(52), need = 5 - board.length, hs = [0, 0, 0, 0, 0, 0, 0], os = [0, 0, 0, 0, 0, 0, 0], xr = PM.rng.u32;
    let win = 0, tie = 0, done = 0;
    for (let s = 0; s < sims; s++) {
      used.fill(0); used[hole[0]] = used[hole[1]] = 1; board.forEach(c => { used[c] = 1; });
      const pick = []; let ok = true;
      for (const L of lists) { let c = null; for (let t = 0; t < 30; t++) { const x = L[xr() % L.length]; if (!used[x[0]] && !used[x[1]]) { c = x; break; } } if (!c) { ok = false; break; } used[c[0]] = used[c[1]] = 1; pick.push(c); }
      if (!ok) continue;
      hs[0] = hole[0]; hs[1] = hole[1]; for (let k = 0; k < board.length; k++) hs[2 + k] = board[k];
      for (let k = 0; k < need; k++) { let c; do { c = xr() % 52; } while (used[c]); used[c] = 1; hs[2 + board.length + k] = c; }
      const h = E.evalCards(hs, 7); let lost = false, tied = 1;
      for (let i = 0; i < pick.length; i++) { os[0] = pick[i][0]; os[1] = pick[i][1]; for (let k = 0; k < 5; k++) os[2 + k] = hs[2 + k]; const o = E.evalCards(os, 7); if (o > h) { lost = true; break; } if (o === h) tied++; }
      done++; if (!lost) { if (tied > 1) tie += 1 / tied; else win++; }
    }
    return done ? (win + tie) / done : 0.5;
  }

  /** the three equities one decision needs, built from the same ranges */
  function analyze(info, hole, board, opts) {
    opts = opts || {}; const sims = opts.sims || 3500, facing = info.toCall > 0, opps = info.opponents, dead = hole.concat(board);
    const wins = opps.map(o => oppWindow(info, o)), barrels = wins.reduce((m, w) => Math.max(m, w.barrels), 0);
    const lists = (f) => wins.map(w => windowCombos(board, dead, w, f ? f(w).lo : w.lo, f ? f(w).hi : w.hi));
    const range = equityVs(hole, board, lists(), sims);
    let bet = range, weak = null;
    if (facing) {   // the bettor is not only value: some of their bets are bluffs from the weak end of their starting hands
      const bigBet = info.toCall / Math.max(1, (info.callPot || 0) - info.toCall) >= 0.8, bs = (barrels >= 2 ? 0.08 : info.street === 'river' ? 0.18 : 0.2) * (bigBet ? 0.55 : 1) * (opps.length >= 2 ? 0.75 : 1);   // starting values; pot-sized bets are bluffed less
      weak = equityVs(hole, board, lists(w => ({ lo: 0.55, hi: 1 })), Math.round(sims * 0.7)); bet = (1 - bs) * range + bs * weak;
    }
    const nOpp = opps.length, callShare = clamp(0.5 - 0.08 * (nOpp - 1), 0.25, 0.5);
    const call = facing ? bet : equityVs(hole, board, lists(w => ({ lo: w.lo, hi: Math.max(w.lo + 0.08, w.hi * callShare) })), Math.round(sims * 0.8));   // vs the hands that would call a bet
    return { range, bet, call, weak, barrels, nOpp, wins, shown: facing ? bet : range };
  }

  /* ---------- the decision ---------- */
  const isWet = tx => !!tx && (tx.wet >= 0.3 || tx.flushy);
  /** how much better than break-even a call must be (starting values) */
  const margin = (street, inPos) => street === 'river' ? 0.02 : inPos ? 0.04 : 0.06;
  /** x: { street, bb, pot, toCall, nOpp, spr, canRaise, inPos, initiative, villainChecked, eq: {range, bet, call}, outs (clean draw outs), tier, tex, clampTo(), fmt(), pct(), valueSize(), barrels } */
  function decide(x) {
    const { street, toCall, nOpp, eq } = x, fair = 1 / (nOpp + 1), P = (v, d) => x.pct(v, d == null ? 0 : d), F = x.fmt;
    const R = o => Object.assign({ soft: false, close: false, sizeTo: null, street, toCall: Math.round(toCall) }, o);
    if (toCall > 0) {
      const need = toCall / (x.pot + toCall), e = eq.bet, m = margin(street, x.inPos) + (x.barrels >= 3 ? 0.05 : 0), bf = toCall / Math.max(1, x.pot - toCall);
      const line = x.barrels >= 2 ? ' Someone who keeps betting every street usually has a real hand; that is already counted here.' : '';
      if (x.canRaise && e > (nOpp > 1 ? 0.85 : street === 'river' ? 0.85 : 0.78) && x.tier === 'two-pair+') {   // only a made two-pair-or-better raises for value into a bet: against a betting range one pair is a bluff-catcher
        const to = x.spr < 1.5 || toCall * 3 > x.stack * 0.5 ? x.clampTo(1e9) : x.clampTo(x.currentBet * 3);
        return R({ action: 'raise', cls: 'raise', head: 'Raise for value', sizeTo: to, eqShown: e, plain: `You are well ahead of the hands that bet like this (about ${P(e)}), so raise to ${F(to)}${to >= x.maxTo ? ' (all-in)' : ''}: worse hands pay, and draws have to pay to see the next card.`, body: `About ${P(e)} against the hands that bet this way. Build the pot.` });
      }
      if (x.canRaise && x.outs >= 12 && bf <= 0.5 && nOpp === 1 && street !== 'river') {
        const to = x.clampTo(x.currentBet * 2.6);
        return R({ action: 'raise', cls: 'raise', head: 'Semi-bluff raise', soft: true, sizeTo: to, eqShown: e, plain: `Your draw has ${x.outs} cards that make a strong hand. Raising to ${F(to)} can win the pot right now, and you still have those outs if you are called.`, body: `Big draw against a half-pot bet, heads-up: raising is a good use of it.` });
      }
      if (e >= need + m) return R({ action: 'call', cls: 'call', head: 'Call', eqShown: e, plain: `Pay ${F(toCall)} to win ${F(x.pot)}: you need ${P(need)} and have about ${P(e)} against the hands that bet like this (their bluffs included), so calling is the profitable play.${line}`, body: `You need ${P(need)} and have about ${P(e)}: calling is profitable on average.` });
      if (e >= need + m - 0.05) return R({ action: street === 'river' || x.inPos ? 'call' : 'fold', cls: 'check', head: 'Close decision', close: true, eqShown: e, plain: `This one is close: you need ${P(need)} and have about ${P(e)}. ${street !== 'river' && x.inPos ? 'You have position, so calling is fine.' : street !== 'river' ? 'Out of position, folding is the safer choice.' : 'Either choice is fine; it comes down to how much you trust your read of this player.'}`, body: `Needs ${P(need)}, you have about ${P(e)}: either play is acceptable.` });
      return R({ action: 'fold', cls: 'fold', head: 'Fold', eqShown: e, plain: `The bet asks ${F(toCall)} to win ${F(x.pot)}, which needs ${P(need)}, and against the hands that bet like this you have about ${P(e)}. Folding saves chips you would be donating.${line}`, body: `You need ${P(need)} but have about ${P(e)} against this betting range.` });
    }
    // ---- checked to you ----
    if (!x.canRaise) return R({ action: 'check', cls: 'check', head: 'Check', plain: 'Everyone else is all-in, so there is no more betting. Just check and see the cards.', body: 'No betting is possible.' });
    const thr = nOpp === 1 ? 0.5 : Math.max(0.32, 0.5 - 0.06 * (nOpp - 1)), ec = eq.call;
    if (ec >= thr && (x.tier !== 'nothing' || street !== 'river' || ec > 0.6)) {
      const vs = x.valueSize(), to = x.clampTo(vs.best), strong = ec >= thr + 0.12;
      return R({ action: 'raise', cls: 'raise', head: strong ? 'Bet for value' : 'Bet small for value', soft: !strong, sizeTo: to, eqShown: eq.range, size: vs,
        plain: `${nOpp > 1 ? `With ${nOpp} opponents an even share is only ${P(fair)}; ` : ''}you have about ${P(ec)} even against the hands that would call a bet, so bet about ${F(to)} (${vs.words}). ${vs.reason}`,
        body: `About ${P(ec)} against the hands that call.${vs.range ? ` Most players would bet ${F(x.clampTo(vs.range[0]))}–${F(x.clampTo(vs.range[1]))} here: the smaller end gets more callers, the bigger end gets more from each.` : ''}` });
    }
    if (x.outs >= 8 && street !== 'river' && nOpp <= 2) { const to = x.clampTo(Math.max(x.bb, x.pot * 0.5)); return R({ action: 'raise', cls: 'raise', head: 'Semi-bluff or check', soft: true, sizeTo: to, eqShown: eq.range, plain: `You are not ahead yet, but ${x.outs} cards give you a strong hand, so a bet of about ${F(to)} can win now or still get lucky when it hits.`, body: `${x.outs} outs. Betting can win the pot right now or improve later.` }); }
    if (x.initiative && nOpp === 1 && !isWet(x.tex) && street === 'flop' && x.villainChecked) { const to = x.clampTo(Math.max(x.bb, x.pot * 0.4)); return R({ action: 'raise', cls: 'raise', head: 'Continuation bet', soft: true, sizeTo: to, eqShown: eq.range, plain: `You raised before the flop and the board is dry, so most hands missed it. A small bet of about ${F(to)} often takes the pot right here, even with nothing.`, body: `Dry board, heads-up, you showed strength before the flop: a small continuation bet.` }); }
    const e = eq.range, ahead = e > fair * 1.25;
    return R({ action: 'check', cls: 'check', head: 'Check', soft: ahead, eqShown: e,
      plain: nOpp > 1 && e > fair ? `With ${nOpp} opponents an even share is ${P(fair)} and you have about ${P(e)}: a decent hand, but not strong enough to bet for value against ${nOpp > 2 ? 'so many players' : 'two players'}. Check and see what comes.`
        : e > 0.42 ? `You have a decent hand (about ${P(e)}), so keep the pot small: check, or a small bet if you want to find out where you stand.` : `You are behind most of what could call a bet (about ${P(e)}), so take the free card instead of betting into trouble.`,
      body: `About ${P(e)}${nOpp > 1 ? ` against ${nOpp} opponents (an even share is ${P(fair)})` : ''}. Checking is free.` });
  }

  PM.coachCore = { analyze, decide, oppWindow, isDraw, strength, margin, equityVs, windowCombos };
})(typeof window !== 'undefined' ? window : globalThis);
