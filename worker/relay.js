/* PokerMania relay: a tiny mailbox that lets two phones find each other from a shared link.
   It only passes the two WebRTC connection messages (offer, answer) and hands out TURN relay credentials.
   No game data, no accounts. Rooms are forgotten after six hours.
   Bindings: ROOM (Durable Object, class Room). Optional secrets: TURN_KEY_ID, TURN_TOKEN (Cloudflare Realtime TURN). */

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, CORS) });
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', TTL = 6 * 3600 * 1000, MAXBODY = 24000;
const hits = new Map();   // best-effort per-address limiter (per Worker instance): enough to blunt a loop, cheap enough to ignore
function limited(req, kind, max) { const ip = req.headers.get('cf-connecting-ip') || 'x', k = kind + ip, now = Date.now(), h = (hits.get(k) || []).filter(t => now - t < 60000); h.push(now); hits.set(k, h); if (hits.size > 5000) { let n = 0; for (const key of hits.keys()) { hits.delete(key); if (++n > 1250) break; } } return h.length > max; }
const clean = s => String(s == null ? '' : s).replace(/[<>&"'`]/g, '').slice(0, 24);

function newCode() { const b = crypto.getRandomValues(new Uint8Array(6)); return Array.from(b, x => ALPH[x % ALPH.length]).join(''); }

const turnCache = new Map();   // room code -> { j, exp }: one credential mint per room per 20 minutes, whoever asks
async function ice(env, ok, code) {
  const stun = { urls: ['stun:stun.cloudflare.com:3478'] };
  if (!ok || !env.TURN_KEY_ID || !env.TURN_TOKEN) return json({ iceServers: [stun], turn: false });   // no live room, no relay credentials
  const hit = turnCache.get(code); if (hit && hit.exp > Date.now()) return json(hit.j);
  try {
    const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.TURN_KEY_ID + '/credentials/generate-ice-servers', { method: 'POST', headers: { authorization: 'Bearer ' + env.TURN_TOKEN, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: 1800 }) });
    if (!r.ok) throw new Error('turn ' + r.status);
    const j = await r.json(), list = [].concat(j.iceServers || []);
    const out = { iceServers: list.length ? list : [stun], turn: list.length > 0 }; if (list.length) { if (turnCache.size > 500) turnCache.clear(); turnCache.set(code, { j: out, exp: Date.now() + 20 * 60000 }); }
    return json(out);
  } catch (e) { return json({ iceServers: [stun], turn: false }); }
}

/* anonymous daily counters (rooms opened, guests joined), kept in one Durable Object; never throws into the request */
function tick(env, ctx, kind) { try { const q = env.ROOM.get(env.ROOM.idFromName('_stats')).fetch('https://room/_tick', { method: 'POST', body: JSON.stringify({ kind }) }).catch(() => { }); if (ctx && ctx.waitUntil) ctx.waitUntil(q); } catch (e) { /* counting must never break a game */ } }
export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const u = new URL(req.url), p = u.pathname.split('/').filter(Boolean);
    try {
      if (!p.length) return json({ ok: true, service: 'pokermania-relay' });
      if (p[0] === 'stats' && req.method === 'GET') {   // daily totals only: how many rooms were opened and how many guests joined. No IPs, names or codes are kept.
        if (limited(req, 'stats', 30)) return json({ error: 'slow down' }, 429);
        const r = await env.ROOM.get(env.ROOM.idFromName('_stats')).fetch('https://room/_stats'); return new Response(r.body, { status: r.status, headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, CORS) });
      }
      if (p[0] === 'ice') {
        if (limited(req, 'ice', 20)) return json({ error: 'slow down' }, 429);
        const code = String(u.searchParams.get('room') || '').toUpperCase(); let live = false;
        if (/^[A-Z2-9]{6}$/.test(code)) { const ri = await env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://room/info'); live = ri.status === 200 && (await ri.json()).live === true; }   // relay credentials only for a room whose host is actually there
        return ice(env, live, code);
      }
      if (p[0] === 'room' && p.length === 1 && req.method === 'POST') {
        if (limited(req, 'new', 12)) return json({ error: 'slow down' }, 429);
        let body = {}; try { body = JSON.parse((await req.text()).slice(0, 2000) || '{}'); } catch (e) { return json({ error: 'bad json' }, 400); }
        if (!body || typeof body !== 'object') body = {};
        for (let i = 0; i < 6; i++) {
          const code = newCode(), r = await env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ name: clean(body.name) }) });
          if (r.status === 200) { const j = await r.json(); tick(env, ctx, 'rooms'); return json({ room: code, key: j.key }); }
        }
        return json({ error: 'busy' }, 503);
      }
      if (p[0] === 'room' && p.length >= 2) {
        const code = p[1].toUpperCase(); if (!/^[A-Z2-9]{6}$/.test(code)) return json({ error: 'bad code' }, 400);
        if (limited(req, 'roomfwd', 150)) return json({ error: 'slow down' }, 429);
        if (p[2] === 'peek' && limited(req, 'peek', 15)) return json({ error: 'slow down' }, 429);   // one guest pings every 20 s; this only blunts a forged flood
        let body; if (req.method === 'POST') { body = await req.text(); if (body.length > MAXBODY) return json({ error: 'too big' }, 413); }
        const r = await env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://room/' + p.slice(2).join('/') + u.search, { method: req.method, body });
        if (p[2] === 'join' && req.method === 'POST' && r.status === 200) tick(env, ctx, 'joins');
        return new Response(r.body, { status: r.status, headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, CORS) });
      }
    } catch (e) { return json({ error: 'oops' }, 500); }
    return json({ error: 'not found' }, 404);
  }
};

export class Room {
  constructor(state) { this.st = state; this.s = state.storage; this.seen = 0; }
  async fetch(req) {
    const u = new URL(req.url), path = u.pathname.split('/').filter(Boolean), s = this.s, now = Date.now(), ok = (o, c) => json(o, c);
    if (path[0] === '_tick' && req.method === 'POST') {   // the stats object: one integer per kind per UTC day
      let k = ''; try { k = JSON.parse((await req.text()) || '{}').kind; } catch (e) { } if (k !== 'rooms' && k !== 'joins') return ok({ error: 'bad' }, 400);
      const key = 'd:' + new Date(now).toISOString().slice(0, 10) + ':' + k; await s.put(key, ((await s.get(key)) || 0) + 1); return ok({ ok: true });
    }
    if (path[0] === '_stats') {
      const all = await s.list({ prefix: 'd:' }), days = {}, old = []; const cut = new Date(now - 90 * 864e5).toISOString().slice(0, 10);
      all.forEach((v, key) => { const [, d, k] = key.split(':'); if (d < cut) { old.push(key); return; } (days[d] = days[d] || { d, rooms: 0, joins: 0 })[k] = v; });
      if (old.length) await s.delete(old);
      return ok({ days: Object.values(days).sort((a, b) => (a.d < b.d ? 1 : -1)) });
    }
    let meta = await s.get('meta'); if (meta && now > meta.exp) { await s.deleteAll(); meta = null; }
    const op = path[0], authed = () => meta && u.searchParams.get('key') === meta.key;
    let body = {}; if (req.method === 'POST') { try { body = JSON.parse((await req.text()) || '{}'); } catch (e) { return ok({ error: 'bad json' }, 400); } }
    if (op === 'init') {
      if (meta) return ok({ error: 'taken' }, 409);
      meta = { key: crypto.randomUUID(), name: clean(body.name), exp: now + TTL, born: now }; await s.put('meta', meta); await s.setAlarm(now + TTL + 60000); return ok({ key: meta.key });
    }
    if (!meta) return ok({ error: 'closed' }, 404);
    if (op === 'info') return ok({ ok: true, name: meta.name, live: now - this.seen < 15000 || now - (meta.born || 0) < 90000 });   // a fresh room counts as live so the host can fetch its own credentials before its first poll
    if (op === 'join') {   // a guest leaves their offer
      const gid = String(body.gid || ''), offer = String(body.offer || ''); if (!/^[a-z0-9]{6,24}$/.test(gid) || !offer || offer.length > 12000 || offer.indexOf('v=0') !== 0) return ok({ error: 'bad' }, 400);
      const q = await s.list({ prefix: 'in:' }); if (q.size >= 12) return ok({ error: 'busy' }, 429);
      await s.put('in:' + gid, { gid, name: clean(body.name), offer, t: now }); const pg = String(body.pk || ''); if (/^[a-z0-9]{6,24}$/.test(pg)) await s.delete('pk:' + pg); return ok({ ok: true });
    }
    if (op === 'peek') {   // a guest opened the link and is still choosing a name: the host shows "pending join" (no name, no game data)
      const gid = String(body.gid || ''); if (!/^[a-z0-9]{6,24}$/.test(gid)) return ok({ error: 'bad' }, 400);
      const q = await s.list({ prefix: 'pk:' }); if (q.size >= 24) return ok({ ok: true });
      await s.put('pk:' + gid, { t: now }); return ok({ ok: true });
    }
    if (op === 'inbox') {   // the host collects waiting guests
      if (!authed()) return ok({ error: 'no' }, 403); this.seen = now;
      const q = await s.list({ prefix: 'in:' }), out = []; const dead = [];
      q.forEach((v, k) => { if (now - v.t < 120000) out.push(v); else dead.push(k); });
      const pk = await s.list({ prefix: 'pk:' }); let pending = 0; pk.forEach((v, k) => { if (now - v.t < 50000) pending++; else dead.push(k); });   // a peek lapses after ~50s unless the guest keeps pinging
      if (dead.length) await s.delete(dead);   // an offer is removed when it is answered or goes stale, not when it is read
      return ok({ guests: out, pending: Math.min(pending, Math.max(0, 12 - out.length)) });
    }
    if (op === 'answer' && path[1]) {
      const gid = path[1]; if (!/^[a-z0-9]{6,24}$/.test(gid)) return ok({ error: 'bad' }, 400);
      if (req.method === 'POST') { if (!authed()) return ok({ error: 'no' }, 403); await s.put('an:' + gid, String(body.answer || '')); await s.delete('in:' + gid); return ok({ ok: true }); }
      const a = await s.get('an:' + gid); return a ? ok({ answer: a }) : ok({ wait: true }, 202);   // an answer can be fetched again if the first response was lost
    }
    if (op === 'close' && req.method === 'POST') { if (!authed()) return ok({ error: 'no' }, 403); await s.deleteAll(); return ok({ ok: true }); }
    return ok({ error: 'not found' }, 404);
  }
  async alarm() { await this.s.deleteAll(); }
}
