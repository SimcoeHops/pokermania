/* No API keys in tracked files: fails if anything that looks like a key is committed. */
const { execSync } = require('child_process'); const fs = require('fs');
const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(f => f && !/\.(png|jpe?g|mp3|zip|ico|woff2?)$/i.test(f));
const pats = [/sk-or-v1-[A-Za-z0-9]{10,}/, /sk-ant-[A-Za-z0-9_-]{10,}/, /sk-[A-Za-z0-9]{32,}/, /AIza[0-9A-Za-z_-]{30,}/, /xi-api-key\s*[:=]\s*['"][A-Za-z0-9]{16,}/i, /ghp_[A-Za-z0-9]{30,}/, /OPENROUTER_API_KEY\s*=\s*['"]?[A-Za-z0-9_-]{16,}/];
let bad = 0; for (const f of files) { let t; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; } for (const p of pats) if (p.test(t)) { bad++; console.log('FAIL possible secret in', f, String(p)); } }
if (fs.existsSync('.gitignore') && !/^\.env$/m.test(fs.readFileSync('.gitignore', 'utf8'))) { bad++; console.log('FAIL .env is not git-ignored'); }
console.log(bad ? 'SECRETS FAILED' : 'secrets OK (' + files.length + ' files scanned)'); process.exit(bad ? 1 : 0);
