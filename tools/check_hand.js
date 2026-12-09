#!/usr/bin/env node
/* Validates the hand-written premium lines in tools/lines_hand/<id>.json against the moment catalogue (known moment, allowed {slots}, sane text).
   --fix drops offending lines in place. build_lines.js merges the good ones into each speaker's premium layer. */
const fs = require('fs'), path = require('path'); global.window = global; require('../js/talk_spec.js');
const { BOT, DEALER, SLOTS } = PM.talkSpec, DIR = path.join(__dirname, 'lines_hand'), FIX = process.argv.includes('--fix');
const dealers = new Set(['sal', 'bubbles', 'chief', 'vex', 'dale', 'pearl']); let bad = 0, total = 0, dropped = 0;
for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.json'))) {
  const id = f.replace('.json', ''), spec = dealers.has(id) ? DEALER : BOT, d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); let changed = false;
  for (const m of Object.keys(d)) {
    if (!spec[m]) { console.log(id, 'unknown moment', m); bad++; if (FIX) { delete d[m]; changed = true; } continue; }
    const keep = [], seen = new Set();
    for (const t of d[m]) {
      total++; const slots = (t.match(/\{(\w+)\}/g) || []).map(x => x.slice(1, -1)), why = [];
      slots.forEach(s => { if (!spec[m].slots.includes(s)) why.push('slot {' + s + '} not allowed'); });
      if (t.length < 6 || t.length > 200) why.push('length'); if (/\$\d/.test(t)) why.push('hard-coded $'); if (seen.has(t.toLowerCase())) why.push('duplicate');
      seen.add(t.toLowerCase()); if (why.length) { bad++; dropped++; console.log(id, m, '→', why.join(', '), '|', t); } else keep.push(t);
    }
    if (keep.length !== d[m].length) { d[m] = keep; changed = true; }
  }
  if (FIX && changed) fs.writeFileSync(path.join(DIR, f), JSON.stringify(d, null, 0));
}
console.log(total, 'lines checked;', dropped, 'problem lines' + (FIX ? ' removed' : ''));
process.exit(bad && !FIX ? 1 : 0);
