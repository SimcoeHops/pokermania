/* Human-like opponents: personas with distinct styles + skill-dependent mistakes, tilt, reads, timing tells and table talk. */
(function (root) {
  'use strict';
  const PM = root.PM, O = PM.odds, R = PM.rng;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const gauss = () => { let u = 0; while (u === 0) u = R.rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R.rand()); };
  const pick = a => a[R.randInt(a.length)];

  /* loose: range multiplier · aggr: bet/raise tendency · bluff: bluff frequency · station: calls too much ·
     optimism: equity bias · fold2: folds to big bets · limp: limps instead of raising · cbet · trap: slowplays monsters */
  const ROSTER = [
    { id: 'marty', name: 'Marty', age: 61, from: 'Tulsa, OK', tier: 'Fish', style: 'Calling Station', skill: 0.18, loose: 1.9, aggr: 0.12, bluff: 0.03, station: 0.9, optimism: 0.09, fold2: 0.1, limp: 0.7, cbet: 0.25, trap: 0.1, tilt: 0.25, speed: 1.15, openX: 3, note: 'Loves to see flops and hates folding any pair. Rarely bluffs.', av: { skin: '#e3b08d', hair: 'bald', hc: '#888', acc: 'cap', shirt: '#7d5a3c', beard: '#9aa' } },
    { id: 'dolores', name: 'Dolores', age: 67, from: 'Boise, ID', tier: 'Nit', style: 'Tight / Passive', skill: 0.45, loose: 0.55, aggr: 0.2, bluff: 0.02, station: 0.2, optimism: -0.06, fold2: 0.8, limp: 0.15, cbet: 0.35, trap: 0.4, tilt: 0.1, speed: 1.3, openX: 3, note: 'Waits for premium hands. A big bet from her means it.', av: { skin: '#f0c9a8', hair: 'bun', hc: '#d8d8d8', acc: 'glasses', shirt: '#6b4c8a' } },
    { id: 'vinny', name: 'Vinny', age: 34, from: 'Brooklyn, NY', tier: 'Fish', style: 'Maniac', skill: 0.28, loose: 1.7, aggr: 0.95, bluff: 0.75, station: 0.4, optimism: 0.05, fold2: 0.2, limp: 0.0, cbet: 0.9, trap: 0.0, tilt: 0.6, speed: 0.7, openX: 4, note: 'Raises everything, bets big, tilts hard after bad beats.', av: { skin: '#d9a07a', hair: 'slick', hc: '#1c1c1c', acc: 'chain', shirt: '#b3262c', beard: '#222' } },
    { id: 'sam', name: 'Sam', age: 41, from: 'Henderson, NV', tier: 'Regular', style: 'Tight-Aggressive', skill: 0.68, loose: 0.95, aggr: 0.7, bluff: 0.35, station: 0.15, optimism: 0, fold2: 0.45, limp: 0.03, cbet: 0.65, trap: 0.15, tilt: 0.2, speed: 1.0, openX: 2.5, note: 'Solid grinder. Position-aware, c-bets often, folds to heat.', av: { skin: '#c68b62', hair: 'short', hc: '#3a2a1a', acc: 'none', shirt: '#2f6a4f' } },
    { id: 'kaito', name: 'Kaito', age: 29, from: 'Osaka, JP', tier: 'Shark', style: 'Loose-Aggressive Pro', skill: 0.92, loose: 1.12, aggr: 0.78, bluff: 0.55, station: 0.1, optimism: 0, fold2: 0.4, limp: 0.0, cbet: 0.7, trap: 0.2, tilt: 0.05, speed: 0.9, openX: 2.3, note: 'Balanced, creative, adjusts to you. Will bluff the river.', av: { skin: '#e8c19a', hair: 'spiky', hc: '#111', acc: 'headphones', shirt: '#1d2a44' } },
    { id: 'gus', name: 'Gus', age: 72, from: 'Reno, NV', tier: 'Regular', style: 'Old-School Trapper', skill: 0.6, loose: 0.8, aggr: 0.4, bluff: 0.15, station: 0.3, optimism: 0, fold2: 0.55, limp: 0.35, cbet: 0.4, trap: 0.7, tilt: 0.1, speed: 1.4, openX: 3, note: 'Slow-plays monsters, limps with pairs, takes forever to act.', av: { skin: '#e0b090', hair: 'bald', hc: '#bbb', acc: 'hat', shirt: '#8a6a2f', beard: '#ccc' } },
    { id: 'priya', name: 'Priya', age: 31, from: 'San Jose, CA', tier: 'Shark', style: 'Solver-Trained Reg', skill: 0.95, loose: 1.1, aggr: 0.65, bluff: 0.45, station: 0.1, optimism: 0, fold2: 0.4, limp: 0.0, cbet: 0.55, trap: 0.1, tilt: 0.02, speed: 0.95, openX: 2.2, note: 'Mixed strategies, sizes with purpose, very hard to read.', av: { skin: '#b9825a', hair: 'long', hc: '#1a1210', acc: 'glasses', shirt: '#0f5c63' } },
    { id: 'chad', name: 'Chad', age: 23, from: 'Austin, TX', tier: 'Regular', style: 'Tilt-Prone Online Kid', skill: 0.55, loose: 1.35, aggr: 0.85, bluff: 0.6, station: 0.25, optimism: 0.03, fold2: 0.35, limp: 0.0, cbet: 0.85, trap: 0.05, tilt: 0.9, speed: 0.6, openX: 3, note: 'Aggressive and fast, but a bad beat sends him on tilt.', av: { skin: '#f1cba7', hair: 'cap', hc: '#6a4a2a', acc: 'cap', shirt: '#0a84a6' } },
    { id: 'linda', name: 'Linda', age: 52, from: 'Omaha, NE', tier: 'Fish', style: 'Tourist', skill: 0.2, loose: 1.6, aggr: 0.25, bluff: 0.05, station: 0.75, optimism: 0.06, fold2: 0.3, limp: 0.65, cbet: 0.3, trap: 0.0, tilt: 0.3, speed: 1.2, openX: 2, note: 'Here for fun. Limps, min-raises, chases every draw.', av: { skin: '#f2d0b4', hair: 'bob', hc: '#b0522d', acc: 'visor', shirt: '#e0709a' } },
    { id: 'hank', name: 'Hank', age: 55, from: 'Amarillo, TX', tier: 'Regular', style: 'Rock w/ Stubborn Streak', skill: 0.5, loose: 0.75, aggr: 0.5, bluff: 0.1, station: 0.45, optimism: 0.03, fold2: 0.5, limp: 0.2, cbet: 0.5, trap: 0.3, tilt: 0.35, speed: 1.1, openX: 3.5, note: 'Tight preflop but will not lay down top pair.', av: { skin: '#d4a07a', hair: 'short', hc: '#5a4a3a', acc: 'hat', shirt: '#6e7b3a', beard: '#6a5a4a' } },
    { id: 'mei', name: 'Mei', age: 38, from: 'Vancouver, BC', tier: 'Regular', style: 'Thinking Reg', skill: 0.75, loose: 1.0, aggr: 0.6, bluff: 0.35, station: 0.2, optimism: 0, fold2: 0.45, limp: 0.02, cbet: 0.6, trap: 0.2, tilt: 0.1, speed: 1.2, openX: 2.5, note: 'Tracks your tendencies and punishes predictability.', av: { skin: '#eac9a2', hair: 'bob', hc: '#1b1b1b', acc: 'none', shirt: '#7a2e5e' } },
    { id: 'rex', name: 'Rex', age: 47, from: 'Scottsdale, AZ', tier: 'Fish', style: 'Big-Stack Bully', skill: 0.35, loose: 1.5, aggr: 0.8, bluff: 0.5, station: 0.5, optimism: 0.06, fold2: 0.15, limp: 0.05, cbet: 0.8, trap: 0.0, tilt: 0.5, speed: 0.8, openX: 4, note: 'Throws chips around, calls too wide when pushed back at.', av: { skin: '#d6a47e', hair: 'slick', hc: '#2a2a2a', acc: 'chain', shirt: '#1a1a1a', beard: '#2a2a2a' } },
    { id: 'ana', name: 'Ana', age: 27, from: 'Miami, FL', tier: 'Regular', style: 'Aggro Floater', skill: 0.64, loose: 1.2, aggr: 0.75, bluff: 0.5, station: 0.2, optimism: 0, fold2: 0.4, limp: 0.0, cbet: 0.7, trap: 0.1, tilt: 0.25, speed: 0.85, openX: 2.7, note: 'Calls flop, bets turn. Loves to steal when you show weakness.', av: { skin: '#b98660', hair: 'long', hc: '#2a1408', acc: 'none', shirt: '#c9822a' } },
  ];

  const MORE = [
    { id: 'tony', name: 'Big Tony', age: 58, from: 'Las Vegas, NV', tier: 'Regular', style: 'Self-Proclaimed People Reader', skill: 0.55, loose: 0.9, aggr: 0.55, bluff: 0.3, station: 0.35, optimism: 0.04, fold2: 0.4, limp: 0.15, cbet: 0.55, trap: 0.25, tilt: 0.3, speed: 1.1, openX: 3, note: 'Ex-pit boss who thinks he can read you. Decent fundamentals, calls too often when he "feels" a bluff.' },
    { id: 'brenda', name: 'Brenda', age: 29, from: 'Columbus, OH', tier: 'Fish', style: 'Bachelorette Party', skill: 0.12, loose: 2.0, aggr: 0.2, bluff: 0.05, station: 0.85, optimism: 0.1, fold2: 0.15, limp: 0.75, cbet: 0.2, trap: 0, tilt: 0.2, speed: 0.9, openX: 2, note: 'Plays almost every hand, calls everything, here for the vibes.' },
    { id: 'feelgood', name: 'Dr. Feelgood', age: 49, from: 'Tempe, AZ', tier: 'Fish', style: 'Loose-Cannon Dentist', skill: 0.3, loose: 1.6, aggr: 0.8, bluff: 0.65, station: 0.35, optimism: 0.05, fold2: 0.25, limp: 0.1, cbet: 0.8, trap: 0.05, tilt: 0.5, speed: 0.8, openX: 3.5, note: 'Bluffs wildly, apologises, then does it again.' },
    { id: 'colonel', name: 'The Colonel', age: 70, from: 'Louisville, KY', tier: 'Regular', style: 'Southern Rock', skill: 0.6, loose: 0.6, aggr: 0.4, bluff: 0.1, station: 0.25, optimism: 0, fold2: 0.6, limp: 0.2, cbet: 0.4, trap: 0.5, tilt: 0.05, speed: 1.3, openX: 3, note: 'Tight and patient. When he finally bets big, believe him.' },
    { id: 'skeet', name: 'Skeet', age: 36, from: 'Cheyenne, WY', tier: 'Fish', style: 'Gut-Feel Gambler', skill: 0.22, loose: 1.7, aggr: 0.7, bluff: 0.45, station: 0.6, optimism: 0.07, fold2: 0.15, limp: 0.2, cbet: 0.6, trap: 0.05, tilt: 0.6, speed: 0.7, openX: 4, note: 'Plays hunches, shoves often, never folds a draw.' },
    { id: 'lou', name: 'Lucky Lou', age: 63, from: 'Atlantic City, NJ', tier: 'Fish', style: 'Superstitious Station', skill: 0.2, loose: 1.5, aggr: 0.25, bluff: 0.05, station: 0.8, optimism: 0.08, fold2: 0.2, limp: 0.5, cbet: 0.3, trap: 0.1, tilt: 0.4, speed: 1.3, openX: 3, note: 'Convinced this is his lucky seat. Calls too much.' },
    { id: 'xander', name: 'Xander', age: 26, from: 'San Diego, CA', tier: 'Fish', style: 'Overconfident Crypto Bro', skill: 0.4, loose: 1.5, aggr: 0.9, bluff: 0.7, station: 0.25, optimism: 0.05, fold2: 0.2, limp: 0, cbet: 0.85, trap: 0, tilt: 0.55, speed: 0.7, openX: 3.5, note: 'Three-bets light, fires every street, hates folding to you.' },
    { id: 'zora', name: 'Madame Zora', age: 54, from: 'New Orleans, LA', tier: 'Fish', style: 'Psychic Calling Station', skill: 0.25, loose: 1.5, aggr: 0.3, bluff: 0.1, station: 0.85, optimism: 0.1, fold2: 0.1, limp: 0.4, cbet: 0.3, trap: 0.1, tilt: 0.2, speed: 1.4, openX: 3, note: 'Claims to see your cards. Calls down with any pair.' },
    { id: 'kevin', name: 'Kevin', age: 44, from: 'Dayton, OH', tier: 'Fish', style: 'Vacation Dad', skill: 0.15, loose: 1.7, aggr: 0.1, bluff: 0.02, station: 0.8, optimism: 0.08, fold2: 0.35, limp: 0.8, cbet: 0.15, trap: 0, tilt: 0.15, speed: 1.1, openX: 2, note: 'Limps, calls, rarely raises. Folds to real pressure.' },
    { id: 'gloria', name: 'Gloria', age: 80, from: 'Henderson, NV', tier: 'Shark', style: 'Retired Showgirl Trapper', skill: 0.85, loose: 0.85, aggr: 0.5, bluff: 0.3, station: 0.1, optimism: 0, fold2: 0.45, limp: 0.1, cbet: 0.5, trap: 0.6, tilt: 0.02, speed: 1.2, openX: 2.5, note: 'Looks sweet, plays sharp. Loves a slow-play.' },
    { id: 'plum', name: 'Professor Plum', age: 56, from: 'Cambridge, MA', tier: 'Regular', style: 'Over-Thinking Theorist', skill: 0.7, loose: 0.75, aggr: 0.5, bluff: 0.3, station: 0.1, optimism: 0, fold2: 0.5, limp: 0, cbet: 0.55, trap: 0.1, tilt: 0.05, speed: 1.6, openX: 2.3, note: 'Disciplined and mathematical, but takes forever.' },
  ];
  MORE.forEach(p => { p.av = ROSTER[0].av; ROSTER.push(p); });
  const SHORT = { tony: 'Tony', feelgood: 'Dr. Feel', colonel: 'Colonel', lou: 'Lou', zora: 'Zora', plum: 'Prof. Plum' };
  ROSTER.forEach(p => { p.short = SHORT[p.id] || p.name; p.img = 'assets/avatars/' + p.id + '.jpg'; });
  const byId = Object.fromEntries(ROSTER.map(p => [p.id, p]));

  /* Signature moves: what makes each bio true at the table (everything else is the shared style sliders above). */
  const HOOKS = {
    ana: { floater: true },                    // calls a flop bet in position with almost anything, then bets the turn when checked to
    hank: { stickyTopPair: true },             // will not lay down top pair or better to a bet he can afford
    linda: { drawChaser: 1 }, skeet: { drawChaser: 1.1 }, lou: { drawChaser: 0.8 }, zora: { drawChaser: 0.6 },   // overvalue draws: call and bet them
    mei: { pattern: true },                    // notices what you do after two repeats and punishes it
    rex: { bully: true },                      // leans on every player he covers
    vinny: { barrel: true },                   // fires the next street after betting the last one
    xander: { overbet: true },                 // size is a personality trait
    feelgood: { tell: 'apologize' },           // apologizes before a bluff
    brenda: { tell: 'giggle' },
  };
  const TELLS = {
    apologize: ['Sorry about this.', 'I\'m so sorry in advance.', 'Please don\'t hate me.', 'This is going to hurt me more than you.'],
    giggle: ['hehe, oops', 'whoopsie!', 'is this a good one? it feels like a good one'],
  };
  const GRUDGE_LINES = ['Not this time.', 'I remember that last pot.', 'You owe me one.', 'Round two.', 'Let\'s see how brave you are now.'];
  const topPairPlus = info => { const b = info.board; if (b.length < 3) return false; const br = Math.max(...b.map(c => c >> 2)), x = info.hole[0] >> 2, y = info.hole[1] >> 2; return x === br || y === br || (x === y && x > br); };
  const hooksOf = P => (P && HOOKS[P.id]) || {};
  const mem = game => (game.aiMem = game.aiMem || { heroPat: [] });

  const BASE_WIDTH = { 'UTG': .13, 'UTG+1': .15, 'UTG+2': .16, 'MP': .17, 'LJ': .19, 'HJ': .22, 'CO': .29, 'BTN': .46, 'SB': .38, 'BB': .0 };
  const roundTo = (x, q) => Math.max(q, Math.round(x / q) * q);
  const chipQ = bb => bb <= 5 ? 1 : 5;
  const BB_OPEN = { 'UTG+2': .16 };

  /* hero-model: what the bots have learned about the human */
  function readHero(game) {
    const h = game.seats.find(s => s.isHuman); if (!h) return { n: 0 };
    const st = h.stats, hands = st.hands;
    const pf = st.pf || { bets: 0, calls: 0, faced: 0, folded: 0 };
    return { n: hands, agg: (pf.bets + pf.calls) > 8 ? pf.bets / (pf.bets + pf.calls) : 0.4, fold2bet: pf.faced > 6 ? pf.folded / pf.faced : 0.4, vpip: hands > 8 ? st.vpip / hands : 0.25 };
  }
  const state = s => s.ai || (s.ai = { tilt: 0, lastTalk: 0 });

  function oppLimits(info, P, hero) {
    const me = info.seatIdx, out = [];
    const reading = clamp(P.skill, 0, 1);
    for (const o of info.opponents) {
      let w = 0.6;
      if (info.preflopAggressor === o.id) w = 0.25; else if (info.raisesPreflop === 0) w = 0.75; else w = 0.4;
      const acts = info.log.filter(a => a.seat === o.id && a.street === info.street);
      for (const a of acts) {
        if (a.type === 'raise') { const frac = clamp((a.amount || 0) / Math.max(1, a.pot || 1), 0.2, 1.5); w *= a.isBet ? (1 - 0.32 * Math.min(1, frac)) : 0.55; }
        else if (a.type === 'call') w *= 0.85;
      }
      if (info.street !== 'preflop') { const prev = info.log.filter(a => a.seat === o.id && a.street !== info.street && a.type === 'raise'); if (prev.length) w *= 0.8; }
      if (o.isHuman && hero.n >= 10 && hero.agg > 0.6) w = Math.min(1, w * 1.4); // "he bets a lot" -> widen
      out.push(clamp(1 - (1 - w) * (0.35 + 0.65 * reading), 0.05, 1));
    }
    return out;
  }

  function sizeTo(info, target) { return clamp(Math.round(target), info.minTo, info.maxTo); }

  /* ================= preflop ================= */
  function preflop(info, P, st, hero) {
    const [a, b] = info.hole, pct0 = O.prePct(a, b), eq = O.preEq(a, b);
    const bb = info.bb, tilt = st.tilt;
    const noise = gauss() * (1 - P.skill) * 0.06 + gauss() * tilt * 0.05;
    const pct = clamp(pct0 + noise, 0, 1);
    const suited = (a & 3) === (b & 3), hi = Math.max(a >> 2, b >> 2), lo = Math.min(a >> 2, b >> 2);
    const pos = info.position, ringAdj = (info.game.handSeats.length > 7) ? 0.88 : 1;
    const L = P.loose * (1 + tilt * 0.5) * ringAdj * (P.tier === 'Fish' ? 0.86 : (P.tier === 'Regular' && P.aggr > 0.65 ? 0.92 : 1));
    let width = (BASE_WIDTH[pos] || 0.2) * L;
    const mystack = info.stack + info.bet, effBB = mystack / bb;
    const q = chipQ(bb), raiseOpt = (frac) => sizeTo(info, frac);
    const facing = info.currentBet - info.bet; // chips beyond what I've posted
    const openRaise = () => {
      const liveX = bb <= 2 ? 1.85 : bb <= 5 ? 1.35 : 1;   // live rooms open far bigger than online: 5-7x at $1/$2, 4x at $2/$5
      const base = P.openX * bb * liveX + info.limpers * bb;
      const jitter = pick([0, 0, 0.5, -0.5, 1]) * (bb / 2) * (R.rand() < 0.6 ? 1 : 0);
      let size = roundTo(base + jitter, q); if (P.skill > 0.7) size = roundTo(bb * (2.1 + R.rand() * 0.8) * liveX + info.limpers * bb, q);
      return { type: 'raise', to: raiseOpt(size) };
    };
    /* tournament pressure (set by the app as game.tnCtx): short stacks play push/fold, medium stacks tighten near the bubble, big stacks lean on them */
    let bubTight = 1; const tc = info.game.tnCtx, PT = root.PM && root.PM.tourney;
    if (tc && PT && PT.pushPct) {
      const g = info.game, M = mystack / Math.max(1, g.sb + g.bb + (g.opts && g.opts.ante || 0));
      const bub = tc.n > tc.paid ? clamp(1 - (tc.n - tc.paid) / (tc.paid * 0.5 + 4), 0, 1) : 0, rel = mystack / Math.max(1, tc.avg);
      bubTight = bub > 0 && rel < 1.5 ? 1 - 0.35 * bub : 1;   // near the money, a call-off risks the whole tournament
      if (M <= 9) {
        const pp = clamp(PT.pushPct(M, pos) * (1 + (R.rand() - 0.5) * (1 - P.skill) * 0.7), 0, 1);
        if (info.raisesPreflop === 0) { if (info.toCall === 0) return pct < pp && info.canRaise ? { type: 'raise', to: info.maxTo } : { type: 'check' }; return pct < pp && info.canRaise ? { type: 'raise', to: info.maxTo } : pct < pp ? { type: 'call' } : { type: 'fold' }; }
        const odds = (info.callPot + info.toCall) / Math.max(1, info.toCall), cp = clamp(PT.callPct(M, pos) * bubTight * clamp(odds / 4, 0.8, 2.5) * (1 + (R.rand() - 0.5) * (1 - P.skill) * 0.5), 0, 0.75), cheap = info.toCall <= bb * 1.2;   // a cheap blind-defence is not a call-off
        if (pct < cp || (cheap && pct < pp * 0.8)) return info.toCall >= info.stack || !info.canRaise ? { type: 'call' } : pct < cp * 0.6 ? { type: 'raise', to: info.maxTo } : { type: 'call' };
        return { type: 'fold' };
      }
      if (bub > 0) width *= rel < 1.3 ? 1 - 0.3 * bub : rel > 1.7 ? 1 + 0.55 * bub : 1;
    }
    // ---- unopened ----
    if (info.raisesPreflop === 0) {
      if (info.toCall === 0) { // a free option: the big blind, or a straddler nobody raised
        if (pct < width0(P, 'BTN') * 0.35 * L && R.rand() < (0.7 + P.aggr * 0.25) * (fishy(P) ? 0.5 : 1)) return openRaise();
        return { type: 'check' };
      }
      const inR = pct < width;
      if (inR) {
        const limpy = R.rand() < limpEff(P) * (pct > Math.min(width * 0.45, 0.1) ? 1 : (fishy(P) ? 0.85 : 0.35));
        if (limpy) return { type: 'call' };
        if (info.canRaise && effBB < 14 && pct < width * 0.8) return { type: 'raise', to: info.maxTo };
        return openRaise();
      }
      if (info.limpers > 0 && P.skill > 0.6 && ['BTN', 'CO', 'HJ'].includes(pos) && pct < width * 1.3 && R.rand() < 0.55) return openRaise();   // isolate the limpers with position
      if (R.rand() < limpEff(P) * (info.limpers > 0 ? 0.9 : 0.6) && pct < width * (fishy(P) ? 1.45 : 1.7)) return { type: 'call' };   // speculative hands: see a cheap flop (the first limp is what starts a limped pot)
      if (pos === 'SB' && pct < width * 1.35 && R.rand() < 0.55) return { type: 'call' };
      if (pos === 'BB') return info.toCall === 0 ? { type: 'check' } : { type: 'fold' };
      return { type: 'fold' };
    }
    // ---- facing a raise / 3-bet ----
    const raiseSize = info.currentBet / bb;
    const potOdds = info.toCall / (info.callPot + info.toCall);   // the pot you can actually win, not chips above your stack
    const inPos = (pos === 'BTN' || pos === 'CO') ? 1.25 : (pos === 'BB' ? 1.3 : (pos === 'SB' ? 0.75 : 1));
    const allIn = info.toCall >= info.stack;
    if (info.raisesPreflop === 1) {
      const strong = (0.035 + 0.035 * P.aggr) * Math.sqrt(L) * (1 + 0.5 * (P.skill)) * (fishy(P) ? 0.4 : 1);
      const bluff3 = suited && pct0 < 0.33 && R.rand() < P.bluff * 0.22 * inPos * (fishy(P) ? 0.4 : 1) && effBB > 25;
      if (!allIn && (pct < strong || bluff3) && info.canRaise) {
        if (pct < strong * 0.45 && R.rand() < P.trap * 0.5 && info.limpers === 0) return { type: 'call' };
        const mult = inPos > 1 ? 3 : 4; return { type: 'raise', to: raiseOpt(roundTo(info.currentBet * mult + info.limpers * bb, q)) };
      }
      let cont = 0.2 * L * bubTight * inPos * clamp(Math.pow(3 / Math.max(2, raiseSize), 0.9), 0.35, 1.25);
      if (pos === 'BB') cont *= 1.25 + clamp(1 - potOdds * 2.2, 0, 0.5); // pot odds in BB
      cont += P.station * 0.16; cont *= (1 - P.fold2 * 0.25 * clamp(raiseSize / 8, 0, 1));
      if (allIn) cont = Math.min(cont, 0.06 * L + P.station * 0.06);   // even a station thinks twice about a whole stack
      if (pct < cont) return { type: 'call' };
      return { type: 'fold' };
    }
    // 3-bet or more
    const strong4 = (0.018 + 0.012 * P.aggr) * Math.sqrt(L);
    const callThr = (0.07 + 0.12 * P.station) * L * bubTight * (0.6 + P.skill * 0.5);
    const bluff4 = suited && hi === 12 && pct0 < 0.3 && R.rand() < P.bluff * 0.18 && !allIn && effBB > 30;
    if ((pct < strong4 || bluff4) && info.canRaise) return { type: 'raise', to: effBB < 40 || pct < strong4 * 0.4 ? info.maxTo : raiseOpt(info.currentBet * 2.3) };
    if (allIn) {
      const eqR = 0.5 + (eq - 0.5) * 0.62; // approx vs a pusher's range
      if (eqR > potOdds + 0.02 + (1 - P.skill) * 0.03 - P.station * 0.05) return { type: 'call' };
      return { type: 'fold' };
    }
    if (pct < callThr * clamp(Math.pow(14 / Math.max(6, raiseSize), 0.7), 0.5, 1.3)) return { type: 'call' };
    return { type: 'fold' };
  }
  const width0 = (P, pos) => (BASE_WIDTH[pos] || 0.2) * P.loose;
  /* how often this player limps instead of raising when they enter an unopened pot. Live $1/$2 averages roughly 35 VPIP / 6 PFR, so recreational players mostly limp. */
  const limpEff = P => P.tier === 'Fish' ? Math.max(P.limp, 0.9 * Math.pow(1 - P.aggr, 0.8)) : P.tier === 'Nit' ? Math.max(P.limp, 0.2) : P.limp;
  const fishy = P => P.tier === 'Fish';

  /* ================= postflop ================= */
  function postflop(info, P, st, hero) {
    const nOpp = info.opponents.length, bb = info.bb, tilt = st.tilt, pot = info.callPot;   // a bet bigger than your stack is partly returned: don't count it
    const H = hooksOf(P), me = info.seatIdx, memo = mem(info.game), grudge = st.grudge || 0;
    const limits = oppLimits(info, P, hero);
    const sims = Math.round(160 + P.skill * 340);
    const m = O.equityMC(info.hole, info.board, nOpp, sims, limits);
    let peq = m.eq + P.optimism + gauss() * (1 - P.skill) * 0.09 + gauss() * tilt * 0.05;
    if (H.drawChaser && info.board.length < 5) peq += Math.min(0.25, O.outs(info.hole, info.board).count * 0.022 * H.drawChaser);   // sees every draw as a likely hit
    peq = clamp(peq, 0, 1); st.lastPeq = peq;
    const tex = O.texture(info.board), toCall = info.toCall, street = info.street;
    let aggr = clamp(P.aggr + tilt * 0.2, 0, 1), bluff = clamp(P.bluff * (1 + tilt * 0.6), 0, 1) * (fishy(P) ? 0.7 : 1);
    const covers = nOpp > 0 && info.opponents.every(o => o.stack + o.bet < info.stack + info.bet);
    if (H.bully && covers) { aggr = clamp(aggr + 0.15, 0, 1); bluff = clamp(bluff * 1.4, 0, 1); }   // the big stack bullies everyone it covers
    const stackAfter = info.stack - toCall;
    const heroOpp = info.opponents.some(o => o.isHuman);
    let bluffBoost = heroOpp && hero.fold2bet > 0.58 && P.skill > 0.5 ? 1.5 : 1;
    const hp = memo.heroPat.slice(-2), heroFoldsLots = hp.length === 2 && hp.every(x => x === 'F'), heroCallsLots = hp.length === 2 && hp.every(x => x === 'C');
    if (H.pattern && heroOpp) { if (heroFoldsLots) bluffBoost = 2.2; else if (heroCallsLots) bluff *= 0.3; }   // two folds in a row: attack; two calls: stop bluffing
    const multi = Math.max(0, nOpp - 1);
    const lastToAct = info.numPending === 0;   // nobody left to act behind me this round
    const spr = info.stack / Math.max(1, pot);
    const jam = () => ({ type: 'raise', to: info.maxTo });
    const sizeBet = (frac) => { if (H.overbet && frac >= 0.5 && R.rand() < 0.45) frac = 1.3 + R.rand() * 0.4; const t = roundTo(pot * frac, chipQ(bb)); return sizeTo(info, info.currentBet + t); };

    if (toCall > 0) {
      const betFrac = toCall / Math.max(1, pot - toCall);
      let need = toCall / (pot + toCall);
      need = need * 1.12 + 0.03; need *= 1 + P.fold2 * 0.25 * clamp(betFrac, 0, 1.5);
      if (heroOpp && grudge) need -= 0.025 * grudge;   // a player who beat them last time gets looked up
      const valueThr = 0.66 - aggr * 0.1 + multi * 0.06;
      if (peq > valueThr && info.canRaise) {
        const monster = peq > 0.88;
        if ((monster && street !== 'river' && R.rand() < P.trap * 0.6) || R.rand() > 0.5 + aggr * 0.45) return { type: 'call' };
        if (spr < 1.2 || peq > 0.9 && R.rand() < 0.5) return jam();
        const target = info.currentBet + roundTo((pot + toCall) * (0.6 + R.rand() * 0.5), chipQ(bb));
        return { type: 'raise', to: sizeTo(info, target) };
      }
      // semi-bluff raise
      if (street !== 'river' && info.canRaise && peq > 0.25 && peq < valueThr && R.rand() < bluff * aggr * 0.28 * bluffBoost * (tex.wet > 0.3 ? 1.3 : 0.8) && betFrac < 1.1) {
        const target = info.currentBet + roundTo((pot + toCall) * (0.65 + R.rand() * 0.35), chipQ(bb));
        return { type: 'raise', to: sizeTo(info, target) };
      }
      if (street === 'river' && info.canRaise && peq < 0.12 && R.rand() < bluff * 0.07 * bluffBoost) return { type: 'raise', to: sizeTo(info, info.currentBet + (pot + toCall) * 0.9) };
      if (H.floater && street === 'flop' && nOpp <= 2 && peq > 0.18 && toCall <= pot * 0.7 && info.preflopAggressor !== me && ['BTN', 'CO', 'HJ', 'SB'].includes(info.position)) { st.floated = info.handNo; return { type: 'call' }; }   // the float: call now, take it away on the turn
      if (H.stickyTopPair && topPairPlus(info) && toCall < info.stack * 0.9) return { type: 'call' };
      if (peq >= need + 0.025 - P.station * 0.06) return { type: 'call' };
      if (peq > need * 0.78 && R.rand() < P.station * 0.55) return { type: 'call' }; // "I gotta see it"
      if (toCall <= pot * 0.1 && peq > 0.18) return { type: 'call' };
      if (P.station >= 0.5 && peq > 0.22 && betFrac <= 0.75 && street !== 'river' && R.rand() < P.station * 0.8) return { type: 'call' };   // stations rarely let go of a piece of the board
      if (tilt > 0.4 && peq > 0.3 && R.rand() < tilt) return { type: 'call' };   // steaming players call too much
      return { type: 'fold' };
    }
    // ---- no bet to me ----
    const iAmAggr = info.preflopAggressor === info.seatIdx;
    if (H.floater && street === 'turn' && st.floated === info.handNo && info.canRaise && nOpp <= 2 && R.rand() < 0.72) return { type: 'raise', to: sizeBet(0.55 + R.rand() * 0.15) };   // she called the flop; now she bets
    if (H.barrel && street !== 'flop' && info.canRaise && nOpp <= 2 && info.log.some(a => a.seat === me && a.street !== street && a.street !== 'preflop' && a.type === 'raise') && R.rand() < 0.72) return { type: 'raise', to: sizeBet(pick([0.5, 0.66, 0.75])) };   // second and third barrels
    const valueThr = 0.52 + multi * 0.07 - aggr * 0.07;
    if (!info.canRaise) return { type: 'check' };
    if (peq > valueThr) {
      if (peq > 0.86 && street !== 'river' && R.rand() < P.trap * 0.7 * (tex.wet < 0.3 ? 1 : 0.4)) return { type: 'check' };
      if (R.rand() < 0.55 + aggr * 0.4) {
        // fish: size reveals strength; skilled players mix sizes
        const tellMix = 1 - P.skill;
        let f = peq > 0.8 ? 0.7 + R.rand() * 0.35 : peq > 0.65 ? 0.5 + R.rand() * 0.25 : 0.33 + R.rand() * 0.25;
        if (R.rand() > tellMix + 0.3) f = pick([0.33, 0.5, 0.66, 0.75, 1]);
        if (tex.wet > 0.5 && peq < 0.8) f = Math.max(f, 0.6);
        const to = sizeBet(f); if (to >= info.stack * 0.55 + info.bet || spr < 1.0) return jam();
        return { type: 'raise', to };
      }
      return { type: 'check' };
    }
    if (iAmAggr && street === 'flop' && nOpp <= 2 && R.rand() < P.cbet * (fishy(P) ? 0.65 : 1) * (1 - tex.wet * 0.45) * (1 + tilt * 0.3) * (nOpp === 2 ? 0.6 : 1) * (heroOpp && hero.fold2bet > 0.6 && P.skill > 0.5 ? 1.2 : 1)) {
      return { type: 'raise', to: sizeBet(pick([0.33, 0.4, 0.5, 0.5, 0.66])) };
    }
    if (peq > 0.28 && street !== 'river' && R.rand() < aggr * 0.28 * (1 - multi * 0.3)) return { type: 'raise', to: sizeBet(0.5 + R.rand() * 0.25) }; // semi-bluff / protection
    if (lastToAct && street !== 'preflop' && (street !== 'river' || P.skill > 0.8) && peq < 0.5 && R.rand() < bluff * 0.28 * bluffBoost * (multi ? 0.4 : 1)) return { type: 'raise', to: sizeBet(pick([0.4, 0.5, 0.66])) }; // stab when checked to
    if (street === 'river' && peq < 0.15 && R.rand() < bluff * 0.2 * bluffBoost * (multi ? 0.3 : 1)) return { type: 'raise', to: sizeBet(pick([0.5, 0.66, 0.8, 1])) };
    return { type: 'check' };
  }

  /* ================= entry points ================= */
  function decide(info) {
    const seat = info.seat, P = seat.persona, st = state(seat), hero = readHero(info.game);
    let action = info.street === 'preflop' ? preflop(info, P, st, hero) : postflop(info, P, st, hero);
    if (action.type === 'call' && info.toCall === 0) action = { type: 'check' };
    // human-ish noise: tiny chance of a wild click for low-skill/tilted players
    if (R.rand() < (1 - P.skill) * 0.012 * (1 + st.tilt * 2) && info.toCall > 0 && action.type === 'fold' && info.toCall < info.pot * 0.35) action = { type: 'call' };
    const H = hooksOf(P);
    if (H.tell && action.type === 'raise' && info.street !== 'preflop' && (st.lastPeq || 1) < 0.3 && R.rand() < 0.8) st.pendingTell = pick(TELLS[H.tell]);   // said out loud when the bluff goes in
    else if (st.grudge && action.type !== 'fold' && action.type !== 'check' && info.opponents.some(o => o.isHuman) && st.grudgeHand !== info.handNo && R.rand() < 0.4) { st.grudgeHand = info.handNo; st.pendingTell = pick(GRUDGE_LINES); }
    return action;
  }

  /** milliseconds this player "thinks" – quick on trivial folds, longer on pressure spots (a mild timing tell) */
  function thinkTime(info, action, speedMul) {
    const P = info.seat.persona; let ms;
    const trivial = action.type === 'fold' && info.street === 'preflop' && info.toCall > 0;
    const big = action.type === 'raise' && (action.to >= info.maxTo * 0.9 || info.toCall > info.pot * 0.5);
    if (info.toCall === 0 && action.type === 'check') ms = 500 + R.rand() * 800;
    else if (trivial) ms = 450 + R.rand() * 900;
    else ms = 900 + R.rand() * 1800;
    if (info.street !== 'preflop' && info.board.length >= 4) ms += 400 + R.rand() * 900;
    if (big) ms += 600 + R.rand() * 1800;
    if (action.type === 'call' && info.toCall > info.pot * 0.45) ms += 800 + R.rand() * 2200; // the tank-call
    if (P.skill < 0.3 && R.rand() < 0.12) ms *= 0.45; // snap action
    return Math.round(ms * 0.6 * P.speed * (speedMul || 1));   // trimmed to 60%: still quick-on-easy, slow-on-hard, but the game moves
  }

  function onHandEnd(game, result) {
    const memo = mem(game), hf = game.log.find(a => a.seat === 0 && a.street !== 'preflop' && a.toCall > 0);   // how you answered the first postflop bet you faced
    if (hf) { memo.heroPat.push(hf.type === 'fold' ? 'F' : 'C'); if (memo.heroPat.length > 8) memo.heroPat.shift(); }
    const heroNet = (result.results.find(r => r.seat.isHuman) || {}).net || 0;
    for (const r of result.results) {
      const s = r.seat; if (s.isHuman) continue; const st = state(s), P = s.persona; if (!P) continue;
      st.tilt *= 0.9;
      const lostBig = -r.net > 0.15 * (r.start || 1) && -r.net > 4 * game.bb;
      const badBeat = result.showdown && r.net < 0 && s.score && (s.score >> 20) >= 3 && !s.folded;
      if (lostBig) st.tilt += 0.3 * P.tilt; if (badBeat) st.tilt += 0.45 * P.tilt;
      if (r.net > 8 * game.bb) st.tilt -= 0.2;
      if (-r.net >= 8 * game.bb && heroNet > 0) st.grudge = Math.min(3, (st.grudge || 0) + 1);   // you took a real pot off them: they remember
      if (st.grudge && r.net > 4 * game.bb) st.grudge = Math.max(0, st.grudge - 0.34);   // grudges fade as they win elsewhere
      st.tilt = clamp(st.tilt, 0, 1);
    }
  }

  const LINES = {
    win: ['nice hand', 'ty', 'thanks', 'yes!', 'there we go', ''],
    lose: ['nh', 'wp', 'ugh', 'unreal', 'every time', 'wow'],
    bluffed: ['you got me', 'ok ok', 'smooth'],
    allin: ['all in, baby', 'let\'s gamble', 'I\'m not folding this', 'here we go'],
    tilt: ['are you kidding me', 'this table is rigged', 'seriously??', 'whatever'],
    fold: ['fine, fold', 'not today', 'I\'ll let you have it'],
  };
  function chat(seat, kind) {
    const P = seat.persona; if (!P) return null; const st = state(seat);
    if (st.pendingTell) { const l = st.pendingTell; st.pendingTell = null; return l; }
    if (PM.talk && PM.talk.has(P.id)) return null;   // the generated bank (js/talk.js) speaks for this character; the old canned lines are only the fallback
    if (!kind || !LINES[kind]) return null;
    const base = { win: 0.12, lose: 0.1, bluffed: 0.05, allin: 0.12, tilt: 0.3, fold: 0.03 }[kind] || 0.05;
    const mult = P.tilt > 0.5 ? 1.5 : 1;
    const useKind = (kind === 'lose' && st.tilt > 0.5) ? 'tilt' : kind;
    if (R.rand() < base * mult && Date.now() - st.lastTalk > 12000) { st.lastTalk = Date.now(); return pick(LINES[useKind]) || null; }
    return null;
  }

  const coachLimits = info => oppLimits(info, { skill: 0.9 }, readHero(info.game));
  /** the bot who currently holds the biggest grudge against you (their name), or null */
  const nemesis = game => { let best = null; game.seats.forEach(s => { const g = s.ai && s.ai.grudge || 0; if (g > 0 && (!best || g > (best.ai.grudge || 0))) best = s; }); return best; };
  PM.AI = { nemesis, HOOKS, coachLimits, chipQ, ROSTER, byId, decide, thinkTime, onHandEnd, chat, state, readHero };
})(typeof window !== 'undefined' ? window : globalThis);
