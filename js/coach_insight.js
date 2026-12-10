/* Coach insights: the small, pure pieces that make the coach explain itself.
   - the "read" strip: what they likely have / your odds / your move, in plain words
   - one "a-ha" line per decision at most (a set is hidden, a bluff only has to work so often, ...)
   Pure and DOM-free so it can be unit-tested; panel.js decides where it is shown. */
(function (root) {
  'use strict';
  const PM = root.PM, E = PM.eval, R = PM.coachRules;
  const money = n => '$' + Math.round(n).toLocaleString('en-US');
  const pct = (x, d) => (x * 100).toFixed(d || 0) + '%';

  /* ---------- 1. what they likely have ---------- */
  /** w = the share of all hands the coach thinks they would play this way (0..1). */
  function theirHands(x) {
    const w = Math.max(0.03, Math.min(1, x.w)), n = Math.max(1, Math.round(1 / w)), who = x.nOpp > 1 ? 'Someone' : 'They';
    if (x.unopened) return 'Nobody has shown strength yet, so they could hold almost anything.';
    if (w >= 0.8) return 'They have shown no strength, so almost any hand is possible.';
    if (w >= 0.55) return `A wide mix: weak hands are still very possible.`;
    if (w >= 0.35) return `${who} likely has a decent hand, roughly the best 1 in ${n}.`;
    if (w >= 0.2) return `${who} likely has a good hand, roughly the best 1 in ${n}.`;
    if (w >= 0.11) return `${who} likely has a strong hand, roughly the best 1 in ${n}.`;
    return `${who} likely has a premium hand: the best 1 in ${n} or better.`;
  }

  /* ---------- 2. your odds ---------- */
  function yourOdds(x) {
    if (x.toCall > 0) return { text: `You win about ${pct(x.eq)} and need ${pct(x.need)} to break even.`, good: x.eq >= x.need };
    if (x.street === 'preflop') return { text: `Your cards win about ${pct(x.eq)} against the players left.`, good: null };
    return { text: `You win about ${pct(x.eq)} against that range.`, good: null };
  }

  /* ---------- 3. your move, with a few words of why ---------- */
  function because(head, x) {
    x = x || {};
    const T = {
      'Raise (open)': x.limpers ? 'a limper is weak, so take the lead' : x.premium ? 'a premium hand, so build the pot' : 'strong enough to raise first in',
      'Check': x.toCall > 0 ? 'cheapest way to see more' : 'no reason to bet, and it costs nothing',
      'Fold': x.street === 'preflop' ? 'too weak to be worth the price' : 'the price is steeper than your chance',
      'Call': x.street === 'preflop' ? 'good enough, and the price is fair' : 'the price is right',
      'Call (all-in)': 'the odds say it pays', 'Fold (close)': 'close, but the odds say no',
      'Fold (bluff-catcher)': 'a big bet like this is rarely a bluff',
      'Raise for value': 'you are well ahead, so get paid', 'Bet for value': 'you are likely ahead, so make them pay',
      'Close decision': 'a coin flip, so position decides', 'Check / small bet': 'keep the pot small',
      'Semi-bluff or check': 'two ways to win: they fold, or you hit',
      '3-bet for value': 'one of the best hands, so build the pot now', 'Call (set-mine)': 'cheap call, big prize if you flop a set',
      'Call (defend)': 'you already have a blind in, so the price is cheap',
      'Get it all in': 'you are the favourite, so put it in', 'Re-raise for value': 'you want the money in while ahead'
    };
    return T[head] || '';
  }

  const VERB = { 'Raise (open)': 'Raise', 'Raise for value': 'Raise', 'Bet for value': 'Bet', 'Semi-bluff or check': 'Semi-bluff', 'Close decision': 'Close call', 'Check / small bet': 'Check or small bet', 'Fold (close)': 'Fold', 'Fold (bluff-catcher)': 'Fold', 'Call (all-in)': 'Call', 'Call (set-mine)': 'Call', 'Call (defend)': 'Call', '3-bet for value': 'Re-raise', 'Re-raise for value': 'Re-raise', 'Get it all in': 'All-in' };
  /** "Fold. The price is steeper than your chance." */
  function move(head, x) { x = x || {}; const w = because(head, x), v = (VERB[head] || head) + (x.size ? ' ' + (x.fmt || money)(x.size) : ''); return w ? `${v}. ${w[0].toUpperCase()}${w.slice(1)}.` : v + '.'; }

  /* ---------- 4. sets vs trips ---------- */
  /** 'set': a pocket pair plus one on the board (hidden). 'trips': one of your cards plus a pair on the board (visible, shared). null otherwise. */
  function setOrTrips(hole, board) {
    if (!hole || hole.length < 2 || !board || board.length < 3) return null;
    if ((E.evalCards(hole.concat(board)) >> 20) !== 3) return null;
    const cnt = {}; board.forEach(c => { cnt[c >> 2] = (cnt[c >> 2] || 0) + 1; });
    const r0 = hole[0] >> 2, r1 = hole[1] >> 2;
    if (r0 === r1 && cnt[r0] === 1) return 'set';
    if (r0 !== r1 && (cnt[r0] === 2 || cnt[r1] === 2)) return 'trips';
    return null;
  }

  /* ---------- 5. how often a bluff has to work ---------- */
  /** pot = chips in the middle before the bet, bet = your bet, eqCalled = your chance to win when called (0 for a pure bluff).
      Returns the share of the time they must fold for the bet to break even. */
  function bluffNeed(pot, bet, eqCalled) {
    const k = bet - Math.max(0, eqCalled || 0) * (pot + 2 * bet);
    return k <= 0 ? 0 : k / (pot + k);
  }
  /** rule of 2 and 4, kept a little modest: a called draw is up against the better hands */
  function drawEq(outs, street) { return Math.min(0.45, outs * (street === 'flop' ? 0.04 : 0.02) * 0.9); }
  function bluffLine(x) {
    if (!(x.pot > 0) || !(x.bet > 0)) return '';
    const f = x.fmt || money, need = bluffNeed(x.pot, x.bet, 0), n = x.nOpp || 1;
    let s = `A ${f(x.bet)} bet into ${f(x.pot)} only has to win the pot ${pct(need)} of the time to profit, even if you lose every time you are called.`;
    if (x.outs >= 4 && x.street !== 'river') { const w = bluffNeed(x.pot, x.bet, drawEq(x.outs, x.street)); s += ` Your ${x.outs} outs lower that to about ${pct(w)}.`; }
    if (n > 1) s += ` But with ${n} opponents they must all fold, and that is much less likely.`;
    return s;
  }

  /* ---------- 6. one a-ha per decision ---------- */
  const TEXT = {
    set: () => 'That is a set: a pocket pair plus one on the board. Nobody sees it coming, so it wins big pots. (Trips are the opposite: the pair is on the board for everyone.)',
    trips: () => 'These are trips, not a set: the pair is on the board, so anyone holding that card has them too and the kicker decides. They are easy to spot, so keep the pot smaller.',
    multiway: () => 'The more players in the pot, the more likely someone really has it. Big bets in a crowded pot are rarely bluffs.',
    deep: x => `You are about ${Math.round(x.effBB)} big blinds deep. Deep, one pair is worth less than it looks: the pot can grow huge and you would be risking your stack for it.`,
    bluffneed: x => bluffLine(x)
  };
  /** x: { hole, board, street, head, toCall, bluffCatch, nOpp, effBB, tier, bluff:{pot,bet,outs,fmt} } -> { id, text } | null */
  function pick(x) {
    const st = x.board && x.board.length >= 3 ? setOrTrips(x.hole, x.board) : null;
    if (st) return { id: st, text: TEXT[st](x) };
    if (x.head === 'Semi-bluff or check' && x.bluff) return { id: 'bluffneed', text: TEXT.bluffneed(Object.assign({ street: x.street, nOpp: x.nOpp }, x.bluff)) };
    if (x.bluffCatch && x.nOpp >= 2) return { id: 'multiway', text: TEXT.multiway(x) };
    if (x.street !== 'preflop' && x.tier === 'one-pair' && x.effBB >= 150 && x.toCall > 0) return { id: 'deep', text: TEXT.deep(x) };
    return null;
  }

  /* ---------- 7. say each idea only a few times ---------- */
  const KEY = 'pokermania.taught.v1', MAX = 3;
  let mem = null;
  function store() { if (mem) return mem; try { mem = JSON.parse(root.localStorage.getItem(KEY) || '{}') || {}; } catch (e) { mem = {}; } return mem; }
  /** true if this idea should be shown for this decision (stamp = a string unique to the decision, so redraws do not use up a showing) */
  function teach(id, stamp) {
    const m = store(), e = m[id] || (m[id] = { n: 0, last: '' });
    if (e.last === stamp) return true;
    if (e.n >= MAX) return false;
    e.n++; e.last = stamp; try { root.localStorage.setItem(KEY, JSON.stringify(m)); } catch (err) { /* blocked */ }
    return true;
  }
  const resetTaught = () => { mem = {}; try { root.localStorage.removeItem(KEY); } catch (e) { /* none */ } };

  PM.coachInsight = { theirHands, yourOdds, because, move, setOrTrips, bluffNeed, drawEq, bluffLine, pick, teach, resetTaught, MAX };
})(typeof window !== 'undefined' ? window : globalThis);
