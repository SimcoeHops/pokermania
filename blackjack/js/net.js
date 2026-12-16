/* PokerMania Blackjack: play together on nearby phones, with no server.
   A browser-to-browser (WebRTC) connection is set up by swapping two short codes: the host shows a code (QR or text), the guest scans or pastes it
   and shows a reply code back. The WebRTC handshake is squeezed to ~200 characters so it fits a small, easy-to-scan QR code. */
(function (root) {
  'use strict';
  const BJ = root.BJ = root.BJ || {};
  const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  const PREFIX = 'PMBJ1:';
  const supported = typeof RTCPeerConnection !== 'undefined';

  /* ---------- the handshake codec: SDP <-> short code ---------- */
  const hex2b64 = h => btoa(h.match(/../g).map(x => String.fromCharCode(parseInt(x, 16))).join('')).replace(/=+$/, '');
  const b642hex = b => atob(b).split('').map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase();
  function pack(sdp) {
    const get = re => { const m = sdp.match(re); return m ? m[1].trim() : ''; };
    const ufrag = get(/a=ice-ufrag:(.+)/), pwd = get(/a=ice-pwd:(.+)/), fp = get(/a=fingerprint:sha-256 (.+)/).replace(/:/g, ''), setup = get(/a=setup:(\w+)/);
    const cands = [];
    (sdp.match(/a=candidate:.+/g) || []).forEach(l => { const p = l.trim().split(/\s+/); if ((p[2] || '').toLowerCase() !== 'udp') return; const t = p[p.indexOf('typ') + 1]; if (t !== 'host' && t !== 'srflx') return; cands.push(p[4] + ',' + p[5] + ',' + (t === 'host' ? 'h' : 's')); });
    return PREFIX + [ufrag, pwd, hex2b64(fp), setup === 'actpass' ? 'a' : setup === 'passive' ? 'p' : 'c', cands.join(';')].join('|');
  }
  function unpack(code, type) {
    code = String(code || '').trim().replace(/\s+/g, ''); if (code.indexOf(PREFIX) !== 0) throw new Error('That is not a table code.');
    const [ufrag, pwd, fp, s, cs] = code.slice(PREFIX.length).split('|'); if (!ufrag || !pwd || !fp) throw new Error('That table code looks incomplete.');
    const fph = b642hex(fp).match(/../g).join(':'), setup = s === 'a' ? 'actpass' : s === 'p' ? 'passive' : 'active';
    const cl = (cs || '').split(';').filter(Boolean).map((c, i) => { const [ip, port, t] = c.split(','); return 'a=candidate:' + (i + 1) + ' 1 udp ' + (t === 'h' ? 2113937151 - i : 1677729535 - i) + ' ' + ip + ' ' + port + ' typ ' + (t === 'h' ? 'host' : 'srflx') + (t === 's' ? ' raddr 0.0.0.0 rport 0' : ''); });
    return { type, sdp: ['v=0', 'o=- 1 1 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', 'a=ice-ufrag:' + ufrag, 'a=ice-pwd:' + pwd, 'a=fingerprint:sha-256 ' + fph, 'a=setup:' + setup, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144'].concat(cl, ['a=end-of-candidates']).join('\r\n') + '\r\n' };
  }
  const gather = (pc, ms) => new Promise(res => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, ms || 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });

  /* ---------- a connection: JSON messages over a data channel ---------- */
  function wrap(pc, ch) {
    const c = { pc, ch, away: false, onaway: null, onmsg: null, onclose: null, onopen: null, open: false, last: Date.now(), closed: false };
    c.send = o => { try { if (ch.readyState === 'open') ch.send(JSON.stringify(o)); } catch (e) { } };
    const gone = () => { if (c.closed) return; c.closed = true; c.open = false; clearInterval(ping); c.onclose && c.onclose(); };
    c.close = () => { try { ch.close(); pc.close(); } catch (e) { } gone(); };
    ch.onopen = () => { c.open = true; c.last = Date.now(); c.onopen && c.onopen(); };
    ch.onclose = gone; pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') gone(); };
    ch.onmessage = e => { if (typeof e.data !== 'string' || e.data.length > 60000) return; c.last = Date.now(); if (c.away) { c.away = false; c.onaway && c.onaway(false); } let m; try { m = JSON.parse(e.data); } catch (er) { return; } if (m.t === '_ping') return c.send({ t: '_pong' }); if (m.t === '_pong') return; c.onmsg && c.onmsg(m); };
    if (ch.readyState === 'open') { c.open = true; setTimeout(() => c.onopen && c.onopen(), 0); }
    const ping = setInterval(() => { if (c.open) { c.send({ t: '_ping' }); const q = Date.now() - c.last; if (q > 12000 && !c.away) { c.away = true; c.onaway && c.onaway(true); } if (q > 90000) { c.close(); } } }, 5000);
    return c;
  }

  /* host side: make an invitation, then accept the guest's reply code */
  async function invite() {
    const pc = new RTCPeerConnection(ICE), ch = pc.createDataChannel('bj', { ordered: true }), conn = wrap(pc, ch);
    await pc.setLocalDescription(await pc.createOffer()); await gather(pc);
    const code = pack(pc.localDescription.sdp);
    return { code, conn, accept: async reply => { await pc.setRemoteDescription(unpack(reply, 'answer')); } };
  }
  /* guest side: take the host's code, return the reply code and the connection */
  async function join(code) {
    const pc = new RTCPeerConnection(ICE); let conn = null; const got = new Promise(res => { pc.ondatachannel = e => { conn = wrap(pc, e.channel); res(conn); }; });
    await pc.setRemoteDescription(unpack(code, 'offer')); await pc.setLocalDescription(await pc.createAnswer()); await gather(pc);
    return { reply: pack(pc.localDescription.sdp), ready: got, pc };
  }

  /* ---------- QR codes: show and scan ---------- */
  function qrSvg(text, px) { if (typeof qrcode === 'undefined') return ''; const q = qrcode(0, 'L'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 3, scalable: true }); }
  let scanStream = null;
  async function scan(videoEl, onCode) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof jsQR === 'undefined') throw new Error('no camera');
    stopScan(); scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    videoEl.srcObject = scanStream; videoEl.setAttribute('playsinline', ''); await videoEl.play();
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }); let live = true;
    const tick = () => { if (!live || !scanStream) return; if (videoEl.readyState >= 2 && videoEl.videoWidth) { const w = 480, h = Math.round(480 * videoEl.videoHeight / videoEl.videoWidth); cv.width = w; cv.height = h; cx.drawImage(videoEl, 0, 0, w, h); const r = jsQR(cx.getImageData(0, 0, w, h).data, w, h); if (r && r.data.indexOf(PREFIX) === 0) { live = false; stopScan(); onCode(r.data); return; } } setTimeout(tick, 120); };
    tick(); return () => { live = false; stopScan(); };
  }
  function stopScan() { if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; } }

  /* ---------- share-a-link handshake: a small relay (Cloudflare Worker) passes the two connection messages, so a friend just taps a link ---------- */
  /* The relay only passes two small handshake messages between browsers (no game data, no accounts, no logging of play). To use your own, deploy worker/relay.js (see worker/README.md) and set window.PM_RELAY before this file loads. */
  const RELAY = root.PM_RELAY || 'https://pokermania-relay.probably.workers.dev';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function api(path, opt) {
    opt = opt || {}; const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    try { const r = await fetch(RELAY + path, { method: opt.body ? 'POST' : 'GET', body: opt.body ? JSON.stringify(opt.body) : undefined, headers: opt.body ? { 'content-type': 'text/plain' } : undefined, signal: ctl.signal }); let j = {}; try { j = await r.json(); } catch (e) { } return { status: r.status, j }; }
    finally { clearTimeout(t); }
  }
  let iceCache = null;
  async function iceCfg(room) {   // STUN plus TURN relay credentials from the Worker (for a live room), falling back to plain STUN
    if (iceCache && iceCache.room === room && Date.now() - iceCache.t < 3000000) return iceCache.v;
    try { const { j } = await api('/ice?room=' + encodeURIComponent(room || '')); if (j.iceServers && j.iceServers.length) { iceCache = { room, t: Date.now(), v: { iceServers: j.iceServers } }; return iceCache.v; } } catch (e) { }
    return ICE;
  }
  const relayUp = async () => { try { const r = await api('/'); return r.status === 200 && r.j.ok; } catch (e) { return false; } };
  const linkFor = code => location.href.split('#')[0].split('?')[0] + '#join=' + code;
  const parseCode = txt => { const m = String(txt || '').match(/join=([A-Za-z2-9]{6})\b/) || String(txt || '').trim().match(/^([A-Za-z2-9]{6})$/); return m ? m[1].toUpperCase() : ''; };
  const token = () => { try { let t = localStorage.getItem('pm.tok'); if (!t || t.length < 12) { t = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => (x % 36).toString(36)).join(''); localStorage.setItem('pm.tok', t); } return t; } catch (e) { return 'x' + Math.random().toString(36).slice(2, 12); } };   // who this phone is: a name is not a credential
  const hashCode = () => { let c = parseCode(location.hash); try { if (c) sessionStorage.setItem('pm.joincode', c); else c = sessionStorage.getItem('pm.joincode') || null; } catch (e) { } return c; };   // kept for the tab so an update reload cannot lose it
  const clearHash = () => { try { setTimeout(() => { try { sessionStorage.removeItem('pm.joincode'); } catch (e) { } }, 60000); } catch (e) { } try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) { } };
  async function roomOpen(name) { const r = await api('/room', { body: { name } }); if (!r.j.room) throw new Error('relay'); return { code: r.j.room, key: r.j.key, link: linkFor(r.j.room) }; }
  /* host: collect waiting guests and answer each one. onConn(conn, name) gets a live connection; the guest then sends {t:'join'} on it */
  function roomWatch(room, onConn, onPending, onEnd) {
    let stop = false, busy = 0; const seen = {};
    const accept = async g => {
      if (busy >= 4) return; busy++;   // a flood of offers never opens more than a few connections at once
      const pc = new RTCPeerConnection(await iceCfg(room.code)); let got = false;
      setTimeout(() => { busy--; if (!got) { try { pc.close(); } catch (e) { } } }, 25000);
      pc.ondatachannel = e => { got = true; onConn(wrap(pc, e.channel), g.name); };
      await pc.setRemoteDescription({ type: 'offer', sdp: g.offer }); await pc.setLocalDescription(await pc.createAnswer()); await gather(pc, 3500);
      await api('/room/' + room.code + '/answer/' + g.gid + '?key=' + room.key, { body: { answer: pc.localDescription.sdp } });
    };
    (async () => { while (!stop) { try { const r = await api('/room/' + room.code + '/inbox?key=' + room.key); if (r.status === 404 || r.status === 403) { stop = true; try { onEnd && onEnd(); } catch (e) { } break; } if (onPending) onPending(+r.j.pending || 0); for (const g of r.j.guests || []) { if (seen[g.gid]) continue; if (busy >= 4) break; seen[g.gid] = 1; accept(g).catch(() => { }); } } catch (e) { } await sleep(2500); } })();
    const bye = () => { try { if (!stop) navigator.sendBeacon(RELAY + '/room/' + room.code + '/close?key=' + room.key, '{}'); } catch (e) { } };
    addEventListener('pagehide', bye);   // closing the page closes the room, so late taps on the link say so instead of hanging
    return { stop: () => { stop = true; removeEventListener('pagehide', bye); api('/room/' + room.code + '/close?key=' + room.key, { body: {} }).catch(() => { }); } };
  }
  /* guest: leave an offer in the room, wait for the host's answer, return the connection */
  /* guest: tell the room 'someone opened your link' while they pick a name; keeps pinging until stop() */
  const myGid = () => { try { let g = sessionStorage.getItem('pm.gid'); if (!g) { g = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => (x % 36).toString(36)).join(''); sessionStorage.setItem('pm.gid', g); } return g; } catch (e) { return Array.from(crypto.getRandomValues(new Uint8Array(8)), x => (x % 36).toString(36)).join(''); } };
  function roomPeek(code) { let stop = false; const gid = myGid(), ping = () => { if (!stop) api('/room/' + code + '/peek', { body: { gid } }).catch(() => { }); }; ping(); const iv = setInterval(ping, 20000); return { stop: () => { stop = true; clearInterval(iv); } }; }
  async function roomJoin(code, name) {
    const info = await api('/room/' + code + '/info'); if (info.status !== 200) throw new Error('That table is not open any more. Ask your friend for a fresh link.');
    const gid = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => (x % 36).toString(36)).join('');
    const pc = new RTCPeerConnection(await iceCfg(code)), ch = pc.createDataChannel('bj', { ordered: true }), conn = wrap(pc, ch);
    await pc.setLocalDescription(await pc.createOffer()); await gather(pc, 3500);
    const j = await api('/room/' + code + '/join', { body: { gid, pk: myGid(), name, offer: pc.localDescription.sdp } }); if (j.status !== 200) { pc.close(); throw new Error(j.status === 429 ? 'The table is busy. Try again in a moment.' : 'Could not reach that table.'); }
    for (let i = 0; i < 40; i++) { const a = await api('/room/' + code + '/answer/' + gid); if (a.j.answer) { await pc.setRemoteDescription({ type: 'answer', sdp: a.j.answer }); return { conn, pc, hostName: info.j.name || '', hostLive: !!info.j.live }; } if (a.status === 404) break; await sleep(1000); }
    pc.close(); throw new Error('The host did not answer. Their phone must have the table open.');
  }
  async function share(link, text) {
    try { if (navigator.share) { await navigator.share({ title: 'PokerMania', text, url: link }); return 'shared'; } } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    try { await navigator.clipboard.writeText(link); return 'copied'; } catch (e) { return 'manual'; }
  }

  BJ.net = { roomPeek, supported, invite, join, pack, unpack, qrSvg, scan, stopScan, PREFIX, relayUp, roomOpen, roomWatch, roomJoin, share, linkFor, parseCode, hashCode, clearHash, token, RELAY };
})(window);

/* iPhone Safari can leave the page scrolled a little (after the keyboard, a sheet or the toolbar changes): the header slides off the top and a gap opens at the bottom. The page is locked in place and snapped back whenever that happens. */
(function () {
  const fix = () => { if (window.scrollY || window.scrollX || document.documentElement.scrollTop || document.body.scrollTop) window.scrollTo(0, 0); document.documentElement.style.setProperty('--ah', (window.visualViewport ? window.visualViewport.height : window.innerHeight) + 'px'); };
  ['scroll', 'resize', 'orientationchange', 'focusout', 'pageshow', 'visibilitychange'].forEach(e => window.addEventListener(e, () => { fix(); setTimeout(fix, 120); }));
  if (window.visualViewport) { visualViewport.addEventListener('resize', fix); visualViewport.addEventListener('scroll', fix); }
  fix();
})();
