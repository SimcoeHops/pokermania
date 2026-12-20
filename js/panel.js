/* Side panel: live odds/coach, card tracker, hand history, session stats + RNG audit. */
(function (root) {
  'use strict';
  const PM = root.PM, C = PM.cards, O = PM.odds, UI = PM.UI, G = PM.gfx;
  const $ = UI.$, fmt = UI.fmt;
  const SUITS = [3, 2, 1, 0]; // ♠ ♥ ♦ ♣ display order
  const CAT = PM.eval.CAT_NAMES;
  const P = { game: null, level: 'coach', token: 0, hist: [], bank: [], seen: new Set(), revealed: new Set(), decisions: [], audit: { rank: new Array(13).fill(0), suit: new Array(4).fill(0), n: 0 }, coach: null, peek: false };
  const tg = (k, t) => PM.gloss.g(k, t), L = h => PM.gloss.link(h);
  const cardTxt = c => `<span style="color:${G.suitColor(c & 3) === '#15181e' ? '#cfd6d2' : G.suitColor(c & 3)}">${C.RANKS[c >> 2].replace('T', '10')}${C.SUIT_SYM[c & 3]}</span>`;
  const pct = (x, d) => (x * 100).toFixed(d === undefined ? 1 : d) + '%';
  const miniCards = (cs) => { const w = document.createElement('div'); w.className = 'mini'; cs.forEach(c => { const e = G.cardEl(c, true); w.appendChild(e); }); return w; };

  function init(game) { P.token++; P.game = game; P.leakAgg = {}; P.allInSnap = null; P.myTurn = false; P._wait = false; P.lastAdvice = null; P.hist = []; P.bank = []; P.seen = new Set(); P.revealed = new Set(); P.decisions = []; P.audit = { rank: new Array(13).fill(0), suit: new Array(4).fill(0), n: 0 }; renderCards(); renderLog(); renderStats(); renderOdds(null); }
  const hero = () => P.game.seats.find(s => s.isHuman);

  /* ---------- tabs ---------- */
  document.addEventListener('click', e => { if (e.target && e.target.id === 'critBtn' && PM.app && PM.app.showCritique) PM.app.showCritique(); });
  function initTabs() {
    document.querySelectorAll('.tabs button[data-t]').forEach(b => b.onclick = () => {
      document.querySelectorAll('.tabs button[data-t]').forEach(x => x.classList.toggle('on', x === b));
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 't-' + b.dataset.t));
      if (b.dataset.t === 'drills') PM.drills.render(document.getElementById('t-drills')); if (b.dataset.t === 'stats') renderStats(); if (b.dataset.t === 'cards') renderCards();
    });
  }

  /* ---------- ODDS ---------- */
  function strengthNow(hole, board) { // % of possible opposing holdings you currently beat/tie
    const dead = new Uint8Array(52); hole.concat(board).forEach(c => dead[c] = 1); const pool = []; for (let c = 0; c < 52; c++) if (!dead[c]) pool.push(c);
    const h = PM.eval.evalCards(hole.concat(board)); let w = 0, t = 0, n = 0;
    for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) { const o = PM.eval.evalCards([pool[i], pool[j]].concat(board)); n++; if (h > o) w++; else if (h === o) t++; }
    return (w + t / 2) / n;
  }

  function oddsSkeleton(h, info) {
    const board = P.game.board, cls = O.classKey(h.hole[0], h.hole[1]), pre = PM.PREFLOP[cls];
    const sc0 = board.length ? PM.eval.evalCards(h.hole.concat(board)) : 0; const made = board.length ? (O.handLabel(h.hole, board) || PM.eval.describe(sc0)) : null;
    const nOpp = P.game.inHand().length - 1;
    return `<div class="card-b feat" id="htBox"><h4>Final hand odds by the river <em></em></h4><div class="skel"></div><div class="skel"></div></div>
      <div class="card-b"><div class="hero-line"><div class="mini-slot"></div><div><div class="big">${made ? tg('cat:' + (sc0 >> 20), made.replace(/^a /, 'A ')) : tg('hand:' + cls, cls)}</div>
      <div class="mut">${made ? tg('hand:' + cls, cls) + ' · ' : ''}${tg('toppct', 'top ' + pct(pre.pct, 1))} of starting hands · ${tg('rank169', 'rank #' + (pre.rank + 1) + '/169')}</div>
      ${board.length >= 3 ? `<div class="mut" id="strNow"></div>` : ''}</div></div></div>
      <div class="card-b" id="eqBox"><h4>${tg('equity', 'Equity')} <em id="eqNote">calculating…</em></h4><div class="skel"></div><div class="skel"></div></div>
      <div class="card-b" id="potBoxO"></div>
      <div id="advBox"></div>
      <div class="card-b" id="outBox"></div>`;
  }
  function renderOdds(info) {
    const box = $('#t-odds'), h = P.game && hero();
    if (!h || !h.hole.length || h.folded || h.out) {
      if (h && h.folded && h.hole.length) { /* keep last odds visible but mark folded */ }
      else { box.innerHTML = `<div class="card-b"><div class="big">Waiting for cards…</div><div class="mut">Live equity, outs, pot odds and exact hand probabilities appear here as soon as you are dealt in.</div></div>`; return; }
    }
  }
  function refreshOdds(opts) { const t = refreshInner(opts); P.refreshTask = t; P.refreshing = true; const done = () => { if (P.refreshTask === t) P.refreshing = false; }; t.then(done, done); return t; }
  function whenCoachReady(fn) { const t = P.refreshTask; if (!t) return fn(); let done = false; const go = () => { if (!done) { done = true; fn(); } }; t.then(go, go); setTimeout(go, 1500); }
  async function refreshInner(opts) {
    opts = opts || {}; const h = hero(), g = P.game, box = $('#t-odds'); const my = ++P.token; P.lastAdvice = null;   // never leave advice from an earlier spot to be shown while the new one is worked out
    if (!h || !h.hole.length || h.out) return;
    if (P.level === 'blind' && !P.peek) {
      box.innerHTML = `<div class="card-b"><div class="big">Vegas mode</div><div class="mut">No assistance while you play — just like a real table. Press below to peek at the odds for this decision (it will be logged).</div><p><button class="small-btn" id="peekBtn">Peek at the odds</button></p></div>`;
      $('#peekBtn').onclick = () => { P.peek = true; refreshOdds(); }; return;
    }
    const hole = h.hole.slice(), board = g.board.slice(), live = g.inHand(), nOpp = Math.max(1, live.length - 1);
    const folded = h.folded; const info = (!folded && g.handSeats && g.handSeats.includes(h)) ? g.info(h) : null;
    const toCall = info ? info.toCall : 0; const potNow = info ? info.callPot : g.pot;   // short stack: the part of the bet you can't match comes back, so it isn't in the pot you're playing for
    box.innerHTML = oddsSkeleton(h, info); $('.mini-slot', box).replaceWith(miniCards(hole));
    if (folded) { const n = document.createElement('div'); n.className = 'mut'; n.style.margin = '0 0 8px'; n.textContent = 'You folded this hand — odds shown for study.'; box.prepend(n); }
    if (board.length >= 3) { const sn = $('#strNow'); if (sn) sn.innerHTML = tg('ahead', 'Currently ahead of') + ' ' + pct(strengthNow(hole, board), 0) + ' of possible opposing hands'; }
    await O.tick(); if (my !== P.token) return;
    // --- equity ---
    let vsRand;
    if (!board.length) { const e = PM.PREFLOP[O.classKey(hole[0], hole[1])].eq; vsRand = { eq: e, win: null, exact: true, note: 'all-in equity vs one random hand (250k-run table)' }; }
    else { const ex = await O.exactHU(hole, board, () => my === P.token); if (!ex || my !== P.token) return; vsRand = Object.assign(ex, { note: 'exact enumeration of every opposing hand & runout' }); }
    if (my !== P.token) return;
    setBadge(vsRand.eq, hole, board, folded, 'random');
    let vsTable = null; if (nOpp > 1) { vsTable = O.equityMC(hole, board, nOpp, 9000, null); }
    await O.tick(); if (my !== P.token) return;
    let limits = null, vsRange = null;
    let an = null;
    if (info) {
      if (board.length >= 3 && PM.coachCore) { an = PM.coachCore.analyze(info, hole, board); limits = an.wins.map(w => w.pre * (w.hi - w.lo)); vsRange = { eq: an.shown }; }   // board- and line-aware ranges, one source for advice and grading
      else { limits = PM.AI.coachLimits(info); vsRange = O.equityMC(hole, board, nOpp, 6000, limits); }
    }
    else if (!folded) { vsRange = null; }
    setBadge((vsRange || vsTable || vsRand).eq, hole, board, folded, vsRange ? 'range' : vsTable ? 'table' : 'random');
    const rows = [];
    const row = (lbl, r, sub) => `<div class="eqrow"><span class="lbl">${lbl}</span><span class="val">${pct(r.eq)}</span><div class="bar"><i class="w" style="width:${r.eq * 100}%"></i></div><span class="sm">${sub}</span></div>`;
    rows.push(row(tg('vsrandom', 'vs 1 random hand'), vsRand, vsRand.note + (vsRand.win != null ? ` · win ${pct(vsRand.win)} · tie ${pct(vsRand.tie)}` : '')));
    if (vsTable) rows.push(row(tg('vsrandom', `vs ${nOpp} random hands`), vsTable, 'Monte-Carlo, 9,000 runouts (multiway)'));
    if (vsRange) rows.push(row(`vs likely ${tg('range', nOpp > 1 ? 'ranges' : 'range')}`, vsRange, 'opponents’ betting narrows their hands (coach estimate)'));
    $('#eqBox').innerHTML = `<h4>${tg('equity', 'Equity')} <em>${vsRand.exact ? tg('exact', 'exact') : tg('montecarlo', 'MC')}</em></h4>` + rows.join('');
    // --- pot odds ---
    const pb = $('#potBoxO'); const ev = (e) => e * (potNow + toCall) - toCall; const eqUse = vsRange ? vsRange.eq : (vsTable || vsRand).eq;
    if (info && toCall > 0) {
      const need = toCall / (potNow + toCall);
      pb.innerHTML = `<h4>${tg('potodds', 'Pot odds')}</h4><table class="ptable"><tr><td>${tg('call', 'To call')}</td><td>${fmt(toCall)}</td></tr><tr><td>${tg('pot', 'Pot')} (incl. bets)</td><td>${fmt(potNow)}</td></tr><tr><td>${tg('potodds', 'Pot odds')}</td><td>${(potNow / toCall).toFixed(1)} : 1</td></tr><tr><td>${tg('needed', 'Equity needed')}</td><td><b>${pct(need)}</b></td></tr><tr><td>Your equity (${vsRange ? 'vs range' : 'est.'})</td><td class="${eqUse > need ? 'good' : 'bad'}">${pct(eqUse)}</td></tr><tr><td>${tg('ev', 'EV')} of calling${g.street === 'river' || toCall >= h.stack ? '' : ' <small class="mut">(this street only; later betting not counted)</small>'}</td><td class="${ev(eqUse) >= 0 ? 'good' : 'bad'}">${ev(eqUse) >= 0 ? '+' : '−'}${fmt(Math.abs(ev(eqUse)))}</td></tr></table>`;
      P.coach = { need, eq: eqUse, toCall, pot: potNow, street: g.street, handNo: g.handNo, ev: ev(eqUse) };
    } else if (info) {
      pb.innerHTML = `<h4>${tg('potodds', 'Pot odds')}</h4><div class="mut">Nothing to call — you can check for free. Pot is ${fmt(potNow)}.</div>`; P.coach = { need: 0, eq: eqUse, toCall: 0, pot: potNow, street: g.street, handNo: g.handNo, ev: 0 };
    } else pb.style.display = 'none';
    if (PM.panel.onCoach && P.coach) PM.panel.onCoach(P.coach, !!vsRange);
    // --- outs ---
    const ob = $('#outBox'); const outs = O.outs(hole, board);
    if (outs) {
      const left = outs.unseen, n = outs.count, pNext = n / left, pRiver = board.length === 3 ? 1 - ((left - n) / left) * ((left - 1 - n) / (left - 1)) : pNext;
      const groups = Object.keys(outs.byCat).sort((a, b) => b - a).map(k => `<span class="tag2">${tg('cat:' + k, CAT[k])} · ${outs.byCat[k].length}</span>`).join('');
      ob.innerHTML = `<h4>${tg('outs', 'Outs')} <em>${board.length === 3 ? 'flop → river' : 'turn → river'}</em></h4><div class="hero-line"><div class="big">${n}</div><div class="mut">cards improve your hand category<br>Next card <b>${pct(pNext)}</b>${board.length === 3 ? ` · by the river <b>${pct(pRiver)}</b> <span class="mut">(${tg('rule24', 'rule of 4')} ≈ ${Math.min(99, n * 4)}%)</span>` : ` <span class="mut">(${tg('rule24', 'rule of 2')} ≈ ${Math.min(99, n * 2)}%)</span>`}</div></div>${groups}<div class="outs" id="outCards"></div><div class="mut" style="margin-top:6px">${left} unseen cards. “Outs” upgrade your category using a hole card; they may not all win against a better hand.</div>`;
      const oc = $('#outCards', ob); outs.list.slice(0, 24).forEach(c => oc.appendChild(G.cardEl(c, true)));
    } else ob.style.display = 'none';
    // --- advice ---
    renderAdvice(info, hole, board, vsRand, vsRange || vsTable || vsRand, outs, nOpp, limits, an);
    await O.tick(); if (my !== P.token) return;
    // --- hand type distribution ---
    const dist = await O.handTypeDist(hole, board); if (my !== P.token) return;
    const curCat = board.length ? PM.eval.evalCards(hole.concat(board)) >> 20 : -1;
    const hb = $('#htBox');
    // most likely first: the list re-sorts itself as the cards come, and rows glide to their new places
    const order = [8, 7, 6, 5, 4, 3, 2, 1, 0].sort((a, b) => (dist.p[b] - dist.p[a]) || (b - a)), maxp = Math.max.apply(null, dist.p) || 1;
    hb.innerHTML = `<h4>${tg('finalodds', 'Final hand odds')} by the river <em>${dist.exact ? tg('exact', 'exact') : tg('montecarlo', '40k-run MC')}</em></h4>` +
      order.map(k => { const p = dist.p[k]; return `<div class="hbar ${k === curCat ? 'cur' : ''}${p === 0 ? ' zero' : ''}" data-k="${k}"><span>${tg('cat:' + k, CAT[k])}</span><div class="tr"><i style="width:${p > 0 ? Math.max(p / maxp * 100, 1.5) : 0}%"></i></div><span class="p">${p === 0 ? '—' : p < 0.001 ? '<0.1%' : pct(p, p < 0.1 ? 2 : 1)}</span></div>`; }).join('') +
      `<div class="mut" style="margin-top:6px">How your best 7-card hand is likely to finish, most likely first. Bars are scaled to the top row; before any opposing hands are considered.${curCat >= 0 ? ' Your hand now is highlighted.' : ''}</div>`;
    const hrows = order.map(k => hb.querySelector(`.hbar[data-k="${k}"]`)), pitch = hrows.length > 1 ? hrows[1].offsetTop - hrows[0].offsetTop : 0, prev = P.htPrev && P.htPrev.h === P.game.handNo ? P.htPrev : null;
    if (prev && pitch) order.forEach((k, i) => { const r = hrows[i]; if (r && r.animate && prev[k] !== undefined && prev[k] !== i) r.animate([{ transform: `translateY(${(prev[k] - i) * pitch}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.9,.3,1)' }); });
    P.htPrev = { h: P.game.handNo }; order.forEach((k, i) => { P.htPrev[k] = i; });
  }

  /* ---------- on-table equity badge + coach pop-up ---------- */
  const BASIS = { range: ['vs range', 'Your chance to win against the hands that would bet like this (their likely range), not against a random hand.'], table: ['vs field', 'Your chance to win against random hands from the players still in.'], random: ['vs random', 'Your chance to win against one random hand.'] };
  function setBadge(eq, hole, board, folded, basis) {
    const seat = PM.UI && PM.UI.seatEl(0); if (!seat) return;
    let b = seat.querySelector('.hbadge'); const show = !folded && P.level !== 'blind' || P.peek;
    if (!show) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'hbadge'; seat.appendChild(b); }
    const cls = O.classKey(hole[0], hole[1]), made = board.length ? (O.handLabel(hole, board) || PM.eval.describe(PM.eval.evalCards(hole.concat(board)))).replace(/^a /, '') : cls;
    b.className = 'hbadge ' + (eq >= 0.6 ? 'hi' : eq >= 0.4 ? 'mid' : 'lo');
    b.innerHTML = `<span class="hn">${made}</span><b>${Math.round(eq * 100)}%</b><span class="hw">${(BASIS[basis] || BASIS.table)[0]}</span>`; b.title = (BASIS[basis] || BASIS.table)[1] + ' Tap for coach advice.';
  }
  function clearBadge() { const seat = PM.UI && PM.UI.seatEl(0); const b = seat && seat.querySelector('.hbadge'); if (b) b.remove(); }
  /* "say it like a regular": the phrase used at a real table for this decision, with a one-line gloss of its slang */
  const sayHtml = sy => sy ? `<p class="cp-say"><b>Say it like a regular:</b> ${sy.q}${sy.gloss ? `<small>${sy.gloss}</small>` : ''}</p>` : '';
  let popT = null;
  let popL = null, popArm = 0;
  function hideCoach() { const e = document.getElementById('coachPop'); if (e) e.remove(); clearTimeout(popT); clearTimeout(popArm); if (popL) { document.removeEventListener('click', popL, true); popL = null; } P._wait = false; P._wid = (P._wid || 0) + 1; }   // also cancels a pop-up that was still waiting for the numbers
  function showCoach() {
    hideCoach(); if (P.refreshing && !P._wait) { P._wait = true; const tk = P.token, wid = P._wid; whenCoachReady(() => { if (wid !== P._wid) return; P._wait = false; if (tk === P.token || P.myTurn) showCoach(); }); return; }
    const a = P.lastAdvice, g = P.game;
    const pop = document.createElement('div'); pop.id = 'coachPop';
    if (P.level === 'blind' && !P.peek) pop.innerHTML = `<div class="cp-h">Vegas mode</div><p>No coaching while you play, like a real table. Switch coach level in Settings to get advice.</p>`;
    else if (!a || !g || a.handNo !== g.handNo || g.street === 'idle') pop.innerHTML = `<div class="cp-h">Coach</div><p>No decision to coach right now. Advice appears when it’s your turn.</p>`;
    else pop.innerHTML = `<div class="cp-h ${a.cls}">Coach: ${a.head}</div><p class="cp-main">${a.plain || a.body}</p>${a.rem ? remHtml(a.rem) + ahaHtml(a.aha) : a.plain ? `<p class="cp-sub">${L(a.body)}</p>` : ''}${sayHtml(a.say)}<div class="cp-x">tap to close</div>`;
    const cb = document.createElement('button'); cb.type = 'button'; cb.className = 'cp-close'; cb.setAttribute('aria-label', 'Close coach'); cb.textContent = '✕'; pop.insertBefore(cb, pop.firstChild);
    document.body.appendChild(pop); requestAnimationFrame(() => { pop.classList.add('on'); if (pop.scrollHeight > pop.clientHeight + 4) { pop.classList.add('long'); const x = pop.querySelector('.cp-x'); if (x) x.textContent = 'scroll for more · tap to close'; } });
    // a click (not a pointerdown) closes it, so dragging to scroll the long advice doesn't dismiss it; a tap anywhere still does
    popArm = setTimeout(() => { popL = ev => { hideCoach(); ev.stopPropagation(); }; document.addEventListener('click', popL, true); }, 250); popT = setTimeout(hideCoach, 90000);
  }

  function remHtml(r) { if (!r) return ''; const row = (k, t, c) => `<div><b>${k}</b><span${c ? ' class="' + c + '"' : ''}>${t}</span></div>`; return `<div class="rem">${r.them ? row('Their hands', r.them) : ''}${row('Your odds', r.odds.text, r.odds.good === null ? '' : r.odds.good ? 'good' : 'bad')}${row('Your move', r.move)}</div>`; }
  function ahaHtml(a) { return a ? `<div class="aha"><i>💡</i> ${L(a.text)}</div>` : ''; }
  function renderAdvice(info, hole, board, vsRand, eqObj, outs, nOpp, limits, an) {
    const ab = $('#advBox'); if (!ab) return; if (P.level !== 'coach' && !(P.level === 'blind' && P.peek)) { ab.innerHTML = ''; return; }
    if (!info) { ab.innerHTML = ''; return; }
    // Advice is for a decision: before the action reaches you there is nothing true to say (nobody has acted yet), so don't invent a story.
    if (!P.myTurn) { P.lastAdvice = null; ab.innerHTML = `<div class="mut" style="padding:6px 2px">Coach advice appears when it’s your turn.</div>`; return; }
    const g = P.game, h = hero(), toCall = info.toCall, pot = info.callPot, eq = eqObj.eq, bb = g.bb, pos = h.position || '';
    let cls = 'check', head = '', body = '', plain = '', say = null, sizeTo = null, sizeNote = null;
    let recFlags = null;
    const clampTo = x => Math.round(Math.max(info.minTo, Math.min(info.maxTo, x)));   // every size we quote must be one the table will actually accept
    const openTo = clampTo(((bb <= 2 ? 4.5 : bb <= 5 ? 3.5 : 3) + info.limpers) * bb);   // live-room sizing: bigger opens at small stakes, plus a blind per limper
    const tnM = !board.length && g.tnCtx ? (h.stack + h.bet) / Math.max(1, g.sb + g.bb + (g.opts.ante || 0)) : 99;
    if (!board.length && tnM <= 10 && PM.coachPre && PM.coachPre.readPush && PM.tourney) {   // tournament short stack: push/fold, not cash-game ranges
      const c0 = O.classKey(hole[0], hole[1]), r0 = PM.coachPre.readPush({ cls: c0, pc: PM.PREFLOP[c0].pct, pos, M: tnM, raises: g.raisesPreflop, ctx: g.tnCtx, maxTo: info.maxTo, toCall, canRaise: info.canRaise, odds: (info.callPot + info.toCall) / Math.max(1, info.toCall), fmt });
      cls = r0.cls; head = r0.head; plain = r0.plain; body = PM.coachPre.html(r0.points); sizeTo = cls === 'raise' ? info.maxTo : null; recFlags = { action: r0.act, close: r0.close };
      P.tnPush = g.handNo + ':' + g.street;
    } else if (!board.length) {
      const c = O.classKey(hole[0], hole[1]), pc = PM.PREFLOP[c].pct;
      const nPl = g.seats.filter(s => !s.out).length, open = PM.ranges.width(pos, nPl);
      const PRE0 = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'], behindPos = g.seats.filter(q => !q.out && !q.folded && q !== h && PRE0.indexOf(q.position) > PRE0.indexOf(pos)).map(q => q.position);
      const openPts = () => PM.coachPre ? PM.coachPre.html(PM.coachPre.readOpen({ cls: c, pc, pos, nPl, behind: behindPos, limpers: info.limpers, canRaise: info.canRaise, fmt, openTo, bb })) : '';
      if (g.raisesPreflop === 0 && g.straddleIdx < 0) {   // (a live straddle is already a bet to face)
        if (!info.canRaise) { cls = 'call'; head = toCall > 0 ? 'Call' : 'Check'; plain = 'You can’t raise from here, so the choice is just whether to put in the rest of your chips.'; body = 'No raise is possible.'; }
        else if (PM.ranges.open(pos, c, nPl)) { cls = 'raise'; head = 'Raise (open)'; { const to = openTo; sizeTo = to; const late = ['CO', 'BTN', 'SB', 'HJ'].includes(pos), prem = pc < 0.06;
          plain = prem ? `${c} is a premium hand, so build the pot now: raise to ${fmt(to)} (${(to / bb).toFixed(1)}x) and let weaker hands pay to chase you.`
            : info.limpers > 0 ? `Someone limped, which is weak, so punish it: raise to ${fmt(to)} (${(to / bb).toFixed(1)}x) to isolate the limper and play the hand with the initiative.`
            : late ? `Everyone folded to you in ${pos}, which makes ${c} strong enough to take a shot at the blinds. Raise to ${fmt(to)} (${(to / bb).toFixed(1)}x) not because you have a monster, but to put pressure on the remaining players so they fold instead of calling cheaply and outdrawing you.`
            : `${c} is good enough to open from ${pos}. Raise to ${fmt(to)} (${(to / bb).toFixed(1)}x): raising wins the blinds outright or builds a pot with the best hand, while limping just invites cheap callers.`;
          }
        say = PM.coachPre ? PM.coachPre.say(info.limpers > 0 ? 'iso' : 'open-raise', { cls: c, pos, limpers: info.limpers, mult: (openTo / bb).toFixed(1).replace(/\.0$/, '') }) : null; body = openPts() || `${c} is in a standard ${pos} opening range (top ~${Math.round(open * 100)}%). Raise to about ${(openTo / bb).toFixed(1)}x the big blind (${fmt(openTo)}); limping is generally a leak.`; }
        else if (pos === 'BB' && toCall === 0 && info.limpers > 0 && info.canRaise && PM.ranges.open('BTN', c, nPl)) { cls = 'raise'; head = 'Raise (isolate)'; const to = clampTo(((bb <= 2 ? 4 : 3.5) + info.limpers) * bb); sizeTo = to; say = PM.coachPre ? PM.coachPre.say('iso', { cls: c, pos, limpers: info.limpers }) : null; plain = `Players limped in, which is weak, and you act last before the flop with ${c}. Raise to ${fmt(to)} (${(to / bb).toFixed(1)}x) to take the initiative and play against fewer players.`; body = openPts() || `${c} is playable from a late-position chart, and limpers are the easiest players to push around. Raise about 4x the big blind plus one blind per limper.`; }
        else if (pos === 'BB' && toCall === 0) { cls = 'check'; head = 'Check'; say = PM.coachPre ? PM.coachPre.say('bb-check', {}) : null; plain = 'Nobody raised, so you get to see the flop for free. Take it and don’t spend a chip you don’t need to.'; body = openPts() || 'Free option in the big blind.'; }
        else if (toCall > 0 && toCall <= bb && toCall / (pot + toCall) <= 0.15 && eq * (1 / Math.max(1, g.seats.filter(q => !q.out && !q.folded).length - 1)) * 1.9 > toCall / (pot + toCall) + 0.04 && (pc < 0.55)) { const nd = toCall / (pot + toCall); cls = 'call'; head = 'Call (cheap)'; plain = `It only costs ${fmt(toCall)} to win ${fmt(pot + toCall)}: you need about ${pct(nd, 0)} and ${c} has about ${pct(eq, 0)}. At that price completing is fine, even with a weak hand. Just be ready to let it go if the flop misses you.`; body = openPts() || `${(1 / nd - 1).toFixed(1)}-to-1 pot odds.`; }
        else { cls = 'fold'; head = 'Fold'; { const CP = PM.coachPre, sp = CP ? CP.spoken(c) : c; plain = CP ? `${sp.charAt(0).toUpperCase() + sp.slice(1)} is too weak to play from here: ${CP.whyWeak(c)}.${behindPos.length > 1 ? ` And ${behindPos.length} players still to act behind you could have something better.` : ''} Folding costs you nothing more.` : `${c} is too weak to play from ${pos}. Folding costs you nothing.`; say = CP ? CP.say('open-fold', { cls: c, pos }) : null; } body = openPts() || `${c} (top ${pct(pc, 0)}) is outside a typical ${pos} opening range of ~${Math.round(open * 100)}%. Folding is correct.`; }
      } else {
        const need = toCall / (pot + toCall);
        if (pc < 0.04 && !info.canRaise) { const ok = eq >= need; cls = ok ? 'call' : 'fold'; head = ok ? 'Call (all-in)' : 'Fold (close)'; plain = ok ? `${c} is a premium hand and there is no room left to raise, so call ${fmt(toCall)}: you need ${pct(need, 0)} and have about ${pct(eq, 0)}.` : `${c} is a strong hand, but this is an all-in for a lot and it only wins about ${pct(eq, 0)} against the range that bets this much when you need ${pct(need, 0)}. A tight fold is reasonable here, though it is close.`; body = `Facing an all-in you can only call or fold: need ${pct(need, 0)}, have about ${pct(eq, 0)}.`; }
        else if (info.canRaise && PM.coachRules) {
          const opp = g.seats.filter(q => !q.out && !q.folded && q !== h), effStack = Math.min(h.stack + h.bet, Math.max.apply(null, opp.map(q => q.stack + q.bet).concat([0]))) - h.bet;
          const lr = (g.log || []).filter(a2 => a2.street === 'preflop' && a2.type === 'raise'), lastR = lr[lr.length - 1], raiserPos = lastR && g.seats[lastR.seat] ? g.seats[lastR.seat].position : '';
          const r = PM.coachRules.preVsRaise({ cls: c, pos, raises: Math.max(1, g.raisesPreflop), toCall, effStack, bb, need, canRaise: true, raiserPos });
          const PRE = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'], nm = s2 => (s2.persona && s2.persona.name) || s2.name, rs = lastR ? g.seats[lastR.seat] : null;
          const behind = g.seats.filter(q => !q.out && !q.folded && q !== h && PRE.indexOf(q.position) > PRE.indexOf(pos)).map(q => q.position);
          const callers = new Set((g.log || []).filter(a2 => a2.street === 'preflop' && a2.type === 'call' && a2.seat !== h.id && g.seats[a2.seat] && !g.seats[a2.seat].folded).map(a2 => a2.seat)).size;
          let m = null; if (PM.coachPre && g.raisesPreflop === 1 && rs && raiserPos && r.act !== 'raise' && !(c[0] === c[1] && r.act === 'call' && /set-mine/i.test(r.head))) m = PM.coachPre.read({ cls: c, pc, pos, raiserPos, raiserName: rs.isHuman ? 'You' : nm(rs), behind, callers, nPl, toCall, pot, bb, eff: effStack, need, myBet: h.bet, bbPaid: pos === 'BB' ? bb : pos === 'SB' ? bb / 2 : 0, fmt });
          const pair = c[0] === c[1];
          const rePts = () => PM.coachPre ? PM.coachPre.html(PM.coachPre.readReraise({ cls: c, pc, raises: g.raisesPreflop, toCall, eff: effStack, bb, pot, fmt, inPos: ['BTN', 'CO'].includes(pos) })) : '';
          if (m) {   // read from the table: raiser, seat, who is behind, price, stack depth
            cls = m.act; head = (m.act === 'call' ? 'Call' : 'Fold') + (m.close ? ' (close)' : ''); say = PM.coachPre.say(m.act === 'call' ? 'flat' : 'vs-fold', { cls: c, pos, raiserPos }); const vp = m.points.find(p2 => p2[0] === 'Putting it together'); plain = vp ? vp[1] : r.why;
            body = PM.coachPre.html(m.points.filter(p2 => p2 !== vp), `<p class="mut" style="margin:6px 0 0">${m.close ? 'This one is close: either choice is defensible, so let the reads above (their style, your comfort out of position) break the tie.' : ''}</p>`);
          } else {
          cls = r.act; head = r.head; plain = r.why; if (PM.coachPre && g.raisesPreflop >= 2) say = PM.coachPre.say('reraise', { cls: c, pos, act: r.act }); body = (g.raisesPreflop >= 2 && rePts()) ? rePts() : (m && pair) ? PM.coachPre.html(m.points.filter(p2 => p2[0] !== 'Your hand' && p2[0] !== 'If you call')) : r.act === 'fold' ? `${c} (top ${pct(pc, 0)}) is not strong enough to continue against a raise from here. Folding is correct.` : r.act === 'raise' ? `${c} is a premium hand (top ${pct(pc, 1)}). Re-raise; against a short stack, getting it in is fine.` : `You need ${pct(need, 0)} equity and have about ${pct(eq, 0)}. ${r.head}.`;
          }
        }
        else if (eq > need + 0.04 && (pc < 0.2 || (pos === 'BB' && need < 0.3 && pc < 0.45))) { cls = 'call'; head = 'Call'; plain = `The raise isn’t scary enough to fold ${c} to: you need ${pct(need, 0)} and have about ${pct(eq, 0)}, so call ${fmt(toCall)} and see a flop. Don’t get fancy; just don’t bleed chips out of position.`; body = `You need ${pct(need, 0)} equity and have about ${pct(eq, 0)} against a raising range. ${pos === 'BB' || pos === 'BTN' || pos === 'CO' ? 'Position/pot odds make this a reasonable continue.' : 'Prefer 3-betting or folding from out of position when possible.'}`; }
        else { cls = 'fold'; head = 'Fold'; say = PM.coachPre ? PM.coachPre.say('vs-fold', { cls: c, pos, raiserPos: '' }) : null; plain = eq > need ? `The price looks fine on paper (you need ${pct(need, 0)} and win about ${pct(eq, 0)}), but ${c} is usually behind the hand that raised and awkward to play when you act first, so you rarely get to cash in that win chance. Let this one go.` : `Someone raised, which usually means a real hand, and ${c} only wins about ${pct(eq, 0)} against that range when you need ${pct(need, 0)}. Let this one go and wait for a better spot.`; body = `Needing ${pct(need, 0)} equity against a raise range, ${c} (top ${pct(pc, 0)}) is usually a fold.`; }
      }
    } else {
      // every postflop spot goes through the one shared decision function (coach_core.js); the grader reads the same recommendation
      const n = g.seats.length, k = q => (q.id - g.button - 1 + n) % n, opps0 = g.seats.filter(q => !q.out && !q.folded && q !== h), inPos = opps0.every(q => k(h) > k(q));
      const Wv = limits && limits.length ? limits.reduce((a2, b2) => a2 + b2, 0) / limits.length : 0.5;
      const rec = PM.coachCore.decide({ street: g.street, bb, pot, toCall, nOpp, stack: h.stack, spr: h.stack / Math.max(1, pot), canRaise: info.canRaise, currentBet: g.currentBet, maxTo: info.maxTo, inPos,
        initiative: g.preflopAggressor === h.id, villainChecked: info.log.some(a2 => a2.street === g.street && a2.seat !== h.id && a2.type === 'check'),
        eq: an ? { range: an.range, bet: an.bet, call: an.call, rm: an.rm } : { range: eq, bet: eq, call: eq }, barrels: an ? an.barrels : 0, outs: PM.coachRules ? PM.coachRules.drawOuts(outs) : 0,
        tier: PM.coachRules ? PM.coachRules.madeTier(hole, board) : 'nothing', tex: O.texture(board), clampTo, fmt, pct,
        valueSize: () => PM.coachRules.valueSize({ hole, board, pot, bb, maxBet: info.maxTo, w: Wv }) });
      cls = rec.cls; head = rec.head; plain = rec.plain; body = rec.body; sizeTo = rec.sizeTo; recFlags = rec;
      /* the bluff-catcher guard: a big bet this late that only a bluff-catching hand can call becomes a fold, unless the equity is plainly there (it was written and unit-tested but never wired in) */
      if (cls === 'call' && toCall > 0 && PM.coachRules && PM.coachRules.bluffCatch && eq < toCall / (pot + toCall) + 0.15 && PM.coachRules.bluffCatch({ street: g.street, hole, board, toCall, callPot: pot, nOpp, outs })) {
        cls = 'fold'; head = 'Fold (bluff-catcher)'; plain = `A bet this big this late is rarely a bluff at this level, and ${nOpp >= 2 ? 'with several players still in, ' : ''}your hand mostly loses to what bets like this. Save the ${fmt(toCall)}.`; body = '';
      }
    }
    /* a short-stack call-off must also clear its own price: if the equity shown is clearly under what the pot needs, the chart's "strong enough" is overruled */
    if (P.tnPush === g.handNo + ':' + g.street && cls === 'call' && toCall > 0 && typeof eq === 'number' && eq < toCall / (pot + toCall) - 0.04) {
      cls = 'fold'; head = 'Fold (close)'; plain = `The chart says this hand can call at this stack, but the price is too steep here: you win about ${pct(eq, 0)} and need ${pct(toCall / (pot + toCall), 0)}. Losing the call-off ends your tournament, so wait for a better spot.`; recFlags = { action: 'fold', close: true };
    }
    // the read: what they likely have, your odds, your move (plus at most one a-ha per decision)
    const CI = PM.coachInsight; let rem = null, aha = null;
    if (CI) {
      const opps = g.seats.filter(q => !q.out && !q.folded && q !== h), effTot = Math.min(h.stack + h.bet, Math.max.apply(null, opps.map(q => q.stack + q.bet).concat([0]))), effBB = effTot / bb;
      const W = limits && limits.length ? limits.reduce((a, b) => a + b, 0) / limits.length : null, needV = toCall > 0 ? toCall / (pot + toCall) : 0;
      const unopened = !board.length && g.raisesPreflop === 0 && g.straddleIdx < 0 && toCall <= bb * (pos === 'BB' ? 0 : 1);
      const pcls = !board.length ? PM.PREFLOP[O.classKey(hole[0], hole[1])].pct : 1;
      const mv = CI.move(head, { street: g.street, toCall, limpers: info.limpers, premium: pcls < 0.06, size: cls === 'raise' ? sizeTo : null, fmt });
      if (board.length || !unopened) rem = { them: W != null ? CI.theirHands({ w: W, nOpp, unopened }) : null, odds: CI.yourOdds({ toCall, eq, need: needV, street: g.street }), move: mv };
      const tier = board.length >= 3 && PM.coachRules ? PM.coachRules.madeTier(hole, board) : 'nothing';
      const cleanOuts = outs && PM.coachRules ? PM.coachRules.drawOuts(outs) : 0;
      const bluffArg = head === 'Semi-bluff or check' ? { pot, bet: clampTo(Math.max(bb, pot * 0.6)), outs: cleanOuts, fmt } : null;
      const pk = CI.pick({ hole, board, street: g.street, head, toCall, bluffCatch: head === 'Fold (bluff-catcher)', nOpp, effBB, tier, bluff: bluffArg });
      if (pk && CI.teach(pk.id, g.handNo + ':' + g.street)) aha = pk;
    }
    ab.innerHTML = `<div class="card-b" style="padding:0;background:none;border:0"><div class="advice ${cls}"><b>${tg('coach', 'Coach')}: ${head}</b>${plain ? `<p class="plainsay">${L(plain)}</p>` : ''}${remHtml(rem)}${ahaHtml(aha)}${L(body)}${sayHtml(say)}<div class="mut" style="margin-top:6px">Heuristic guidance from simulated equity — a study aid, not a solver.</div></div></div>`;
    // "Bluff ideas": only in spots where a bluff is reasonable; opponent-specific warnings use hidden play styles only when you have revealed them
    try {
      const live = g.seats.filter(s => !s.out && !s.folded && !s.isHuman), cls0 = hole.length === 2 ? O.classKey(hole[0], hole[1]) : '';
      const bl = PM.bluff && PM.bluff.suggest({ street: g.street, pos, board, toCall, pot, eq, outsCount: outs && PM.coachRules ? PM.coachRules.drawOuts(outs) : 0, nOpp: live.length, hasInitiative: g.preflopAggressor === 0,
        unopened: !board.length && g.raisesPreflop === 0, inRange: !board.length ? PM.ranges.open(pos, cls0, g.seats.filter(s => !s.out).length) : false, bb, opps: UI.cfg.profiles ? live.map(s => s.persona).filter(Boolean) : [] });
      if (bl && !(board.length && (cls === 'raise' || /value/i.test(head) || eq >= 0.5))) {
        const adv = ab.querySelector('.advice'), box = document.createElement('div'); box.className = 'bluffbox';
        let bmath = ''; if (PM.coachInsight && bl.kind !== 'dont' && toCall === 0) { const bet = board.length ? clampTo(Math.max(bb, pot * 0.6)) : openTo; const bt = PM.coachInsight.bluffLine({ pot, bet, outs: outs && PM.coachRules ? PM.coachRules.drawOuts(outs) : 0, street: g.street, nOpp: live.length, fmt }); if (bt) bmath = `<p class="bmath"><b>The math.</b> ${bt}</p>`; }
        box.innerHTML = `<button type="button" class="bluff-link">${bl.kind === 'dont' ? '🙅 Bluff ideas: maybe not' : '🎭 Bluff ideas'} ▸</button><div class="bluff-body hidden"><b>${bl.title}</b><p>${bl.text}</p>${bmath}${bl.sign ? `<small>${bl.sign}</small>` : ''}</div>`;
        box.querySelector('.bluff-link').onclick = () => { const bd = box.querySelector('.bluff-body'); bd.classList.toggle('hidden'); box.querySelector('.bluff-link').textContent = (bd.classList.contains('hidden') ? (bl.kind === 'dont' ? '🙅 Bluff ideas: maybe not' : '🎭 Bluff ideas') : 'Hide bluff ideas') + (bd.classList.contains('hidden') ? ' ▸' : ' ▾'); };
        if (adv) adv.appendChild(box);
      }
    } catch (e) { /* the bluff helper must never break the coach */ }
    if (!board.length && !/%/.test(body.slice(-60))) body += ` Your chance to win against the ${nOpp || 'other'} player${nOpp === 1 ? '' : 's'} still in is about ${pct(eq, 0)} (the % on your cards).`;
    P.coach = Object.assign(P.coach || {}, { advice: head, cls, bluffCatch: head === 'Fold (bluff-catcher)' });
    P.rec = { handNo: g.handNo, street: g.street, toCall: Math.round(toCall), pre: !board.length, raisesPre: g.raisesPreflop, straddle: g.straddleIdx >= 0, action: cls === 'raise' ? 'raise' : cls === 'call' ? 'call' : cls === 'fold' ? 'fold' : (recFlags && recFlags.action) || 'check', close: !!(recFlags && recFlags.close) || /close/i.test(head), soft: !!(recFlags && recFlags.soft), head, plain }; P.lastAdvice = { cls, head, plain, say, body, rem, aha, sizeTo: cls === 'raise' ? sizeTo : null, handNo: g.handNo, street: g.street };
    if (PM.panel.onAdvice) PM.panel.onAdvice(P.lastAdvice);
    if (document.getElementById('coachPop')) showCoach();   // a pop-up opened mid-calculation shows the fresh advice
  }

  /* ---------- decision grading ---------- */
  /* decision feedback, written for beginners: a headline, then a plain-English reason */
  function verdict(bad, head, why) { return { bad, head, why, text: head + ' ' + why }; }
  function record(c, v) {
    if (!v) return; P.decisions.push(Object.assign({ hand: P.game.handNo, street: c.street }, v)); if (P.decisions.length > 500) P.decisions.splice(0, 100);
    if (v.bad && P.level === 'coach' && PM.app && PM.app.critique)   // 'Odds only' promises no advice, so no after-the-fact scolding either
       PM.app.critique(v.head, v.why);
  }
  /* preflop grading: compare with the shared opening chart, and only call out clear mistakes */
  function gradePre(action, info, stamp) {
    const g = P.game, h = hero(), c = { street: 'preflop', toCall: info ? info.toCall || 0 : 0 }; if (stamp && stamp.handNo !== g.handNo) return; if (!h || !h.hole || (stamp && stamp.rp !== undefined ? stamp.rp : g.raisesPreflop) !== 0 || g.straddleIdx >= 0) return;       // facing a raise (or a live straddle, which is a bet, not a limp): no verdict (too situational)
    const cls = O.classKey(h.hole[0], h.hole[1]), n = g.seats.filter(s => !s.out).length, pos = h.position || '', R = PM.ranges;
    const inR = R.open(pos, cls, n), edge = R.borderline(pos, cls, n), toCall = c.toCall || 0; let v = null;
    if (toCall > 0 && action.type === 'fold' && inR && !edge) v = verdict(true, 'That hand was worth playing.', `${cls} is in a standard opening range from ${pos || 'here'}, so raise it when nobody has entered the pot. Folding it gives up easy profit.`);
    else if (toCall > 0 && action.type === 'call' && n > 2 && !(info && info.limpers > 0)) v = verdict(true, 'That was a limp.', `Calling the big blind (limping) is usually a leak: it invites cheap callers and gives up the initiative. With ${cls} from ${pos || 'here'}, ${inR ? 'raise it' : 'fold it'} instead.`);
    else if (toCall > 0 && action.type === 'fold' && !inR && !edge) v = verdict(false, 'Good fold.', `${cls} is too weak to open from ${pos || 'here'}; folding costs nothing.`);
    else if (action.type === 'raise' && inR) v = verdict(false, 'Good open.', `${cls} is a standard raise from ${pos || 'here'}.`);
    record(c, v);
  }
  /* grade against the stored recommendation (same fingerprint: hand, street, price). Returns true if it handled the decision (even with no verdict). */
  function gradeRec(action, info) {
    const r = P.rec, g = P.game; if (!r || !g || r.handNo !== g.handNo || r.street !== g.street) return false;
    if (info && Math.round(info.toCall || 0) !== r.toCall) return false;
    if (r.pre && r.raisesPre === 0 && !r.straddle) return false;   // an unopened preflop pot keeps its chart-based grading (gradePre)
    const c = { street: r.street }, a = action.type; let v = null;
    if (!r.close && !r.soft) {
      const same = a === r.action || (a === 'check' && r.action === 'check');
      if (same) v = verdict(false, 'Good ' + (a === 'raise' ? (r.toCall > 0 ? 'raise' : 'bet') : a) + '.', r.plain);
      else if (a === 'raise' && r.action === 'fold' && r.toCall > 0 && r.street !== 'flop') v = verdict(true, 'Raising turns a hand that wanted to fold into a bluff.', 'The coach saw too little equity to continue, so a raise here is a pure bluff against someone who just showed strength. Small-stakes players call too often for that to pay; save bluffs for spots where they can fold.');
      else if (a === 'raise' || (a === 'call' && r.action === 'raise')) v = null;   // being more aggressive than the coach may be a deliberate bluff: never marked as a mistake
      else v = verdict(true, { fold: 'The coach would have folded.', call: 'The coach would have called.', raise: r.toCall > 0 ? 'The coach would have raised.' : 'The coach would have bet.', check: 'The coach would have checked.' }[r.action] || 'The coach disagreed.', r.plain);
    } else if (r.soft && a === r.action) v = verdict(false, 'Good ' + (a === 'raise' ? 'bet' : a) + '.', r.plain);
    record(c, v); return true;
  }
  function grade(action, info, stamp) {
    if (P.game.street === 'idle') return; P.peek = false;
    { const g0 = P.game, h0 = g0.seats[0]; if (g0.tnCtx && !g0.board.length && (h0.stack + h0.bet) / Math.max(1, g0.sb + g0.bb + (g0.opts.ante || 0)) <= 10) return; }   // tournament push/fold spots are not graded against cash-game charts
    if (P.level === 'coach' && gradeRec(action, info)) return;   // the same recommendation the coach showed
    if (!P.game.board.length) { gradePre(action, info, stamp); return; }  // preflop is a range decision, not a price decision
    const c = P.coach; if (!c) return;
    if (stamp && (c.handNo !== stamp.handNo || c.street !== stamp.street)) return; // odds belong to a different decision
    if (info && c.toCall !== undefined && Math.round(c.toCall) !== Math.round(info.toCall || 0)) return; // odds snapshot is from a different price: don't grade against it
    const e = c.eq !== undefined ? pct(c.eq, 0) : '', need = c.need !== undefined ? pct(c.need, 0) : '';
    if (c.toCall === 0 && c.eq !== undefined && c.pot > 0 && P.game.board.length) { // bets and checks (postflop)
      let v = null; const isBet = action.type === 'raise';
      if (!isBet && c.eq > 0.7) v = verdict(true, 'You checked a strong hand.', `You win about ${e} of the time here. When you're likely ahead, betting gets paid by worse hands; checking lets them see cards for free.`);
      else if (isBet && c.eq > 0.62) v = verdict(false, 'Nice bet.', `You win about ${e} of the time, so betting for value makes money.`);
      else if (!isBet && c.eq < 0.3) v = verdict(false, 'Good check.', `Your hand is weak (about ${e}), so seeing the next card for free is the cheap, sensible play.`);
      record(c, v); return;
    }
    if (c.toCall > 0 && action.type === 'raise' && c.eq !== undefined) {
      const v = c.eq > 0.7 ? verdict(false, 'Good raise.', `You win about ${e} of the time, so building the pot is right.`) : null; // a raise with a weak hand may be a deliberate bluff, so it is never marked as a mistake
      record(c, v); return;
    }
    if (c.toCall > 0 && c.eq !== undefined) {
      let v = null; const ev = Math.max(0, Math.abs(c.ev || 0));
      if (c.bluffCatch && action.type === 'call') v = verdict(true, 'That was a bluff-catch.', `A big bet this late is usually a real hand at this level, and your hand only beats a bluff. Calling can work against a player you’ve seen bluff, but on average it loses money.`);
      else if (c.bluffCatch && action.type === 'fold') v = verdict(false, 'Disciplined fold.', `A bet this big this late is rarely a bluff at a low-stakes table, and your hand only beat a bluff. Folding is the right default.`);
      else if (action.type === 'fold' && c.eq > c.need + (P.game.board.length < 5 ? 0.15 : 0.08)) v = verdict(true, 'You folded a hand worth calling.', `You win about ${e} of the time and only needed ${need} to break even, so calling would have made about ${fmt(ev)} on average. Folding gave that up.`);
      else if (action.type === 'call' && c.eq < c.need - 0.08) v = verdict(true, 'That call was too expensive.', `You win about ${e} of the time but needed ${need} to break even, so this call loses about ${fmt(ev)} on average. Folding saves money here.`);
      else if (action.type === 'call' && c.eq > c.need + 0.03) v = verdict(false, 'Good call.', `You win about ${e} and only needed ${need}, so the price was right.`);
      else if (action.type === 'fold' && c.eq < c.need - 0.04) v = verdict(false, 'Good fold.', `You win about ${e} but would need ${need} to break even. Folding was the cheap, correct play.`);
      record(c, v);
    }
  }

  /* ---------- CARDS tracker ---------- */
  function seenSets() {
    const g = P.game, h = hero(), mine = new Set(h && h.hole ? h.hole : []), brd = new Set(g.board), rev = new Set();
    g.seats.forEach(s => { if (!s.isHuman && s.shown) s.hole.forEach(c => rev.add(c)); if (!s.isHuman && UI.cfg.reveal) s.hole.forEach(c => rev.add(c)); });
    return { mine, brd, rev };
  }
  function renderCards() {
    const box = $('#t-cards'); if (!P.game) return; const { mine, brd, rev } = seenSets();
    const all = new Set([...mine, ...brd, ...rev]); const seenN = all.size;
    let html = `<div class="card-b"><h4>Deck tracker <em>${52 - seenN} unseen</em></h4><div class="tracker"><span></span>${C.RANKS.split('').map(r => `<span class="hd">${r === 'T' ? '10' : r}</span>`).join('')}`;
    SUITS.forEach(s => { html += `<span class="sl" style="color:${G.suitColor(s) === '#15181e' ? '#cfd6d2' : G.suitColor(s)}">${C.SUIT_SYM[s]}</span>`; for (let r = 0; r < 13; r++) { const c = r * 4 + s; const k = mine.has(c) ? 'mine' : brd.has(c) ? 'brd' : rev.has(c) ? 'rev' : ''; html += `<span class="c ${k ? 'seen ' + k : ''}">${C.RANKS[r].replace('T', '10')}</span>`; } });
    html += `</div><div class="leg"><span><i style="background:#d7b94a"></i>Your cards</span><span><i style="background:#2d7fd0"></i>Board</span><span><i style="background:#8a4b9c"></i>Shown down</span><span><i style="background:#ffffff22"></i>Unseen</span></div></div>`;
    // composition
    const remR = new Array(13).fill(4), remS = new Array(4).fill(13); all.forEach(c => { remR[c >> 2]--; remS[c & 3]--; });
    const g = P.game, burned = g.burned ? g.burned.length : 0, live = g.inHand().length - 1;
    html += `<div class="card-b"><h4>What’s left (from your seat)</h4><table class="ptable"><tr><td>Suits remaining</td><td>${SUITS.map(s => `<span style="color:${G.suitColor(s) === '#15181e' ? '#cfd6d2' : G.suitColor(s)}">${C.SUIT_SYM[s]}${remS[s]}</span>`).join(' &nbsp;')}</td></tr>
      <tr><td>Aces / Kings / Queens</td><td>${remR[12]} / ${remR[11]} / ${remR[10]}</td></tr><tr><td>Broadway (T–A) remaining</td><td>${remR.slice(8).reduce((a, b) => a + b, 0)} of 20</td></tr>
      <tr><td>Cards you have seen</td><td>${seenN}</td></tr><tr><td>In deck + opponents’ hands + burn</td><td>${52 - seenN}</td></tr><tr><td>Burn cards this hand</td><td>${burned} (unknown)</td></tr>
      ${live > 0 && g.board.length < 5 ? `<tr><td>Possible hands for one opponent</td><td>${((52 - seenN) * (51 - seenN) / 2).toLocaleString()}</td></tr>` : ''}</table>
      <div class="mut" style="margin-top:6px">Cards in opponents’ hands and the burn are indistinguishable from the deck to you — exactly as at a real table.</div></div>`;
    box.innerHTML = html;
  }

  /* ---------- HAND LOG ---------- */
  /* per-hand leak flags derived from the engine's action log (hero = seat 0) */
  function leakFlags() {
    const g = P.game, f = { t3o: 0, t3: 0, cbo: 0, cb: 0, fcbo: 0, fcb: 0, sd: 0, sdw: 0, stabo: 0, stab: 0 }, log = g.log || []; let raises = 0, t3seen = false, flopSeen = false, flopBet = false;
    for (const r of log) {
      if (r.street === 'preflop') { if (r.seat === 0 && !t3seen && raises >= 1) { t3seen = true; f.t3o = 1; if (r.type === 'raise') f.t3 = 1; } if (r.type === 'raise') raises++; }
      else if (r.street === 'flop') {
        if (r.seat === 0 && !flopSeen) { flopSeen = true;
          if (g.preflopAggressor === 0 && r.toCall === 0) { f.cbo = 1; if (r.type === 'raise') f.cb = 1; }
          else if (g.preflopAggressor !== 0 && r.toCall > 0) { f.fcbo = 1; if (r.type === 'fold') f.fcb = 1; }
          else if (g.preflopAggressor !== 0 && r.toCall === 0) { f.stabo = 1; if (r.type === 'raise') f.stab = 1; } }
      }
    }
    return f;
  }
  function leaksCard(hands) {
    const A = P.leakAgg || {}, rate = (n, d) => d ? n / d : null, pc = v => v === null ? '–' : Math.round(v * 100) + '%';
    const h = hero(), st = h.stats, vp = hands ? st.vpip / hands : null, pf = hands ? st.pfr / hands : null;
    const rows = [
      ['VPIP', vp, hands, 0.2, 0.27, 'You enter too many pots: tighten your starting hands.', 'You fold too much preflop: you’re giving up profitable spots.', 'vpip'],
      ['PFR', pf, hands, 0.15, 0.21, 'You raise too rarely: when you play a hand, usually raise it.', 'You raise a lot of marginal hands.', 'pfr'],
      ['3-bet', rate(A.t3, A.t3o), A.t3o || 0, 0.05, 0.11, 'Too passive vs raises: add some value 3-bets.', 'Too many 3-bets: you’ll get 4-bet and punted.', null],
      ['C-bet', rate(A.cb, A.cbo), A.cbo || 0, 0.45, 0.75, 'You give up too often after raising preflop.', 'You c-bet every flop: good players will raise you.', null],
      ['Fold to flop bet', rate(A.fcb, A.fcbo), A.fcbo || 0, 0.4, 0.62, 'You call too much: pay-offs add up.', 'You fold too often: opponents can bet any two cards.', null],
      ['Bet when checked to', rate(A.stab, A.stabo), A.stabo || 0, 0.3, 0.5, 'You never punish weakness: take more free pots.', 'You bet into everything: slow down with weak hands.', null]
    ];
    const body = rows.map(([n, v, k, lo, hi, tLo, tHi, g]) => {
      if (v === null || k < 8) return `<tr><td>${g ? tg(g, n) : n}</td><td>${pc(v)}</td><td class="mut" colspan="2">need more hands (${k}/8)</td></tr>`;
      const bad = v < lo ? tLo : v > hi ? tHi : '';
      return `<tr><td>${g ? tg(g, n) : n}</td><td><b class="${bad ? 'bad' : 'good'}">${pc(v)}</b></td><td class="mut">${Math.round(lo * 100)}–${Math.round(hi * 100)}%</td><td style="font-size:12.5px">${bad || '✓ in range'}</td></tr>`;
    }).join('');
    const sd = P.hist.filter(x => x.showdown).length, sdw = P.hist.filter(x => x.showdown && x.net > 0).length;
    return `<div class="card-b"><h4>Leaks report <em>vs. solid low-stakes ranges</em></h4><table class="ptable" style="width:100%"><tr class="mut"><td></td><td>You</td><td>Target</td><td></td></tr>${body}</table><div class="mut" style="margin-top:6px">Showdowns won: ${sd ? sdw + ' of ' + sd : '–'}. Ranges are rough 6-max guidelines; small samples swing wildly, so treat anything under ~30 hands as a hint, not a verdict.</div></div>`;
  }
  function logHand(result) {
    const h = hero(); if (!h) return; const r = result.results.find(x => x.seat === h);
    const mine = h.hole.slice(); const board = result.board.slice();
    const hw = result.awards.map(a => a.seat.isHuman ? 'You' : a.seat.name).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    const folded = h.folded; const net = r ? r.net : 0;
    const fl = leakFlags(); P.leakAgg = P.leakAgg || {}; Object.keys(fl).forEach(k => P.leakAgg[k] = (P.leakAgg[k] || 0) + fl[k]);
    P.hist.unshift({ vp: !!h.vpipd, allIn: !!h.allIn, eq: P.allInSnap && P.allInSnap.handNo === result.handNo ? P.allInSnap.eq : (h.allIn ? null : (P.coach && P.coach.handNo === result.handNo && P.coach.eq !== undefined ? P.coach.eq : null)), no: result.handNo, fl, mine, board, net, winners: hw, hand: result.awards[0] && result.awards[0].hand, folded, showdown: !!result.showdown && !folded, pot: result.awards.reduce((a, b) => a + b.amount, 0) });
    if (P.hist.length > 120) P.hist.pop();
    P.bank.push(h.stack); if (P.bank.length > 2000) P.bank.shift();
    // RNG audit
    (P.game.dealtThisHand || []).forEach(c => { P.audit.rank[c >> 2]++; P.audit.suit[c & 3]++; P.audit.n++; });
    renderLog();
  }
  /* numbers for the session critique (js/critique.js), gathered from everything the panel already records */
  function critiqueData() {
    const g = P.game, h = hero(); if (!h) return null; const st = h.stats, hands = st.hands || 0, A = P.leakAgg || {}, D = P.decisions, hist = P.hist.slice().reverse();
    const cnt = (...heads) => D.filter(d => heads.includes(d.head)).length;
    const good = D.filter(d => !d.bad).length, graded = D.length;
    let tilt = null;
    if (hist.length >= 14) {
      let bi = 0; hist.forEach((x, i) => { if (x.net < hist[bi].net) bi = i; });
      const before = hist.slice(0, bi).filter(x => x.vp !== undefined), after = hist.slice(bi + 1, bi + 11).filter(x => x.vp !== undefined);
      if (before.length >= 6 && after.length >= 6 && hist[bi].net < -g.bb * 15) { const b = before.filter(x => x.vp).length / before.length, a = after.filter(x => x.vp).length / after.length; if (a - b >= 0.2) tilt = { before: b, after: a }; }
    }
    const sd = hist.filter(x => x.showdown).length, sdw = hist.filter(x => x.showdown && x.net > 0).length;
    const best = hist.reduce((a, x) => (!a || x.net > a.net ? x : a), null);
    return { hands, vpip: hands ? st.vpip / hands : 0, pfr: hands ? st.pfr / hands : 0, limps: cnt('That was a limp.'), foldGood: cnt('That hand was worth playing.', 'You folded a hand worth calling.'),
      costlyCall: cnt('That call was too expensive.'), goodFold: cnt('Good fold.'), goodOpen: cnt('Good open.'), sound: graded ? good / graded : 0, graded,
      cb: A.cb || 0, cbo: A.cbo || 0, fcb: A.fcb || 0, fcbo: A.fcbo || 0, stab: A.stab || 0, stabo: A.stabo || 0, t3: A.t3 || 0, t3o: A.t3o || 0, sd, sdw, tilt, best,
      last: P.hist[0] || null, bb: g.bb, net: st.net };
  }
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function renderLog() {
    const box = $('#t-log'); if (!P.hist.length) { box.innerHTML = '<div class="card-b mut">Hands you play appear here.</div>'; return; }
    box.innerHTML = P.hist.map(x => `<div class="hline"><div class="hh"><span>#${x.no} · ${x.mine.map(cardTxt).join(' ')} ${x.board.length ? '│ ' + x.board.map(cardTxt).join(' ') : ''}</span><span class="net ${x.net > 0 ? 'pos' : x.net < 0 ? 'neg' : ''}">${x.net > 0 ? '+' : x.net < 0 ? '−' : ''}${fmt(Math.abs(x.net))}</span></div>
      <div>${x.folded ? 'You folded' : x.showdown ? 'Showdown' : 'No showdown'} · won by ${esc(x.winners)}${x.hand ? ' with ' + esc(x.hand) : ''} · pot ${fmt(x.pot)}</div></div>`).join('');
  }

  /* ---------- STATS ---------- */
  function gammq(a, x) { // regularized upper incomplete gamma
    if (x <= 0) return 1; const gln = lg(a);
    if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 200; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-12) break; } return 1 - sum * Math.exp(-x + a * Math.log(x) - gln); }
    let b = x + 1 - a, c = 1e300, d = 1 / b, hh = d; for (let i = 1; i < 200; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; hh *= del; if (Math.abs(del - 1) < 1e-12) break; }
    return Math.exp(-x + a * Math.log(x) - gln) * hh;
  }
  function lg(z) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = z, x = z, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const cc of c) s += cc / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  const chiP = (stat, df) => gammq(df / 2, stat / 2);

  function renderStats() {
    const g = P.game; if (!g) return; const h = hero(), st = h.stats, box = $('#t-stats');
    const hands = st.hands || 0, net = h.stats.net, bbs = net / g.bb;
    const stat = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
    const A = P.audit, nR = A.n / 13, nS = A.n / 4; let cr = 0, cs = 0; A.rank.forEach(v => cr += (v - nR) * (v - nR) / nR); A.suit.forEach(v => cs += (v - nS) * (v - nS) / nS);
    const pr = A.n > 60 ? chiP(cr, 12) : null, ps = A.n > 60 ? chiP(cs, 3) : null;
    // bankroll chart
    const bank = [h.stack0 || h.stack].concat(P.bank); let chart = '';
    if (bank.length > 1) { const mn = Math.min(...bank), mx = Math.max(...bank), span = Math.max(1, mx - mn), W = 320, H = 100; const pts = bank.map((v, i) => `${(i / (bank.length - 1)) * W},${H - 6 - ((v - mn) / span) * (H - 12)}`).join(' '); const y0 = H - 6 - (((h.stack0 || bank[0]) - mn) / span) * (H - 12);
      chart = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${y0}" y2="${y0}" stroke="#ffffff30" stroke-dasharray="4 4"/><polyline fill="none" stroke="#e6c36a" stroke-width="2" points="${pts}"/></svg>`; }
    const opps = g.seats.filter(s => !s.isHuman).map(s => { const t = s.stats; const hh = Math.max(1, t.hands); return `<tr><td>${esc(s.name)}</td><td>${t.hands}</td><td>${Math.round(100 * t.vpip / hh)}</td><td>${Math.round(100 * t.pfr / hh)}</td><td>${(t.bets / Math.max(1, t.calls)).toFixed(1)}</td><td>${fmt(s.stack)}</td></tr>`; }).join('');
    const bad = P.decisions.filter(d => d.bad).length, good = P.decisions.filter(d => !d.bad).length;
    box.innerHTML = `<button type="button" class="small-btn" id="critBtn" style="width:100%;margin-bottom:10px">Session critique: what kind of player are you?</button><div class="card-b"><h4>Session</h4><div class="statg">${stat(hands, 'hands')}${stat((net >= 0 ? '+' : '−') + fmt(Math.abs(net)), 'net')}${stat(hands ? (bbs / hands * 100).toFixed(0) : '0', tg('bb100', 'bb/100'))}
      ${stat(hands ? Math.round(100 * st.vpip / hands) + '%' : '–', tg('vpip', 'VPIP'))}${stat(hands ? Math.round(100 * st.pfr / hands) + '%' : '–', tg('pfr', 'PFR'))}${stat((st.bets / Math.max(1, st.calls)).toFixed(1), tg('af', 'aggr. factor'))}</div>
      <div style="margin-top:10px">${chart}</div><div class="mut">Your stack after each hand (dashed = buy-in). Target ranges for a solid 6-max player: VPIP 20–27%, PFR 15–21%.</div></div>
      ${leaksCard(hands)}
      <div class="card-b"><h4>Decision review <em>${good + bad ? Math.round(100 * good / (good + bad)) + '% sound' : ''}</em></h4>${P.decisions.length ? P.decisions.slice(-8).reverse().map(d => `<div class="hline"><span class="${d.bad ? 'bad' : 'good'}">${d.bad ? '✗' : '✓'}</span> #${d.hand} ${esc(d.street)}: ${esc(d.text)}</div>`).join('') : '<div class="mut">Facing a bet? Your calls and folds are graded against pot odds and the range estimate.</div>'}</div>
      ${UI.cfg.hud ? `<div class="card-b"><h4>Table ${tg('hud', 'HUD')}</h4><table class="opptbl"><tr><th>Player</th><th>Hands</th><th>${tg('vpip', 'VPIP')}</th><th>${tg('pfr', 'PFR')}</th><th>${tg('af', 'AF')}</th><th>Stack</th></tr>${opps}</table><div class="mut" style="margin-top:6px">What a tracking HUD would show online. Real casinos give you no such numbers — use them to practise reads.</div></div>` : ''}
      <div class="card-b"><h4>Shuffle audit <em>${A.n} cards dealt</em></h4><table class="ptable"><tr><td>Rank distribution ${tg('chi2', 'χ²')} (12 df)</td><td>${pr === null ? 'collecting…' : 'p = ' + pr.toFixed(3)}</td></tr><tr><td>Suit distribution χ² (3 df)</td><td>${ps === null ? 'collecting…' : 'p = ' + ps.toFixed(3)}</td></tr></table>
      <div class="mut" style="margin-top:6px">Every card comes from a Fisher–Yates shuffle of all 52 cards driven by the browser’s cryptographic RNG (rejection-sampled, no modulo bias). A fair deck shows p-values scattered between 0 and 1; persistent values below 0.001 would signal a problem.</div></div>`;
  }

  /* ---------- collapsible + re-orderable sections ----------
     Every panel card with an <h4> title can be collapsed (tap the title) and, in Arrange mode, moved up/down.
     State is keyed by the title text so it survives the panel's frequent innerHTML re-renders; order uses CSS `order`. */
  const FK = 'pm.panel.fold.v1';
  const F = (() => { try { return Object.assign({ fold: {}, order: {} }, JSON.parse(localStorage.getItem(FK) || '{}')); } catch (e) { return { fold: {}, order: {} }; } })();
  const fsave = () => { try { localStorage.setItem(FK, JSON.stringify(F)); } catch (e) { } };
  const headOf = c => c.id === 'advBox' ? c.querySelector('.advice > b') : c.querySelector(':scope > h4');   // the Coach tile's title is its "Coach: Fold" line
  const cardKey = c => { if (c.id === 'advBox') return headOf(c) ? 'coach' : null; const h = headOf(c); if (!h) return null; const k = h.cloneNode(true); k.querySelectorAll('em,.mv').forEach(x => x.remove()); return k.textContent.trim().toLowerCase().replace(/\s+/g, ' ') || null; };
  function decorate(tab) {
    const cards = [...tab.children].filter(c => c.classList.contains('card-b') || c.id === 'advBox');
    cards.forEach(c => { if (c.dataset.fk && !cardKey(c)) { delete c.dataset.fk; c.classList.remove('folded'); } });
    const keyed = cards.map(c => ({ c, k: cardKey(c) })).filter(x => x.k);
    keyed.forEach(({ c, k }) => {
      const h = headOf(c); c.dataset.fk = k; c.draggable = document.getElementById('panel').classList.contains('arranging');
      c.classList.toggle('folded', !!F.fold[k]); h.setAttribute('role', 'button'); h.setAttribute('aria-expanded', F.fold[k] ? 'false' : 'true'); h.tabIndex = 0;
      if (!h.querySelector('.mv')) { const m = document.createElement('span'); m.className = 'mv'; m.innerHTML = '<button type="button" data-mv="-1" aria-label="Move section up">▲</button><button type="button" data-mv="1" aria-label="Move section down">▼</button>'; h.appendChild(m); }
    });
    // keyed cards fill the slots keyed cards already occupy, in saved order; everything else keeps its place
    const saved = F.order[tab.id] || [], rank = k => { const i = saved.indexOf(k); return i < 0 ? 1e6 : i; };
    const sorted = keyed.slice().sort((a, b) => rank(a.k) - rank(b.k) || keyed.indexOf(a) - keyed.indexOf(b));
    const slots = [...tab.children].map((c, i) => ({ c, i })).filter(x => keyed.some(y => y.c === x.c)).map(x => x.i);
    const pos = new Map(); [...tab.children].forEach((c, i) => pos.set(c, i)); sorted.forEach((x, j) => pos.set(x.c, slots[j]));
    tab.style.display = ''; tab.classList.add('foldable'); [...tab.children].forEach(c => { c.style.order = pos.get(c); });
  }
  function moveCard(card, dir) {
    const tab = card.parentElement, vis = [...tab.children].filter(c => c.dataset.fk).sort((a, b) => a.style.order - b.style.order);
    const i = vis.indexOf(card), j = i + dir; if (j < 0 || j >= vis.length) return;
    vis.splice(j, 0, vis.splice(i, 1)[0]); F.order[tab.id] = vis.map(c => c.dataset.fk); fsave(); decorate(tab);
  }
  // desktop: drag a tile by its header (Arrange mode) and drop it above/below another tile
  function initDrag(body) {
    let drag = null; const clear = () => body.querySelectorAll('.drop-above,.drop-below,.dragging').forEach(x => x.classList.remove('drop-above', 'drop-below', 'dragging'));
    const arranging = () => document.getElementById('panel').classList.contains('arranging');
    let downHead = false; body.addEventListener('mousedown', e => { downHead = !!e.target.closest('h4,.advice>b'); }, true);
    body.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('[data-fk]'); if (!c || !arranging() || !downHead) { if (c) e.preventDefault(); return; } drag = c; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', c.dataset.fk); } catch (x) { } });
    body.addEventListener('dragover', e => {
      if (!drag) return; const t = e.target.closest('[data-fk]'); if (!t || t === drag || t.parentElement !== drag.parentElement) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const r = t.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      body.querySelectorAll('.drop-above,.drop-below').forEach(x => x.classList.remove('drop-above', 'drop-below')); t.classList.add(after ? 'drop-below' : 'drop-above');
    });
    body.addEventListener('drop', e => {
      if (!drag) return; const t = e.target.closest('[data-fk]'); if (!t || t === drag || t.parentElement !== drag.parentElement) { clear(); drag = null; return; }
      e.preventDefault(); const tab = drag.parentElement, r = t.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      const vis = [...tab.children].filter(c => c.dataset.fk).sort((a, b) => a.style.order - b.style.order).filter(c => c !== drag);
      vis.splice(vis.indexOf(t) + (after ? 1 : 0), 0, drag); F.order[tab.id] = vis.map(c => c.dataset.fk); fsave(); clear(); drag = null; decorate(tab);
    });
    body.addEventListener('dragend', () => { clear(); drag = null; });
  }
  function initFold() {
    const body = document.querySelector('#panel .pbody'); if (!body || body.querySelector('#foldBar')) return;
    const bar = document.createElement('div'); bar.id = 'foldBar';
    bar.innerHTML = '<button type="button" data-f="collapse">Collapse all</button><button type="button" data-f="expand">Expand all</button><button type="button" data-f="arrange" aria-pressed="false">Arrange ⇅</button><button type="button" data-f="reset">Reset</button>';
    body.prepend(bar); initDrag(body);
    const tabs = [...body.querySelectorAll('.tab')], active = () => body.querySelector('.tab.on');
    const redo = () => tabs.forEach(decorate);
    let q = 0; const mo = new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; redo(); }); });
    tabs.forEach(t => mo.observe(t, { childList: true, subtree: true })); redo();
    const toggle = h => { const c = h.closest('[data-fk]'), k = c && c.dataset.fk; if (!k) return; F.fold[k] = !F.fold[k]; if (!F.fold[k]) delete F.fold[k]; fsave(); c.classList.toggle('folded', !!F.fold[k]); h.setAttribute('aria-expanded', F.fold[k] ? 'false' : 'true'); };
    body.addEventListener('click', e => {
      const mv = e.target.closest('.mv button'); if (mv) { e.stopPropagation(); moveCard(mv.closest('[data-fk]'), +mv.dataset.mv); return; }
      if (e.target.closest('.gl,a,button')) return;                     // glossary terms etc. keep their own behaviour
      const h = e.target.closest('.card-b > h4, #advBox .advice > b'); if (h && body.contains(h)) toggle(h);
    });
    body.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.card-b > h4, #advBox .advice > b')) { e.preventDefault(); toggle(e.target); } });
    bar.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const t = active(), act = b.dataset.f;
      if (act === 'arrange') { const on = !document.getElementById('panel').classList.contains('arranging'); document.getElementById('panel').classList.toggle('arranging', on); b.setAttribute('aria-pressed', on); redo(); return; }
      if (act === 'reset') { t.querySelectorAll('[data-fk]').forEach(c => delete F.fold[c.dataset.fk]); delete F.order[t.id]; }
      else t.querySelectorAll('[data-fk]').forEach(c => { if (act === 'collapse') F.fold[c.dataset.fk] = 1; else delete F.fold[c.dataset.fk]; });
      fsave(); decorate(t);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initFold); else initFold();

  PM.panel = { critiqueData, renderLog, whenCoachReady, showCoach, hideCoach, clearBadge, init, initTabs, refreshOdds, renderCards, logHand, renderStats, grade, state: P, setLevel(l) { P.level = l; P.peek = false; }, bust: () => { P.token++; } };
})(window);
