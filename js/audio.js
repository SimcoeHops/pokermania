/* Synthesized casino sounds (WebAudio) – no audio files needed. */
(function (root) {
  'use strict';
  const PM = root.PM; let ctx = null, on = true, vol = 0.5;
  const ac = () => { if (!ctx) { try { ctx = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { return null; } } if (ctx.state === 'suspended') ctx.resume(); return ctx; };
  function noise(dur, f0, f1, q, gain, when) {
    const a = ac(); if (!a || !on) return; const t = a.currentTime + (when || 0);
    const n = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.2);
    const s = a.createBufferSource(); s.buffer = n; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = a.createGain(); g.gain.value = gain * vol; s.connect(f); f.connect(g); g.connect(a.destination); s.start(t);
  }
  function tone(freq, dur, type, gain, when, slide) {
    const a = ac(); if (!a || !on) return; const t = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain * vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  /* Recorded samples: assets/sfx/<name>.mp3 (+ _2, _3, _4 variants). Decoded into WebAudio buffers (reliable on iOS/Android once
     unlocked by a touch); falls back to HTMLAudio elements if fetch/decode is unavailable. Missing files fall back to synth. */
  const buffers = {}, elems = {}; let started = false;
  const COUNT = { deal: 6, flip: 6, chip: 4, chips: 4, check: 4, fold: 4, shuffle: 4, allin: 4, win: 4, lose: 3, turn: 1, turn_hi: 1, turn_lo: 1, drumroll: 1, sizzle: 4, potpush: 4, kaching: 4, reveal: 4, knock: 4, slide: 4, flop: 5, card: 5, shine: 4, cslide: 4, muck: 4, heatup: 3, onfire: 3, inferno: 3, snuff: 3, streakpop: 3 }, lastPick = {}; // takes per sound (assets/sfx/<name>[_n].mp3); six is plenty of variety, and the published page has a cap on file count
  const NAMES = ['deal', 'flip', 'chip', 'chips', 'check', 'fold', 'shuffle', 'allin', 'win', 'lose', 'turn', 'turn_hi', 'turn_lo', 'drumroll', 'sizzle', 'potpush', 'kaching', 'reveal', 'knock', 'slide', 'flop', 'card', 'shine', 'cslide', 'muck', 'heatup', 'onfire', 'inferno', 'snuff', 'streakpop'];   // a count of 0 = no recordings yet (nothing is fetched, the older sound plays instead): set it when the files are added to assets/sfx/
  const url = (n, i) => 'assets/sfx/' + n + (i > 1 ? '_' + i : '') + '.mp3';
  function sample(name, take) {
    if (!on) return true;
    const fixed = name.indexOf('turn') === 0 || name === 'drumroll';   // the your-turn tones are ONE sound at three pitches: never vary the take or the speed
    const a = ac(), bl = buffers[name];
    if (a && bl && bl.length) { const src = a.createBufferSource(); let k = take !== undefined ? take % bl.length : fixed ? 0 : Math.floor(Math.random() * bl.length); if (take === undefined && !fixed && bl.length > 1 && k === lastPick[name]) k = (k + 1 + Math.floor(Math.random() * (bl.length - 1))) % bl.length; lastPick[name] = k; src.buffer = bl[k]; if (src.playbackRate && !fixed) src.playbackRate.value = take !== undefined ? 1 : 0.96 + Math.random() * 0.08; /* never the same take twice in a row, and every play is a touch different */ const g = a.createGain(); g.gain.value = Math.min(1.5, vol * 2.2 * (fixed ? 1 : 0.9 + Math.random() * 0.2)); src.connect(g); g.connect(a.destination); src.start(0); return true; }
    const el = elems[name];
    if (el && el.length) { const x = el[take !== undefined ? take % el.length : fixed ? 0 : Math.floor(Math.random() * el.length)].cloneNode(); x.volume = Math.min(1, vol * 1.6); x.play().catch(() => { }); return true; }
    return false;
  }
  function loadOne(n, i) {
    const f = url(n, i), a = ac();
    const viaElem = () => { const e = new Audio(); e.preload = 'auto'; e.addEventListener('canplaythrough', () => { (elems[n] = elems[n] || []).push(e); }, { once: true }); e.addEventListener('error', () => { }, { once: true }); e.src = f; try { e.load(); } catch (_) { } };
    if (!a || typeof fetch !== 'function' || root.location.protocol === 'file:') return viaElem();
    fetch(f).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then(ab => new Promise((res, rej) => a.decodeAudioData(ab, res, rej)))
      .then(buf => { (buffers[n] = buffers[n] || []).push(buf); })
      .catch(() => { /* 404 for absent variants is expected */ });
  }
  function preload() { // must run from a user gesture on mobile; safe to call repeatedly
    if (started) return; started = true;
    // one take of every sound right away (so the first hand is never silent); the extra variants trickle in afterwards, a few at a time
    NAMES.forEach(n => { if (COUNT[n] !== 0) loadOne(n, 1); });
    const rest = []; NAMES.forEach(n => { for (let i = 2; i <= (COUNT[n] === 0 ? 0 : COUNT[n] || 4); i++) rest.push([n, i]); });
    const pump = () => { rest.splice(0, 3).forEach(x => loadOne(x[0], x[1])); if (rest.length) setTimeout(pump, 700); };
    setTimeout(pump, 2500);
  }
  ['touchend', 'pointerdown', 'click', 'keydown'].forEach(ev => root.addEventListener(ev, function once() {
    ac(); preload(); if (ctx && ctx.state === 'running') root.removeEventListener(ev, once, true);
  }, true));
  PM.sfx = {
    preload, loaded() { const o = {}; NAMES.forEach(n => o[n] = (buffers[n] || []).length + '/' + (elems[n] || []).length); return o; },
    set(v) { on = v; }, get on() { return on; }, setVol(v) { vol = v; },
    unlock() { ac(); preload(); },
    deal() { if (Math.random() < 0.5 && sample('cslide')) return; if (sample('deal')) return; noise(0.1, 1900, 700, 0.7, 0.55); },
    flip() { if (sample('flip')) return; noise(0.08, 1400, 2200, 0.8, 0.4); noise(0.05, 700, 300, 1.5, 0.35, 0.04); },
    chip(n) { n = Math.min(5, n || 2); if (sample(n > 2 ? 'chips' : 'chip')) return; for (let i = 0; i < n; i++) { const w = i * 0.06 + Math.random() * 0.02; noise(0.06, 1500 + Math.random() * 400, 800, 2.5, 0.5, w); tone(900 + Math.random() * 200, 0.05, 'triangle', 0.05, w); } },
    check() { if (sample('knock') || sample('check')) return; tone(150, 0.1, 'sine', 0.7, 0, 70); noise(0.06, 500, 200, 1, 0.5); },
    /** the winner's chips sweeping in (a big pot adds a ka-ching on top); falls back to the usual chip clatter */
    potpush(big) { if (big >= 30) sample('kaching'); if (sample('potpush')) return; this.chip(5); },
    /** a hand turned face-up at showdown (falls back to the card flip) */
    reveal() { if (sample('reveal')) return; this.flip(); },
    /** the dealer's soft bell as a new street is dealt (silent until there is a recording) */
    street(n) { sample(n > 1 ? 'flop' : 'card'); },
    /** the gold ring that circles a strong starting hand (silent until there is a recording) */
    shine() { sample('shine'); },
    /** a win streak reaches a level (2 heating up, 3 on fire, 4+ inferno); falls back to the shimmer */
    heat(lv) { const a = lv >= 4 ? 'inferno' : lv === 3 ? 'onfire' : 'heatup'; if (!sample(a)) { if (lv >= 3) this.shine(); return; } if (lv >= 3) sample('streakpop'); },
    /** a streak is broken */
    snuff() { sample('snuff'); },
    /** a folded hand burning away (one of four takes, picked at random; silent if the files are missing) */
    sizzle() { sample('sizzle'); },
    hiss(t) { if (sample('muck')) return; if (!sample('sizzle', t)) noise(0.5, 6000, 2500, 0.5, 0.4); },   // every fold in a hand is this same take; the next hand picks another
    fold() { if (sample('slide') || sample('fold')) return; noise(0.2, 1200, 500, 0.6, 0.35); },
    /** the your-turn chime: ONE sound at three pitches. mood 'hi' (coach would bet or raise) = a fifth up, 'lo' (coach would fold) = a fifth down, anything else = the plain chime (check / call) */
    turn(mood) {
      const r = mood === 'hi' ? 1.5 : mood === 'lo' ? 2 / 3 : 1, nm = mood === 'hi' ? 'turn_hi' : mood === 'lo' ? 'turn_lo' : 'turn';
      if (sample(nm)) return; tone(660 * r, 0.14, 'sine', 0.2); tone(990 * r, 0.16, 'sine', 0.15, 0.09);
    },
    win() { if (sample('win')) return; [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'sine', 0.22, i * 0.09)); },
    lose() { if (sample('lose')) return; tone(300, 0.35, 'sine', 0.15, 0, 180); },
    allin() { if (sample('allin')) return; noise(0.35, 400, 1800, 0.8, 0.6); tone(110, 0.4, 'sine', 0.5, 0, 70); },
    /** the drumroll before an all-in river: a generated snare roll that accelerates and swells for ~2.2 s (synth fallback if the file is missing) */
    drumroll(sec) {
      if (sample('drumroll')) return;   // the real recorded roll (assets/sfx/drumroll.mp3); the synth below is the fallback
      sec = sec || 2; let tm = 0, step = 0.15;
      while (tm < sec) { const k = tm / sec; noise(0.09, 2600, 1400, 0.9, 0.12 + 0.42 * k, tm); if (k > 0.5) noise(0.05, 5200, 3200, 1.2, 0.08 * k, tm + step / 2); step = 0.15 - 0.105 * k; tm += step; }
      tone(55, sec, 'sine', 0.35, 0, 70);
    },
    /** the hit when the card lands */
    thud() { tone(70, 0.5, 'sine', 0.8, 0, 38); noise(0.7, 4200, 900, 0.5, 0.45); },
    shuffle() { if (sample('shuffle')) return; for (let i = 0; i < 7; i++) noise(0.06, 1800, 900, 0.7, 0.35, i * 0.06); },
  };
})(window);
