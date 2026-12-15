global.window = global; ['core', 'preflop', 'odds', 'holdem', 'ai', 'dealers', 'commentary_lines', 'commentary', 'voice'].forEach(f => require('../js/' + f + '.js'));
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const V = PM.voice, C = PM.commentary;
ok(V.cardRef(12 * 4 + 3) === 'card/card_ace_spades' && V.cardRef(11 * 4 + 2) === 'card/card_king_hearts' && V.cardRef(0) === 'card/card_two_clubs', 'card clip ids follow the pack (rank 2..ace, suit names)');
const pk = V._build('sal', { omitted_number_unit_fragment_ids: [], clips: [
  { id: 'aside_start_01', path: 'voice/sal/aside/aside_start_01.mp3', text: 'Fresh cards. Same old crowd, sadly.', duration_ms: 2000 },
  { id: 'p_street_01', path: 'sal/frag/p_street_01.mp3', text: 'Flop', duration_ms: 500 },
  { id: 'marty', path: 'name/marty.mp3', text: 'Marty', duration_ms: 400 }] });
ok(pk.state === 'ok' && pk.clips['frag/p_street_01'].url === 'assets/voice/sal/frag/p_street_01.mp3' && pk.clips['aside/aside_start_01'].url === 'assets/voice/sal/aside/aside_start_01.mp3', 'manifest paths resolve whichever way they are rooted');
ok(pk.text['fresh cards same old crowd sadly'] === 'aside/aside_start_01', 'asides are matched by text, punctuation ignored');
ok(V._build('x', { clips: [] }).state === 'none', 'an empty manifest means "no pack"');
// texture wording is the pack's, with matching clip ids
const board = [12 * 4, 12 * 4 + 1, 5 * 4 + 2]; // A A 7
const g = { board, seats: [] }; C.basic = true; const tb = C.street(g, { street: 'flop', cards: board }); ok(/^Flop: [^.]*\.$/.test(tb) && C.takeCue().fact.length === 1 && C.heroTurn({ toCall: 20 }, { pot: 60, bb: 2 }) === null, 'Basics: the flop is just the cards, no board reading, no odds talk'); C.basic = false; const t = C.street(g, { street: 'flop', cards: board });
const cue = C.takeCue(); ok(/^Flop: /.test(t) && cue && cue.fact[0] === 'frag/p_street_01' && cue.fact.some(r => /p_texture_06/.test(r)) && /bluffs get cheaper/.test(t), 'flop cue = street word + texture clip, text matches pack wording');
ok(C.takeCue() === null, 'a cue is handed out once');
C.heroFold({ toCall: 0 }); ok(C.takeCue().fact[0] === 'frag/p_award_14', 'free-check note maps to p_award_14');
C.heroTurn({ toCall: 20 }, { pot: 60, bb: 2 }); ok(C.takeCue() === null, 'lines that carry numbers are never voiced');

// the real pack (when present): every clip the game can ask for exists for every dealer, and every clip file is on disk
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..', 'assets', 'voice');
if (fs.existsSync(root)) {
  ['profiles', 'ai'].forEach(f => require('../js/' + f + '.js'));
  const need = []; for (let i = 1; i <= 7; i++) need.push('frag/p_street_0' + i); for (let i = 1; i <= 10; i++) need.push('frag/p_texture_' + String(i).padStart(2, '0')); need.push('frag/p_award_14');
  ['high_card', 'pair', 'two_pair', 'straight', 'flush', 'full_house', 'straight_flush', 'royal_flush'].forEach(h => need.push('frag/h_' + h));
  for (let c = 0; c < 52; c++) need.push(V.cardRef(c)); PM.AI.ROSTER.forEach(p => need.push('namewin/win_' + p.id, 'name/' + p.id));
  const asides = Object.values(PM.commentaryLines).flat();
  PM.dealers.DEALERS.forEach(d => {
    const mp = path.join(root, d.id, 'manifest.json'); if (!fs.existsSync(mp)) { console.log('skip ', d.id, '(no pack)'); return; }
    const pk = V._build(d.id, JSON.parse(fs.readFileSync(mp, 'utf8')));
    ok(need.every(r => pk.clips[r]), d.id + ': every card, name, street, texture and hand clip is in the manifest');
    ok(Object.values(pk.clips).every(c => fs.existsSync(path.join(root, d.id, c.url.slice(('assets/voice/' + d.id + '/').length)))), d.id + ': every manifest clip exists on disk');
    const miss = asides.filter(t => !pk.text[t.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()]).length; console.log('note ', d.id + ': ' + miss + ' asides have no matching clip yet (they stay text-only)');
  });
}
console.log(bad ? 'VOICE FAILED' : 'voice OK'); process.exit(bad ? 1 : 0);
