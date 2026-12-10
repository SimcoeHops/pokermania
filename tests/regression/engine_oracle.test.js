/* Property test for js/holdem.js against an INDEPENDENT oracle: random stacks (incl. shorter than the blinds), random and garbage actions.
   Oracle re-derives, from the event stream only: whose turn it is, toCall, minTo, canRaise (full-raise / short all-in rules), callPot, the uncalled refund,
   main/side pots, winners (reference evaluator) and odd-chip order, then checks stacks, conservation and betting-round closure.
   usage: node engine_oracle.test.js [hands=3000] [seed] */
require('../../js/core.js'); require('../../js/preflop.js'); require('../../js/odds.js'); require('../../js/holdem.js');
const { best, cmp } = require('./refeval.js');
const HANDS = +process.argv[2] || 3000, SEED = +process.argv[3] || (Date.now() & 0xffffff);
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry(SEED), ri = n => Math.floor(rnd() * n);
let bad = 0; const fail = (m, ctx) => { bad++; if (bad <= 12) console.log('FAIL', m, ctx === undefined ? '' : JSON.stringify(ctx)); };
const shuffleDeck = () => { const d = PM.cards.newDeck(); for (let i = d.length - 1; i > 0; i--) { const j = ri(i + 1); [d[i], d[j]] = [d[j], d[i]]; } return d; };

(async () => {
  let stats = { hands: 0, showdowns: 0, sidePots: 0, shortBlind: 0, shortRaise: 0, turns: 0, uncalled: 0, multiPotWinners: 0, chops: 0 };
  for (let hn = 0; hn < HANDS; hn++) {
    const n = 2 + ri(9), bb = [2, 10, 20][ri(3)], sb = bb / 2;
    const seatsOpt = []; for (let i = 0; i < n; i++) { const k = ri(6); seatsOpt.push({ stack: k === 0 ? 1 + ri(bb * 2) : k === 1 ? bb * (2 + ri(8)) : k === 2 ? bb * (10 + ri(60)) : bb * (50 + ri(150)) }); }
    const startStacks = seatsOpt.map(s => s.stack);
    const rakeOn = ri(3) === 0, RK = { pct: 0.1, cap: 3 + ri(20) };
    const O = { n, bb, sb, button: ri(n), straddle: ri(4) === 0 ? 1 : 0, gross: new Array(n).fill(0), bet: new Array(n).fill(0), folded: new Array(n).fill(false), allIn: new Array(n).fill(false), cur: 0, lastFull: bb, actedSince: new Array(n).fill(false), prev: -1, street: 'preflop', uncalled: null, cnt: 0 };
    const g = new PM.Game({ sb, bb, button: O.button, straddle: O.straddle, rake: rakeOn ? RK : null, makeDeck: shuffleDeck, seats: seatsOpt.map(s => Object.assign({ persona: { loose: 1 } }, s)),
      hooks: {
        event: async (t, d, game) => {
          if (t === 'blinds') { game.seats.forEach(s => { O.gross[s.id] = s.bet; O.bet[s.id] = s.bet; O.allIn[s.id] = s.allIn; O.folded[s.id] = s.folded; });
            O.cur = Math.max(bb, ...O.bet); O.lastFull = d.straddleIdx >= 0 ? bb * 2 : bb; O.stdl = d.straddleIdx; O.bbIdx = d.bbIdx; O.sbIdx = d.sbIdx;
            if (O.bet[d.sbIdx] < sb || O.bet[d.bbIdx] < bb) stats.shortBlind++;
            // blinds: sb = next live after button (heads-up: the button), bb after that
            const live = game.seats.filter(s => !s.out).map(s => s.id), nextLive = i => { for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (live.includes(j)) return j; } };
            const eSb = live.length === 2 ? game.button : nextLive(game.button), eBb = nextLive(eSb);
            if (d.sbIdx !== eSb || d.bbIdx !== eBb) fail('blind seats', { sb: d.sbIdx, bb: d.bbIdx, eSb, eBb, button: game.button });
            if (live.length === 2 && game.button !== d.sbIdx) fail('heads-up: the button posts the small blind');
            O.acted = new Array(n).fill(false); O.prev = d.straddleIdx >= 0 ? d.straddleIdx : d.bbIdx; O.first = true; }
          if (t === 'street') { O.sawFlop = true; // betting round must have closed: everybody still able to act has matched the bet
            if (!d.runout) { const need = game.seats.filter((s, i) => !s.out && !s.folded && !s.allIn && O.bet[i] !== O.cur); if (need.length) fail('street dealt while a player had not matched', { street: d.street, seats: need.map(s => s.id), cur: O.cur }); }
            O.bet.fill(0); O.cur = 0; O.lastFull = bb; O.acted = new Array(n).fill(false); O.prev = game.button; O.street = d.street; O.first = true; }
          if (t === 'action') { const a = d.action, i = a.seat; stats.turns++;
            if (a.type === 'fold') O.folded[i] = true;
            else if (a.type === 'call') { O.gross[i] += a.amount; O.bet[i] += a.amount; }
            else if (a.type === 'raise') { const inc = a.to - O.cur; O.gross[i] += a.amount; O.bet[i] = a.to;
              if (inc >= O.lastFull) { O.lastFull = inc; O.acted = new Array(n).fill(false); } else stats.shortRaise++;
              O.cur = a.to; }
            O.acted[i] = true; if (game.seats[i].stack === 0) O.allIn[i] = true; O.prev = i; }
          if (t === 'uncalled') { O.uncalled = d; stats.uncalled++; }
        },
        act: async (s, info) => {
          const i = s.id, game = s.constructor === Object ? null : null;
          // ---- verify the info the engine hands to the decision code against the oracle ----
          if (O.folded[i] || O.allIn[i] || s.stack <= 0) fail('asked a player who cannot act', { i });
          const g_ = info.game, toCall = Math.min(O.cur - O.bet[i], s.stack);
          if (info.toCall !== toCall) fail('toCall', { seat: i, engine: info.toCall, oracle: toCall, street: O.street });
          const maxTo = s.stack + O.bet[i]; if (info.maxTo !== maxTo) fail('maxTo', { engine: info.maxTo, oracle: maxTo });
          const others = g_.seats.filter((o, j) => j !== i && !o.out && !o.folded && !o.allIn);
          const canRaise = maxTo > O.cur && (!O.acted[i] || O.cur - O.bet[i] >= O.lastFull) && others.length > 0;
          if (info.canRaise !== canRaise) fail('canRaise', { seat: i, engine: info.canRaise, oracle: canRaise, cur: O.cur, bet: O.bet[i], lastFull: O.lastFull, acted: O.acted[i], street: O.street });
          if (canRaise && info.minTo !== Math.min(maxTo, O.cur + O.lastFull)) fail('minTo', { engine: info.minTo, oracle: Math.min(maxTo, O.cur + O.lastFull), cur: O.cur, lastFull: O.lastFull });
          const cap = O.gross[i] + toCall; let cp = 0; g_.seats.forEach((o, j) => { cp += j === i ? O.gross[j] : Math.min(O.gross[j], cap); });
          if (info.callPot !== cp) fail('callPot', { engine: info.callPot, oracle: cp, gross: O.gross.slice() });
          if (g_.pot !== O.gross.reduce((a, b) => a + b, 0)) fail('pot != sum of contributions', { pot: g_.pot, sum: O.gross.reduce((a, b) => a + b, 0) });
          // ---- whose turn is it? first live seat clockwise after the previous actor who still owes an action ----
          let exp = -1; for (let k = 1; k <= n; k++) { const j = (O.prev + k) % n, o = g_.seats[j]; if (!o.out && !O.folded[j] && !O.allIn[j] && (!O.acted[j] || O.bet[j] < O.cur)) { exp = j; break; } }
          if (exp !== i) fail('acting out of turn', { expected: exp, got: i, prev: O.prev, street: O.street });
          if (info.toCall > 0 && info.canCheck) fail('canCheck with toCall > 0');
          // ---- the (random / hostile) decision ----
          const r = rnd(); let act;
          if (r < 0.04) act = [undefined, null, { type: 'dance' }, { type: 'raise', to: NaN }, { type: 'raise', to: -50 }, { type: 'bet', to: 1e12 }, { type: 'raise' }, { type: 'check' }, { type: 'call' }, { type: 'fold' }][ri(10)];
          else if (toCall === 0) act = r < 0.5 ? { type: 'check' } : { type: 'raise', to: [info.minTo, info.maxTo, info.minTo + ri(Math.max(1, info.maxTo - info.minTo + 1)), O.cur + Math.round(g_.pot * (0.3 + rnd()))][ri(4)] };
          else act = r < 0.3 ? { type: 'fold' } : r < 0.62 ? { type: 'call' } : { type: 'raise', to: [info.minTo, info.maxTo, info.minTo + ri(Math.max(1, info.maxTo - info.minTo + 1)), info.minTo - 1][ri(4)] };
          return act;
        }
      } });
    const chipsBefore = g.totalChips();
    let result; try { result = await g.playHand(); } catch (e) { fail('exception', e.stack); continue; }
    stats.hands++;
    if (!result) continue;
    if (g.totalChips() !== chipsBefore || g.rakeTotal !== (result ? result.rake : 0)) fail('chips not conserved', { before: chipsBefore, after: g.totalChips() });
    if (g.seats.some(s => s.stack < 0 || !Number.isInteger(s.stack))) fail('negative or fractional stack', g.seats.map(s => s.stack));
    // ---------- oracle showdown ----------
    const gross = O.gross.slice(), live = g.seats.filter(s => !s.out && !s.folded);
    let refund = new Array(n).fill(0);
    const order = gross.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
    if (order[0][0] > order[1][0] && !O.folded[order[0][1]]) refund[order[0][1]] = order[0][0] - order[1][0];
    if (O.uncalled && (O.uncalled.seat.id !== order[0][1] || O.uncalled.amount !== refund[order[0][1]])) fail('uncalled refund', { engine: O.uncalled && O.uncalled.amount, oracle: refund[order[0][1]] });
    if (!O.uncalled && refund.some(x => x > 0)) fail('missing uncalled refund', { refund });
    const net = gross.map((v, i) => v - refund[i]); const win = new Array(n).fill(0);
    const totalNet = net.reduce((a, b) => a + b, 0); let rake = 0;
    if (rakeOn && (live.length > 1 || O.sawFlop)) rake = Math.max(0, Math.min(RK.cap, Math.floor(totalNet * RK.pct), totalNet - 1));
    if (result.rake !== rake) fail('rake amount', { engine: result.rake, oracle: rake, totalNet, cap: RK.cap, contested: live.length > 1, sawFlop: !!O.sawFlop });
    let rakeLeft = rake;
    const wasLive = g.seats.map((s, i) => !s.out && !O.folded[i]);
    if (live.length === 1) { win[live[0].id] = totalNet - rake; }
    else {
      stats.showdowns++; const board = result.board; if (board.length !== 5) fail('showdown with a short board', board);
      const val = {}; live.forEach(s => { val[s.id] = best(s.hole.concat(board)); });
      const levels = [...new Set(live.map(s => net[s.id]))].sort((a, b) => a - b); let prev = 0, pots = 0;
      for (const lv of levels) { let amt = 0; for (let i = 0; i < n; i++) amt += Math.max(0, Math.min(net[i], lv) - Math.min(net[i], prev));
        const elig = live.filter(s => net[s.id] >= lv); prev = lv; if (amt <= 0) continue; pots++; { const t = Math.min(amt, rakeLeft); amt -= t; rakeLeft -= t; } if (amt <= 0) continue;
        let top = null; elig.forEach(s => { if (!top || cmp(val[s.id], top) > 0) top = val[s.id]; }); const w = elig.filter(s => cmp(val[s.id], top) === 0);
        const share = Math.floor(amt / w.length); let rem = amt - share * w.length; if (w.length > 1) stats.chops++;
        for (let k = 1; k <= n; k++) { const s = g.seats[(g.button + k) % n]; if (w.includes(s)) { win[s.id] += share + (rem > 0 ? 1 : 0); if (rem > 0) rem--; } } }
      // chips above the highest live level can only be dead money from folded players: give to the last pot's winners (engine does the same)
      const maxLive = levels[levels.length - 1]; let extra = 0; for (let i = 0; i < n; i++) if (net[i] > maxLive) extra += net[i] - maxLive;
      if (extra > 0) fail('dead money above the highest live contribution (should be refunded)', { net, extra });
      if (pots > 1) stats.sidePots++;
    }
    g.seats.forEach((s, i) => { const want = startStacks[i] - gross[i] + refund[i] + win[i]; if (s.stack !== want) fail('final stack', { seat: i, engine: s.stack, oracle: want, start: startStacks[i], gross: gross[i], refund: refund[i], win: win[i], n, folded: O.folded.slice(), hole: g.seats.map(x => x.hole.map(PM.cards.str).join('')), board: result.board.map(PM.cards.str) }); });
  }
  console.log('engine oracle: seed', SEED, JSON.stringify(stats), bad ? 'FAILED (' + bad + ')' : 'OK');
  process.exit(bad ? 1 : 0);
})();
