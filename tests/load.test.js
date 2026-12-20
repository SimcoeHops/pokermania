/* every shipped script must at least parse and load (catches typos in the big text files, which no gameplay test touches) */
global.window = global; global.document = { addEventListener() {}, querySelector() {}, getElementById() {}, body: { appendChild() {} } };
const fs = require('fs'), order = ['core', 'preflop', 'odds', 'holdem', 'ai', 'cast', 'cast_bio', 'ranges', 'coach_rules', 'coach_insight', 'profiles', 'dealers', 'talk_spec', 'grammar', 'grammar_data', 'drama', 'talk', 'commentary_lines', 'commentary', 'blurts', 'glossary', 'bluff', 'critique','voice'];
let bad = 0;
for (const f of order) { try { require('../js/' + f + '.js'); } catch (e) { bad++; console.log('FAIL load', f, e.message.split('\n')[0]); } }
for (const f of fs.readdirSync(__dirname + '/../bigtwo/js')) { try { new Function(fs.readFileSync(__dirname + '/../bigtwo/js/' + f, 'utf8')); } catch (e) { bad++; console.log('FAIL syntax bigtwo', f, e.message); } }
for (const f of fs.readdirSync(__dirname + '/../js')) { try { new Function(fs.readFileSync(__dirname + '/../js/' + f, 'utf8')); } catch (e) { bad++; console.log('FAIL syntax', f, e.message); } }
let asides = 0; for (const k in (PM.commentaryLines || {})) asides += PM.commentaryLines[k].length;
if (asides < 150) { bad++; console.log('FAIL asides', asides); }
console.log(bad ? 'LOAD FAILED' : 'load OK (' + asides + ' asides)'); process.exit(bad ? 1 : 0);
