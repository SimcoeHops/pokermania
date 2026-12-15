/* The big-moment classifier: looks at a finished hand and says what kind of story it was (bad beat, cooler, caught bluff, hero call, bluff that worked...).
   Pure logic over the engine's result; the table talk, dealer and staging all key off what it returns. */
(function (root) {
  'use strict';
  const PM = root.PM, { evalCards, catOf, describe } = PM.eval;
  /** "Ace-high Flush" -> "an ace-high flush"; "Three Aces" -> "three aces" */
  function phrase(name) {
    if (!name) return 'a hand';
    const l = name.charAt(0).toLowerCase() + name.slice(1).replace(/\b(?!high\b)([A-Z][a-z]+)\b/g, w => (/^(Aces?|Kings?|Queens?|Jacks?|Tens?|Nines?|Eights?|Sevens?|Sixes|Fives?|Fours?|Threes?|Twos?|Deuces?)$/.test(w) ? w.toLowerCase() : w.toLowerCase()));
    return /^(pair|straight|flush|full|royal|[a-z]+-high)/i.test(name) ? (/^[aeiou]/i.test(l) ? 'an ' : 'a ') + l : l;
  }
  const cat = s => (s ? catOf(s.score !== undefined ? s.score : s) : -1);
  const lastRaise = (log, id, streets) => { for (let i = log.length - 1; i >= 0; i--) { const a = log[i]; if (a.seat === id && a.type === 'raise' && (!streets || streets.includes(a.street))) return a; } return null; };

  /** result = the engine's 'award' payload. Returns null for an ordinary hand, else { kind, ... } with everything the talk/staging needs. */
  function classify(game, result) {
    const bb = game.bb, awards = result.awards || [], pot = awards.reduce((a, x) => a + x.amount, 0), potBB = pot / bb, hero = game.seats[0], log = game.log || [];
    const winners = [...new Set(awards.map(a => a.seat))], mainA = awards.find(a => a.pot === 0) || awards[0]; if (!mainA) return null;
    const W = mainA.seat, out = { pot, potBB, winner: W, winners, kinds: [], hero: winners.includes(hero) ? 'winner' : (hero.folded || hero.out ? 'out' : 'loser'), bust: [] };
    // anyone who lost their last chips
    (result.results || []).forEach(r => { if (!r.seat.isHuman && r.end === 0 && r.net < 0) out.bust.push(r.seat); });
    if (!result.showdown) {
      // everyone folded: did the hero take it down with nothing?
      const hr = lastRaise(log, hero.id, ['flop', 'turn', 'river']);
      if (W === hero && hr && game.board.length >= 3 && hero.hole.length === 2 && cat(evalCards(hero.hole.concat(game.board))) === 0 && potBB >= 4) { out.kinds.push('bluff_worked'); out.folders = game.seats.filter(s => !s.isHuman && s.folded && !s.out && s.total > 0); }
      else if (W === hero && potBB >= 6) out.kinds.push('hero_took_pot');
      out.primary = out.kinds[0] || null; if (out.bust.length) out.kinds.push('bust'); return out.kinds.length ? out : null;
    }
    const live = game.seats.filter(s => !s.out && !s.folded && s.hole.length === 2);
    const losers = live.filter(s => !winners.includes(s)).sort((a, b) => b.score - a.score), L = losers[0];
    if (winners.length > 1 && awards.every(a => a.contested !== false) && new Set(awards.map(a => a.pot)).size >= 1 && awards.filter(a => a.pot === 0).length > 1) out.kinds.push('chop');
    out.winCat = cat(W.score); out.winHand = phrase(W.handName); out.winnerHandName = W.handName;
    if (L && winners.length === 1) {
      out.loser = L; out.loseCat = cat(L.score); out.loseHand = phrase(L.handName);
      const b = game.board; const ahead = k => (b.length >= k) && evalCards(L.hole.concat(b.slice(0, k))) > evalCards(W.hole.concat(b.slice(0, k)));
      const aheadFlop = ahead(3), aheadTurn = ahead(4);
      if ((aheadFlop || aheadTurn) && ((out.loseCat >= 2) || (out.loseCat >= 1 && potBB >= 30)) && potBB >= 12) out.kinds.push('bad_beat');
      else if (potBB >= 20 && out.loseCat >= 3 && out.winCat >= out.loseCat) out.kinds.push('cooler');
      else if (potBB >= 30 && out.loseCat >= 2 && out.winCat >= 2) out.kinds.push('cooler');
      // caught bluffs: the last player to bet/raise on the turn or river lost with next to nothing
      const bets = log.filter(a => a.type === 'raise' && (a.street === 'river' || a.street === 'turn')); const lb = bets[bets.length - 1];
      if (lb && !winners.some(w => w.id === lb.seat) && live.some(s => s.id === lb.seat) && potBB >= 6) { const bl = game.seats[lb.seat]; if (cat(bl.score) === 0 && bl.hole.length === 2) { out.bluffer = bl; out.caller = W; out.kinds.push('caught_bluff'); } }
      // the hero called a late bet with a mediocre hand and was right
      if (W === hero && cat(hero.score) <= 1 && potBB >= 8) { const hc = log.filter(a => a.seat === hero.id && a.type === 'call' && a.toCall > 0 && (a.street === 'river' || a.street === 'turn')); if (hc.length) out.kinds.push('hero_call'); }
    }
    if (out.bust.length) out.kinds.push('bust');
    out.primary = out.kinds[0] || null;
    return out;
  }
  PM.drama = { classify, phrase };
})(typeof window !== 'undefined' ? window : globalThis);
