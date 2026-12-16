/* the newer cast (js/cast.js, tools/cast_src/*.txt): every character is complete, brief and safe to put at a table */
global.window = global; global.document = { addEventListener() {}, querySelector() {}, getElementById() {}, body: { appendChild() {} } };
const fs = require('fs'), path = require('path'), vm = require('vm');
['core', 'preflop', 'odds', 'holdem', 'ai', 'cast', 'cast_bio', 'talk_spec'].forEach(f => require('../js/' + f + '.js'));
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const C = PM.cast, SPEC = PM.talkSpec, moments = Object.keys(SPEC.BOT), slots = new Set(Object.keys(SPEC.SLOTS));
const NUM = ['loose', 'aggr', 'bluff', 'station', 'skill', 'fold2', 'limp', 'cbet', 'trap', 'tilt', 'speed', 'openX'];
ok(C.CAST.length === 24, '24 characters, got ' + C.CAST.length);
ok(new Set(C.CAST.map(p => p.id)).size === C.CAST.length, 'unique ids');
let lines = 0, longest = 0;
for (const p of C.CAST) {
  ok(/^[a-z0-9]+$/.test(p.id), p.id + ': id must be plain letters/digits (underscores mark animation frames)');
  ok(['Fish', 'Regular', 'Nit', 'Shark'].includes(p.tier), p.id + ': tier');
  ok(NUM.every(k => typeof p[k] === 'number' && p[k] >= 0 && p[k] <= (k === 'speed' || k === 'openX' || k === 'loose' ? 4 : 1)), p.id + ': numbers in range');
  ok(p.name && p.from && p.style && p.note && p.age >= 0, p.id + ': profile fields');
  const bio = C.BIO[p.id]; ok(bio && bio.cringe.length === 2 && bio.play.length > 120, p.id + ': two bio lines and a play paragraph');
  const f = path.join(__dirname, '..', 'assets', 'lines', p.id + '.js'); ok(fs.existsSync(f), p.id + ': line file');
  if (!fs.existsSync(f)) continue;
  const sb = { PM: { talk: { reg(id, a, b) { sb.out = [id, a, b]; } } }, window: {} }; sb.window = sb; vm.runInNewContext(fs.readFileSync(f, 'utf8'), sb);
  const bank = sb.out[2];
  for (const m of moments) {
    const l = bank[m] || []; ok(l.length >= 2, p.id + '/' + m + ': at least 2 lines');
    if (!SPEC.BOT[m].slots.length) ok(l.every(t => !/\{\w+\}/.test(t)), p.id + '/' + m + ': this moment offers no slots');
    for (const t of l) {
      lines++; longest = Math.max(longest, t.length);
      ok(t.length >= 3 && t.length <= (/^(idle_|sit_down|session_|dealer_chat)/.test(m) ? 95 : 64), p.id + '/' + m + ': too long or short (' + t.length + ') "' + t + '"');
      (t.match(/\{(\w+)\}/g) || []).forEach(x => { const k = x.slice(1, -1); ok(slots.has(k) && SPEC.BOT[m].slots.includes(k), p.id + '/' + m + ': slot ' + x + ' not offered by this moment'); });
    }
  }
  for (const m in bank) ok(moments.includes(m), p.id + ': unknown moment ' + m);
}
// nobody is on the roster until their portrait is listed as ready
ok(PM.AI.ROSTER.every(r => !r.cast) === (C.READY.length === 0), 'cast stays out of the roster until READY');
console.log(C.CAST.length + ' characters, ' + lines + ' lines, longest ' + longest + ' chars,', fails + ' problems');
process.exit(fails ? 1 : 0);
