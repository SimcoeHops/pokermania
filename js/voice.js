/* Recorded dealer voices: assets/voice/<dealer>/manifest.json lists whole clips (asides, quips, names, cards, fixed phrases).
   Nothing is spliced into a sentence: a beat of dealer talk is either one clip, or a short chain of complete clips.
   No manifest means the caller falls back to the browser voice; a missing clip means that beat is text only. */
(function (root) {
  'use strict';
  const PM = root.PM, BASE = 'assets/voice/', GAP = 110;
  const packs = {}; // dealer id -> { state: 'loading' | 'ok' | 'none', clips: { 'dir/file': {url, ms} }, text: { normalised text: 'dir/file' } }
  let audio = null, token = 0, curFin = null, wanted = false, unlocked = false;
  const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const el = () => { if (!audio && typeof root.Audio === 'function') { audio = new root.Audio(); audio.preload = 'auto'; audio.volume = 0.95; } return audio; };

  function unlock() { // iOS only lets an audio element play after a touch has started it once
    if (unlocked) return; unlocked = true; try { const c = ac(); if (c) { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); } } catch (e) { /* ignore */ }
    const a = el(); if (!a) return;
    try { a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='; const p = a.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { /* ignore */ }
  }
  if (root.document) ['pointerdown', 'touchend', 'keydown'].forEach(ev => root.document.addEventListener(ev, unlock, { once: true, passive: true, capture: true }));

  function build(id, m) {
    const pk = { state: 'ok', clips: {}, text: {} }, list = Array.isArray(m) ? m : (m.clips || m.entries || m.items || Object.keys(m).map(k => m[k]).find(v => Array.isArray(v) && v[0] && v[0].path) || []);
    list.forEach(c => {
      if (!c || !c.path || c.omitted) return;
      let p = String(c.path).replace(/^\.?\//, ''); const k = p.indexOf(id + '/'); const rel = k >= 0 ? p.slice(k + id.length + 1) : p;
      const seg = rel.replace(/\.mp3$/i, '').split('/'); if (seg.length < 2) return;
      const key = seg.slice(-2).join('/');
      pk.clips[key] = { url: BASE + id + '/' + rel, ms: +c.duration_ms || 0 };
      if (c.text && /^(aside|quip)\//.test(key)) pk.text[norm(c.text)] = key;
    });
    return Object.keys(pk.clips).length ? pk : { state: 'none', clips: {}, text: {} };
  }
  function use(id) {
    if (!id || packs[id] || typeof root.fetch !== 'function') return;
    packs[id] = { state: 'loading', clips: {}, text: {} };
    root.fetch(BASE + id + '/manifest.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw 0; return r.json(); })
      .then(m => { packs[id] = build(id, m); }).catch(() => { packs[id] = { state: 'none', clips: {}, text: {} }; });
  }
  const status = id => (packs[id] ? packs[id].state : 'idle');
  const lookup = (id, text) => { const p = packs[id]; return p && p.text[norm(text)] || null; };
  const has = (id, ref) => !!(packs[id] && packs[id].clips[ref]);
  const dur = (id, refs) => { const p = packs[id]; if (!p) return 0; const ok = (refs || []).filter(r => p.clips[r]); return ok.reduce((s, r) => s + p.clips[r].ms, 0) + Math.max(0, ok.length - 1) * GAP; };

  /* Clips play through WebAudio, so they mix with the casino sound effects instead of being paused by them (on iOS only one <audio>
     element can play at a time, and starting another sound stops it). Without WebAudio, or if a clip will not decode, an <audio> element is the fallback. */
  const AC = root.AudioContext || root.webkitAudioContext; let ctx = null, gain = null, curStop = null; const bufs = new Map();
  function ac() {
    if (!AC) return null;
    if (!ctx) { try { ctx = new AC(); gain = ctx.createGain(); gain.gain.value = 0.95; gain.connect(ctx.destination); } catch (e) { ctx = null; return null; } }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* ignore */ } }
    return ctx;
  }
  function loadBuf(url) {
    if (bufs.has(url)) return bufs.get(url); const c = ac();
    const p = c && typeof root.fetch === 'function' ? root.fetch(url).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(ab => new Promise((res, rej) => { c.decodeAudioData(ab, res, rej); })).catch(() => null) : Promise.resolve(null);
    bufs.set(url, p); if (bufs.size > 150) bufs.delete(bufs.keys().next().value); return p;
  }
  function stop() { token++; queue = []; if (curFin) curFin(); curFin = null; try { if (curStop) curStop(); if (audio) audio.pause(); } catch (e) { /* ignore */ } curStop = null; }
  function one(url, maxMs) {
    return new Promise(async res => {
      let done = false, t = null; const a = el();
      const fin = () => { if (done) return; done = true; clearTimeout(t); if (a) a.onended = a.onerror = null; if (curFin === fin) curFin = null; res(); };
      curFin = fin;
      const b = await loadBuf(url); if (done) return;
      if (b && ctx) {
        try {
          const src = ctx.createBufferSource(); src.buffer = b; src.connect(gain); src.onended = fin; curStop = () => { try { src.onended = null; src.stop(); } catch (e) { /* ignore */ } };
          t = setTimeout(fin, b.duration * 1000 + 1500); if (PM.voice && PM.voice._log) PM.voice._log.push(url); src.start(0); return;
        } catch (e) { /* fall through to the element */ }
      }
      if (!a) return fin();
      t = setTimeout(fin, maxMs); a.onended = fin; a.onerror = fin;
      try { if (PM.voice && PM.voice._log) PM.voice._log.push(url); a.src = url; const p = a.play(); if (p && p.catch) p.catch(fin); } catch (e) { fin(); }
    });
  }
  /* play whole clips in order. By default a new line waits its turn behind the one still speaking (never cuts it off), keeping at most
     the last two waiting so the voice cannot fall far behind a fast game; { cut: true } (a tap, a new session) replaces everything. */
  let queue = [], pumping = false;
  async function chain(id, refs, tk) {
    const p = packs[id]; if (!p) return;
    const list = (refs || []).filter(r => p.clips[r]); if (!list.length) return;
    list.forEach(r => loadBuf(p.clips[r].url)); // decode the whole chain ahead of time so the joins are gapless
    for (let i = 0; i < list.length; i++) {
      if (tk !== token) return; await one(p.clips[list[i]].url, (p.clips[list[i]].ms || 6000) + 2500);
      if (tk !== token) return; if (i < list.length - 1) await new Promise(r => setTimeout(r, GAP));
    }
  }
  async function pump() {
    if (pumping) return; pumping = true;
    try { while (queue.length) { const it = queue.shift(); await chain(it.id, it.refs, token); } } finally { pumping = false; }
  }
  function play(id, refs, opt) {
    if (!packs[id] || !(refs || []).length) { if (opt && opt.cut) stop(); return; }
    if (opt && opt.cut) { stop(); queue = []; }
    queue.push({ id, refs }); if (queue.length > 2) queue.splice(0, queue.length - 2);
    pump();
  }
  const busy = () => pumping || queue.length > 0;
  function want(on, id) { wanted = !!on; if (on) use(id); else stop(); }
  const rankName = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'], suitName = ['clubs', 'diamonds', 'hearts', 'spades'];
  const cardRef = c => 'card/card_' + rankName[c >> 2] + '_' + suitName[c & 3];

  PM.voice = { use, want, status, lookup, has, dur, play, busy, stop, cardRef, unlock, _packs: packs, _log: null, _build: build, get wanted() { return wanted; } };
})(typeof window !== 'undefined' ? window : globalThis);
