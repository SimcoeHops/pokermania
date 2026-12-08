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

  function init(game) { P.game = game; P.hist = []; P.bank = []; P.seen = new Set(); P.revealed = new Set(); P.decisions = []; P.audit = { rank: new Array(13).fill(0), suit: new Array(4).fill(0), n: 0 }; renderCards(); renderLog(); renderStats(); renderOdds(null); }
  const hero = () => P.game.seats.find(s => s.isHuman);

  /* ---------- tabs ---------- */
  function initTabs() {
    document.querySelectorAll('.tabs button[data-t]').forEach(b => b.onclick = () => {
      document.querySelectorAll('.tabs button[data-t]').forEach(x => x.classList.toggle('on', x === b));
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 't-' + b.dataset.t));
      if (b.dataset.t === 'stats') renderStats(); if (b.dataset.t === 'cards') renderCards();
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
    const sc0 = board.length ? PM.eval.evalCards(h.hole.concat(board)) : 0; const made = board.length ? PM.eval.describe(sc0) : null;
    const nOpp = P.game.inHand().length - 1;
    return `<div class="card-b"><div class="hero-line"><div class="mini-slot"></div><div><div class="big">${made ? tg('cat:' + (sc0 >> 20), made.replace(/^a /, 'A ')) : tg('hand:' + cls, cls)}</div>
      <div class="mut">${made ? tg('hand:' + cls, cls) + ' · ' : ''}${tg('toppct', 'top ' + pct(pre.pct, 1))} of starting hands · ${tg('rank169', 'rank #' + (pre.rank + 1) + '/169')}</div>
      ${board.length >= 3 ? `<div class="mut" id="strNow"></div>` : ''}</div></div></div>
      <div class="card-b" id="eqBox"><h4>${tg('equity', 'Equity')} <em id="eqNote">calculating…</em></h4><div class="skel"></div><div class="skel"></div></div>
      <div class="card-b" id="potBoxO"></div>
      <div id="advBox"></div>
      <div class="card-b" id="outBox"></div>
      <div class="card-b" id="htBox"><h4>Final hand odds by the river <em></em></h4><div class="skel"></div><div class="skel"></div></div>`;
  }
  function renderOdds(info) {
    const box = $('#t-odds'), h = P.game && hero();
    if (!h || !h.hole.length || h.folded || h.out) {
      if (h && h.folded && h.hole.length) { /* keep last odds visible but mark folded */ }
      else { box.innerHTML = `<div class="card-b"><div class="big">Waiting for cards…</div><div class="mut">Live equity, outs, pot odds and exact hand probabilities appear here as soon as you are dealt in.</div></div>`; return; }
    }
  }
  async function refreshOdds(opts) {
    opts = opts || {}; const h = hero(), g = P.game, box = $('#t-odds'); const my = ++P.token;
    if (!h || !h.hole.length || h.out) return;
    if (P.level === 'blind' && !P.peek) {
      box.innerHTML = `<div class="card-b"><div class="big">Vegas mode</div><div class="mut">No assistance while you play — just like a real table. Press below to peek at the odds for this decision (it will be logged).</div><p><button class="small-btn" id="peekBtn">Peek at the odds</button></p></div>`;
      $('#peekBtn').onclick = () => { P.peek = true; refreshOdds(); }; return;
    }
    const hole = h.hole.slice(), board = g.board.slice(), live = g.inHand(), nOpp = Math.max(1, live.length - 1);
    const folded = h.folded; const info = (!folded && g.handSeats && g.handSeats.includes(h)) ? g.info(h) : null;
    const toCall = info ? Math.max(0, g.currentBet - h.bet) : 0; const potNow = g.pot;
    box.innerHTML = oddsSkeleton(h, info); $('.mini-slot', box).replaceWith(miniCards(hole));
    if (folded) { const n = document.createElement('div'); n.className = 'mut'; n.style.margin = '0 0 8px'; n.textContent = 'You folded this hand — odds shown for study.'; box.prepend(n); }
    if (board.length >= 3) { const sn = $('#strNow'); if (sn) sn.innerHTML = tg('ahead', 'Currently ahead of') + ' ' + pct(strengthNow(hole, board), 0) + ' of possible opposing hands'; }
    await O.tick(); if (my !== P.token) return;
    // --- equity ---
    let vsRand;
    if (!board.length) { const e = PM.PREFLOP[O.classKey(hole[0], hole[1])].eq; vsRand = { eq: e, win: null, exact: true, note: 'all-in equity vs one random hand (250k-run table)' }; }
    else vsRand = Object.assign(await O.exactHU(hole, board, null), { note: 'exact enumeration of every opposing hand & runout' });
    if (my !== P.token) return;
    let vsTable = null; if (nOpp > 1) { vsTable = O.equityMC(hole, board, nOpp, 9000, null); }
    await O.tick(); if (my !== P.token) return;
    let limits = null, vsRange = null;
    if (info) { limits = PM.AI.coachLimits(info); vsRange = O.equityMC(hole, board, nOpp, 6000, limits); }
    else if (!folded) { vsRange = null; }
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
      pb.innerHTML = `<h4>${tg('potodds', 'Pot odds')}</h4><table class="ptable"><tr><td>${tg('call', 'To call')}</td><td>${fmt(toCall)}</td></tr><tr><td>${tg('pot', 'Pot')} (incl. bets)</td><td>${fmt(potNow)}</td></tr><tr><td>${tg('potodds', 'Pot odds')}</td><td>${(potNow / toCall).toFixed(1)} : 1</td></tr><tr><td>${tg('needed', 'Equity needed')}</td><td><b>${pct(need)}</b></td></tr><tr><td>Your equity (${vsRange ? 'vs range' : 'est.'})</td><td class="${eqUse > need ? 'good' : 'bad'}">${pct(eqUse)}</td></tr><tr><td>${tg('ev', 'EV')} of calling</td><td class="${ev(eqUse) >= 0 ? 'good' : 'bad'}">${ev(eqUse) >= 0 ? '+' : '−'}${fmt(Math.abs(ev(eqUse)))}</td></tr></table>`;
      P.coach = { need, eq: eqUse, toCall, pot: potNow, street: g.street, ev: ev(eqUse) };
    } else if (info) {
      pb.innerHTML = `<h4>${tg('potodds', 'Pot odds')}</h4><div class="mut">Nothing to call — you can check for free. Pot is ${fmt(potNow)}.</div>`; P.coach = { need: 0, eq: eqUse, toCall: 0, pot: potNow, street: g.street, ev: 0 };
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
    renderAdvice(info, hole, board, vsRand, vsRange || vsTable || vsRand, outs, nOpp);
    await O.tick(); if (my !== P.token) return;
    // --- hand type distribution ---
    const dist = await O.handTypeDist(hole, board); if (my !== P.token) return;
    const curCat = board.length ? PM.eval.evalCards(hole.concat(board)) >> 20 : -1;
    const hb = $('#htBox');
    hb.innerHTML = `<h4>${tg('finalodds', 'Final hand odds')} by the river <em>${dist.exact ? tg('exact', 'exact') : tg('montecarlo', '40k-run MC')}</em></h4>` +
      [8, 7, 6, 5, 4, 3, 2, 1, 0].map(k => { const p = dist.p[k]; return `<div class="hbar ${k === curCat ? 'cur' : ''}"><span>${tg('cat:' + k, CAT[k])}</span><div class="tr"><i style="width:${Math.max(p * 100, p > 0 ? 0.6 : 0)}%"></i></div><span class="p">${p === 0 ? '—' : p < 0.001 ? '<0.1%' : pct(p, p < 0.1 ? 2 : 1)}</span></div>`; }).join('') +
      `<div class="mut" style="margin-top:6px">Probability your best 7-card hand finishes as each category (before any opposing hands are considered).</div>`;
  }

  function renderAdvice(info, hole, board, vsRand, eqObj, outs, nOpp) {
    const ab = $('#advBox'); if (!ab) return; if (P.level !== 'coach' && !(P.level === 'blind' && P.peek)) { ab.innerHTML = ''; return; }
    if (!info) { ab.innerHTML = ''; return; }
    const g = P.game, h = hero(), toCall = Math.max(0, g.currentBet - h.bet), pot = g.pot, eq = eqObj.eq, bb = g.bb, pos = h.position || '';
    let cls = 'check', head = '', body = '';
    if (!board.length) {
      const c = O.classKey(hole[0], hole[1]), pc = PM.PREFLOP[c].pct;
      const open = { UTG: .13, 'UTG+1': .15, 'UTG+2': .16, MP: .17, LJ: .19, HJ: .22, CO: .29, BTN: .46, SB: .38, BB: .3 }[pos] || .2;
      if (g.raisesPreflop === 0) {
        if (pc < open) { cls = 'raise'; head = 'Raise (open)'; body = `${c} is in a standard ${pos} opening range (top ~${Math.round(open * 100)}%). Raise to about ${(2.5 + info.limpers) * 1}x–3x the big blind (${fmt(Math.round((2.5 + info.limpers) * bb))}); limping is generally a leak.`; }
        else if (pos === 'BB' && toCall === 0) { cls = 'check'; head = 'Check'; body = 'Free option in the big blind.'; }
        else { cls = 'fold'; head = 'Fold'; body = `${c} (top ${pct(pc, 0)}) is outside a typical ${pos} opening range of ~${Math.round(open * 100)}%. Folding is correct.`; }
      } else {
        const need = toCall / (pot + toCall);
        if (pc < 0.04) { cls = 'raise'; head = '3-bet / 4-bet for value'; body = `${c} is a premium hand (top ${pct(pc, 1)}). Re-raise; against a short stack, getting it in is fine.`; }
        else if (eq > need + 0.04 && pc < 0.2) { cls = 'call'; head = 'Call'; body = `You need ${pct(need, 0)} equity and have about ${pct(eq, 0)} against a raising range. ${pos === 'BB' || pos === 'BTN' || pos === 'CO' ? 'Position/pot odds make this a reasonable continue.' : 'Prefer 3-betting or folding from out of position when possible.'}`; }
        else { cls = 'fold'; head = 'Fold'; body = `Needing ${pct(need, 0)} equity against a raise range, ${c} (top ${pct(pc, 0)}) is usually a fold.`; }
      }
    } else if (toCall > 0) {
      const need = toCall / (pot + toCall), ev = eq * (pot + toCall) - toCall;
      if (eq > 0.7) { cls = 'raise'; head = 'Raise for value'; body = `About ${pct(eq, 0)} equity vs. the range that bets like this — you are well ahead. Raise to build the pot (don’t let draws get a cheap card).`; }
      else if (eq > need + 0.03) { cls = 'call'; head = 'Call'; body = `You need ${pct(need, 0)} and have ≈${pct(eq, 0)}: calling is profitable (+${fmt(ev)} on average).${outs && outs.count >= 8 && board.length < 5 ? ' With ' + outs.count + ' outs a semi-bluff raise is also an option.' : ''}`; }
      else if (eq > need - 0.04) { cls = 'check'; head = 'Close decision'; body = `Needs ${pct(need, 0)}, you have ≈${pct(eq, 0)}. Position, implied odds and opponent type decide it. Against a tight player, lean fold; against a loose one, call.`; }
      else { cls = 'fold'; head = 'Fold'; body = `You need ${pct(need, 0)} equity but have ≈${pct(eq, 0)} vs. the range this bet represents. Calling loses about ${fmt(-ev)} on average.`; }
    } else {
      if (eq > 0.62) { cls = 'raise'; head = 'Bet for value'; body = `≈${pct(eq, 0)} equity${nOpp > 1 ? ' even multiway' : ''}. Bet roughly ½–¾ pot so worse hands can call.`; }
      else if (eq > 0.42) { cls = 'check'; head = 'Check / small bet'; body = `Medium-strength (≈${pct(eq, 0)}). Checking controls the pot; a small probe bet is fine heads-up in position.`; }
      else if (outs && outs.count >= 8 && board.length < 5) { cls = 'raise'; head = 'Semi-bluff or check'; body = `Weak now (≈${pct(eq, 0)}) but ${outs.count} outs. Betting can win right now or improve later.`; }
      else { cls = 'check'; head = 'Check'; body = `Low equity (≈${pct(eq, 0)}). Take the free card.`; }
    }
    ab.innerHTML = `<div class="card-b" style="padding:0;background:none;border:0"><div class="advice ${cls}"><b>${tg('coach', 'Coach')}: ${head}</b>${L(body)}<div class="mut" style="margin-top:6px">Heuristic guidance from simulated equity — a study aid, not a solver.</div></div></div>`;
    P.coach = Object.assign(P.coach || {}, { advice: head, cls });
  }

  /* ---------- decision grading ---------- */
  function grade(action, info) {
    const c = P.coach; if (!c || P.game.street === 'idle') return; P.peek = false;
    if (c.toCall > 0 && c.eq !== undefined) {
      let verdict = null;
      if (action.type === 'fold' && c.eq > c.need + 0.08) verdict = { bad: true, text: `Folded with ~${pct(c.eq, 0)} equity, needing only ${pct(c.need, 0)} (≈ +${fmt(Math.max(0, c.ev))} EV forfeited)` };
      else if (action.type === 'call' && c.eq < c.need - 0.08) verdict = { bad: true, text: `Called needing ${pct(c.need, 0)} with only ~${pct(c.eq, 0)} equity (≈ −${fmt(Math.max(0, -c.ev))} EV)` };
      else if (action.type === 'call' && c.eq > c.need + 0.03) verdict = { bad: false, text: `Good call: ${pct(c.eq, 0)} vs ${pct(c.need, 0)} needed` };
      else if (action.type === 'fold' && c.eq < c.need - 0.04) verdict = { bad: false, text: `Good fold: ${pct(c.eq, 0)} vs ${pct(c.need, 0)} needed` };
      if (verdict) { P.decisions.push(Object.assign({ hand: P.game.handNo, street: c.street }, verdict)); if (verdict.bad && P.level !== 'blind') PM.app && PM.app.toast('⚠ ' + verdict.text); }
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
  function logHand(result) {
    const h = hero(); if (!h) return; const r = result.results.find(x => x.seat === h);
    const mine = h.hole.slice(); const board = result.board.slice();
    const hw = result.awards.map(a => a.seat.isHuman ? 'You' : a.seat.name).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    const folded = h.folded; const net = r ? r.net : 0;
    P.hist.unshift({ no: result.handNo, mine, board, net, winners: hw, hand: result.awards[0] && result.awards[0].hand, folded, showdown: result.showdown, pot: result.awards.reduce((a, b) => a + b.amount, 0) });
    if (P.hist.length > 120) P.hist.pop();
    P.bank.push(h.stack); if (P.bank.length > 2000) P.bank.shift();
    // RNG audit
    (P.game.dealtThisHand || []).forEach(c => { P.audit.rank[c >> 2]++; P.audit.suit[c & 3]++; P.audit.n++; });
    renderLog();
  }
  function renderLog() {
    const box = $('#t-log'); if (!P.hist.length) { box.innerHTML = '<div class="card-b mut">Hands you play appear here.</div>'; return; }
    box.innerHTML = P.hist.map(x => `<div class="hline"><div class="hh"><span>#${x.no} · ${x.mine.map(cardTxt).join(' ')} ${x.board.length ? '│ ' + x.board.map(cardTxt).join(' ') : ''}</span><span class="net ${x.net > 0 ? 'pos' : x.net < 0 ? 'neg' : ''}">${x.net > 0 ? '+' : x.net < 0 ? '−' : ''}${fmt(Math.abs(x.net))}</span></div>
      <div>${x.folded ? 'You folded' : x.showdown ? 'Showdown' : 'No showdown'} · won by ${x.winners}${x.hand ? ' with ' + x.hand : ''} · pot ${fmt(x.pot)}</div></div>`).join('');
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
    const opps = g.seats.filter(s => !s.isHuman).map(s => { const t = s.stats; const hh = Math.max(1, t.hands); return `<tr><td>${s.name}</td><td>${t.hands}</td><td>${Math.round(100 * t.vpip / hh)}</td><td>${Math.round(100 * t.pfr / hh)}</td><td>${(t.bets / Math.max(1, t.calls)).toFixed(1)}</td><td>${fmt(s.stack)}</td></tr>`; }).join('');
    const bad = P.decisions.filter(d => d.bad).length, good = P.decisions.filter(d => !d.bad).length;
    box.innerHTML = `<div class="card-b"><h4>Session</h4><div class="statg">${stat(hands, 'hands')}${stat((net >= 0 ? '+' : '−') + fmt(Math.abs(net)), 'net')}${stat(hands ? (bbs / hands * 100).toFixed(0) : '0', tg('bb100', 'bb/100'))}
      ${stat(hands ? Math.round(100 * st.vpip / hands) + '%' : '–', tg('vpip', 'VPIP'))}${stat(hands ? Math.round(100 * st.pfr / hands) + '%' : '–', tg('pfr', 'PFR'))}${stat((st.bets / Math.max(1, st.calls)).toFixed(1), tg('af', 'aggr. factor'))}</div>
      <div style="margin-top:10px">${chart}</div><div class="mut">Your stack after each hand (dashed = buy-in). Target ranges for a solid 6-max player: VPIP 20–27%, PFR 15–21%.</div></div>
      <div class="card-b"><h4>Decision review <em>${good + bad ? Math.round(100 * good / (good + bad)) + '% sound' : ''}</em></h4>${P.decisions.length ? P.decisions.slice(-8).reverse().map(d => `<div class="hline"><span class="${d.bad ? 'bad' : 'good'}">${d.bad ? '✗' : '✓'}</span> #${d.hand} ${d.street}: ${d.text}</div>`).join('') : '<div class="mut">Facing a bet? Your calls and folds are graded against pot odds and the range estimate.</div>'}</div>
      <div class="card-b"><h4>Table ${tg('hud', 'HUD')}</h4><table class="opptbl"><tr><th>Player</th><th>Hands</th><th>${tg('vpip', 'VPIP')}</th><th>${tg('pfr', 'PFR')}</th><th>${tg('af', 'AF')}</th><th>Stack</th></tr>${opps}</table><div class="mut" style="margin-top:6px">What a tracking HUD would show online. Real casinos give you no such numbers — use them to practise reads.</div></div>
      <div class="card-b"><h4>Shuffle audit <em>${A.n} cards dealt</em></h4><table class="ptable"><tr><td>Rank distribution ${tg('chi2', 'χ²')} (12 df)</td><td>${pr === null ? 'collecting…' : 'p = ' + pr.toFixed(3)}</td></tr><tr><td>Suit distribution χ² (3 df)</td><td>${ps === null ? 'collecting…' : 'p = ' + ps.toFixed(3)}</td></tr></table>
      <div class="mut" style="margin-top:6px">Every card comes from a Fisher–Yates shuffle of all 52 cards driven by the browser’s cryptographic RNG (rejection-sampled, no modulo bias). A fair deck shows p-values scattered between 0 and 1; persistent values below 0.001 would signal a problem.</div></div>`;
  }

  PM.panel = { init, initTabs, refreshOdds, renderCards, logHand, renderStats, grade, state: P, setLevel(l) { P.level = l; P.peek = false; }, bust: () => { P.token++; } };
})(window);
