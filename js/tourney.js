/* PokerMania tournaments: the rules, the field and the off-screen tables. Pure bookkeeping (no DOM) so node can test it.
   You play ONE table for real (six seats). Every other table is simulated in the background, hand for hand, from the
   players' skill and stack depth: they bust, tables break, players are moved to even things out, and the final table forms.
   app.js owns the screens and the live table; this file decides who is alive, where everyone sits and what everyone is paid. */
(function (root) {
  'use strict';
  const PM = root.PM = root.PM || {};
  const SEATS = 6;

  /* the ladder. Finish in the money at one event to win a seat at the next; win the last one and the trophy is yours.
     fish/regular/shark weights say how strong the field is; lvl = hands of yours per blind level (turbo-ish: you are one of the tables) */
  const TIERS = [
    { id: 'garage', name: 'The Garage Game', sub: 'Friendly kitchen-table tournament', field: 12, lvl: 8, buyin: 20, paid: 3, skill: [0.18, 0.5], icon: '🏠', trophy: 'bronze' },
    { id: 'cardroom', name: 'Cardroom Qualifier', sub: 'Local card room, Tuesday night', field: 24, lvl: 8, buyin: 125, paid: 4, skill: [0.25, 0.62], icon: '🃏', trophy: 'bronze' },
    { id: 'regional', name: 'Regional Championship', sub: 'The big weekend event in town', field: 48, lvl: 9, buyin: 600, paid: 7, skill: [0.32, 0.75], icon: '🏆', trophy: 'silver' },
    { id: 'highroller', name: 'High Roller Invitational', sub: 'Sharks only. Bring your A-game.', field: 96, lvl: 10, buyin: 5000, paid: 14, skill: [0.45, 0.95], icon: '💎', trophy: 'silver' },
    { id: 'main', name: 'World Series of PokerMania', sub: 'The Main Event. One champion. One trophy.', field: 180, lvl: 10, buyin: 10000, paid: 27, skill: [0.3, 0.95], icon: '👑', trophy: 'gold' }
  ];
  const SCALE = 5;   // tournament chips are scaled so the numbers feel like a big event (50,000 start, 250/500 first blinds); every ratio (and so every rule and bot) is unchanged
  const START = 10000 * SCALE;
  const LEVELS = [[50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [400, 800], [500, 1000], [700, 1400], [1000, 2000], [1500, 3000], [2000, 4000], [3000, 6000], [4000, 8000], [6000, 12000], [8000, 16000], [12000, 24000], [16000, 32000], [25000, 50000], [40000, 80000], [60000, 120000], [100000, 200000], [150000, 300000], [250000, 500000]].map(l => [l[0] * SCALE, l[1] * SCALE]);
  const blindsFor = lv => LEVELS[Math.min(lv, LEVELS.length - 1)];

  const FIRST = ['Dale', 'Rosa', 'Mack', 'Ines', 'Theo', 'Gwen', 'Hugo', 'Nell', 'Omar', 'Tess', 'Boyd', 'Lena', 'Cole', 'Nina', 'Walt', 'Ivy', 'Reid', 'Maya', 'Stu', 'Dina', 'Abe', 'Cora', 'Finn', 'Gail', 'Hal', 'Jade', 'Karl', 'Lola', 'Milo', 'Nora', 'Otis', 'Pia', 'Quinn', 'Ruth', 'Seth', 'Tara', 'Ugo', 'Vera', 'Wes', 'Yara', 'Zed', 'Bea', 'Cruz', 'Dex', 'Elsa', 'Fritz', 'Greta', 'Hiro', 'Iris', 'Jax'];
  const LAST = ['Ortiz', 'Pike', 'Novak', 'Reyes', 'Bell', 'Stone', 'Okafor', 'Lund', 'Cho', 'Marsh', 'Dunn', 'Vega', 'Frost', 'Ward', 'Kim', 'Hale', 'Ruiz', 'Shaw', 'Tran', 'Voss', 'Gray', 'Moss', 'Lowe', 'Park', 'Quade', 'Rhodes', 'Sato', 'Tate', 'Ueda', 'Wolfe', 'Young', 'Zhou', 'Blake', 'Crane', 'Dietz', 'Egan', 'Flynn', 'Gold', 'Hart', 'Ives'];

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const pickIdx = (n, rand) => Math.min(n - 1, Math.floor(rand() * n));

  /** a new event. personas = the AI roster (needs id, skill); opts.hero = your display name */
  function create(tierIdx, opts) {
    opts = opts || {}; const rand = opts.rand || Math.random, tier = TIERS[tierIdx], pers = opts.personas || [];
    const [lo, hi] = tier.skill, used = {}, players = [];
    players.push({ id: 0, name: opts.hero || 'You', pid: null, skill: 0.6, chips: START, table: 0, out: false, place: null, hero: true });
    for (let i = 1; i < tier.field; i++) {
      let nm; do { nm = FIRST[pickIdx(FIRST.length, rand)] + ' ' + LAST[pickIdx(LAST.length, rand)]; } while (used[nm]); used[nm] = 1;
      const sk = clamp(lo + (hi - lo) * (rand() + rand()) / 2 + (rand() - 0.5) * 0.12, 0.08, 0.97);   // two dice: most of the field in the middle, a few fish and a few sharks
      players.push({ id: i, name: nm, pid: null, skill: Math.round(sk * 100) / 100, chips: START, table: 0, out: false, place: null, hero: false });
    }
    const T = { v: 1, tier: tierIdx, started: Date.now(), level: 0, handsInLevel: 0, hands: 0, players, nTables: Math.ceil(tier.field / SEATS), seatMap: [0, null, null, null, null, null], finished: false, heroPlace: null, log: [], bubbleSaid: false, ftSaid: false };
    /* seat everybody: you at table 0 with five random others, the rest dealt round the room */
    const order = players.map(p => p.id).filter(id => id), shuffled = shuffle(order, rand), seats = [];
    for (let t = 0; t < T.nTables; t++) seats.push([]);
    seats[0].push(0); let t = 0;
    shuffled.forEach(id => { while (seats[t % T.nTables].length >= SEATS) t++; seats[t % T.nTables].push(id); t++; });
    seats.forEach((ids, ti) => ids.forEach(id => { players[id].table = ti; }));
    T.seatMap = [0].concat(seats[0].filter(id => id !== 0).slice(0, SEATS - 1));
    while (T.seatMap.length < SEATS) T.seatMap.push(null);
    assignPersonas(T, pers, rand);
    return T;
  }
  function shuffle(a, rand) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /** everyone sitting at your table gets an AI personality whose strength is nearest to theirs (and nobody shares a face) */
  function assignPersonas(T, pers, rand) {
    if (!pers.length) return;
    const taken = new Set(); T.seatMap.forEach(id => { if (id) { const p = T.players[id]; if (p.pid) taken.add(p.pid); } });
    T.seatMap.forEach(id => {
      if (!id) return; const p = T.players[id]; if (p.pid && !(taken.has(p.pid) && countPid(T, p.pid) > 1)) return;
      const ranked = pers.filter(x => !taken.has(x.id)).sort((a, b) => Math.abs(a.skill - p.skill) - Math.abs(b.skill - p.skill)).slice(0, 3);
      const pick = ranked[pickIdx(ranked.length, rand || Math.random)] || pers[0]; p.pid = pick.id; taken.add(pick.id);
    });
  }
  const countPid = (T, pid) => T.seatMap.filter(id => id && T.players[id].pid === pid).length;

  /* push/fold: the share of hands (top X%) worth shoving from a given stack depth. M = stack / (small blind + big blind + ante).
     Shaped after the usual Nash charts: everything at M 1, about a third at M 7, a quarter at M 10; later seats shove wider. Used by the bots and by the coach. */
  const PF = [[1, 1], [2, 0.95], [3, 0.8], [4, 0.62], [5, 0.5], [6, 0.42], [7, 0.35], [8, 0.3], [10, 0.24], [12, 0.19], [16, 0.12]];
  const PFPOS = { UTG: 0.75, 'UTG+1': 0.8, 'UTG+2': 0.85, MP: 0.9, LJ: 0.95, HJ: 1.05, CO: 1.15, BTN: 1.3, SB: 1.5, BB: 1 };
  function pushPct(M, pos) {
    let v; if (M <= PF[0][0]) v = 1; else if (M >= PF[PF.length - 1][0]) v = 0.08; else { let i = 1; while (PF[i][0] < M) i++; const a = PF[i - 1], b = PF[i]; v = a[1] + (b[1] - a[1]) * (M - a[0]) / (b[0] - a[0]); }
    return clamp(v * (PFPOS[pos] || 1), 0, 1);
  }
  /** a hand that can call somebody else's shove: much tighter than a shove, because they may have a real hand */
  const callPct = (M, pos) => pushPct(M, 'UTG') * 0.55 * (pos === 'BB' ? 1.15 : 1);
  const anteFor = level => (level >= 3 ? blindsFor(level)[1] : 0);   // a big-blind ante from level 4 on, like the modern big events
  const alive = T => T.players.filter(p => !p.out);
  const aliveCount = T => { let n = 0; for (const p of T.players) if (!p.out) n++; return n; };
  const blinds = T => blindsFor(T.level);

  /** pay structure: top `paid` places share the pool on a steep curve; returns the amount for a finishing place (1 = winner) */
  function payouts(tier) {
    const n = tier.paid, pool = tier.buyin * tier.field, w = []; let sum = 0;
    for (let i = 1; i <= n; i++) { const x = 1 / Math.pow(i, 1.25); w.push(x); sum += x; }
    const out = w.map(x => Math.max(tier.buyin, Math.round(pool * x / sum / 10) * 10)); out[0] += pool - out.reduce((a, b) => a + b, 0);   // rounding and minimum cashes never change the pool: the winner's share absorbs the difference
    return out;
  }
  const prizeFor = (T, place) => { const pay = payouts(TIERS[T.tier]); return place >= 1 && place <= pay.length ? pay[place - 1] : 0; };
  const inMoney = (T, place) => place >= 1 && place <= TIERS[T.tier].paid;
  const rankOf = (T, id) => { const me = T.players[id]; if (me.out) return me.place; let r = 1; for (const p of T.players) if (!p.out && (p.chips > me.chips || (p.chips === me.chips && p.id < id))) r++; return r; };
  const totalChips = T => T.players.reduce((a, p) => a + p.chips, 0);

  const logEv = (T, ev, text) => { ev.push(text); T.log.push(text); if (T.log.length > 60) T.log.shift(); };

  /* one abstract hand at an off-screen table: two players get involved, maybe all in, and chips move. Conserves chips exactly. */
  function simHand(T, ids, rand, ev) {
    const live = ids.filter(id => T.players[id].chips > 0); if (live.length < 2) return;
    const bb = blinds(T)[1], pickW = ex => { let tot = 0; const w = live.map(id => { const v = id === ex ? 0 : Math.sqrt(T.players[id].chips) * (0.7 + 0.6 * (1 - T.players[id].skill)); tot += v; return v; }); let r = rand() * tot, k = 0; while (k < live.length - 1 && (r -= w[k]) > 0) k++; return live[k]; };
    const a = T.players[pickW(-1)], b = T.players[pickW(a.id)], s = Math.min(a.chips, b.chips), M = s / bb;
    const pAll = clamp(0.03 + 1.6 / (M + 2.5), 0.03, 0.8), allin = rand() < pAll;
    let amt = allin ? s : Math.min(s, Math.round(bb * (2 + 8 * rand() * rand()) / 5) * 5 || bb);
    const pw = allin ? clamp(0.5 + 0.22 * (a.skill - b.skill), 0.25, 0.75) : clamp(0.5 + 0.4 * (a.skill - b.skill), 0.2, 0.8);
    const w = rand() < pw ? a : b, l = w === a ? b : a; amt = Math.min(amt, l.chips);
    w.chips += amt; l.chips -= amt;
    if (l.chips <= 0) { l.chips = 0; knockOut(T, l); }
  }
  /* a player is out; the place is settled once the whole step is over (see settle), so busts in the same step are ranked by who started it with more */
  function knockOut(T, p) { if (p.out) return; p.out = true; p.place = null; T.seatMap = T.seatMap.map(id => (id === p.id ? null : id)); (T.step = T.step || []).push(p); }
  function settle(T, ev) {
    const st = T.step || []; T.step = []; if (!st.length) return;
    const A = aliveCount(T) + st.length; st.sort((a, b) => (a.s0 - b.s0) || (a.id - b.id)).forEach((p, k) => { p.place = A - k; if (p.hero) T.heroPlace = p.place; });
    st.slice().sort((a, b) => b.place - a.place).forEach(p => { if (!p.hero) logEv(T, ev, p.name + ' is out in ' + ord(p.place) + (inMoney(T, p.place) ? ' (' + fmtMoney(prizeFor(T, p.place)) + ')' : '')); });
  }
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10] || 'th');
  const fmtMoney = n => '$' + Math.round(n).toLocaleString('en-US');

  const tableIds = (T, ti) => { const o = []; for (const p of T.players) if (!p.out && p.table === ti) o.push(p.id); return o; };

  /** keep tables even: break tables that are no longer needed, then move players from the fullest to the emptiest.
      Returns the seat changes at YOUR table (so the screen can swap faces). */
  function rebalance(T, rand, ev, before) {
    const hero = T.players[0], heroTable0 = hero.table; before = before || T.seatMap.slice();
    let n = aliveCount(T), need = Math.max(1, Math.ceil(n / SEATS));
    const counts = () => { const c = []; for (let i = 0; i < T.nTables; i++) c.push(0); for (const p of T.players) if (!p.out) c[p.table]++; return c; };
    let broke = false;
    for (let g = 0; activeTables(T) > need && g < 40; g++) {
      const c = counts(); let best = -1;
      for (let i = 0; i < T.nTables; i++) { if (!c[i]) continue; if (best < 0 || c[i] < c[best] || (c[i] === c[best] && i !== hero.table && best === hero.table)) best = i; }
      const mv = tableIds(T, best);
      let moved = 0; for (const id of mv) { const cc = counts(); let dst = -1; for (let i = 0; i < T.nTables; i++) { if (i === best || !cc[i] || cc[i] >= SEATS) continue; if (dst < 0 || cc[i] < cc[dst]) dst = i; } if (dst >= 0) { T.players[id].table = dst; moved++; } }
      if (!moved) break;
      if (best === heroTable0) { broke = true; logEv(T, ev, 'Your table was broken: you are moved to a new table.'); } else logEv(T, ev, 'A table was broken and its players redistributed. ' + n + ' left.');
    }
    for (let guard = 0; guard < 60; guard++) {
      const c = counts(); let hi = -1, lo = -1;
      for (let i = 0; i < T.nTables; i++) { if (!c[i]) continue; if (hi < 0 || c[i] > c[hi]) hi = i; if (lo < 0 || c[i] < c[lo]) lo = i; }
      if (hi < 0 || c[hi] - c[lo] < 2) break;
      const cand = tableIds(T, hi).filter(id => id); const id = cand.filter(x => x !== 0)[pickIdx(Math.max(1, cand.length - (cand.includes(0) ? 1 : 0)), rand)]; if (id == null) break;
      T.players[id].table = lo;
    }
    /* your table: who stays in which seat, who leaves, who arrives */
    const here = tableIds(T, hero.table), changes = [];
    if (broke || hero.table !== heroTable0) T.seatMap = [0, null, null, null, null, null];
    else T.seatMap = T.seatMap.map(id => (id != null && !T.players[id].out && T.players[id].table === hero.table ? id : null));
    here.filter(id => !T.seatMap.includes(id)).forEach(id => { const k = T.seatMap.indexOf(null, 1); if (k > 0) T.seatMap[k] = id; });
    for (let i = 1; i < SEATS; i++) if ((before[i] || null) !== (T.seatMap[i] || null)) changes.push({ seat: i, old: before[i] || null, now: T.seatMap[i] || null });
    return { changes, broke };
  }
  const activeTables = T => { const s = new Set(); for (const p of T.players) if (!p.out) s.add(p.table); return s.size; };

  /** call after each hand at your table. stacks[i] = the chips left in seat i. Returns { events, changes, blinds, levelUp, over } */
  function afterHand(T, stacks, rand, personas, opts) {
    rand = rand || Math.random; opts = opts || {}; const ev = [], moments = [], prevMap = T.seatMap.slice(); T.step = [];
    for (const p of T.players) if (!p.out) p.s0 = p.chips;
    const inHand = T.seatMap.map((id, i) => ({ id, i })).filter(x => x.id != null);
    if (!opts.heroSim) {
      const dead = [];
      inHand.forEach(x => { const p = T.players[x.id], prev = p.chips; p.chips = Math.max(0, Math.round(stacks[x.i])); p.prev = prev; if (p.chips <= 0) dead.push(p); });
      dead.forEach(p => knockOut(T, p));
    }
    T.hands++; T.handsInLevel++;
    const reps = opts.reps || (T.h4h ? 1 : 2);   // hand-for-hand: every table plays exactly one hand per step
    for (let r = 0; r < reps; r++) for (let ti = 0; ti < T.nTables; ti++) { if (!opts.heroSim && ti === T.players[0].table) continue; simHand(T, tableIds(T, ti), rand, ev); }
    settle(T, ev);
    const hero = T.players[0];
    const res = aliveCount(T) > 1 ? rebalance(T, rand, ev, prevMap) : { changes: [], broke: false };
    if (!opts.heroSim) assignPersonas(T, personas || [], rand);
    const tier = TIERS[T.tier], n = aliveCount(T);
    if (!T.bubbleSaid && n <= tier.paid + 3 && n > tier.paid && !hero.out) { T.bubbleSaid = true; moments.push({ k: 'bubble' }); logEv(T, ev, 'THE BUBBLE: ' + (n - tier.paid) + ' more out and everyone left is in the money.'); }
    if (!hero.out && n > tier.paid && n <= tier.paid + 1 && !T.h4h && n > 2 && tier.field >= 24) { T.h4h = true; moments.push({ k: 'h4h' }); logEv(T, ev, 'HAND-FOR-HAND: every table plays one hand at a time until the bubble bursts.'); }
    if (!T.itmSaid && n <= tier.paid) { T.itmSaid = true; T.h4h = false; if (!hero.out) moments.push({ k: 'itm' }); logEv(T, ev, 'The bubble has burst: everyone left is in the money.'); }
    if (!T.ftSaid && n <= SEATS && n > 1 && tier.field > SEATS) { T.ftSaid = true; if (!hero.out) moments.push({ k: 'ft' }); logEv(T, ev, 'FINAL TABLE: ' + n + ' players remain.'); }
    if (!T.huSaid && n === 2 && tier.field > 2) { T.huSaid = true; if (!hero.out) moments.push({ k: 'hu' }); logEv(T, ev, 'HEADS-UP for the title.'); }
    if (res.broke && !hero.out) moments.push({ k: 'break' });
    let levelUp = false; if (T.handsInLevel >= tier.lvl) { T.handsInLevel = 0; T.level++; levelUp = true; }
    if (n === 1) { const w = alive(T)[0]; w.place = 1; T.finished = true; if (w.hero) T.heroPlace = 1; }
    if (hero.out) T.finished = true;
    { const has = k => moments.some(m => m.k === k), drop = k => { for (let i = moments.length - 1; i >= 0; i--) if (moments[i].k === k) moments.splice(i, 1); };   // never stack three cards: the biggest moment wins
      if (has('hu') || has('ft')) drop('break'); if (has('ft') || has('hu')) drop('bubble'); if (has('itm') && has('bubble')) drop('bubble'); }
    return { events: ev, moments, changes: res.changes, broke: res.broke, blinds: blinds(T), ante: anteFor(T.level), levelUp, over: T.finished, left: n };
  }

  /** headless run for tests/tuning: the whole field, you included, plays the abstract game until someone has everything */
  function simulate(tierIdx, rand, maxHands) {
    const T = create(tierIdx, { rand, personas: [] }); T.players[0].skill = 0.6; let guard = 0;
    while (aliveCount(T) > 1 && guard++ < (maxHands || 3000)) { T.seatMap = T.seatMap.slice(); afterHand(T, null, rand, [], { heroSim: true, reps: 2 }); }
    return T;
  }

  /* progress across events: which tiers are open, the trophy cabinet, career numbers. Stored by the app in localStorage. */
  const blankCab = () => ({ v: 1, unlocked: 1, trophies: {}, cashes: 0, played: 0, best: {}, won: 0, winnings: 0 });
  function record(cab, T) {
    cab = Object.assign(blankCab(), cab || {}); const tier = TIERS[T.tier], pl = T.heroPlace || 0, money = prizeFor(T, pl);
    const was = cab.unlocked; cab.played++; cab.winnings += money; if (money) cab.cashes++;
    if (!cab.best[tier.id] || pl < cab.best[tier.id]) cab.best[tier.id] = pl;
    if (inMoney(T, pl) && T.tier + 1 < TIERS.length) cab.unlocked = Math.max(cab.unlocked, T.tier + 2);
    if (pl === 1) { cab.won++; cab.trophies[tier.id] = (cab.trophies[tier.id] || 0) + 1; }
    return { cab, money, unlockedNew: inMoney(T, pl) && T.tier + 1 < TIERS.length && was < T.tier + 2 };
  }

  /** a saved event is only trusted if it has the right shape and sane numbers */
  function valid(T) {
    if (!T || T.v !== 1 || !(T.tier >= 0 && T.tier < TIERS.length) || !Array.isArray(T.players) || T.players.length !== TIERS[T.tier].field || !Array.isArray(T.seatMap) || T.seatMap.length !== SEATS || T.finished) return null;
    if (!(T.level >= 0 && T.level < 200) || !T.players.every((p, i) => p && p.id === i && Number.isFinite(p.chips) && p.chips >= 0 && p.chips < 1e9 && typeof p.name === 'string' && p.name.length < 40 && (p.out || p.table >= 0))) return null;
    if (!T.seatMap.every((id, i) => id == null || (Number.isInteger(id) && T.players[id] && !T.players[id].out)) || T.seatMap[0] !== 0 || T.players[0].out) return null;
    const exp = START * TIERS[T.tier].field, tot = totalChips(T); if (Math.abs(tot - exp) > TIERS[T.tier].field) return null;   // the chips of a saved event always add up
    T.nTables = Math.ceil(TIERS[T.tier].field / SEATS);
    if (!T.players.every(p => p.out ? (Number.isInteger(p.place) && p.place >= 1) : (p.chips > 0 && Number.isInteger(p.table) && p.table >= 0 && p.table < T.nTables))) return null;
    const hero = T.players[0]; if (new Set(T.seatMap.filter(x => x != null)).size !== T.seatMap.filter(x => x != null).length || !T.seatMap.every(id => id == null || T.players[id].table === hero.table)) return null;
    { const outs = T.players.filter(p => p.out), pl = new Set(outs.map(p => p.place)), alive = T.players.length - outs.length; if (pl.size !== outs.length || !outs.every(p => p.place > alive && p.place <= T.players.length)) return null; }   // places are unique and sit below everyone still alive
    if (aliveCount(T) < 2 || here(T).length < 2) return null;
    T.handsInLevel = Math.max(0, Math.min(99, T.handsInLevel | 0)); T.hands = Math.max(0, T.hands | 0);
    T.players.forEach(p => { p.name = p.name.replace(/[<>&"'`]/g, ''); }); if (!Array.isArray(T.log)) T.log = []; T.log = T.log.slice(-60).map(x => String(x).replace(/[<>&"'`]/g, '').slice(0, 120));
    return T;
  }
  const here = T => T.seatMap.filter(x => x != null);
  /** you left mid-hand: that counts as a fold. What you had already posted goes to another player at your table (chips stay conserved) */
  function resumeFold(T) {
    const hp = T.hp; T.hp = null; if (!hp || !(hp.posted > 0)) return; const me = T.players[0], loss = Math.min(Math.round(hp.posted), me.chips - 1); if (loss <= 0) return;   // an all-in quit leaves you 1 chip: effectively out (a bust needs the full knock-out path, which a resume cannot run)
    const others = here(T).filter(id => id !== 0); if (!others.length) return; me.chips -= loss; T.players[others[0]].chips += loss;
  }
  /** make sure everyone at your table has a distinct personality after a load */
  function refit(T, pers) { assignPersonas(T, pers, Math.random); }
  PM.tourney = { valid, resumeFold, refit, pushPct, callPct, anteFor, TIERS, LEVELS, START, SEATS, create, afterHand, simulate, blinds, payouts, prizeFor, inMoney, rankOf, aliveCount, alive, totalChips, record, blankCab, ord, fmtMoney, assignPersonas };
  if (typeof module !== 'undefined') module.exports = PM.tourney;
})(typeof window !== 'undefined' ? window : globalThis);
