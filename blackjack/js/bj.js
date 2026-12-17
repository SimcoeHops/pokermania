/* PokerMania Blackjack: table, coach, count dashboard, trainers and simulator. Uses the poker game's cards, chips, sounds and effects. */
(function () {
  'use strict';
  const E = BJ.engine, ST = BJ.strategy, $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const sleep = ms => new Promise(r => setTimeout(r, ms)), fmt = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString(), sg = (n, d) => (n >= 0 ? '+' : '') + n.toFixed(d == null ? 1 : d);
  const sfx = n => { try { PM.sfx[n] && PM.sfx[n](); } catch (e) { } };
  const RANKS = '23456789TJQKA', UID = 1;
  const BOTS = [{ id: 'ana', name: 'Ana' }, { id: 'gus', name: 'Gus' }];
  const KEY = 'pm.bj.v1';

  /* ---------- state ---------- */
  const DEFS = { preset: 'strip', mode: 'learn', bankroll: 1000, sound: true, sprd: 8 };
  let cfg = Object.assign({}, DEFS, JSON.parse(localStorage.getItem(KEY + '.cfg') || '{}'));
  let stats = Object.assign({ hands: 0, won: 0, lost: 0, push: 0, bj: 0, net: 0, wagered: 0, expected: 0, dec: 0, ok: 0, evLost: 0, hist: [], ranks: 0, cOk: 0, cTry: 0, cStreak: 0, cBest: 0, skill: {} }, JSON.parse(localStorage.getItem(KEY + '.stats') || '{}'));
  const save = () => { try { localStorage.setItem(KEY + '.cfg', JSON.stringify(cfg)); localStorage.setItem(KEY + '.stats', JSON.stringify(stats)); } catch (e) { } };
  let rules, shoe, rnd = null, V = null, bankroll = cfg.bankroll, bet = 0, lastBet = 0, busy = false, view, chartCache = {}, handNo = 0, cutHit = false, userAction = null, tcAtBet = 0, edgeAtBet = 0;
  let MY = 1, placed = false, inRound = false, myBet = 0, roundBets = [0, 0, 0], TURN = null, curInfo = null;
  const PROTO = 2;
  const NETST = { tid: 0, toks: {}, late: {}, role: 'solo', peers: {}, live: {}, roster: [{ name: 'Ana', bot: true }, { name: 'You', bot: false }, { name: 'Gus', bot: true }], bets: {}, sit: {}, auto: null, pend: {}, host: null, away: {}, held: {} };
  const dispOf = s => s === MY ? 1 : s === 1 ? MY : s;   // a guest sees their own seat in the middle
  const buildRules = () => { const p = E.PRESETS[cfg.preset] || E.PRESETS.strip; rules = E.makeRules(Object.assign({ name: p.name }, p.rules)); chartCache = {}; };
  const viewOut = () => ({ rc: view.rc, n: view.n, seen: view.seen.slice(), hist: view.hist.slice(-60) });
  const sanView = v => { const f = freshView(); if (!v || !Array.isArray(v.seen) || v.seen.length !== 13) return f; return { rc: +v.rc || 0, n: +v.n || 0, seen: v.seen.map(x => +x || 0), hist: (Array.isArray(v.hist) ? v.hist : []).slice(-60).map(x => +x || 0) }; };
  const sanR = a => (Array.isArray(a) ? a : []).slice(0, 3).map(r => Object.assign({}, r, { name: clean(r && r.name) || '?' }));
  const freshView = () => ({ rc: 0, n: 0, seen: new Array(13).fill(0), hist: [] });
  const chart = () => chartCache.c || (chartCache.c = ST.chart(rules));
  function newShoe() { shoe = new E.Shoe(rules, PM.rng); view = freshView(); }
  const vsee = c => { view.rc += E.hilo(c); view.n++; view.seen[c >> 2]++; };
  const decksLeft = () => Math.max(0.25, (rules.decks * 52 - view.n) / 52);
  const tcNow = () => rules.csm ? 0 : view.rc / decksLeft();
  const edgeNow = () => rules.csm ? ST.baseEdge(rules) : ST.edgeAtTC(rules, tcNow());
  const tagOf = c => { const v = E.val(c); return v <= 6 ? 1 : v >= 10 ? -1 : 0; };

  /* ---------- chart lookup for bots, bots-like baseline and the simulator ---------- */
  function chartAction(ch, cards, up, legal, fromSplit) {
    const e = E.evalHand(cards), isPair = cards.length === 2 && E.val(cards[0]) === E.val(cards[1]); let L;
    const can = a => legal.includes(a);
    if (isPair && can('split') && ch.pair[E.val(cards[0])][up] === 'P') return 'split';
    if (e.soft && e.total >= 13 && e.total <= 20 && !(isPair && e.total === 12)) L = ch.soft['A' + (e.total - 11)][up];
    else if (e.total >= 17) L = 'S'; else if (e.total <= 8) L = 'H'; else L = ch.hard[e.total][up];
    if (L === 'R') return can('surrender') ? 'surrender' : (e.total >= 15 && e.total <= 16 && up >= 9 ? 'hit' : 'hit');
    if (L === 'D') return can('double') ? 'double' : 'hit';
    if (L === 'Ds') return can('double') ? 'double' : 'stand';
    if (L === 'P') L = 'H'; if (L === 'H') return 'hit'; return 'stand';
  }

  /* ---------- view model (what is on screen right now; events update it step by step) ---------- */
  const newV = () => ({ dealer: [], seats: [0, 1, 2].map(i => ({ hands: [], msg: '', face: '' })) });
  const elCache = new Map();
  function cardNode(owner, c, up, fresh) {
    let o = elCache.get(owner); if (!o || o.c !== c) { o = { c, el: PM.gfx.cardEl(c, false), up: false }; elCache.set(owner, o); o.el.classList.add('bjd'); if (fresh) setTimeout(() => o.el.classList.remove('bjd'), 420); else o.el.classList.remove('bjd'); }
    if (up !== o.up) { o.up = up; requestAnimationFrame(() => requestAnimationFrame(() => o.el.classList.toggle('up', up))); }
    return o.el;
  }
  /* ---------- expression medallions: the portrait plus a face layer cropped from its sprite sheets ---------- */
  const AK = ['blink', 'talk', 'win', 'lose'];
  const avHas = (id, k) => !!(PM.avSheets && PM.avSheets[id] && PM.avSheets[id].indexOf(k) >= 0) || !!(PM.avX && PM.avX[id] && PM.avX[id].indexOf(k) >= 0);
  function avFace(id, k) {
    const a = AK.indexOf(k), x = PM.avXK ? PM.avXK.indexOf(k) : -1;
    if (a >= 0 && PM.avSheets && PM.avSheets[id] && PM.avSheets[id].indexOf(k) >= 0) return 'url(assets/avatars/' + id + '_anim.jpg) ' + (a * 100 / 3) + '% 0/400% auto';
    if (x >= 0 && PM.avX && PM.avX[id] && PM.avX[id].indexOf(k) >= 0) return 'url(assets/avatars/' + id + '_x.jpg) ' + (x * 100 / 9) + '% 0/1000% auto';
    return '';
  }
  const avHtml = (id, k) => { const f = k ? avFace(id, k) : ''; return '<span class="bjav" style="background-image:url(assets/avatars/' + id + '.jpg)">' + (f ? '<b class="af" style="background:' + f + '"></b>' : '') + '</span>'; };
  const pickFace = (id, list) => { const ok = list.filter(k => avHas(id, k)); return ok.length ? ok[PM.rng.randInt(ok.length)] : ''; };
  const botId = i => BOTS[i === 0 ? 0 : 1].id;
  function mood(i, kind, ms) {   // a short reaction at a bot's seat (timed; the next hand clears it too)
    const r = NETST.roster[i]; if (!V || i === MY || !r || !r.bot) return; const s = V.seats[i], k = pickFace(botId(i), [].concat(kind)); if (!k) return;
    s.face = k; draw(); clearTimeout(s.ft); s.ft = setTimeout(() => { if (V && V.seats[i] === s && s.face === k) { s.face = ''; draw(); } }, ms || 1700);
  }
  function moodAll(kind, ms, chance, except) { V.seats.forEach((s, i) => { if (i !== except && PM.rng.rand() < (chance == null ? 1 : chance)) mood(i, kind, ms); }); }
  function draw() {
    const dh = $('#dHand'); dh.textContent = '';
    V.dealer.forEach((k, i) => dh.appendChild(cardNode('d' + i, k.c, k.up)));
    const dv = V.dealer.filter(k => k.up).map(k => k.c); $('#dTot').textContent = dv.length ? (V.dealer.length === 1 || V.dealer.every(k => k.up) ? tot(dv) : '') : '';
    const sh = $('#seats');
    if (!sh.children.length) { for (let i = 0; i < 3; i++) { const d = document.createElement('div'); d.className = 'bjseat' + (i === 1 ? ' me' : ''); d.innerHTML = '<div class="bjhands"></div><div class="bjwho"></div>'; sh.appendChild(d); } }
    V.seats.forEach((s, i) => {
      const se = sh.children[dispOf(i)], hs = $('.bjhands', se); hs.textContent = '';
      s.hands.forEach((h, hi) => {
        const hd = document.createElement('div'); hd.className = 'bjh' + (TURN && TURN.seat === i && TURN.hand === hi ? ' turn' : '') + (h.res ? ' ' + h.res : '');
        const cs = document.createElement('div'); cs.className = 'bjcs' + (h.cards.length > 3 ? ' tight' : '');
        h.cards.forEach((k, ci) => cs.appendChild(cardNode(i + '.' + hi + '.' + ci, k.c, k.up)));
        hd.appendChild(cs);
        const t = tot(h.cards.map(k => k.c)), tl = document.createElement('div'); tl.className = 'bjtot'; tl.textContent = (h.msg || (h.cards.length ? t : '')); hd.appendChild(tl);
        if (h.bet) { const b = document.createElement('div'); b.className = 'bjbet'; const a = document.createElement('i'); a.textContent = fmt(h.bet * (h.dbl ? 2 : 1)); b.appendChild(a); hd.appendChild(b); }
        hs.appendChild(hd);
      });
      const w = $('.bjwho', se), r = NETST.roster[i] || { bot: true, name: '' }, bt = BOTS[i === 0 ? 0 : 1];
      if (i === MY) w.innerHTML = '<span>You</span>'; else if (r.bot) w.innerHTML = avHtml(bt.id, s.face) + '<span>' + bt.name + '</span>'; else w.innerHTML = '<i class="av">' + (r.name || '?').charAt(0).toUpperCase() + '</i><span>' + r.name + (NETST.auto && NETST.auto[i] && inRound ? ' (sitting out)' : '') + '</span>';
    });
  }
  function tot(cs) { const e = E.evalHand(cs); return e.bust ? 'BUST ' + e.total : (e.soft && e.total < 21 ? 'soft ' + e.total : e.total); }
  function getH(seat, hand) { const s = V.seats[seat]; while (s.hands.length <= hand) s.hands.push({ cards: [], bet: 0 }); return s.hands[hand]; }

  async function play(events) {
    if (NETST.role === 'host') bcast({ t: 'ev', evs: events.map(e => e.t === 'dealer' && !e.up ? Object.assign({}, e, { card: 0 }) : e) });
    for (const ev of events) {
      switch (ev.t) {
        case 'deal': { dealerPose(['dealL', 'flick', 'dealR'][dispOf(ev.seat)], 420); const h = getH(ev.seat, ev.hand); if (!h.bet) h.bet = roundBets[ev.seat]; h.cards.push({ c: ev.card, up: ev.up }); if (ev.up) vsee(ev.card); sfx('deal'); draw(); updateHUD(); await sleep(ev.seat === MY ? 330 : 230); break; }
        case 'dealer': dealerPose('present', 420); V.dealer.push({ c: ev.card, up: ev.up }); if (ev.up) vsee(ev.card); sfx('deal'); draw(); updateHUD(); await sleep(330); break;
        case 'flip': { dealerPose(['peek', 'slam'], 900); V.dealer[1].c = ev.card; V.dealer[1].up = true; vsee(ev.card); sfx('flip'); draw(); updateHUD(); await sleep(700); break; }
        case 'split': { const h = getH(ev.seat, ev.hand), k = h.cards.pop(); V.seats[ev.seat].hands.splice(ev.hand + 1, 0, { cards: [k], bet: h.bet }); sfx('chips'); draw(); fxHand(ev.seat, ev.hand, 'poof'); await sleep(300); break; }
        case 'double': dealerPose(['impressed', 'wink'], 900); getH(ev.seat, ev.hand).dbl = true; sfx('chips'); draw(); fxHand(ev.seat, ev.hand, 'sparkle'); await sleep(250); break;
        case 'bust': getH(ev.seat, ev.hand).msg = 'BUST'; sfx('lose'); draw(); if (ev.seat === MY) { dealerPose(['wince', 'shrug', 'tsk', 'wag'], 1500); moodAll(['gasp', 'laugh', 'smirk'], 1800, .45, MY); } else mood(ev.seat, ['gasp', 'worry', 'lose'], 2000); await sleep(120); burnHand(ev.seat, ev.hand); await sleep(650); break;
        case 'surrender': getH(ev.seat, ev.hand).msg = 'SURRENDER'; draw(); await sleep(250); break;
        case 'peek': await sleep(300); break;
        case 'dealerBJ': toast('Dealer has Blackjack'); fxDealer('bj'); dealerPose('slam', 1700); moodAll(['gasp', 'worry'], 2200, .8, MY); sfx('allin'); await sleep(500); break;
      }
    }
  }

  /* ---------- particle effects (the poker game's pixel particle engine) ---------- */
  const fxOk = () => { try { return PM.fx && PM.fx.active(); } catch (e) { return false; } };
  const rel = el => { const t = $('#table').getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - t.left, y: r.top - t.top, w: r.width, h: r.height, cx: r.left - t.left + r.width / 2, cy: r.top - t.top + r.height / 2 }; };
  const handEl = (seat, hand) => { const hs = $('#seats').children[dispOf(seat)]; return hs && $$('.bjh', hs)[hand]; };
  const cardsOf = (seat, hand) => { const h = handEl(seat, hand); return h ? $$('.card', h) : []; };
  function burnHand(seat, hand) {   // a busted hand burns away, like a folded one in poker
    if (!fxOk()) return; const els = cardsOf(seat, hand); if (!els.length) return;
    const list = els.map(e => { const r = rel(e); return { x: r.cx, y: r.cy, w: r.w, h: r.h, rot: 0, up: true }; });
    if (PM.fx.incinerate(list)) { sfx('sizzle'); els.forEach(e => { e.style.transition = 'opacity .9s ease-in .5s'; e.style.opacity = 0; }); if (seat === MY) PM.fx.shake(3); }
  }
  function fxHand(seat, hand, kind) {
    if (!fxOk()) return; const h = handEl(seat, hand); if (!h) return; const r = rel(h), cs = $$('.card', h), box = cs.length ? rel(cs[cs.length - 1]) : r;
    if (kind === 'coins') PM.fx.coins(r.cx, r.y + r.h * .55, seat === MY ? 16 : 8);
    else if (kind === 'sparkle') PM.fx.sparkles(r.cx, r.cy, Math.max(40, r.w * .7), 26);
    else if (kind === 'poof') PM.fx.poof(r.cx, r.cy);
    else if (kind === 'ring') { const a = rel(cs[0] || h), b = box; PM.fx.ring({ x: a.x - 6, y: a.y - 6, w: b.x + b.w - a.x + 12, h: a.h + 12 }, 2); }
    else if (kind === 'fire') PM.fx.firework(r.cx, r.cy - 30);
  }
  function fxDealer(kind) {
    if (!fxOk()) return; const d = rel($('#dHand'));
    if (kind === 'bust') { PM.fx.confetti(40); PM.fx.firework(d.cx, d.y); setTimeout(() => PM.fx.firework(d.cx - 80, d.y + 20), 250); setTimeout(() => PM.fx.firework(d.cx + 80, d.y + 20), 450); }
    else if (kind === 'bj') PM.fx.shock(d.cx, d.cy);
  }
  /* ---------- the round (host runs the real engine; guests animate the same events) ---------- */
  function setBars(w) { ['betBar', 'actionBar', 'insBar', 'nextBar'].forEach(id => $('#' + id).classList.toggle('hidden', id !== w)); }
  function committed() { const hs = V && V.seats[MY] ? V.seats[MY].hands : []; return hs.reduce((a, h) => a + h.bet * (h.dbl ? 2 : 1), 0); }
  function showBank() { $('#pBank').textContent = fmt(bankroll - (inRound ? committed() : bet)); }
  const guestSeats = () => [0, 2].filter(s => NETST.peers[s] && !NETST.away[s]);
  const rosterOut = () => { NETST.roster[1] = { name: cfg.name || 'Host', bot: false }; return NETST.roster; };
  function betInfo() {
    const guest = NETST.role === 'guest', ok = bet >= rules.minBet && bet <= Math.min(rules.maxBet, bankroll);
    const waiting = guest ? [] : guestSeats().filter(s => NETST.bets[s] == null && !NETST.sit[s]);
    $('#bDeal span').textContent = guest ? (placed ? 'Bet placed ✓ (change)' : 'Place bet') : 'Deal';
    $('#bDeal').disabled = guest ? (!ok && !placed) : (!ok || waiting.length > 0); $('#bClear').disabled = !bet || (guest && placed); $('#bRebet').disabled = !lastBet || lastBet > bankroll || (guest && placed);
    let h = `Table ${fmt(rules.minBet)}–${fmt(rules.maxBet)} · your bet <b>${fmt(bet)}</b>`;
    if (cfg.mode === 'learn') { const tc = tcNow(), u = rules.csm ? 1 : ST.rampUnits(tc, cfg.sprd); h += ` · count says: <b>${u > 1 ? 'bet ' + u + ' units (' + fmt(u * rules.minBet) + ')' : 'minimum bet'}</b> <small>(${sg(edgeNow() * 100, 2)}% edge)</small>`; }
    if (waiting.length) h += `<br><small>Waiting for ${waiting.map(s => NETST.roster[s].name).join(' and ')} to bet · <button class="lnk" id="bSkipG">deal without them</button></small>`;
    if (guest) h += placed ? `<br><small>Waiting for ${NETST.roster[1].name} to deal…</small>` : '';
    $('#betInfo').innerHTML = h; const sk = $('#bSkipG'); if (sk) sk.onclick = () => { waiting.forEach(s => NETST.sit[s] = true); betInfo(); };
    showBank();
  }
  const CHIPS = [10, 25, 100, 500];
  function buildChips() {
    const row = $('#chipRow'); row.textContent = '';
    CHIPS.forEach(v => { if (v < rules.minBet) return; const b = document.createElement('button'); b.className = 'chipbtn'; b.setAttribute('aria-label', 'Add ' + v); b.appendChild(PM.gfx.chipStackEl(v, 1, { bb: 10, scale: .62 })); b.onclick = () => { if (busy || placed) return; bet = Math.min(bet + v, rules.maxBet, bankroll); sfx('chip'); betInfo(); }; row.appendChild(b); });
  }
  /* sending to the other phones (host) or to the host (guest) */
  const sendTo = (seat, o) => { const c = NETST.peers[seat]; if (c) c.send(o); };
  const bcast = o => { for (const s in NETST.peers) if (NETST.peers[s] && NETST.live[s]) NETST.peers[s].send(o); };
  const bcastLive = bcast;
  const isRemote = seat => !!NETST.peers[seat] && !!NETST.live[seat] && !(NETST.auto && NETST.auto[seat]);
  function waitFor(seat, kind, fallback, ms) { return new Promise(res => { let left = NETST.away[seat] ? 25000 : (ms || 120000), last = Date.now(); const t = setInterval(() => { const n = Date.now(), d = n - last; last = n; if (document.hidden) return; left -= Math.min(d, 2000); if (left <= 0) done(fallback); }, 1000); const done = v => { clearInterval(t); if (NETST.pend[seat] && NETST.pend[seat].res === done) delete NETST.pend[seat]; res(v); }; NETST.pend[seat] = { kind, res: done, fb: fallback, tid: NETST.tid, shorten: ms => { left = Math.min(left, ms); } }; }); }

  async function deal() {
    if (busy) return;
    if (NETST.role === 'guest') { if (placed) { placed = false; NETST.host.send({ t: 'bet', amt: null }); betInfo(); return; } if (inRound || bet < rules.minBet || bet > bankroll) return; placed = true; lastBet = bet; NETST.host.send({ t: 'bet', amt: bet }); sfx('chips'); betInfo(); return; }
    if (bet < rules.minBet || bet > bankroll) return;
    if (guestSeats().some(s => NETST.bets[s] == null && !NETST.sit[s])) return;
    busy = true; lastBet = bet; handNo++; myBet = bet; inRound = true;
    $('#coachLine').className = ''; $('#coachLine').textContent = ''; let shuffled = false;
    if (shoe.needShuffle() || cutHit) { newShoe(); cutHit = false; shuffled = true; if (!rules.csm) { toast('Shuffling a fresh ' + rules.decks + '-deck shoe: the count resets to 0'); sfx('shuffle'); if (fxOk()) { const bb = rel($('#shoeBox')); PM.fx.sparkles(bb.cx, bb.cy, 60, 30); } await sleep(900); } }
    else if (rules.csm) { shoe.shuffle(); view = freshView(); shuffled = true; }
    tcAtBet = tcNow(); edgeAtBet = edgeNow();
    V = newV(); elCache.clear(); $('#seats').textContent = ''; draw();
    const mk = p => rules.minBet * (1 + (Math.random() < p ? 1 : 0));
    const auto = [0, 1, 2].map(s => s !== MY && !(NETST.peers[s] && NETST.bets[s] != null && !NETST.sit[s]));
    const bets = [0, 1, 2].map(s => s === MY ? bet : auto[s] ? mk(s === 0 ? .35 : .25) : NETST.bets[s]);
    NETST.auto = auto; roundBets = bets.slice(); NETST.bets = {}; NETST.sit = {};
    for (const s in NETST.peers) NETST.live[s] = true; bcast({ t: 'new', bets, auto, shuffled, roster: rosterOut() });
    rnd = new E.Round(shoe, rules, bets.map(b => ({ bet: b }))); setBars('none'); showBank();
    const ev = rnd.deal(); await play(ev);
    if (rnd.phase === 'insurance') { await insurance(); }
    await playRound();
  }
  /* insurance (and "even money"): asked of every human seat at once */
  function insuranceUI(bj, cost) {
    dealerPose('whisper', 2200);
    return new Promise(res => {
      const tc = tcNow();
      $('#insInfo').innerHTML = bj ? 'Blackjack vs. an Ace: take <b>even money</b> (a sure win) or play it out?' : `Dealer shows an Ace. Insurance <b>${fmt(cost)}</b> pays 2:1 if a ten is underneath.`;
      $('#insYes span').textContent = bj ? 'Even money' : 'Insurance'; setBars('insBar');
      const done = yes => {
        $('#insYes').onclick = $('#insNo').onclick = null;
        const good = tc >= 3; stats.dec++; if (yes === good) stats.ok++; else stats.evLost += Math.abs(edgeInsurance(tc)) * cost;
        say(yes === good ? 'ok' : 'bad', (yes ? 'You took ' : 'You declined ') + (bj ? 'even money' : 'insurance') + '. ' + insNote(tc, yes));
        setBars('none'); res(yes);
      };
      $('#insYes').onclick = () => done(true); $('#insNo').onclick = () => done(false);
    });
  }
  async function insurance() {
    NETST.tid++; const my = rnd.seats[MY], jobs = [insuranceUI(E.evalHand(my.hands[0].cards).bj, my.bet / 2).then(y => rnd.takeInsurance(MY, y))];
    for (const s of [0, 2]) {
      if (isRemote(s)) { const st = rnd.seats[s]; sendTo(s, { t: 'ask_ins', bj: E.evalHand(st.hands[0].cards).bj, cost: st.bet / 2, tid: NETST.tid }); jobs.push(waitFor(s, 'ins', false, 60000).then(y => rnd.takeInsurance(s, y))); }
      else rnd.takeInsurance(s, false);
    }
    await Promise.all(jobs); setBars('none'); const ev = rnd.finishInsurance(); await play(ev);
  }
  /* insurance wins when ≥ 1/3 of the unseen cards are tens: 4/13 = 30.8% fresh (a losing 2:1 bet); each +1 true count adds roughly 1.7% to that */
  const unseenNow = () => { const u = []; for (let r = 0; r < 13; r++) u.push(Math.max(0, rules.decks * 4 - view.seen[r])); return u; };
  function tenFrac() { const un = unseenNow(); let t = 0, n = 0; for (let r = 0; r < 13; r++) { n += un[r]; if (r >= 8 && r < 12) t += un[r]; } return t / n; }
  function edgeInsurance(tc) { const f = tenFrac(); return 3 * f - 1; }
  function insNote(tc, yes) { const f = tenFrac(); return `Ten-cards are ${(f * 100).toFixed(1)}% of the unseen shoe; you need 33.3% to break even on insurance (it pays 2:1). ${f >= 1 / 3 ? 'Right now it IS profitable: this is the card counter\'s favorite bet.' : 'Right now it loses money in the long run.'}`; }

  async function playRound() {
    let guard = 0;
    while (rnd.phase === 'play' && guard++ < 120) {
      const t = rnd.turn, h = rnd.curHand(), legal = rnd.legal(); TURN = { seat: t.seat, hand: t.hand }; draw();
      NETST.tid++; bcast({ t: 'turn', seat: t.seat, hand: t.hand, legal, fromSplit: !!h.fromSplit, bet: h.bet, tid: NETST.tid });
      if (t.seat === MY) {
        const info = { cards: h.cards.slice(), bet: h.bet, upCard: rnd.dealer.cards[0], legal, fromSplit: h.fromSplit };
        const act = await userTurn(info); recordDecision(act, adviseFor(info)); curInfo = null;
        const ev = rnd.act(act); await play(ev);
      } else if (isRemote(t.seat)) {
        const a = await waitFor(t.seat, 'act', 'stand', 120000);
        const ev = rnd.act(legal.includes(a) ? a : 'stand'); await play(ev);
      } else {
        await sleep(280); const a = chartAction(chart(), h.cards, E.val(rnd.dealer.cards[0]), legal, h.fromSplit);
        const ev = rnd.act(legal.includes(a) ? a : 'stand'); if (ev[0].t === 'deal') await sleep(100); await play(ev);
      }
    }
    TURN = null; bcast({ t: 'turn', seat: -1 }); draw(); await sleep(250);
    const ev = rnd.dealerPlay(); await play(ev);
    const msg = { R: rnd.results, dTot: rnd.dealerTotal, dBJ: rnd.dealerBJFlag, cut: !rules.csm && shoe.needShuffle() };
    bcast(Object.assign({ t: 'res' }, msg)); await showResults(msg);
    for (const s in NETST.late) { try { if (NETST.peers[s]) { NETST.live[s] = true; NETST.peers[s].send({ t: 'ready', view: viewOut() }); } } catch (e) { } } NETST.late = {};
  }
  const upLabel = c => { const r = RANKS[c >> 2]; return r === 'T' ? '10' : r; };
  function userTurn(info) {
    dealerPose(['point', 'watching'], 1200);
    return new Promise(res => {
      const legal = info.legal.filter(a => (a !== 'double' && a !== 'split') || bankroll - committed() >= info.bet);
      const e = E.evalHand(info.cards); curInfo = info;
      $$('#actRow .act').forEach(b => { const a = b.dataset.a; b.classList.toggle('hidden', !legal.includes(a) && (a === 'surrender' || a === 'split')); b.disabled = !legal.includes(a); });
      $('#actInfo').innerHTML = `Your ${e.soft ? 'soft ' : ''}<b>${e.total}</b> vs dealer <b>${upLabel(info.upCard)}</b>`;
      $('#bHint').classList.toggle('hidden', cfg.mode === 'casino'); setBars('actionBar'); if (cfg.mode === 'learn') showOdds();
      userAction = a => { if (!legal.includes(a)) return; userAction = null; setBars('none'); res(a); };
    });
  }
  /* ---------- the coach ---------- */
  function adviseFor(info) {
    const up = E.val(info.upCard), legal = info.legal, un = unseenNow();   // the face-down card counts as unseen for the player
    const sol = new ST.Solver(rules, ST.probsFromUnseen(un));
    const d = sol.decide(info.cards, up, { fromSplit: info.fromSplit, canSplit: legal.includes('split'), noDouble: !legal.includes('double') });
    const ev = {}; legal.forEach(a => { if (d.ev[a] != null) ev[a] = d.ev[a]; });
    let best = null; for (const k in ev) if (best === null || ev[k] > ev[best]) best = k;
    const basic = chartAction(chart(), info.cards, up, legal, info.fromSplit), tc = tcNow();
    const idx = ST.indexPlay(info.cards, up, tc, rules, legal);
    return { ev, best, basic, idx, tc, up, hand: { cards: info.cards, bet: info.bet }, legal };
  }
  const NAME = { hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split', surrender: 'Surrender' };
  function recordDecision(act, a) {
    stats.dec++; const cost = Math.max(0, (a.ev[a.best] - (a.ev[act] != null ? a.ev[act] : a.ev[a.best])) * a.hand.bet);
    const good = act === a.basic || act === (a.idx && a.idx.to) || cost < 0.004 * a.hand.bet; if (good) stats.ok++; else stats.evLost += cost;
    const key = a.hand.cards.length === 2 && E.val(a.hand.cards[0]) === E.val(a.hand.cards[1]) ? 'Pairs' : E.evalHand(a.hand.cards).soft ? 'Soft hands' : 'Hard hands'; const sk = stats.skill[key] || (stats.skill[key] = [0, 0]); sk[1]++; if (good) sk[0]++;
    if (cfg.mode === 'casino') return;
    if (good) say('ok', `✓ ${NAME[act]} is right. ` + (a.idx && act === a.idx.to ? `Count play: at true count ${sg(a.tc, 1)} the ${a.idx.name} rule says ${NAME[a.idx.to]}.` : ''));
    else say('bad', `✗ Basic strategy says <b>${NAME[a.basic]}</b> here${a.best !== a.basic ? ' (exact odds with the cards left: ' + NAME[a.best] + ')' : ''}. ${NAME[act]} is worth ${sg(a.ev[act] * 100, 1)}% per bet vs ${sg(a.ev[a.best] * 100, 1)}%: about <b>${fmt(cost)}</b> lost in the long run.`);
  }
  function say(kind, html) { const c = $('#coachLine'); c.className = 'on ' + kind; c.innerHTML = html; }
  function hint() {
    if (!curInfo) return; const a = adviseFor(curInfo);
    say('hint', `💡 <b>${NAME[a.basic]}</b> is the basic-strategy play. ` + (a.idx ? `With the count at ${sg(a.tc, 1)} the index play is <b>${NAME[a.idx.to]}</b> (${a.idx.name}, deviate at ${sg(a.idx.idx, 0)}).` : '') + ` Open the Odds tab for the numbers.`); showOdds(); openPanel('odds');
  }
  function showOdds() {
    if (!curInfo) return; const a = adviseFor(curInfo), el = $('#t-odds'), keys = Object.keys(a.ev).sort((x, y) => a.ev[y] - a.ev[x]);
    const max = Math.max(0.6, ...keys.map(k => Math.abs(a.ev[k])));
    el.innerHTML = `<h3>Your options right now</h3><p class="mut">Expected win per $1 bet, computed exactly from the cards still in the shoe.</p>` + keys.map(k => `<div class="evrow ${k === a.best ? 'best' : ''}"><span>${NAME[k]}</span><div class="bar"><i class="${a.ev[k] < 0 ? 'neg' : ''}" style="width:${Math.abs(a.ev[k]) / max * 100}%"></i></div><b>${sg(a.ev[k] * 100, 1)}%</b></div>`).join('') +
      `<p class="note">Basic strategy: <b>${NAME[a.basic]}</b>${a.idx ? ` · Count play: <b>${NAME[a.idx.to]}</b> at TC ${sg(a.idx.idx, 0)}${a.idx.dir === 'lt' ? ' or lower' : '+'}` : ''}</p>` +
      `<p class="mut">A negative number means that play loses money on average: "Stand on 16 vs 10" feels bad, but hitting is worse.</p>`;
  }
  async function showResults(m) {
    const R = m.R, me = R[MY], sitting = !!(NETST.auto && NETST.auto[MY] && NETST.role === 'guest'); let net = sitting ? 0 : me.net;
    V.seats.forEach((s, i) => { const r = R[i]; r.hands.forEach((hr, hi) => { const h = s.hands[hi]; if (!h) return; h.res = hr.net > 0 ? 'win' : hr.net < 0 ? 'lose' : 'push'; h.msg = { blackjack: 'BLACKJACK +' + fmt(hr.net), win: 'WIN +' + fmt(hr.net), lose: 'LOSE ' + fmt(hr.net), bust: 'BUST ' + fmt(hr.net), push: 'PUSH', surrender: 'SURRENDER ' + fmt(hr.net), evenmoney: 'EVEN MONEY +' + fmt(hr.net) }[hr.outcome] || ''; }); s.face = i === MY || !(NETST.roster[i] || {}).bot ? '' : r.net > 0 ? pickFace(botId(i), ['win', 'win', 'laugh', 'smirk']) : r.net < 0 ? pickFace(botId(i), ['lose', 'lose', 'worry', 'gasp']) : pickFace(botId(i), ['content', 'think']); });
    $('#dTot').textContent = tot(V.dealer.map(k => k.c)); draw(); TURN = null;
    const anyBJ = me.hands.some(h => h.outcome === 'blackjack'), dealerBust = m.dTot > 21;
    if (dealerBust && !m.dBJ) { fxDealer('bust'); dealerPose(['tear', 'faint', 'wince', 'sweat', 'laugh'], 2400); }
    else if (!sitting) dealerPose(anyBJ ? ['clap', 'thumbs', 'cheer', 'salute'] : net > 0 ? ['payout', 'thumbs', 'clap', 'heart'] : net < 0 ? ['rake', 'smug', 'wink', 'toothpick'] : ['shrug', 'skeptic'], 2000);
    R.forEach((r, i) => r.hands.forEach((hr, hi) => { if (hr.net > 0) { setTimeout(() => fxHand(i, hi, 'coins'), 120 + dispOf(i) * 140); if (i === MY && hr.outcome === 'blackjack') { fxHand(i, hi, 'ring'); setTimeout(() => fxHand(i, hi, 'fire'), 350); } } }));
    if (net > 0) { sfx(anyBJ || net >= myBet * 2 ? 'kaching' : 'win'); sfx('potpush'); if (anyBJ) sfx('shine'); } else if (net < 0) sfx('lose');
    bankroll += net; if (bankroll < rules.minBet) { bankroll = cfg.bankroll; toast('Out of chips. The pit boss comped you a fresh stack.'); }
    if (!sitting) { stats.hands++; stats.net += net; stats.wagered += me.hands.reduce((a, h) => a + h.bet, 0); stats.expected += edgeAtBet * myBet; me.hands.forEach(h => { if (h.net > 0) stats.won++; else if (h.net < 0) stats.lost++; else stats.push++; if (h.outcome === 'blackjack') stats.bj++; }); stats.hist.push(Math.round(bankroll)); if (stats.hist.length > 400) stats.hist.shift(); }
    view.hist.push(view.rc); if (view.hist.length > 60) view.hist.shift();
    if (m.cut) { cutHit = true; toast('Cut card reached: the shoe is reshuffled next hand'); }
    save(); updateHUD(); renderStats();
    bet = Math.min(lastBet || rules.minBet, bankroll); busy = false; inRound = false; placed = false; showBank(); betInfo(); buildChips();
    setBars('nextBar');
  }
  function newHand() { dealerPose(['placeBets', 'announce', 'noMore'].slice(0, 2), 1800); bet = Math.min(lastBet || rules.minBet * 1, bankroll); placed = false; $('#coachLine').className = ''; setBars('betBar'); betInfo(); }

  /* ---------- the count dashboard ---------- */
  function updateHUD() {
    const el = $('#t-count'); if (!el) return; const tc = tcNow(), dl = decksLeft(), shown = cfg.mode === 'learn';
    const pen = view.n / (rules.decks * 52), cut = rules.penetration;
    $('#cutFill').style.width = (pen * 100) + '%'; $('#cutMark').style.left = (cut * 100) + '%'; $('#shoeTxt').textContent = rules.csm ? 'continuous shuffler' : Math.round(pen * 100) + '% dealt · ' + dl.toFixed(1) + ' decks left';
    if (!localStorage.getItem('pm.bj.v1.learned') && cfg.mode !== 'casino') el.insertAdjacentHTML('beforebegin', '');
    if (cfg.mode === 'casino') { el.innerHTML = '<h3>Casino mode</h3><p class="mut">No help: you are on your own, like the real thing. Switch to Learn or Practice in ⚙ for the count dashboard.</p>'; return; }
    if (cfg.mode === 'practice') { practiceUI(el); return; }
    const un = new Array(13).fill(0); for (let r = 0; r < 13; r++) un[r] = rules.decks * 4 - view.seen[r];
    const tot = un.reduce((a, b) => a + b, 0), edge = edgeNow() * 100;
    const bars = [...Array(13).keys()].map(r => { const exp = rules.decks * 4, left = un[r], tag = r < 5 ? 1 : r >= 8 ? -1 : 0; return `<div class="rk ${tag > 0 ? 'lo' : tag < 0 ? 'hi' : 'mid'}"><i style="height:${Math.max(3, left / exp * 100)}%"></i><b>${RANKS[r] === 'T' ? '10' : RANKS[r]}</b><small>${tag > 0 ? '+1' : tag < 0 ? '−1' : '0'}</small></div>`; }).join('');
    el.innerHTML = `<button class="act call wide" id="bCourse"><span>▶ New to counting? Learn with your dealer</span></button><div class="big"><div><small>RUNNING COUNT</small><b class="${view.rc > 0 ? 'pos' : view.rc < 0 ? 'neg' : ''}">${sg(view.rc, 0)}</b></div><div><small>TRUE COUNT</small><b class="${tc >= 1 ? 'pos' : tc <= -1 ? 'neg' : ''}">${sg(tc, 1)}</b></div><div><small>DECKS LEFT</small><b>${dl.toFixed(1)}</b></div></div>
      <div class="meter"><span>Your edge</span><div class="mt"><i style="left:${Math.max(0, Math.min(100, 50 + edge * 14))}%"></i><u></u></div><b class="${edge > 0 ? 'pos' : 'neg'}">${sg(edge, 2)}%</b></div>
      <p class="mut small">${rules.csm ? 'A continuous shuffler reshuffles after every hand, so there is nothing to count. This is why casinos use them.' : tc >= 2 ? '<b class="pos">The shoe is rich in tens and aces.</b> Bet more: blackjacks pay 3:2 and you double more.' : tc <= -1 ? 'The shoe is rich in small cards: the dealer busts less. Stay at the minimum.' : 'Neutral shoe. Bet the minimum and wait.'}</p>
      <h4>What is left in the shoe</h4><div class="rks">${bars}</div><p class="mut small">Bars show each rank as a share of its original count. Green low cards (+1) leaving the shoe, and tens/aces (−1) remaining, are what push the count up.</p>
      <h4>Count after each hand</h4>${spark(view.hist.concat([view.rc]), 'rc')}
      <p class="note">Running count ÷ decks left = true count. Each +1 true count is worth about +0.5% to you.</p>`;
    const bc = $('#bCourse'); if (bc) bc.onclick = () => BJ.lesson.start();
  }
  function spark(a, cls) { if (a.length < 2) return '<div class="mut small">Play a few hands to see the trend.</div>'; const mn = Math.min(0, ...a), mx = Math.max(1, ...a), W = 300, H = 56, p = a.map((v, i) => (i / (a.length - 1) * W).toFixed(1) + ',' + (H - (v - mn) / (mx - mn) * H).toFixed(1)).join(' '), z = H - (0 - mn) / (mx - mn) * H; return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${z}" y2="${z}"/><polyline points="${p}"/></svg>`; }
  let guess = 0;
  function practiceUI(el) {
    el.innerHTML = `<h3>Practice: keep the count in your head</h3><p class="mut">Add +1 for 2–6, 0 for 7–9, −1 for 10–A as every card is turned up. The count is hidden. When you want, enter it and check.</p>
      <div class="guess"><button data-g="-1" aria-label="minus one">−</button><b id="gv">${sg(guess, 0)}</b><button data-g="1" aria-label="plus one">+</button></div><button class="act call wide" id="gCheck"><span>Check my count</span></button>
      <div class="stat3"><div><small>Right</small><b>${stats.cOk}/${stats.cTry}</b></div><div><small>Streak</small><b>${stats.cStreak}</b></div><div><small>Best</small><b>${stats.cBest}</b></div></div><div id="gRes"></div>
      <h4>Tag table</h4><div class="tags"><span class="lo">2 3 4 5 6 → +1</span><span class="mid">7 8 9 → 0</span><span class="hi">10 J Q K A → −1</span></div>`;
    $$('[data-g]', el).forEach(b => b.onclick = () => { guess += +b.dataset.g; $('#gv').textContent = sg(guess, 0); });
    $('#gCheck').onclick = () => { stats.cTry++; const ok = guess === view.rc; if (ok) { stats.cOk++; stats.cStreak++; stats.cBest = Math.max(stats.cBest, stats.cStreak); } else stats.cStreak = 0; save(); $('#gRes').innerHTML = ok ? `<p class="ok">✓ Spot on: running count ${sg(view.rc, 0)}. True count ${sg(tcNow(), 1)}.</p>` : `<p class="bad">✗ The count is <b>${sg(view.rc, 0)}</b> (you said ${sg(guess, 0)}). True count ${sg(tcNow(), 1)}. Tip: count in pairs that cancel (a 5 and a K = 0).</p>`; guess = view.rc; $('.stat3', el).innerHTML = `<div><small>Right</small><b>${stats.cOk}/${stats.cTry}</b></div><div><small>Streak</small><b>${stats.cStreak}</b></div><div><small>Best</small><b>${stats.cBest}</b></div>`; sfx(ok ? 'shine' : 'lose'); };
  }
  function countPrompt() { }
  /* ---------- stats tab ---------- */
  function renderStats() {
    const el = $('#t-stats'); const acc = stats.dec ? Math.round(stats.ok / stats.dec * 100) : 0, ev = stats.expected;
    const line = stats.hist.length > 1 ? (() => { const a = stats.hist, mn = Math.min(...a), mx = Math.max(...a), W = 300, H = 90; const p = a.map((v, i) => (i / (a.length - 1) * W).toFixed(1) + ',' + (H - (v - mn) / Math.max(1, mx - mn) * H).toFixed(1)).join(' '); return `<svg class="spark big" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${p}"/></svg><div class="mut small">Bankroll over your last ${a.length} hands: ${fmt(mn)} – ${fmt(mx)}</div>`; })() : '<div class="mut small">Play a few hands to chart your bankroll.</div>';
    el.innerHTML = `<h3>Session</h3>${line}<div class="stat3"><div><small>Hands</small><b>${stats.hands}</b></div><div><small>Net</small><b class="${stats.net >= 0 ? 'pos' : 'neg'}">${fmt(stats.net)}</b></div><div><small>Win %</small><b>${stats.hands ? Math.round(stats.won / (stats.won + stats.lost + stats.push || 1) * 100) : 0}</b></div></div>
      <div class="stat3"><div><small>Decision accuracy</small><b>${acc}%</b></div><div><small>Cost of mistakes</small><b class="neg">${fmt(-stats.evLost)}</b></div><div><small>Blackjacks</small><b>${stats.bj}</b></div></div>
      <h4>Luck vs. expectation</h4><p class="mut small">Your bets carried an average expected result of <b>${fmt(ev)}</b> (from the edge at the time of each bet). You actually got <b>${fmt(stats.net)}</b>. The gap is variance: blackjack results swing far more than the small edge, which is why even a perfect counter needs a big bankroll.</p>
      <h4>Where you lose accuracy</h4>${Object.keys(stats.skill).map(k => { const s = stats.skill[k]; return `<div class="evrow"><span>${k}</span><div class="bar"><i style="width:${s[0] / s[1] * 100}%"></i></div><b>${Math.round(s[0] / s[1] * 100)}%</b></div>`; }).join('') || '<p class="mut small">No decisions yet.</p>'}
      <button class="lnk" id="bReset">Reset stats &amp; bankroll</button>`;
    const r = $('#bReset'); if (r) r.onclick = () => { if (!confirm('Reset your stats and bankroll?')) return; stats = { hands: 0, won: 0, lost: 0, push: 0, bj: 0, net: 0, wagered: 0, expected: 0, dec: 0, ok: 0, evLost: 0, hist: [], cOk: 0, cTry: 0, cStreak: 0, cBest: 0, skill: {} }; bankroll = cfg.bankroll; save(); renderStats(); betInfo(); };
  }
  /* ---------- UI plumbing ---------- */
  let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }
  function openPanel(t) { $('#panel').classList.add('open'); tab(t); }
  function tab(t) { $$('.tabs button[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === t)); $$('.pbody .tab').forEach(x => x.classList.toggle('on', x.id === 't-' + t)); if (t === 'train') trainMenu(); if (t === 'stats') renderStats(); if (t === 'count') updateHUD(); }
  function settings() {
    const m = $('#modal'), s = $('#sheet'); m.classList.remove('hidden');
    s.innerHTML = `<h2>Table <em>rules</em></h2><p class="lead">Pick the game. The strategy advice is re-derived from these exact rules, so the chart changes with them.</p>
      <div class="presets">${Object.keys(E.PRESETS).map(k => `<button class="preset ${k === cfg.preset ? 'on' : ''}" data-p="${k}"><b>${E.PRESETS[k].name}</b><small>${E.PRESETS[k].blurb}</small></button>`).join('')}</div>
      <h3>Mode</h3><div class="seg" id="modeSeg"><button data-m="learn" class="${cfg.mode === 'learn' ? 'on' : ''}">Learn<small>count + coach shown</small></button><button data-m="practice" class="${cfg.mode === 'practice' ? 'on' : ''}">Practice<small>you count, coach grades</small></button><button data-m="casino" class="${cfg.mode === 'casino' ? 'on' : ''}">Casino<small>no help</small></button></div>
      <h3>Table view</h3><div class="seg" id="viewSeg"><button data-v="scene" class="${SCENE ? 'on' : ''}">Scene<small>painted table, dealer up front</small></button><button data-v="classic" class="${SCENE ? '' : 'on'}">Classic<small>the original felt</small></button></div>
      <p class="mut small">Starting bankroll (play money): <select id="selBank">${[500, 1000, 5000, 10000].map(v => `<option ${v === cfg.bankroll ? 'selected' : ''}>${v}</option>`).join('')}</select> &nbsp; Max ramp (units): <select id="selSprd">${[4, 6, 8, 12].map(v => `<option ${v === cfg.sprd ? 'selected' : ''}>${v}</option>`).join('')}</select></p>
      <button class="act raise wide" id="sDone"><span>Done</span></button>`;
    $$('.preset', s).forEach(b => b.onclick = () => { if (inRound || busy || NETST.role === 'guest') { toast && toast(NETST.role === 'guest' ? 'The host picks the rules.' : 'Finish the round first, then change the rules.'); return; } cfg.preset = b.dataset.p; save(); buildRules(); newShoe(); stage(); $$('.preset', s).forEach(x => x.classList.toggle('on', x === b)); });
    $$('#modeSeg button', s).forEach(b => b.onclick = () => { cfg.mode = b.dataset.m; save(); $$('#modeSeg button', s).forEach(x => x.classList.toggle('on', x === b)); updateHUD(); betInfo(); });
    $$('#viewSeg button', s).forEach(b => b.onclick = () => { if ((b.dataset.v === 'scene') === SCENE) return; if (inRound || busy || NETST.role !== 'solo') { toast('Finish the round (and leave any shared table) first, then switch the view.'); return; } cfg.view = b.dataset.v; save(); location.reload(); });
    $('#selBank').onchange = e => { cfg.bankroll = +e.target.value; bankroll = cfg.bankroll; save(); showBank(); }; $('#selSprd').onchange = e => { cfg.sprd = +e.target.value; save(); };
    $('#sDone').onclick = () => m.classList.add('hidden'); m.onclick = e => { if (e.target === m) m.classList.add('hidden'); };
  }
  function stage() { // re-stage the table after a rules change
    $('#pRules').textContent = `${rules.csm ? 'CSM' : rules.decks + 'D'} · ${rules.s17 ? 'S17' : 'H17'} · ${rules.bjPays === 1.5 ? '3:2' : rules.bjPays === 1.2 ? '6:5' : '1:1'}${rules.surrender === 'late' ? ' · LS' : ''}`;
    { const tx = rules.bjPays === 1.5 ? 'BLACKJACK PAYS 3 TO 2' : rules.bjPays === 1.2 ? 'BLACKJACK PAYS 6 TO 5' : 'BLACKJACK PAYS EVEN MONEY'; $('.feltlogo').textContent = tx; $$('.scArc').forEach(a => { a.textContent = tx; }); }
    V = newV(); elCache.clear(); $('#seats').textContent = ''; draw(); buildChips(); updateHUD(); if (!busy) { setBars('betBar'); betInfo(); }
  }
  /* ---------- trainers ---------- */
  const tr = () => $('#t-train');
  function trainMenu() {
    tr().innerHTML = `<h3>Training room</h3><p class="mut">From zero to counting. Do them in order, or jump around.</p>
      <div class="menu">
      <button data-d="course" class="feature"><b>▶ Counting 101 with your dealer</b><small>${(PM.dealers.byId[cfg.dealer] || { name: 'Your dealer' }).name} teaches you from zero, out loud, with practice</small></button>
      <button data-d="learn"><b>1 · How counting works</b><small>The idea in five minutes, with live examples</small></button>
      <button data-d="chart"><b>2 · Basic strategy chart</b><small>The exact odds for every hand. Tap a cell</small></button>
      <button data-d="flash"><b>3 · Strategy flashcards</b><small>Drill hands until the chart is automatic</small></button>
      <button data-d="speed"><b>4 · Card speed drill</b><small>Keep a running count of a flashing deck</small></button>
      <button data-d="tc"><b>5 · True count drill</b><small>Convert running count and decks left</small></button>
      <button data-d="idx"><b>6 · Deviation drill</b><small>The Illustrious 18 and Fab 4 plays</small></button>
      <button data-d="sim"><b>7 · Simulation lab</b><small>Watch flat betting vs. counting over thousands of hands</small></button></div>`;
    $$('.menu button', tr()).forEach(b => b.onclick = () => ({ course: () => BJ.lesson.start(), learn, chart: chartView, flash, speed, tcdrill, idx, sim })[b.dataset.d === 'tc' ? 'tcdrill' : b.dataset.d]());
  }
  const back = '<button class="lnk back" id="tBack">← Training room</button>';
  const wire = () => { const b = $('#tBack'); if (b) b.onclick = trainMenu; };
  function learn() {
    tr().innerHTML = back + `<h3>How card counting works</h3>
    <div class="lesson"><b>1. The game has memory.</b><p>When a card is dealt it leaves the shoe. If lots of small cards leave, what remains is rich in tens and aces. That favors <i>you</i>: you hit blackjack (paid 3:2), you double and split more profitably, and the dealer, who must hit 16 or less, busts more.</p></div>
    <div class="lesson"><b>2. Hi-Lo tags every card.</b><div class="tags"><span class="lo">2 3 4 5 6 → +1</span><span class="mid">7 8 9 → 0</span><span class="hi">10 J Q K A → −1</span></div><p>Add them up as cards appear: that is the <b>running count</b>. A high count means a ten-rich shoe left.</p></div>
    <div class="lesson"><b>3. Divide by decks left.</b><p>A running count of +6 means little with 6 decks left (<b>true count +1</b>) and a lot with 2 decks left (<b>+3</b>). True count = running count ÷ decks remaining. Each true count point is worth roughly <b>+0.5%</b> to your edge.</p></div>
    <div class="lesson"><b>4. Bet more when it is rich.</b><p>The house edge on a good game is only ~0.4%. Around true count +1 you break even, and above +2 you have the edge. Bet the minimum when it is low and 4–8 units when it is high.</p></div>
    <div class="lesson"><b>5. Tweak a few plays.</b><p>With a high count, insure against dealer aces (+3), stand on 16 vs 10 (0+), double 10 vs 10 (+4)... These are the <i>Illustrious 18</i>. Practice them in drill 6.</p></div>
    <div class="lesson warn"><b>6. The honest part.</b><p>Counting is legal but casinos can ask you to leave. A good counter's edge is about 0.5–1.5% over the house, with huge swings: your bankroll can fall 50% in a normal run. Continuous shufflers and shallow shoe penetration remove it entirely. Run the simulation lab to see that for yourself.</p></div>
    <button class="act raise wide" id="tGo"><span>Try the card speed drill</span></button>`; wire(); $('#tGo').onclick = speed;
  }
  function chartView() {
    const c = chart(), ups = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], u = v => v === 11 ? 'A' : v;
    const cellc = x => ({ H: 'h', S: 's', D: 'd', Ds: 'd', P: 'p', R: 'r' }[x]);
    const rows = (title, keys, get) => `<tr><th colspan="11" class="sec">${title}</th></tr>` + keys.map(k => `<tr><th>${get[0](k)}</th>${ups.map(up => { const x = get[1](k)[up]; return `<td class="${cellc(x)}" data-k="${get[2](k)}|${up}">${x}</td>`; }).join('')}</tr>`).join('');
    tr().innerHTML = back + `<h3>Basic strategy · ${rules.name}</h3><p class="mut small">Derived from these rules. <b>H</b>it <b>S</b>tand <b>D</b>ouble (<b>Ds</b> = double, else stand) <b>P</b>split <b>R</b>surrender. Tap any cell.</p>
      <div class="chartwrap"><table class="chart"><tr><th></th>${ups.map(up => `<th>${u(up)}</th>`).join('')}</tr>
      ${rows('Hard', [17, 16, 15, 14, 13, 12, 11, 10, 9, 8], [k => k, k => c.hard[k], k => 'h' + k])}
      ${rows('Soft', [9, 8, 7, 6, 5, 4, 3, 2].map(k => 'A' + k), [k => k, k => c.soft[k], k => 's' + k])}
      ${rows('Pairs', [11, 10, 9, 8, 7, 6, 5, 4, 3, 2], [k => k === 11 ? 'AA' : k + ',' + k, k => c.pair[k], k => 'p' + k])}</table></div><div id="cellInfo" class="note">Tap a cell for the reason.</div>`; wire();
    $$('td', tr()).forEach(td => td.onclick = () => { const [k, up] = td.dataset.k.split('|'); cellInfo(k, +up); });
  }
  function handFor(k) { const C = v => v === 11 ? 48 : v === 10 ? 32 : (v - 2) * 4; if (k[0] === 'h') { const t = +k.slice(1); return t <= 11 ? [C(2), C(t - 2 > 10 ? 10 : t - 2)] : t <= 19 ? [C(10), C(t - 10)] : [C(10), C(10)]; } if (k[0] === 's') return [C(11), C(+k.slice(2))]; const v = +k.slice(1); return [C(v), C(v) + 1]; }
  function cellInfo(k, up) {
    const cards = handFor(k), cu = (up === 11 ? 48 : up === 10 ? 32 : (up - 2) * 4), u = new Array(13).fill(rules.decks * 4); cards.concat([cu]).forEach(c => u[c >> 2]--);
    const d = new ST.Solver(rules, ST.probsFromUnseen(u)).decide(cards, up, { canSplit: k[0] === 'p' }), dist = new ST.Solver(rules, ST.probsFromUnseen(u)).dist(up);
    const keys = Object.keys(d.ev).sort((a, b) => d.ev[b] - d.ev[a]);
    $('#cellInfo').innerHTML = `<b>${k[0] === 'h' ? 'Hard ' + k.slice(1) : k[0] === 's' ? 'Soft ' + k.slice(1) : 'Pair of ' + (k.slice(1) === '11' ? 'aces' : k.slice(1) + 's')}</b> vs dealer <b>${up === 11 ? 'Ace' : up}</b><br>` + keys.map(a => `${NAME[a]} <b>${sg(d.ev[a] * 100, 1)}%</b>`).join(' · ') + `<br><small>The dealer busts ${(dist[5] * 100).toFixed(0)}% of the time with this upcard. Final totals: ${[17, 18, 19, 20, 21].map((t, i) => t + ': ' + (dist[i] * 100).toFixed(0) + '%').join(', ')}.</small>`;
  }
  /* flashcards */
  let fl = { n: 0, ok: 0, streak: 0 };
  function flash() {
    const solver = null, up = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11][Math.floor(Math.random() * 10)], kind = Math.random(); let cards;
    const R = () => Math.floor(Math.random() * 13) * 4 + Math.floor(Math.random() * 4);
    do { cards = [R(), R()]; } while (E.evalHand(cards).bj);
    const ch = chart(), legal = ['hit', 'stand', 'double'].concat(E.val(cards[0]) === E.val(cards[1]) ? ['split'] : [], rules.surrender === 'late' ? ['surrender'] : []);
    const right = chartAction(ch, cards, up, legal, false), e = E.evalHand(cards), upc = (up === 11 ? 48 : up === 10 ? 32 : (up - 2) * 4) + 1;
    tr().innerHTML = back + `<h3>Strategy flashcards</h3><div class="stat3"><div><small>Right</small><b>${fl.ok}/${fl.n}</b></div><div><small>Streak</small><b>${fl.streak}</b></div></div><div class="fcards"><div class="hand">${cards.map(c => PM.gfx.cardEl(c, true).outerHTML.replace('class="card', 'class="card up')).join('')}</div><div class="vs">vs</div><div class="hand">${PM.gfx.cardEl(upc, true).outerHTML.replace('class="card', 'class="card up')}</div></div><p class="mut">${e.soft ? 'Soft ' : 'Hard '}${e.total}${legal.includes('split') ? ' (a pair)' : ''}: what is the correct play?</p><div class="choices">${legal.map(a => `<button class="act ${a === 'stand' ? 'fold' : a === 'hit' ? 'call' : 'raise'}" data-a="${a}"><span>${NAME[a]}</span></button>`).join('')}</div><div id="fRes"></div>`; wire();
    $$('.choices .act', tr()).forEach(b => b.onclick = () => { const ok = b.dataset.a === right; fl.n++; if (ok) { fl.ok++; fl.streak++; } else fl.streak = 0; sfx(ok ? 'shine' : 'lose'); cellInfo2(cards, up, right, ok); });
  }
  function cellInfo2(cards, up, right, ok) {
    const u = new Array(13).fill(rules.decks * 4); cards.concat([(up === 11 ? 48 : up === 10 ? 32 : (up - 2) * 4)]).forEach(c => u[c >> 2]--);
    const d = new ST.Solver(rules, ST.probsFromUnseen(u)).decide(cards, up, { canSplit: E.val(cards[0]) === E.val(cards[1]) }), dist = new ST.Solver(rules, ST.probsFromUnseen(u)).dist(up);
    $('#fRes').innerHTML = `<p class="${ok ? 'ok' : 'bad'}">${ok ? '✓ Correct' : '✗ Not quite'}: <b>${NAME[right]}</b>. ` + Object.keys(d.ev).sort((a, b) => d.ev[b] - d.ev[a]).map(a => `${NAME[a]} ${sg(d.ev[a] * 100, 1)}%`).join(' · ') + `</p><p class="mut small">The dealer busts ${(dist[5] * 100).toFixed(0)}% from this upcard.</p><button class="act call wide" id="fNext"><span>Next</span></button>`; $('#fNext').onclick = flash; $$('.choices .act', tr()).forEach(b => b.disabled = true);
  }
  /* card speed drill */
  function speed() {
    let n = 20, ms = 1200, deck = [];
    tr().innerHTML = back + `<h3>Card speed drill</h3><p class="mut">Cards flash one at a time. Keep the running count (+1 for 2–6, −1 for 10–A). Enter it at the end. A full deck always ends at 0.</p>
      <p>Cards: <select id="spN"><option value="10">10</option><option value="20" selected>20</option><option value="52">full deck (52)</option></select> Speed: <select id="spS"><option value="1800">slow</option><option value="1200" selected>medium</option><option value="800">fast</option><option value="500">casino</option></select> <label><input type="checkbox" id="spT"> show tags</label></p><button class="act raise wide" id="spGo"><span>Start</span></button><div id="spArea"></div>`; wire();
    $('#spGo').onclick = async () => {
      n = +$('#spN').value; ms = +$('#spS').value; const tags = $('#spT').checked, arr = PM.rng.shuffle([...Array(52).keys()]).slice(0, n); let rc = 0; $('#spGo').classList.add('hidden'); const a = $('#spArea');
      for (const c of arr) { rc += tagOf(c); a.innerHTML = `<div class="flashcard">${PM.gfx.cardEl(c, true).outerHTML.replace('class="card', 'class="card up')}${tags ? `<div class="tg ${tagOf(c) > 0 ? 'pos' : tagOf(c) < 0 ? 'neg' : ''}">${sg(tagOf(c), 0)}</div>` : ''}</div>`; sfx('flip'); await sleep(ms); a.innerHTML = '<div class="flashcard"></div>'; await sleep(80); }
      a.innerHTML = `<p>What is the running count?</p><div class="guess"><button data-g="-1">−</button><b id="spv">0</b><button data-g="1">+</button></div><button class="act call wide" id="spChk"><span>Check</span></button><div id="spRes"></div>`; let g = 0;
      $$('[data-g]', a).forEach(b => b.onclick = () => { g += +b.dataset.g; $('#spv').textContent = sg(g, 0); }); $('#spChk').onclick = () => { const ok = g === rc; $('#spRes').innerHTML = `<p class="${ok ? 'ok' : 'bad'}">${ok ? '✓ Correct' : '✗ The count was ' + sg(rc, 0)}: ${arr.map(c => `<span class="tgc ${tagOf(c) > 0 ? 'pos' : tagOf(c) < 0 ? 'neg' : ''}">${RANKS[c >> 2] === 'T' ? '10' : RANKS[c >> 2]}</span>`).join('')}</p>`; sfx(ok ? 'shine' : 'lose'); };
    };
  }
  function tcdrill() {
    const dl = [1, 1.5, 2, 2.5, 3, 4, 5][Math.floor(Math.random() * 7)], rc = Math.round((Math.random() * 16 - 4)), tc = rc / dl;
    tr().innerHTML = back + `<h3>True count drill</h3><p class="mut">True count = running count ÷ decks left. Round to the nearest whole number.</p><div class="big"><div><small>RUNNING COUNT</small><b>${sg(rc, 0)}</b></div><div><small>DECKS LEFT</small><b>${dl}</b></div></div><div class="guess"><button data-g="-1">−</button><b id="tcv">0</b><button data-g="1">+</button></div><button class="act call wide" id="tcChk"><span>Check</span></button><div id="tcRes"></div>`; wire(); let g = 0;
    $$('[data-g]', tr()).forEach(b => b.onclick = () => { g += +b.dataset.g; $('#tcv').textContent = sg(g, 0); });
    $('#tcChk').onclick = () => { const ok = g === Math.round(tc); $('#tcRes').innerHTML = `<p class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'} ${rc} ÷ ${dl} = ${tc.toFixed(2)} → <b>${sg(Math.round(tc), 0)}</b>. Your edge here is about ${sg(ST.edgeAtTC(rules, tc) * 100, 2)}%.</p><button class="act call wide" id="tcN"><span>Next</span></button>`; $('#tcN').onclick = tcdrill; sfx(ok ? 'shine' : 'lose'); };
  }
  function idx() {
    const list = ST.INDEX.filter(d => d.to !== 'insurance' && !d.below && d.base); const d = list[Math.floor(Math.random() * list.length)];
    const above = Math.random() < .5, tc = above ? d.idx + Math.floor(Math.random() * 3) : d.idx - 1 - Math.floor(Math.random() * 3), right = above ? d.to : d.base;
    tr().innerHTML = back + `<h3>Deviation drill</h3><p class="mut">The true count changes the best play. At what count does it flip?</p><div class="big"><div><small>HAND</small><b style="font-size:20px">${d.name}</b></div><div><small>TRUE COUNT</small><b class="${tc > 0 ? 'pos' : tc < 0 ? 'neg' : ''}">${sg(tc, 0)}</b></div></div><div class="choices">${[d.base, d.to].map(a => `<button class="act ${a === 'stand' ? 'fold' : a === 'hit' ? 'call' : 'raise'}" data-a="${a}"><span>${NAME[a]}</span></button>`).join('')}</div><div id="iRes"></div>`; wire();
    $$('.choices .act', tr()).forEach(b => b.onclick = () => { const ok = b.dataset.a === right; $('#iRes').innerHTML = `<p class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'} <b>${NAME[right]}</b>. The rule: ${d.name} → <b>${NAME[d.to]}</b> at true count <b>${sg(d.idx, 0)}</b> or higher; otherwise ${NAME[d.base]}.</p><button class="act call wide" id="iN"><span>Next</span></button>`; $('#iN').onclick = idx; $$('.choices .act', tr()).forEach(x => x.disabled = true); sfx(ok ? 'shine' : 'lose'); });
  }
  /* ---------- simulator ---------- */
  function simRun(rl, hands, counter, spread, seed) {
    const sh = new E.Shoe(rl, PM.rng), ch = ST.chart(rl), minB = rl.minBet; let bank = 0, played = 0, wag = 0; const path = [0];
    const unitBank = []; let rc = 0;
    for (let i = 0; i < hands; i++) {
      if (sh.needShuffle()) { sh.shuffle(); rc = 0; }
      const dl = Math.max(.25, (sh.total - sh.seenN) / 52), tc = rl.csm ? 0 : sh.rc / dl;
      const b = counter ? minB * ST.rampUnits(tc, spread) : minB;
      const r = new E.Round(sh, rl, [{ bet: b }]); r.deal();
      if (r.phase === 'insurance') { r.takeInsurance(0, counter && tc >= 3); r.finishInsurance(); }
      let g = 0; while (r.phase === 'play' && g++ < 60) { const h = r.curHand(), lg = r.legal().filter(a => a !== 'surrender' || true), up = E.val(r.dealer.cards[0]); let a = chartAction(ch, h.cards, up, lg, h.fromSplit); if (counter) { const ip = ST.indexPlay(h.cards, up, tc, rl, lg); if (ip) a = ip.to; } if (!lg.includes(a)) a = 'stand'; r.act(a); }
      if (r.phase === 'dealer') r.dealerPlay(); bank += r.results[0].net; wag += b; if ((i + 1) % Math.max(1, Math.floor(hands / 60)) === 0) path.push(bank);
    }
    return { net: bank, wag, path, min: Math.min(...path) };
  }
  function sim() {
    tr().innerHTML = back + `<h3>Simulation lab</h3><p class="mut">Plays real hands through the same engine, using perfect basic strategy. <b>Flat</b> always bets 1 unit. <b>Counter</b> uses Hi-Lo with your bet ramp and the index plays. Rules: <b>${rules.name}</b>.</p>
      <p>Hands per run: <select id="smN"><option>2000</option><option selected>5000</option><option>10000</option></select> Paths: <select id="smP"><option>10</option><option selected>20</option></select> <small>(bankroll in units of the table minimum)</small></p><button class="act raise wide" id="smGo"><span>Run simulation</span></button><div id="smOut"></div>`; wire();
    $('#smGo').onclick = async () => {
      const hands = +$('#smN').value, np = +$('#smP').value, out = $('#smOut'); $('#smGo').disabled = true; const flat = [], cnt = [];
      for (let p = 0; p < np; p++) { out.innerHTML = `<p class="mut">Simulating… ${p}/${np} paths</p>`; await sleep(15); flat.push(simRun(rules, hands, false, cfg.sprd)); cnt.push(simRun(rules, hands, true, cfg.sprd)); }
      $('#smGo').disabled = false; const u = rules.minBet, avg = a => a.reduce((x, y) => x + y.net, 0) / a.length / u, wavg = a => a.reduce((x, y) => x + y.net, 0) / a.reduce((x, y) => x + y.wag, 0), ruin = a => a.filter(x => x.min < -100 * u).length;
      const W = 320, H = 150, all = flat.concat(cnt).flatMap(r => r.path.map(v => v / u)), mn = Math.min(...all), mx = Math.max(...all), X = (i, n) => i / (n - 1) * W, Y = v => H - (v - mn) / Math.max(1, mx - mn) * H;
      const lines = (a, cls) => a.map(r => `<polyline class="${cls}" points="${r.path.map((v, i) => X(i, r.path.length).toFixed(1) + ',' + Y(v / u).toFixed(1)).join(' ')}"/>`).join('');
      out.innerHTML = `<svg class="simchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" class="zero"/>${lines(flat, 'fl')}${lines(cnt, 'ct')}</svg><div class="legend"><span class="fl">━ Flat betting</span><span class="ct">━ Counting + ramp</span></div>
        <div class="stat3"><div><small>Flat avg</small><b class="${avg(flat) >= 0 ? 'pos' : 'neg'}">${sg(avg(flat), 0)}u</b></div><div><small>Counter avg</small><b class="${avg(cnt) >= 0 ? 'pos' : 'neg'}">${sg(avg(cnt), 0)}u</b></div><div><small>Paths below −100u</small><b>${ruin(flat)} / ${ruin(cnt)}</b></div></div>
        <div class="stat3"><div><small>Flat edge</small><b>${sg(wavg(flat) * 100, 2)}%</b></div><div><small>Counter edge</small><b>${sg(wavg(cnt) * 100, 2)}%</b></div><div><small>Hands</small><b>${hands.toLocaleString()}</b></div></div>
        <p class="note">${rules.csm ? 'With a continuous shuffler the counter has no information, so the lines match: no edge.' : 'Notice how <b>wide</b> the paths spread even with an edge: after 5,000 hands some counters are down and some flat bettors are up. Skill shows over very long runs, and a real bankroll must survive the swings.'}</p>`;
    };
  }

  /* keep the screen awake while playing together, and say hello again when the app comes back to the front */
  let wl = null;
  async function wake() { try { if (NETST.role !== 'solo' && !wl && navigator.wakeLock) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); } else if (NETST.role === 'solo' && wl) { wl.release(); wl = null; } } catch (e) { wl = null; } }
  document.addEventListener('visibilitychange', () => {
    if (NETST.role === 'host' && document.visibilityState !== 'visible') for (const k in NETST.peers) NETST.peers[k].send({ t: 'hold', on: true });   // best effort: the phone may be frozen a moment later
    if (document.visibilityState !== 'visible' || NETST.role === 'solo') return; wake(); const c = NETST.host; if (c) c.send({ t: 'back' }); for (const k in NETST.peers) { NETST.peers[k].send({ t: 'back' }); if (NETST.role === 'host') NETST.peers[k].send({ t: 'hold', on: false }); }
  });
  /* the host's phone left the foreground: the table is paused, not broken */
  function hold(on) { let h = $('#pgHold'); if (!on) { if (h) h.remove(); return; } if (!h) { h = document.createElement('div'); h.id = 'pgHold'; h.innerHTML = '<b>Host stepped away</b><span>The game is paused and picks up where it left off when they are back.</span>'; document.body.appendChild(h); } }

  /* ---------- play together: one phone hosts (runs the real engine), up to two others join over WebRTC ---------- */
  const BOTR = () => [{ name: 'Ana', bot: true }, { name: cfg.name || 'You', bot: false }, { name: 'Gus', bot: true }];
  const clean = s => String(s || '').replace(/[<>&"']/g, '').trim().slice(0, 12);
  function hostRefresh() { if (!busy) { draw(); betInfo(); } }
  function hostJoin(conn, m) {
    if (m.game && m.game !== 'bj') { conn.send({ t: 'bye', why: 'That link is for a different game.' }); setTimeout(() => conn.close(), 400); return -1; }
    if (m.proto !== PROTO) { conn.send({ t: 'bye', why: 'Your game is out of date. Reload the page (twice) and tap the link again.' }); setTimeout(() => conn.close(), 400); return -1; }
    let nmj = clean(m.name) || 'Guest', now = Date.now(); const tok = String(m.tok || '').slice(0, 24).replace(/[^a-z0-9]/gi, '');
    const dup = tok && [0, 2].find(s => NETST.peers[s] && NETST.toks[s] === tok);   // the same phone again: the new connection takes the seat over
    if (typeof dup === 'number') { const c = NETST.peers[dup], pd = NETST.pend[dup]; NETST.held[dup] = { name: NETST.roster[dup].name, until: now + 600000, tok }; delete NETST.peers[dup]; delete NETST.live[dup]; delete NETST.away[dup]; if (pd) pd.res(pd.fb); try { c.onclose = null; c.close(); } catch (e) { } } [0, 2].forEach(s => { if (NETST.held[s] && NETST.held[s].until < now) delete NETST.held[s]; });
    const seat = [0, 2].find(s => !NETST.peers[s] && NETST.held[s] && (NETST.held[s].tok ? NETST.held[s].tok === tok : NETST.held[s].name === nmj)) ?? [0, 2].find(s => !NETST.peers[s] && !NETST.held[s]) ?? [0, 2].find(s => !NETST.peers[s] && NETST.held[s].until - now < 8 * 60000);   // a seat held for someone else stays theirs for the first two minutes
    if (seat == null) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return -1; }
    const back = !!NETST.held[seat]; if (!back) { const base = nmj; let k = 1; while (NETST.roster.some((r, i) => i !== seat && r.name === nmj) || /^(host|you)$/i.test(nmj)) nmj = base.slice(0, 9) + ' ' + (++k); }
    NETST.role = 'host'; delete NETST.held[seat]; delete NETST.away[seat]; wake(); NETST.peers[seat] = conn; NETST.roster[seat] = { name: nmj, bot: false }; NETST.toks[seat] = tok; if (inRound) NETST.late[seat] = true; else delete NETST.late[seat];
    conn.onmsg = x => hostMsg(seat, x); conn.onclose = () => hostDrop(seat, conn);
    conn.onaway = a => hostAway(seat, a);
    conn.send({ t: 'hello', proto: PROTO, seat, you: nmj, preset: cfg.preset, roster: NETST.roster, dealer: cfg.dealer, inRound, view: inRound ? null : viewOut() });
    bcastLive({ t: 'roster', roster: NETST.roster }); toast(NETST.roster[seat].name + (back ? ' is back at the table' : ' joined the table')); sfx('chips'); hostRefresh(); return seat;
  }
  function hostMsg(seat, m) {
    if (m.t === 'bet') { if (m.amt == null) delete NETST.bets[seat]; else { const a = Math.round(+m.amt); if (a >= rules.minBet && a <= rules.maxBet) NETST.bets[seat] = a; } if (!busy) betInfo(); }
    else if (m.t === 'act') { const p = NETST.pend[seat]; if (p && p.kind === 'act' && m.tid === p.tid && /^(hit|stand|double|split|surrender)$/.test(String(m.a))) p.res(String(m.a)); }
    else if (m.t === 'insr') { const p = NETST.pend[seat]; if (p && p.kind === 'ins' && m.tid === p.tid) p.res(!!m.y); }
    else if (m.t === 'bye') { const c = NETST.peers[seat]; NETST.leaving = NETST.leaving || {}; NETST.leaving[seat] = true; if (c) c.close(); }
  }
  function hostAway(seat, a) {
    if (!NETST.peers[seat]) return; if (a) NETST.away[seat] = true; else delete NETST.away[seat];
    const p = NETST.pend[seat]; if (a && p && p.shorten) p.shorten(25000); toast(NETST.roster[seat].name + (a ? ' stepped away: they have a few seconds, then the dealer stands for them' : ' is back')); hostRefresh();
  }
  function hostDrop(seat, conn) {
    if (NETST.peers[seat] !== conn) return; const nm = NETST.roster[seat].name, left = NETST.leaving && NETST.leaving[seat]; if (NETST.leaving) delete NETST.leaving[seat]; if (!left) NETST.held[seat] = { name: nm, until: Date.now() + 10 * 60000, tok: NETST.toks[seat] }; delete NETST.away[seat]; delete NETST.peers[seat]; delete NETST.live[seat]; delete NETST.bets[seat]; delete NETST.sit[seat];
    NETST.roster[seat] = BOTR()[seat]; const p = NETST.pend[seat]; if (p) p.res(p.fb);
    if (!Object.keys(NETST.peers).length) { NETST.role = 'solo'; wake(); }
    bcastLive({ t: 'roster', roster: NETST.roster }); toast(left ? nm + ' left: a bot took the seat' : nm + ' dropped: a bot is playing the seat, and they can rejoin'); hostRefresh();
  }
  function applyRules(p) { const old = cfg.preset; cfg.preset = p; buildRules(); cfg.preset = old; }
  /* guest side */
  let gq = Promise.resolve();
  function guestStart(conn, h) {
    if (h.proto !== PROTO) { toast('This table runs a newer version. Reload the page (twice) and try again.'); try { conn.close(); } catch (e) { } return; }
    NETST.role = 'guest'; wake(); NETST.host = conn; MY = h.seat; NETST.roster = sanR(h.roster); applyRules(h.preset); view = sanView(h.view); if (h.you) { cfg.name = clean(h.you); save(); } busy = false; inRound = !!h.inRound; placed = false; rnd = null; TURN = null;
    const D = PM.dealers.DEALERS.find(d => d.id === h.dealer); if (D) { $('#dImg').src = D.img; $('#dName').innerHTML = D.name + '<small>Dealer</small>'; }
    conn.onmsg = m => { if (m.t === 'hold') return hold(!!m.on); if (m.t === 'bye') { toast(m.why || 'The host closed the table.'); return leaveMulti(true); } gq = gq.then(() => guestMsg(m)).catch(e => { if (window.console) console.error(e); }); };
    conn.onaway = a => hold(a);   // nothing heard from the host for a while
    conn.onclose = () => { if (NETST.role === 'guest' && NETST.host === conn) { leaveMulti(); let last = null; try { last = JSON.parse(localStorage.getItem('pm.relay.bj') || 'null'); } catch (e) { } if (last && last.code && Date.now() - last.t < 6 * 3600 * 1000 && cfg.name) { toast('Connection lost: reconnecting…'); multiUI.start = 'auto:' + last.code; multiUI(); } else { toast('Connection lost. Tap Join a table to rejoin: you keep your seat and bankroll.'); multiUI(); $('#mJoin') && $('#mJoin').click(); } } };
    bet = Math.min(rules.minBet, bankroll); lastBet = 0; stage();
    if (h.inRound) { setBars('none'); toast('A round is in progress. You will be dealt in the next round.'); } else { setBars('betBar'); betInfo(); toast('Joined ' + NETST.roster[1].name + '\'s table. Place your bet.'); }
  }
  async function guestMsg(m) {
    if (NETST.role !== 'guest') return;
    switch (m.t) {
      case 'ready': view = sanView(m.view); inRound = false; placed = false; bet = Math.min(Math.max(rules.minBet, lastBet), bankroll); stage(); setBars('betBar'); betInfo(); toast('New round: place your bet.'); break;
      case 'roster': NETST.roster = sanR(m.roster); if (!inRound) draw(); break;
      case 'new': {
        NETST.roster = sanR(m.roster); NETST.auto = m.auto; roundBets = m.bets; myBet = m.bets[MY]; inRound = true; if (m.shuffled) { view = freshView(); if (!rules.csm) { toast('The dealer shuffled a fresh shoe: the count resets to 0'); sfx('shuffle'); } }
        tcAtBet = tcNow(); edgeAtBet = edgeNow(); V = newV(); elCache.clear(); $('#seats').textContent = ''; $('#coachLine').className = ''; draw(); setBars('none'); showBank(); updateHUD();
        if (m.auto[MY]) toast('You did not bet in time: sitting this hand out'); break;
      }
      case 'ev': await play(m.evs); break;
      case 'turn': {
        TURN = m.seat < 0 ? null : { seat: m.seat, hand: m.hand }; draw();
        if (m.seat === MY && !(NETST.auto && NETST.auto[MY])) {
          const h = V.seats[MY].hands[m.hand], info = { cards: h.cards.map(k => k.c), bet: m.bet || h.bet, upCard: V.dealer[0].c, legal: m.legal, fromSplit: !!m.fromSplit };
          const tid = m.tid; userTurn(info).then(act => { recordDecision(act, adviseFor(info)); curInfo = null; try { NETST.host.send({ t: 'act', a: act, tid }); } catch (e) { } });   // not awaited: the message queue stays free for hold / bye
        }
        break;
      }
      case 'ask_ins': { const tid = m.tid; insuranceUI(m.bj, m.cost).then(y => { try { NETST.host.send({ t: 'insr', y, tid }); } catch (e) { } }); break; }
      case 'res': await showResults(m); break;
    }
  }
  function leaveMulti(quiet) {
    const wasGuest = NETST.role === 'guest'; try { if (NETST.watch) NETST.watch.stop(); } catch (e) { } NETST.watch = null; NETST.room = null;
    try { if (NETST.host) { NETST.host.onclose = null; if (!quiet) NETST.host.send({ t: 'bye' }); NETST.host.close(); } } catch (e) { }
    Object.keys(NETST.peers).forEach(s => { try { NETST.peers[s].onclose = null; NETST.peers[s].close(); } catch (e) { } });
    Object.assign(NETST, { toks: {}, late: {}, role: 'solo', peers: {}, live: {}, bets: {}, sit: {}, auto: null, pend: {}, host: null, away: {}, held: {}, roster: BOTR() }); MY = 1; wake();
    Object.keys(NETST.pend).forEach(k => delete NETST.pend[k]);
    if (wasGuest) { buildRules(); newShoe(); busy = false; inRound = false; placed = false; bet = Math.min(Math.max(rules.minBet, lastBet), bankroll); dealerInit(); stage(); setBars('betBar'); betInfo(); }
    else hostRefresh();
  }
  function copyText(t) { try { navigator.clipboard.writeText(t); toast('Code copied'); } catch (e) { toast('Press and hold the code to copy it'); } }
  function multiUI() {
    const m = $('#modal'), s = $('#sheet'), N = BJ.net; m.classList.remove('hidden');
    const close = () => { N.stopScan(); m.classList.add('hidden'); }; m.onclick = e => { if (e.target === m) close(); };
    const nm = () => { const i = $('#mName'); if (i) { cfg.name = clean(i.value); save(); } return cfg.name || ''; };
    const bind = id => { const b = $('#' + id); return b; };
    if (!N || !N.supported) { s.innerHTML = '<h2>Play <em>together</em></h2><p class="lead">This browser cannot make direct phone-to-phone connections. Try Safari or Chrome.</p><button class="act raise wide" id="mDone"><span>OK</span></button>'; $('#mDone').onclick = close; return; }
    const home = () => {
      N.stopScan();
      if (NETST.role === 'guest') { s.innerHTML = `<h2>At <em>${NETST.roster[1].name}'s</em> table</h2><p class="lead">You are connected. The host deals each hand; place your bet when the bet bar shows.</p><button class="act fold wide" id="mLeave"><span>Leave the table</span></button><button class="act raise wide" id="mDone"><span>Back to the game</span></button>`; $('#mLeave').onclick = () => { close(); leaveMulti(); }; $('#mDone').onclick = close; return; }
      const guests = [0, 2].filter(x => NETST.peers[x] || NETST.held[x]).map(x => `<li>${NETST.peers[x] ? NETST.roster[x].name : NETST.held[x].name} <small>${NETST.peers[x] ? (NETST.away[x] ? 'away' : 'seat ' + (x === 0 ? 'left' : 'right')) : 'dropped: waiting to rejoin'}</small></li>`).join('');
      s.innerHTML = `<h2>Play <em>together</em></h2><p class="lead">Play at one table from separate phones. Send a friend a link: they tap it, pick a name and sit down. One phone hosts and runs the game; up to two friends sit in Ana's and Gus's seats. You each see only your own coach.</p>
        <label class="nm">Your name <input id="mName" maxlength="12" value="${cfg.name || ''}" placeholder="Name" autocomplete="off"></label>
        ${guests ? `<ul class="who">${guests}</ul>` : ''}
        <div class="row"><button class="act raise" id="mLink"><span>${guests ? 'Invite another' : 'Invite with a link'}</span></button><button class="act call" id="mJoin"${NETST.role === 'host' ? ' disabled' : ''}><span>Join a table</span></button></div>
        <button class="lnk" id="mHost">Connect with codes instead (same Wi-Fi, no internet)</button>
        ${NETST.role === 'host' ? '<button class="lnk" id="mStop">Close the table to guests</button>' : ''}<button class="act fold wide" id="mDone"><span>Close</span></button>`;
      $('#mDone').onclick = () => { nm(); close(); }; $('#mHost').onclick = () => { nm(); host(); }; $('#mLink').onclick = () => { nm(); hostLink(); }; $('#mJoin').onclick = () => { nm(); join(); }; const st = $('#mStop'); if (st) st.onclick = () => { leaveMulti(); home(); };
    };
    const camBtn = (vid, on) => async () => { try { const stop = await N.scan(vid, c => { vid.hidden = true; on(c); }); vid.hidden = false; } catch (e) { toast('Camera not available: paste the code instead'); } };
    const host = async () => {
      if (![0, 2].some(x => !NETST.peers[x])) { toast('The table is full'); return home(); }
      s.innerHTML = '<h2>Invite a <em>player</em></h2><p class="lead">Setting up a secure connection…</p><button class="act fold wide" id="mBack"><span>Back</span></button>'; $('#mBack').onclick = home;
      let inv; try { inv = await N.invite(); } catch (e) { s.innerHTML = '<h2>Oops</h2><p class="lead">Could not start a connection on this device.</p><button class="act raise wide" id="mBack"><span>Back</span></button>'; $('#mBack').onclick = home; return; }
      s.innerHTML = `<h2>Invite a <em>player</em></h2><p class="lead"><b>1.</b> On their phone: open this game, tap 👥, then <b>Join a table</b>, and scan this code (or paste it).</p>
        <div class="qr">${N.qrSvg(inv.code)}</div><textarea readonly id="mCode" rows="3">${inv.code}</textarea><button class="lnk" id="mCopy">Copy code</button>
        <p class="lead"><b>2.</b> Their phone then shows a reply code. Scan it here or paste it:</p><video id="mVid" class="scan" hidden playsinline muted></video>
        <div class="row"><button class="act call" id="mScan"><span>Scan reply</span></button><button class="act raise" id="mGo"><span>Connect</span></button></div><textarea id="mReply" rows="2" placeholder="Paste their reply code"></textarea><div class="mut small" id="mStat"></div>
        <button class="act fold wide" id="mBack"><span>Back</span></button>`;
      const stat = t => { $('#mStat').textContent = t; };
      inv.conn.onmsg = x => { if (x.t === 'join') { const seat = hostJoin(inv.conn, x); if (seat >= 0) { close(); } } };
      const go = async code => { try { stat('Connecting…'); await inv.accept(code); setTimeout(() => { if (!inv.conn.open) stat('Still trying. Both phones need to be on the same Wi-Fi.'); }, 9000); } catch (e) { stat(e.message || 'That code did not work.'); } };
      $('#mCopy').onclick = () => copyText(inv.code); $('#mGo').onclick = () => go($('#mReply').value); $('#mScan').onclick = camBtn($('#mVid'), go); $('#mBack').onclick = () => { if (!inv.conn.open) inv.conn.close(); home(); }; setTimeout(() => { const b = $('#mScan'); if (b) b.click(); }, 400);
    };
    /* ---- share a link: the host's phone keeps a room open on the relay, friends tap the link and are seated ---- */
    const hostLink = async () => {
      if (![0, 2].some(x => !NETST.peers[x])) { toast('The table is full'); return home(); }
      s.innerHTML = '<h2>Invite a <em>player</em></h2><p class="lead">Making your invite link…</p><button class="act fold wide" id="mBack"><span>Back</span></button>'; $('#mBack').onclick = home;
      if (!NETST.room) {
        try {
          NETST.room = await N.roomOpen(cfg.name || 'Host');
          NETST.watch = N.roomWatch(NETST.room, conn => { conn.onmsg = x => { if (x.t === 'join') { const seat = hostJoin(conn, x); if (seat >= 0 && NETST.sheet === 'link') { NETST.sheet = null; $('#modal').classList.add('hidden'); } } }; }, null, () => { NETST.room = null; NETST.watch = null; });
        } catch (e) { NETST.room = null; s.innerHTML = '<h2>Invite a <em>player</em></h2><p class="lead">The invite service did not answer. You can still connect with codes.</p><button class="act raise wide" id="mHost"><span>Connect with codes</span></button><button class="act fold wide" id="mBack"><span>Back</span></button>'; $('#mHost').onclick = host; $('#mBack').onclick = home; return; }
      }
      NETST.sheet = 'link'; const link = NETST.room.link, text = (cfg.name || 'I') + ' is hosting a blackjack table. Tap to sit down:';
      s.innerHTML = `<h2>Invite a <em>player</em></h2><p class="lead">Send this link. They tap it, type a name and sit down at the next hand. Keep this screen open while they connect.</p>
        <button class="act raise wide" id="mShare"><span>Send the link…</span></button><div class="qr">${N.qrSvg(link)}</div><div class="mut small" style="text-align:center;word-break:break-all">${link}</div>
        <div class="row"><button class="act call" id="mCopy"><span>Copy link</span></button><button class="act fold" id="mBack"><span>Done</span></button></div>`;
      $('#mShare').onclick = async () => { const r = await N.share(link, text); if (r === 'copied') toast('Link copied: paste it into a message'); else if (r === 'manual') toast('Press and hold the link to copy it'); };
      $('#mCopy').onclick = () => copyText(link); $('#mBack').onclick = () => { NETST.sheet = null; close(); };
    };
    /* connect to a room over the relay (a link, or the six-letter code) */
    const relayGo = async (code, stat) => {
      stat('Connecting…');
      try {
        const j = await N.roomJoin(code, cfg.name || 'Guest'), conn = j.conn; let sent = false; const send = () => { if (sent) return; sent = true; conn.send({ t: 'join', game: 'bj', name: cfg.name || 'Guest', proto: PROTO, tok: BJ.net.token() }); };
        conn.onmsg = x => { if (x.t === 'hello') { try { localStorage.setItem('pm.relay.bj', JSON.stringify({ code, t: Date.now() })); } catch (e) { } close(); guestStart(conn, x); } else if (x.t === 'full') { stat('That table is full.'); conn.close(); } else if (x.t === 'bye') { stat(x.why || 'The host could not seat you.'); conn.close(); } };
        conn.onopen = send; if (conn.open) send();
        setTimeout(() => { if (NETST.role !== 'guest' && !conn.closed) stat('Connecting is taking a while. Is the host\'s table open?'); }, 15000);
        return true;
      } catch (e) { stat(e.message || 'Could not connect.'); return false; }
    };
    const linkJoin = (code, auto) => {
      s.innerHTML = `<h2>Join a <em>table</em></h2><p class="lead">${auto ? 'Reconnecting you to the table…' : 'You have been invited to a blackjack table. Type the name your friends will see.'}</p>
        <label class="nm">Your name <input id="mName2" maxlength="12" value="${cfg.name || ''}" placeholder="Name" autocomplete="off"></label><button class="act raise wide" id="mGo"><span>${auto ? 'Reconnect' : 'Join'}</span></button><div class="mut small" id="mStat"></div>
        <button class="act fold wide" id="mBack"><span>Cancel</span></button>`;
      const stat = t => { const e = $('#mStat'); if (e) e.textContent = t; };
      let busy = false, quit = false, tries = 0;
      const go = async () => { if (busy) return; const v = clean($('#mName2').value); if (!v) { stat('Please type a name first.'); $('#mName2').focus(); return false; } cfg.name = v; save(); busy = true; const ok = await relayGo(code, stat); busy = false; return ok; };
      $('#mGo').onclick = go; $('#mBack').onclick = () => { quit = true; close(); };
      if (auto && cfg.name) { (async function loop() { while (!quit && NETST.role !== 'guest' && tries++ < 25) { if (await go()) return; await new Promise(r => setTimeout(r, 4000)); } if (!quit && NETST.role !== 'guest') { stat('The host has not come back. Their table may be closed. Tap to try again.'); const b = $('#mGo span'); if (b) b.textContent = 'Try again'; } })(); } else setTimeout(() => { const i = $('#mName2'); if (i && !i.value) i.focus(); }, 300);
    };
    NETST.ui = { linkJoin };
    const join = () => {
      s.innerHTML = `<h2>Join a <em>table</em></h2><p class="lead"><b>1.</b> Paste the invite link or the six-letter code, or scan the host's code:</p><video id="mVid" class="scan" hidden playsinline muted></video>
        <div class="row"><button class="act call" id="mScan"><span>Scan code</span></button><button class="act raise" id="mGo"><span>Continue</span></button></div><textarea id="mCodeIn" rows="2" placeholder="Paste the table code"></textarea><div class="mut small" id="mStat"></div>
        <button class="act fold wide" id="mBack"><span>Back</span></button>`;
      const stat = t => { $('#mStat').textContent = t; }; let conn = null;
      const go = async code => {
        const rc = N.parseCode(code); if (rc) { if (!cfg.name) { stat('Please set your name in the sheet before this one.'); return; } return relayGo(rc, stat); }
        try {
          stat('Making a reply code…'); N.stopScan(); const j = await N.join(code);
          s.innerHTML = `<h2>Join a <em>table</em></h2><p class="lead"><b>2.</b> Let the host scan this reply code (or send it to them to paste):</p><div class="qr">${N.qrSvg(j.reply)}</div><textarea readonly id="mCode" rows="2">${j.reply}</textarea><button class="lnk" id="mCopy">Copy code</button><div class="mut small" id="mStat">Waiting for the host…</div><button class="act fold wide" id="mBack"><span>Cancel</span></button>`;
          $('#mCopy').onclick = () => copyText(j.reply); $('#mBack').onclick = () => { try { j.pc.close(); } catch (e) { } home(); };
          conn = await j.ready; conn.onmsg = x => { if (x.t === 'hello') { close(); guestStart(conn, x); } else if (x.t === 'full') { toast('That table is full'); conn.close(); home(); } else if (x.t === 'bye') { toast(x.why || 'The host could not seat you.'); conn.close(); home(); } };
          let sent = false; const send = () => { if (sent) return; sent = true; conn.send({ t: 'join', game: 'bj', name: cfg.name || 'Guest', proto: PROTO, tok: BJ.net.token() }); }; conn.onopen = send; if (conn.open) send();
        } catch (e) { stat(e.message || 'That code did not work.'); }
      };
      $('#mGo').onclick = () => go($('#mCodeIn').value); $('#mScan').onclick = camBtn($('#mVid'), go); $('#mBack').onclick = home; setTimeout(() => { const b = $('#mScan'); if (b) b.click(); }, 400);
    };
    const st0 = multiUI.start; multiUI.start = null;
    if (st0 && st0.indexOf('link:') === 0) linkJoin(st0.slice(5), false); else if (st0 && st0.indexOf('auto:') === 0) linkJoin(st0.slice(5), true); else home();
  }


  /* ---------- scene view (painted table plate + cut-out dealer); the classic felt stays available in Settings ---------- */
  const SCENE = cfg.view !== 'classic';
  /* the dealer's poses: letter = sprite sheet (A faces, B gestures, C dealing, S specials), number = cell 1..12 */
  const POSES = { neutral: 'A1', blink: 'A2', talk: 'A3', announce: 'A4', laugh: 'A5', skeptic: 'A6', wince: 'A7', impressed: 'A8', lookL: 'A9', lookR: 'A10', yawn: 'A11', wink: 'A12',
    placeBets: 'B1', sweep: 'B2', point: 'B3', thumbs: 'B4', clap: 'B5', shrug: 'B6', tsk: 'B7', wag: 'B8', noMore: 'B9', smug: 'B10', heart: 'B11', salute: 'B12',
    present: 'C1', flick: 'C2', dealL: 'C3', dealR: 'C4', peek: 'C5', slam: 'C6', payout: 'C7', rake: 'C8', shuffle: 'C9', watch: 'C10', whisper: 'C11', cheer: 'C12',
    cardFace: 'S1', faint: 'S2', shades: 'S3', sweat: 'S4', toothpick: 'S5', martini: 'S6', fan: 'S7', shush: 'S8', watching: 'S9', dance: 'S10', tear: 'S11', goldchip: 'S12' };
  let poseT = 0, poseHold = 0;
  function setPose(name) { const c = POSES[name], el = $('#scDealer'); if (!c || !el) return; const n = +c.slice(1) - 1; el.style.backgroundImage = 'url(assets/bj/dealer_' + c[0].toLowerCase() + '.webp)'; el.style.backgroundPosition = ((n % 4) * 100 / 3) + '% ' + (Math.floor(n / 4) * 100 / 2) + '%'; }
  function dealerPose(name, ms) {   // a pose (or a random one from a list), held for ms, then back to his default look
    if (!$('#scDealer')) return; if (Array.isArray(name)) name = name[PM.rng.randInt(name.length)];
    setPose(name); poseHold = Date.now() + (ms || 1400); clearTimeout(poseT); poseT = setTimeout(() => { poseHold = 0; setPose('neutral'); }, ms || 1400);
  }
  const IDLE = [['lookL', 1500], ['lookR', 1500], ['wink', 1100], ['smug', 1800], ['skeptic', 1500], ['yawn', 1900], ['watch', 2000], ['shuffle', 2200], ['whisper', 1800], ['shades', 2000], ['dance', 2200], ['toothpick', 2000]];
  function dealerIdle() {
    if (!$('#scDealer') || document.hidden || Date.now() < poseHold) return;
    if (PM.rng.rand() < .62) { setPose('blink'); poseHold = Date.now() + 140; clearTimeout(poseT); poseT = setTimeout(() => { poseHold = 0; setPose('neutral'); }, 140); return; }
    const i = IDLE[PM.rng.randInt(IDLE.length)]; dealerPose(i[0], i[1]);
  }
  function fitScene() {
    const t = $('#table'), w = t.clientWidth, h = t.clientHeight; if (!w || !h) return;
    const wide = w / h >= 1.15, b = document.body; if (b.classList.contains('wide') !== wide) { b.classList.toggle('wide', wide); $('#scPlate').src = wide ? 'assets/bj/plate_wide.jpg' : 'assets/bj/plate.jpg'; }
    let sx, sy, sc, oy, W;
    if (wide) {
      W = 2000; sx = sy = Math.min(Math.max(w / 2000, h / 960), h / 850); const vis = h / sx;   // the wide plate is 2000 x 960 units; always show from the dealer's head down to the player's chips
      sc = sx < .36 ? sx * 1.2 : sx; oy = Math.max(0, 960 - vis);
    } else {
      W = 923; sx = w / 923; sy = h / 1470;
      if (sy < sx * .8) sx = sy / .8; else if (sy > sx * 1.15) sy = sx * 1.15;
      sc = Math.min(sx, sy * 1.1); oy = 270;
    }
    t.style.setProperty('--sx', sx.toFixed(4)); t.style.setProperty('--sy', sy.toFixed(4)); t.style.setProperty('--sc', sc.toFixed(4)); t.style.setProperty('--oy', oy.toFixed(2));
    const ww = W * sx, sw = $('#scWrap'); sw.style.left = ((w - ww) / 2) + 'px'; sw.style.width = ww + 'px';
    $$('.sc-svg').forEach(v => v.setAttribute('viewBox', '0 ' + oy.toFixed(1) + ' ' + W + ' ' + (h / sy).toFixed(1)));
  }
  function sceneInit() {
    if (!SCENE) return; document.body.classList.add('scene');
    const t = $('#table'), sc = document.createElement('div'); sc.id = 'scene';
    const grp = '<g font-family="Cinzel,serif" font-weight="800" fill="#ecd48c" fill-opacity=".82" stroke="#0006" stroke-width=".6">';
    sc.innerHTML = '<div class="sc-back"></div><div id="scWrap">' +
      '<img class="sc-plate" id="scPlate" src="assets/bj/plate.jpg" alt="">' +
      '<svg class="sc-svg p" preserveAspectRatio="none"><defs><path id="scA1" d="M190 1196A900 900 0 0 1 734 1196"/><path id="scA2" d="M268 1252A700 700 0 0 1 656 1252"/></defs>' + grp +
      '<text font-size="36" textLength="520" lengthAdjust="spacingAndGlyphs"><textPath href="#scA1" startOffset="50%" text-anchor="middle" class="scArc">BLACKJACK PAYS 3 TO 2</textPath></text>' +
      '<text font-size="25" textLength="360" lengthAdjust="spacingAndGlyphs"><textPath href="#scA2" startOffset="50%" text-anchor="middle">INSURANCE PAYS 2 TO 1</textPath></text></g>' +
      '<g fill="#ffffff08" stroke="#e6c36a" stroke-opacity=".55" stroke-width="3"><circle cx="245" cy="1372" r="56"/><circle cx="678" cy="1372" r="56"/><circle cx="462" cy="1462" r="66" stroke-opacity=".9" stroke-width="4"/></g></svg>' +
      '<svg class="sc-svg w" preserveAspectRatio="none"><defs><path id="scW1" d="M700 742A900 900 0 0 1 1300 742"/><path id="scW2" d="M760 776A800 800 0 0 1 1240 776"/></defs>' + grp +
      '<text font-size="30" textLength="480" lengthAdjust="spacingAndGlyphs"><textPath href="#scW1" startOffset="50%" text-anchor="middle" class="scArc">BLACKJACK PAYS 3 TO 2</textPath></text>' +
      '<text font-size="21" textLength="300" lengthAdjust="spacingAndGlyphs"><textPath href="#scW2" startOffset="50%" text-anchor="middle">INSURANCE PAYS 2 TO 1</textPath></text></g>' +
      '<g fill="#ffffff08" stroke="#e6c36a" stroke-opacity=".55" stroke-width="3"><circle cx="560" cy="640" r="44"/><circle cx="1440" cy="640" r="44"/><circle cx="1000" cy="790" r="54" stroke-opacity=".9" stroke-width="4"/></g></svg>' +
      '<div class="sc-pose" id="scDealer" role="img" aria-label="Dealer"></div>' +
      '<img class="sc-art" id="scTray" src="assets/bj/tray.webp" alt="">' +
      '<img class="sc-art" id="scShoe" src="assets/bj/shoe.webp" alt="">' +
      '<div id="scTap" title="Tap the dealer"></div></div>';
    t.insertBefore(sc, t.firstChild);
    const wrap = $('#scWrap'); ['dealerArea', 'shoeBox', 'coachLine', 'seats'].forEach(id => wrap.appendChild($('#' + id)));
    setPose('neutral'); fitScene(); addEventListener('resize', fitScene); if (window.ResizeObserver) new ResizeObserver(fitScene).observe(t);
    setInterval(dealerIdle, 3300);
    setTimeout(() => ['b', 'c', 's'].forEach((k, i) => setTimeout(() => { const im = new Image(); im.src = 'assets/bj/dealer_' + k + '.webp'; }, i * 700)), 2500);
    const fun = ['dance', 'martini', 'shades', 'toothpick', 'fan', 'shush', 'watching', 'goldchip', 'cardFace', 'salute', 'heart', 'shuffle', 'cheer', 'faint', 'laugh', 'announce'];
    const quips = ['Place your bets.', 'Cards speak, friend.', 'Insurance is for the house.', 'Never split tens.', 'Dealer stands on 17.', 'Count carefully.', 'The house always smiles.', 'Lady Luck is watching.'];
    $('#scTap').onclick = () => { dealerPose(fun, 2200); sfx('shuffle'); toast('Dealer: ' + quips[PM.rng.randInt(quips.length)]); };
  }
  /* ---------- boot ---------- */
  function dealerInit() {
    const D = PM.dealers.DEALERS; let i = Math.max(0, D.findIndex(d => d.id === cfg.dealer)); if (i < 0) i = 0; if (!cfg.dealer) i = PM.rng.randInt(D.length);
    const set = () => { const d = D[i]; cfg.dealer = d.id; $('#dImg').src = d.img; $('#dName').innerHTML = d.name + '<small>Dealer</small>'; save(); };
    set(); $('#dFig').onclick = () => { i = (i + 1) % D.length; set(); sfx('shuffle'); toast('New dealer: ' + D[i].name + ', ' + D[i].tag.toLowerCase()); };
  }
  function init() {
    document.body.insertAdjacentHTML('afterbegin', PM.gfx.DEFS); dealerInit(); sceneInit(); buildRules(); newShoe(); V = newV(); PM.sfx.set(cfg.sound); $('#bSound').textContent = cfg.sound ? '🔊' : '🔇';
    $('#bSound').onclick = () => { cfg.sound = !cfg.sound; PM.sfx.set(cfg.sound); $('#bSound').textContent = cfg.sound ? '🔊' : '🔇'; save(); };
    $('#bSettings').onclick = settings; const bm = $('#bMulti'); if (bm) bm.onclick = () => multiUI(); { const hc = BJ.net && BJ.net.hashCode(); if (hc) { BJ.net.clearHash(); setTimeout(() => { multiUI.start = 'link:' + hc; multiUI(); }, 700); } } $('#bPanel').onclick = () => $('#panel').classList.toggle('open'); $('#pClose').onclick = () => $('#panel').classList.remove('open');
    $$('.tabs button[data-t]').forEach(b => b.onclick = () => tab(b.dataset.t));
    $('#bDeal').onclick = deal; $('#bClear').onclick = () => { bet = 0; betInfo(); }; $('#bRebet').onclick = () => { bet = Math.min(lastBet, bankroll); sfx('chip'); betInfo(); };
    $('#aNext').onclick = newHand; $('#bHint').onclick = hint;
    $$('#actRow .act').forEach(b => b.onclick = () => userAction && userAction(b.dataset.a));
    $('#insNo').onclick = $('#insYes').onclick = null;
    addEventListener('keydown', e => { if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return; const k = e.key.toLowerCase(), m = { h: 'hit', s: 'stand', d: 'double', p: 'split', r: 'surrender' }; if (m[k] && userAction) userAction(m[k]); if ((k === ' ' || k === 'enter') && !$('#nextBar').classList.contains('hidden')) { e.preventDefault(); newHand(); } else if (k === 'enter' && !$('#betBar').classList.contains('hidden') && !$('#bDeal').disabled) deal(); });
    bet = Math.min(Math.max(rules.minBet, lastBet), bankroll); stage(); renderStats(); save();
    try { PM.fx.setLevel('auto'); } catch (e) { }
    BJ.debug = { NETST, get V() { return V; }, get bankroll() { return bankroll; }, get rnd() { return rnd; }, get view() { return view; }, get shoe() { return shoe; }, deal, chartAction };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
