/* dialog lint: every banked line must be safe to say at any table. Fix hits in tools/lines_src or tools/lines_hand, then run `node tools/build_lines.js`. */
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'assets', 'lines');
const banks = {}; global.window = global; global.PM = { talk: { reg(id, a, b, c) { banks[id] = [a, b, c]; } } };
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) { try { require(path.join(dir, f)); } catch (e) { console.log('FAIL load', f, e.message); process.exit(1); } }
const NUM = '(?:three|four|five|six|seven|eight|nine)';
const RULES = [
  [/\bdealer\b[^.!?]{0,40}\b(she|her|he|him|his)\b/i, 'a gendered pronoun for the dealer (the dealer can be anyone)'],
  [new RegExp('\\b' + NUM + '\\s+(of us|players)\\b|\\b' + NUM + '\\s+people\\s+(at|around|in)\\s+(this|the|my)\\s+(table|game|room)\\b|\\bpeople\\s+(at|around)\\s+(this|the)\\s+table\\b', 'i'), 'a player count (the table size varies)'],
  [/\bhand\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b(?!\s+(times|out|of|in\s+a\s+row))/i, 'a spelled-out hand number (the session length varies)'],
  [/\bDenise\b/, 'a name nobody at the table has']
];
let n = 0, bad = 0;
const walk = (id, v, key) => { if (typeof v === 'string') { n++; for (const [re, why] of RULES) if (re.test(v)) { bad++; if (bad <= 400) console.log('FAIL', id + '/' + key + ':', why, '\n     ', v); } } else if (Array.isArray(v)) v.forEach(x => walk(id, x, key)); else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(id, v[k], key ? key + '.' + k : k); };
for (const id of Object.keys(banks)) walk(id, banks[id], '');
console.log(n + ' lines checked in ' + Object.keys(banks).length + ' banks,', bad + ' problems');
process.exit(bad ? 1 : 0);
