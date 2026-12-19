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
  /* the plain-words layer: how a hand is SPOKEN at a table, how strong it is in everyday words, and the one-line "say it like a regular" phrase */
  const RN = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten', 9: 'nine', 8: 'eight', 7: 'seven', 6: 'six', 5: 'five', 4: 'four', 3: 'three', 2: 'two' }, RP = { A: 'aces', K: 'kings', Q: 'queens', J: 'jacks', T: 'tens', 9: 'nines', 8: 'eights', 7: 'sevens', 6: 'sixes', 5: 'fives', 4: 'fours', 3: 'threes', 2: 'twos' };
  const spoken = c => c[0] === c[1] ? 'pocket ' + RP[c[0]] : RN[c[0]] + '-' + RN[c[1]] + (c[2] === 's' ? ' suited' : ' offsuit');
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const SEATSAY = { UTG: 'under the gun', 'UTG+1': 'early position', 'UTG+2': 'early position', MP: 'middle position', LJ: 'the lojack', HJ: 'the hijack', CO: 'the cutoff', BTN: 'the button', SB: 'the small blind', BB: 'the big blind' };
  const seatSay = p => SEATSAY[p] || p;
  /** a starting hand's strength in everyday words (pc is its percentile: 0 = best) */
  function strength(pc) {
    return pc <= 0.03 ? 'one of the very best starting hands' : pc <= 0.08 ? 'a premium hand' : pc <= 0.2 ? 'a strong hand' : pc <= 0.35 ? 'a good hand' : pc <= 0.45 ? 'a bit above average' : pc <= 0.55 ? 'about average' : pc <= 0.7 ? 'below average' : pc <= 0.85 ? 'weak' : 'one of the weakest starting hands';
  }
  /** the "your hand" bullet, in plain words, with the percentile as a footnote */
  function handLine(cls, pc, trait) {
    const w = strength(pc), meh = pc > 0.2 ? ` That can sound fine, but the players who stay in a pot hold better-than-average hands, so an average hand loses money over time.` : '';
    return `${cls} is ${w}: it beats ${Math.round((1 - pc) * 100)}% of starting hands.${meh}${trait ? ' It’s ' + trait + '.' : ''}`;
  }
  /** one sentence on why a weak hand is weak */
  function whyWeak(cls) {
    const hi = cls[0], lo = cls[1], pair = hi === lo, suited = cls[2] === 's', r2 = RK.indexOf(lo);
    if (pair) return 'a small pair mostly wins by flopping three of a kind, which is rare';
    if (!suited && (hi === 'A' || hi === 'K' || hi === 'Q') && r2 >= 3) return `if you pair your ${RN[hi]}, anyone holding a better ${RN[hi]} beats you, and they are the players who stay in`;
    if (suited) return 'even suited, it rarely turns into a hand worth the chips it costs from here';
    return 'two low cards that don’t connect or match in suit rarely turn into a strong hand';
  }
  /** "say it like a regular": the phrase a player would use for this decision, plus a one-line gloss of any slang in it */
  function say(kind, x) {
    const c = x.cls, h = spoken(c), seat = seatSay(x.pos), r = x.raiserPos ? seatSay(x.raiserPos) : '';
    switch (kind) {
      case 'open-fold': return { q: `“${cap(h)} is outside my ${seat} opening range. It’s a fold.”`, gloss: '“Opening range” = the hands you’re willing to raise with when nobody has entered the pot yet.' };
      case 'open-raise': return { q: `“Open-raise ${h} from ${seat}${x.mult ? ', about ' + x.mult + ' big blinds' : ''}.”`, gloss: '“Open” = be the first to raise.' };
      case 'iso': return { q: `“Iso-raise the limper${x.limpers > 1 ? 's' : ''} with ${h}.”`, gloss: '“Iso-raise” = raise to play against the weak limper alone. A “limp” is just calling the big blind.' };
      case 'bb-check': return { q: '“I’ll check my option.”', gloss: 'The big blind’s “option” is the right to check, or raise, when nobody has raised.' };
      case 'flat': return { q: `“I’ll flat the open from ${r} with ${h}.”`, gloss: '“Flat” = just call, without raising.' };
      case 'vs-fold': return { q: `“${cap(h)} is a fold ${r ? 'against an open from ' + r : 'against a raise'}.”`, gloss: '“Open” = the first raise before the flop.' };
      case 'reraise': return { q: `“Facing a 3-bet, ${h} is ${x.act === 'fold' ? 'a fold' : x.act === 'raise' ? 'a 4-bet' : 'a call'}.”`, gloss: '“3-bet” = a re-raise of an open. The blinds count as the 1st bet, the open is the 2nd.' };
    }
    return null;
  }

  /** the share of all hands you can sensibly continue with, given the situation (a threshold on the "top X% of hands" scale) */
  function threshold(x) {
    const open = PM.ranges ? PM.ranges.width(x.raiserPos, x.nPl) : 0.2, inPos = postIdx(x.pos) > postIdx(x.raiserPos);
    let t = open * (inPos ? 0.62 : 0.42);                                   // in position you realise more of your equity, so continue wider
    const behind = (x.behind || []).length; t *= Math.max(0.6, 1 - 0.12 * behind);   // every player still to act can squeeze you
    t += 0.025 * Math.min(2, x.callers || 0);                               // callers in front: bigger pot, better implied odds
    if (x.pair) { /* a pair's price is judged by stack depth below */ } else if (x.raiseBB >= 8) t *= 0.6; else if (x.raiseBB > 6) t *= 0.75; else if (x.raiseBB > 5) t *= 0.85; else if (x.raiseBB <= 3) t *= 1.1;   // a huge raise is a real hand
    if (x.need > 0.35) t *= 0.85;                                           // a poor price on top of that
    if (x.pair) t *= 1 + 0.2 * Math.min(2, x.callers || 0);                 // set-mining multiway: more players pay you off when you hit      // the bigger the raise, the less you can afford to see a flop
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
    const sit = Object.assign({}, x, { pair, raiseBB, dominated, deep: effBB >= 70, short: effBB < 30, suitedish: suited || pair || conn });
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
    pts.push(['Your hand', handLine(cls, x.pc, trait)]);
    const seatNm = x.pos === 'BTN' ? 'the button' : seatSay(x.pos), upside = pair ? (adj < 1 ? 'the chance to flop a set when the raise is small next to your stack' : 'that the raise is too big next to your stack to profitably chase a set') : suited && conn ? 'being suited and connected' : suited ? 'being suited' : 'being connected';
    const verdict = `Against a raise from ${rpos}, a sensible calling range from ${seatNm} is about the best ${pc(T.t)} of hands. ${cls} ${adj !== 1 ? `ranks about ${pc(pcE)} once you count ${upside}` : `ranks about ${pc(x.pc)}`}, ${call ? (score >= 1.25 ? 'so it’s comfortably inside that' : 'so it’s just inside that, and close') : (score >= 0.8 ? 'so it’s just outside that, and close' : 'so it’s well outside that')}.`;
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


  const FROM = ['UTG', 'HJ', 'CO', 'BTN'];
  /** nobody has raised yet (open / limped pot): explain the seat, who is left to act, the chart and the sizing */
  function readOpen(x) {
    const cls = x.cls, pair = cls[0] === cls[1], suited = cls[2] === 's', n = x.nPl, pos = x.pos, behind = x.behind || [], limpers = x.limpers || 0;
    const inChart = PM.ranges.open(pos, cls, n), width = PM.ranges.width(pos, n), pts = [];
    const nb = behind.length, S = SEAT[pos] || pos;
    pts.push(['Your seat', pos === 'BTN' ? 'You’re on the button: the best seat. Only the two blinds are left to act, and after the flop you act last on every street (so you see what everyone does first). That’s why the button can play the most hands.'
      : pos === 'CO' ? 'You’re in the cutoff, the seat right before the button. Only the button and the blinds are left to act, and you’ll often act after most of your opponents once the flop is out, so you can play more hands than from an early seat.'
      : pos === 'SB' ? 'You’re in the small blind: you already paid half a blind, but you’ll act first after the flop against whoever calls, which is a real handicap. Raise or fold is usually better than just completing.'
      : pos === 'BB' ? 'You’re in the big blind: you already posted a full blind, and you close the preflop action, but you act first after the flop.'
      : `You’re ${S}. ${nb} players are still to act behind you, so there’s a good chance one of them has a real hand. That’s why early seats open only strong hands.`]);
    if (pos !== 'BB' && nb) pts.push(['Behind you', `${nb === 1 ? behind[0] + ' is' : behind.slice(0, -1).join(', ') + ' and ' + behind[nb - 1] + ' are'} still to act. ${nb <= 3 ? 'The fewer players behind you, the likelier everyone folds and you win the blinds.' : 'With this many players behind you, someone is more likely to have a real hand, so you need a hand that holds up.'}${inChart ? '' : ' Even then, a raise only works if you can stand being called, and this hand can’t.'}`]);
    if (limpers) pts.push(['Limpers', `${limpers} player${limpers > 1 ? 's' : ''} limped in. Limpers show weak or uncertain hands, so raising takes the initiative and isolates you against fewer, weaker players. Add one big blind to your raise for each limper.`]);
    const top = pc(x.pc), trait = pair ? 'a pair' : suited ? 'suited' : 'offsuit';
    pts.push(['Your hand', handLine(cls, x.pc, trait === 'a pair' ? 'a pair' : trait)]);
    const earliest = FROM.find(p => PM.ranges.open(p, cls, n)), wid = pc(width);
    const where = inChart ? (earliest && earliest !== pos ? ` It’s also a raise from as early as ${SEAT[earliest].replace(/ \(.*/, '')}.` : earliest === pos ? ` This is about as early as you can open it: from a seat earlier than this, it’s a fold.` : '')
      : (earliest ? ` It becomes a raise from ${SEAT[earliest].replace(/ \(.*/, '')} and later, but not from here.` : ' It’s too weak to open from any seat.');
    pts.push(['Putting it together', `Regulars open roughly the best ${wid} of hands from ${pos === 'BTN' ? 'the button' : seatSay(pos)}. ${cls} is ${inChart ? 'inside that' : 'outside that'}${inChart ? '' : ', so it’s a fold'}.${where}`]);
    if (inChart && x.canRaise) pts.push(['Sizing', `Raise to ${x.fmt(x.openTo)} (${(x.openTo / x.bb).toFixed(1)}x). At low-stakes live tables callers come cheap, so a bigger raise (about 4–5 big blinds, plus one per limper) thins the field and builds the pot when you’re ahead. Limping just invites cheap callers and takes away your initiative.`]);
    return pts;
  }
  /** a re-raise or more is in front of you: the range, the price relative to your stack, and position */
  function readReraise(x) {
    const cls = x.cls, effBB = Math.round(x.eff / x.bb), pts = [];
    pts.push(['What a re-raise means', x.raises >= 3 ? 'A re-raise of a re-raise is almost always aces, kings or ace-king at low-stakes tables. It’s the strongest signal in poker.' : 'A re-raise after an open usually shows a strong hand (queens or better, ace-king, sometimes ace-queen). Most players at this level don’t bluff here.']);
    const commit = x.toCall / Math.max(1, x.eff), spr = (x.pot + x.toCall) > 0 ? (x.eff - x.toCall) / (x.pot + x.toCall) : 0;
    pts.push(['The price', `Calling costs ${x.fmt(x.toCall)}, about ${Math.round(commit * 100)}% of your ~${effBB} big-blind stack, to win ${x.fmt(x.pot)}. ${commit > 0.3 ? 'That’s a big piece of your stack, so you’re close to committed if you call.' : 'You’d still have room to play after the flop, which matters for hands that win by hitting.'} Stack to pot after calling is about ${spr.toFixed(1)}.`]);
    pts.push(['Your hand', `${cls} is ${strength(x.pc)} (it beats ${Math.round((1 - x.pc) * 100)}% of starting hands). ${x.pc <= 0.03 ? 'It’s one of the very best hands, so you want the chips in.' : x.pc <= 0.06 ? 'It’s strong, but against a re-raising range it’s often behind or flipping.' : 'It’s a hand that plays well against weak ranges, not against one that re-raises.'}`]);
    pts.push(['Position', x.inPos ? 'You act last after the flop, which helps you get to showdown cheaply.' : 'You’ll act first after the flop, which makes it harder to continue without a strong hand.']);
    return pts;
  }

  function html(points, extra) {
    return `<ul class="cwhy">${points.map(p => `<li><b>${p[0]}.</b> ${p[1]}</li>`).join('')}</ul>${extra || ''}`;
  }
  /** tournament short stack (M about 10 or less): push-or-fold advice from the shared chart, with the tournament reasons spelled out */
  function readPush(x) {
    const T = PM.tourney, cls = x.cls, pos = x.pos, M = Math.max(0.5, x.M), pts = [], pushR = T.pushPct(M, pos), pcv = x.pc, callR = Math.min(0.75, T.callPct(M, pos) * (x.odds ? Math.max(0.8, Math.min(2.5, x.odds / 4)) : 1)), top = pcv <= 0.04;
    const facing = x.raises > 0, shove = !facing && pcv <= pushR, callOff = facing && pcv <= callR, tc = x.ctx || {}, bub = tc.n > tc.paid && tc.n <= tc.paid + 4;
    pts.push(['Your stack', `You have about ${Math.round(M)} rounds of blinds (M ${Math.round(M)}). A raise from you would put in a big share of your stack, so every decision is shove or fold: calling and then folding to a re-raise burns chips you cannot spare.`]);
    pts.push(['Your hand', `${cls} is in the top ${pc(pcv)} of starting hands.`]);
    pts.push([facing ? 'Calling a shove' : 'Shoving range', facing ? `With M ${Math.round(M)} you can call an all-in with roughly the top ${pc(callR)}, much tighter than a shove, because they have a real hand more often than not.` : `From ${SEAT[pos] || pos} at M ${Math.round(M)}, shoving the top ${pc(pushR)} of hands is profitable: the blinds are worth stealing, and you fold equity (they must fold or risk their stack) does a lot of the work.`]);
    if (pos === 'BTN' || pos === 'SB') pts.push(['Position', pos === 'BTN' ? 'On the button only the two blinds can wake up with a hand, so the range is widest here.' : 'In the small blind only the big blind is left to act, so you can shove very wide.']);
    if (bub) pts.push(['The bubble', `${tc.n - tc.paid} more eliminations and everyone left is paid. Everyone is scared of busting now: your shove gets folds, and a call-off is worth even less. Folding marginal hands is cheap; losing a coin flip here costs your whole tournament.`]);
    const free = x.toCall === 0, noRaise = x.canRaise === false;
    const act = free ? (top && !noRaise ? 'raise' : 'check') : noRaise ? (callOff || shove ? 'call' : 'fold') : facing ? (callOff ? (top ? 'raise' : 'call') : 'fold') : (shove ? 'raise' : 'fold'), close = Math.abs(pcv - (facing ? callR : pushR)) < (facing ? callR : pushR) * 0.2;
    const head = act === 'raise' ? (facing ? 'Re-shove (all-in)' : 'Shove (all-in)') : act === 'call' ? (noRaise || facing ? 'Call all-in' : 'Call') : act === 'check' ? 'Check' : 'Fold';
    const plain = act === 'check' ? `You can see the flop for free from the big blind. With M ${Math.round(M)} you could shove ${cls} to take the pot now, but a free flop is usually better unless you want to push someone out; the shoving range from here is the top ${pc(pushR)}.` : act === 'raise' ? `${cls} is inside the shoving range for M ${Math.round(M)} from ${pos}. Move all-in: ${x.fmt(x.maxTo)}.` : act === 'call' ? `${cls} is strong enough to call off at M ${Math.round(M)}.` : facing ? `${cls} is outside the calling range at M ${Math.round(M)}. Let this one go and wait for a better spot.` : `${cls} is just outside the shoving range from ${pos} at M ${Math.round(M)}. Fold now and shove the next good one; as M falls the range widens quickly.`;
    return { cls: act, act, head, plain, close, points: pts };
  }
  PM.coachPre = { read, readOpen, readReraise, readPush, html, threshold, say, spoken, whyWeak, strength, seatSay };
})(typeof window !== 'undefined' ? window : globalThis);
