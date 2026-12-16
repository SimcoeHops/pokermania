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
  const KEY = 'pm.pnet.name', PROTO = 2;   // bump when the host <-> guest messages change shape
  const safe = s => String(s == null ? '' : s).replace(/[<>&"'`]/g, '').slice(0, 16);
  const S = { role: 'solo', peers: {}, seq: 0, turnSeq: 0, revealed: new Set(), pend: {}, wl: null };
  const game = () => PM.app && PM.app.game();
  const peerBySeat = id => Object.values(S.peers).find(p => p.seatId === id);
  const myName = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  const setName = n => { try { localStorage.setItem(KEY, clean(n)); } catch (e) { } };
  const toast = m => { try { PM.app.toast(m); } catch (e) { } };

  /* keep the screen awake while playing together */
  async function wake() { try { if (S.role !== 'solo' && !S.wl && navigator.wakeLock) { S.wl = await navigator.wakeLock.request('screen'); S.wl.addEventListener('release', () => { S.wl = null; }); } else if (S.role === 'solo' && S.wl) { S.wl.release(); S.wl = null; } } catch (e) { S.wl = null; } }
  document.addEventListener('visibilitychange', () => {
    if (S.role === 'host' && document.visibilityState !== 'visible') Object.values(S.peers).forEach(p => p.conn.send({ t: 'hold', on: true }));   // best effort: the phone may be frozen a moment later
    if (document.visibilityState !== 'visible' || S.role === 'solo') return; wake();
    if (S.role === 'host') { Object.values(S.peers).forEach(p => p.conn.send({ t: 'hold', on: false })); Object.keys(S.pend).forEach(id => { const pr = peerBySeat(+id), q = S.pend[id]; if (pr && q.left) send(pr, { t: 'turn_left', secs: Math.ceil(q.left() / 1000) }); }); } if (S.role === 'guest' && G.conn) G.conn.send({ t: 'back' }); Object.values(S.peers).forEach(p => p.conn.send({ t: 'back' })); });

  /* ================= host ================= */
  const slim = i => ({ toCall: i.toCall, canRaise: i.canRaise, minTo: i.minTo, maxTo: i.maxTo, currentBet: i.currentBet, pot: i.pot, callPot: i.callPot, stack: i.stack, bet: i.bet, bb: i.bb, street: i.street, limpers: i.limpers || 0 });
  function snapFor(id) {
    const g = game(); if (!g) return null;
    const lk = PM.app && PM.app.look ? PM.app.look() : {};
    return { dl: g.dealer && g.dealer.id, th: lk.th, ts: lk.ts, hn: g.handNo, st: g.street, b: g.board.slice(), pot: g.pot, cb: g.currentBet, bb: g.bb, sb: g.sb, mr: g.minRaise, rp: g.raisesPreflop, pfa: g.preflopAggressor, btn: g.button, sbi: g.sbIdx, bbi: g.bbIdx,
      seats: g.seats.map(s => ({ id: s.id, n: s.id === 0 ? (myName() || 'Host') : s.name, pid: s.id === 0 ? null : (s._bot ? s._bot.persona.id : (s.persona && s.persona.id)), img: (s.persona && s.persona.img) || null, hi: s.id === 0 ? (PM.me.hero() || null) : (s.remote && s.hero) || null, st: s.stack, bt: s.bet, tt: s.total, fd: !!s.folded, ai: !!s.allIn, out: !!s.out, so: !!s.sittingOut, la: s.lastAction || null, pos: s.position || '', rm: !!s.remote,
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
  /* the host's 12-hand session just ended: every seated friend gets the standings, ranked, with themselves marked */
  function sessionEnd(rows) {
    const g = game(); if (S.role !== 'host' || !g || !rows) return;
    Object.values(S.peers).forEach(p => {
      if (p.seatId == null || !p.conn || !p.conn.open) return; const me = 'friend:' + ((g.seats[p.seatId] || {}).rname || '');
      send(p, { t: 'fin', rows: rows.map(r => ({ name: r.key === 'hero' ? (myName() || 'Host') : r.name, img: r.key === 'hero' ? (PM.me.img() || '') : (r.img || ''), me: r.key === me, rank: r.rank, stack: r.stack, net: r.net, outAt: r.outAt })) });
    });
  }
  function convert(g, seat, p) {
    seat._bot = { name: seat.name, persona: seat.persona, face: seat.face };
    seat.remote = true; seat.tok = p.tok; seat.rname = p.name; seat.name = p.name; seat.persona = Object.assign({}, seat.persona, { name: p.name, style: 'a friend at the table' }, { id: 'friend' + seat.id, img: PM.me.img(p.hero) }); seat.hero = p.hero || '';
    seat.stack = (g.seats[0] && g.seats[0].stack0) || g.bb * 100; seat.stats && (seat.stats.net = 0); p.seatId = seat.id;
  }
  function release(id) {
    const g = game(); const s = g && g.seats[id]; if (!s || !s.remote) return; const p = peerBySeat(id); if (p) { send(p, { t: 'bye', why: 'The host replaced your seat with a bot.' }); delete S.peers[p.key]; try { p.conn.onclose = null; p.conn.close(); } catch (e) { } }
    if (s._bot) { s.name = s._bot.name; s.persona = s._bot.persona; s.face = s._bot.face; } s.remote = false; s.sittingOut = false; delete s.rname; delete s.tok; delete s._bot;
    if (S.pend[id]) S.pend[id].res({ type: 'fold' }); if (!Object.keys(S.peers).length && !g.seats.some(x => x.remote)) { S.role = 'solo'; wake(); }
    try { PM.UI.refreshSeat(s); } catch (e) { } S.dirty = true;   // the name updates now; the avatar is rebuilt before the next hand
  }
  /* called by the game loop before every hand: seats waiting friends, tops up busted friends, sits out the ones who are away */
  function beforeHand(g) {
    let ch = !!S.dirty; S.dirty = false; if (S.role !== 'host') return ch;
    Object.values(S.peers).forEach(p => {
      if (p.seatId != null) return;
      const cand = g.seats.filter(s => s.id !== 0 && !s.remote); if (!cand.length) { send(p, { t: 'bye', why: 'The table has no open seat for you any more. Ask the host to invite you again.' }); delete S.peers[p.key]; try { p.conn.onclose = null; setTimeout(() => p.conn.close(), 400); } catch (e) { } return; }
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
    const p = peerBySeat(seat.id); if (!p || !p.conn.open) return Promise.resolve({ type: 'fold' });
    return new Promise(res => {   // the 75 seconds only run while this screen is on: if the host switches apps the table waits instead of folding anyone
      let left = 75000, last = Date.now(); const tid = ++S.turnSeq;
      const done = a => { clearInterval(iv); delete S.pend[seat.id]; res(a); };
      const iv = setInterval(() => { const n = Date.now(), d = n - last; last = n; if (document.hidden) return; left -= Math.min(d, 2000); if (left <= 0) done({ type: info.toCall ? 'fold' : 'check' }); }, 1000);
      S.pend[seat.id] = { res: done, left: () => left, tid, info: slim(info), shorten: ms => { left = Math.min(left, ms); } };
      if (p.away) S.pend[seat.id].shorten(45000);   // looked away before their turn came: the same short grace, not an instant fold
      send(p, { t: 'turn', info: slim(info), secs: p.away ? 45 : 75, tid });
    });
  }
  function hostJoin(conn, m) {
    if (m.game && m.game !== 'poker') { conn.send({ t: 'bye', why: 'That link is for a different game.' }); setTimeout(() => conn.close(), 400); return null; }
    const g = game(); let name = clean(m.name) || 'Guest';
    if (m.proto !== PROTO) { conn.send({ t: 'bye', why: 'Your game is out of date. Reload the page (twice) and tap the link again.' }); setTimeout(() => conn.close(), 400); return null; }
    const tok = String(m.tok || '').slice(0, 24).replace(/[^a-z0-9]/gi, '');
    const dup = tok && Object.values(S.peers).find(q => q.tok === tok);   // the same phone joining again (a retry or a reconnect): the new connection takes over
    if (dup) { delete S.peers[dup.key]; try { dup.conn.onclose = null; dup.conn.close(); } catch (e) { } if (dup.seatId != null) name = (g.seats[dup.seatId] || {}).rname || name; }
    const old = g && g.seats.find(s => s.remote && s.rname === name && !peerBySeat(s.id) && tok && s.tok === tok);   // only the phone that holds the seat's token can take it back
    if (!old) { const taken = n => (g && g.seats.some(s => (s.remote ? s.rname === n : String(s.name).toLowerCase() === n.toLowerCase())))  || n.toLowerCase() === String(myName() || '').toLowerCase() || Object.values(S.peers).some(q => q.name === n) || /^(host|you)$/i.test(n); let base = name, k = 1; while (taken(name)) name = (base.slice(0, 10) + ' ' + (++k)); }
    if (!old && ((g ? g.seats.filter(s => s.remote).length : 0) + Object.values(S.peers).filter(p => p.seatId == null).length >= (g ? Math.min(5, g.seats.length - 1) : 5))) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return null; }
    const p = { key: ++S.seq, conn, name, tok, seatId: old ? old.id : null, away: false, hero: PM.me.valid(m.hero) ? m.hero : PM.me.random() }; S.peers[p.key] = p; S.role = 'host'; wake();
    conn.onmsg = x => hostMsg(p, x); conn.onclose = () => hostDrop(p); conn.onaway = a => { p.away = a; if (a && p.seatId != null && S.pend[p.seatId]) S.pend[p.seatId].shorten(25000); if (!a && p.seatId != null && S.pend[p.seatId]) send(p, { t: 'turn_left', secs: Math.ceil(S.pend[p.seatId].left() / 1000) }); toast(name + (a ? ' stepped away' : ' is back')); };   // a guest who looks away mid-turn keeps up to 25 seconds, not an instant fold
    conn.send({ t: 'hello', proto: PROTO, rejoin: !!old, name: myName() || 'the host', dealer: g && g.dealer && g.dealer.id, lobby: !g, you: name });
    if (old) { conn.send({ t: 'seat', id: old.id, dealer: g.dealer && g.dealer.id }); send(p, { t: 's', ev: { t: 'sync' }, snap: snapFor(old.id) }); const q = S.pend[old.id]; if (q) send(p, { t: 'turn', info: q.info, secs: Math.ceil(q.left() / 1000), tid: q.tid }); toast(name + ' is back at the table'); }
    else if (!g) { conn.send({ t: 'wait', msg: 'You are in the lobby.' }); toast(name + ' joined the lobby'); lobbyCast(); S.lobbyEl && S.lobbyEl(); }
    else if (S.gateRender) { conn.send({ t: 'wait', msg: 'You are in the lobby.' }); toast(name + ' joined'); lobbyCast(); }
    else conn.send({ t: 'wait', msg: 'You are in. You will be dealt in at the start of the next hand.' });
    return p;
  }
  /* the lobby: friends can join before any game exists; the host starts a game and everyone is dealt in with equal chips */
  /* the start gate: when friends are waiting, the first hand is held until the host taps Deal me in */
  function gate() {
    const waiting = () => Object.values(S.peers).filter(p => p.seatId == null);
    if (S.role !== 'host' || !waiting().length) return Promise.resolve();
    return new Promise(res => {
      const d = document.createElement('div'); d.id = 'pgGate'; d.style.cssText = 'position:fixed;inset:0;z-index:40;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(8,12,10,.92);color:#f2e6c9;text-align:center;padding:24px;font:600 17px system-ui'; document.body.appendChild(d);
      const render = () => { const ns = waiting().map(p => safe(p.name)); d.innerHTML = '<div style="font:700 26px Georgia,serif;color:#e6c36a">Waiting for friends</div><div style="opacity:.8">Everyone is seated at the same chips when you deal.</div><div style="margin:6px 0;line-height:1.7">' + [safe(myName() || 'You') + ' (host)'].concat(ns).join('<br>') + (S.pending ? '<br><span style="opacity:.7;font-style:italic">' + pendTxt(S.pending) + '…</span>' : '') + '</div><button id="pgGo" style="padding:14px 34px;border-radius:14px;border:0;background:#e6c36a;color:#1a1305;font:800 18px system-ui">Deal me in</button><button id="pgMore" style="padding:8px 18px;border-radius:12px;border:1px solid #8a7a4a;background:none;color:inherit;font:inherit;font-size:15px">Invite another</button>'; $('#pgGo').onclick = () => { S.gateRender = null; d.remove(); res(); }; $('#pgMore').onclick = () => ui(); };
      S.gateRender = render; render();
    });
  }
  /* link opened, name not chosen yet: the relay counts these so the host and the lobby can show "1 person pending join" */
  function pend(n) { n = Math.max(0, Math.min(9, n | 0)); if (n === S.pending) return; const up = n > (S.pending || 0); S.pending = n; if (up) { try { sfx('chip', 1); } catch (e) { } } S.lobbyEl && S.lobbyEl(); lobbyCast(true); }
  const pendTxt = n => n ? n + (n > 1 ? ' people' : ' person') + ' pending join' : '';
  function lobbyCast(force) {
    if (!force && S.role !== 'host') return; if (game() && !S.gateRender) return; const ps = Object.values(S.peers), names = [myName() || 'Host'].concat(ps.map(p => p.name));
    ps.forEach(p => send(p, { t: 'lobby', host: myName() || 'the host', names, pending: S.pending || 0 })); S.gateRender && S.gateRender();
  }
  function hostMsg(p, m) {
    if (m.t === 'act' && p.seatId != null && S.pend[p.seatId] && m.a && m.tid === S.pend[p.seatId].tid && /^(fold|check|call|raise|bet)$/.test(String(m.a.type))) S.pend[p.seatId].res({ type: String(m.a.type), to: +m.a.to });
    else if (m.t === 'bye') { p.leaving = true; try { p.conn.close(); } catch (e) { } }
  }
  function hostDrop(p) {
    if (S.peers[p.key] !== p) return; delete S.peers[p.key]; if (S.gateRender) { lobbyCast(); S.gateRender(); } if (!game()) { lobbyCast(); if (!Object.keys(S.peers).length) { S.role = 'solo'; wake(); } return; } if (p.seatId != null && S.pend[p.seatId]) S.pend[p.seatId].res({ type: 'fold' });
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
    if (x.rm) return Object.assign({}, base || AI().ROSTER[0], { id: 'friend' + x.id, name: x.n, style: 'a friend at the table' }, x.hi && PM.me.valid(x.hi) ? { img: PM.me.img(x.hi) } : {});   // a person: no scripted bot banter
    return { id: 'host', name: x.n, img: x.hi && PM.me.valid(x.hi) ? PM.me.img(x.hi) : null, av: { skin: '#e2b48c', hair: 'short', hc: '#2b1d12', acc: 'none', shirt: '#e6c36a' }, style: 'the host', loose: 1, tilt: 0, aggr: 1 };
  }
  function syncGame(sn, dealer) {
    if (!sn || !Array.isArray(sn.seats) || sn.seats.length < 2 || sn.seats.length > 10 || !Array.isArray(sn.b)) return null;   // a host can't hand us a table that doesn't fit
    const nm = (v, hi) => (Number.isFinite(+v) ? Math.max(0, Math.min(hi || 1e9, +v)) : 0);
    sn.b = sn.b.slice(0, 5).filter(c => Number.isInteger(c) && c >= 0 && c < 52); sn.pot = nm(sn.pot); sn.cb = nm(sn.cb); sn.bb = nm(sn.bb) || 2; sn.sb = nm(sn.sb) || 1;
    sn.seats.forEach(x => { x.st = nm(x.st); x.bt = nm(x.bt); x.tt = nm(x.tt); });
    sn.seats.forEach(x => { x.n = safe(x.n); });
    const n = sn.seats.length, rot = i => sn.seats[(G.id + i) % n], sig = sn.seats.map(x => x.id + ':' + x.n + ':' + (x.pid || '') + ':' + (x.rm ? 1 : 0) + ':' + (x.hi || '')).join('|');
    G.n = n; let fresh = false;
    if (!GG || GG.seats.length !== n || GG.bb !== sn.bb) {
      GG = new PM.Game({ sb: sn.sb, bb: sn.bb, seats: sn.seats.map((x, i) => { const r = rot(i); return i === 0 ? { name: 'You', isHuman: true, stack: r.st } : { name: r.n, persona: personaFor(r), face: r.pid || null, stack: r.st }; }), button: idx(sn.btn) });
      GG.handSeats = []; GG.dealerId = dealer; fresh = true; G.sig = sig;
    } else if (sig !== G.sig) { G.sig = sig; GG.seats.forEach((t, i) => { if (i === 0) return; const r = rot(i); t.name = r.n; t.persona = personaFor(r); t.face = r.pid || null; }); if (G.T) { if (sn.st === 'idle') G.T.refresh(); else { G.dirty = true; GG.seats.forEach(t => { try { PM.UI.refreshSeat(t); } catch (e) { } }); } } }
    GG.handNo = sn.hn; GG.street = sn.st; GG.board = sn.b.slice(); GG.pot = sn.pot; GG.currentBet = sn.cb; GG.minRaise = sn.mr || sn.bb; GG.raisesPreflop = sn.rp || 0; GG.preflopAggressor = idx(sn.pfa); GG.button = idx(sn.btn); GG.sbIdx = idx(sn.sbi); GG.bbIdx = idx(sn.bbi); GG.straddleIdx = -1;
    sn.seats.forEach(x => { const t = GG.seats[idx(x.id)]; Object.assign(t, { stack: x.st, bet: x.bt, total: x.tt || 0, folded: x.fd, allIn: x.ai, out: x.out, sittingOut: x.so, lastAction: x.la, position: x.pos, hole: x.h ? x.h.slice() : [] }); if (x.hnm) { t.handName = x.hnm; t.shown = true; } else { t.handName = ''; t.shown = false; } });
    GG.handSeats = GG.seats.filter(x => !x.out);
    if (sn.dl && PM.app && PM.app.guestLook) PM.app.guestLook({ dl: sn.dl, th: sn.th, ts: sn.ts || '' });   // the host's dealer, felt and room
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
      case 'fin': if (PM.app.guestSummary) PM.app.guestSummary(m.rows); break;
      case 'lobby': lobbyShow(m); break;
      case 'seat': lobbyShow(null); G.id = m.id; G.dealer = m.dealer || G.dealer; toast('Seated. Good luck!'); sfx('chip', 3); break;
      case 'sync': case 's': {
        const sn = m.snap, ev = m.ev; if (G.id == null) break;
        if (G.tid != null && m.t === 's') { G.tid = null; stopClock(); if (PM.app.cancelAct) PM.app.cancelAct(); }   // the host moved on without an answer (time ran out, or the hand ended): drop the stale action bar
        if (ev.t === 'hand_start' && G.T && (G.dirty || (PM.app.guestDirty && PM.app.guestDirty()))) { G.dirty = false; G.T.refresh(); }
        const fresh = syncGame(sn, G.dealer);
        if (fresh === null) break;
        if (fresh || !G.T) G.T = PM.app.guestTable(GG, G.dealer);
        if (ev.t === 'sync') { try { PM.UI.hydrate(GG); } catch (e) { } break; }
        if (ev.t === 'hand_end') { if (lastAward) { const d = lastAward; lastAward = null; await G.T.event('hand_end', d); } break; }
        const d = toEngine(ev, sn); if (ev.t === 'award') lastAward = d;
        await G.T.event(ev.t, d);
        break;
      }
      case 'turn': {
        if (!G.T) break; const hero = GG.seats[0]; if (hero.folded || hero.out) break;
        const info = Object.assign(GG.info(hero), m.info || {}); G.until = (m._rx || Date.now()) + (m.secs || 75) * 1000; clock();   // the host's own numbers win (a short all-in can close the raise)
        const tid = m.tid; G.tid = tid;
        G.T.act(info).then(a => { stopClock(); if (G.tid === tid) { G.tid = null; if (G.conn) G.conn.send({ t: 'act', tid, a }); } });   // not awaited: the message queue keeps flowing while this person thinks
        break;
      }
      case 'hold': hold(!!m.on); break;
      case 'turn_left': G.until = Date.now() + (m.secs || 0) * 1000; break;
      case 'full': toast('That table is full'); break;
    }
  }
  /* the host's phone ran out of the foreground: the table is paused, not broken */
  function hold(on) {
    let h = $('#pgHold'); if (!on) { if (h) h.remove(); return; } stopClock();
    if (!h) { h = el('div', ''); h.id = 'pgHold'; h.innerHTML = '<b>Host stepped away</b><span>The game is paused and picks up where it left off when they are back.</span>'; document.body.appendChild(h); }
  }
  function clock() { stopClock(); let c = $('#pgClock'); if (!c) { c = el('div', ''); c.id = 'pgClock'; document.body.appendChild(c); } G.clock = setInterval(() => { const l = Math.max(0, Math.round((G.until - Date.now()) / 1000)); c.textContent = l + 's to act'; c.classList.toggle('low', l <= 15); }, 400); }
  function stopClock() { clearInterval(G.clock); const c = $('#pgClock'); if (c) c.remove(); }
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  function lobbyShow(m) {
    let d = $('#pgLobby'); if (!m) { if (d) d.remove(); return; }
    if (!d) { d = document.createElement('div'); d.id = 'pgLobby'; d.style.cssText = 'position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(8,12,10,.94);color:#f2e6c9;text-align:center;padding:24px;font:600 17px system-ui'; document.body.appendChild(d); }
    d.innerHTML = '<div style="font:700 26px Georgia,serif;color:#e6c36a">' + safe(m.host) + '\'s lobby</div><div style="opacity:.8">Waiting for the host to start the game.</div><div style="margin-top:6px;line-height:1.7">' + m.names.map(n => safe(n)).join('<br>') + (m.pending ? '<br><span style="opacity:.7;font-style:italic">' + pendTxt(m.pending) + '…</span>' : '') + '</div><button id="pgLobbyLeave" style="margin-top:16px;padding:10px 22px;border-radius:12px;border:1px solid #8a7a4a;background:none;color:inherit;font:inherit">Leave</button>';
    $('#pgLobbyLeave').onclick = () => leaveGuest(true);
  }
  function guestStart(conn, h) {
    if (h.proto !== PROTO) { toast('This table runs a newer version. Reload the page (twice) and try again.'); try { conn.close(); } catch (e) { } return; }
    try { PM.app.stopLocal && PM.app.stopLocal(); } catch (e) { }
    if (h.you) setName(h.you);   // the host may have numbered a duplicate name: keep the one the seat is held under
    S.role = 'guest'; wake(); G.conn = conn; G.id = null; G.T = null; G.dealer = h.dealer; GG = null; G.q = Promise.resolve();
    document.body.classList.add('pg-on'); const mo = $('#modal'); if (mo) mo.classList.add('hidden');
    if (!h.lobby) toast((h.rejoin ? 'Welcome back' : 'Joined ' + (h.name || 'the host') + '\'s table') + '. You will be dealt in next hand.');
    conn.onmsg = m => {
      m._rx = Date.now();
      if (m.t === 'hold') return hold(!!m.on); if (m.t === 'turn_left') { G.until = Date.now() + (m.secs || 0) * 1000; return; }
      if (m.t === 'bye') { G.tid = null; if (PM.app.cancelAct) PM.app.cancelAct(); toast(m.why || 'The host closed the table.'); return leaveGuest(true, true); }
      G.q = G.q.then(() => guestMsg(m)).catch(e => { if (root.console) console.error(e); });
    };
    conn.onaway = a => hold(a);   // nothing heard from the host for a while
    conn.onclose = () => { if (S.role !== 'guest' || G.conn !== conn) return; try { sessionStorage.setItem('pm.pnet.rejoin', '1'); } catch (e) { } leaveGuest(false); };
  }
  /* only a chosen exit frees the seat at once: a dropped connection keeps it for five minutes */
  function leaveGuest(deliberate, noReload) { try { if (G.conn) { G.conn.onclose = null; if (deliberate) G.conn.send({ t: 'bye' }); G.conn.close(); } } catch (e) { } G.conn = null; S.role = 'solo'; stopClock(); hold(false); location.reload(); }

  /* ================= invite / join screens ================= */
  function copy(t) { try { navigator.clipboard.writeText(t); toast('Code copied'); } catch (e) { toast('Press and hold the code to copy it'); } }
  function ui(start) {
    const N = NET(), m = $('#modal'), s = $('#sheet'); m.classList.remove('hidden'); if (PM.app && PM.app.inTourney && PM.app.inTourney()) { s.innerHTML = '<h2>Play <em>together</em></h2><p class="lead">A tournament is in progress. Save and leave it first (tap the bar at the top), then start a friendly game.</p><button class="go" id="mTn">OK</button>'; $('#mTn').onclick = () => m.classList.add('hidden'); return; } const close = () => { N && N.stopScan(); m.classList.add('hidden'); if (!game() && S.role !== 'guest' && PM.app && PM.app.welcome) PM.app.welcome(); };
    if (!N || !N.supported) { s.innerHTML = '<h2>Play <em>together</em></h2><p class="lead">This browser cannot make direct phone-to-phone connections. Try Safari or Chrome.</p><button class="go" id="mDone">OK</button>'; $('#mDone').onclick = close; return; }
    const nameIn = () => { const i = $('#mName'); if (i) setName(i.value); return myName(); };
    const home = () => {
      N.stopScan(); const g = game(), rows = g ? g.seats.filter(x => x.remote).map(x => { const p = peerBySeat(x.id); return `<li>${x.name} <small>${p ? (p.away ? 'away' : 'connected') : 'dropped: seat held'}</small> <button class="lnk" data-r="${x.id}">replace with bot</button></li>`; }).join('') : Object.values(S.peers).map(p => `<li>${p.name} <small>in the lobby</small></li>`).join('');
      const guest = S.role === 'guest';
      if (guest) { s.innerHTML = '<h2>At a friend\'s <em>table</em></h2><p class="lead">You are connected. The host deals each hand.</p><button class="go" id="mLeave">Leave the table</button><button class="small-btn" id="mDone" style="width:100%;margin-top:8px">Back to the game</button>'; $('#mLeave').onclick = () => { close(); leaveGuest(true); }; $('#mDone').onclick = close; return; }
      s.innerHTML = `<div class="pt"><div class="pt-top"><div class="pt-ttl"><i class="pt-ic">👥</i><div><h2>Play <em>together</em></h2><p>Separate phones, one table. No account, no server.</p></div></div><button class="pt-x" id="mDone" aria-label="Close">✕</button></div>
        <div class="pt-me">${PM.me.fieldHTML('mName')}</div>${rows ? `<ul class="pt-who">${rows}</ul>` : ''}
        <div class="pt-cards"><button class="pt-card main" id="mLink"><span class="pt-ci">🔗</span><b>${rows ? 'Invite another' : 'Host a table'}</b><span>Send a link. Friends tap it and sit down.</span></button>
          <button class="pt-card" id="mJoin"><span class="pt-ci">🚪</span><b>Join a friend</b><span>Paste their link or code, or scan it.</span></button></div>
        <ol class="pt-steps"><li><b>Host a table</b> and send the link.</li><li>Friends open it and type a name.</li><li>They are dealt in next hand, in the bots’ seats (up to five). Everyone sees only their own cards, and your phone runs the game.</li></ol>
        ${g ? '<div class="pt-foot"><button class="lnk" id="mHost">Connect with codes instead (same Wi-Fi, no internet)</button></div>' : ''}</div>`;
      PM.me.wire(s); $('#mDone').onclick = () => { nameIn(); close(); }; setTimeout(() => { const l = $('#mLink'); if (l && !(S.peers && Object.keys(S.peers).length)) { /* keep focus off the name box so the keyboard stays down */ } }, 0); $('#mLink').onclick = () => { nameIn(); hostLink(); }; $('#mJoin').onclick = () => { nameIn(); join(); }; const hb = $('#mHost'); if (hb) hb.onclick = () => { nameIn(); host(); };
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
      PM.me.wire(s); const stat = t => { $('#mStat').textContent = t; };
      inv.conn.onmsg = x => { if (x.t === 'join') { const p = hostJoin(inv.conn, x); if (p) { close(); sfx('chip', 3); } } };
      const goC = async code => { try { stat('Connecting…'); await inv.accept(code); setTimeout(() => { if (!inv.conn.open) stat('Still trying. Both phones need to be on the same Wi-Fi.'); }, 9000); } catch (e) { stat(e.message || 'That code did not work.'); } };
      $('#mCopy').onclick = () => copy(inv.code); $('#mGo').onclick = () => goC($('#mReply').value); $('#mScan').onclick = camBtn($('#mVid'), goC); $('#mBack').onclick = () => { if (!inv.conn.open) inv.conn.close(); home(); }; setTimeout(() => { const b = $('#mScan'); if (b) b.click(); }, 400);
    };
    /* ---- share a link: the host's phone keeps a room open on the relay, friends tap the link and are seated ---- */
    const hostLink = async () => {
      s.innerHTML = '<h2>Invite a <em>friend</em></h2><p class="lead">Making your invite link…</p><button class="small-btn" id="mBack" style="width:100%">Back</button>'; $('#mBack').onclick = home;
      if (!S.room) {
        try {
          S.room = await N.roomOpen(myName() || 'Host');
          S.watch = N.roomWatch(S.room, conn => { conn.onmsg = x => { if (x.t === 'join') { const p = hostJoin(conn, x); if (p && S.sheet === 'link' && game()) { S.sheet = null; $('#modal').classList.add('hidden'); sfx('chip', 3); } } }; }, n => pend(n), () => { S.room = null; S.watch = null; });
        } catch (e) { S.room = null; s.innerHTML = '<h2>Invite a <em>friend</em></h2><p class="lead">The invite service did not answer. You can still connect with codes.</p><button class="go" id="mHost">Connect with codes</button><button class="small-btn" id="mBack" style="width:100%;margin-top:8px">Back</button>'; $('#mHost').onclick = host; $('#mBack').onclick = home; return; }
      }
      S.sheet = 'link'; const link = S.room.link, text = (myName() || 'I') + ' is hosting a poker table. Tap to sit down:';
      s.innerHTML = `<div class="pt"><div class="pt-top"><div class="pt-ttl"><button class="pt-back" id="mBack" aria-label="Done">‹ Done</button></div></div>
        <div class="pt-ttl"><i class="pt-ic">🔗</i><div><h2>Invite a <em>friend</em></h2><p>They tap the link, type a name and are dealt in at the next hand. Keep this screen open while they connect.</p></div></div>
        <button class="go" id="mShare">Send the link…</button><div class="pt-qr">${N.qrSvg(link)}</div>
        <div class="pt-link"><code>${link}</code><button id="mCopy">Copy</button></div><div class="pt-st live" id="mLobby">${game() ? 'Waiting for friends…' : 'Friends who join wait in a lobby until you start a game.'}</div></div>`;
      S.lobbyEl = () => { const e = $('#mLobby'); if (!e) return; const pt = pendTxt(S.pending || 0), ln = Object.values(S.peers).length ? 'In the lobby: ' + Object.values(S.peers).map(p => p.name).join(', ') + '. Tap Done, then start a game.' : (game() ? 'Waiting for friends…' : 'Friends who join wait in a lobby until you start a game.'); e.textContent = (pt ? pt + '… ' : '') + ln; }; S.lobbyEl();
      $('#mShare').onclick = async () => { const r = await N.share(link, text); if (r === 'copied') toast('Link copied: paste it into a message'); else if (r === 'manual') toast('Press and hold the link to copy it'); };
      $('#mCopy').onclick = () => copy(link); $('#mBack').onclick = () => { S.sheet = null; close(); };
    };
    /* connect to a room over the relay (a link, or the six-letter code) */
    const relayGo = async (code, stat) => {
      stat('Connecting…');
      try {
        const j = await N.roomJoin(code, myName() || 'Guest'), conn = j.conn; let sent = false; const sendJ = () => { if (sent) return; sent = true; conn.send({ t: 'join', game: 'poker', proto: PROTO, tok: NET().token(), name: myName() || 'Guest', hero: PM.me.hero() }); };
        conn.onmsg = x => { if (x.t === 'bye') { stat(x.why || 'The host could not seat you.'); conn.close(); return; } if (x.t === 'hello') { try { localStorage.setItem('pm.relay', JSON.stringify({ code, t: Date.now() })); } catch (e) { } guestStart(conn, x); close(); } else if (x.t === 'full') { stat('That table is full.'); conn.close(); } };
        conn.onopen = sendJ; if (conn.open) sendJ();
        setTimeout(() => { if (S.role !== 'guest' && !conn.closed) stat('Connecting is taking a while. Is the host\'s table open?'); }, 15000);
        return true;
      } catch (e) { stat(e.message || 'Could not connect.'); return false; }
    };
    const linkJoin = (code, auto) => {
      s.innerHTML = `<div class="pt"><div class="pt-ttl"><i class="pt-ic">🚪</i><div><h2>Join a <em>friend</em></h2><p id="mLead">${auto ? 'Reconnecting you to the table…' : 'You have been invited to a poker table. Type the name your friends will see.'}</p></div></div>
        <div class="pt-me">${PM.me.fieldHTML('mName2')}</div><button class="go" id="mGo">${auto ? 'Reconnect' : 'Join the table'}</button><div class="pt-st" id="mStat"></div>
        <div class="pt-foot"><button class="lnk" id="mBack">Cancel</button></div></div>`;
      PM.me.wire(s); const stat = t => { const e = $('#mStat'); if (e) e.textContent = t; };
      let busy = false, quit = false, tries = 0; const pk = auto ? null : N.roomPeek(code);   // the host sees "pending join" while you type your name
      const go = async () => { if (busy) return; const v = ($('#mName2').value || '').trim(); if (!v) { stat('Please type a name first.'); $('#mName2').focus(); return false; } setName(v); if (pk) pk.stop(); busy = true; const ok = await relayGo(code, stat); busy = false; return ok; };
      $('#mGo').onclick = go; $('#mBack').onclick = () => { quit = true; if (pk) pk.stop(); close(); };
      if (auto && myName()) { (async function loop() { while (!quit && S.role !== 'guest' && tries++ < 25) { if (await go()) return; await sleep(4000); } if (!quit && S.role !== 'guest') { stat('The host has not come back. Their table may be closed. Tap to try again.'); const b = $('#mGo'); if (b) b.textContent = 'Try again'; } })(); } else setTimeout(() => { const i = $('#mName2'); if (i && !i.value) i.focus(); }, 300);
    };
    const join = () => {
      s.innerHTML = `<div class="pt"><div class="pt-top"><div class="pt-ttl"><button class="pt-back" id="mBack">‹ Back</button></div></div>
        <div class="pt-ttl"><i class="pt-ic">🚪</i><div><h2>Join a <em>friend</em></h2><p>Paste the invite link or six-letter code, or scan the host’s code.</p></div></div>
        <video id="mVid" class="scan" hidden playsinline muted></video><div class="pt-me">${PM.me.fieldHTML('mName2')}</div>
        <textarea id="mCodeIn" rows="2" placeholder="Paste the table link or code"></textarea>
        <div class="row2"><button class="small-btn" id="mScan">📷 Scan code</button><button class="go" id="mGo">Continue</button></div><div class="pt-st" id="mStat"></div></div>`;
      PM.me.wire(s); const stat = t => { $('#mStat').textContent = t; };
      const goJ = async code => {
        const rc = N.parseCode(code); if (rc) { setName($('#mName2').value); if (!myName()) { stat('Please type a name first.'); return; } return relayGo(rc, stat); }
        try {
          setName($('#mName2').value); stat('Making a reply code…'); N.stopScan(); const j = await N.join(code);
          s.innerHTML = `<h2>Join a <em>friend</em></h2><p class="lead"><b>2.</b> Let the host scan this reply code (or send it to them to paste):</p><div class="qr">${N.qrSvg(j.reply)}</div><textarea readonly id="mCode" rows="2">${j.reply}</textarea><button class="lnk" id="mCopy">Copy code</button><div class="mut" style="font-size:12px" id="mStat">Waiting for the host…</div><button class="small-btn" id="mBack" style="width:100%;margin-top:8px">Cancel</button>`;
          $('#mCopy').onclick = () => copy(j.reply); $('#mBack').onclick = () => { try { j.pc.close(); } catch (e) { } home(); };
          const conn = await j.ready; let sent = false; const sendJ = () => { if (sent) return; sent = true; conn.send({ t: 'join', game: 'poker', proto: PROTO, tok: NET().token(), name: myName() || 'Guest', hero: PM.me.hero() }); };
          conn.onmsg = x => { if (x.t === 'hello') { guestStart(conn, x); close(); } else if (x.t === 'full') { toast('That table is full'); conn.close(); home(); } };
          conn.onopen = sendJ; if (conn.open) sendJ();
        } catch (e) { stat(e.message || 'That code did not work.'); }
      };
      $('#mGo').onclick = () => goJ($('#mCodeIn').value); $('#mScan').onclick = camBtn($('#mVid'), goJ); $('#mBack').onclick = home; setTimeout(() => { const b = $('#mScan'); if (b) b.click(); }, 400);
    };
    if (start && start.indexOf('link:') === 0) linkJoin(start.slice(5), false); else if (start && start.indexOf('auto:') === 0) linkJoin(start.slice(5), true); else if (start === 'join') join(); else home();
  }

  PM.pnet = { sessionEnd, ui, gate, onEvent, beforeHand, onNewGame, act, release, get role() { return S.role; }, state: S };
  const b = $('#bMulti'); if (b) b.onclick = () => ui();
  try {
    const N0 = NET(), hc = N0 && N0.hashCode();
    if (hc) { N0.clearHash(); setTimeout(() => ui('link:' + hc), 700); }   // someone tapped an invite link
    else if (sessionStorage.getItem('pm.pnet.rejoin')) {
      sessionStorage.removeItem('pm.pnet.rejoin'); let last = null; try { last = JSON.parse(localStorage.getItem('pm.relay') || 'null'); } catch (e) { }
      if (last && last.code && Date.now() - last.t < 6 * 3600 * 1000 && myName()) setTimeout(() => { toast('Connection lost: reconnecting…'); ui('auto:' + last.code); }, 500);
      else setTimeout(() => { toast('Connection lost: join again with the same name to get your seat back.'); ui('join'); }, 700);
    }
  } catch (e) { }
})(window);
