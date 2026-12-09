/* the generative dialog grammar: engine behaviour, and every shipped template must expand cleanly for every kind of context */
global.window = global; global.document = undefined;
for (const f of ['core', 'talk_spec', 'grammar', 'grammar_data']) require('../js/' + f + '.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const gr = PM.gram, ex = (s, ctx, id) => gr.expand(s, ctx, id);
gr.cats({ _t: ['alpha'], _v: ['apple', 'umbrella', 'hour', 'unicorn', 'banana'] });
ok(ex('[_t]') === 'Alpha.', 'category + tidy capitalises and ends the sentence: ' + ex('[_t]'));
ok(/^An? /.test(ex('[_v:a]')) && ex('[_t:a]') === 'An alpha.', 'article modifier (' + ex('[_t:a]') + ')');
for (let i = 0; i < 40; i++) { const r = ex('[_v:a]'); if (/^an (banana|unicorn)|^a (apple|umbrella|hour)/i.test(r)) { ok(false, 'article wrong: ' + r); break; } }
ok(['A.', 'B.'].includes(ex('[a|b]')) && ex('x[?y|]') .startsWith('X'), 'inline choice and optional');
ok(ex('[=q:_t] [$q] [$q:up]') === 'Alpha alpha ALPHA.', 'variables repeat their pick: ' + ex('[=q:_t] [$q] [$q:up]'));
{ let n = 0; for (let i = 0; i < 400; i++) if (ex('[?x ]y') === 'X y.') n++; ok(n > 130 && n < 270, 'optional fires about half the time (' + n + '/400)'); }
{ let threw = false; try { gr.expand('[nonesuch]'); } catch (e) { threw = true; } ok(threw, 'unknown category fails loudly'); }
ok(ex('{opp} said hi  ,  ok .') === '{opp} said hi, ok.', 'tidy fixes spacing: ' + ex('{opp} said hi  ,  ok .'));
ok(ex('[@v(rebuys,rebuy)]', { opp: 'you' }) === 'Rebuy.' && ex('[@v(rebuys,rebuy)]', { opp: 'Sam' }) === 'Rebuys.', 'verb agreement for the human player');
{ // voice fragments are preferred for the speaker that owns them
  gr.voice('tester', { _t: ['omega'] }); let o = 0; for (let i = 0; i < 300; i++) if (ex('[_t]', {}, 'tester') === 'Omega.') o++; ok(o > 120 && o < 280, 'speaker fragments mixed in (' + o + '/300)'); }

/* every template, many times, in several contexts: nothing may leak brackets/braces/undefined, grammar slips are caught by pattern */
const ctxs = [
  { opp: 'Sam', pot: '$240', amt: '$60', hand: 'a flush', board: 'K♠ 7♦ 2♣', card: 'Q♦', stack: '$812', bb: '$10', n: '7', dealer: 'Rosa', streak: '3', lasthand: 'a pair of kings', myhand: 'top pair' },
  { opp: 'you', pot: '$1,240', amt: '$300', hand: 'two pair, kings and fives', board: 'A♣ A♦ 9♥ 3♠ 3♣', card: '3♣', stack: '$90', bb: '$10', n: '12', dealer: 'Rosa', streak: '5', lasthand: 'a straight', myhand: 'a set' }
];
gr.mem.push({ no: 3, text: 'that bad beat' }); gr.mem.push({ no: 6, text: 'Sam going out' });
{ const r = new Set(); for (let i = 0; i < 40; i++) r.add(gr.make('t', 'b', 'idle_story', ctxs[0], null)); ok([...r].some(x => /bad beat|going out/.test(x)), 'memory callbacks appear in generated lines: ' + [...r].find(x => /bad beat|going out/.test(x)));
  gr.mem.length = 0; let leak = false; for (let i = 0; i < 40; i++) { const t = gr.make('t', 'b', 'idle_story', ctxs[0], null); if (t && /bad beat|going out/.test(t)) leak = true; } ok(!leak, 'no callback when nothing memorable has happened yet'); gr.mem.push({ no: 3, text: 'that bad beat' }); gr.mem.push({ no: 6, text: 'Sam going out' }); }
const bad = /\bit is is\b|\byou (is|was|has|does|wants|looks|takes|rebuys|straddles)\b|undefined|\[|\]|\{|\}|\bnull\b|\ba (a|e|i|o|u)[a-z]+ (?!hour)|  /i;
let made = 0, miss = [], issues = [], seen = new Set();
for (const kind of ['b', 'd']) for (const m of Object.keys(gr.T[kind])) for (const ctx of ctxs) {
  let got = 0;
  for (let i = 0; i < 60; i++) { const t = gr.make('t_' + kind, kind, m, ctx, null); if (t) { got++; made++; seen.add(t); if (bad.test(t)) issues.push(kind + ':' + m + ' → ' + t); } }
  if (!got) miss.push(kind + ':' + m);
}
ok(!issues.length, 'no leaked syntax or agreement slips in ' + made + ' generated lines' + (issues.length ? ': ' + [...new Set(issues.map(x => x.split(' → ')[0]))].join(',') + ' e.g. ' + [...new Set(issues)].slice(0, 3).join(' || ') : ''));
ok(!miss.length, 'every template group can produce a line' + (miss.length ? ' — failing: ' + miss.join(',') : ''));
ok(seen.size > made * 0.5, 'plenty of variety (' + seen.size + ' distinct of ' + made + ')');
{ const spec = PM.talkSpec; const unk = []; for (const k of ['b', 'd']) for (const m of Object.keys(gr.T[k])) if (!(m in (k === 'b' ? spec.BOT : spec.DEALER))) unk.push(k + ':' + m); ok(!unk.length, 'templates only for known moments' + (unk.length ? ': ' + unk.join(',') : '')); }
console.log(fail ? 'GRAMMAR TESTS FAILED' : 'grammar tests OK'); process.exit(fail ? 1 : 0);
