#!/usr/bin/env node
/* Generate art through OpenRouter's image API.
   usage: node tools/gen_image.js tools/asset_jobs.json [job-id ...]
   The API key is never read from or written to the repo: set OPENROUTER_API_KEY when running locally (keep it in an untracked .env or your shell).
   In the cloud session the network proxy adds the key itself, so no variable is needed. Raw results go to assets/source/ (git-ignored);
   post-process with tools/process_art.py and commit only the processed files. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const jobsFile = process.argv[2], only = process.argv.slice(3);
if (!jobsFile) { console.error('usage: node tools/gen_image.js jobs.json [job-id ...]'); process.exit(1); }
const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8')).filter(j => !only.length || only.includes(j.id));
const key = process.env.OPENROUTER_API_KEY || 'proxy-injected';
const dataUrl = f => 'data:image/' + (f.endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(path.join(root, f)).toString('base64');
(async () => {
  for (const j of jobs) {
    const body = { model: j.model, prompt: j.prompt, response_format: 'b64_json', n: 1 };
    if (j.aspect_ratio) body.aspect_ratio = j.aspect_ratio;
    if (j.refs && j.refs.length) body.input_references = j.refs.map(f => ({ type: 'image_url', image_url: { url: dataUrl(f) } }));
    const r = await fetch('https://openrouter.ai/api/v1/images', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
    const t = await r.text(); let d; try { d = JSON.parse(t); } catch (e) { d = null; }
    if (!r.ok || !d || !d.data || !d.data[0]) { console.error(j.id, 'FAILED', r.status, t.slice(0, 400)); continue; }
    const item = d.data[0]; const out = path.join(root, j.out); fs.mkdirSync(path.dirname(out), { recursive: true });
    if (item.b64_json) fs.writeFileSync(out, Buffer.from(item.b64_json, 'base64'));
    else if (item.url) fs.writeFileSync(out, Buffer.from(await (await fetch(item.url)).arrayBuffer()));
    console.log(j.id, 'ok ->', j.out, 'cost', d.usage && d.usage.cost);
  }
})();
