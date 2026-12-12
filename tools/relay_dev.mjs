/* Runs worker/relay.js on your own machine (no Cloudflare needed) so the invite-link flow can be tried and tested offline.
   Usage: node tools/relay_dev.mjs [port]   then open the game with  window.PM_RELAY = 'http://localhost:8787'  set before net.js loads. */
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const mod = await import(pathToFileURL(path.resolve(path.dirname(new URL(import.meta.url).pathname), '../worker/relay.js')).href);

class Storage {   // just enough of the Durable Object storage API
  constructor() { this.m = new Map(); }
  async get(k) { return this.m.get(k); }
  async put(k, v) { this.m.set(k, v); }
  async delete(k) { if (Array.isArray(k)) k.forEach(x => this.m.delete(x)); else this.m.delete(k); }
  async deleteAll() { this.m.clear(); }
  async setAlarm() { }
  async list({ prefix }) { const o = new Map(); for (const [k, v] of this.m) if (k.startsWith(prefix || '')) o.set(k, v); return o; }
}
const rooms = new Map();
const env = { ROOM: { idFromName: n => n, get: id => { if (!rooms.has(id)) rooms.set(id, new mod.Room({ storage: new Storage() })); const r = rooms.get(id); return { fetch: (u, o) => r.fetch(new Request(u, o)) }; } } };

export function start(port) {
  return new Promise(res => {
    const srv = http.createServer(async (rq, rs) => {
      const chunks = []; for await (const c of rq) chunks.push(c); const body = Buffer.concat(chunks).toString();
      const r = await mod.default.fetch(new Request('http://relay' + rq.url, { method: rq.method, body: rq.method === 'POST' ? body : undefined }), env);
      const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); rs.writeHead(r.status, h); rs.end(Buffer.from(await r.arrayBuffer()));
    }).listen(port, () => res(srv));
  });
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const port = +process.argv[2] || 8787; await start(port); console.log('relay on http://localhost:' + port); }
