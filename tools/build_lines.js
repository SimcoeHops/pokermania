#!/usr/bin/env node
/* Folds tools/lines_src/<id>.json (banked lines) and <id>.frags.json (grammar fragments) into the static scripts the game loads: assets/lines/<id>.js. No network. */
const fs = require('fs'), path = require('path'), SRC = path.join(__dirname, 'lines_src'), OUT = path.join(__dirname, '..', 'assets', 'lines');
fs.mkdirSync(OUT, { recursive: true }); let n = 0, lines = 0, frags = 0;
for (const f of fs.readdirSync(SRC)) {
  if (!f.endsWith('.json') || f.endsWith('.frags.json')) continue; const id = f.replace('.json', ''), b = JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8'));
  const hf = path.join(__dirname, 'lines_hand', id + '.json');   // hand-written premium lines: merged into the premium layer
  if (fs.existsSync(hf)) { b.prem = b.prem || {}; const h = JSON.parse(fs.readFileSync(hf, 'utf8')); for (const k in h) { const seen = new Set((b.prem[k] || []).map(x => x.toLowerCase())); for (const t of h[k]) if (!seen.has(t.toLowerCase())) { (b.prem[k] = b.prem[k] || []).push(t); seen.add(t.toLowerCase()); } } }
  const ff = path.join(SRC, id + '.frags.json'), fr = fs.existsSync(ff) ? JSON.parse(fs.readFileSync(ff, 'utf8')) : null;
  fs.writeFileSync(path.join(OUT, id + '.js'), `PM.talk.reg(${JSON.stringify(id)},${JSON.stringify(b.lines || {})},${JSON.stringify(b.prem || {})}${fr ? ',' + JSON.stringify(fr) : ''});\n`);
  n++; for (const k in b.lines || {}) lines += b.lines[k].length; for (const k in b.prem || {}) lines += b.prem[k].length; if (fr) for (const k in fr) frags += fr[k].length;
}
console.log('built', n, 'banks;', lines, 'lines;', frags, 'fragments');
