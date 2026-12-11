/* the pixel effects are decoration: they must never throw, must cap their particles, and must do nothing when switched off */
const fs = require('fs'), assert = require('assert');
let frames = [], created = 0;
const grad = { addColorStop() { } };
const ctx = new Proxy({}, { get: (t, k) => k === 'canvas' ? {} : k === 'createRadialGradient' ? (() => grad) : k === 'createImageData' ? ((w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })) : (() => { }), set: () => true });
const canvas = { id: '', width: 0, height: 0, isConnected: true, getContext: () => ctx };
const table = { clientWidth: 900, clientHeight: 600, appendChild: c => { created++; }, animate: () => { } };
global.window = global; global.document = { getElementById: id => id === 'table' ? table : null, createElement: () => canvas };
global.requestAnimationFrame = f => { frames.push(f); return frames.length; };
global.matchMedia = () => ({ matches: false });
global.performance = { now: () => 0 };
global.PM = {};
eval(fs.readFileSync(__dirname + '/../js/fx.js', 'utf8'));
const F = PM.fx;
['theme', 'incinerate', 'coins', 'firework', 'fireworks', 'confetti', 'sparkles', 'storm', 'poof', 'shock', 'shake', 'clear', 'enable'].forEach(k => assert.strictEqual(typeof F[k], 'function', k));
F.theme('jade'); F.theme('nope'); F.poof(100, 100); F.shock(200, 200); F.sparkles(300, 300, 50, 8); F.storm(400, 200);
assert(F.count() > 0, 'particles spawned'); assert(created === 1, 'one canvas');
for (let i = 0; i < 60; i++) F.firework(300, 200);   // a rocket per call
for (let t = 1; t < 400 && frames.length; t++) { const f = frames.shift(); f(t * 16.7); }
assert(F.count() <= 1000, 'particle cap');
F.clear(); assert.strictEqual(F.count(), 0);
assert.strictEqual(F.incinerate([{ x: 100, y: 100, w: 30, h: 42, rot: 0.1, up: false }, { x: 160, y: 100, w: 30, h: 42, rot: -0.1, up: true }]), true, 'a fold burns');
assert(F.count() >= 200, 'a card is a grid of pixels');
for (let t = 1; t < 300 && frames.length; t++) { const f = frames.shift(); f(t * 16.7); }
F.clear(); frames.length = 0;
assert.strictEqual(F.ring({ x: 100, y: 300, w: 120, h: 80 }, 2), true, 'a ring');
for (let t = 1; t < 200 && frames.length; t++) { assert(frames.length <= 1, 'one loop (ring)'); frames.shift()(t * 16.7); }
assert(F.count() <= 1000, 'ring stays under the cap'); F.clear(); frames.length = 0;
F.incinerate([{ x: 100, y: 100, w: 30, h: 42, rot: 0, up: false }]);
assert(frames.length <= 1, 'only one animation loop runs, even when effects spawn during a frame');
F.clear(); frames.length = 0;
F.setLevel('lite'); assert.strictEqual(F.level(), 'lite');
for (let i = 0; i < 40; i++) F.firework(300, 200);
for (let t = 1; t < 200 && frames.length; t++) { assert(frames.length <= 1, 'one loop'); frames.shift()(t * 16.7); }
assert(F.count() <= 340, 'lite cap');
F.setLevel('off'); assert.strictEqual(F.active(), false); F.poof(1, 1); assert.strictEqual(F.count(), 0, 'off means off'); F.setLevel('full'); assert.strictEqual(F.level(), 'full');
F.clear();
F.enable(false); F.poof(1, 1); assert.strictEqual(F.count(), 0, 'off means off');
console.log('fx OK');
