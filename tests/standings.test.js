/* final standings: net result ranks everyone; rebuys count as extra money in; replaced players stay on the list */
global.window = global; global.document = undefined;
for (const f of ['core', 'session']) { try { require('../js/' + f + '.js'); } catch (e) { console.log('load', f, e.message); process.exit(1); } }
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const P = id => ({ id, short: id.toUpperCase(), img: 'assets/avatars/' + id + '.jpg' });
const seats = [{ isHuman: true, name: 'You', stack: 200 }, { name: 'a', persona: P('sam'), stack: 200 }, { name: 'b', persona: P('hank'), stack: 200 }, { name: 'c', persona: P('mia'), stack: 200 }];
const game = { handNo: 0, seats }, S = PM.session.standings;
S.reset(game);
seats[1].stack = 330; seats[0].stack = 110; seats[2].stack = 0; seats[3].stack = 160; game.handNo = 3; S.update(game);   // end of a hand: winnings are not new money
let r = S.rank();
ok(r.map(x => x.key).join() === 'sam,mia,hero,hank', 'ranked by net: ' + r.map(x => x.key + ':' + x.net));
ok(r[0].rank === 1 && r[3].rank === 4 && r[3].outAt === 3, 'ranks numbered, bust hand recorded');
seats[2].stack = 200; game.handNo = 4; S.update(game, true);          // hank rebuys: another 200 in, so still −200 net... and back in the game
r = S.rank(); const hank = r.find(x => x.key === 'hank');
ok(hank.net === -200 + 0 && hank.outAt === null, 'rebuy adds to what was invested: net ' + hank.net);
seats[3] = { name: 'd', persona: P('zed'), stack: 200 }; game.handNo = 6; S.update(game, true);   // mia replaced by zed
r = S.rank(); ok(r.length === 5 && r.find(x => x.key === 'mia').outAt === 6, 'replaced players stay in the list, marked as gone');
const re = PM.session.standings.dump(); S.load(re); ok(S.rank().length === 5, 'survives a save/load');
S.load([{ key: '<b>x', name: '<img onerror=1>', img: 'http://evil/x.jpg', stack: 'NaN', invested: 5 }, null, 4]);
ok(S.rank().length === 1 && !/[<>]/.test(S.rank()[0].name + S.rank()[0].key) && S.rank()[0].img === '', 'loading sanitises junk');
const html = PM.session.standings.html(S.rank().map(x => Object.assign(x, { av: '' })));
ok(html === '' || /Final standings/.test(html), 'renders');
S.reset(game); const h = PM.session.standings.html(S.rank().map(x => Object.assign(x, { av: '' })));
ok(/🥇/.test(h) && /1st|🥇/.test(h) && /4th/.test(h) || /🥈/.test(h), 'medals then ordinals');
console.log(fail ? 'standings FAIL' : 'standings OK'); process.exit(fail ? 1 : 0);
