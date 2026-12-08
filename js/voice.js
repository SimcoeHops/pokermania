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
    if (unlocked) return; const a = el(); if (!a) return; unlocked = true;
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

  function stop() { token++; if (curFin) curFin(); curFin = null; try { if (audio) audio.pause(); } catch (e) { /* ignore */ } }
  function one(url, maxMs) {
    return new Promise(res => {
      const a = el(); if (!a) return res(); let done = false, t = null;
      const fin = () => { if (done) return; done = true; clearTimeout(t); a.onended = a.onerror = null; if (curFin === fin) curFin = null; res(); };
      curFin = fin; t = setTimeout(fin, maxMs); a.onended = fin; a.onerror = fin;
      try { a.src = url; const p = a.play(); if (p && p.catch) p.catch(fin); } catch (e) { fin(); }
    });
  }
  /* play whole clips in order; a newer play() or stop() cancels this one. Resolves when finished or cancelled. */
  async function play(id, refs) {
    stop(); const p = packs[id], tk = token; if (!p) return;
    const list = (refs || []).filter(r => p.clips[r]); if (!list.length) return;
    list.slice(1).forEach(r => { try { root.fetch(p.clips[r].url).catch(() => { }); } catch (e) { /* ignore */ } }); // warm the cache for the rest of the chain
    for (let i = 0; i < list.length; i++) {
      if (tk !== token) return; await one(p.clips[list[i]].url, (p.clips[list[i]].ms || 6000) + 2500);
      if (tk !== token) return; if (i < list.length - 1) await new Promise(r => setTimeout(r, GAP));
    }
  }
  function want(on, id) { wanted = !!on; if (on) use(id); else stop(); }
  const rankName = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'], suitName = ['clubs', 'diamonds', 'hearts', 'spades'];
  const cardRef = c => 'card/card_' + rankName[c >> 2] + '_' + suitName[c & 3];

  PM.voice = { use, want, status, lookup, has, dur, play, stop, cardRef, unlock, _packs: packs, _build: build, get wanted() { return wanted; } };
})(typeof window !== 'undefined' ? window : globalThis);
