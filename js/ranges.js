/* One shared set of preflop opening ranges (raise-first-in), written as hand charts rather than derived from all-in equity,
   which overrates offsuit broadway cards and underrates pairs and suited connectors. Used by the coach and the drills. */
(function (root) {
  'use strict';
  const PM = root.PM, RC = 'AKQJT98765432', ri = c => 12 - RC.indexOf(c);
  function expand(spec) {
    const out = new Set();
    spec.split(/,\s*/).forEach(tok => {
      const plus = tok.endsWith('+'), t = plus ? tok.slice(0, -1) : tok, a = ri(t[0]), b = ri(t[1]), k = t[2] || '';
      if (a === b) { for (let r = a; r <= (plus ? 12 : a); r++) out.add(RC[12 - r] + RC[12 - r]); }
      else for (let r = b; r <= (plus ? a - 1 : b); r++) out.add(RC[12 - a] + RC[12 - r] + k);
    });
    return out;
  }
  // approximate 6-max raise-first-in charts (open-raise, first to voluntarily enter the pot)
  const RFI = {
    UTG: '66+, A2s+, K9s+, QTs+, JTs, T9s, AJo+, KQo',
    HJ: '44+, A2s+, K8s+, Q9s+, J9s+, T9s, 98s, 87s, ATo+, KJo+, QJo',
    CO: '22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, A8o+, KTo+, QTo+, JTo',
    BTN: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, A2o+, K8o+, Q9o+, J9o+, T9o',
    SB: '22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, 43s, A2o+, K5o+, Q8o+, J8o+, T8o+, 98o, 87o'
  };
  const SETS = {}; Object.keys(RFI).forEach(k => { SETS[k] = expand(RFI[k]); });
  const combos = c => c.length === 2 ? 6 : c[2] === 's' ? 4 : 12;
  const WIDTH = {}; Object.keys(SETS).forEach(k => { let n = 0; SETS[k].forEach(c => { n += combos(c); }); WIDTH[k] = n / 1326; });
  // seat names used by the game -> the chart that applies (fewer players = play wider; the blinds act last so they use later charts)
  function chartFor(pos, n) {
    n = n || 6; if (n <= 3 && pos !== 'BB') return 'BTN';
    if (n <= 5 && (pos === 'UTG' || pos === 'UTG+1' || pos === 'UTG+2' || pos === 'MP' || pos === 'LJ')) return 'HJ';
    return { UTG: 'UTG', 'UTG+1': 'UTG', 'UTG+2': 'HJ', MP: 'HJ', LJ: 'HJ', HJ: 'HJ', CO: 'CO', BTN: 'BTN', SB: 'SB', BB: 'CO' }[pos] || 'HJ';
  }
  const ORDER = ['UTG', 'HJ', 'CO', 'BTN'];
  PM.ranges = {
    expand, RFI, WIDTH, chartFor,
    open: (pos, cls, n) => SETS[chartFor(pos, n)].has(cls),
    width: (pos, n) => WIDTH[chartFor(pos, n)],
    /** the hand is in one neighbouring chart but not the other, i.e. a borderline decision */
    borderline: (pos, cls, n) => { const k = chartFor(pos, n), i = ORDER.indexOf(k); if (i < 0) return false; const here = SETS[k].has(cls), wider = ORDER[i + 1] && SETS[ORDER[i + 1]].has(cls), tighter = i > 0 && SETS[ORDER[i - 1]].has(cls); return here ? !tighter && i > 0 : !!wider; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
