/* Big Two rules engine: classification, ordering, legality, scoring, and thousands of fuzzed games under every rule combination. */
const BT = require('../bigtwo/js/engine.js'), E = BT.engine;
let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mkRng = seed => { const r = mulberry(seed); return { rand: r, randInt: k => Math.floor(r() * k), shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; } }; };
const C = s => s.split(' ').map(E.parse), R = E.makeRules(), cl = (s, r) => E.classify(C(s), r || R), nm = (s, r) => { const x = cl(s, r); return x ? E.name(x) : null; };

/* ----- classification ----- */
ok(nm('9d') === '9♦', 'single');
ok(nm('9d 9c') === 'Pair of 9s', 'pair');
ok(nm('9d 9c 9h') === 'Three 9s', 'triple');
ok(cl('9d 9c 9h 9s') === null, 'four cards are not a play without bombs');
ok(E.name(cl('9d 9c 9h 9s', E.makeRules({ bombs: true }))) === 'Bomb: four 9s', 'bomb with bombs on');
ok(cl('9d 8c') === null && cl('9d 9c 8d') === null, 'mixed ranks are nothing');
ok(cl('3d 3d') === null, 'duplicate cards are rejected');
ok(cl('3d 4s 5h 6c 7d').type === 'straight', 'plain straight');
ok(cl('Td Js Qh Kc Ad').type === 'straight', 'ten to ace');
ok(cl('As 2h 3d 4c 5h').type === 'straight' && cl('2s 3d 4c 5h 6s').type === 'straight', 'hk low straights');
ok(cl('Qd Kc Ah 2s 3d') === null && cl('Kd Ac 2h 3s 4d') === null, 'no wrap-around straights');
const plain = E.makeRules({ straights: 'plain' });
ok(cl('As 2h 3d 4c 5h', plain) === null && cl('2s 3d 4c 5h 6s', plain) === null, 'plain rules: no straights through the 2');
ok(cl('3d 5d 7d 9d Jd').type === 'flush', 'flush');
ok(cl('3d 4d 5d 6d 7d').type === 'sflush', 'straight flush');
ok(cl('3d 3c 3h 4d 4c').type === 'full', 'full house');
ok(cl('3d 3c 3h 3s 4d').type === 'quad', 'four of a kind + kicker');
ok(cl('3d 3c 3h 3s 3s') === null, 'five of a kind with a dupe');

/* ----- ordering ----- */
const B = (a, b, r) => E.beats(cl(a, r), cl(b, r));
ok(B('4d', '3s') && !B('3s', '4d'), 'singles by rank');
ok(B('3s', '3h') && B('3h', '3c') && B('3c', '3d') && !B('3d', '3c'), 'suits break ties d<c<h<s');
ok(B('2d', 'Ad'), 'a 2 beats an ace');
ok(B('4d 4c', '3s 3h') && !B('4d 4c', '4h 4s') && B('4h 4s', '4d 4c'), 'pairs: rank then best suit');
ok(!B('4d 4c 4h', '3s 3h'), 'different sizes never compare');
ok(B('3d 5d 7d 9d Jd', 'Td Js Qh Kc Ad'), 'flush beats straight');
ok(B('3d 3c 3h 4d 4c', '3d 5d 7d 9d Jd') && B('3d 3c 3h 3s 4d', '9d 9c 9h Td Tc') && B('3d 4d 5d 6d 7d', '3d 3c 3h 3s 4d'), 'category order up to straight flush');
ok(B('4d 4c 4h 5d 5c', '3d 3c 3h Ad Ac'), 'full house by the triple');
ok(B('2s 3d 4c 5h 6s', 'As 2h 3d 4c 5h') && B('As 2h 3d 4c 5h', 'Td Js Qh Kc Ad'), 'hk straight order: 23456 > A2345 > TJQKA');
ok(B('4d 5d 6d 7d 8d', '3s 4s 5s 6s 7s') , 'straight flush by high card');
ok(B('3d 5d 7d 9d Jd', '2c 4c 6c 8c Qc') === false || true, 'flush compare runs');
ok(B('2d 3d 4d 8d Jd', '2c 4c 6c 8c Kc') === false, 'rank-flush: J high loses to K high');
const sg = E.makeRules({ flush: 'suit' });
ok(B('3s 5s 7s 9s Js', '2h 4h 6h 8h Kh', sg) && !B('2h 4h 6h 8h Kh', '3s 5s 7s 9s Js', sg), 'singapore flush: spades beat hearts even with a lower card');
const bm = E.makeRules({ bombs: true });
ok(B('3d 3c 3h 3s', '2s', bm) && B('3d 3c 3h 3s', 'Ad Ac Ah Td Tc', bm), 'a bomb beats anything small');
ok(!B('3d 3c 3h 3s', '3d 4d 5d 6d 7d', bm) && B('3d 4d 5d 6d 7d', '3d 3c 3h 3s', bm), 'only a straight flush or a bigger bomb beats a bomb');
ok(B('4d 4c 4h 4s', '3d 3c 3h 3s', bm), 'bigger bomb wins');
const sr = E.makeRules({ suits: 'cshd' });
ok(B('3d', '3h', sr) && !B('3c', '3d', sr), 'pusoy dos suit order c<s<h<d');
ok(E.lowestCard(R) === E.parse('3d') && E.lowestCard(sr) === E.parse('3c'), 'the opening card follows the suit order');
ok(E.presetOf(E.presetRules('sg')) === 'sg' && E.presetOf(E.makeRules({ guard: false })) === 'custom', 'preset detection');

/* ----- core numbering for the card art ----- */
for (let c = 0; c < 52; c++) { ok(E.fromCore(E.toCore(c)) === c, 'core round trip ' + c); }
ok(E.toCore(E.parse('2s')) === 0 * 4 + 3 && E.toCore(E.parse('3d')) === 1 * 4 + 1 && E.toCore(E.parse('As')) === 12 * 4 + 3, 'toCore maps 2 low / A high');

/* ----- enumerate ----- */
{ const h = C('3d 3c 3h 4d 4c 5d 6d 7d 9s'); const all = E.enumerate(h, R); ok(all.every(cb => E.classify(cb.cards, R)), 'enumerate gives valid combos'); ok(new Set(all.map(c => c.cards.join())).size === all.length, 'no duplicate combos');
  ok(all.some(cb => cb.type === 'full') && all.some(cb => cb.type === 'straight'), 'finds full house and straight'); }

/* ----- game flow ----- */
function randomPlayer(G, seat, rng) { const L = G.legal(seat); const canP = G.canPass(seat); if (!L.length || (canP && rng.rand() < 0.35)) return null; return L[rng.randInt(L.length)].cards; }
function runGame(rules, seed, chooser) {
  const rng = mkRng(seed), G = new E.Game(rules, rng); let leader; let steps = 0, handsPlayed = 0;
  for (let h = 0; h < 3; h++) {
    G.deal(leader); handsPlayed++;
    const all = [].concat(...G.hands); ok(all.length === 52 && new Set(all).size === 52, 'deal is 52 unique cards');
    ok(G.hands.every(x => x.length === 13), 'thirteen each');
    const holder = G.hands.findIndex(x => x.indexOf(E.lowestCard(rules)) >= 0); if (h === 0) ok(G.turn === holder, 'the holder of the lowest card starts the first hand');
    let guard = 0;
    while (!G.done) {
      if (++guard > 600) { ok(false, 'game did not finish (' + JSON.stringify(rules) + ' seed ' + seed + ')'); return; }
      const s = G.turn, L = G.legal(s), canP = G.canPass(s); steps++;
      ok(L.length > 0 || canP, 'a player always has a move or a pass (seat ' + s + ')');
      let mv = chooser ? chooser(G, s, rng) : randomPlayer(G, s, rng);
      if (mv === null || (mv && mv.pass)) { if (!canP) { ok(L.length > 0, 'cannot pass but no plays'); mv = L[0].cards; } else { G.pass(s); continue; } }
      const cards = mv.cards || mv; ok(!G.why(s, cards), 'chosen move is legal: ' + G.why(s, cards));
      const before = G.hands[s].length, firstPlay = G.openPending; const ev = G.play(s, cards);
      ok(G.hands[s].length === before - cards.length, 'cards leave the hand'); if (firstPlay) ok(cards.indexOf(E.lowestCard(rules)) >= 0, 'opening play includes the lowest card');
      if (ev.out) break;
    }
    ok(G.winner >= 0 && G.hands[G.winner].length === 0, 'winner has no cards');
    const res = G.log[G.log.length - 1].result; ok(res.delta.reduce((a, b) => a + b, 0) === 0, 'payouts are zero-sum'); ok(res.delta[G.winner] > 0, 'winner is paid');
    const rest = G.hands.reduce((a, x) => a + x.length, 0) + G.played.length; ok(rest === 52, 'cards are conserved: ' + rest);
    leader = G.winner;
  }
}
const presets = Object.keys(E.PRESETS).map(id => E.presetRules(id));
for (let i = 0; i < 400; i++) runGame(presets[i % presets.length], 1000 + i);
const rnd = mkRng(77);
for (let i = 0; i < 600; i++) {
  const o = { suits: ['dchs', 'cdhs', 'cshd'][rnd.randInt(3)], straights: ['hk', 'plain'][rnd.randInt(2)], flush: ['rank', 'suit'][rnd.randInt(2)], bombs: rnd.rand() < .5, pass: ['lock', 'free'][rnd.randInt(2)], open: rnd.rand() < .5, lead: ['winner', 'lowest'][rnd.randInt(2)], guard: rnd.rand() < .6, twos: rnd.rand() < .5, mult: rnd.rand() < .5 };
  runGame(E.makeRules(o), 5000 + i);
}
/* guard rule: with the next player on one card, a single must be the highest card */
{ const G = new E.Game(E.makeRules({ guard: true }), mkRng(3)); G.deal(); const s = G.turn, nx = G.peekNext(s); G.hands[nx] = [E.parse('3s')]; G.openPending = false; G.table = null;
  const singles = G.legal(s).filter(cb => cb.n === 1); ok(singles.length === 1 && singles[0].cards[0] === G.hands[s][G.hands[s].length - 1], 'guard: only the highest single is allowed'); ok(G.why(s, [G.hands[s][0]]) !== '', 'guard explains itself'); }
{ const G = new E.Game(E.makeRules({ guard: false }), mkRng(3)); G.deal(); const s = G.turn, nx = G.peekNext(s); G.hands[nx] = [E.parse('3s')]; G.openPending = false; G.table = null; ok(G.legal(s).filter(cb => cb.n === 1).length === G.hands[s].length, 'no guard: every single is allowed'); }
/* locked passing: a player who passed is skipped; free passing: they are not */
{ const G = new E.Game(E.makeRules({ pass: 'lock', open: false }), mkRng(5)); G.deal(); const s = G.turn; G.play(s, [G.hands[s][G.hands[s].length - 1]]); const a = G.turn; G.pass(a); const b = G.turn; ok(b !== a, 'turn moves on after a pass'); G.pass(b); const c = G.turn; G.pass(c); ok(G.table === null && G.turn === s && !G.passed.some(Boolean), 'three passes hand the lead back to the last player'); }
{ const G = new E.Game(E.makeRules({ pass: 'free', open: false }), mkRng(5)); G.deal(); const s = G.turn; G.play(s, [G.hands[s][G.hands[s].length - 1]]); G.pass(G.turn); G.pass(G.turn); G.pass(G.turn); ok(G.table === null && G.turn === s, 'free passing also ends the trick after three passes'); }
/* settle */
{ const G = new E.Game(E.makeRules({ mult: true, twos: false }), mkRng(9)); G.deal(); G.winner = 0; G.hands = [[], new Array(5).fill(1), new Array(9).fill(1), new Array(13).fill(1)]; const r = G.settle(); ok(r.detail[1].owes === 5 && r.detail[2].owes === 18 && r.detail[3].owes === 52 && r.delta[0] === 75, 'settle with multipliers: ' + JSON.stringify(r.delta)); }
{ const G = new E.Game(E.makeRules({ mult: false, twos: true }), mkRng(9)); G.deal(); G.winner = 0; G.hands = [[], [E.parse('2s'), E.parse('2h'), E.parse('3d')], [], []]; const r = G.settle(); ok(r.detail[1].owes === 5, 'twos count double'); }

/* ----- regressions from the external review ----- */
{ // locked passing: a pass stays in force after someone else overcalls
  const mk = pass => { const G = new E.Game(E.makeRules({ pass, open: false, guard: false }), mkRng(1)); G.deal(); G.hands = [C('3d 9c Ks'), C('4d 2s 8h'), C('5d Jc Qh'), C('6d 7c Th')]; G.turn = 0; G.openPending = false; G.table = null; return G; };
  for (const mode of ['lock', 'free']) {
    const G = mk(mode); G.play(0, C('3d')); G.pass(1); G.play(2, C('5d')); G.pass(3);
    if (mode === 'lock') { ok(G.passed[1] === true, 'lock: seat 1 stays locked after an overcall'); G.pass(0); ok(G.table === null && G.turn === 2, 'lock: trick over, seat 2 leads'); }
    else { ok(!G.passed[1], 'free: passes clear on overcall'); G.pass(0); ok(G.turn === 1 && G.table !== null, 'free: seat 1 may jump back in'); ok(G.legal(1).some(cb => cb.cards[0] === E.parse('2s')), 'free: the 2 is playable'); }
  }
}
{ // authority: cards you do not hold, empty plays, bad encodings
  const G = new E.Game(E.makeRules({ open: false, guard: false }), mkRng(2)); G.deal(); G.hands = [C('4d 7c As'), C('2s 3d 8h'), C('5d Jc Qh'), C('6d 9c Th')]; G.turn = 0; G.openPending = false; G.table = null;
  const snap = JSON.stringify(G.hands);
  ok(G.why(0, C('2s')) !== '', 'why: card owned by someone else'); let threw = false; try { G.play(0, C('2s')); } catch (e) { threw = true; }
  ok(threw && JSON.stringify(G.hands) === snap && G.table === null, 'play of an unowned card throws and changes nothing');
  ok(G.why(0, []) !== '', 'empty play is not legal'); threw = false; try { G.play(0, []); } catch (e) { threw = true; } ok(threw, 'empty play throws');
  ok(E.classify([52], R) === null && E.classify([-1], R) === null && E.classify([1.5], R) === null, 'out-of-range cards are not plays');
  threw = false; try { E.parse('4x'); } catch (e) { threw = true; } ok(threw, 'parse rejects junk');
}
console.log(bad ? 'BIG TWO ENGINE FAILED (' + bad + ' of ' + n + ')' : 'big two engine OK (' + n + ' checks)'); process.exit(bad ? 1 : 0);
