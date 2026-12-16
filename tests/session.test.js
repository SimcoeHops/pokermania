/* session goals: old saves migrate, and the process goals count what they say they count */
global.window = global; global.document = undefined;
require('../js/core.js'); require('../js/session.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const S = PM.session, base = { v: 1, played: 3, startStack: 200, bb: 2, net: 0, hands: [], moments: [] };
const old = S.clean(Object.assign({}, base, { goals: [{ id: 'ahead', have: 1 }, { id: 'raise3', have: 2 }, { id: 'herocall', have: 1, done: true }] }));
ok(old && old.goals.map(g => g.id).join() === 'floor,open2,cbet', 'an old save cleans to ' + (old && old.goals.map(g => g.id)));
ok(old && old.goals.every(g => g.have === 0 && !g.done), 'migrated goals restart at zero');
const cur = S.clean(Object.assign({}, base, { goals: [{ id: 'goodfold', have: 2 }, { id: 'sound', have: 2 }, { id: 'cbet', have: 0 }] }));
ok(cur && cur.goals[0].have === 2 && cur.goals[0].need === 3, 'a current goal keeps its progress');
ok(!S.clean(Object.assign({}, base, { goals: [{ id: 'floor' }, { id: 'floor' }, { id: 'cbet' }] })), 'wrong slots are rejected');
/* a minimal fake hand */
const mkGame = log => ({ handNo: 1, bb: 2, raisesPreflop: log.filter(a => a.street === 'preflop' && a.type === 'raise').length, seats: [{ id: 0, isHuman: true, folded: false, stack: 200 }, { id: 1, persona: { id: 'sam' }, stack: 200, invested: 0 }], log });
const result = { results: [{ seat: { isHuman: true }, net: 0 }], awards: [{ seat: { id: 9 }, amount: 10 }], showdown: false };
const s = S.start(mkGame([]), { rand: () => 0 });
const run = (log) => { const g = mkGame(log); return S.onHandEnd(s, g, result, {}); };
let h = run([{ seat: 0, street: 'preflop', type: 'call', to: 2, toCall: 2 }, { seat: 1, street: 'preflop', type: 'raise' }]);
ok(h.limped === true, 'a limp followed by a raise still counts as a limp');
h = run([{ seat: 0, street: 'preflop', type: 'raise' }, { seat: 0, street: 'flop', type: 'raise' }]);
ok(h.rfi && h.cbet && h.raisedPre, 'raise first in, then bet the flop');
h = run([{ seat: 1, street: 'preflop', type: 'raise' }, { seat: 0, street: 'preflop', type: 'raise' }, { seat: 0, street: 'flop', type: 'raise' }]);
ok(!h.rfi && h.cbet, '3-betting is not raising first in');
const html = S.summaryHtml(Object.assign(S.start(mkGame([]), { rand: () => 0 }), { hands: [{ no: 1, net: 0, foldedPre: true, kinds: [] }, { no: 2, net: 0, foldedPre: true, kinds: [] }] }));
ok(/three hands in four/.test(html), 'a tight session gets the reassurance line');
/* the end screen grades how you played, not what the cards did */
const dec = (bad, head, why) => ({ hand: 1, street: 'flop', bad, head, why });
const hs = (n, good, bad, slips, net) => ({ no: n, net: net || 0, foldedPre: false, kinds: [], good, bad, goodFolds: 0, slips: slips || [] });
const slip = { t: 'That was a limp.', w: 'Raise or fold instead.' };
let P1 = S.playGrade({ bb: 2, net: -60, hands: [hs(1, 3, 0), hs(2, 3, 0), hs(3, 2, 1, [slip])] });
ok(P1.label === 'Sharp play' && P1.good === 8 && P1.bad === 1 && /lost chips but played well/.test(P1.note), 'good play with a losing result: praised, and told it is variance');
let P2 = S.playGrade({ bb: 2, net: 60, hands: [hs(1, 1, 2, [slip]), hs(2, 1, 2, [slip])] });
ok(P2.label === 'Leaky play' && /cards did the work/.test(P2.note) && P2.top.n === 2, 'leaky play with a winning result: told the cards helped');
ok(S.playGrade({ bb: 2, net: 0, hands: [hs(1, 1, 0)] }).label === null, 'too few graded decisions: no play grade');
ok(S.playGrade({ bb: 2, net: 0, hands: [hs(1, 4, 0)] }).label === 'Clean play', 'no slips: clean play');
const gm = mkGame([{ seat: 0, street: 'preflop', type: 'fold' }]);
const sg = S.start(gm, { rand: () => 0 }); const hg = S.onHandEnd(sg, gm, result, { decs: [dec(false, 'Good fold.', 'x'), dec(true, 'That was a limp.', 'y'), dec(false, 'Nice bet.', 'z')] });
ok(hg.good === 2 && hg.bad === 1 && hg.goodFolds === 1 && hg.slips[0].t === 'That was a limp.', 'a hand records its graded decisions');
const html2 = S.summaryHtml(Object.assign(S.start(mkGame([]), { rand: () => 0 }), { net: -60, hands: [hs(1, 3, 0), hs(2, 3, 0), hs(3, 2, 1, [slip])] }));
ok(/Sharp play/.test(html2) && /8 of 9/.test(html2) && /Work on next/.test(html2) && /That was a limp/.test(html2), 'the summary leads with how you played and what to fix');
/* the highlight reel keeps the best pot and the worst beat, and survives a save/load */
{
  const foe = { id: 1, persona: { id: 'sam', short: 'Sam', img: 'assets/avatars/sam.jpg' }, handName: 'Pair of Aces' }, me = { id: 0, isHuman: true, folded: false, stack: 200, handName: 'Flush, Ace high' };
  const gm2 = { handNo: 1, bb: 2, seats: [me, foe], log: [] }, S2 = S.start(gm2, { rand: () => 0 });
  const res = (n, sd) => ({ results: [{ seat: me, net: n }, { seat: foe, net: -n }], awards: [{ seat: n > 0 ? me : foe, amount: Math.abs(n) * 2 }], showdown: sd });
  const hand = (no, n, sd) => { gm2.handNo = no; S.onHandEnd(S2, gm2, res(n, sd), {}); };
  hand(1, 10, true); hand(2, 40, true); hand(3, -6, false); hand(4, -30, true); hand(5, -12, true);
  ok(S2.reel.best && S2.reel.best.no === 2 && S2.reel.best.net === 40, 'the best pot is the biggest win');
  ok(S2.reel.worst && S2.reel.worst.no === 4 && S2.reel.worst.foeId === 'sam' && /ace/i.test(S2.reel.worst.theirs), 'the worst beat is the biggest showdown loss, with the winner named');
  const back = S.clean(JSON.parse(JSON.stringify(Object.assign({}, S2, { played: 5, hands: S2.hands }))));
  ok(back && back.reel.best.no === 2 && back.reel.worst.foeImg === 'assets/avatars/sam.jpg', 'the reel survives a save');
  const html2 = S.summaryHtml(S2);
  ok(/Highlight reel/.test(html2) && /Best pot/.test(html2) && /Worst beat/.test(html2) && /sam\.jpg/.test(html2), 'the summary shows both cards');
  global.PM.avSheets = { sam: ['win', 'lose'] };
  ok(/avCrop\('sam','lose'/.test(S.summaryHtml(S2)) && /avCrop\('sam','win'/.test(S.summaryHtml(S2)), 'the best pot shows the loser wincing and the worst beat shows the winner grinning');
}
console.log(fail ? 'session FAIL' : 'session OK'); process.exit(fail ? 1 : 0);
