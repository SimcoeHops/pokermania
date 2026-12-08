// Generates assets/sfx/*.mp3 with the ElevenLabs sound-effects API.
// Usage (on your own machine, key stays local):  ELEVENLABS_API_KEY=xxxx node tools/gen_sfx.js [variants=3]
// Requires Node 18+. Each prompt in tools/sfx_prompts.json becomes name.mp3, name_2.mp3, name_3.mp3 ...
const fs = require('fs'), path = require('path');
const key = process.env.ELEVENLABS_API_KEY; if (!key) { console.error('Set ELEVENLABS_API_KEY'); process.exit(1); }
const variants = +process.argv[2] || 3, prompts = JSON.parse(fs.readFileSync(path.join(__dirname, 'sfx_prompts.json'), 'utf8'));
const out = path.join(__dirname, '../assets/sfx'); fs.mkdirSync(out, { recursive: true });
(async () => {
  for (const [name, p] of Object.entries(prompts)) {
    const n = (name === 'shuffle' || name === 'win' || name === 'lose' || name === 'allin' || name === 'turn') ? 1 : variants;
    for (let i = 1; i <= n; i++) {
      const r = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: p.text, duration_seconds: p.duration, prompt_influence: 0.7 }) });
      if (!r.ok) { console.error(name, i, r.status, await r.text()); process.exit(1); }
      const file = path.join(out, name + (i > 1 ? '_' + i : '') + '.mp3'); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); console.log('wrote', path.relative(process.cwd(), file));
    }
  }
})();
