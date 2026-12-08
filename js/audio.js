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
  /* Optional recorded samples: assets/sfx/<name>.mp3 (+ <name>_2.mp3, _3 … variants). Missing files silently fall back to synth. */
  const samples = {}, tried = {};
  function sample(name) {
    if (!on) return true;
    const list = samples[name];
    if (list && list.length) { const a = list[Math.floor(Math.random() * list.length)].cloneNode(); a.volume = Math.min(1, vol * 1.6); a.play().catch(() => { }); return true; }
    return false;
  }
  function preload() {
    const names = ['deal', 'flip', 'chip', 'chips', 'check', 'fold', 'shuffle', 'allin', 'win', 'lose', 'turn'];
    names.forEach(n => { [1, 2, 3, 4].forEach(i => { const f = 'assets/sfx/' + n + (i > 1 ? '_' + i : '') + '.mp3'; const a = new Audio(); a.preload = 'auto'; a.addEventListener('canplaythrough', () => { (samples[n] = samples[n] || []).push(a); }, { once: true }); a.addEventListener('error', () => { }, { once: true }); a.src = f; }); });
  }
  PM.sfx = {
    preload,
    set(v) { on = v; }, get on() { return on; }, setVol(v) { vol = v; },
    unlock() { ac(); },
    deal() { if (sample('deal')) return; noise(0.1, 1900, 700, 0.7, 0.55); },
    flip() { if (sample('flip')) return; noise(0.08, 1400, 2200, 0.8, 0.4); noise(0.05, 700, 300, 1.5, 0.35, 0.04); },
    chip(n) { n = Math.min(5, n || 2); if (sample(n > 2 ? 'chips' : 'chip')) return; for (let i = 0; i < n; i++) { const w = i * 0.06 + Math.random() * 0.02; noise(0.06, 1500 + Math.random() * 400, 800, 2.5, 0.5, w); tone(900 + Math.random() * 200, 0.05, 'triangle', 0.05, w); } },
    check() { if (sample('check')) return; tone(150, 0.1, 'sine', 0.7, 0, 70); noise(0.06, 500, 200, 1, 0.5); },
    fold() { if (sample('fold')) return; noise(0.2, 1200, 500, 0.6, 0.35); },
    turn() { if (sample('turn')) return; tone(660, 0.14, 'sine', 0.2); tone(990, 0.16, 'sine', 0.15, 0.09); },
    win() { if (sample('win')) return; [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'sine', 0.22, i * 0.09)); },
    lose() { if (sample('lose')) return; tone(300, 0.35, 'sine', 0.15, 0, 180); },
    allin() { if (sample('allin')) return; noise(0.35, 400, 1800, 0.8, 0.6); tone(110, 0.4, 'sine', 0.5, 0, 70); },
    shuffle() { if (sample('shuffle')) return; for (let i = 0; i < 7; i++) noise(0.06, 1800, 900, 0.7, 0.35, i * 0.06); },
  };
})(window);
