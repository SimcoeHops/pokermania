/* Odds engine: exact + Monte-Carlo equity, outs, hand-type probabilities, starting-hand ranks. */
(function (root) {
  'use strict';
  const PM = root.PM, { evalCards } = PM.eval, C = PM.cards;
  let seed = PM.rng.u32() | 1;
  const xr = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed; };
  const tick = () => new Promise(r => setTimeout(r, 0));

  /* ---------- starting hands ---------- */
  const RC = 'AKQJT98765432';
  function classKey(a, b) {
    let ra = a >> 2, rb = b >> 2; if (ra < rb) { const t = ra; ra = rb; rb = t; }
    if (ra === rb) return RC[12 - ra] + RC[12 - rb];
    return RC[12 - ra] + RC[12 - rb] + ((a & 3) === (b & 3) ? 's' : 'o');
  }
  const PCT = new Float32Array(52 * 52);
  for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) if (a !== b) PCT[a * 52 + b] = PM.PREFLOP[classKey(a, b)].pct;
  const prePct = (a, b) => PCT[a * 52 + b];
  const preEq = (a, b) => PM.PREFLOP[classKey(a, b)].eq;

  /* ---------- Monte Carlo equity (hero vs n opponents, optional range limits) ---------- */
  /** limits: array of percentile caps (0..1) per opponent (1 = any two cards) */
  function equityMC(hole, board, nOpp, sims, limits) {
    const dead = new Uint8Array(52); hole.forEach(c => dead[c] = 1); board.forEach(c => dead[c] = 1);
    const pool = []; for (let c = 0; c < 52; c++) if (!dead[c]) pool.push(c);
    const need = 5 - board.length, hs = [0, 0, 0, 0, 0, 0, 0], os = [0, 0, 0, 0, 0, 0, 0], N = pool.length;
    let win = 0, tie = 0; const used = new Uint8Array(52);
    const opp = []; for (let i = 0; i < nOpp; i++) opp.push([0, 0]);
    for (let s = 0; s < sims; s++) {
      used.fill(0);
      const take = () => { let c; do { c = pool[xr() % N]; } while (used[c]); used[c] = 1; return c; };
      for (let i = 0; i < nOpp; i++) {
        const lim = limits ? limits[i] : 1; let a, b, t = 0;
        do { a = take(); b = take(); if (lim >= 1) break; if (prePct(a, b) <= lim) break; used[a] = used[b] = 0; t++; } while (t < 200);
        if (t >= 200) { a = take(); b = take(); }
        opp[i][0] = a; opp[i][1] = b;
      }
      for (let k = 0; k < need; k++) hs[2 + board.length + k] = take();
      hs[0] = hole[0]; hs[1] = hole[1]; for (let k = 0; k < board.length; k++) hs[2 + k] = board[k];
      const h = evalCards(hs, 7); let best = h, beaten = false, tiedN = 1;
      for (let i = 0; i < nOpp; i++) {
        os[0] = opp[i][0]; os[1] = opp[i][1]; for (let k = 0; k < 5; k++) os[2 + k] = hs[2 + k];
        const o = evalCards(os, 7);
        if (o > h) { beaten = true; break; } else if (o === h) tiedN++;
      }
      if (!beaten) { if (tiedN > 1) tie += 1 / tiedN; else win++; }
    }
    return { eq: (win + tie) / sims, win: win / sims, tie: tie / sims, sims };
  }

  /* ---------- Exact enumeration vs ONE random hand (post-flop) ---------- */
  const exactCache = new Map();
  async function exactHU(hole, board, onProgress) {   // onProgress(fraction) may return false to abandon the (long) enumeration; resolves null then
    const ckey = hole.slice().sort().join(',') + '|' + board.slice().sort().join(','); if (exactCache.has(ckey)) return Object.assign({}, exactCache.get(ckey));
    const dead = new Uint8Array(52); hole.forEach(c => dead[c] = 1); board.forEach(c => dead[c] = 1);
    const pool = []; for (let c = 0; c < 52; c++) if (!dead[c]) pool.push(c);
    const need = 5 - board.length, n = pool.length;
    let win = 0, tie = 0, lose = 0, total = 0, budget = 0;
    const hs = [hole[0], hole[1], 0, 0, 0, 0, 0], os = [0, 0, 0, 0, 0, 0, 0];
    for (let k = 0; k < board.length; k++) { hs[2 + k] = board[k]; os[2 + k] = board[k]; }
    const runs = (cb) => {
      if (need === 0) cb(); else if (need === 1) { for (let i = 0; i < n; i++) { if (pool[i] === os[0] || pool[i] === os[1]) continue; hs[6] = os[6] = pool[i]; cb(); } }
      else for (let i = 0; i < n; i++) { const a = pool[i]; if (a === os[0] || a === os[1]) continue; for (let j = i + 1; j < n; j++) { const b = pool[j]; if (b === os[0] || b === os[1]) continue; hs[5] = os[5] = a; hs[6] = os[6] = b; cb(); } }
    };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      os[0] = pool[i]; os[1] = pool[j];
      runs(() => { const h = evalCards(hs, 7), o = evalCards(os, 7); total++; if (h > o) win++; else if (h === o) tie++; else lose++; });
      budget++; if (budget % 12 === 0) { if (onProgress && onProgress(i / n) === false) return null; await tick(); }
    }
    const res = { eq: (win + tie / 2) / total, win: win / total, tie: tie / total, lose: lose / total, total, exact: true };
    if (exactCache.size > 40) exactCache.delete(exactCache.keys().next().value); exactCache.set(ckey, res); return Object.assign({}, res);
  }

  /* ---------- Final-hand category distribution by the river ---------- */
  async function handTypeDist(hole, board) {
    const dead = new Uint8Array(52); hole.forEach(c => dead[c] = 1); board.forEach(c => dead[c] = 1);
    const pool = []; for (let c = 0; c < 52; c++) if (!dead[c]) pool.push(c);
    const need = 5 - board.length, n = pool.length, cnt = new Float64Array(9), hs = [hole[0], hole[1], 0, 0, 0, 0, 0];
    for (let k = 0; k < board.length; k++) hs[2 + k] = board[k];
    let total = 0, exact = true;
    if (need === 0) { cnt[evalCards(hs, 7) >> 20]++; total = 1; }
    else if (need === 1) { for (let i = 0; i < n; i++) { hs[6] = pool[i]; cnt[evalCards(hs, 7) >> 20]++; total++; } }
    else if (need === 2) { for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { hs[5] = pool[i]; hs[6] = pool[j]; cnt[evalCards(hs, 7) >> 20]++; total++; } }
    else { // preflop: Monte Carlo
      exact = false; const SIMS = 40000;
      for (let s = 0; s < SIMS; s++) {
        const pick = new Set(); while (pick.size < 5) pick.add(pool[xr() % n]);
        let k = 2; pick.forEach(c => hs[k++] = c); cnt[evalCards(hs, 7) >> 20]++; total++;
        if (s % 5000 === 4999) await tick();
      }
    }
    return { p: Array.from(cnt, v => v / total), exact, total };
  }

  /* ---------- Outs (cards that improve hero's made-hand category using a hole card) ---------- */
  /* hand category the community cards make on their own (4-card boards can only pair up; the evaluator needs 5 cards) */
  function boardCat(nb) {
    if (nb.length >= 5) return evalCards(nb, nb.length) >> 20;
    const cnt = {}; nb.forEach(c => { cnt[c >> 2] = (cnt[c >> 2] || 0) + 1; }); const v = Object.values(cnt).sort((x, y) => y - x);
    return v[0] === 4 ? 7 : v[0] === 3 ? 3 : v[0] === 2 && v[1] === 2 ? 2 : v[0] === 2 ? 1 : 0;
  }
  /** what your own cards are doing, in words: "a Pair of Kings", or "Ace-high (board has two pair)" when the made hand is really the board's */
  const BOARD_HAS = { 1: 'a pair', 2: 'two pair', 3: 'trips', 4: 'a straight', 5: 'a flush', 6: 'a full house', 7: 'quads', 8: 'a straight flush' };
  function handLabel(hole, board) {
    if (!board || board.length < 3) return null;
    const E = PM.eval, s = E.evalCards(hole.concat(board)), cat = s >> 20, bc = boardCat(board);
    if (board.length === 5 && s === E.evalCards(board, 5)) return 'Playing the board';
    if (cat === 3 && (cat > bc || bc === 0)) {   // three of a kind: a set is hidden (pocket pair + one on the board), trips are shared (one of your cards + a pair on the board)
      const tr = (s >> 16) & 15; return (hole[0] >> 2 === hole[1] >> 2 ? 'Set of ' : 'Trips, ') + PM.cards.RANK_PLURAL[tr];
    }
    if (cat > bc || bc === 0) return E.describe(s);
    if (cat === 2) { const cnt = {}; board.forEach(c => { cnt[c >> 2] = (cnt[c >> 2] || 0) + 1; }); if (!(cnt[(s >> 16) & 15] >= 2 && cnt[(s >> 12) & 15] >= 2)) return E.describe(s); }   // a pocket pair under the board's pairs still makes your own two pair
    else if (cat >= 4 && board.length === 5 && s > E.evalCards(board, 5)) return E.describe(s);                                                                                                   // a higher straight, flush or boat than the board's
    const top = Math.max(hole[0] >> 2, hole[1] >> 2);
    return E.describe(top << 16) + ' (board has ' + BOARD_HAS[bc] + ')';
  }
  function outs(hole, board) {
    if (board.length < 3 || board.length > 4) return null;
    const dead = new Uint8Array(52); hole.forEach(c => dead[c] = 1); board.forEach(c => dead[c] = 1);
    const cur = evalCards(hole.concat(board)), curCat = cur >> 20, byCat = {}; const list = [];
    for (let c = 0; c < 52; c++) {
      if (dead[c]) continue;
      const nb = board.concat([c]), sc = evalCards(hole.concat(nb));
      const cat = sc >> 20;
      // an out must lift YOUR hand above what the board alone makes (a card that only pairs the board is not an out)
      if (cat === 2 && board.some(b => (b >> 2) === (c >> 2)) && !hole.some(h => (h >> 2) === (c >> 2))) continue; // pairs the board without using your cards: the second pair is shared, not yours
      // ...unless the board makes the same big hand by itself AND your cards make a higher one (T-high straight over a board 5-9 straight)
      if (cat > curCat && (cat > boardCat(nb) || (cat >= 4 && nb.length === 5 && sc > evalCards(nb, 5)))) { (byCat[cat] = byCat[cat] || []).push(c); list.push(c); }
    }
    const unseen = 52 - 2 - board.length;
    return { list, byCat, count: list.length, unseen, pNext: list.length / unseen };
  }

  /* board texture summary used by bots and advisor */
  function texture(board) {
    if (board.length < 3) return { wet: 0 };
    const suits = [0, 0, 0, 0], ranks = []; board.forEach(c => { suits[c & 3]++; ranks.push(c >> 2); }); ranks.sort((a, b) => a - b);
    const maxSuit = Math.max(...suits); let conn = 0;
    for (let i = 0; i < ranks.length - 1; i++) { const d = ranks[i + 1] - ranks[i]; if (d === 1) conn += 1; else if (d === 2) conn += 0.5; }
    const paired = new Set(ranks).size < ranks.length;
    const high = ranks[ranks.length - 1];
    let wet = (maxSuit >= 3 ? 0.4 : maxSuit === 2 ? 0.15 : 0) + conn * 0.18 - (paired ? 0.1 : 0);
    return { wet: Math.max(0, Math.min(1, wet)), flushy: maxSuit >= 3, paired, high, conn, maxSuit };
  }

  /** everyone's chance to win (ties split) when all the hole cards are known: holes = [[c,c],...]; Monte Carlo over the cards still to come */
  function knownEq(holes, board, sims, dead) {
    const used = new Uint8Array(52); (dead || []).forEach(c => { used[c] = 1; }); holes.forEach(h => h.forEach(c => { used[c] = 1; })); board.forEach(c => { used[c] = 1; });
    const pool = []; for (let c = 0; c < 52; c++) if (!used[c]) pool.push(c);
    const need = 5 - board.length, n = holes.length, w = new Array(n).fill(0), hs = [0, 0, 0, 0, 0, 0, 0]; let done = 0;
    const runs = need === 0 ? 1 : sims;
    for (let s = 0; s < runs; s++) {
      for (let k = 0; k < board.length; k++) hs[2 + k] = board[k];
      for (let k = 0; k < need; k++) { const j = k + (xr() % (pool.length - k)); const t = pool[k]; pool[k] = pool[j]; pool[j] = t; hs[2 + board.length + k] = pool[k]; }
      let best = -1, win = []; for (let i = 0; i < n; i++) { hs[0] = holes[i][0]; hs[1] = holes[i][1]; const v = evalCards(hs, 7); if (v > best) { best = v; win = [i]; } else if (v === best) win.push(i); }
      win.forEach(i => { w[i] += 1 / win.length; }); done++;
    }
    return w.map(x => x / done);
  }
  PM.odds = { knownEq, handLabel, boardCat, classKey, prePct, preEq, equityMC, exactHU, handTypeDist, outs, texture, tick };
})(typeof window !== 'undefined' ? window : globalThis);
