/* PokerMania: play poker together on nearby phones (no server).
   One phone is the host: it runs the real game, and friends take the bots' seats. Guests get a light table view with only their own cards.
   The connection is a WebRTC data channel set up by swapping two short codes (QR or text), see blackjack/js/net.js. */
(function (root) {
  'use strict';
  const PM = root.PM, $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const fmt = n => '$' + Math.round(n).toLocaleString('en-US'), sleep = ms => new Promise(r => setTimeout(r, ms));
  const sfx = (n, a) => { try { PM.sfx[n] && PM.sfx[n](a); } catch (e) { } };
  const NET = () => root.BJ && root.BJ.net;
  const clean = s => String(s || '').replace(/[<>&"']/g, '').trim().slice(0, 12);
  const KEY = 'pm.pnet.name';
  const S = { role: 'solo', peers: {}, seq: 0, revealed: new Set(), pend: {}, wl: null };
  const game = () => PM.app && PM.app.game();
  const peerBySeat = id => Object.values(S.peers).find(p => p.seatId === id);
  const myName = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  const setName = n => { try { localStorage.setItem(KEY, clean(n)); } catch (e) { } };
  const toast = m => { try { PM.app.toast(m); } catch (e) { } };

  /* keep the screen awake while playing together */
  async function wake() { try { if (S.role !== 'solo' && !S.wl && navigator.wakeLock) { S.wl = await navigator.wakeLock.request('screen'); S.wl.addEventListener('release', () => { S.wl = null; }); } else if (S.role === 'solo' && S.wl) { S.wl.release(); S.wl = null; } } catch (e) { S.wl = null; } }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible' || S.role === 'solo') return; wake(); if (S.role === 'guest' && G.conn) G.conn.send({ t: 'back' }); Object.values(S.peers).forEach(p => p.conn.send({ t: 'back' })); });

  /* ================= host ================= */
  const slim = i => ({ toCall: i.toCall, canRaise: i.canRaise, minTo: i.minTo, maxTo: i.maxTo, currentBet: i.currentBet, pot: i.pot, callPot: i.callPot, stack: i.stack, bet: i.bet, bb: i.bb, street: i.street, limpers: i.limpers || 0 });
  function snapFor(id) {
    const g = game(); if (!g) return null;
    return { hn: g.handNo, st: g.street, b: g.board.slice(), pot: g.pot, cb: g.currentBet, bb: g.bb, sb: g.sb, btn: g.button, sbi: g.sbIdx, bbi: g.bbIdx,
      seats: g.seats.map(s => ({ id: s.id, n: s.id === 0 ? (myName() || 'Host') : s.name, img: (s.persona && s.persona.img) || null, st: s.stack, bt: s.bet, fd: !!s.folded, ai: !!s.allIn, out: !!s.out, so: !!s.sittingOut, la: s.lastAction || null, pos: s.position || '', rm: !!s.remote,
        h: (s.id === id || S.revealed.has(s.id)) && s.hole && s.hole.length ? s.hole.slice() : null, hnm: S.revealed.has(s.id) ? (s.handName || null) : null })) };
  }
  function send(p, o) { if (p.conn && p.conn.open) p.conn.send(o); }
  function onEvent(type, d) {
    if (S.role !== 'host') return; const g = game(); if (!g) return;
    if (type === 'hand_start') S.revealed.clear();
    if (type === 'showdown') d.live.forEach(s => S.revealed.add(s.id));
    const ev = { t: type };
    if (type === 'action') { ev.id = d.seat.id; const a = d.action; ev.a = { type: a.type, amount: a.amount, to: a.to, allIn: a.allIn, isBet: a.isBet }; }
    else if (type === 'turn') ev.id = d.seat.id;
    else if (type === 'street') { ev.cards = d.cards; ev.run = d.run; }
    else if (type === 'uncalled') { ev.id = d.seat.id; ev.amount = d.amount; }
    else if (type === 'award') ev.r = { sd: d.showdown, twice: d.twice, board: d.board, awards: d.awards.map(a => ({ id: a.seat.id, amt: a.amount, hand: S.revealed.has(a.seat.id) ? (a.seat.handName || null) : null })), res: d.results.map(r => ({ id: r.seat.id, net: r.net })) };
    else if (type === 'showdown') ev.live = d.live.map(s => s.id);
    Object.values(S.peers).forEach(p => { if (p.seatId != null) send(p, { t: 's', ev, snap: snapFor(p.seatId) }); });
  }
  function convert(g, seat, p) {
    seat._bot = { name: seat.name, persona: seat.persona, face: seat.face };
    seat.remote = true; seat.rname = p.name; seat.name = p.name; seat.persona = Object.assign({}, seat.persona, { name: p.name, style: 'a friend at the table' });
    seat.stack = (g.seats[0] && g.seats[0].stack0) || g.bb * 100; seat.stats && (seat.stats.net = 0); p.seatId = seat.id;
  }
  function release(id) {
    const g = game(); const s = g && g.seats[id]; if (!s || !s.remote) return; const p = peerBySeat(id); if (p) { send(p, { t: 'bye', why: 'The host replaced your seat with a bot.' }); delete S.peers[p.key]; try { p.conn.onclose = null; p.conn.close(); } catch (e) { } }
    if (s._bot) { s.name = s._bot.name; s.persona = s._bot.persona; s.face = s._bot.face; } s.remote = false; s.sittingOut = false; delete s.rname; delete s._bot;
    if (S.pend[id]) S.pend[id].res({ type: 'fold' }); if (!Object.keys(S.peers).length && !g.seats.some(x => x.remote)) { S.role = 'solo'; wake(); }
    try { PM.UI && PM.UI.init(g); } catch (e) { }
  }
  /* called by the game loop before every hand: seats waiting friends, tops up busted friends, sits out the ones who are away */
  function beforeHand(g) {
    if (S.role !== 'host') return false; let ch = false;
    Object.values(S.peers).forEach(p => {
      if (p.seatId != null) return;
      const cand = g.seats.filter(s => s.id !== 0 && !s.remote); if (!cand.length) { send(p, { t: 'full' }); delete S.peers[p.key]; return; }
      const seat = cand[cand.length - 1]; convert(g, seat, p); ch = true; send(p, { t: 'seat', id: seat.id, stack0: seat.stack }); toast(p.name + ' sat down at the table');
    });
    g.seats.forEach(s => {
      if (!s.remote) return; const p = peerBySeat(s.id), live = p && p.conn.open && !p.away;
      if (s.stack < g.bb) { s.stack = (g.seats[0] && g.seats[0].stack0) || g.bb * 100; ch = true; toast(s.name + ' rebuys'); }
      const was = !!s.sittingOut; s.sittingOut = !live; if (was !== s.sittingOut) ch = true;
    });
    return ch;
  }
  function onNewGame() {   // the host started a fresh session: friends wait for a seat again
    if (S.role !== 'host') return; Object.values(S.peers).forEach(p => { p.seatId = null; send(p, { t: 'wait', msg: 'The host started a new game. You will be dealt in next hand.' }); });
  }
  function act(seat, info) {
    const p = peerBySeat(seat.id); if (!p || p.away || !p.conn.open) return Promise.resolve({ type: 'fold' });
    return new Promise(res => {
      const done = a => { clearTimeout(t); delete S.pend[seat.id]; res(a); };
      const t = setTimeout(() => done({ type: 'fold' }), 75000); S.pend[seat.id] = { res: done };
      send(p, { t: 'turn', info: slim(info), secs: 75 });
    });
  }
  function hostJoin(conn, m) {
    const g = game(), name = clean(m.name) || 'Guest';
    if (!g) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return null; }
    const old = g.seats.find(s => s.remote && s.rname === name && !peerBySeat(s.id));
    if (!old && (g.seats.filter(s => s.remote).length + Object.values(S.peers).filter(p => p.seatId == null).length >= Math.min(3, g.seats.length - 1))) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return null; }
    const p = { key: ++S.seq, conn, name, seatId: old ? old.id : null, away: false }; S.peers[p.key] = p; S.role = 'host'; wake();
    conn.onmsg = x => hostMsg(p, x); conn.onclose = () => hostDrop(p); conn.onaway = a => { p.away = a; if (a && p.seatId != null && S.pend[p.seatId]) S.pend[p.seatId].res({ type: 'fold' }); toast(name + (a ? ' stepped away' : ' is back')); };
    conn.send({ t: 'hello', rejoin: !!old, name: g.seats[0] && g.seats[0].name });
    if (old) { conn.send({ t: 'seat', id: old.id, stack0: old.stack }); send(p, { t: 's', ev: { t: 'sync' }, snap: snapFor(old.id) }); toast(name + ' is back at the table'); }
    else conn.send({ t: 'wait', msg: 'You are in. You will be dealt in at the start of the next hand.' });
    return p;
  }
  function hostMsg(p, m) {
    if (m.t === 'act' && p.seatId != null && S.pend[p.seatId] && m.a) S.pend[p.seatId].res({ type: String(m.a.type), to: +m.a.to });
    else if (m.t === 'bye') { try { p.conn.close(); } catch (e) { } }
  }
  function hostDrop(p) {
    if (S.peers[p.key] !== p) return; delete S.peers[p.key]; if (p.seatId != null && S.pend[p.seatId]) S.pend[p.seatId].res({ type: 'fold' });
    toast(p.name + ' dropped. Their seat is held: they can rejoin.');
  }

  /* ================= guest ================= */
  const G = { conn: null, id: null, snap: null, turn: null, until: 0, q: Promise.resolve(), msg: '', result: null, net: 0, stack0: 0, bar: null, prevB: 0, prevH: '', tick: 0, lastHand: -1 };
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  function ensureView() {
    let v = $('#pg'); if (v) return v;
    v = el('div', ''); v.id = 'pg';
    v.innerHTML = `<div class="pg-top"><button id="pgLeave" aria-label="Leave the table">⌂</button><b id="pgHand">Waiting…</b><span id="pgStk"></span></div>
      <div class="pg-opps" id="pgOpps"></div><div class="pg-mid"><div class="pg-pot" id="pgPot"></div><div class="pg-board" id="pgBoard"></div><div class="pg-msg" id="pgMsg"></div></div>
      <div class="pg-me" id="pgMe"></div><div class="pg-bar hidden" id="pgBar"></div><div class="pg-res hidden" id="pgRes"></div>`;
    document.body.appendChild(v); $('#pgLeave').onclick = () => { if (confirm('Leave the table?')) leaveGuest(); }; return v;
  }
  function cardsRow(cs, cls) { const d = el('div', 'pg-cards ' + (cls || '')); cs.forEach(c => { d.appendChild(PM.gfx.cardEl(c, true)); }); return d; }
  function backs(n) { const d = el('div', 'pg-cards sm'); for (let i = 0; i < n; i++) d.appendChild(PM.gfx.cardEl(undefined, false)); return d; }
  function render() {
    ensureView(); const sn = G.snap; if (!sn) { $('#pgMsg').textContent = G.msg || 'Connecting…'; return; }
    const me = sn.seats[G.id]; if (!me) return;
    $('#pgHand').textContent = 'Hand #' + sn.hn + ' · ' + fmt(sn.sb) + '/' + fmt(sn.bb); $('#pgStk').innerHTML = fmt(me.st) + (G.net ? ` <small class="${G.net >= 0 ? 'pos' : 'neg'}">${G.net >= 0 ? '+' : '−'}${fmt(Math.abs(G.net))}</small>` : '');
    const n = sn.seats.length, order = []; for (let k = 1; k < n; k++) order.push(sn.seats[(G.id + k) % n]);
    const op = $('#pgOpps'); op.textContent = ''; const inHand = s => !s.fd && !s.out && !s.so;
    order.forEach(s => {
      const d = el('div', 'pg-opp' + (s.fd || s.out || s.so ? ' dim' : '') + (G.turnId === s.id ? ' turn' : '') + (s.rm ? ' friend' : ''));
      const av = el('div', 'pg-av'); if (s.img) { const im = new Image(); im.src = s.img; im.alt = ''; av.appendChild(im); } else av.textContent = (s.n || '?').charAt(0).toUpperCase(); d.appendChild(av);
      d.appendChild(el('b', '', s.n)); d.appendChild(el('span', 'st', s.so ? 'sitting out' : fmt(s.st)));
      if (s.h) d.appendChild(cardsRow(s.h, 'sm')); else if (inHand(s) && sn.st !== 'idle' && sn.hn > 0) d.appendChild(backs(2));
      if (s.hnm) d.appendChild(el('span', 'hn', s.hnm.replace(/^an? /, '')));
      const tag = s.fd ? 'folded' : s.ai ? 'ALL-IN' : s.la || ''; if (tag && !s.so) d.appendChild(el('span', 'la ' + (s.ai ? 'ai' : ''), tag));
      if (s.bt) d.appendChild(el('span', 'bt', fmt(s.bt)));
      if (s.id === sn.btn) d.appendChild(el('i', 'dbtn', 'D'));
      op.appendChild(d);
    });
    $('#pgPot').innerHTML = sn.pot ? 'Pot <b>' + fmt(sn.pot) + '</b>' : '';
    const bd = $('#pgBoard'); if (bd.children.length !== sn.b.length || sn.b.some((c, i) => +bd.children[i].dataset.c !== c)) { bd.textContent = ''; sn.b.forEach((c, i) => { const k = PM.gfx.cardEl(c, true); if (i >= G.prevB) k.classList.add('dealt'); bd.appendChild(k); }); }
    G.prevB = sn.b.length;
    const mm = $('#pgMe'); const hasH = !!me.h, hk = me.h ? me.h.join(',') + (me.fd ? 'f' : '') : '';
    if (G.prevH !== hk + '|' + sn.hn) { mm.textContent = ''; G.prevH = hk + '|' + sn.hn; mm.appendChild(el('div', 'pg-nm', 'You · ' + (me.pos || ''))); if (hasH) { const r = cardsRow(me.h, 'big' + (me.fd ? ' folded' : '')); mm.appendChild(r); } const bt = el('div', 'pg-mb'); bt.id = 'pgMb'; mm.appendChild(bt); }
    const mb = $('#pgMb'); if (mb) mb.innerHTML = (me.so ? 'You are sitting out this hand' : me.fd ? 'Folded' : me.ai ? '<b class="ai">ALL-IN</b>' : '') + (me.bt ? ` · in for ${fmt(me.bt)}` : '');
    $('#pgMsg').textContent = G.msg || '';
    renderBar();
  }
  function renderBar() {
    const bar = $('#pgBar'), t = G.turn; if (!t) { bar.classList.add('hidden'); bar.dataset.k = ''; return; }
    bar.classList.remove('hidden'); const k = JSON.stringify(t); if (bar.dataset.k === k) return; bar.dataset.k = k; bar.innerHTML = '';
    const toCall = t.toCall, pot = t.pot, lo = t.minTo, hi = t.maxTo; let cur = lo; const potTo = f => t.currentBet + f * (pot + toCall);
    const clampTo = v => Math.max(lo, Math.min(hi, Math.round(v / (t.bb >= 25 ? 5 : 1)) * (t.bb >= 25 ? 5 : 1)));
    const info = el('div', 'pg-info', `Pot <b>${fmt(t.callPot || pot)}</b> · ${toCall > 0 ? 'To call <b>' + fmt(toCall) + '</b>' : 'Check is free'} · <span id="pgSecs"></span>`); bar.appendChild(info);
    const row = el('div', 'pg-row');
    const fold = el('button', 'pgb fold', 'Fold'); fold.style.display = toCall === 0 ? 'none' : ''; fold.onclick = () => go({ type: 'fold' });
    const call = el('button', 'pgb call', toCall === 0 ? 'Check' : (toCall >= t.stack ? 'Call all-in ' : 'Call ') + (toCall ? fmt(toCall) : '')); call.onclick = () => go({ type: toCall ? 'call' : 'check' });
    row.appendChild(fold); row.appendChild(call);
    if (t.canRaise) {
      const rb = el('button', 'pgb raise', ''); const lab = () => { rb.innerHTML = cur >= hi ? 'All-in ' + fmt(cur) : (t.currentBet === 0 ? 'Bet ' : 'Raise to ') + fmt(cur); };
      const sl = el('input'); sl.type = 'range'; sl.min = 0; sl.max = 100; sl.value = 0; const set = v => { cur = clampTo(v); sl.value = hi > lo ? Math.round((cur - lo) / (hi - lo) * 100) : 100; lab(); };
      sl.oninput = () => set(lo + (hi - lo) * sl.value / 100); rb.onclick = () => go({ type: 'raise', to: cur });
      const pre = el('div', 'pg-pre'); [['Min', lo], ['½ pot', potTo(.5)], ['¾ pot', potTo(.75)], ['Pot', potTo(1)], ['All-in', hi]].forEach(([n, v]) => { const b = el('button', 'pgp', n); b.onclick = () => set(v); pre.appendChild(b); });
      row.appendChild(rb); bar.appendChild(pre); bar.appendChild(sl); set(t.currentBet === 0 ? potTo(.6) : potTo(.6));
    }
    bar.appendChild(row);
  }
  function go(a) { if (!G.turn) return; G.turn = null; clearInterval(G.tick); G.conn.send({ t: 'act', a }); sfx(a.type === 'fold' ? 'fold' : a.type === 'check' ? 'check' : 'chip', 3); render(); }
  function secs() { clearInterval(G.tick); G.tick = setInterval(() => { const s = $('#pgSecs'); if (!G.turn) { clearInterval(G.tick); return; } const l = Math.max(0, Math.round((G.until - Date.now()) / 1000)); if (s) s.textContent = l + 's'; }, 500); }
  function showResult(r) {
    const me = r.res.find(x => x.id === G.id), nm = id => G.snap.seats[id] ? (id === G.id ? 'You' : G.snap.seats[id].n) : '?';
    const by = {}; r.awards.forEach(a => { by[a.id] = by[a.id] || { amt: 0, hand: a.hand }; by[a.id].amt += a.amt; });
    const parts = Object.keys(by).map(id => `${nm(+id)} ${+id === G.id ? 'win' : 'wins'} <b>${fmt(by[id].amt)}</b>${by[id].hand ? ' <small>' + by[id].hand.replace(/^an? /, '') + '</small>' : ''}`);
    if (me) { G.net += me.net; if (me.net > 0) { sfx('win'); sfx('potpush', 10); } else if (me.net < 0 && r.sd) sfx('lose'); }
    const box = $('#pgRes'); box.className = 'pg-res' + (me && me.net > 0 ? ' win' : me && me.net < 0 ? ' lose' : ''); box.innerHTML = `<div>${parts.join('<br>')}</div><small>${me ? (me.net > 0 ? 'You are up ' + fmt(me.net) : me.net < 0 ? 'You lose ' + fmt(-me.net) : 'You broke even') : ''} · waiting for the next hand</small>`;
  }
  async function guestMsg(m) {
    switch (m.t) {
      case 'wait': G.msg = m.msg; render(); break;
      case 'seat': G.id = m.id; G.stack0 = m.stack0; G.msg = 'Seated. Good luck!'; G.turn = null; render(); sfx('chip', 3); break;
      case 's': {
        const ev = m.ev; G.snap = m.snap; if (ev.t === 'hand_start') { $('#pgRes').classList.add('hidden'); G.msg = ''; G.prevH = ''; G.turn = null; G.turnId = null; }
        if (ev.t === 'turn') G.turnId = ev.id; else if (ev.t === 'action') G.turnId = null;
        if (ev.t === 'deal_hole') { sfx('deal'); G.prevH = ''; } else if (ev.t === 'street') { sfx('deal'); await sleep(250); } else if (ev.t === 'action') { const a = ev.a; sfx(a.type === 'fold' ? 'fold' : a.type === 'check' ? 'check' : a.allIn ? 'allin' : 'chip', 3); } else if (ev.t === 'showdown') sfx('reveal');
        if (ev.t === 'turn' && ev.id === G.id) { G.msg = 'Your turn'; } else if (ev.t !== 'sync' && ev.t !== 'award' && ev.t !== 'hand_end') G.msg = G.msg === 'Your turn' ? '' : G.msg;
        if (ev.t === 'award') { render(); showResult(ev.r); G.msg = ''; } else render(); if (ev.t === 'action') await sleep(260); break;
      }
      case 'turn': G.turn = m.info; G.until = Date.now() + (m.secs || 60) * 1000; G.msg = 'Your turn'; sfx('turn'); secs(); render(); try { navigator.vibrate && navigator.vibrate(30); } catch (e) { } break;
      case 'bye': toast(m.why || 'The host closed the table.'); leaveGuest(); break;
      case 'full': toast('That table is full'); break;
    }
  }
  function guestStart(conn, h) {
    S.role = 'guest'; wake(); G.conn = conn; G.id = null; G.snap = null; G.turn = null; G.net = 0; G.q = Promise.resolve(); G.msg = (h.rejoin ? 'Welcome back' : 'Joined ' + (h.name || 'the host') + '\'s table') + '. Waiting for the next hand…';
    try { PM.app.stopLocal && PM.app.stopLocal(); } catch (e) { }
    document.body.classList.add('pg-on'); const mo = $('#modal'); if (mo) mo.classList.add('hidden'); ensureView(); $('#pgRes').classList.add('hidden'); render();
    conn.onmsg = m => { G.q = G.q.then(() => guestMsg(m)).catch(e => { if (root.console) console.error(e); }); };
    conn.onclose = () => { if (S.role !== 'guest' || G.conn !== conn) return; const nm = myName(); leaveGuest(true); toast('Connection lost: tap 👥 > Join a table to rejoin (same name = same seat).'); ui('join'); };
  }
  function leaveGuest(keep) { try { if (G.conn) { G.conn.onclose = null; G.conn.send({ t: 'bye' }); G.conn.close(); } } catch (e) { } G.conn = null; S.role = 'solo'; wake(); document.body.classList.remove('pg-on'); const v = $('#pg'); if (v) v.remove(); if (!keep) location.reload(); }

  /* ================= invite / join screens ================= */
  function copy(t) { try { navigator.clipboard.writeText(t); toast('Code copied'); } catch (e) { toast('Press and hold the code to copy it'); } }
  function ui(start) {
    const N = NET(), m = $('#modal'), s = $('#sheet'); m.classList.remove('hidden'); const close = () => { N && N.stopScan(); m.classList.add('hidden'); if (!game() && S.role !== 'guest' && PM.app && PM.app.welcome) PM.app.welcome(); };
    if (!N || !N.supported) { s.innerHTML = '<h2>Play <em>together</em></h2><p class="lead">This browser cannot make direct phone-to-phone connections. Try Safari or Chrome.</p><button class="go" id="mDone">OK</button>'; $('#mDone').onclick = close; return; }
    const nameIn = () => { const i = $('#mName'); if (i) setName(i.value); return myName(); };
    const home = () => {
      N.stopScan(); const g = game(), rows = g ? g.seats.filter(x => x.remote).map(x => { const p = peerBySeat(x.id); return `<li>${x.name} <small>${p ? (p.away ? 'away' : 'connected') : 'dropped: seat held'}</small> <button class="lnk" data-r="${x.id}">replace with bot</button></li>`; }).join('') : '';
      const guest = S.role === 'guest';
      if (guest) { s.innerHTML = '<h2>At a friend\'s <em>table</em></h2><p class="lead">You are connected. The host deals each hand.</p><button class="go" id="mLeave">Leave the table</button><button class="small-btn" id="mDone" style="width:100%;margin-top:8px">Back to the game</button>'; $('#mLeave').onclick = () => { close(); leaveGuest(); }; $('#mDone').onclick = close; return; }
      s.innerHTML = `<h2>Play <em>together</em></h2><p class="lead">Play poker at one table from separate phones, with no account or server. Everyone should be on the same Wi-Fi. The host's phone runs the game; up to three friends sit in the bots' seats and see only their own cards.</p>
        <label class="nm">Your name <input id="mName" maxlength="12" value="${myName()}" placeholder="Name" autocomplete="off"></label>${rows ? `<ul class="who">${rows}</ul>` : ''}
        <div class="row2"><button class="go" id="mHost" ${g ? '' : 'disabled'}>${rows ? 'Invite another' : 'Host this table'}</button><button class="small-btn" id="mJoin">Join a friend</button></div>${g ? '' : '<div class="mut" style="font-size:12px;margin:4px 0">To host, start a game first, then tap 👥.</div>'}
        <button class="small-btn" id="mDone" style="width:100%;margin-top:10px">Close</button>`;
      $('#mDone').onclick = () => { nameIn(); close(); }; $('#mHost').onclick = () => { nameIn(); host(); }; $('#mJoin').onclick = () => { nameIn(); join(); };
      $$('[data-r]', s).forEach(b => b.onclick = () => { release(+b.dataset.r); home(); });
    };
    const camBtn = (vid, on) => async () => { try { await N.scan(vid, c => { vid.hidden = true; on(c); }); vid.hidden = false; } catch (e) { toast('Camera not available: paste the code instead'); } };
    const host = async () => {
      s.innerHTML = '<h2>Invite a <em>friend</em></h2><p class="lead">Setting up a secure connection…</p><button class="small-btn" id="mBack" style="width:100%">Back</button>'; $('#mBack').onclick = home;
      let inv; try { inv = await N.invite(); } catch (e) { s.innerHTML = '<h2>Oops</h2><p class="lead">Could not start a connection on this device.</p><button class="small-btn" id="mBack" style="width:100%">Back</button>'; $('#mBack').onclick = home; return; }
      s.innerHTML = `<h2>Invite a <em>friend</em></h2><p class="lead"><b>1.</b> On their phone: open PokerMania, tap 👥 (or "Play together" on the first screen), then <b>Join a friend</b>, and scan this code or paste it.</p>
        <div class="qr">${N.qrSvg(inv.code)}</div><textarea readonly id="mCode" rows="3">${inv.code}</textarea><button class="lnk" id="mCopy">Copy code</button>
        <p class="lead"><b>2.</b> Their phone then shows a reply code. Scan it here or paste it:</p><video id="mVid" class="scan" hidden playsinline muted></video>
        <div class="row2"><button class="small-btn" id="mScan">Scan reply</button><button class="go" id="mGo">Connect</button></div><textarea id="mReply" rows="2" placeholder="Paste their reply code"></textarea><div class="mut" style="font-size:12px" id="mStat"></div>
        <button class="small-btn" id="mBack" style="width:100%;margin-top:8px">Back</button>`;
      const stat = t => { $('#mStat').textContent = t; };
      inv.conn.onmsg = x => { if (x.t === 'join') { const p = hostJoin(inv.conn, x); if (p) { close(); sfx('chip', 3); } } };
      const goC = async code => { try { stat('Connecting…'); await inv.accept(code); setTimeout(() => { if (!inv.conn.open) stat('Still trying. Both phones need to be on the same Wi-Fi.'); }, 9000); } catch (e) { stat(e.message || 'That code did not work.'); } };
      $('#mCopy').onclick = () => copy(inv.code); $('#mGo').onclick = () => goC($('#mReply').value); $('#mScan').onclick = camBtn($('#mVid'), goC); $('#mBack').onclick = () => { if (!inv.conn.open) inv.conn.close(); home(); };
    };
    const join = () => {
      s.innerHTML = `<h2>Join a <em>friend</em></h2><p class="lead"><b>1.</b> Scan the host's code (Host this table, then the code on their screen), or paste it:</p><video id="mVid" class="scan" hidden playsinline muted></video>
        <label class="nm">Your name <input id="mName2" maxlength="12" value="${myName()}" placeholder="Name" autocomplete="off"></label>
        <div class="row2"><button class="small-btn" id="mScan">Scan code</button><button class="go" id="mGo">Continue</button></div><textarea id="mCodeIn" rows="2" placeholder="Paste the table code"></textarea><div class="mut" style="font-size:12px" id="mStat"></div>
        <button class="small-btn" id="mBack" style="width:100%;margin-top:8px">Back</button>`;
      const stat = t => { $('#mStat').textContent = t; };
      const goJ = async code => {
        try {
          setName($('#mName2').value); stat('Making a reply code…'); N.stopScan(); const j = await N.join(code);
          s.innerHTML = `<h2>Join a <em>friend</em></h2><p class="lead"><b>2.</b> Let the host scan this reply code (or send it to them to paste):</p><div class="qr">${N.qrSvg(j.reply)}</div><textarea readonly id="mCode" rows="2">${j.reply}</textarea><button class="lnk" id="mCopy">Copy code</button><div class="mut" style="font-size:12px" id="mStat">Waiting for the host…</div><button class="small-btn" id="mBack" style="width:100%;margin-top:8px">Cancel</button>`;
          $('#mCopy').onclick = () => copy(j.reply); $('#mBack').onclick = () => { try { j.pc.close(); } catch (e) { } home(); };
          const conn = await j.ready; let sent = false; const sendJ = () => { if (sent) return; sent = true; conn.send({ t: 'join', name: myName() || 'Guest' }); };
          conn.onmsg = x => { if (x.t === 'hello') { guestStart(conn, x); close(); } else if (x.t === 'full') { toast('That table is full'); conn.close(); home(); } };
          conn.onopen = sendJ; if (conn.open) sendJ();
        } catch (e) { stat(e.message || 'That code did not work.'); }
      };
      $('#mGo').onclick = () => goJ($('#mCodeIn').value); $('#mScan').onclick = camBtn($('#mVid'), goJ); $('#mBack').onclick = home;
    };
    if (start === 'join') join(); else home();
  }

  PM.pnet = { ui, onEvent, beforeHand, onNewGame, act, release, get role() { return S.role; }, state: S };
  const b = $('#bMulti'); if (b) b.onclick = () => ui();
})(window);
