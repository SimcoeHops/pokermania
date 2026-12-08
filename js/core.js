/* PokerMania core: namespace, secure RNG, card model, hand evaluator.
   Classic script (no modules) so index.html works straight from disk (file://). */
(function (root) {
  'use strict';
  const PM = root.PM = root.PM || {};

  /* ---------- Secure RNG (unbiased) ---------- */
  const cr = (root.crypto && root.crypto.getRandomValues) ? root.crypto :
             (typeof require === 'function' ? require('crypto').webcrypto : null);
  const buf = new Uint32Array(256); let bi = 256;
  function u32() {
    if (!cr) return (Math.random() * 4294967296) >>> 0;
    if (bi >= buf.length) { cr.getRandomValues(buf); bi = 0; }
    return buf[bi++];
  }
  /** uniform integer in [0, n) via rejection sampling – no modulo bias */
  function randInt(n) {
    const lim = 4294967296 - (4294967296 % n);
    let x; do { x = u32(); } while (x >= lim);
    return x % n;
  }
  const rand = () => (u32() * 2097152 + (u32() >>> 11)) / 9007199254740992; // 53-bit float [0,1)
  function shuffle(a) { // Fisher-Yates
    for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  PM.rng = { randInt, rand, shuffle, u32 };
  PM.Abort = class Abort extends Error { };

  /* ---------- Cards: int 0..51, rank = c>>2 (0='2' .. 12='A'), suit = c&3 (0 c,1 d,2 h,3 s) ---------- */
  const RANKS = '23456789TJQKA', SUITS = 'cdhs';
  const SUIT_SYM = ['♣', '♦', '♥', '♠'];
  const RANK_NAME = ['Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Jack','Queen','King','Ace'];
  const RANK_PLURAL = ['Twos','Threes','Fours','Fives','Sixes','Sevens','Eights','Nines','Tens','Jacks','Queens','Kings','Aces'];
  const mk = (r, s) => (r << 2) | s;
  const rankOf = c => c >> 2; const suitOf = c => c & 3;
  const str = c => RANKS[c >> 2] + SUITS[c & 3];
  const parse = s => mk(RANKS.indexOf(s[0].toUpperCase()), SUITS.indexOf(s[1].toLowerCase()));
  const parseHand = s => s.trim().split(/\s+/).map(parse);
  const newDeck = () => Array.from({ length: 52 }, (_, i) => i);
  PM.cards = { RANKS, SUITS, SUIT_SYM, RANK_NAME, RANK_PLURAL, mk, rankOf, suitOf, str, parse, parseHand, newDeck };

  /* ---------- 5/6/7-card hand evaluator ----------
     score = cat<<20 | 5 nibbles of tiebreak ranks. Higher is better.
     cat: 0 high,1 pair,2 two pair,3 trips,4 straight,5 flush,6 full house,7 quads,8 straight flush */
  const CAT_NAMES = ['High Card','Pair','Two Pair','Three of a Kind','Straight','Flush','Full House','Four of a Kind','Straight Flush'];
  const STRAIGHT_TOP = new Int8Array(8192).fill(-1); // mask -> top rank of best straight (3=five-high wheel)
  const POP = new Uint8Array(8192);
  (function init() {
    for (let m = 0; m < 8192; m++) {
      let p = 0, x = m; while (x) { p += x & 1; x >>= 1; } POP[m] = p;
      for (let top = 12; top >= 4; top--) {
        const need = 31 << (top - 4);
        if ((m & need) === need) { STRAIGHT_TOP[m] = top; break; }
      }
      if (STRAIGHT_TOP[m] < 0 && (m & 0x100F) === 0x100F) STRAIGHT_TOP[m] = 3; // A2345
    }
  })();
  const pack = (cat, a, b, c, d, e) => (cat << 20) | (a << 16) | (b << 12) | (c << 8) | (d << 4) | e;
  const cnt = new Int8Array(13), smask = new Int32Array(4), scnt = new Int8Array(4);

  function topBits(mask, n, out) { // highest n ranks in mask -> out array
    let k = 0; for (let r = 12; r >= 0 && k < n; r--) if (mask & (1 << r)) out[k++] = r;
    while (k < n) out[k++] = 0; return out;
  }
  const tmp = [0, 0, 0, 0, 0];

  function evalCards(cs, n) {
    n = n === undefined ? cs.length : n;
    cnt.fill(0); smask.fill(0); scnt.fill(0);
    let all = 0;
    for (let i = 0; i < n; i++) { const c = cs[i], r = c >> 2, s = c & 3; cnt[r]++; smask[s] |= 1 << r; scnt[s]++; all |= 1 << r; }
    // flush?
    let fs = -1; for (let s = 0; s < 4; s++) if (scnt[s] >= 5) { fs = s; break; }
    if (fs >= 0) {
      const m = smask[fs], st = STRAIGHT_TOP[m];
      if (st >= 0) return pack(8, st, 0, 0, 0, 0);
      topBits(m, 5, tmp);
      var flushScore = pack(5, tmp[0], tmp[1], tmp[2], tmp[3], tmp[4]);
    }
    let q = -1, t1 = -1, t2 = -1, p1 = -1, p2 = -1, p3 = -1;
    for (let r = 12; r >= 0; r--) {
      const c = cnt[r];
      if (c === 4) { if (q < 0) q = r; else if (t1 < 0) t1 = r; }
      else if (c === 3) { if (t1 < 0) t1 = r; else if (t2 < 0) t2 = r; }
      else if (c === 2) { if (p1 < 0) p1 = r; else if (p2 < 0) p2 = r; else if (p3 < 0) p3 = r; }
    }
    if (q >= 0) {
      let k = -1; for (let r = 12; r >= 0; r--) if (cnt[r] > 0 && r !== q) { k = r; break; }
      return pack(7, q, k, 0, 0, 0);
    }
    if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) {
      let pr = p1; if (t2 >= 0 && t2 > pr) pr = t2;
      return pack(6, t1, pr, 0, 0, 0);
    }
    if (fs >= 0) return flushScore;
    const st = STRAIGHT_TOP[all]; if (st >= 0) return pack(4, st, 0, 0, 0, 0);
    if (t1 >= 0) {
      let a = -1, b = -1; for (let r = 12; r >= 0; r--) if (cnt[r] > 0 && r !== t1) { if (a < 0) a = r; else { b = r; break; } }
      return pack(3, t1, a, b, 0, 0);
    }
    if (p1 >= 0 && p2 >= 0) {
      let k = -1; for (let r = 12; r >= 0; r--) if (cnt[r] > 0 && r !== p1 && r !== p2) { k = r; break; }
      return pack(2, p1, p2, k, 0, 0);
    }
    if (p1 >= 0) {
      let a = -1, b = -1, c = -1; for (let r = 12; r >= 0; r--) if (cnt[r] > 0 && r !== p1) { if (a < 0) a = r; else if (b < 0) b = r; else { c = r; break; } }
      return pack(1, p1, a, b, c, 0);
    }
    topBits(all, 5, tmp);
    return pack(0, tmp[0], tmp[1], tmp[2], tmp[3], tmp[4]);
  }
  const catOf = s => s >> 20;
  function describe(score) {
    const cat = score >> 20, a = (score >> 16) & 15, b = (score >> 12) & 15, c = (score >> 8) & 15;
    const N = RANK_NAME, P = RANK_PLURAL;
    switch (cat) {
      case 0: return N[a] + '-high';
      case 1: return 'a Pair of ' + P[a];
      case 2: return 'Two Pair, ' + P[a] + ' and ' + P[b];
      case 3: return 'Three ' + P[a];
      case 4: return N[a] + '-high Straight' + (a === 12 ? ' (Broadway)' : '');
      case 5: return N[a] + '-high Flush';
      case 6: return 'Full House, ' + P[a] + ' full of ' + P[b];
      case 7: return 'Four ' + P[a];
      case 8: return a === 12 ? 'Royal Flush' : N[a] + '-high Straight Flush';
    }
  }
  PM.eval = { evalCards, catOf, describe, CAT_NAMES, STRAIGHT_TOP, POP };
})(typeof window !== 'undefined' ? window : globalThis);
