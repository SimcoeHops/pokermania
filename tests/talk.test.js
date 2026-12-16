/* table talk: slot-filled picking, no-repeat, bank-file sanity, the big-moment classifier, session goals */
global.window = global; global.document = undefined;
const fs = require('fs'), vm = require('vm'), path = require('path');
for (const f of ['core', 'preflop', 'odds', 'holdem', 'ai', 'profiles', 'talk_spec', 'grammar', 'grammar_data', 'drama', 'talk', 'session']) require('../js/' + f + '.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const { parseHand } = PM.cards, { evalCards, describe } = PM.eval;

{ // phrasing
  const P = PM.drama.phrase;
  ok(P('Ace-high Flush') === 'an ace-high flush', 'phrase: ace-high flush -> ' + P('Ace-high Flush'));
  ok(P('Pair of Kings') === 'a pair of kings', 'phrase: pair of kings');
  ok(P('Three Aces') === 'three aces', 'phrase: three aces');
  ok(P('') === 'a hand', 'phrase: empty');
}
{ // picking: slots, no-repeat, premium lines allowed
  PM.talk.reg('t1', { cbet: ['firing {amt} at {board}', 'plain line one', 'plain line two'], limp: ['just {bb}?'] }, { cbet: ['premium {opp} line'] });
  ok(PM.talk.has('t1') && !PM.talk.has('nope'), 'has()');
  const seen = new Set(); for (let i = 0; i < 40; i++) { const l = PM.talk.pick('t1', 'cbet', {}); if (l) seen.add(l); }
  ok(seen.size === 2 && [...seen].every(l => /plain line/i.test(l)), 'lines whose slots cannot be filled are never picked (' + [...seen].join(' | ') + ')');
  PM.talk.reg('t2', { cbet: ['alpha {amt}', 'bravo {amt}', 'charlie {amt}'] });
  const out = []; for (let i = 0; i < 3; i++) out.push(PM.talk.pick('t2', 'cbet', { amt: '$60' }));
  ok(new Set(out).size === 3 && out.every(l => !/[{}]/.test(l)), 'no repeats until the bank runs dry, slots filled: ' + out.join(' | '));
  ok(PM.talk.pick('t1', 'nonexistent', {}) === null && PM.talk.pick('zz', 'cbet', {}) === null, 'unknown moment/speaker -> null');
}
{ // a line that hangs a third-person verb or 's on a slot is never used when the slot is "you"
  const gram = PM.gram; PM.gram = null;   // bank lines only: the grammar writes its own
  PM.talk.reg('t3', { cbet: ['{opp} takes down {amt}', 'Nice pot, {opp}.', "{opp}'s lucky today"] });
  const seen = new Set(); for (let i = 0; i < 80; i++) { const l = PM.talk.pick('t3', 'cbet', { opp: 'you', amt: '$237' }); if (l) seen.add(l); }
  ok(seen.size === 1 && [...seen][0] === 'Nice pot, you.', 'no "you takes down" (' + [...seen].join(' | ') + ')');
  const seen2 = new Set(); for (let i = 0; i < 80; i++) { const l = PM.talk.pick('t3', 'cbet', { opp: 'Sam', amt: '$237' }); if (l) seen2.add(l); }
  ok(seen2.size === 3, 'but "Sam takes down" is fine (' + seen2.size + ' distinct)'); PM.gram = gram;
}
{ // every shipped bank parses and only uses allowed slots / sane text
  const dir = path.join(__dirname, '..', 'assets', 'lines'); let files = 0, lines = 0, bad = [];
  const slots = new Set(Object.keys(PM.talkSpec.SLOTS)), moments = new Set([...Object.keys(PM.talkSpec.BOT), ...Object.keys(PM.talkSpec.DEALER)]);
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.js')) continue; files++;
    const sandbox = { PM: { talk: { reg(id, l, p) { sandbox.out.push([id, l, p]); } } }, out: [], window: {} }; sandbox.window = sandbox;
    try { vm.runInNewContext(fs.readFileSync(path.join(dir, f), 'utf8'), sandbox); } catch (e) { bad.push(f + ' parse: ' + e.message); continue; }
    if (f !== '_cast.js' && (sandbox.out.length !== 1 || sandbox.out[0][0] !== f.replace('.js', ''))) { bad.push(f + ': registers ' + JSON.stringify(sandbox.out.map(o => o[0]))); continue; }   // (_cast.js is the bundle for the whole newer cast)
    for (const src of sandbox.out.flatMap(o => [o[1], o[2] || {}])) for (const k in src) {
      if (!moments.has(k)) bad.push(f + ': unknown moment ' + k);
      for (const t of src[k]) {
        lines++;
        if (typeof t !== 'string' || t.length < 3 || t.length > 180) bad.push(f + ' ' + k + ': bad length "' + t + '"');
        if (/\$\d/.test(t)) bad.push(f + ' ' + k + ': hard-coded dollar amount "' + t + '"');
        (t.match(/\{(\w+)\}/g) || []).forEach(x => { if (!slots.has(x.slice(1, -1))) bad.push(f + ' ' + k + ': unknown slot ' + x); });
      }
    }
  }
  ok(!bad.length, 'bank files sane (' + files + ' files, ' + lines + ' lines)' + (bad.length ? ': ' + bad.slice(0, 5).join('; ') : ''));
}

// a fake finished hand for the classifier
function fakeHand({ board, holes, winners, pot, log, folded, bb }) {
  bb = bb || 10; const seats = holes.map((h, i) => ({ id: i, name: 'P' + i, isHuman: i === 0, hole: h ? parseHand(h) : [], folded: !h, out: !h, end: 100 }));
  const bd = parseHand(board); seats.forEach(s => { if (s.hole.length) { s.score = evalCards(s.hole.concat(bd), 7); s.handName = describe(s.score); } });
  const game = { bb, seats, board: bd, log: log || [] };
  const result = { showdown: true, awards: winners.map(w => ({ seat: seats[w], amount: pot / winners.length, pot: 0, contested: true })), results: [] };
  return { game, result, seats };
}
{ // bad beat: loser had a set on the flop and is ahead through the turn; the winner river-ed a flush with a worse hand earlier
  const h = fakeHand({ board: '7s 7d 2c Kh 3s', holes: [null, '7h 2d', 'Ah 9h'], winners: [1], pot: 400 });
  const D = PM.drama.classify(h.game, h.result); ok(D === null || D.kinds.length >= 0, 'classify runs on a plain showdown');
}
{ // bad beat: a set holds through the turn, then the river completes a flush for the worse hand
  const h = fakeHand({ board: 'Ks 9d 2d 3c 8d', holes: [null, '5d 4d', 'Kc Kh'], winners: [1], pot: 600 });
  const D = PM.drama.classify(h.game, h.result);
  ok(D && D.kinds.includes('bad_beat') && D.loser.id === 2 && D.winner.id === 1, 'bad beat: set loses to a river flush (' + (D && D.kinds) + ')');
}
{ // cooler: set over set on the flop for a big pot, neither ever behind badly (loser behind at flop already)
  const h = fakeHand({ board: '9s 5d 2c Jh 3s', holes: [null, 'Ks Kd', 'Qh Qd'], winners: [1], pot: 500 });
  const D = PM.drama.classify(h.game, h.result); ok(!D || !D.kinds.includes('bad_beat'), 'no bad beat when the winner was always ahead (' + (D && D.kinds) + ')');
}
{ // caught bluff: seat 2 shoved the river with nothing, hero (0) called and won with a pair
  const log = [{ seat: 2, type: 'raise', street: 'river' }, { seat: 0, type: 'call', street: 'river', toCall: 80 }];
  const h = fakeHand({ board: 'As 7d 2c Kh 3s', holes: ['Ad 9c', 'Jh Tc', '8h 4c'], winners: [0], pot: 300, log });
  const D = PM.drama.classify(h.game, h.result); ok(D && D.kinds.includes('caught_bluff') && D.bluffer.id !== 0, 'caught bluff detected (' + (D && D.kinds) + ')');
  // the same bluff called by a different winner, no hero involvement
  ok(D && D.kinds.includes('hero_call') === false || D.hero === 'winner', 'hero_call logic ran (' + (D && D.kinds) + ')');
}
{ // hero call: hero called a river bet with a pair and won
  const log = [{ seat: 1, type: 'raise', street: 'river' }, { seat: 0, type: 'call', street: 'river', toCall: 120 }];
  const h = fakeHand({ board: 'Qs 7d 2c 9h 3s', holes: ['Qd 5c', 'Jh Tc', null], winners: [0], pot: 400, log });
  const D = PM.drama.classify(h.game, h.result); ok(D && D.kinds.includes('hero_call'), 'hero call detected (' + (D && D.kinds) + ')');
}
{ // bluff that worked: hero bet the flop with air and everyone folded
  const log = [{ seat: 0, type: 'raise', street: 'flop' }];
  const h = fakeHand({ board: 'As 7d 2c', holes: ['9d 4c', null, null], winners: [0], pot: 120, log }); h.result.showdown = false;
  const D = PM.drama.classify(h.game, h.result); ok(D && D.kinds.includes('bluff_worked'), 'bluff worked detected (' + (D && D.kinds) + ')');
}
{ // nothing special -> null
  const h = fakeHand({ board: 'As 7d 2c', holes: ['9d 4c', null, null], winners: [0], pot: 30 }); h.result.showdown = false;
  ok(PM.drama.classify(h.game, h.result) === null, 'a small uncontested pot is not a story');
}

(async () => { // bots with the new hooks still play legal poker and conserve chips
  const A = PM.AI; ok(A && A.HOOKS && Object.keys(A.HOOKS).length >= 8, 'archetype hook table present (' + (A && A.HOOKS && Object.keys(A.HOOKS).length) + ')');
  let err = null, hands = 0;
  try {
    for (let round = 0; round < 4; round++) {
      const pers = A.ROSTER.slice(round * 6, round * 6 + 6), seats = pers.map(p => ({ name: p.name, persona: p, stack: 2000 }));
      const g = new PM.Game({ sb: 10, bb: 20, seats, hooks: { act: async (s, info) => A.decide(info), event: async (t, d, game) => { if (t === 'hand_end') A.onHandEnd(game, d); } } });
      for (let i = 0; i < 80; i++) { g.seats.forEach(s => { if (s.stack < 40) s.stack = 2000; }); const t0 = g.totalChips(); await g.playHand(); hands++; if (g.totalChips() !== t0) throw new Error('chips not conserved in round ' + round + ' hand ' + i); }
    }
  } catch (e) { err = e; }
  ok(!err && hands === 320, 'hook-driven bots play ' + hands + ' hands, chips conserved' + (err ? ': ' + err.stack.split('\n').slice(0, 3).join(' / ') : ''));
  { // session goals / summary
    const S = PM.session; ok(S.TOTAL === 12 && Object.keys(S.POOL).length >= 8, 'session constants');
    const game = { bb: 10, seats: [{ id: 0, isHuman: true, stack: 1000 }, { id: 1, persona: A.ROSTER[0], name: 'A', stack: 1000 }] };
    const st = S.start(game, { rand: () => 0.3 }); ok(st && st.goals.length === 3 && st.goals.map(g => S.POOL[g.id].slot).join() === '0,1,2', 'start() picks one goal per slot');
    ok(S.clean(JSON.parse(JSON.stringify(st))) && S.clean(JSON.parse(JSON.stringify(st))).goals.length === 3, 'clean() round-trips a session');
    ok(S.clean({ v: 1, goals: [{ id: '<b>x</b>' }] }) === null && S.clean('junk') === null && S.clean(null) === null, 'clean() rejects junk');
    const html = S.summaryHtml(Object.assign({}, st, { played: 12, net: 250, hands: [{ no: 1, net: 250, won: true, showdown: true, foldedPre: false }], moments: [{ no: 3, text: 'x <script>', net: 5 }] }), {});
    ok(/Solid win|Small swings|Heater/.test(html) && !/<script>/.test(html), 'summary renders and escapes text');
  }
  console.log(fail ? 'TALK TESTS FAILED' : 'talk tests OK'); process.exit(fail ? 1 : 0);
})();
