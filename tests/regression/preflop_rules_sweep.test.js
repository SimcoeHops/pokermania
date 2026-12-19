/* Sweep of PM.coachRules.preVsRaise and PM.ranges over all 169 hand classes x positions x raise counts x stack depths x raise sizes,
   plus a random-board sweep of PM.coachRules.bluffCatch. Only invariants nobody could argue with; debatable spots are listed in the audit notes. */
require('../../js/core.js'); require('../../js/preflop.js'); require('../../js/odds.js'); require('../../js/ranges.js'); require('../../js/coach_rules.js');
const { best } = require('./refeval.js');
const R = PM.ranges, CR = PM.coachRules, RC = 'AKQJT98765432';
let bad = 0; const fail = (m, x) => { bad++; if (bad < 25) console.log('FAIL', m, JSON.stringify(x)); };
const classes = []; for (let i = 0; i < 13; i++) for (let j = i; j < 13; j++) { if (i === j) classes.push(RC[i] + RC[j]); else { classes.push(RC[i] + RC[j] + 's'); classes.push(RC[i] + RC[j] + 'o'); } }
if (classes.length !== 169) fail('class count', classes.length);
// --- opening charts ---
const ORDER = ['UTG', 'HJ', 'CO', 'BTN'];
for (let i = 0; i < 3; i++) for (const c of classes) if (R.open(ORDER[i], c, 6) && !R.open(ORDER[i + 1], c, 6)) fail('a tighter seat opens a hand a looser seat does not', [ORDER[i], c]);
for (const c of ['AA', 'KK', 'QQ', 'JJ', 'TT', 'AKs', 'AKo', 'AQs']) for (const p of ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB']) for (const n of [2, 3, 4, 6, 9]) if (!R.open(p, c, n)) fail('premium hand is not an opening hand', [c, p, n]);
for (const c of ['72o', '82o', '92o', '32o', '42o', '83o', '73o', '62o']) for (const p of ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB']) for (const n of [4, 6, 9]) if (R.open(p, c, n)) fail('trash hand opens', [c, p, n]);
// --- facing a raise ---
/* JJ and TT re-raise for value only against a late-position or small-blind opener, never against an early one or an unknown one */
for (const c of ['JJ', 'TT']) for (const eff of [20, 35, 100, 250]) for (const rp of ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', undefined]) {
  const bb = 2, r = CR.preVsRaise({ cls: c, pos: 'BTN', raises: 1, toCall: 6, effStack: eff * bb, bb, need: 6 / 15, canRaise: true, raiserPos: rp }), want = ['CO', 'BTN', 'SB'].includes(rp);
  if ((r.act === 'raise') !== want) fail('JJ/TT 3-bet only against a late or small-blind opener', [c, eff, rp, r.act]);
}
const SIZES = [2, 3, 6, 10, 25];
for (const c of classes) for (const pos of ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']) for (const raises of [1, 2, 3]) for (const eff of [20, 35, 100, 250]) for (const raiseTo of SIZES) {
  const bb = 2, effStack = eff * bb, toCall = raiseTo * bb - (pos === 'BB' ? 2 : pos === 'SB' ? 1 : 0); if (toCall > effStack || toCall <= 0) continue;
  const pot = 3 + raiseTo * bb + (raises > 1 ? raiseTo * bb : 0), need = toCall / (pot + toCall), k = [c, pos, raises, eff, raiseTo];
  const r = CR.preVsRaise({ cls: c, pos, raises, toCall, effStack, bb, need, canRaise: true, raiserPos: 'UTG' });   // an early raiser (or an unknown one): only the very best hands re-raise
  if (!r || !['raise', 'call', 'fold'].includes(r.act) || !r.head || !r.why) { fail('malformed result', [k, r]); continue; }
  if (/NaN|undefined|\[object/.test(r.head + r.why)) fail('placeholder leaked into the text', [k, r.why]);
  if ((c === 'AA' || c === 'KK') && r.act === 'fold') fail('AA/KK fold to a raise', k);
  if ((c === 'AA' || c === 'KK') && r.act !== 'raise' && raises >= 2) fail('AA/KK only call a 3-bet/4-bet', k);
  if (c === '72o' || c === '32o' || c === '82o') if (r.act !== 'fold') fail('trash continues against a raise', [k, r.act]);
  if (c[0] === c[1] && r.head === 'Call (set-mine)' && toCall * 15 > effStack) fail('set-mining at a price worse than 15:1 implied odds', [k, toCall, effStack]);
  if (c[0] === c[1] && r.act === 'call' && raises === 1 && !/^[AKQJT98765432]{2}$/.test(c)) fail('class key', c);
  if (r.act === 'raise' && raises >= 2 && !['AA', 'KK', 'AKs', 'AKo', 'QQ'].includes(c)) fail('re-raises a re-raise with a non-premium hand', [k, c]);
  if (r.act === 'raise' && raises === 1 && !['AA', 'KK', 'QQ', 'AKs', 'AKo'].includes(c)) fail('3-bets with a non-value hand', [k, c]);
}
// --- bluff-catcher guard: never a made two-pair-or-better hand, never on the flop or with nothing to call ---
const E = PM.eval, Rg = PM.rng; let calls = 0, fires = 0;
for (let t = 0; t < 60000; t++) {
  const d = Rg.shuffle(PM.cards.newDeck()), hole = d.slice(0, 2), nb = 3 + Rg.randInt(3), board = d.slice(2, 2 + nb), street = ['flop', 'turn', 'river'][nb - 3];
  const callPot = 20 + Rg.randInt(200), toCall = Rg.randInt(callPot - 10); calls++;
  const x = { street, hole, board, toCall, callPot, outs: PM.odds.outs(hole, board) };
  const f = CR.bluffCatch(x); if (!f) continue; fires++;
  if (street === 'flop') fail('bluff-catcher on the flop', x); if (!(toCall > 0)) fail('bluff-catcher with nothing to call', x);
  if (nb === 5) { const hb = best(hole.concat(board)), bbst = best(board); if (hb[0] >= 2 && hb[0] > bbst[0]) fail('bluff-catcher fold with two pair or better (using the hole cards)', { hole: hole.map(PM.cards.str), board: board.map(PM.cards.str), hand: hb[0], toCall, callPot }); }
}
console.log('preflop/bluff sweep: bluffCatch fired', fires, 'of', calls, bad ? 'FAILED' : 'OK'); process.exit(bad ? 1 : 0);
