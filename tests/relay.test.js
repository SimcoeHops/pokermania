/* relay Worker: room lifecycle, pending-join cap, TURN credentials only for a live room, bad input never 500s */
const fs = require('fs'), os = require('os'), path = require('path');
const tmp = path.join(os.tmpdir(), 'relay_' + process.pid + '.mjs'); fs.writeFileSync(tmp, fs.readFileSync(path.join(__dirname, '../worker/relay.js'), 'utf8'));
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
(async () => {
  const mod = await import('file://' + tmp), { Room } = mod, W = mod.default;
  const store = new Map(), state = { storage: { get: async k => store.get(k), put: async (k, v) => { store.set(k, v); }, delete: async k => { [].concat(k).forEach(x => store.delete(x)); }, deleteAll: async () => store.clear(), setAlarm: async () => { }, list: async ({ prefix }) => { const m = new Map(); store.forEach((v, k) => { if (k.startsWith(prefix)) m.set(k, v); }); return m; } } };
  const room = new Room(state), call = (op, body, q) => room.fetch(new Request('https://room/' + op + (q || ''), { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined })).then(async r => ({ s: r.status, j: await r.json() }));
  const init = await call('init', { name: 'Host' }); ok(init.s === 200 && init.j.key, 'room opens with a key');
  const info = await call('info'); ok(info.j.live === true, 'a fresh room counts as live (the host fetches its own credentials)');
  for (let i = 0; i < 20; i++) await call('peek', { gid: 'guest' + String(i).padStart(3, '0') });
  const inbox = await call('inbox', null, '?key=' + init.j.key); ok(inbox.j.pending > 0 && inbox.j.pending <= 12, 'pending count is capped (' + inbox.j.pending + ')');
  ok((await call('inbox', null, '?key=nope')).s === 403, 'inbox needs the host key');
  ok((await call('join', { gid: 'abc123', offer: 'junk' })).s === 400, 'a bad offer is refused');
  const bad = await W.fetch(new Request('https://x/room', { method: 'POST', body: '{{{' }), {}); ok(bad.status === 400, 'a malformed create body is a 400, not a 500');
  const noTurn = await W.fetch(new Request('https://x/ice?room=ABCDEF'), { ROOM: { idFromName: () => 1, get: () => ({ fetch: async () => new Response('{}', { status: 404 }) }) }, TURN_KEY_ID: 'k', TURN_TOKEN: 't' }); ok((await noTurn.json()).turn === false, 'no relay credentials for a room that does not exist');
  const stale = await W.fetch(new Request('https://x/ice?room=ABCDEF'), { ROOM: { idFromName: () => 1, get: () => ({ fetch: async () => new Response(JSON.stringify({ ok: true, live: false }), { status: 200 }) }) }, TURN_KEY_ID: 'k', TURN_TOKEN: 't' }); ok((await stale.json()).turn === false, 'no relay credentials for a room whose host has gone quiet');
  { const st = new Map(), stt = { storage: { get: async k => st.get(k), put: async (k, v) => { st.set(k, v); }, delete: async k => { [].concat(k).forEach(x => st.delete(x)); }, deleteAll: async () => st.clear(), list: async o => { const m = new Map(); st.forEach((v, k) => { if (k.indexOf((o && o.prefix) || '') === 0) m.set(k, v); }); return m; }, setAlarm: async () => { } } }, sr = new Room(stt);
    const tk = k => sr.fetch(new Request('https://room/_tick', { method: 'POST', body: JSON.stringify({ kind: k }) }));
    await tk('rooms'); await tk('rooms'); await tk('joins'); ok((await tk('x')).status === 400, 'only rooms and joins can be counted');
    const sj = await (await sr.fetch(new Request('https://room/_stats'))).json(); ok(sj.days.length === 1 && sj.days[0].rooms === 2 && sj.days[0].joins === 1 && Object.keys(sj.days[0]).join() === 'd,rooms,joins', 'daily totals are just a date and two numbers: ' + JSON.stringify(sj.days[0])); }
  fs.unlinkSync(tmp); process.exit(fail ? 1 : 0);
})();
