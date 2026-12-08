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
  PM.sfx = {
    set(v) { on = v; }, get on() { return on; }, setVol(v) { vol = v; },
    unlock() { ac(); },
    deal() { noise(0.09, 5200, 1800, 1.2, 0.9); },
    flip() { noise(0.07, 3000, 6000, 1.5, 0.7); noise(0.05, 900, 400, 2, 0.4, 0.04); },
    chip(n) { n = Math.min(5, n || 2); for (let i = 0; i < n; i++) { const w = i * 0.055 + Math.random() * 0.02; noise(0.05, 2600 + Math.random() * 900, 1500, 6, 0.9, w); tone(1900 + Math.random() * 500, 0.04, 'triangle', 0.08, w); } },
    check() { tone(150, 0.1, 'sine', 0.8, 0, 70); noise(0.06, 500, 200, 1, 0.6); },
    fold() { noise(0.18, 2000, 700, 0.8, 0.5); },
    turn() { tone(880, 0.12, 'sine', 0.25); tone(1320, 0.14, 'sine', 0.2, 0.09); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'triangle', 0.3, i * 0.09)); },
    lose() { tone(300, 0.35, 'sawtooth', 0.12, 0, 180); },
    allin() { noise(0.35, 400, 3000, 1, 0.8); tone(110, 0.4, 'sine', 0.6, 0, 70); },
    shuffle() { for (let i = 0; i < 7; i++) noise(0.05, 4000, 2000, 1, 0.5, i * 0.055); },
  };
})(window);
