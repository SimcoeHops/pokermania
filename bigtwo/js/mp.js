/* PokerMania Big Two: play together.
   One phone is the host and runs the real game (bt.js, exactly as in solo play); friends who tap the invite link take bots' seats.
   A guest's phone only shows its own seat and sends the moves its player picks. Cards travel over a WebRTC data channel set up through the same relay the poker and blackjack tables use (blackjack/js/net.js).
   What a guest is ever sent: its own hand, the public table, how many cards the others hold, and (when the hand ends) everybody's leftover cards. */
(function (root) {
  'use strict';
  const PM = root.PM, X = PM.bigtwo && PM.bigtwo.mp, BT = root.BT, E = BT && BT.engine, $ = (s, r) => (r || document).querySelector(s);
  if (!X || !E) return;
  const NET = () => root.BJ && root.BJ.net, PROTO = 1, MAXSEATS = 3, TURN_MS = 45000, AWAY_MS = 15000;
  const clean = s => String(s == null ? '' : s).replace(/[<>&"'`]/g, '').trim().slice(0, 12);
  const KEY = 'pm.pnet.name';
  const myName = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  const myHero = () => { try { return PM.me.hero(); } catch (e) { return 'blackcat'; } };
  const heroId = h => (PM.me && PM.me.valid(h) ? 'hero_' + h : 'hero_blackcat');
  const esc = s => String(s == null ? '' : s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);
  const rot = (a, by) => [0, 1, 2, 3].map(i => a[(i + by) % 4]);          // abs array -> local order for a viewer who sits at abs seat `by`
  const loc = (abs, by) => (abs - by + 4) % 4;
  const S = { role: 'solo', peers: {}, scores: [0, 0, 0, 0], seatTok: [null, null, null, null], room: null, watch: null, tid: 0, pending: 0, conn: null, gq: Promise.resolve(), lobbyEl: null, left: false };
  const G = X.G;
  const peerBySeat = s => Object.values(S.peers).find(p => p.seat === s);
  const live = p => p && p.conn && p.conn.open;

  /* ================= host ================= */
  const rulesOut = () => { const r = Object.assign({}, G.R); delete r.sr; return r; };
  function rosterAbs() {
    const hu = X.humans(), opps = X.opps(), cfgHero = heroId(myHero());
    return [0, 1, 2, 3].map(s => {
      if (s === 0) return { human: true, host: true, name: myName() || 'Host', img: cfgHero };
      const p = peerBySeat(s); if (p) return { human: true, name: p.name, img: p.img };
      return { pid: opps[s - 1] };
    });
  }
  const rosterFor = seat => rot(rosterAbs(), seat);
  const broadcast = fn => Object.values(S.peers).forEach(p => { if (p.seat == null || !live(p)) return; const m = fn(p); if (m) p.conn.send(m); });

  const api = {
    /* the game loop calls this before every deal: sit waiting friends, drop the ones who left, and say who is a real person */
    beforeDeal() {
      Object.values(S.peers).forEach(p => { if (!live(p)) { if (p.seat != null) S.seatTok[p.seat] = null; delete S.peers[p.tok]; } });
      Object.values(S.peers).forEach(p => {
        if (p.seat != null || !live(p)) return;
        const free = [1, 2, 3].find(s => !peerBySeat(s));
        if (!free) { p.conn.send({ t: 'full' }); return; }
        p.seat = free; if (S.seatTok[free] !== p.tok) { S.scores[free] = 0; S.seatTok[free] = p.tok; } X.toast(p.name + ' sits down'); X.sfx('chip', 3);
      });
      const hu = {}; Object.values(S.peers).forEach(p => { if (p.seat != null) hu[p.seat] = { id: p.img, name: p.name, tag: 'friend', human: true }; });
      const any = Object.keys(hu).length > 0;
      if (any && X.mode() !== 'host') { X.setMode('host'); S.scores = [0, 0, 0, 0]; }
      if (!any && X.mode() === 'host') { X.setMode('solo'); S.scores = [0, 0, 0, 0]; }
      S.lobbyEl && S.lobbyEl();
      return hu;
    },
    dealt(stake) {
      if (X.mode() !== 'host') return;
      broadcast(p => ({ t: 'deal', view: G.viewFor(p.seat), roster: rosterFor(p.seat), rules: rulesOut(), stake, scores: rot(S.scores, p.seat) }));
    },
    played(seat, cards, ev, stake) {
      if (X.mode() !== 'host') return;
      let res = null;
      if (ev.out && ev.result) { res = ev.result; res.stake = stake; res.delta.forEach((d, s) => { S.scores[s] += d * stake; }); res.scores = S.scores.slice(); }
      broadcast(p => {
        const m = { t: 'ev', k: 'play', seat: loc(seat, p.seat), cards: cards.slice() };
        if (res) { m.result = { winner: loc(res.winner, p.seat), delta: rot(res.delta, p.seat), detail: rot(res.detail, p.seat), scores: rot(res.scores, p.seat), stake }; m.hands = rot(G.hands.map(h => h.slice()), p.seat); }
        return m;
      });
    },
    passed(seat) { if (X.mode() !== 'host') return; broadcast(p => ({ t: 'ev', k: 'pass', seat: loc(seat, p.seat) })); },
    isRemote(s) { return X.mode() === 'host' && live(peerBySeat(s)); },
    /* ask a friend for their move; whoever fails to answer in time (or drops) is played for by the bot so the table never stalls */
    move(s, fallback) {
      const p = peerBySeat(s);
      return new Promise(res => {
        const tid = ++S.tid; let done = false, timer = 0;
        const end = mv => { if (done) return; done = true; clearTimeout(timer); if (p.pend && p.pend.tid === tid) p.pend = null; res(mv); };
        const bot = async () => { let mv; try { mv = await fallback(); } catch (e) { mv = null; } end(mv); };
        p.pend = { tid, end, bot, seat: s };
        const ask = err => { if (live(p)) p.conn.send({ t: 'turn', tid, err: err || '' }); };
        p.pend.ask = ask; timer = setTimeout(() => { X.toast(p.name + ' took too long: the bot plays this one.'); bot(); }, p.away ? AWAY_MS : TURN_MS);
        if (!live(p)) return bot(); ask();
      });
    },
    send(o) { if (S.conn) S.conn.send(o); }
  };

  function hostJoin(conn, m) {
    if (m.game !== 'bigtwo') { conn.send({ t: 'bye', why: 'That link is for a different game.' }); setTimeout(() => conn.close(), 400); return null; }
    if (m.proto !== PROTO) { conn.send({ t: 'bye', why: 'Your game is out of date. Reload the page (twice) and tap the link again.' }); setTimeout(() => conn.close(), 400); return null; }
    const tok = String(m.tok || '').replace(/[^a-z0-9]/gi, '').slice(0, 24); if (tok.length < 8) { conn.close(); return null; }
    const old = S.peers[tok]; let name = clean(m.name) || 'Friend';
    if (!old && Object.keys(S.peers).length >= MAXSEATS) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return null; }
    if (old) { old.conn.onclose = null; try { old.conn.close(); } catch (e) { } if (old.pend) old.pend.bot(); name = old.name; }
    const p = S.peers[tok] = { tok, name, img: heroId(m.hero), conn, seat: old ? old.seat : null, away: false, pend: null };
    conn.onmsg = x => hostMsg(p, x); conn.onclose = () => hostDrop(p); conn.onaway = a => { p.away = a; };
    conn.send({ t: 'hello', proto: PROTO, host: myName() || 'the host', you: name, rejoin: !!old });
    if (old && p.seat != null && !G.done) {   // back in the middle of a hand: rebuild their table
      conn.send({ t: 'sync', view: G.viewFor(p.seat), roster: rosterFor(p.seat), rules: rulesOut(), stake: X.stake(), scores: rot(S.scores, p.seat) });
      setTimeout(() => { if (G.turn === p.seat && !G.done && live(p)) { if (p.pend) p.pend.ask(); } }, 300);
    } else conn.send({ t: 'wait', msg: X.inHand() ? 'You are in. You will be dealt in at the start of the next hand.' : 'You are in. Waiting for the host to deal.' });
    X.toast(name + (old ? ' is back' : ' joined')); X.sfx('chip', 3); S.lobbyEl && S.lobbyEl();
    return p;
  }
  function hostMsg(p, m) {
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'mv') {
      const q = p.pend, g = G; if (!q || m.tid !== q.tid || p.seat == null) return; const mv = m.mv || {};
      if (g.done || g.turn !== p.seat) return;
      if (mv.pass === true) { if (g.canPass(p.seat)) q.end({ pass: true }); else q.ask('You cannot pass here.'); return; }
      if (Array.isArray(mv.cards) && mv.cards.length <= 5) { const why = g.why(p.seat, mv.cards.map(Number)); if (!why) q.end({ cards: mv.cards.map(Number) }); else q.ask(why); return; }
      q.ask('That is not a legal play.');
    } else if (m.t === 'emo') emote(p.seat, m.e, p);
    else if (m.t === 'bye') { p.conn.onclose = null; hostDrop(p, true); try { p.conn.close(); } catch (e) { } }
  }
  function hostDrop(p, said) {
    if (S.peers[p.tok] !== p) return;
    if (p.pend) p.pend.bot();
    X.toast(p.name + (said ? ' left the table' : ' lost connection')); if (p.seat == null) delete S.peers[p.tok];
    S.lobbyEl && S.lobbyEl();
  }

  /* quick table talk: the same few lines both ways */
  const EMO = ['Nice one! 👏', 'Ouch.', 'Hurry up! ⏰', 'Wow. Just wow.', 'Gotcha 😎', 'GG', 'Who needs a 2?', 'Your move, champ'];
  function emote(fromAbs, e, p) {
    e = EMO.indexOf(e) >= 0 ? e : null; if (!e) return;
    if (p) { const now = Date.now(); if (now - (p.lastEmo || 0) < 1500) return; p.lastEmo = now; }
    if (fromAbs > 0) X.bubble(fromAbs, e, 2200);
    broadcast(q => (q.seat === fromAbs ? null : { t: 'emo', seat: loc(fromAbs, q.seat), e })); // never echoed to the sender
  }
  function sayEmo(e) {
    if (X.mode() === 'host') { emote(0, e); return; }
    if (S.conn) S.conn.send({ t: 'emo', e });
  }
  function emoSheet() {
    X.openSheet('<h2>Say something</h2><div class="emos">' + EMO.map(e => '<button class="btn-s" data-e="' + esc(e) + '">' + esc(e) + '</button>').join('') + '</div><div class="sheetbtns"><button class="act ghost" id="eX"><span>Close</span></button></div>', 'bts', true);
    document.querySelectorAll('#sheet .emos button').forEach(b => { b.onclick = () => { sayEmo(b.dataset.e); X.closeSheet(); }; }); $('#eX').onclick = X.closeSheet;
  }

  /* ---------- the lobby sheet (host) ---------- */
  function seatRows() {
    const opps = X.opps(), out = []; const hu = Object.values(S.peers);
    out.push('<div class="mps"><i class="mpd me"></i><b>' + esc(myName() || 'You') + '</b><span>host</span></div>');
    [1, 2, 3].forEach(s => { const p = peerBySeat(s) || null; if (p) out.push('<div class="mps"><i class="mpd ' + (live(p) ? 'on' : '') + '"></i><b>' + esc(p.name) + '</b><span>' + (live(p) ? 'friend' : 'reconnecting…') + '</span></div>'); });
    hu.filter(p => p.seat == null).forEach(p => out.push('<div class="mps"><i class="mpd ' + (live(p) ? 'on' : '') + '"></i><b>' + esc(p.name) + '</b><span>joins next hand</span></div>'));
    const used = hu.length; for (let i = used; i < MAXSEATS; i++) out.push('<div class="mps empty"><i class="mpd"></i><b>A bot</b><span>until a friend joins</span></div>');
    return out.join('');
  }
  async function lobby() {
    const N = NET(); if (!N || !N.supported) { X.openSheet('<h2>Play together</h2><p class="lead">This browser cannot make peer-to-peer connections. Try Safari or Chrome.</p><div class="sheetbtns"><button class="act raise" id="mpOk"><span>OK</span></button></div>', 'bts', true); $('#mpOk').onclick = X.closeSheet; return; }
    if (S.role === 'guest') return guestMenu();
    if (S.role === 'host' && S.room) return hostView();
    X.openSheet('<h2>Play <em>together</em></h2><p class="lead">Host a table and send friends a link. They sit in for the bots (up to three), and everyone gets their own cards on their own phone.</p>' + (PM.me ? PM.me.fieldHTML('mpName') : '') +
      '<div class="sheetbtns"><button class="act ghost" id="mpJoin"><span>I have a code</span></button><button class="act raise" id="mpHost"><span>Host a table</span></button></div><div class="mut" id="mpSt" style="font-size:12px;text-align:center;min-height:16px"></div>', 'bts', true);
    try { PM.me.wire($('#sheet'), 'mpName'); } catch (e) { }
    $('#mpHost').onclick = async () => {
      const nm = clean($('#mpName') && $('#mpName').value); if (PM.me) PM.me.setName(nm); const st = $('#mpSt'); st.textContent = 'Opening a table…';
      try {
        S.room = await N.roomOpen(nm || 'Host');
        S.watch = N.roomWatch(S.room, conn => { const t = setTimeout(() => { if (!conn.joined) conn.close(); }, 15000); conn.onmsg = x => { if (x.t === 'join' && hostJoin(conn, x)) { conn.joined = true; clearTimeout(t); } }; }, n => { S.pending = n; S.lobbyEl && S.lobbyEl(); }, () => { S.room = null; S.watch = null; S.role = Object.keys(S.peers).length ? 'host' : 'solo'; });
        S.role = 'host'; hostView();
      } catch (e) { S.room = null; st.textContent = 'The invite service did not answer. Try again in a moment.'; }
    };
    $('#mpJoin').onclick = () => joinByCode();
  }
  function hostView() {
    const N = NET(), link = S.room.link, text = (myName() || 'I') + ' is hosting a Big Two table. Tap to sit down:';
    X.openSheet('<h2>Your <em>table</em> is open</h2><p class="lead">Friends tap the link, pick a name and sit in at the next hand. Keep this page open while you play.</p><button class="go" id="mpShare">Send the link…</button><div class="pt-qr">' + N.qrSvg(link) + '</div><div class="pt-link"><code>' + esc(link) + '</code><button id="mpCopy">Copy</button></div>' +
      '<div id="mpSeats" class="mpseats"></div><button class="btn-s" id="mpSay" style="width:100%;margin-top:8px">💬 Say something to the table</button><div class="pt-st live" id="mpPend"></div><div class="sheetbtns"><button class="act ghost" id="mpClose"><span>Close table</span></button><button class="act raise" id="mpDone"><span>Done</span></button></div>', 'bts', true);
    S.lobbyEl = () => { const e = $('#mpSeats'); if (!e) { S.lobbyEl = null; return; } e.innerHTML = seatRows(); $('#mpPend').textContent = S.pending ? S.pending + ' friend' + (S.pending > 1 ? 's are' : ' is') + ' opening your link…' : ''; }; S.lobbyEl();
    $('#mpShare').onclick = async () => { const r = await N.share(link, text); if (r === 'copied') X.toast('Link copied: paste it into a message'); else if (r === 'manual') X.toast('Press and hold the link to copy it'); };
    $('#mpCopy').onclick = async () => { try { await navigator.clipboard.writeText(link); X.toast('Link copied'); } catch (e) { X.toast('Press and hold the link to copy it'); } };
    $('#mpDone').onclick = () => { S.lobbyEl = null; X.closeSheet(); };
    $('#mpSay').onclick = () => { S.lobbyEl = null; emoSheet(); };
    $('#mpClose').onclick = () => { if (S.watch) S.watch.stop(); S.watch = null; S.room = null; Object.values(S.peers).forEach(p => { try { p.conn.send({ t: 'bye', why: 'The host closed the table.' }); p.conn.onclose = null; setTimeout(() => p.conn.close(), 300); } catch (e) { } }); S.peers = {}; S.role = 'solo'; S.lobbyEl = null; X.setMode('solo'); X.closeSheet(); X.toast('Table closed'); };
  }

  /* ================= guest ================= */
  function joinByCode() {
    X.openSheet('<h2>Join a table</h2><p class="lead">Paste the invite link or type the six-letter code.</p><input id="mpCode" class="menm" style="width:100%" placeholder="Link or code" autocomplete="off" autocapitalize="characters"><div class="sheetbtns"><button class="act ghost" id="mpBack"><span>Back</span></button><button class="act raise" id="mpGo"><span>Next</span></button></div>', 'bts', true);
    $('#mpBack').onclick = lobby; $('#mpGo').onclick = () => { const c = NET().parseCode($('#mpCode').value); if (!c) { X.toast('That is not a table code.'); return; } guestJoin(c); };
  }
  function guestJoin(code, auto) {
    const N = NET(); let peek = null; try { peek = N.roomPeek(code); } catch (e) { }
    X.openSheet('<h2>Sit <em>in</em></h2><p class="lead">Pick a name and a face. The host sees them at the table.</p>' + (PM.me ? PM.me.fieldHTML('mpName') : '') + '<div class="sheetbtns"><button class="act raise" id="mpGo"><span>Join the table</span></button></div><div class="mut" id="mpSt" style="font-size:12px;text-align:center;min-height:16px"></div>', 'bts', false);
    try { PM.me.wire($('#sheet'), 'mpName'); } catch (e) { }
    $('#mpGo').onclick = async () => {
      const nm = clean($('#mpName').value) || 'Guest'; PM.me.setName(nm); const st = $('#mpSt'); st.textContent = 'Connecting…'; $('#mpGo').classList.add('off'); PM.sfx.unlock && PM.sfx.unlock();
      try {
        const j = await N.roomJoin(code, nm); if (peek) peek.stop(); const conn = j.conn; let sent = false;
        const sendJ = () => { if (sent) return; sent = true; conn.send({ t: 'join', game: 'bigtwo', proto: PROTO, tok: N.token(), name: nm, hero: myHero() }); };
        conn.onmsg = x => guestMsg(conn, x, code); conn.onopen = sendJ; if (conn.open) sendJ();
        conn.onclose = () => { if (S.conn === conn && !S.left) lost(code); }; S.conn = conn;
        setTimeout(() => { if (S.role !== 'guest') { st.textContent = 'The host did not seat you. Ask for a fresh link.'; $('#mpGo').classList.remove('off'); try { conn.close(); } catch (e) { } } }, 14000);
      } catch (e) { st.textContent = (e && e.message) || 'Could not reach that table.'; $('#mpGo').classList.remove('off'); }
    };
    try { N.clearHash(); } catch (e) { }
    if (auto) setTimeout(() => { const b = $('#mpGo'); if (b) b.click(); }, 60);
  }
  function guestMsg(conn, m, code) {
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') { S.role = 'guest'; X.reset(); X.setMode('guest'); try { sessionStorage.setItem('pm.bt.rejoin', code); } catch (e) { } waitSheet(m.rejoin ? 'Back at the table. Catching up…' : 'You are in ' + esc(m.host || 'the host') + '’s game. Waiting for the next deal…'); }
    else if (m.t === 'wait') waitSheet(m.msg || 'Waiting for the host to deal…');
    else if (m.t === 'full') { X.openSheet('<h2>Table full</h2><p class="lead">All the seats are taken right now.</p><div class="sheetbtns"><button class="act raise" id="mpOk"><span>OK</span></button></div>', 'bts', true); $('#mpOk').onclick = leave; }
    else if (m.t === 'bye') { S.left = true; X.openSheet('<h2>Table closed</h2><p class="lead">' + esc(m.why || 'The host left.') + '</p><div class="sheetbtns"><button class="act raise" id="mpOk"><span>OK</span></button></div>', 'bts', false); $('#mpOk').onclick = leave; }
    else if (m.t === 'deal') queue(() => X.guest.deal(m), true);
    else if (m.t === 'sync') queue(() => X.guest.sync(m), true);
    else if (m.t === 'ev') queue(() => X.guest.event(m));
    else if (m.t === 'turn') queue(() => X.guest.turn(m));
    else if (m.t === 'emo' && m.seat > 0) X.bubble(m.seat, String(m.e).slice(0, 30), 2200);
  }
  /* host messages are handled one at a time, in order; a fresh deal or sync restarts the line (an old turn may still be waiting for a tap) */
  function queue(fn, reset) { if (reset) S.gq = Promise.resolve(); S.gq = S.gq.then(fn).catch(e => { if (e !== 'stale') console.error(e); }); }
  function waitSheet(msg) { X.openSheet('<h2>Big Two <em>together</em></h2><p class="lead">' + msg + '</p><div class="sheetbtns"><button class="act ghost" id="mpLeave"><span>Leave table</span></button></div>', 'bts', false); $('#mpLeave').onclick = leave; }
  function lost(code) {
    X.openSheet('<h2>Connection lost</h2><p class="lead">The link to the host dropped. If their table is still open you can sit back down where you were.</p><div class="sheetbtns"><button class="act ghost" id="mpLeave"><span>Leave</span></button><button class="act raise" id="mpRe"><span>Reconnect</span></button></div>', 'bts', false);
    $('#mpLeave').onclick = leave; $('#mpRe').onclick = () => { S.left = false; S.conn = null; guestJoin(code, true); };
  }
  function leave() { S.left = true; try { if (S.conn) { S.conn.onclose = null; S.conn.send({ t: 'bye' }); S.conn.close(); } } catch (e) { } try { sessionStorage.removeItem('pm.bt.rejoin'); } catch (e) { } location.replace(location.pathname + location.search); }
  function guestMenu() {
    X.openSheet('<h2>You are at <em>' + 'a friend’s' + '</em> table</h2><p class="lead">The host runs the game and sets the rules. You can say something to the table, or leave.</p><div class="sheetbtns"><button class="act ghost" id="mpLeave"><span>Leave table</span></button><button class="act raise" id="mpSay"><span>Say something</span></button></div>', 'bts', true);
    $('#mpLeave').onclick = leave; $('#mpSay').onclick = emoSheet;
  }

  /* ================= wiring ================= */
  X.install(api);
  const tools = $('.tools');
  if (tools) {
    const b = document.createElement('button'); b.className = 'ic'; b.id = 'bTogether'; b.title = 'Play with friends'; b.setAttribute('aria-label', 'Play with friends'); b.textContent = '👥';
    tools.insertBefore(b, $('#bPanel') || tools.firstChild);
    b.addEventListener('click', () => { if (S.role === 'guest') guestMenu(); else if (X.mode() === 'host') hostView0(); else lobby(); });
  }
  const hostView0 = () => { if (S.room) hostView(); else lobby(); };
  addEventListener('pagehide', () => { if (S.role === 'host') Object.values(S.peers).forEach(p => { try { p.conn.send({ t: 'bye', why: 'The host closed the table.' }); } catch (e) { } }); });

  // arriving from a friend's link
  const N0 = NET(); let code = ''; try { code = N0 ? N0.hashCode() : ''; } catch (e) { }
  let again = ''; try { again = sessionStorage.getItem('pm.bt.rejoin') || ''; } catch (e) { }
  if (!code && again && N0 && N0.supported) lost(again);   // the page was reloaded while sitting at a friend's table
  if (code) { if (N0.supported) guestJoin(code); else { X.openSheet('<h2>Cannot join</h2><p class="lead">This browser cannot make peer-to-peer connections. Try Safari or Chrome.</p>', 'bts', false); } }
  PM.bigtwo.mpApi = { lobby, state: S, api, hostJoin };
})(window);
