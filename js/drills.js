/* Optional practice drills (Settings → "Show the Drills tab"): quick, no-pressure questions with instant explanations.
   Four types: preflop open-or-fold, pot-odds math, counting outs, and equity calibration. Progress is kept in this browser only. */
(function (root) {
  'use strict';
  const PM = root.PM, R = PM.rng, C = PM.cards, O = PM.odds, G = PM.gfx;
  const KEY = 'pokermania.drills.v1';
  const OPEN = { UTG: 1, HJ: 1, CO: 1, BTN: 1, SB: 1 }; // seat names only; the ranges live in PM.ranges
  const POS_NAME = { UTG: 'under the gun (first to act)', HJ: 'the hijack', CO: 'the cutoff', BTN: 'the button', SB: 'the small blind' };
  const pctS = x => Math.round(x * 100) + '%';
  const fmt = n => '$' + n;
  const pick = a => a[R.randInt(a.length)];
  const rk = c => c >> 2, su = c => c & 3;
  const TYPES = { pre: 'Preflop', odds: 'Pot odds', outs: 'Outs', eq: 'Equity guess' };

  let save = { streak: 0, best: 0, t: {} };
  try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); if (r && r.t) save = r; } catch (e) { /* fresh */ }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* storage blocked */ } };
  let mode = 'mixed', q = null, answered = false, host = null;

  function deal(n, avoid) { const d = R.shuffle(C.newDeck()).filter(c => !(avoid || []).includes(c)); return d.slice(0, n); }
  function shuffleOpts(opts) { return R.shuffle(opts.slice()); }

  /* ---------- question generators ---------- */
  function qPre() {
    const [a, b] = deal(2), cls = O.classKey(a, b), p = PM.PREFLOP[cls].pct, pos = pick(Object.keys(OPEN)), open = PM.ranges.width(pos, 6);
    const close = PM.ranges.borderline(pos, cls, 6), raise = PM.ranges.open(pos, cls, 6);
    return { type: 'pre', correct: raise ? 'raise' : 'fold', prompt: `Folded to you in ${POS_NAME[pos]}. No one has raised.`, hole: [a, b], opts: [['raise', 'Raise'], ['fold', 'Fold']],
      grade: ans => close ? { ok: true, note: 'Borderline spot, so either is acceptable.' } : { ok: ans === (raise ? 'raise' : 'fold') },
      why: `${cls} ${raise ? 'is' : 'is not'} in a standard ${pos} opening range (roughly the best ${pctS(open)} of hands), so ${close ? 'this is a close call' : raise ? 'raising is standard' : 'folding is standard'}. ${raise ? 'Raise to about 3 big blinds, plus one for each limper, rather than limping.' : 'Hands outside that range lose money over time from this seat.'}` };
  }
  function qOdds() {
    const pot = pick([20, 30, 40, 60, 80, 100, 150, 200]), frac = pick([[1, 3], [1, 2], [2, 3], [3, 4], [1, 1], [3, 2]]);
    const bet = Math.max(2, Math.round(pot * frac[0] / frac[1] / 2) * 2), need = bet / (pot + 2 * bet), ans = Math.round(need * 100);
    const opts = new Set([ans]); while (opts.size < 4) { const d = pick([-12, -8, -6, -4, 4, 6, 8, 12]); const v = ans + d; if (v > 3 && v < 60) opts.add(v); }
    return { type: 'odds', prompt: `The pot is ${fmt(pot)}. Your opponent bets ${fmt(bet)}. What equity do you need to call?`, opts: shuffleOpts([...opts]).map(v => [v, v + '%']), correct: ans,
      grade: a => ({ ok: +a === ans }),
      why: `You pay ${fmt(bet)} to win ${fmt(pot + bet)}, and the total pot after your call is ${fmt(pot + 2 * bet)}. Break-even equity = ${fmt(bet)} ÷ ${fmt(pot + 2 * bet)} ≈ ${ans}%. If your chance of winning is higher, calling makes money.` };
  }
  /* draw detection used only to build clean outs questions */
  function ranksOf(cs) { const s = new Set(cs.map(rk)); if (s.has(12)) s.add(-1); return s; }
  function straightInfo(hole, board) {
    const all = ranksOf(hole.concat(board)), brd = ranksOf(board), comps = new Set(); let made = false;
    for (let lo = -1; lo <= 8; lo++) {
      const w = [lo, lo + 1, lo + 2, lo + 3, lo + 4], have = w.filter(r => all.has(r));
      if (have.length === 5) made = true;
      else if (have.length === 4 && w.filter(r => brd.has(r)).length < 4) comps.add(w.find(r => !all.has(r)));
    }
    return { made, oesd: comps.size >= 2, gut: comps.size === 1 };
  }
  function flushInfo(hole, board) { const cnt = [0, 0, 0, 0]; hole.concat(board).forEach(c => cnt[su(c)]++); const s = cnt.indexOf(4); return { draw: s >= 0 && hole.some(c => su(c) === s) && board.filter(c => su(c) === s).length < 4, made: Math.max(...cnt) >= 5 }; }
  const KINDS = [
    { id: 'flush', label: 'a flush draw', outs: 9, test: (h, b, f, s) => f.draw && !s.oesd && !s.gut },
    { id: 'oesd', label: 'an open-ended straight draw', outs: 8, test: (h, b, f, s) => !f.draw && s.oesd },
    { id: 'gut', label: 'a gutshot straight draw', outs: 4, test: (h, b, f, s) => !f.draw && !s.oesd && s.gut },
    { id: 'fo', label: 'a flush draw plus an open-ended straight draw', outs: 15, test: (h, b, f, s) => f.draw && s.oesd },
    { id: 'oc', label: 'two overcards (no pair, no draw)', outs: 6, test: (h, b, f, s) => !f.draw && !s.oesd && !s.gut && h.every(c => b.every(x => rk(c) > rk(x))) && new Set(h.concat(b).map(rk)).size === 5 }
  ];
  function qOuts() {
    for (let tries = 0; tries < 4000; tries++) {
      const kind = pick(KINDS), cards = deal(5), hole = cards.slice(0, 2), board = cards.slice(2);
      if (new Set(hole.concat(board).map(rk)).size < 5 && kind.id !== 'flush') continue;
      const f = flushInfo(hole, board), s = straightInfo(hole, board);
      if (f.made || s.made) continue;
      if (!kind.test(hole, board, f, s)) continue;
      const ans = kind.outs, opts = new Set([ans]); [4, 6, 8, 9, 12, 15, 2, 10].forEach(v => { if (opts.size < 4 && v !== ans) opts.add(v); });
      const o = [...opts]; R.shuffle(o);
      return { type: 'outs', prompt: 'How many outs do you have? (Cards that complete your draw to the likely best hand.)', hole, board, opts: o.sort((a, b) => a - b).map(v => [v, '' + v]), correct: ans,
        grade: a => ({ ok: +a === ans }),
        why: `You have ${kind.label}: ${ans} outs. With two cards to come, outs × 4 ≈ ${ans * 4}% to hit by the river; with one card to come, outs × 2 ≈ ${ans * 2}%.` };
    }
    return qPre();
  }
  async function qEq() {
    const cards = deal(5), hole = cards.slice(0, 2), board = cards.slice(2); const r = await O.exactHU(hole, board, null), eq = r.eq;
    const bands = [[0, 0.3, 'under 30%'], [0.3, 0.45, '30–45%'], [0.45, 0.6, '45–60%'], [0.6, 0.75, '60–75%'], [0.75, 1.01, '75%+']];
    const bi = bands.findIndex(b => eq >= b[0] && eq < b[1]);
    return { type: 'eq', prompt: 'Roughly how much equity do you have against one random hand?', hole, board, opts: bands.map((b, i) => [i, b[2]]), correct: bi,
      grade: a => { const d = +a; const near = Math.abs(d - bi) === 1 && ((d < bi && eq - bands[bi][0] < 0.03) || (d > bi && bands[bi][1] - eq < 0.03)); return { ok: d === bi || near, note: near ? 'Very close to the band edge, so that counts.' : '' }; },
      why: `Exact equity: ${pctS(eq)} (win ${pctS(r.win)}, tie ${pctS(r.tie)}) against one random hand. Calibrating your gut to the real numbers is what makes pot-odds decisions fast and accurate.` };
  }

  /* ---------- UI ---------- */
  function fillCards(el, cs) { el.innerHTML = ''; cs.forEach(c => el.appendChild(G.cardEl(c, true))); }
  function stats() {
    const rows = Object.keys(TYPES).map(k => { const t = save.t[k] || [0, 0]; return `<span class="dr-chip" title="${TYPES[k]}">${TYPES[k]} <b>${t[1] ? Math.round(100 * t[0] / t[1]) + '%' : '–'}</b></span>`; }).join('');
    return `<div class="dr-stats"><span>Streak <b>${save.streak}</b></span><span>Best <b>${save.best}</b></span></div><div class="dr-chips">${rows}</div>`;
  }
  async function next() {
    answered = false; const t = mode === 'mixed' ? pick(['pre', 'odds', 'outs', 'eq']) : mode;
    q = t === 'pre' ? qPre() : t === 'odds' ? qOdds() : t === 'outs' ? qOuts() : await qEq(); draw();
  }
  function draw() {
    if (!host) return;
    const modes = [['mixed', 'Mixed']].concat(Object.entries(TYPES)).map(([k, v]) => `<button class="dr-mode ${mode === k ? 'on' : ''}" data-m="${k}">${v}</button>`).join('');
    host.innerHTML = `<div class="card-b"><h4>Practice drills <em>optional · no pressure</em></h4><div class="dr-modes">${modes}</div>${stats()}</div>
      <div class="card-b" id="drQ"><h4>${TYPES[q.type]}</h4><p class="dr-prompt">${q.prompt}</p>
      ${q.hole ? '<div class="dr-cards" id="drCards"></div>' : ''}${q.board ? '<div class="dr-cards" id="drBoard"></div>' : ''}
      <div class="dr-opts">${q.opts.map(([v, l]) => `<button class="dr-opt" data-v="${v}">${l}</button>`).join('')}</div><div id="drFb"></div></div>`;
    if (q.hole) fillCards($('#drCards', host), q.hole); if (q.board) fillCards($('#drBoard', host), q.board);
    host.querySelectorAll('.dr-mode').forEach(b => b.onclick = () => { mode = b.dataset.m; next(); });
    host.querySelectorAll('.dr-opt').forEach(b => b.onclick = () => answer(b));
  }
  const $ = (s, r) => (r || document).querySelector(s);
  function answer(btn) {
    if (answered) return; answered = true; const r = q.grade(btn.dataset.v), t = save.t[q.type] = save.t[q.type] || [0, 0];
    t[1]++; if (r.ok) { t[0]++; save.streak++; save.best = Math.max(save.best, save.streak); } else save.streak = 0; persist();
    host.querySelectorAll('.dr-opt').forEach(b => { b.disabled = true; if (q.correct !== undefined && String(b.dataset.v) === String(q.correct)) b.classList.add('right'); });
    btn.classList.add(r.ok ? 'right' : 'wrong');
    $('#drFb', host).innerHTML = `<div class="dr-fb ${r.ok ? 'ok' : 'bad'}"><b>${r.ok ? '✓ Correct' : '✗ Not quite'}</b> ${r.note || ''}<p>${q.why}</p><button class="small-btn" id="drNext" style="width:100%">Next question</button></div>`;
    $('#drNext', host).onclick = next;
    const first = host.querySelector('.card-b'); first.querySelector('.dr-stats').outerHTML = stats().split('<div class="dr-chips">')[0]; const ch = first.querySelector('.dr-chips'); if (ch) ch.outerHTML = '<div class="dr-chips">' + stats().split('<div class="dr-chips">')[1];
  }
  function render(el) { host = el; if (!q) next(); else draw(); }
  PM.drills = { render, reset() { save = { streak: 0, best: 0, t: {} }; persist(); q = null; } };
})(window);
