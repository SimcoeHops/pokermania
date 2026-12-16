/* 12-hand sessions: a short arc with three goals, a running scoreboard and an end-of-session summary.
   Pure bookkeeping over the engine's results, so it is testable in node; app.js owns the screens and the pacing. */
(function (root) {
  'use strict';
  const PM = root.PM, TOTAL = 12;
  const fmt = n => (n < 0 ? '-' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-US');
  const bbs = (n, bb) => { const x = n / bb; return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(Math.abs(x) >= 10 ? 0 : 1) + ' bb'; };

  /* goal pool: kind 'result' is judged at the end, the rest accumulate hand by hand */
  const POOL = {
    floor: { slot: 0, text: () => 'Lose no more than 20 big blinds', end: s => s.net > -20 * s.bb },
    goodfold: { slot: 0, text: () => 'Make 3 good folds: weak hands the coach agrees you should let go', need: 3, step: h => h.goodFolds || 0 },
    nolimp: { slot: 1, text: () => 'Never limp: raise or fold before the flop', end: s => s.hands.every(h => !h.limped) && s.hands.length >= 12 },
    open2: { slot: 1, text: () => 'Raise first in at least twice', need: 2, step: h => (h.rfi ? 1 : 0) },
    sound: { slot: 1, text: () => 'Make 4 decisions the coach calls sound after the flop', need: 4, coachOnly: true, step: (h, ctx) => ctx.soundNow },
    uncontested: { slot: 2, text: () => 'Win 2 pots without a showdown', need: 2, step: h => (h.won && !h.showdown ? 1 : 0) },
    rival: { slot: 2, text: s => 'Win a pot against ' + (s.rivalName || 'the table'), need: 1, needsRival: true, step: (h, ctx) => (h.won && ctx.rivalIn ? 1 : 0) },
    cbet: { slot: 2, text: () => 'Bet the flop after raising before it', need: 1, step: h => (h.cbet ? 1 : 0) }
  };
  /* goals an older save may still carry, mapped to the nearest current one (progress restarts) */
  const OLD = { ahead: 'floor', showdown: 'uncontested', bigpot: 'uncontested', herocall: 'cbet', bluff: 'cbet', raise3: 'open2', fold5: 'goodfold', fold8: 'goodfold' };
  const pickOne = (arr, rand) => arr[Math.floor(rand() * arr.length)];

  function start(game, opts) {
    opts = opts || {}; const rand = opts.rand || Math.random, bots = game.seats.filter(s => !s.isHuman), rival = bots.length ? pickOne(bots, rand) : null;
    const ids = Object.keys(POOL).filter(k => !(POOL[k].coachOnly && !opts.coach) && !(POOL[k].needsRival && !rival));
    const goals = [0, 1, 2].map(slot => { const id = pickOne(ids.filter(k => POOL[k].slot === slot), rand); return { id, need: POOL[id].need || 0, have: 0, done: false, failed: false }; });
    return { v: 1, total: TOTAL, played: 0, startStack: game.seats[0].stack, bb: game.bb, net: 0, hands: [], goals, moments: [], reel: { best: null, worst: null }, rivalId: rival ? rival.id : null, rivalName: rival ? (rival.persona && rival.persona.short) || rival.name : null, soundBase: opts.soundBase || 0 };
  }
  const goalText = (s, g) => POOL[g.id].text(s) + (g.need > 1 ? ` (${g.have}/${g.need})` : '');

  /* did the hero make the first raise of the hand (nobody had raised before them)? */
  function rfi(log, id) { for (const a of log) { if (a.street !== 'preflop') continue; if (a.type === 'raise') return a.seat === id; } return false; }
  const raisedPre0 = (log, id) => log.some(a => a.seat === id && a.street === 'preflop' && a.type === 'raise');
  /** call once per finished hand. `ctx.D` = the drama classification, `ctx.sound` = how many sound decisions the coach has logged so far */
  function onHandEnd(s, game, result, ctx) {
    ctx = ctx || {}; const hero = game.seats[0], me = result.results.find(r => r.seat.isHuman), net = me ? me.net : 0, log = game.log || [], D = ctx.D || null;
    const pot = result.awards.reduce((a, x) => a + x.amount, 0), won = result.awards.some(a => a.seat === hero);
    const heroActs = log.filter(a => a.seat === hero.id && a.street === 'preflop');
    const h = {
      no: game.handNo, net, won, showdown: !!result.showdown && !hero.folded, potBB: pot / game.bb, kinds: D ? D.kinds.slice() : [],
      foldedPre: heroActs.some(a => a.type === 'fold'), limped: heroActs.some(a => a.type === 'call' && a.to <= game.bb && a.toCall > 0), raisedPre: heroActs.some(a => a.type === 'raise'), hand: hero.handName || null,
      good: 0, bad: 0, goodFolds: 0, slips: [], rfi: rfi(log, hero.id), cbet: raisedPre0(log, hero.id) && log.some(a => a.seat === hero.id && a.street === 'flop' && a.type === 'raise')
    };
    for (const d of (ctx.decs || [])) {   // how the hero PLAYED this hand, as the coach graded each decision
      if (d.bad) { h.bad++; if (h.slips.length < 3) h.slips.push({ t: d.head, w: d.why }); } else { h.good++; if (/fold/i.test(d.head)) h.goodFolds++; }
    }
    s.played++; s.net += net; s.hands.push(h);
    /* highlight reel: keep the best pot and the worst beat, with who was on the other side, for the end screen */
    { const opps = (result.results || []).filter(r => r.seat && !r.seat.isHuman), foe = net > 0 ? opps.filter(r => r.net < 0).sort((a, b) => a.net - b.net)[0] : net < 0 ? opps.filter(r => r.net > 0).sort((a, b) => b.net - a.net)[0] : null, fs = foe && foe.seat;
      const ph = x => (PM.drama && PM.drama.phrase ? PM.drama.phrase(x) : x), sd = h.showdown;
      const rec = { no: h.no, net, potBB: h.potBB, showdown: sd, mine: sd && hero.handName ? ph(hero.handName) : '', theirs: sd && fs && fs.handName ? ph(fs.handName) : '', foeId: fs && fs.persona ? fs.persona.id : '', foeName: fs ? ((fs.persona && fs.persona.short) || fs.name || '') : '', foeImg: fs && fs.persona ? fs.persona.img || '' : '', kind: D && D.loser === hero && D.kinds[0] ? D.kinds[0] : '' };
      s.reel = s.reel || { best: null, worst: null };
      if (net > 0 && (!s.reel.best || net > s.reel.best.net)) s.reel.best = rec;
      if (net < 0) { const sc = r => (-r.net / game.bb) * (r.showdown ? 1 : 0.3) * (r.kind === 'bad_beat' || r.kind === 'cooler' ? 3 : 1); if (!s.reel.worst || sc(rec) > sc(s.reel.worst)) s.reel.worst = rec; } }
    const rivalSeat = game.seats.find(x => x.id !== 0 && s.rivalId && x.persona && x.persona.id === s.rivalId);
    const rivalIn = !!rivalSeat && (rivalSeat.invested || 0) > 0 && !winnersHas(result, rivalSeat);
    const soundNow = Math.max(0, (ctx.soundPost !== undefined ? ctx.soundPost : (ctx.sound || 0)) - s.soundBase);
    for (const g of s.goals) {
      const def = POOL[g.id]; if (g.done || !def.step) continue;
      if (g.id === 'sound') { g.have = Math.min(g.need, soundNow); } else g.have = Math.min(g.need, g.have + (def.step(h, { rivalIn, soundNow }) || 0));
      if (g.have >= g.need) g.done = true;
    }
    // a headline for the end screen: the dramatic hands, not the routine ones
    if (D && D.kinds.length) {
      const k = D.kinds[0], who = x => (x ? (x.isHuman ? 'you' : (x.persona && x.persona.short) || x.name) : 'someone');
      const T = { bad_beat: () => (D.loser === hero ? `Bad beat: ${D.loseHand} lost to ${D.winHand}` : `${who(D.winner)} hit ${D.winHand} to beat ${who(D.loser)}'s ${D.loseHand}`), cooler: () => `Cooler: ${D.loseHand} against ${D.winHand}`,
        caught_bluff: () => `${who(D.bluffer)} was caught bluffing by ${who(D.caller)}`, hero_call: () => 'Your hero call with a weak hand was right', bluff_worked: () => 'Your bluff worked: everyone folded', bust: () => `${who(D.bust[0])} was knocked out` };
      if (T[k]) s.moments.push({ no: h.no, text: T[k](), net });
    }
    return h;
  }
  const winnersHas = (result, seat) => result.awards.some(a => a.seat === seat);
  function finish(s) {
    for (const g of s.goals) { const def = POOL[g.id]; if (def.end) { g.done = !!def.end(s); g.failed = !g.done; } else if (!g.done) g.failed = true; }
    return s.goals.filter(g => g.done).length;
  }
  const progress = s => `${s.played}/${s.total}`;
  const goalsDone = s => s.goals.filter(g => g.done).length;
  /** how the session was PLAYED, from the coach's graded decisions (money over 12 hands is mostly luck) */
  function playGrade(s) {
    let good = 0, bad = 0; const slips = {};
    for (const h of s.hands) { good += h.good || 0; bad += h.bad || 0; for (const x of (h.slips || [])) { const e = slips[x.t] || (slips[x.t] = { t: x.t, w: x.w, n: 0 }); e.n++; } }
    const graded = good + bad, ratio = graded ? good / graded : 0, top = Object.values(slips).sort((a, b) => b.n - a.n)[0] || null, x = s.net / s.bb;
    const label = graded < 3 ? null : bad === 0 ? 'Clean play' : ratio >= 0.85 ? 'Sharp play' : ratio >= 0.7 ? 'Solid play' : ratio >= 0.5 ? 'Mixed play' : 'Leaky play';
    const note = graded < 3 ? null : ratio >= 0.7 && x <= -8 ? 'You lost chips but played well. Twelve hands is far too few for the money to mean much, so keep making these decisions.'
      : ratio < 0.5 && x >= 8 ? 'You won chips, but several decisions cost you. The cards did the work this time.' : null;
    return { graded, good, bad, label, note, top };
  }
  function grade(s) { const x = s.net / s.bb; return x >= 40 ? 'Heater' : x >= 12 ? 'Solid win' : x > -4 ? 'Small swings' : x > -25 ? 'Rough patch' : 'Ouch'; }

  /* a little history so there is a reason to come back: stored on this device only */
  const KEY = 'pokermania.career.v1';
  function career() { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && typeof c.sessions === 'number') return c; } catch (e) { /* none yet */ } return { sessions: 0, goals: 0, bestBB: null, lastBB: null, wins: 0 }; }
  function record(s) { const c = career(); const bb = s.net / s.bb; c.sessions++; c.goals += goalsDone(s); c.lastBB = Math.round(bb * 10) / 10; if (c.bestBB === null || bb > c.bestBB) c.bestBB = Math.round(bb * 10) / 10; if (s.net > 0) c.wins++; try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* blocked */ } return c; }
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---- the highlight reel: best pot and worst beat as two cards, with the other player's winning or losing face ---- */
  const KIND = { bad_beat: 'Bad beat', cooler: 'Cooler' };
  const faceMood = (id, mood) => ((PM.avSheets || {})[id] || []).indexOf(mood) >= 0 ? mood : '';   // win/lose live in the character's sprite sheet; the image swaps in once the crop is ready
  function reelCard(r, best) {
    if (!r) return '';
    const na = t => String(t || '').replace(/^an? /, ''), who = r.foeName || 'the table', face = r.foeId && r.foeImg ? r.foeImg : '', fm = r.foeId ? faceMood(r.foeId, best ? 'lose' : 'win') : '';
    const line = best ? (r.showdown && r.mine ? `Your ${na(r.mine)} beat ${who}'s ${na(r.theirs) || 'hand'}.` : 'Everyone folded and you took it down.')
      : (r.showdown && r.mine ? `Your ${na(r.mine)} lost to ${who}'s ${na(r.theirs) || 'hand'}.` : `You let this one go and ${who} took the pot.`);
    return `<div class="rcard ${best ? 'best' : 'worst'}"><div class="rface">${face ? `<img src="${esc(face)}" alt="" draggable="false"${fm ? ` onload="this.onload=null;PM.avCrop&&PM.avCrop('${esc(r.foeId)}','${fm}',u=>{this.src=u})"` : ''}>` : `<span class="rtro">${best ? '🏆' : '💔'}</span>`}<em>${best ? 'Best pot' : (KIND[r.kind] || 'Worst beat')}</em></div>
      <div class="rbody"><b class="ramt ${best ? 'up' : 'dn'}">${r.net >= 0 ? '+' : '−'}${fmt(Math.abs(r.net))}</b><span class="rbb">Hand ${r.no} · ${Math.round(r.potBB)} bb pot</span><p>${esc(line)}</p></div></div>`;
  }
  const reelHtml = s => (s.reel && (s.reel.best || s.reel.worst) ? `<h4>Highlight reel</h4><div class="reel">${reelCard(s.reel.best, true)}${reelCard(s.reel.worst, false)}</div>` : '');
  function summaryHtml(s, extra) {
    extra = extra || {}; const done = goalsDone(s), best = s.hands.reduce((b, h) => (!b || h.net > b.net ? h : b), null), worst = s.hands.reduce((b, h) => (!b || h.net < b.net ? h : b), null);
    const played = s.hands.length, vp = s.hands.filter(h => !h.foldedPre).length, sdw = s.hands.filter(h => h.showdown && h.won).length, sd = s.hands.filter(h => h.showdown).length;
    const pg = playGrade(s), mom = s.moments.slice(0, 3).map(m => `<li><b>Hand ${m.no}.</b> ${esc(m.text)}</li>`).join('');
    return `<div class="sess-sum"><h2>${esc(pg.label || grade(s))} <em>♠</em></h2>${pg.label ? `<div class="ss-play"><b>${pg.good} of ${pg.graded}</b> decisions the coach calls sound</div>` : ''}
      <div class="ss-net ${s.net > 0 ? 'up' : s.net < 0 ? 'dn' : ''}"><b>${s.net >= 0 ? '+' : '−'}${fmt(Math.abs(s.net))}</b><span>${bbs(s.net, s.bb)} over ${played} hands</span></div>${pg.note ? `<p class="ss-note">${esc(pg.note)}</p>` : pg.label ? '<p class="mut">Chips swing a lot over a short session, so the play score matters more.</p>' : ''}
      ${reelHtml(s)}
      ${s.goals.length ? `<h4>Goals · ${done}/3</h4>` : ''}<ul class="ss-goals">${s.goals.map(g => `<li class="${g.done ? 'ok' : 'no'}"><span>${g.done ? '✓' : '✗'}</span> ${esc(POOL[g.id].text(s))}${g.need > 1 ? ` <i>(${g.have}/${g.need})</i>` : ''}</li>`).join('')}</ul>
      ${standingsHtml(extra.standings)}
      <h4>How it went</h4><ul class="ss-stats">${pg.top ? `<li><b>Work on next:</b> ${esc(pg.top.t)} ${esc(pg.top.w)}${pg.top.n > 1 ? ` <i>(${pg.top.n} times)</i>` : ''}</li>` : ''}<li>Played ${vp} of ${played} hands (folded ${played - vp} before the flop)</li>${vp <= 3 ? '<li>Folding this much is normal: a solid player folds about three hands in four before the flop.</li>' : ''}<li>Showdowns: won ${sdw} of ${sd}</li>${best && best.net > 0 ? `<li>Best hand: ${bbs(best.net, s.bb)} (hand ${best.no}${best.hand ? ', ' + esc(best.hand) : ''})</li>` : ''}${worst && worst.net < 0 ? `<li>Toughest hand: ${bbs(worst.net, s.bb)} (hand ${worst.no})</li>` : ''}${extra.rival ? `<li>Your rival: <b>${esc(extra.rival)}</b> hasn't forgotten you</li>` : ''}</ul>
      ${mom ? `<h4>Moments</h4><ul class="ss-mom">${mom}</ul>` : ''}${extra.career ? `<div class="mut ss-car">Sessions played: ${extra.career.sessions} · goals cleared: ${extra.career.goals} · best session: ${extra.career.bestBB > 0 ? '+' : ''}${extra.career.bestBB} bb</div>` : ''}</div>`;
  }

  /* ---------- standings: everyone who has sat at the table, ranked by net result, then by who lasted longest ---------- */
  const ST = { list: [] };
  function stUpdate(game, atStart) {
    const hn = game.handNo || 0, seen = new Set();
    for (const s of game.seats) {
      const key = s.isHuman ? 'hero' : s.remote ? 'friend:' + (s.rname || s.name) : (s.persona && s.persona.id); if (!key) continue; seen.add(key);
      let e = ST.list.find(x => x.key === key);
      if (!e) { e = { key, name: s.isHuman ? 'You' : s.remote ? (s.rname || s.name) : ((s.persona && s.persona.short) || s.name), img: s.isHuman ? '' : ((s.persona && s.persona.img) || ''), hero: !!s.isHuman, invested: s.stack, stack: s.stack, outAt: null }; ST.list.push(e); }
      if (atStart && s.stack > e.stack) { e.invested += s.stack - e.stack; e.outAt = null; }   // between hands chips only go up when someone rebuys; a pot won during a hand is not new money
      else if (s.stack > 0) e.outAt = null;
      e.stack = s.stack; if (s.stack <= 0 && e.outAt === null) e.outAt = hn;
    }
    for (const e of ST.list) if (!seen.has(e.key) && e.outAt === null) e.outAt = hn;   // replaced by a new player
  }
  const stReset = game => { ST.list = []; stUpdate(game, true); };
  function stRank() {
    const late = e => (e.outAt === null ? 1e9 : e.outAt);
    return ST.list.map(e => ({ key: e.key, name: e.name, img: e.img, hero: e.hero, stack: e.stack, net: e.stack - e.invested, outAt: e.outAt }))
      .sort((a, b) => (b.net - a.net) || (late(b) - late(a)) || (b.stack - a.stack) || (a.hero ? -1 : 0))
      .map((e, i) => Object.assign(e, { rank: i + 1 }));
  }
  const stDump = () => ST.list.map(e => Object.assign({}, e));
  function stLoad(a) {
    ST.list = []; if (!Array.isArray(a)) return;
    const n = (v, d) => (typeof v === 'number' && isFinite(v) && Math.abs(v) < 1e12 ? v : d), str = v => String(v == null ? '' : v).replace(/[<>&"'`]/g, '').slice(0, 40);
    for (const e of a.slice(0, 40)) if (e && typeof e === 'object' && typeof e.key === 'string') ST.list.push({ key: str(e.key), name: str(e.name), img: /^assets\/avatars\/[a-z0-9_]+\.jpg$/.test(e.img) ? e.img : '', hero: !!e.hero, invested: n(e.invested, 0), stack: n(e.stack, 0), outAt: e.outAt === null ? null : n(e.outAt, 0) });
  }
  const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 >= 11 && n % 100 <= 13) || n % 10 > 3 ? 0 : n % 10]);
  /** rows is stRank() with an `av` (avatar html) added by the caller */
  function standingsHtml(rows) {
    if (!rows || rows.length < 2) return '';
    return `<h4>Final standings</h4><ol class="rk">${rows.map(r => `<li class="${r.hero ? 'me ' : ''}p${r.rank <= 3 ? r.rank : 0}"><span class="rk-n">${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : ordinal(r.rank)}</span><span class="rk-av">${r.av || ''}</span><span class="rk-name">${esc(r.name)}<small>${r.stack <= 0 ? 'busted' : r.outAt !== null ? 'left the table' : fmt(r.stack)}</small></span><b class="${r.net > 0 ? 'up' : r.net < 0 ? 'dn' : ''}">${r.net >= 0 ? '+' : '−'}${fmt(Math.abs(r.net))}</b></li>`).join('')}</ol>`;
  }
  /** a saved session comes from storage or a file: rebuild it from known fields only */
  function cleanReel(r) {
    const str = v => String(v == null ? '' : v).replace(/[<>&"'`]/g, '').slice(0, 80), n = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : d);
    const one = q => (q && typeof q === 'object' ? { no: n(q.no, 0, 1e9, 0), net: n(q.net, -1e12, 1e12, 0), potBB: n(q.potBB, 0, 1e6, 0), showdown: !!q.showdown, mine: str(q.mine), theirs: str(q.theirs), foeId: /^[a-z0-9_]{0,24}$/.test(q.foeId || '') ? q.foeId || '' : '', foeName: str(q.foeName), foeImg: /^assets\/avatars\/[a-z0-9_]+\.jpg$/.test(q.foeImg || '') ? q.foeImg : '', kind: q.kind === 'bad_beat' || q.kind === 'cooler' ? q.kind : '' } : null);
    return { best: one(r && r.best), worst: one(r && r.worst) };
  }
  function clean(x) {
    if (!x || typeof x !== 'object' || x.v !== 1) return null; const n = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : d), str = v => String(v == null ? '' : v).replace(/[<>&"'`]/g, '').slice(0, 120);
    const goals = (Array.isArray(x.goals) ? x.goals : []).slice(0, 3).filter(g => g && (POOL[g.id] || OLD[g.id])).map(g => { const old = !POOL[g.id], id = old ? OLD[g.id] : g.id; return { id, need: POOL[id].need || 0, have: old ? 0 : n(g.have, 0, 99, 0), done: old ? false : !!g.done, failed: old ? false : !!g.failed }; });
    if (goals.length !== 3 || goals.map(g => POOL[g.id].slot).join() !== '0,1,2') return null;
    return { v: 1, total: TOTAL, played: n(x.played, 0, TOTAL, 0), startStack: n(x.startStack, 0, 1e12, 0), bb: n(x.bb, 1, 1e9, 2), net: n(x.net, -1e12, 1e12, 0), goals, rivalId: typeof x.rivalId === 'string' ? str(x.rivalId) : null, rivalName: x.rivalName ? str(x.rivalName) : null, soundBase: n(x.soundBase, 0, 1e6, 0),
      hands: (Array.isArray(x.hands) ? x.hands : []).slice(0, TOTAL).filter(h => h && typeof h === 'object').map(h => ({ no: n(h.no, 0, 1e9, 0), net: n(h.net, -1e12, 1e12, 0), won: !!h.won, showdown: !!h.showdown, potBB: n(h.potBB, 0, 1e6, 0), kinds: (Array.isArray(h.kinds) ? h.kinds : []).slice(0, 4).map(str), foldedPre: !!h.foldedPre, good: n(h.good, 0, 99, 0), bad: n(h.bad, 0, 99, 0), goodFolds: n(h.goodFolds, 0, 99, 0), slips: (Array.isArray(h.slips) ? h.slips : []).slice(0, 3).filter(z => z && typeof z === 'object').map(z => ({ t: str(z.t), w: str(z.w) })), limped: !!h.limped, raisedPre: !!h.raisedPre, hand: h.hand ? str(h.hand) : null })),
      reel: cleanReel(x.reel), moments: (Array.isArray(x.moments) ? x.moments : []).slice(0, 12).filter(m => m && typeof m === 'object').map(m => ({ no: n(m.no, 0, 1e9, 0), text: str(m.text), net: n(m.net, -1e12, 1e12, 0) })), over: false, intro: true };
  }
  PM.session = { playGrade, standings: { reset: stReset, update: stUpdate, rank: stRank, dump: stDump, load: stLoad, html: standingsHtml }, clean, TOTAL, POOL, start, onHandEnd, finish, progress, goalsDone, goalText, summaryHtml, grade, career, record };
})(typeof window !== 'undefined' ? window : globalThis);
