#!/usr/bin/env node
/* Offline generator for each speaker's "voice fragments": the short interchangeable pieces (reactions, similes, nicknames, asides...) that js/grammar.js
   mixes into its sentence templates. Writes tools/lines_src/<id>.frags.json; tools/build_lines.js then folds them into assets/lines/<id>.js.
   usage: node tools/gen_frags.js --speakers all|a,b [--rounds 2] [--budget 0.5] [--conc 6] [--ledger file]. The API key comes from the environment/proxy, never from the repo. */
const fs = require('fs'), path = require('path');
global.window = global;
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/ai.js'); require('../js/profiles.js'); require('../js/dealers.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const ROUNDS = +arg('rounds', 2), CONC = +arg('conc', 6), BUDGET = +arg('budget', 0.5), MODEL = arg('model', 'anthropic/claude-haiku-5.5');
const SRC = path.join(__dirname, 'lines_src'), LEDGER = arg('ledger', '/tmp/claude-0/s/652295876806/scratchpad/frags-ledger.json'), KEY = process.env.OPENROUTER_API_KEY || 'proxy-injected';
const ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')) : { spent: 0, calls: 0 };
const all = PM.AI.ROSTER.map(p => ({ id: p.id, kind: 'bot', p })).concat(PM.dealers.DEALERS.map(d => ({ id: d.id, kind: 'dealer', p: d })));
const want = arg('speakers', 'all'), speakers = want === 'all' ? all : all.filter(s => String(want).split(',').includes(s.id));

const SHAPES = {
  wow: 'a standalone exclamation of surprise or disbelief, 2-9 words, with its own punctuation (e.g. "Would you look at that.")',
  groan: 'a reaction to bad luck, 1-8 words, with its own punctuation',
  cheer: 'a reaction to winning a pot, 1-8 words, with its own punctuation',
  tail: 'a wry closing aside added after some remark, a full sentence of 4-14 words with punctuation',
  nick: 'what this person calls the other player: a lowercase noun phrase of 1-3 words (like "kid" or "professor"); no names, no real insults',
  simile: 'a lowercase phrase that begins with the word "like" and completes the sentence "I feel ___" or "I play ___" (5-12 words, vivid and specific to this person)',
  filler: 'a sentence-opening phrase of 1-5 words ending in a comma or colon (e.g. "Here is the thing:")',
  maxim: 'a poker saying or belief this person holds, a full sentence of 6-16 words',
  brag: 'a boast, a full sentence of 5-14 words',
  whine: 'a complaint about the table, the cards or the evening, a full sentence of 5-14 words',
  excuse: 'an excuse for a mistake, a full sentence of 6-14 words',
  lifeRef: 'a lowercase noun phrase of 3-8 words about a person, place or thing from their own life that finishes "I was thinking about ___" (e.g. "my brother-in-law Dale and his boat")',
  pain: 'a short sentence (4-10 words) reacting to a painful loss, as if it physically hurt',
  praise: 'a lowercase phrase of 2-6 words grudgingly complimenting another player\'s play (like "that was a clean read")',
  sorry: 'a lowercase phrase of 2-6 words of fake sympathy for someone they just beat (like "no hard feelings")',
  thanks: 'a lowercase phrase of 3-7 words thanking someone for the chips they just lost',
  dare: 'a lowercase phrase of 2-5 words daring someone to prove their hand or call',
  scare: 'a lowercase clause of 4-10 words noting that a dangerous card just changed the mood of the hand'
};
const DEALER_SHAPES = {
  wow: SHAPES.wow, groan: SHAPES.groan, cheer: SHAPES.cheer, tail: SHAPES.tail, nick: 'what the dealer calls a player: a lowercase noun phrase of 1-3 words (like "friend" or "boss")', filler: SHAPES.filler, maxim: SHAPES.maxim, pain: SHAPES.pain, praise: SHAPES.praise, sorry: SHAPES.sorry, scare: SHAPES.scare,
  dwry: 'a dry remark the dealer makes about the job, the cards or the players, a full sentence of 5-14 words',
  dnote: 'a short professional table announcement in this dealer\'s own style, 2-6 words with punctuation (like "Action is on you.")',
  dsuspense: 'a brief line before a card is turned, 2-6 words with punctuation (like "Here we go.")'
};
const dossier = s => s.kind === 'dealer' ? `NAME: ${s.p.name}\nROLE: casino poker dealer\nPERSONALITY: ${s.p.tag}\nEXISTING QUIPS (for voice only, do not reuse): ${s.p.quips.join(' | ')}`
  : (() => { const p = s.p, b = PM.profiles.bio(p.id), v = (() => { try { return JSON.parse(fs.readFileSync(path.join(SRC, p.id + '.json'), 'utf8')).voice; } catch (e) { return null; } })(); return `NAME: ${p.name}, age ${p.age}, from ${p.from}\nTYPE: ${p.tier} — ${p.style}\nBIO: ${b.cringe.join(' ')}\nHOW THEY PLAY: ${b.play}` + (v ? `\nVOICE SHEET: ${JSON.stringify(v)}` : ''); })();
const SYSTEM = 'You write short spoken fragments for one recurring character at a casino poker table. The fragments are mixed into sentence templates by a program, so each must stand alone, be in the exact shape requested, and sound like THIS person: their age, hometown, job-world words, attitude. Concrete and specific beats generic. Funny or dry, PG-13, no slurs, no real people or brands. No emojis, no quotation marks, no stage directions, no curly braces, no digits or dollar amounts, no names of other players. Do not mention AI or games. Vary the wording; never repeat a structure more than twice. Output JSON only: an object whose keys are the category names and whose values are arrays of strings.';
async function chat(messages) {
  const body = { model: MODEL, messages, temperature: 1.0, max_tokens: 9000, response_format: { type: 'json_object' }, reasoning: { enabled: false }, usage: { include: true } };
  for (let t = 0; t < 3; t++) {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY }, body: JSON.stringify(body) });
    const txt = await r.text(); let d; try { d = JSON.parse(txt); } catch (e) { d = null; }
    if (!r.ok || !d || !d.choices) { console.error('  api error', r.status, txt.slice(0, 160)); await new Promise(res => setTimeout(res, 1500 * (t + 1))); continue; }
    const u = d.usage || {}, cost = typeof u.cost === 'number' ? u.cost : (u.prompt_tokens || 0) * 1e-7 + (u.completion_tokens || 0) * 5e-7; ledger.spent += cost; ledger.calls++; fs.writeFileSync(LEDGER, JSON.stringify(ledger)); if (!d.choices[0].message.content) console.error('  empty content', JSON.stringify(d.choices[0]).slice(0, 300), JSON.stringify(u)); return { text: d.choices[0].message.content, cost };
  }
  return null;
}
const parse = t => { try { return JSON.parse(t); } catch (e) { const m = /\{[\s\S]*\}/.exec(t || ''); try { return m ? JSON.parse(m[0]) : null; } catch (e2) { return null; } } };
const BAD = /\b(as an ai|language model|llm|chatgpt|nigg|fagg|retard|kike|spic|chink|tranny)\b|[{}]|\d|\$|[\u{1F300}-\u{1FAFF}]/iu;
function ok(cat, t) {
  if (typeof t !== 'string') return null; t = t.replace(/^["“'\s]+|["”'\s]+$/g, '').replace(/\s+/g, ' '); if (t.length < 2 || t.length > 120 || BAD.test(t)) return null;
  if (cat === 'simile' && !/^like\b/i.test(t)) return null; if (/^(wow|groan|cheer|tail|maxim|brag|whine|excuse|pain|dwry|dnote|dsuspense)$/.test(cat) && !/[.!?…]$/.test(t)) t += '.';
  if (/^(nick|simile|lifeRef|praise|sorry|thanks|dare|scare)$/.test(cat)) t = t.replace(/[.!?,;:]+$/, '').replace(/^./, c => c.toLowerCase());
  return t;
}
(async () => {
  const work = async s => {
    const file = path.join(SRC, s.id + '.frags.json'); let store = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}; const shapes = s.kind === 'dealer' ? DEALER_SHAPES : SHAPES;
    for (let r = 0; r < ROUNDS; r++) {
      if (ledger.spent >= BUDGET) return; if (r < ROUNDS && Object.keys(store).length && (store.wow || []).length >= 22 * (r + 1)) continue;
      const need = Object.keys(shapes).map(k => `"${k}": ${shapes[k]}`).join('\n');
      const res = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: `CHARACTER\n${dossier(s)}\n\nWrite 24 DIFFERENT fragments for EACH of these categories${r ? ' (a fresh set, nothing like the obvious first ideas)' : ''}:\n${need}\n\nReturn one JSON object with exactly these keys.` }]);
      const j = res && parse(res.text); if (!j) { console.log('  ' + s.id + ' failed', res ? JSON.stringify(res.text).slice(0, 300) + ' ... ' + JSON.stringify(res.text).slice(-120) : 'no response'); continue; }
      let added = 0; for (const k of Object.keys(shapes)) { const seen = new Set((store[k] || []).map(x => x.toLowerCase())); for (const raw of (j[k] || [])) { const t = ok(k, raw); if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); (store[k] = store[k] || []).push(t); added++; } } }
      fs.writeFileSync(file, JSON.stringify(store)); console.log('  ' + s.id + ' +' + added, 'cost $' + res.cost.toFixed(4), 'total $' + ledger.spent.toFixed(3));
    }
  };
  const q = speakers.slice(); await Promise.all(Array.from({ length: CONC }, async () => { while (q.length) await work(q.shift()); }));
  console.log('frag ledger $' + ledger.spent.toFixed(3));
})();
