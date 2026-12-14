/* Preflop situation reader: facing ONE raise. Instead of a fixed hand list it weighs who raised from where, how wide that player's range is,
   your seat relative to theirs, who is still to act behind you, the price and the stack depth, then explains each factor in plain words.
   It also says what would change the answer ("from UTG this is a fold"), because the point is to teach what to think about. */
(function (root) {
  'use strict';
  const PM = root.PM || (root.PM = {});
  const SEAT = {
    UTG: 'under the gun (the first seat to act)', 'UTG+1': 'one seat after under the gun', 'UTG+2': 'early-middle position', MP: 'middle position', LJ: 'the lojack', HJ: 'the hijack (two seats before the button)',
    CO: 'the cutoff (the seat right before the button)', BTN: 'the button', SB: 'the small blind', BB: 'the big blind'
  };
  // order in which seats act after the flop, first to last (the blinds act first, the button last)
  const POST = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN'];
  const postIdx = p => POST.indexOf(p);
  const pc = v => (v * 100 < 10 ? (v * 100).toFixed(1) : Math.round(v * 100)) + '%';
  const RK = 'AKQJT98765432';

  /** the share of all hands you can sensibly continue with, given the situation (a threshold on the "top X% of hands" scale) */
  function threshold(x) {
    const open = PM.ranges ? PM.ranges.width(x.raiserPos, x.nPl) : 0.2, inPos = postIdx(x.pos) > postIdx(x.raiserPos);
    let t = open * (inPos ? 0.62 : 0.42);                                   // in position you realise more of your equity, so continue wider
    const behind = (x.behind || []).length; t *= Math.max(0.6, 1 - 0.12 * behind);   // every player still to act can squeeze you
    t += 0.025 * Math.min(2, x.callers || 0);                               // callers in front: bigger pot, better implied odds
    if (x.raiseBB > 5) t *= 0.85; else if (x.raiseBB <= 3) t *= 1.1;      // the bigger the raise, the less you can afford to see a flop
    if (x.deep) t *= 1.1; else if (x.short) t *= 0.8;
    if (x.dominated) t *= 0.85;
    if (x.pos === 'BB' && x.need <= 0.3) t *= 1.3;                          // a blind already in, and a discount on the call
    return { t, inPos, open, behind };
  }

  function read(x) {
    const cls = x.cls, hi = cls[0], lo = cls[1], pair = hi === lo, suited = cls[2] === 's', r1 = RK.indexOf(hi), r2 = RK.indexOf(lo);
    const gap = Math.abs(r1 - r2), conn = !pair && gap <= 2 && r2 <= 9;
    const dominated = !pair && !suited && (hi === 'A' || hi === 'K' || hi === 'Q') && r2 >= 3 && !(hi === 'A' && lo === 'K') && !(hi === 'A' && lo === 'Q');   // e.g. ATo, KJo, QTo: often beaten by the same card with a better kicker
    const effBB = x.eff / x.bb, raiseBB = (x.toCall + (x.myBet || 0)) / x.bb;
    const sit = Object.assign({}, x, { raiseBB, dominated, deep: effBB >= 70, short: effBB < 30, suitedish: suited || pair || conn });
    // the 'top X%' ranking comes from raw equity, which undersells suited and connected hands that win big pots, so credit them
    const ratio = x.toCall > 0 ? x.eff / x.toCall : 99, adj = pair ? (ratio >= 15 ? 0.6 : ratio >= 10 ? 0.85 : 1.6) : suited && conn ? 0.3 : suited ? 0.72 : conn ? 0.85 : 1, pcE = x.pc * adj;
    const T = threshold(sit), score = pcE > 0 ? T.t / pcE : 9;
    const call = score >= 1, close = (score >= 0.8 && score < 1.25) || (dominated && call && score < 1.6);
    // what the same hand would do if the raise came from somewhere else (the "why position matters" line)
    const alt = (p) => { const t = threshold(Object.assign({}, sit, { raiserPos: p })); return { t: t.t, call: t.t / pcE >= 1 }; };
    const early = alt('UTG'), late = alt('BTN');   // (same scale as above)
    const pts = [];
    const rname = x.raiserName || 'The raiser', rpos = x.raiserPos;
    const rdesc = T.open <= 0.17 ? 'a tight range' : T.open <= 0.26 ? 'a moderate range' : 'a wide range';
    pts.push(['Who raised', `${rname} raised from ${SEAT[rpos] || rpos}. That seat opens roughly ${pc(T.open)} of hands, ${rdesc}${T.open > 0.26 ? ', so plenty of what they hold is weak or marginal' : T.open <= 0.17 ? ', so they usually have a real hand' : ''}. Live low-stakes games often open wider than that.`]);
    const myseat = SEAT[x.pos] || x.pos;
    pts.push(['Your seat', T.inPos
      ? `You’re ${myseat === 'the button' ? 'on the button' : 'in ' + myseat}, so after the flop you act after ${rname} on every street. Seeing their move first is worth real money, so you can call with more hands than you could out of position.`
      : x.pos === 'BB' ? `You’re in the big blind: you already paid ${x.bbPaid ? x.fmt(x.bbPaid) : 'a blind'}, which gives a discount, but you’ll act first after the flop, which is a handicap.`
        : `You’re ${x.pos === 'SB' ? 'in the small blind' : 'in ' + myseat} and ${rname} acts after you on every street. Playing first is a handicap, so you need a stronger hand to continue.`]);
    if (T.behind) pts.push(['Behind you', `${x.behind.length > 1 ? x.behind.slice(0, -1).join(', ') + ' and ' + x.behind[x.behind.length - 1] : x.behind[0]} still ${x.behind.length > 1 ? 'have' : 'has'} to act. ${x.behind.length > 1 ? 'Any of them' : 'They'} could re-raise and squeeze you out, and you’d lose the ${x.fmt(x.toCall)} you called. That risk makes marginal hands worth less.`]);
    else pts.push(['Behind you', 'Nobody is left to act behind you, so there’s no squeeze risk: once you call, you just see the flop.']);
    if (x.callers) pts.push(['Callers', `${x.callers} player${x.callers > 1 ? 's' : ''} already called, which makes the pot bigger and improves your odds a little, but also means more people to beat after the flop.`]);
    pts.push(['The price', `${x.fmt(x.toCall)} to win ${x.fmt(x.pot)}: you need about ${pc(x.need)} to break even on pure pot odds. That is against a random hand; against a real range you’ll win less often. ${sit.deep ? `You’re ~${Math.round(effBB)} big blinds deep, so a hand that can win a big pot (suited, connected, a pair) gets a bonus.` : sit.short ? `You’re only ~${Math.round(effBB)} big blinds deep, so there’s little extra to win when you hit.` : ''}`.trim()]);
    const trait = pair ? 'a pair wins by flopping a set, so it likes a cheap price and deep stacks'
      : dominated ? 'offsuit, so it’s often dominated: if they hold the same top card with a better kicker you lose a lot when you hit'
        : suited && conn ? 'suited and connected, which makes straights and flushes and wins big pots when it hits'
          : suited ? 'suited, so it gains flush draws and some implied odds' : conn ? 'connected, so it can make straights' : 'a plain offsuit hand with little to make it special';
    pts.push(['Your hand', `${cls} is in the top ${pc(x.pc)} of starting hands, and it’s ${trait}.`]);
    const verdict = `From ${x.pos === 'BTN' ? 'the button' : x.pos} against a ${rpos} raise you can continue with roughly the top ${pc(T.t)} of hands. ${cls} ${adj !== 1 ? `counts as about the top ${pc(pcE)} once ${pair ? (adj < 1 ? 'you credit it for the chance to flop a set when the price is small next to your stack' : 'you count that the raise is too big next to your stack to profitably chase a set') : 'you credit it for being ' + (suited && conn ? 'suited and connected' : suited ? 'suited' : 'connected')}` : `is the top ${pc(x.pc)}`}, ${call ? (score >= 1.25 ? 'comfortably inside that' : 'just inside that, so it’s close') : (score >= 0.8 ? 'just outside that, so it’s close' : 'well outside that')}.`;
    let flip = '';
    if (rpos !== 'UTG' && call && !early.call) flip = ` If the same raise came from under the gun (a tighter range) this would be a fold.`;
    else if (rpos !== 'BTN' && !call && late.call && rpos !== 'SB') flip = ` Against a button raise (a much wider range) it would be a call.`;
    pts.push(['Putting it together', verdict + flip]);
    if (call) {
      const plan = pair ? 'Plan: you’re hoping to flop a set. If you miss, give up to a bet unless it’s a rare good board.'
        : hi === 'A' && !suited ? 'Plan: you want to flop an ace with a good kicker or two pair. If you hit top pair but they keep betting, be careful: you’re often behind a better ace. Don’t pay off big bets with a weak kicker.'
          : suited ? 'Plan: look to flop a pair, a flush draw or a straight draw. Without one, fold to a bet instead of chasing.' : 'Plan: you want a strong pair or better on the flop. If you miss, don’t keep calling.';
      pts.push(['If you call', plan]);
    }
    return { act: call ? 'call' : 'fold', close, score, thr: T.t, points: pts, dominated };
  }

  function html(points, extra) {
    return `<ul class="cwhy">${points.map(p => `<li><b>${p[0]}.</b> ${p[1]}</li>`).join('')}</ul>${extra || ''}`;
  }
  PM.coachPre = { read, html, threshold };
})(typeof window !== 'undefined' ? window : globalThis);
