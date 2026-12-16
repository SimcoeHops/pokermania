/* Table talk. The lines are pre-written (assets/lines/<speaker>.js, generated offline by tools/gen_lines.js), so the game needs no language-model service at play time:
   this file only loads the few banks the table needs, notices what is happening in the hand, and picks a fitting line, filling in {slots} from the real game state.
   Nothing is ever repeated until a bank runs dry, and who speaks, how often and in reply to whom is decided here. */
(function (root) {
  'use strict';
  const PM = root.PM, R = PM.rng, SPEC = PM.talkSpec, BOT = SPEC.BOT, DEALER = SPEC.DEALER;
  const fmt = n => '$' + Math.round(n).toLocaleString('en-US');
  const cardTxt = c => PM.cards.RANKS[c >> 2].replace('T', '10') + PM.cards.SUIT_SYM[c & 3];
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

  /* ---------- banks: registration, loading, picking ---------- */
  const banks = {}, loading = {}, recent = [], used = new Set(), hasGram = new Set();   // hasGram: ids that came with grammar fragments (the newer cast are hand-written and have none)
  function reg(id, lines, prem, frags) {
    if (frags && PM.gram) { PM.gram.voice(id, frags); hasGram.add(id); }
    const b = banks[id] = banks[id] || {}, add = (src, isPrem) => Object.keys(src || {}).forEach(k => { (b[k] = b[k] || []); src[k].forEach(t => b[k].push({ t, s: (t.match(/\{(\w+)\}/g) || []).map(x => x.slice(1, -1)), p: isPrem })); });
    add(lines, false); add(prem, true);
  }
  const has = id => !!banks[id];
  const stamp = () => (typeof window !== 'undefined' && window.PM_V) ? '?v=' + window.PM_V : '';
  function load(ids) {
    if (typeof document === 'undefined') return Promise.resolve();
    const inCast = id => !!(PM.cast && PM.cast.CAST && PM.cast.CAST.some(c => c.id === id));   // the newer cast ships as one bundle, not 24 files
    return Promise.all(ids.filter(id => id && !banks[id] && !/^(host|friend)/.test(id)).map(id => { const key = inCast(id) ? '_cast' : id; return loading[key] || (loading[key] = new Promise(res => {
      const s = document.createElement('script'); s.src = 'assets/lines/' + key + '.js' + stamp(); s.async = true; s.onload = s.onerror = () => res(); document.head.appendChild(s);
    })); }));
  }
  const P_GRAM = 0.4;   // share of lines assembled from the grammar rather than taken whole from the bank
  function gramLine(id, moment, ctx) {
    if (!PM.gram || !hasGram.has(id)) return null; const g = S.game, kind = g && g.dealer && g.dealer.id === id ? 'd' : 'b';
    for (let i = 0; i < 3; i++) { const t = PM.gram.make(id, kind, moment, ctx, g); if (t && !recent.includes(t)) { recent.push(t); if (recent.length > 140) recent.shift(); return t; } }
    return null;
  }
  /* "{opp} takes down $237" reads wrongly when {opp} is the human ("you takes down"): skip lines that put a third-person verb or 's after a slot whose value is "you" */
  function youClash(t, ctx) { for (const k in ctx) if (String(ctx[k]).toLowerCase() === 'you' && new RegExp('\\{' + k + '\\}(\'s|\\s+(is|was|has|does|\\w+s)\\b)').test(t)) return true; return false; }
  function pick(id, moment, ctx) {
    if (R.rand() < P_GRAM) { const t = gramLine(id, moment, ctx || {}); if (t) return t; }
    const pool = banks[id] && banks[id][moment]; if (!pool || !pool.length) return null;
    ctx = ctx || {}; const ok = pool.filter(e => e.s.every(k => ctx[k] !== undefined && ctx[k] !== null && ctx[k] !== '') && !youClash(e.t, ctx));
    if (!ok.length) return null;
    let cand = ok.filter(e => !used.has(id + '|' + e.t) && !recent.includes(e.t));
    if (!cand.length) { ok.forEach(e => used.delete(id + '|' + e.t)); cand = ok.filter(e => !recent.includes(e.t)); if (!cand.length) cand = ok; }
    // premium (hand-polished) lines come up about twice as often as the bulk ones
    const w = cand.map(e => (e.p ? 2.2 : 1)), tot = w.reduce((a, b) => a + b, 0); let r = R.rand() * tot, e = cand[cand.length - 1];
    for (let i = 0; i < cand.length; i++) { r -= w[i]; if (r <= 0) { e = cand[i]; break; } }
    used.add(id + '|' + e.t); recent.push(e.t); if (recent.length > 140) recent.shift();
    return cap(e.t.replace(/\{(\w+)\}/g, (m, k) => ctx[k]));
  }

  /* ---------- the director ---------- */
  const S = { game: null, epoch: 0, hooks: null, lastBubble: 0, perHand: 0, replies: 0, drama: null, cool: {}, hands: 0, streakW: 0, streakL: 0, foldRun: 0, lastShow: null, lastNet: 0, idleAt: 0, timers: [], session: null };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const rnd = a => a[R.randInt(a.length)];
  const nameOf = s => (s.isHuman ? 'you' : (s.persona && s.persona.short) || s.name);
  const TALK = 0.5;   // overall talkativeness: 1 = the original amount of table talk
  const chatty = s => TALK * ({ Fish: 1.3, Regular: 1, Shark: 0.7, Nit: 0.7 }[(s.persona || {}).tier] || 1);
  const bots = () => S.game ? S.game.seats.filter(s => !s.isHuman && !s.remote && !s.sittingOut && s.persona && has(s.persona.id)) : [];
  const later = (fn, ms) => { const ep = S.epoch; const t = setTimeout(() => { if (ep === S.epoch) fn(); }, ms); S.timers.push(t); return t; };
  function baseCtx(extra) {
    const g = S.game, c = { bb: fmt(g.bb), n: String(g.handNo), dealer: g.dealer ? g.dealer.name : 'dealer' };
    if (g.board.length) { c.board = g.board.map(cardTxt).join(' '); c.card = cardTxt(g.board[g.board.length - 1]); }
    if (S.lastShow) c.lasthand = S.lastShow; return Object.assign(c, extra || {});
  }
  /** one bot says something about `moment`; force skips the pacing limits (big moments) */
  function botSay(seat, moment, ctx, o) {
    o = o || {}; if (!S.game || !S.hooks || !seat || !seat.persona) return false;
    const spec = BOT[moment]; if (!spec) return false;
    if (!o.force) { if (R.rand() > (o.p !== undefined ? o.p : spec.p) * chatty(seat)) return false; if (now() - S.lastBubble < 4500 || S.perHand >= 2) return false; }
    const cd = S.cool[moment]; if (!o.force && cd && S.hands - cd < (o.cool || 3)) return false;
    const text = pick(seat.persona.id, moment, baseCtx(ctx)); if (!text) return false;
    S.cool[moment] = S.hands; S.lastBubble = now() + 600; S.perHand++;
    later(() => { if (!S.hooks) return; S.lastBubble = now(); S.hooks.bot(seat, text); chainReply(seat, spec.tone); }, o.delay !== undefined ? o.delay : 300 + R.rand() * 700);
    return true;
  }
  /** somebody else at the table answers what was just said */
  function chainReply(speaker, tone) {
    if (S.replies >= 1 || R.rand() > 0.12) return; const others = bots().filter(b => b !== speaker); if (!others.length) return;
    const r = rnd(others), m = { boast: 'reply_boast', complaint: 'reply_complaint', insult: 'reply_insult' }[tone] || 'reply_joke';
    const text = pick(r.persona.id, m, baseCtx({ opp: nameOf(speaker) })); if (!text) return;
    S.replies++; later(() => { if (!S.hooks) return; S.lastBubble = now(); S.hooks.bot(r, text); if (R.rand() < 0.2) dealerChat(r); }, 1500 + R.rand() * 1500);
  }
  function dealerChat(speaker) {
    const g = S.game, d = g && g.dealer; if (!d || !has(d.id) || !S.hooks.dealer) return;
    const t = pick(d.id, 'bot_chatter', baseCtx({ opp: nameOf(speaker) })); if (t) later(() => S.hooks.dealer(t), 1600);
  }
  const anyBot = () => { const b = bots(); return b.length ? rnd(b) : null; };

  /** the dealer's line for a moment (used by commentary.js as the 'aside'); null -> the caller falls back to its built-in jokes */
  function dealerLine(moment, extra) {
    const g = S.game || (PM.game), d = g && g.dealer; if (!d || !has(d.id)) return null;
    const prev = S.game; if (!S.game) S.game = g; const t = pick(d.id, moment, baseCtx(extra)); S.game = prev; return t;
  }

  function init(game, hooks) {
    S.epoch++; S.timers.forEach(clearTimeout); S.timers = []; if (PM.gram) PM.gram.mem.length = 0; Object.assign(S, { game, hooks, lastBubble: now(), perHand: 0, replies: 0, drama: null, cool: {}, hands: 0, streakW: 0, streakL: 0, foldRun: 0, lastShow: null, lastNet: 0, idleAt: now() });
    used.clear(); const ids = game.seats.filter(s => s.persona).map(s => s.persona.id); if (game.dealer) ids.push(game.dealer.id);
    S.ready = load(ids); return S.ready;
  }
  function stop() { S.epoch++; S.timers.forEach(clearTimeout); S.timers = []; S.hooks = null; }
  function sessionStart(kind) { (S.ready || Promise.resolve()).then(() => sessionStart2(kind)); }
  function sessionStart2(kind) {
    const bs = bots().filter(b => !(b.persona && b.persona.alias)); if (!bs.length) return;
    if (kind === '12') botSay(rnd(bs), 'session_start', {}, { force: true, delay: 1800 });
    else botSay(rnd(bs), 'sit_down', {}, { force: true, delay: 1400 });
    if (bs.length > 1 && R.rand() < 0.6) botSay(rnd(bs.filter(b => b.id !== bs[0].id)) || bs[1], 'sit_down', {}, { force: true, delay: 4200 });
  }
  function sessionEnd(win, streak) { (S.ready || Promise.resolve()).then(() => sessionEnd2(win, streak)); }
  function sessionEnd2(win, streak) { const bs = bots(); if (!bs.length) return; const b = rnd(bs); botSay(b, win ? 'session_end_win' : 'session_end_lose', { streak: String(streak || 0) }, { force: true, delay: 500 }); if (bs.length > 1) botSay(rnd(bs.filter(x => x !== b)), win ? 'session_end_win' : 'session_end_lose', { streak: String(streak || 0) }, { force: true, delay: 2600 }); }

  /* ---------- event -> moment ---------- */
  const lastRaiseOn = (g, street) => { for (let i = g.log.length - 1; i >= 0; i--) if (g.log[i].street === street && g.log[i].type === 'raise') return g.log[i]; return null; };
  function prepare(type, d) { if (type === 'award' && S.game) { try { S.drama = PM.drama.classify(S.game, d); } catch (e) { S.drama = null; } } else if (type === 'hand_start') S.drama = null; }
  function onEvent(type, d) {
    const g = S.game; if (!g || !S.hooks) return;
    if (type === 'hand_start') { S.hands++; S.perHand = 0; S.replies = 0; handStartMoments(g); }
    else if (type === 'action' && d.seat && !d.seat.isHuman) botAction(g, d.seat, d.action);
    else if (type === 'action' && d.seat && d.seat.isHuman) { if (d.action.type === 'fold') S.foldRun++; else S.foldRun = 0; }
    else if (type === 'turn' && d.seat && !d.seat.isHuman) botFacing(g, d.seat, d.info);
    else if (type === 'street') boardMoments(g, d);
    else if (type === 'award') awardMoments(g, d);
  }
  function handStartMoments(g) {
    const bs = bots(); if (!bs.length) return; const hero = g.seats[0], st = hero.stats || {}, pick1 = () => rnd(bs);
    if (S.streakW >= 3) botSay(pick1(), 'hero_streak_win', { streak: String(S.streakW) }, { delay: 2600 });
    else if (S.streakL >= 3) botSay(pick1(), 'hero_streak_lose', { streak: String(S.streakL) }, { delay: 2600 });
    else if (S.foldRun >= 4) botSay(pick1(), 'hero_folds_lots', { streak: String(S.foldRun) }, { delay: 2600 });
    else if (S.lastShow && g.handNo > 2 && R.rand() < 0.5) botSay(pick1(), 'callback_showdown', {}, { delay: 3000, p: 0.25 });
    else if (st.hands > 14) { const agg = st.bets / Math.max(1, st.bets + st.calls); if (agg > 0.55) botSay(pick1(), 'hero_aggressive', {}, { delay: 3000, cool: 8 }); else if (agg < 0.2) botSay(pick1(), 'hero_passive', {}, { delay: 3000, cool: 8 }); }
    for (const b of bs) {
      if (b.ai && b.ai.grudge && R.rand() < 0.12) botSay(b, 'grudge', { opp: 'you' }, { delay: 3200, cool: 5 });
      else if (b.stack < g.bb * 14 && b.stack > 0) botSay(b, 'short_stack', { stack: fmt(b.stack) }, { delay: 3400, cool: 6 });
      else if (b.stack >= Math.max(...g.seats.map(s => s.stack)) && g.handNo > 4) botSay(b, 'chip_leader', { stack: fmt(b.stack) }, { delay: 3400, cool: 8 });
    }
  }
  function botAction(g, seat, a) {
    const heroLast = lastRaiseOn(g, a.street), heroBet = heroLast && heroLast.seat === 0 && heroLast !== a;
    const ai = seat.ai || {}; let m = null, ctx = { amt: a.amount ? fmt(a.to || a.amount) : undefined };
    if (a.type === 'fold') m = a.street === 'preflop' ? 'fold_pre' : (heroBet && a.toCall > 0 ? 'fold_to_bet' : null);
    else if (a.type === 'call') m = a.allIn && a.toCall > 0 ? 'call_allin' : a.street === 'preflop' ? (a.to <= g.bb ? 'limp' : null) : (heroBet ? 'call_bet' : null);
    else if (a.type === 'check') m = (ai.lastPeq || 0) > 0.85 && a.street !== 'preflop' ? 'slowplay' : null;
    else if (a.type === 'raise') {
      if (a.allIn) m = 'shove';
      else if (a.street === 'preflop') m = g.raisesPreflop >= 2 ? 'three_bet' : 'open_raise';
      else if (g.log.some(x => x.seat === seat.id && x.street === a.street && x.type === 'check')) m = 'check_raise';
      else if (a.street === 'flop' && g.preflopAggressor === seat.id) m = 'cbet';
      else m = (ai.lastPeq || 0.5) < 0.3 ? 'bluff_bet' : (ai.lastPeq || 0) > 0.68 ? 'value_bet' : null;
    }
    if (a.type === 'raise' && a.allIn) ctx.pot = fmt(g.pot);
    if (m) botSay(seat, m, ctx);
  }
  function botFacing(g, seat, info) {
    const hr = lastRaiseOn(g, g.street); if (!hr || hr.seat !== 0 || info.toCall <= 0) { if (g.street === 'river' && info.toCall > 0) botSay(seat, 'river_tank', { pot: fmt(g.pot) }); return; }
    const ctx = { amt: fmt(hr.to || hr.amount), pot: fmt(g.pot) };
    if (hr.allIn) botSay(seat, 'facing_hero_allin', ctx); else if ((hr.amount || 0) > (hr.pot || 1) * 1.1) botSay(seat, 'facing_big_bet', ctx); else if (g.log.some(x => x.seat === seat.id && x.street === g.street && x.type === 'raise')) botSay(seat, 'hero_raises_me', ctx);
  }
  function boardMoments(g, d) {
    const b = g.board, t = PM.odds.texture(b), bs = bots(); if (!bs.length || !b.length) return; const s = rnd(bs);
    if (d.street === 'flop') { if (t.maxSuit >= 3) botSay(s, 'board_flush', {}); else if (t.paired) botSay(s, 'board_paired', {}); else if (t.conn >= 1.5) botSay(s, 'board_straight', {}); else botSay(s, 'board_dry', {}); }
    else if (t.maxSuit >= 4 || t.conn >= 2) botSay(s, t.maxSuit >= 4 ? 'board_flush' : 'board_straight', {}, { p: 0.12 });
  }
  function awardMoments(g, d) {
    const D = S.drama, hero = g.seats[0], heroWon = d.awards.some(a => a.seat === hero), heroNet = ((d.results.find(r => r.seat.isHuman) || {}).net) || 0;
    S.lastNet = heroNet; if (heroNet > 0) { S.streakW++; S.streakL = 0; } else if (heroNet < 0) { S.streakL++; S.streakW = 0; } else { S.streakW = 0; S.streakL = 0; }
    if (PM.gram && D && D.primary) { // the table remembers its big moments, and later lines can refer back to them
      const nm = x => (x ? (x.isHuman ? 'you' : (x.persona && x.persona.short) || x.name) : 'someone');
      const T = { bad_beat: () => 'that bad beat', cooler: () => 'that cooler', caught_bluff: () => nm(D.bluffer) + ' getting caught bluffing', hero_call: () => 'your hero call', bluff_worked: () => 'your bluff', bust: () => nm(D.bust[0]) + ' going out' };
      if (T[D.primary]) { const m = PM.gram.mem; m.push({ no: g.handNo, text: T[D.primary]() }); if (m.length > 8) m.shift(); }
    }
    if (d.showdown && !hero.folded && hero.hole.length === 2 && hero.handName) S.lastShow = PM.drama.phrase(hero.handName);
    const pot = d.awards.reduce((a, x) => a + x.amount, 0), potS = fmt(pot), potBB = pot / g.bb, delay = 1700;
    const said = new Set(); const say = (seat, m, ctx, o) => { if (!seat || seat.isHuman || said.has(seat.id)) return false; if (botSay(seat, m, Object.assign({ pot: potS }, ctx), Object.assign({ delay }, o))) { said.add(seat.id); return true; } return false; };
    if (D) {
      const W = D.winner, L = D.loser;
      for (const k of D.kinds) {
        if (k === 'bad_beat') { say(L, 'bad_beat_suffered', { hand: D.winHand, opp: nameOf(W) }, { force: true }); say(W, 'bad_beat_dealt', { hand: D.winHand, opp: nameOf(L) }, { force: true, delay: 3200 }); }
        else if (k === 'cooler') say(L, 'cooler', { hand: D.winHand, opp: nameOf(W) }, { force: true });
        else if (k === 'caught_bluff') { say(D.bluffer, 'caught_bluffing', { opp: nameOf(D.caller) }, { force: true }); say(D.caller, 'caught_bluff_dealt', { opp: nameOf(D.bluffer) }, { force: true, delay: 3200 }); }
        else if (k === 'hero_call') { const l = d.results.filter(r => !r.seat.isHuman && r.net < 0 && !r.seat.folded).map(r => r.seat)[0]; say(l, 'hero_hero_call', { hand: D.winHand }, { force: true }); }
        else if (k === 'bluff_worked') say(rnd(D.folders && D.folders.length ? D.folders : bots()), 'hero_stole', { opp: 'you' }, { p: 0.5 });
        else if (k === 'bust') { const b = D.bust[0]; if (b && heroWon) say(b, 'busted_by_hero', {}, { force: true }); else if (b) { const o = bots().filter(x => x !== b); if (o.length) say(rnd(o), 'busted_other', { opp: nameOf(b) }, { p: 0.7 }); } }
      }
    }
    // everyday results
    for (const r of d.results) {
      const b = r.seat; if (b.isHuman || said.has(b.id)) continue; const big = potBB >= 20;
      if (r.net > 0 && b.ai && b.ai.grudge && heroNet < 0) say(b, 'revenge', {}, { force: true });
      else if (r.net > 0) say(b, d.showdown ? (big ? 'win_big' : 'win_small') : 'win_uncontested', { hand: PM.drama.phrase(b.handName) });
      else if (r.net < 0 && d.showdown && !b.folded) say(b, big ? 'lose_big' : 'lose_small', { hand: D && D.winHand ? D.winHand : 'a better hand', opp: D ? nameOf(D.winner) : 'you' });
    }
  }
  /** a quiet table fills the silence now and then: chatter, a story, or a word to the dealer */
  function idle() {
    const g = S.game; if (!g || !S.hooks || now() - S.lastBubble < 45000 || R.rand() > 0.35) return false;
    const bs = bots(); if (!bs.length) return false;
    if (R.rand() < 0.14 && g.dealer && has(g.dealer.id)) { const t = dealerLine('idle'); if (t) { S.lastBubble = now(); S.hooks.dealer(t); return true; } }
    const s = rnd(bs), m = rnd(['idle_story', 'idle_complain', 'idle_brag', 'idle_question', 'idle_poker_wisdom', 'idle_story', 'dealer_chat']);
    const ok = botSay(s, m, {}, { force: true, delay: 100 }); if (ok && m === 'dealer_chat') dealerChat(s); return ok;
  }
  if (typeof setInterval !== 'undefined' && typeof document !== 'undefined' && typeof document.createElement === 'function') setInterval(() => { if (!document.hidden) idle(); }, 5000);

  PM.talk = { reg, has, load, pick, init, stop, prepare, onEvent, sessionStart, sessionEnd, dealer: dealerLine, drama: () => S.drama, noteSpoke: () => { S.lastBubble = now(); }, _S: S, _banks: banks };
})(typeof window !== 'undefined' ? window : globalThis);
