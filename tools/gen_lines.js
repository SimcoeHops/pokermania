#!/usr/bin/env node
/* Offline generator for the table-talk banks (assets/lines/<speaker>.js). Nothing here runs in the game: the banks are plain static files.
   usage: node tools/gen_lines.js --speakers marty,dolores|all [--model anthropic/claude-sonnet-5.5] [--sits a,b,c] [--per 12] [--out assets/lines] [--budget 3.5] [--dry]
   The API key is never read from or written to the repo: set OPENROUTER_API_KEY locally; in the cloud session the network proxy injects it.
   Re-running only fills missing/short situations, so it is safe to resume. Spend is tracked in the file named by --ledger (default: outside the repo). */
const fs = require('fs'), path = require('path');
global.window = global;
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/ai.js'); require('../js/profiles.js'); require('../js/dealers.js'); require('../js/talk_spec.js');
const { SLOTS, BOT, DEALER } = PM.talkSpec;
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const PREMIUM = !!arg('premium', false), CONC = +arg('conc', 4), MODEL = arg('model', PREMIUM ? 'anthropic/claude-sonnet-5.5' : 'anthropic/claude-haiku-5.5'), PER = +arg('per', 12), OUT = path.join(__dirname, '..', arg('out', 'assets/lines')), SRC = path.join(__dirname, 'lines_src'), BUDGET = +arg('budget', 3.5), DRY = !!arg('dry', false);
const LEDGER = arg('ledger', '/tmp/claude-0/s/652295876806/scratchpad/lines-ledger.json');
const KEY = process.env.OPENROUTER_API_KEY || 'proxy-injected';
const PRICE = { 'anthropic/claude-sonnet-5.5': [2e-6, 1e-5], 'anthropic/claude-haiku-5.5': [1e-7, 5e-7] };
const ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')) : { spent: 0, calls: 0 };
const saveLedger = () => fs.writeFileSync(LEDGER, JSON.stringify(ledger));

const roster = PM.AI.ROSTER.map(p => ({ id: p.id, kind: 'bot', p }));
const dealers = PM.dealers.DEALERS.map(d => ({ id: d.id, kind: 'dealer', p: d }));
const all = roster.concat(dealers);
const want = arg('speakers', 'marty'); const speakers = want === 'all' ? all : all.filter(s => String(want).split(',').includes(s.id));
const PREM_SET = new Set(['idle_story', 'idle_complain', 'idle_brag', 'idle_question', 'idle_poker_wisdom', 'sit_down', 'shove', 'call_allin', 'facing_hero_allin', 'facing_big_bet', 'win_big', 'lose_big', 'bad_beat_suffered', 'bad_beat_dealt', 'cooler', 'caught_bluffing', 'caught_bluff_dealt', 'hero_hero_call', 'hero_stole', 'busted_by_hero', 'rebuy', 'grudge', 'revenge', 'hero_streak_win', 'hero_streak_lose', 'hero_folds_lots', 'callback_showdown', 'bluff_bet', 'slowplay', 'check_raise', 'dealer_chat', 'session_start', 'session_end_win', 'session_end_lose', 'reply_joke', 'reply_boast', 'reply_complaint', 'reply_insult',
  'deal_start', 'milestone', 'allin', 'bigpot', 'freefold', 'hero_wins', 'hero_loses', 'bad_beat', 'bluff_worked', 'bluff_called', 'hero_call_right', 'win_flush', 'win_full_house', 'win_quads', 'win_straight', 'chop', 'bust', 'hero_tilting', 'session_halfway', 'session_last_hand', 'idle', 'river_scare']);
const sitFilter = arg('sits', null) && String(arg('sits')).split(',');

function dossier(s) {
  if (s.kind === 'dealer') { const d = s.p; return `NAME: ${d.name}\nROLE: the dealer at a casino poker table (not a player)\nPERSONALITY: ${d.tag}\nEXISTING QUIPS (for voice only, do NOT reuse): ${d.quips.join(' | ')}`; }
  const p = s.p, b = PM.profiles.bio(p.id);
  return `NAME: ${p.name}, age ${p.age}, from ${p.from}\nTYPE: ${p.tier} — ${p.style}\nBIO: ${b.cringe.join(' ')}\nHOW THEY PLAY: ${b.play}`;
}
const SYSTEM = `You are a sharp comedy writer for a poker game. You write short spoken lines for one recurring character at a casino poker table. The lines are shown in speech bubbles and sometimes read aloud, so they must sound like a real person talking, not a sitcom narrator.
Rules:
- Stay completely in character: their age, hometown, job-world vocabulary, attitude, and the way they actually play. Specific beats generic. A line should be something only THIS character would say.
- Funny first, but also let some lines be dry, tired, warm, petty or proud. Adult, observational humor in the style of the character bios; PG-13. No slurs, no hate, no real people or brands, no explicit sexual content, nothing cruel about a person's body or identity.
- Never mention being an AI, a game, a script, or "the player". The speaker only knows a poker table and the people at it. Address the human as "you"/"pal"/"friend" etc., never by a name.
- Catchphrases and verbal tics from the voice sheet may appear in at most one line in six; most lines should carry the character's voice through content and attitude alone.
- Vary length: many short (3-10 words), some medium, a few long (up to 30 words). Vary openings; avoid repeating the same joke structure or the same catchphrase more than a handful of times across the whole set.
- Use the character's concrete texture (objects, places, family, job, habits) instead of abstract jokes.
- Where the moment lists SLOTS, use them as literal placeholders like {amt} in curly braces, in about 40% of the lines for that moment; the other lines should not use any. Only use slots listed for that moment. Do not hard-code dollar amounts, card names or player names.
- No emojis, no hashtags, no stage directions in asterisks, no quotation marks around the line.
- Output JSON only.`;

async function chat(messages, maxTokens) {
  const body = { model: MODEL, messages, temperature: 1.0, max_tokens: maxTokens, response_format: { type: 'json_object' }, usage: { include: true } };
  for (let t = 0; t < 3; t++) {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY }, body: JSON.stringify(body) });
    const txt = await r.text(); let d; try { d = JSON.parse(txt); } catch (e) { d = null; }
    if (!r.ok || !d || !d.choices) { console.error('  api error', r.status, txt.slice(0, 200)); await new Promise(res => setTimeout(res, 1500 * (t + 1))); continue; }
    const u = d.usage || {}, pr = PRICE[MODEL] || [2e-6, 1e-5]; const cost = typeof u.cost === 'number' ? u.cost : (u.prompt_tokens || 0) * pr[0] + (u.completion_tokens || 0) * pr[1];
    ledger.spent += cost; ledger.calls++; saveLedger();
    return { text: d.choices[0].message.content, cost, out: u.completion_tokens };
  }
  return null;
}
const parse = t => { try { return JSON.parse(t); } catch (e) { const m = /\{[\s\S]*\}/.exec(t || ''); try { return m ? JSON.parse(m[0]) : null; } catch (e2) { return null; } } };

const BAD = /\b(as an ai|language model|llm|chatgpt|openai|anthropic|nigg|fagg|retard|kike|spic|chink|tranny)\b/i;
function clean(line, allowed) {
  if (typeof line !== 'string') return null; let l = line.replace(/^["“'\s]+|["”'\s]+$/g, '').replace(/\s+/g, ' ').trim();
  if (l.length < 6 || l.length > 220 || BAD.test(l) || /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]/u.test(l.replace(/[♠♥♦♣]/g, '')) || /^\*|\*$|#\w/.test(l)) return null;
  const slots = (l.match(/\{(\w+)\}/g) || []).map(x => x.slice(1, -1)); if (slots.some(x => !allowed.includes(x))) return null;
  if (/\$\d/.test(l)) return null;
  return l;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(SRC, { recursive: true });
  const work = async (s) => {
    const spec = s.kind === 'dealer' ? DEALER : BOT; const file = path.join(SRC, s.id + '.json');
    const bank = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { voice: null, lines: {}, prem: {} }; bank.prem = bank.prem || {}; const store = PREMIUM ? bank.prem : bank.lines;
    const sits = Object.keys(spec).filter(k => !sitFilter || sitFilter.includes(k)).filter(k => !PREMIUM || PREM_SET.has(k)).filter(k => (store[k] || []).length < PER - 1);
    if (!sits.length) { console.log(s.id, 'complete'); return; }
    if (ledger.spent >= BUDGET) { console.log('budget reached', ledger.spent.toFixed(3)); return; }
    console.log(s.id, 'needs', sits.length, 'moments; model', MODEL, 'spent so far $' + ledger.spent.toFixed(3));
    if (DRY) return;
    if (!bank.voice) {
      const r = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: `${dossier(s)}\n\nBefore writing lines, build a VOICE SHEET for this speaker so every later batch sounds like the same person. Return JSON: {"tics": [3 short recurring verbal habits or catchphrases, used sparingly], "vocab": [10 characteristic words, objects or places], "topics": [6 things they bring up unprompted], "attitude": "one sentence on how they treat the other players and the dealer", "never": [3 things this character would never say or do]}` }], 700);
      const v = r && parse(r.text); if (!v) { console.log('  voice sheet failed'); return; } bank.voice = v;
    }
    for (let i = 0, nb = 0; i < sits.length && nb < +arg('maxbatches', 99); i += 9, nb++) {
      const group = sits.slice(i, i + 9);
      const need = group.map(k => { const sp = spec[k]; return `- "${k}": ${sp.d}. SLOTS you may use: ${sp.slots.length ? sp.slots.map(x => '{' + x + '} = ' + SLOTS[x]).join('; ') : 'none'}.`; }).join('\n');
      const user = `${dossier(s)}\n\nVOICE SHEET (stay consistent with this): ${JSON.stringify(bank.voice)}\n\nWrite ${PER + 2} distinct lines for EACH of these moments:\n${need}\n\nReturn JSON of the form {"<moment id>": ["line", "line", ...], ...} with exactly these moment ids.`;
      const r = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: user }], 9000);
      const j = r && parse(r.text); if (!j) { console.log('  batch failed'); continue; }
      let added = 0;
      for (const k of group) {
        const seen = new Set((bank.lines[k] || []).concat(bank.prem[k] || []).map(x => x.toLowerCase())); const arr = store[k] || [];
        for (const raw of (j[k] || [])) { const l = clean(raw, spec[k].slots); if (l && !seen.has(l.toLowerCase())) { seen.add(l.toLowerCase()); arr.push(l); added++; } }
        store[k] = arr;
      }
      fs.writeFileSync(file, JSON.stringify(bank)); console.log('  ' + s.id + ' +' + added, 'lines; call cost $' + r.cost.toFixed(4), 'total $' + ledger.spent.toFixed(3));
      if (ledger.spent >= BUDGET) break;
    }
    // static script wrapper the game loads on demand
    { const ff = path.join(SRC, s.id + ".frags.json"); const fr = fs.existsSync(ff) ? JSON.parse(fs.readFileSync(ff, "utf8")) : null; fs.writeFileSync(path.join(OUT, s.id + ".js"), `PM.talk.reg(${JSON.stringify(s.id)},${JSON.stringify(bank.lines)},${JSON.stringify(bank.prem)}${fr ? "," + JSON.stringify(fr) : ""});\n`); }
  };
  const queue = speakers.slice(); await Promise.all(Array.from({ length: CONC }, async () => { while (queue.length) await work(queue.shift()); }));
  console.log('ledger: $' + ledger.spent.toFixed(3), 'in', ledger.calls, 'calls');
})();
