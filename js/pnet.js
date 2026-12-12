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
    return { hn: g.handNo, st: g.street, b: g.board.slice(), pot: g.pot, cb: g.currentBet, bb: g.bb, sb: g.sb, mr: g.minRaise, rp: g.raisesPreflop, pfa: g.preflopAggressor, btn: g.button, sbi: g.sbIdx, bbi: g.bbIdx,
      seats: g.seats.map(s => ({ id: s.id, n: s.id === 0 ? (myName() || 'Host') : s.name, pid: s.id === 0 ? null : (s._bot ? s._bot.persona.id : (s.persona && s.persona.id)), img: (s.persona && s.persona.img) || null, st: s.stack, bt: s.bet, tt: s.total, fd: !!s.folded, ai: !!s.allIn, out: !!s.out, so: !!s.sittingOut, la: s.lastAction || null, pos: s.position || '', rm: !!s.remote,
        h: (s.id === id || S.revealed.has(s.id)) && s.hole && s.hole.length ? s.hole.slice() : null, hnm: S.revealed.has(s.id) ? (s.handName || null) : null })) };
  }
  function send(p, o) { if (p.conn && p.conn.open) p.conn.send(o); }
  function onEvent(type, d) {
    if (S.role !== 'host') return; const g = game(); if (!g) return;
    if (type === 'hand_start') S.revealed.clear();
    if (type === 'showdown') d.live.forEach(s => S.revealed.add(s.id));
    const ev = { t: type };
    if (type === 'action') { ev.id = d.seat.id; const a = d.action; ev.a = { type: a.type, amount: a.amount, to: a.to, allIn: a.allIn, isBet: a.isBet, street: a.street, pot: a.pot, toCall: a.toCall, label: a.label }; }
    else if (type === 'turn') ev.id = d.seat.id;
    else if (type === 'street') { ev.cards = d.cards; ev.run = d.run; ev.runout = d.runout; ev.street = d.street; }
    else if (type === 'uncalled') { ev.id = d.seat.id; ev.amount = d.amount; }
    else if (type === 'uncontested') { ev.id = d.winner.id; ev.amount = d.amount; }
    else if (type === 'deal_hole') ev.order = d.order;
    else if (type === 'runout_start') ev.twice = d.twice;
    else if (type === 'run_two') ev.keep = d.keep;
    else if (type === 'award') ev.r = { sd: d.showdown, twice: d.twice, board: d.board, rake: d.rake, runBoards: d.runBoards, unc: d.uncalled ? { id: d.uncalled.seat.id, amount: d.uncalled.amount } : null, pots: (d.pots || []).map(p => ({ amount: p.amount, eligible: p.eligible.map(x => x.id) })), awards: d.awards.map(a => ({ id: a.seat.id, amt: a.amount, pot: a.pot, contested: a.contested, run: a.run })), res: d.results.map(r => ({ id: r.seat.id, net: r.net, start: r.start, end: r.end })) };
    else if (type === 'showdown') { ev.live = d.live.map(s => s.id); ev.run = d.run; }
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
    try { PM.UI.refreshSeat(s); } catch (e) { } S.dirty = true;   // the name updates now; the avatar is rebuilt before the next hand
  }
  /* called by the game loop before every hand: seats waiting friends, tops up busted friends, sits out the ones who are away */
  function beforeHand(g) {
    let ch = !!S.dirty; S.dirty = false; if (S.role !== 'host') return ch;
    Object.values(S.peers).forEach(p => {
      if (p.seatId != null) return;
      const cand = g.seats.filter(s => s.id !== 0 && !s.remote); if (!cand.length) { send(p, { t: 'full' }); delete S.peers[p.key]; return; }
      const seat = cand[cand.length - 1]; convert(g, seat, p); ch = true; send(p, { t: 'seat', id: seat.id, dealer: g.dealer && g.dealer.id }); toast(p.name + ' sat down at the table');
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
    conn.send({ t: 'hello', rejoin: !!old, name: myName() || 'the host', dealer: g.dealer && g.dealer.id });
    if (old) { conn.send({ t: 'seat', id: old.id, dealer: g.dealer && g.dealer.id }); send(p, { t: 's', ev: { t: 'sync' }, snap: snapFor(old.id) }); toast(name + ' is back at the table'); }
    else conn.send({ t: 'wait', msg: 'You are in. You will be dealt in at the start of the next hand.' });
    return p;
  }
  function hostMsg(p, m) {
    if (m.t === 'act' && p.seatId != null && S.pend[p.seatId] && m.a) S.pend[p.seatId].res({ type: String(m.a.type), to: +m.a.to });
    else if (m.t === 'bye') { p.leaving = true; try { p.conn.close(); } catch (e) { } }
  }
  function hostDrop(p) {
    if (S.peers[p.key] !== p) return; delete S.peers[p.key]; if (p.seatId != null && S.pend[p.seatId]) S.pend[p.seatId].res({ type: 'fold' });
    if (p.leaving && p.seatId != null) { release(p.seatId); toast(p.name + ' left: a bot took the seat'); return; }
    toast(p.name + ' dropped. Their seat is held for 5 minutes: they can rejoin.');
    if (p.seatId != null) { const id = p.seatId; setTimeout(() => { const g = game(), s = g && g.seats[id]; if (s && s.remote && s.rname === p.name && !peerBySeat(id)) { release(id); toast(p.name + ' did not come back: a bot took the seat'); } }, 300000); }
  }

  /* ================= guest ================= */
  /* The guest runs the real table: a quiet copy of the game (GG, with the guest rotated into seat 0) is kept in step with the host's snapshots,
     and the host's events are replayed through the normal screen code, so the guest sees the same table, effects, sounds, odds and coach. */
  const G = { conn: null, id: null, n: 0, T: null, q: Promise.resolve(), clock: 0, sig: '', lastInfo: {} };
  let GG = null;
  const idx = id => id == null || id < 0 ? -1 : (id - G.id + G.n) % G.n;
  const AI = () => PM.AI;
  function personaFor(x) {
    const base = x.pid && AI().byId[x.pid];
    if (x.pid && base && !x.rm) return Object.assign({}, base, { name: x.n });
    if (x.rm) return Object.assign({}, base || AI().ROSTER[0], { id: 'friend' + x.id, name: x.n, style: 'a friend at the table' });   // a person: no scripted bot banter
    return { id: 'host', name: x.n, img: null, av: { skin: '#e2b48c', hair: 'short', hc: '#2b1d12', acc: 'none', shirt: '#e6c36a' }, style: 'the host', loose: 1, tilt: 0, aggr: 1 };
  }
  function syncGame(sn, dealer) {
    const n = sn.seats.length, rot = i => sn.seats[(G.id + i) % n], sig = sn.seats.map(x => x.id + ':' + x.n + ':' + (x.pid || '') + ':' + (x.rm ? 1 : 0)).join('|');
    G.n = n; let fresh = false;
    if (!GG || GG.seats.length !== n || GG.bb !== sn.bb) {
      GG = new PM.Game({ sb: sn.sb, bb: sn.bb, seats: sn.seats.map((x, i) => { const r = rot(i); return i === 0 ? { name: 'You', isHuman: true, stack: r.st } : { name: r.n, persona: personaFor(r), face: r.pid || null, stack: r.st }; }), button: idx(sn.btn) });
      GG.handSeats = []; GG.dealerId = dealer; fresh = true; G.sig = sig;
    } else if (sig !== G.sig) { G.sig = sig; GG.seats.forEach((t, i) => { if (i === 0) return; const r = rot(i); t.name = r.n; t.persona = personaFor(r); t.face = r.pid || null; }); G.T && G.T.refresh(); }
    GG.handNo = sn.hn; GG.street = sn.st; GG.board = sn.b.slice(); GG.pot = sn.pot; GG.currentBet = sn.cb; GG.minRaise = sn.mr || sn.bb; GG.raisesPreflop = sn.rp || 0; GG.preflopAggressor = idx(sn.pfa); GG.button = idx(sn.btn); GG.sbIdx = idx(sn.sbi); GG.bbIdx = idx(sn.bbi); GG.straddleIdx = -1;
    sn.seats.forEach(x => { const t = GG.seats[idx(x.id)]; Object.assign(t, { stack: x.st, bet: x.bt, total: x.tt || 0, folded: x.fd, allIn: x.ai, out: x.out, sittingOut: x.so, lastAction: x.la, position: x.pos, hole: x.h ? x.h.slice() : [] }); if (x.hnm) { t.handName = x.hnm; t.shown = true; } else { t.handName = ''; t.shown = false; } });
    GG.handSeats = GG.seats.filter(x => !x.out);
    return fresh;
  }
  const seatOf = id => GG.seats[idx(id)];
  function toEngine(ev, sn) {
    switch (ev.t) {
      case 'hand_start': GG.log = []; G.lastInfo = {}; return { handNo: sn.hn, button: idx(sn.btn), sbIdx: idx(sn.sbi), bbIdx: idx(sn.bbi) };
      case 'blinds': return { sbIdx: idx(sn.sbi), bbIdx: idx(sn.bbi), straddleIdx: -1 };
      case 'deal_hole': return { order: ev.order.map(idx) };
      case 'street': return { street: ev.street || sn.st, cards: ev.cards, runout: ev.runout, run: ev.run };
      case 'turn': { const seat = seatOf(ev.id), info = GG.info(seat); G.lastInfo[seat.id] = info; return { seat, info }; }
      case 'action': { const seat = seatOf(ev.id), a = Object.assign({}, ev.a, { seat: seat.id }); GG.log.push(a); return { seat, action: a, info: G.lastInfo[seat.id] || GG.info(seat) }; }
      case 'uncalled': return { seat: seatOf(ev.id), amount: ev.amount };
      case 'uncontested': return { winner: seatOf(ev.id), amount: ev.amount };
      case 'showdown': return { live: ev.live.map(seatOf), run: ev.run };
      case 'runout_start': return { twice: ev.twice };
      case 'run_two': return { keep: ev.keep };
      case 'award': case 'hand_end': { const r = ev.r; return { uncalled: r.unc ? { seat: seatOf(r.unc.id), amount: r.unc.amount } : null, handNo: sn.hn, awards: r.awards.map(a => ({ seat: seatOf(a.id), amount: a.amt, pot: a.pot, contested: a.contested, run: a.run, hand: null })), showdown: r.sd, board: r.board, pots: (r.pots || []).map(p => ({ amount: p.amount, eligible: p.eligible.map(seatOf) })), rake: r.rake || 0, twice: r.twice, runBoards: r.runBoards || [], results: r.res.map(x => ({ seat: seatOf(x.id), net: x.net, start: x.start, end: x.end })) }; }
    }
    return {};
  }
  let lastAward = null;
  async function guestMsg(m) {
    switch (m.t) {
      case 'wait': toast(m.msg); break;
      case 'seat': G.id = m.id; G.dealer = m.dealer || G.dealer; toast('Seated. Good luck!'); sfx('chip', 3); break;
      case 'sync': case 's': {
        const sn = m.snap, ev = m.ev; if (G.id == null) break;
        const fresh = syncGame(sn, G.dealer);
        if (fresh || !G.T) G.T = PM.app.guestTable(GG, G.dealer);
        if (ev.t === 'sync') break;
        if (ev.t === 'hand_end') { if (lastAward) { const d = lastAward; lastAward = null; await G.T.event('hand_end', d); } break; }
        const d = toEngine(ev, sn); if (ev.t === 'award') lastAward = d;
        await G.T.event(ev.t, d);
        break;
      }
      case 'turn': {
        if (!G.T) break; const hero = GG.seats[0]; if (hero.folded || hero.out) break;
        const info = GG.info(hero); G.until = Date.now() + (m.secs || 75) * 1000; clock();
        const a = await G.T.act(info); stopClock(); if (G.conn) G.conn.send({ t: 'act', a }); break;
      }
      case 'bye': toast(m.why || 'The host closed the table.'); leaveGuest(); break;
      case 'full': toast('That table is full'); break;
    }
  }
  function clock() { stopClock(); let c = $('#pgClock'); if (!c) { c = el('div', ''); c.id = 'pgClock'; document.body.appendChild(c); } G.clock = setInterval(() => { const l = Math.max(0, Math.round((G.until - Date.now()) / 1000)); c.textContent = l + 's to act'; c.classList.toggle('low', l <= 15); }, 400); }
  function stopClock() { clearInterval(G.clock); const c = $('#pgClock'); if (c) c.remove(); }
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  function guestStart(conn, h) {
    S.role = 'guest'; wake(); G.conn = conn; G.id = null; G.T = null; G.dealer = h.dealer; GG = null; G.q = Promise.resolve();
    document.body.classList.add('pg-on'); const mo = $('#modal'); if (mo) mo.classList.add('hidden');
    toast((h.rejoin ? 'Welcome back' : 'Joined ' + (h.name || 'the host') + '\'s table') + '. You will be dealt in next hand.');
    conn.onmsg = m => { G.q = G.q.then(() => guestMsg(m)).catch(e => { if (root.console) console.error(e); }); };
    conn.onclose = () => { if (S.role !== 'guest' || G.conn !== conn) return; try { sessionStorage.setItem('pm.pnet.rejoin', '1'); } catch (e) { } leaveGuest(); };
  }
  function leaveGuest() { try { if (G.conn) { G.conn.onclose = null; G.conn.send({ t: 'bye' }); G.conn.close(); } } catch (e) { } G.conn = null; S.role = 'solo'; stopClock(); location.reload(); }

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
      $('#mCopy').onclick = () => copy(inv.code); $('#mGo').onclick = () => goC($('#mReply').value); $('#mScan').onclick = camBtn($('#mVid'), goC); $('#mBack').onclick = () => { if (!inv.conn.open) inv.conn.close(); home(); }; setTimeout(() => { const b = $('#mScan'); if (b) b.click(); }, 400);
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
      $('#mGo').onclick = () => goJ($('#mCodeIn').value); $('#mScan').onclick = camBtn($('#mVid'), goJ); $('#mBack').onclick = home; setTimeout(() => { const b = $('#mScan'); if (b) b.click(); }, 400);
    };
    if (start === 'join') join(); else home();
  }

  PM.pnet = { ui, onEvent, beforeHand, onNewGame, act, release, get role() { return S.role; }, state: S };
  const b = $('#bMulti'); if (b) b.onclick = () => ui();
  try { if (sessionStorage.getItem('pm.pnet.rejoin')) { sessionStorage.removeItem('pm.pnet.rejoin'); setTimeout(() => { toast('Connection lost: join again with the same name to get your seat back.'); ui('join'); }, 700); } } catch (e) { }
})(window);
