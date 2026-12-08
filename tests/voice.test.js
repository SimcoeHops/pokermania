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
const g = { board, seats: [] }; const t = C.street(g, { street: 'flop', cards: board });
const cue = C.takeCue(); ok(/^Flop: /.test(t) && cue && cue.fact[0] === 'frag/p_street_01' && cue.fact.some(r => /p_texture_06/.test(r)) && /bluffs get cheaper/.test(t), 'flop cue = street word + texture clip, text matches pack wording');
ok(C.takeCue() === null, 'a cue is handed out once');
C.heroFold({ toCall: 0 }); ok(C.takeCue().fact[0] === 'frag/p_award_14', 'free-check note maps to p_award_14');
C.heroTurn({ toCall: 20 }, { pot: 60, bb: 2 }); ok(C.takeCue() === null, 'lines that carry numbers are never voiced');
console.log(bad ? 'VOICE FAILED' : 'voice OK'); process.exit(bad ? 1 : 0);
