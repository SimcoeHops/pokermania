/* Dealer commentary: every line carries a genuinely useful fact (pot odds, board texture, who's all-in, what beat what),
   then, some of the time, a dry, self-deprecating, mildly snobby aside about the table. Optional speech via the browser's built-in TTS. */
(function (root) {
  'use strict';
  const PM = root.PM, R = PM.rng, C = PM.cards;
  const fmt = n => '$' + Math.round(n).toLocaleString('en-US');
  const cardTxt = c => C.RANKS[c >> 2].replace('T', '10') + C.SUIT_SYM[c & 3];
  const pct = x => Math.round(x * 100) + '%';

  /* no-repeat joke decks: shuffled, drawn until exhausted, then reshuffled */
  function deck(arr) { let d = []; return () => { if (!d.length) d = R.shuffle(arr.slice()); return d.pop(); }; }

  const L = PM.commentaryLines || {}, J = {};
  Object.keys(L).forEach(k => { J[k] = deck(L[k]); });
  ['start', 'flop', 'turn', 'river', 'allin', 'bigpot', 'smallpot', 'freefold', 'straddle', 'twice', 'rake', 'lose', 'win', 'fold'].forEach(k => { if (!J[k]) J[k] = () => ''; });
  const pickT = arr => arr[R.randInt(arr.length)]; // phrasing variants for the factual half, so repeats read differently
  let curDealer = null; const basic = () => PM.commentary && PM.commentary.basic !== false;   // 'Basics': the cards, the pot and who won; no board reading, odds talk or asides
  const dealerQuip = () => (curDealer && curDealer.quips && R.rand() < 0.22 ? curDealer.quips[R.randInt(curDealer.quips.length)] : null);
  const maybe = (p, fn) => (R.rand() < p ? (dealerQuip() || fn()) : null);
  /** the aside for a moment: this dealer's own bank first (generated offline, filled with real slots), then the built-in jokes */
  const T_ = PM.talk;
  const aside = (p, moment, extra, legacy) => { if (R.rand() >= p) return null; const t = T_ && T_.dealer(moment, extra); return t || dealerQuip() || (legacy ? legacy() : null); };
  const money = n => fmt(n);
  const join = (a, b) => (b ? a + '\u2016' + b : a);
  /* voice cue: which whole recorded clips (if any) say the factual half of the line just built; the UI collects it with takeCue() */
  let cue = null;
  const setCue = refs => { cue = { fact: refs.filter(Boolean) }; };
  const takeCue = () => { const c = cue; cue = null; return c; };

  /* ------- board reading (the "helpful" half) ------- */
  const T = { f5: ['Five to a flush on board; anyone with that suit has it.', 'p_texture_01'], f4: ['Four to a flush; one card of that suit makes it.', 'p_texture_02'], mono: ['Monotone: a flush is possible right now.', 'p_texture_03'],
    f3: ['Three of one suit: a flush is possible.', 'p_texture_04'], f2: ['Two of one suit, so flush draws are out there.', 'p_texture_05'], pair: ['The board is paired, so trips and full houses are possible and bluffs get cheaper.', 'p_texture_06'],
    c2: ['Very connected, so straight draws are everywhere.', 'p_texture_07'], c1: ['Somewhat connected.', 'p_texture_08'], dry: ['Dry and disconnected, which favors whoever raised before the flop.', 'p_texture_09'], same: ['The board barely changed.', 'p_texture_10'] };
  function textureBits(board) { // up to two fixed sentences; each has a recorded clip of exactly the same wording
    const t = PM.odds.texture(board); if (board.length < 3) return [];
    const bits = [];
    if (t.maxSuit >= 5) bits.push(T.f5); else if (t.maxSuit === 4) bits.push(T.f4);
    else if (t.maxSuit === 3) bits.push(board.length === 3 ? T.mono : T.f3);
    else if (t.maxSuit === 2 && board.length === 3) bits.push(T.f2);
    if (t.paired) bits.push(T.pair);
    if (t.conn >= 1.5) bits.push(T.c2); else if (t.conn >= 1 && !t.paired) bits.push(T.c1);
    if (!bits.length) bits.push(board.length === 3 ? T.dry : T.same);
    return bits.slice(0, 2);
  }
  const textureLine = board => textureBits(board).map(b => b[0]).join(' ');

  /* ------- events ------- */
  function handStart(g) {
    cue = null;
    if (basic() && ![10, 25, 50, 100, 150, 200].includes(g.handNo)) return null;
    const btn = g.seats[g.button], name = btn.isHuman ? 'You have' : btn.name + ' has', nm2 = btn.isHuman ? 'You are' : btn.name + ' is';
    const t = pickT([`Hand ${g.handNo}. ${name} the button; blinds ${fmt(g.sb)}/${fmt(g.bb)}.`, `New hand, number ${g.handNo}. ${nm2} on the button, and the blinds are ${fmt(g.sb)} and ${fmt(g.bb)}.`,
      `Blinds are ${fmt(g.sb)}/${fmt(g.bb)} this hand, with the button on ${btn.isHuman ? 'you' : btn.name}.`, `Hand ${g.handNo}: ${fmt(g.sb)} small blind, ${fmt(g.bb)} big blind, button ${btn.isHuman ? 'with you' : 'at ' + btn.name}.`]);
    const ms = [10, 25, 50, 100, 150, 200].includes(g.handNo);
    return join(t, ms ? (aside(1, 'milestone', { n: String(g.handNo) }, J.start)) : aside(0.5, 'deal_start', { n: String(g.handNo) }, J.start));
  }
  function street(g, d) {
    cue = null;
    const board = g.board, cards = d.cards.map(cardTxt).join(' ');
    if (basic()) { setCue(d.street === 'flop' ? ['frag/p_street_01'] : [d.street === 'turn' ? 'frag/p_street_02' : 'frag/p_street_03', d.cards.length === 1 && PM.voice ? PM.voice.cardRef(d.cards[0]) : null]); return (d.street === 'flop' ? 'Flop' : d.street === 'turn' ? 'Turn' : 'River') + `: ${cards}.`; }
    if (d.street === 'flop') { const tb = textureBits(board); setCue(['frag/p_street_01'].concat(tb.map(b => 'frag/' + b[1]))); const tx = PM.odds.texture(board); return join(`Flop: ${cards}. ${textureLine(board)}`, aside(0.5, tx.maxSuit >= 3 ? (tx.maxSuit === 3 && board.length === 3 ? 'flop_flush' : 'flop_flush') : tx.paired ? 'flop_paired' : tx.conn >= 1 ? 'flop_wet' : 'flop_dry', {}, J.flop)); }
    const prev = board.slice(0, -1), t = PM.odds.texture(board), tp = PM.odds.texture(prev);
    const bits = [], refs = []; if (t.maxSuit > tp.maxSuit && t.maxSuit >= 3) { bits.push('that card adds to the flush possibilities'); refs.push('frag/p_street_06'); } if (t.paired && !tp.paired) { bits.push('it paired the board'); refs.push('frag/p_street_07'); }
    if (!bits.length) refs.push(d.street === 'river' ? 'frag/p_street_04' : 'frag/p_street_05');
    setCue([d.street === 'turn' ? 'frag/p_street_02' : 'frag/p_street_03', d.cards.length === 1 ? PM.voice && PM.voice.cardRef(d.cards[0]) : null].concat(refs));
    const head = (d.street === 'turn' ? 'Turn' : 'River') + `: ${cards}.`;
    const body = bits.length ? bits.join('; ') + '.' : d.street === 'river' ? 'Last card: no more draws, only decisions.' : 'The picture is mostly unchanged.';
    const scare = d.street === 'river' && (t.maxSuit >= 4 || t.conn >= 2 || (t.paired && !tp.paired)), mom = scare ? 'river_scare' : d.street === 'turn' ? 'turn_card' : 'river_card';
    return join(head + ' ' + body.charAt(0).toUpperCase() + body.slice(1), aside(scare ? 0.6 : 0.4, mom, {}, d.street === 'turn' ? J.turn : J.river));
  }
  function allIn(seat, a, g) {
    cue = null;
    const who = seat.isHuman ? 'You are' : seat.name + ' is', live = g.inHand().length;
    if (basic()) return `${who} all-in for ${fmt(a.to)}.`;
    const facing = a.to > g.bb * 25 ? ' That is a lot of chips; the other players now need real equity to continue.' : '';
    const t = pickT([`${who} all-in for ${fmt(a.to)}, with ${live} still in the hand.`, `All-in: ${seat.isHuman ? 'you push' : seat.name + ' pushes'} ${fmt(a.to)}. ${live} players remain.`, `${fmt(a.to)} goes in from ${seat.isHuman ? 'you' : seat.name}, all-in, with ${live} left to act or already in.`]);
    return join(t + facing, aside(0.6, 'allin', { opp: seat.isHuman ? 'you' : (seat.persona && seat.persona.short) || seat.name, amt: money(a.to) }, J.allin));
  }
  function heroTurn(info, g) {
    cue = null;
    if (!info || basic()) return null;
    if (info.toCall > 0) {
      const need = info.toCall / ((info.callPot || g.pot) + info.toCall);
      return pickT([`Action's on you: ${fmt(info.toCall)} to call into ${fmt((info.callPot || g.pot))}. You need about ${pct(need)} equity to break even.`, `It costs ${fmt(info.toCall)} to see this through, into a pot of ${fmt((info.callPot || g.pot))}; the math says you need roughly ${pct(need)} to call profitably.`,
        `Your decision: ${fmt(info.toCall)} to call. Pot odds ${((info.callPot || g.pot) / info.toCall).toFixed(1)} to 1, so you need about ${pct(need)} equity.`, `${fmt(info.toCall)} to call, ${fmt((info.callPot || g.pot))} in the middle. Break-even equity is ${pct(need)}.`]);
    }
    return null;
  }
  function heroFold(info) { cue = null; if (basic()) return null; if (info && info.toCall === 0) { setCue(['frag/p_award_14']); return join('Note: checking was free there.', aside(1, 'freefold', {}, J.freefold)); } return aside(0.15, 'hero_folds', {}, null); }
  function award(d, g) {
    cue = null;
    const sum = {}; d.awards.forEach(a => { sum[a.seat.id] = (sum[a.seat.id] || 0) + a.amount; });
    const ids = Object.keys(sum), mainA = d.awards.find(a => a.pot === 0) || d.awards[0], chop = d.awards.some(a => d.awards.some(b => b !== a && b.pot === a.pot && b.run === a.run)), w = chop ? g.seats[ids[0]] : mainA.seat, tot = d.awards.reduce((a, x) => a + x.amount, 0), who = w.isHuman ? 'You win' : w.name + ' wins';
    let head;
    if (!d.showdown) head = pickT([`${who} ${fmt(sum[w.id])} uncontested.`, `Everyone else folded; ${w.isHuman ? 'you take' : w.name + ' takes'} ${fmt(sum[w.id])}.`, `${w.isHuman ? 'You scoop' : w.name + ' scoops'} ${fmt(sum[w.id])} without a showdown.`]);
    else if (chop) head = `Split pot: ${ids.map(i => (g.seats[i].isHuman ? 'You' : g.seats[i].name)).join(' and ')} chop it.`;
    else { const a = d.awards.find(x => x.seat === w); head = pickT([`${who} ${fmt(sum[w.id])}${a && a.hand ? ' with ' + a.hand : ''}.`, `${w.isHuman ? 'You take' : w.name + ' takes'} it: ${fmt(sum[w.id])}${a && a.hand ? ', ' + a.hand : ''}.`, `${a && a.hand ? a.hand.charAt(0).toUpperCase() + a.hand.slice(1) + ' wins it for ' : 'Pot goes to '}${w.isHuman ? 'you' : w.name}${a && a.hand ? ':' : ' for'} ${fmt(sum[w.id])}.`]); }
    if (!chop && !w.isHuman && w.persona) { // 'Marty wins the pot.' is one clip; at showdown the hand's name follows it as another
      const cat = d.showdown ? PM.eval.catOf(w.score) : -1, HN = { 0: 'high_card', 1: 'pair', 2: 'two_pair', 4: 'straight', 5: 'flush', 6: 'full_house', 8: ((w.score >> 16) & 15) === 12 ? 'royal_flush' : 'straight_flush' };
      setCue([(w.persona.alias || w.persona.cast) ? null : 'namewin/win_' + w.persona.id, HN[cat] ? 'frag/h_' + HN[cat] : null]);
    }
    const big = tot > g.bb * 40, D = T_ && T_.drama && T_.drama(), nm = s => (s ? (s.isHuman ? 'you' : (s.persona && s.persona.short) || s.name) : ''), base = { pot: money(tot), hand: D && D.winHand || (a0 => a0 && a0.hand ? PM.drama.phrase(a0.hand) : '')(d.awards.find(x => x.seat === w)), opp: nm(w) };
    let tail = null;
    const DM = { bad_beat: ['bad_beat', { opp: nm(D && D.loser) }], cooler: ['cooler', { opp: nm(D && D.loser) }], caught_bluff: ['bluff_called', { opp: nm(D && D.bluffer) }], hero_call: ['hero_call_right', {}], bluff_worked: ['bluff_worked', {}], chop: ['chop', {}], bust: ['bust', { opp: nm(D && D.bust && D.bust[0]) }] };
    if (D && D.kinds.length) { const k = DM[D.kinds[0]]; if (k) tail = aside(0.95, k[0], Object.assign({}, base, k[1]), null); }
    if (!tail) {
      const CATM = { 2: 'win_two_pair', 3: 'win_trips', 4: 'win_straight', 5: 'win_flush', 6: 'win_full_house', 7: 'win_quads', 8: 'win_quads' }, wc = d.showdown ? PM.eval.catOf(w.score) : -1;
      tail = d.twice ? aside(0.6, 'run_twice', base, J.twice) : d.rake > 0 && R.rand() < 0.25 ? aside(1, 'rake', base, J.rake) : (CATM[wc] && wc >= 4 && R.rand() < 0.6) ? aside(1, CATM[wc], base, null)
        : big ? aside(0.6, 'bigpot', base, J.bigpot) : !d.showdown ? aside(0.35, w.isHuman ? 'hero_wins' : 'smallpot', base, () => (tot > g.bb * 8 ? J.fold() : J.smallpot()))
        : (w.isHuman ? aside(0.35, 'hero_wins', base, J.win) : aside(0.35, g.seats[0].folded ? 'smallpot' : 'hero_loses', base, J.lose));
    }
    return basic() ? head : join(head, tail);
  }
  function rules(kind) { cue = null; return kind === 'straddle' ? (aside(1, 'straddle', {}, J.straddle)) : null; }

  /* ------- optional speech ------- */
  let voices = [];
  function loadVoices() { try { voices = root.speechSynthesis ? root.speechSynthesis.getVoices() : []; } catch (e) { voices = []; } }
  if (root.speechSynthesis) { loadVoices(); try { root.speechSynthesis.onvoiceschanged = loadVoices; } catch (e) { /* ignore */ } }
  function speak(text, dealer) {
    if (!root.speechSynthesis || !text) return;
    try {
      root.speechSynthesis.cancel();
      const clean = text.replace(/\u2016/g, ' ... ').replace(/♠/g, ' spades').replace(/♥/g, ' hearts').replace(/♦/g, ' diamonds').replace(/♣/g, ' clubs').replace(/\$(\d[\d,]*)/g, '$1 dollars').replace(/\b10\b/g, 'ten');
      const u = new root.SpeechSynthesisUtterance(clean); u.pitch = dealer ? dealer.pitch : 1; u.rate = dealer ? dealer.rate : 1; u.volume = 0.9;
      const en = voices.filter(v => /^en/i.test(v.lang)); if (en.length) u.voice = en[(dealer ? dealer.id.length : 0) % en.length];
      root.speechSynthesis.speak(u);
    } catch (e) { /* speech unavailable */ }
  }
  function stop() { try { root.speechSynthesis && root.speechSynthesis.cancel(); } catch (e) { /* ignore */ } }

  const setDealer = d => { curDealer = d; };
  PM.commentary = { setDealer, handStart, street, allIn, heroTurn, heroFold, award, rules, textureLine, speak, stop, takeCue };
})(typeof window !== 'undefined' ? window : globalThis);
