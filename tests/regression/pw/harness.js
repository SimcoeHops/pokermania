// Injected into the PokerMania page. window.H.run(cfg) plays one hand with a real PM.Game, asking the real coach panel for advice at each hero turn.
(function () {
  const C = PM.cards, str = C.str;
  let seedv = 12345;
  const mul = () => { seedv |= 0; seedv = (seedv + 0x6D2B79F5) | 0; let t = Math.imul(seedv ^ (seedv >>> 15), 1 | seedv); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = n => Math.floor(mul() * n);
  function perm(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const H = window.H = { setSeed(s) { seedv = s; }, rnd: mul, ri };
  // cfg: { n, stacks[], button, hole:[a,b]|null, board:[...]|null, bb, villain: fn(info,ctx)->action, hero: fn(info,rec,ctx)->action, level }
  const FR = [0.25, 0.33, 0.5, 0.66, 0.75, 1, 1.5, 3];
  H.randomVillain = function (st) { return function (info, cfg, s) {
    const r = mul(), bb = info.bb;
    if (info.street === 'preflop') {
      if (info.raisesPreflop === 0) { if (info.toCall === 0) return { type: 'check' }; if (r < st.open && info.canRaise) return { type: 'raise', to: Math.round((2 + mul() * 2.5 + info.limpers) * bb) }; if (r < st.open + st.limp) return { type: 'call' }; return { type: 'fold' }; }
      if (r < st.threebet && info.canRaise) return { type: 'raise', to: Math.round(info.currentBet * (2.2 + mul() * 1.8)) }; if (r < st.threebet + 0.12 && info.canRaise) return { type: 'raise', to: info.maxTo }; if (r < 0.3 + st.station) return { type: 'call' }; return { type: 'fold' };
    }
    if (info.toCall === 0) { if (r < st.bet && info.canRaise) { const f = FR[ri(FR.length)]; return { type: 'raise', to: Math.max(info.minTo, Math.min(info.maxTo, Math.round(f * info.pot))) }; } return { type: 'check' }; }
    if (r < st.raise && info.canRaise) return { type: 'raise', to: Math.max(info.minTo, Math.min(info.maxTo, Math.round(info.currentBet + info.pot * (0.5 + mul())))) };
    if (r < 0.3 + st.station) return { type: 'call' }; return { type: 'fold' }; }; };
  H.randomHero = function (mode) { return function (info) {
    const r = mul();
    if (mode === 'passive') return { type: info.toCall ? 'call' : 'check' };
    if (info.toCall === 0) return r < 0.35 && info.canRaise ? { type: 'raise', to: Math.max(info.minTo, Math.min(info.maxTo, Math.round(info.currentBet + (0.3 + mul()) * info.pot + info.bb))) } : { type: 'check' };
    return r < 0.28 ? { type: 'fold' } : r < 0.8 || !info.canRaise ? { type: 'call' } : { type: 'raise', to: Math.max(info.minTo, Math.min(info.maxTo, Math.round(info.currentBet * (2 + mul() * 2)))) }; }; };
  H.run = async function (cfg) {
    const n = cfg.n || 2, bb = cfg.bb || 2, sb = bb / 2, records = [];
    const g = new PM.Game({ sb, bb, straddle: cfg.straddle || 0, button: cfg.button !== undefined ? cfg.button : n - 1, seats: Array.from({ length: n }, (_, i) => ({ name: i === 0 ? 'You' : 'Bot' + i, isHuman: i === 0, stack: (cfg.stacks && cfg.stacks[i]) || 200, persona: i === 0 ? null : { loose: 1, id: 'x' } })),
      makeDeck: function () {
        const forced = []; // indices into draw sequence
        const g_ = g, hs = g_.seats.filter(s => !s.out), m = hs.length; let di = g_.button; const order = [];
        for (let k = 0; k < m; k++) { di = g_.nextIdx(di, s => !s.out); order.push(di); }
        const hp = order.indexOf(0); const want = {};
        if (cfg.hole) { want[hp] = cfg.hole[0]; want[m + hp] = cfg.hole[1]; }
        if (cfg.board) { const b = cfg.board, base = 2 * m; if (b[0] !== undefined) { want[base + 1] = b[0]; want[base + 2] = b[1]; want[base + 3] = b[2]; } if (b[3] !== undefined) want[base + 5] = b[3]; if (b[4] !== undefined) want[base + 7] = b[4]; }
        const used = new Set(Object.values(want)); const rest = perm(C.newDeck().filter(c => !used.has(c)));
        const seq = []; let ri2 = 0; for (let k = 0; k < 2 * m + 8; k++) seq.push(want[k] !== undefined ? want[k] : rest[ri2++]);
        while (ri2 < rest.length) seq.push(rest[ri2++]);
        return seq.reverse();   // draw() pops from the end
      },
      hooks: {
        event: async (t, d, game) => { if (t === 'hand_end' || t === 'award') { cfg._res = d; } },
        act: async (s, info) => {
          if (!s.isHuman) { if (cfg.villain) return cfg.villain(info, cfg, s); const f = cfg.vbet && cfg.vbet[info.street];
            if (f !== undefined && info.toCall === 0 && info.canRaise) { const to = Math.max(info.minTo, Math.min(info.maxTo, Math.round(info.currentBet + f * info.pot))); return { type: 'raise', to }; }
            if (cfg.vpre && info.street === 'preflop' && info.canRaise && info.raisesPreflop === 0 && info.toCall > 0) return { type: 'raise', to: cfg.vpre };
            return { type: info.toCall ? 'call' : 'check' }; }
          const P = PM.panel.state; P.game = g; P.myTurn = true; PM.panel.setLevel(cfg.level || 'coach');
          PM.panel.refreshOdds && await PM.panel.refreshOdds();
          for (let w = 0; w < 100 && !(P.lastAdvice && P.lastAdvice.street === g.street && P.lastAdvice.handNo === g.handNo); w++) await new Promise(r => setTimeout(r, 20));
          const rec = { street: g.street, board: g.board.map(str), hole: s.hole.map(str), pos: s.position, n: g.handSeats.length, toCall: info.toCall, canRaise: info.canRaise, minTo: info.minTo, maxTo: info.maxTo, pot: info.pot, callPot: info.callPot, stack: info.stack, bet: info.bet,
            currentBet: info.currentBet, limpers: info.limpers, raisesPreflop: g.raisesPreflop, bb, advice: P.lastAdvice ? Object.assign({}, P.lastAdvice) : null, coach: P.coach ? Object.assign({}, P.coach) : null,
            outs: (g.board.length >= 3 && g.board.length < 5) ? PM.odds.outs(s.hole, g.board).count : null, label: g.board.length >= 3 ? PM.odds.handLabel(s.hole, g.board) : null, cls: PM.odds.classKey(s.hole[0], s.hole[1]),
            advText: (document.getElementById('advBox') || {}).innerText || '', outBox: (document.getElementById('outBox') || {}).innerText || '' };
          records.push(rec);
          P.myTurn = false;
          const a = cfg.hero ? cfg.hero(info, rec, cfg) : { type: info.toCall ? 'call' : 'check' };
          rec.action = a.type; rec.actionTo = a.to;
          { const n0 = P.decisions.length; try { PM.panel.grade(a, info, { handNo: g.handNo, street: g.street, rp: g.raisesPreflop }); } catch (e) { rec.gradeErr = String(e); } rec.grade = P.decisions.length > n0 ? Object.assign({}, P.decisions[P.decisions.length - 1]) : null; }
          return a;
        }
      } });
    PM.panel.init(g);
    await g.playHand();
    return records;
  };
})();
