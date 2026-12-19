/* App controller: setup, session loop, human action bar, wiring of engine ↔ UI ↔ panel. */
(function (root) {
  'use strict';
  const PM = root.PM, UI = PM.UI, A = PM.AI, Pn = PM.panel, S = PM.sfx, G = PM.gfx;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const fmt = UI.fmt, R = PM.rng;
  const STAKES = [{ sb: 1, bb: 2, n: '$1 / $2' }, { sb: 2, bb: 5, n: '$2 / $5' }, { sb: 5, bb: 10, n: '$5 / $10' }, { sb: 25, bb: 50, n: '$25 / $50' }];
  const FIELDS = {
    mix: { n: 'Vegas low-stakes mix', d: 'Tourists, locals and a couple of grinders — the classic $1/$2 table.', w: { Fish: .55, Regular: .33, Nit: .07, Shark: .05 } },
    weak: { n: 'Soft game', d: 'Mostly recreational players. Practise value-betting and exploiting.', w: { Fish: .7, Regular: .25, Nit: .05, Shark: 0 } },
    regs: { n: 'Tough regulars', d: 'Solid, position-aware opponents. Few mistakes to exploit.', w: { Fish: .1, Regular: .7, Nit: 0, Shark: .2 } },
    sharks: { n: 'Shark tank', d: 'Pros who adapt to you and bluff the river. Bring your A-game.', w: { Fish: 0, Regular: .35, Nit: 0, Shark: .65 } },
    custom: { n: 'Pick my opponents', d: 'Choose every seat yourself.', w: null },
  };
  const DEF = { opps: 5, stakeIdx: 0, buyin: 100, field: 'mix', custom: [], coach: 'coach', speed: 'normal', fourColor: false, sound: true, hud: false, profiles: false, reveal: false, auto: true, foldSkip: false, foldReveal: false, queue: true, dealer: 'random', banter: false, theme: 'vegas', rake: 'off', straddle: 'off', runTwice: 'off', commentary: 'off', talk: 'basic', drills: false, session: 'free', showHand: true, handSecs: 0, fx: 'auto' };
  const SCENES = [['alley', 'Alley'], ['jungle', 'Jungle'], ['dive', 'Dive bar'], ['pirate', 'Pirate'], ['space', 'Space'], ['beach', 'Beach'], ['water', 'Water'], ['sky', 'Sky']], SCENE_IDS = SCENES.map(x => x[0]);   // themed table scenes (assets/gfx/tables)
  const THEMES = { vegas: ['Strip classic', 'Emerald green felt', '#12714a', '#0a4a2f', '#052a1a'], fremont: ['Fremont neon', 'Deep midnight blue', '#1c5a9a', '#0f3563', '#061a33'], noir: ['High-roller noir', 'Charcoal and smoke', '#4a4f57', '#292d33', '#101215'], wine: ['Velvet lounge', 'Burgundy', '#8a2a3d', '#561726', '#2a0a12'], royal: ['Royal salon', 'Deep amethyst', '#5d3392', '#3b1c63', '#1a0b31'], jade: ['Jade lounge', 'Teal jade', '#14796d', '#0b4d46', '#04262a'] };
  let tToasts = [], tourney = null, tPend = null;   // a live tournament (js/tourney.js) and what the last hand changed, applied once you've read the result
  const TKEY = 'pokermania.tourney.v1', CKEY = 'pokermania.cabinet.v1';
  let sess = null;   // the current 12-hand session, if any
  let cfg = Object.assign({}, DEF, load()), game = null, sid = 0, humanResolve = null, nextResolve = null, autoTimer = 0;
  function load() { try { return JSON.parse(localStorage.getItem('pokermania.v1') || '{}'); } catch (e) { return {}; } }
  function save() { try { localStorage.setItem('pokermania.v1', JSON.stringify(cfg)); } catch (e) { } }
  { const raw = load(); if (!raw.look2) { cfg.stackMode = 'off'; cfg.look2 = 1; save(); } }   // v3: the table shows stack numbers and depth rings instead of loose chip piles (Settings > Chip stacks brings the piles back)
  { const raw = load(); if (!raw.quiet) { cfg.banter = false; cfg.commentary = 'off'; cfg.quiet = 1; save(); } }   // v2: table chatter and dealer commentary start switched off (they can be turned back on in Settings)
  const Abort = PM.Abort;
  let skipping = false;   // 'Skip to next hand' after you fold: the rest of the hand plays out instantly
  const speedMul = () => ({ slow: 1.5, normal: 1, fast: 0.45, turbo: 0.02 }[cfg.speed] || 1);

  /* beginner-friendly decision feedback: a readable card that stays 12s; tap it to dismiss */
  const critShown = new Set();   // each kind of after-the-fact pop-up ("That was a limp." and so on) appears once per session, then stays quiet; the session critique still counts them all
  function critique(head, why) {
    if (UI.revealActive && UI.revealActive()) { UI.onRevealGone(() => critique(head, why)); return; }   // never on top of the winning hand
    if (document.querySelector('#modal:not(.hidden)')) { setTimeout(() => critique(head, why), 1500); return; }   // never over an open sheet
    if (critShown.has(head)) return; critShown.add(head);
    let c = $('#critique'); if (!c) { c = document.createElement('div'); c.id = 'critique'; c.onclick = () => c.classList.remove('on'); document.body.appendChild(c); }
    c.innerHTML = `<b>${head}</b><span>${why}</span><i>tap to dismiss</i>`; c.classList.add('on'); clearTimeout(critique.t); critique.t = setTimeout(() => c.classList.remove('on'), 9000);
  }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); }

  /* ---------- opponent selection ---------- */
  function pickRoster(n, field, custom, exclude) {
    const ids = A.ROSTER.map(p => p.id).filter(id => !(exclude || []).includes(id));
    if (field === 'custom') { const out = []; for (let i = 0; i < n; i++) out.push(custom[i] && A.byId[custom[i]] ? custom[i] : null); return out.map(id => id || ids.splice(R.randInt(ids.length), 1)[0]); }
    const w = FIELDS[field].w, out = [];
    for (let i = 0; i < n; i++) {
      const pool = ids.filter(id => !out.includes(id)); const weights = pool.map(id => { const t = A.byId[id].tier; const tier = t === 'Nit' ? 'Nit' : t; return ((w[tier] || 0.02) + 0.01) * (tier === 'Fish' && A.byId[id].aggr > 0.7 ? 0.5 : 1); });
      let r = R.rand() * weights.reduce((a, b) => a + b, 0), k = 0; while (k < pool.length - 1 && (r -= weights[k]) > 0) k++; out.push(pool[k]);
    }
    return out;
  }
  const stackFor = (bb, rebuy) => cfg.session === '12' && rebuy ? bb * cfg.buyin : Math.round(bb * (40 + Math.min(160, Math.abs(R.rand() + R.rand() + R.rand() - 1.5) * 90 + 55)) / 1);

  /* ---------- run it twice: bots agree ~65% of the time; you get asked when you're in the hand ---------- */
  let rtCancel = null;
  async function askRunTwice(my, live) {
    if (live.some(s => s.remote)) return false;   // a friend cannot be asked yet, and nobody decides for them: no run-it-twice at a shared table
    const bots = live.filter(s => !s.isHuman); const refuser = bots.find(s => R.rand() > 0.65 + (s.persona ? (s.persona.station || 0) * 0.2 : 0));
    const hero = live.find(s => s.isHuman);
    if (!hero) return !refuser;
    if (refuser) { UI.say(`${refuser.name} declines to run it twice`, 2400); await UI.sleep(1300); return false; }
    return new Promise(res => {
      openModal(`<h2>Run it twice? <em>♠</em></h2><p class="lead">Everyone is all-in. The remaining board cards can be dealt <b>twice</b>, with each run winning half the pot. Same average result, smaller swings.</p>
        <button class="go" id="rt2y">Run it twice</button><button class="small-btn" style="width:100%;margin-top:10px" id="rt2n">Once is enough</button>`);
      let done = false, tm = 0; const fin = v => { if (done) return; done = true; clearTimeout(tm); rtCancel = null; if (my === sid) closeModal(); res(v); };
      rtCancel = () => fin(false); $('#rt2y').onclick = () => fin(true); $('#rt2n').onclick = () => fin(false); tm = setTimeout(() => fin(false), 15000);
    });
  }

  /* ---------- save / resume (browser storage + file export) ---------- */
  const SAVE_KEY = 'pokermania.save.v1';
  function snapshot() {
    if (!game || game.tn) return null; const P = PM.panel.state;
    return { v: 1, t: Date.now(), cfg: Object.assign({}, cfg), dealer: game.dealer && game.dealer.id, handNo: game.handNo, button: game.button, sb: game.sb, bb: game.bb,
      seats: game.seats.map(s => ({ name: s.name, isHuman: !!s.isHuman, pid: s.persona ? s.persona.id : null, face: s.face || null, stack: s.stack, stack0: s.stack0 || null, stats: s.stats, ai: s.ai || null, handsPlayed: s.handsPlayed || 0 })),
      sess: sess && !sess.over ? sess : null, standings: PM.session.standings.dump(), panel: { hist: P.hist.slice(0, 40), bank: P.bank.slice(-600), decisions: P.decisions.slice(-60), leakAgg: P.leakAgg || {}, audit: P.audit } };
  }
  function saveNow() { if (tourney) return; try { const s = snapshot(); if (s) localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked: ignore */ } }
  /* a save must be well-formed before it touches the game: right shapes, sane numbers, plain-text history (it is rendered into the page) */
  function cleanSave(d) {
    const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;
    if (!d || d.v !== 1 || !Array.isArray(d.seats) || d.seats.length < 2 || d.seats.length > 10) return null;
    if (!num(d.sb, 1, 1e5) || !num(d.bb, 1, 1e5) || !num(d.handNo, 0, 1e9) || !Number.isInteger(d.button) || d.button < 0 || d.button >= d.seats.length) return null;
    if (!d.seats[0] || !d.seats[0].isHuman) return null;
    for (const s of d.seats) { if (s && num(s.stack, 0, 1e6)) s.stack = Math.round(s.stack); if (!s || !num(s.stack, 0, 1e6) || (!s.isHuman && !(typeof s.pid === 'string' && Object.prototype.hasOwnProperty.call(A.byId, s.pid)))) return null; s.name = s.isHuman ? 'You' : A.byId[s.pid].name; }   // names always come from the roster, never from the file
    const p = d.panel = d.panel && typeof d.panel === 'object' ? d.panel : {}, arr = (a, n) => (Array.isArray(a) ? a : []).slice(0, n), S = v => String(v == null ? '' : v).replace(/[<>&"'`]/g, '').slice(0, 120), N = v => (typeof v === 'number' && isFinite(v) ? v : 0), C = a => arr(a, 7).filter(v => Number.isInteger(v) && v >= 0 && v < 52);
    p.hist = arr(p.hist, 60).filter(x => x && typeof x === 'object').map(x => ({ vp: !!x.vp, allIn: !!x.allIn, eq: typeof x.eq === 'number' && isFinite(x.eq) ? x.eq : null, no: N(x.no), fl: x.fl && typeof x.fl === 'object' ? x.fl : {}, mine: C(x.mine), board: C(x.board), net: N(x.net), winners: S(x.winners), hand: x.hand ? S(x.hand) : '', folded: !!x.folded, showdown: !!x.showdown, pot: N(x.pot) }));
    p.bank = arr(p.bank, 600); p.decisions = arr(p.decisions, 60).filter(x => x && typeof x === 'object').map(x => ({ hand: N(x.hand), street: ['preflop', 'flop', 'turn', 'river'].includes(x.street) ? x.street : 'preflop', bad: !!x.bad, head: S(x.head), why: S(x.why), text: S(x.text) }));
    if (!p.leakAgg || typeof p.leakAgg !== 'object') p.leakAgg = {};
    // settings that come out of a file: only known keys, plain values (they end up in classes, lookups and loops)
    { const c0 = d.cfg && typeof d.cfg === 'object' ? d.cfg : {}, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k); d.cfg = {};
      Object.keys(DEF).concat(['stackMode', 'showWin', 'haptics', 'chimeHint', 'stacks']).forEach(k => { const v = c0[k], t = k in DEF ? DEF[k] : v;
        if (k === 'custom') { if (Array.isArray(v)) d.cfg.custom = v.slice(0, 10).filter(x => typeof x === 'string' && own(A.byId, x)); }
        else if (typeof v === typeof t && v !== null && !Array.isArray(v) && (typeof v !== 'number' || (isFinite(v) && Math.abs(v) <= 1000)) && (typeof v !== 'string' || /^[\w .+-]{0,30}$/.test(v))) d.cfg[k] = v; });
      { const E = { speed: ['slow', 'normal', 'fast', 'turbo'], session: ['free', '12'], rake: ['off', 'light', 'vegas'], straddle: ['off', 'sometimes'], runTwice: ['off', 'ask'], talk: ['basic', 'full'], commentary: ['text', 'voice', 'off'], coach: ['coach', 'odds', 'blind'], fx: ['auto', 'full', 'lite', 'off'], tableStyle: ['classic', 'hs'].concat(SCENE_IDS), faceoff: ['hero', 'always', 'off'] }, c = d.cfg;
        Object.keys(E).forEach(k => { if (k in c && !E[k].includes(c[k])) delete c[k]; });
        if ('field' in c && !own(FIELDS, c.field)) delete c.field; if ('theme' in c && !own(THEMES, c.theme)) delete c.theme;
        if ('opps' in c && !(Number.isInteger(c.opps) && c.opps >= 1 && c.opps <= 9)) delete c.opps;
        if ('stakeIdx' in c && !(Number.isInteger(c.stakeIdx) && c.stakeIdx >= 0 && c.stakeIdx < STAKES.length)) delete c.stakeIdx; }
      d.dealer = typeof d.dealer === 'string' && own(PM.dealers.byId, d.dealer) ? d.dealer : null;
      d.seats.forEach(s => { s.face = typeof s.face === 'string' && own(A.byId, s.face) ? s.face : s.pid || null; }); }
    { const a = p.audit, ok = (v, n) => Array.isArray(v) && v.length === n && v.every(x => typeof x === 'number' && isFinite(x) && x >= 0 && x <= 1e9); p.audit = a && typeof a === 'object' && ok(a.rank, 13) && ok(a.suit, 4) && num(a.n, 0, 1e9) ? { rank: a.rank.slice(), suit: a.suit.slice(), n: a.n } : undefined; } d.sess = PM.session.clean(d.sess); return d;
  }
  function readSave() { try { const r = localStorage.getItem(SAVE_KEY); return r ? cleanSave(JSON.parse(r)) : null; } catch (e) { return null; } }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } }
  function describeSave(d) { const h = d.seats[0]; return `Hand #${d.handNo} · ${d.seats.length - 1} opponents · stack ${fmt(h.stack)} · ${new Date(d.t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`; }
  function resumeSession(d) {
    tourney = null; sid++; critShown.clear(); if (PM.handlog) PM.handlog.markSession(); const my = sid; cancelWaits(); document.body.dataset.s = my;
    Object.assign(cfg, d.cfg); save();
    const seats = d.seats.map(s => s.isHuman ? { name: 'You', isHuman: true, stack: s.stack } : { name: (A.byId[s.pid] || A.ROSTER[0]).name, persona: A.byId[s.pid] || A.ROSTER[0], stack: s.stack, face: A.byId[s.face] ? s.face : s.pid });
    PM.sfx.set(cfg.sound); G.state.fourColor = cfg.fourColor; G.clearCache();
    game = new PM.Game({ sb: d.sb, bb: d.bb, seats, button: d.button, hooks: { event: (t, e) => onEvent(my, t, e), act: (s, info) => onAct(my, s, info), runTwice: (live) => askRunTwice(my, live) } });
    game.handNo = d.handNo; game.dealer = PM.dealers.byId[d.dealer] || PM.dealers.random(); if (PM.pnet) PM.pnet.onNewGame();
    game.seats.forEach((s, i) => { const o = d.seats[i]; s.stats = Object.assign(s.stats, o.stats); s.handsPlayed = o.handsPlayed; if (o.ai) s.ai = o.ai; if (o.stack0) s.stack0 = o.stack0; });
    PM.game = game; applyLive(); PM.commentary.setDealer(game.dealer); UI.init(game); Pn.init(game); Pn.setLevel(cfg.coach);
    PM.session.standings.load(d.standings); PM.session.standings.update(game, true);
    sess = d.sess ? Object.assign(d.sess, { intro: true }) : null; setSessBar(); startTalk(false);
    const P = PM.panel.state, p = d.panel || {}; P.hist = p.hist || []; P.bank = p.bank || []; P.decisions = p.decisions || []; P.leakAgg = p.leakAgg || {}; if (p.audit) P.audit = p.audit;
    const st = STAKES[cfg.stakeIdx] || STAKES[0]; $('#pBlinds').textContent = `${st.n} NLH · ${game.seats.length}-handed`; updatePills();
    $('#actionBar').classList.add('hidden'); $('#nextBar').classList.add('hidden');
    Pn.renderLog && Pn.renderLog(); toast('Resumed at hand #' + (d.handNo + 1)); loop(my);
  }
  function exportSave() { const s = snapshot() || readSave(); if (!s) { toast('Nothing to save yet — play a hand first'); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' })); a.download = 'pokermania-save.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  function importSave(file) { const r = new FileReader(); r.onload = () => { try { const d = cleanSave(JSON.parse(r.result)); if (!d) throw 0; localStorage.setItem(SAVE_KEY, JSON.stringify(d)); closeModal(); resumeSession(d); } catch (e) { toast('That file is not a valid PokerMania save'); } }; r.readAsText(file); }

  /* ---------- session ---------- */
  /* read every checkbox in the settings sheet into a draft (shared by Apply and Start over so they can't disagree) */
  function readChecks(d) { const v = (id, def) => { const e = $(id); return e ? e.checked : def; }; d.fourColor = v('#cFour', d.fourColor); d.auto = v('#cAuto', d.auto); d.foldSkip = v('#cFoldSkip', d.foldSkip); d.queue = v('#cQueue', d.queue); d.foldReveal = v('#cFoldRev', d.foldReveal); d.banter = v('#cBanter', d.banter); d.hud = v('#cHud', d.hud); d.profiles = v('#cProf', d.profiles); d.reveal = v('#cRev', d.reveal); d.showWin = v('#cShowWin', d.showWin); d.showHand = v('#cShowHand', d.showHand); { const hs = $('#hSecs'); if (hs) d.handSecs = +hs.value >= 35 ? 0 : +hs.value; } d.haptics = v('#cHaptic', d.haptics); d.chimeHint = v('#cChime', d.chimeHint); d.stacks = (d.stackMode || 'auto') !== 'off'; return d; }
  /* a 12-hand session gets a fresh look every time: one of the six rooms or the high-stakes table, never the same one twice running */
  function randomLook() {
    const looks = Object.keys(THEMES).map(t => ({ theme: t, tableStyle: 'classic' })).concat([{ theme: cfg.theme, tableStyle: 'hs' }], SCENE_IDS.map(k => ({ theme: cfg.theme, tableStyle: k })));
    const key = l => (l.tableStyle !== 'classic' ? l.tableStyle : l.theme), cur = cfg.tableStyle !== 'classic' ? cfg.tableStyle : cfg.theme, pool = looks.filter(l => key(l) !== cur);
    Object.assign(cfg, pool[R.randInt(pool.length)]);
  }
  const fxLevel = v => (v === false || v === 'false' || v === 'off' ? 'off' : v === 'full' || v === 'lite' ? v : 'auto');   // older saves stored true/false
  function startOver(d) { if (d) { readChecks(d); Object.assign(cfg, d); } save(); clearSave(); closeModal(); newSession(); }
  function newSession(keepT) {
    if (!keepT) tourney = null; sid++; critShown.clear(); const my = sid; cancelWaits(); document.body.dataset.s = my;
    const tn = tourney, tb = tn ? PM.tourney.blinds(tn) : null, st = tn ? { sb: tb[0], bb: tb[1], n: 'Tournament' } : STAKES[cfg.stakeIdx], n = tn ? 5 : cfg.opps;
    const ids = tn ? [] : pickRoster(n, cfg.field, cfg.custom); const seats = [{ name: 'You', isHuman: true, stack: tn ? tn.players[0].chips : st.bb * cfg.buyin }];
    const even = cfg.session === '12';   // 12-hand sessions: everyone starts level
    ids.forEach(id => { const P = A.byId[id]; seats.push({ name: P.name, persona: P, stack: even ? st.bb * cfg.buyin : stackFor(st.bb), face: id }); });
    if (tn) for (let i = 1; i < 6; i++) seats.push(tSeat(tn, i));
    PM.sfx.set(cfg.sound); G.state.fourColor = cfg.fourColor; G.clearCache();
    game = new PM.Game({ sb: st.sb, bb: st.bb, seats, button: seats.length - 1, hooks: { event: (t, d) => onEvent(my, t, d), act: (s, info) => onAct(my, s, info), runTwice: (live) => askRunTwice(my, live) } });
    game.dealer = cfg.dealer === 'random' || !PM.dealers.byId[cfg.dealer] ? PM.dealers.random() : PM.dealers.byId[cfg.dealer];
    { const tl = tn && tLookFor(tn); if (tl && tl.dl && PM.dealers.byId[tl.dl]) game.dealer = PM.dealers.byId[tl.dl]; }
    game.seats[0].stack0 = game.seats[0].stack; PM.game = game; if (PM.pnet) PM.pnet.onNewGame();
    applyLive(); PM.commentary.setDealer(game.dealer); UI.init(game); Pn.init(game); Pn.setLevel(cfg.coach);
    PM.session.standings.reset(game);
    sess = !tn && cfg.session === '12' ? PM.session.start(game, { coach: cfg.coach === 'coach', soundBase: 0 }) : null; setSessBar(); startTalk(true);
    game.tn = !!tn; if (tn) tSync(); if (!tn) rememberLast(); $('#pBlinds').textContent = tn ? tLabel() : `${st.n} NLH · ${n + 1}-handed`; updatePills();
    $('#actionBar').classList.add('hidden'); $('#nextBar').classList.add('hidden');
    loop(my);
  }
  /* play together: the guest's screen is the real table, driven by a copy of the host's game (see js/pnet.js) */
  let gLook = null, gActive = false, gDirty = false, gSess = null;   // while sitting at a friend's table: the host's dealer, felt and room
  function guestLook(l) {
    if (!l) return; const same = gLook && gLook.th === l.th && gLook.ts === l.ts && gLook.dl === l.dl; if (same) return; gLook = l;
    if (!gActive) return;
    if (game && l.dl && PM.dealers.byId[l.dl] && (!game.dealer || game.dealer.id !== l.dl)) { game.dealer = PM.dealers.byId[l.dl]; PM.commentary.setDealer(game.dealer); }
    applyLive(); if (game) { UI.setDealer(game.dealer); if (game.street === 'idle') UI.init(game); else gDirty = true; }   // never rebuild the felt in the middle of a hand
  }
  function guestTable(gg, dealerId) {
    gActive = true; if (gLook && gLook.dl) dealerId = gLook.dl;
    tourney = null; sid++; critShown.clear(); const my = sid; cancelWaits(); document.body.dataset.s = my; game = gg; sess = null; skipping = false; if (!gSess || gSess.bb !== gg.bb) gSess = { v: 1, total: 12, played: 0, startStack: gg.seats[0].stack, bb: gg.bb, net: 0, hands: [], goals: [], moments: [], reel: { best: null, worst: null }, rivalId: null, soundBase: 0 };
    PM.sfx.set(cfg.sound); G.state.fourColor = cfg.fourColor; G.clearCache();
    game.dealer = PM.dealers.byId[dealerId] && dealerId !== 'random' ? PM.dealers.byId[dealerId] : PM.dealers.random(); game.seats[0].stack0 = game.seats[0].stack; PM.game = game;
    applyLive(); PM.commentary.setDealer(game.dealer); UI.init(game); Pn.init(game); Pn.setLevel(cfg.coach); PM.session.standings.reset(game); setSessBar(); startTalk(true);
    $('#pBlinds').textContent = `$${game.sb}/$${game.bb} NLH · ${game.seats.length}-handed · together`; updatePills(); $('#actionBar').classList.add('hidden'); $('#nextBar').classList.add('hidden'); $('#modal').classList.add('hidden');
    return { event: (t, d) => onEvent(my, t, d).catch(e => { if (!(e instanceof Abort)) console.error(e); }), act: info => humanAct(my, info), refresh: () => { gDirty = false; UI.init(game); } };
  }
  function applyLive() {
    UI.cfg.speed = speedMul(); const tl = !(gActive && gLook) && tourney ? tLookFor(tourney) : null, lkTheme = gActive && gLook ? gLook.th : tl ? tl.th : cfg.theme, lkStyle = gActive && gLook ? gLook.ts : tl ? tl.ts : cfg.tableStyle; document.body.dataset.table = lkStyle === 'hs' || SCENE_IDS.includes(lkStyle) ? lkStyle : ''; UI.cfg.reveal = cfg.reveal; UI.cfg.foldReveal = !!cfg.foldReveal; if (PM.commentary) PM.commentary.basic = cfg.talk !== 'full'; UI.cfg.faceoff = cfg.faceoff || 'hero'; UI.cfg.showWin = String(cfg.showWin) !== 'false'; UI.cfg.showHand = String(cfg.showHand) !== 'false'; UI.cfg.fx = fxLevel(cfg.fx) !== 'off'; PM.fx && PM.fx.setLevel(fxLevel(cfg.fx)); UI.cfg.handSecs = Math.max(0, Math.min(30, +cfg.handSecs || 0)); UI.cfg.haptics = String(cfg.haptics) !== 'false'; UI.cfg.voiceMute = String(cfg.voiceMute) === 'true'; { const vb = document.getElementById('bVoice'); if (vb) { vb.hidden = cfg.commentary !== 'voice'; vb.classList.toggle('off', UI.cfg.voiceMute); vb.title = 'Dealer voice: ' + (UI.cfg.voiceMute ? 'muted' : 'on'); } if (UI.cfg.voiceMute && PM.voice) PM.voice.stop(); } { const mode = cfg.stackMode || (String(cfg.stacks) === 'false' ? 'off' : 'auto'), on = mode !== 'off'; if (UI.cfg.stacks !== on || UI.cfg.stackMode !== mode) { UI.cfg.stacks = on; UI.cfg.stackMode = mode; if (game) { UI.layout && UI.layout(); game.seats.forEach(sx => { const rw = null; UI.refreshSeat && UI.refreshSeat(sx); }); } } } UI.cfg.hud = cfg.hud; UI.cfg.profiles = cfg.profiles; UI.cfg.commentary = cfg.commentary; { const dt = document.getElementById('drTab'); if (dt) { const on = String(cfg.drills) === 'true'; dt.hidden = !on; if (!on && dt.classList.contains('on')) document.querySelector('.tabs button[data-t=odds]').click(); } } if (cfg.commentary !== 'voice') PM.commentary.stop(); if (game) PM.commentary.setDealer(game.dealer); if (PM.voice) PM.voice.want(cfg.commentary === 'voice' && !UI.cfg.voiceMute, game && game.dealer && game.dealer.id);
    if (game && tourney) { game.opts.rake = null; game.opts.straddle = 0; game.opts.runTwice = false; }
    else if (game) { const bb = game.bb; game.opts.rake = cfg.rake === 'light' ? { pct: 0.05, cap: Math.max(3, Math.round(bb * 1.5)) } : cfg.rake === 'vegas' ? { pct: 0.10, cap: Math.max(5, Math.round(bb * 2.5)) } : null;
      game.opts.straddle = cfg.straddle === 'sometimes' ? 0.18 : 0; game.opts.runTwice = cfg.runTwice === 'ask'; }
    { const t = THEMES[lkTheme] || THEMES.vegas, r = document.documentElement.style; r.setProperty('--felt1', t[2]); r.setProperty('--felt2', t[3]); r.setProperty('--felt3', t[4]); document.body.dataset.room = THEMES[lkTheme] ? lkTheme : 'vegas'; } PM.fx && PM.fx.theme(lkStyle === 'hs' ? 'hs' : (THEMES[lkTheme] ? lkTheme : 'vegas'));
    setBanterBtn(); PM.sfx.set(cfg.sound); $('#bSound').textContent = cfg.sound ? '🔊' : '🔇';
    if (G.state.fourColor !== cfg.fourColor) { G.state.fourColor = cfg.fourColor; G.clearCache(); document.querySelectorAll('#table .card[data-c]').forEach(c => { if (c.dataset.c !== '' && +c.dataset.c >= 0 && c.querySelector('.front').innerHTML) G.setCard(c, +c.dataset.c); }); }   // cards already on the felt switch too
    Pn.setLevel && Pn.setLevel(cfg.coach); if (game) { game.seats.forEach(UI.refreshSeat); }
  }
  function updatePills() { if (!game) return; const h = game.seats[0]; $('#pHand').textContent = 'Hand #' + game.handNo; $('#pStack').textContent = fmt(h.stack + (game.pot && !h.out ? 0 : 0)); }

  async function loop(my) {
    try {
      while (my === sid) {
        const h = game.seats[0];
        if (!tourney && (h.stack <= 0 || (PM.pnet && PM.pnet.role === 'host' && h.stack < game.bb))) { await heroBust(my); if (my !== sid) return; }
        if (game.seats.filter(s => s.stack > 0).length < 2) { toast('Table is empty — seating new players'); }
        if (!game._gated) { game._gated = true; if (PM.pnet && PM.pnet.gate) { await PM.pnet.gate(); if (my !== sid) return; } }   // friends in the lobby: the first hand waits for the host
        if (sess && !sess.intro) { sess.intro = true; await goalsSheet(my, true); if (my !== sid) return; }
        if (PM.pnet && PM.pnet.beforeHand(game)) UI.init(game);
        const res = await game.playHand(); if (my !== sid) return;
        if (res && PM.handlog) PM.handlog.endHand(Pn.state.decisions.filter(d => d.hand === game.handNo));
        if (sess && res && !sess.over) { sess.live = false; PM.session.onHandEnd(sess, game, res, { decs: Pn.state.decisions.filter(d => d.hand === game.handNo), D: PM.talk.drama(), sound: Pn.state.decisions.filter(d => !d.bad).length, soundPost: Pn.state.decisions.filter(d => !d.bad && d.street !== 'preflop').length }); setSessBar(); }
        PM.session.standings.update(game);
        updatePills(); Pn.renderStats();
        saveNow(); if (tourney) tAfterHand();   // (even when nobody could be dealt in: the field still has to be refilled)
        await waitNext(my); if (my !== sid) return;
        if (tourney) { if (await tApply(my)) return; if (my !== sid) return; }
        else if (reseat()) {   // broke bots
          const swaps = lastSwaps; lastSwaps = [];
          if (swaps.length && UI.seatLeave && !skipping) await UI.seatLeave(swaps); if (my !== sid) return;
          UI.init(game); saveNow(); if (swaps.length && UI.seatArrive && !skipping) UI.seatArrive(swaps);
        }   //  rebuy or get replaced only after you've had time to read the result
        if (sess && !sess.over && sess.played < sess.total && !game.seats.some(x => !x.isHuman && !x.remote && !x.sittingOut)) { sess.total = sess.played; toast('Everyone else is out'); }   // heads-up with nobody left: the session ends here
        if (sess && !sess.over && sess.played >= sess.total) { await endSession(my); if (my !== sid) return; }
      }
    } catch (e) { if (!(e instanceof Abort)) { console.error(e); toast('Error: ' + e.message); } }
  }
  /* ---------- 12-hand sessions ---------- */
  function setSessBar() {
    const b = $('#sessBar'); if (!b) return;
    if (tourney) { const T = tourney, n = PM.tourney.aliveCount(T), bl = PM.tourney.blinds(T), mm = Math.round(T.players[0].chips / (bl[0] + bl[1] + PM.tourney.anteFor(T.level))); b.classList.remove('hidden'); document.body.classList.add('sess'); b.innerHTML = `<b>L${T.level + 1}</b> <span>${bl[0]}/${bl[1]}</span><span>${n} left</span><span class="sg" style="${mm < 6 ? 'color:#ff8a7a' : mm < 10 ? 'color:#ffc36a' : ''}">M${mm} · ${PM.tourney.ord(PM.tourney.rankOf(T, 0))} ▸</span>`; b.onclick = () => PM.tourneyUI.standings(tourney); return; }
    if (!sess || sess.over) { b.classList.add('hidden'); document.body.classList.remove('sess'); return; }
    const done = PM.session.goalsDone(sess); b.classList.remove('hidden'); document.body.classList.add('sess');
    b.innerHTML = `<b>Session</b> <span>${Math.min(sess.total, sess.played + (sess.live ? 1 : 0))}/${sess.total}</span><i class="sdots">${sess.goals.map(g => `<u class="${g.done ? 'on' : ''}"></u>`).join('')}</i><span class="sg">Goals ${done}/3 ▸</span>`;
    b.onclick = () => goalsSheet(sid, false);
  }
  function goalsSheet(my, first) {
    return new Promise(res => {
      if (!sess) return res();
      const li = sess.goals.map(g => `<li class="${g.done ? 'ok' : ''}"><span>${g.done ? '✓' : '○'}</span> ${PM.session.goalText(sess, g).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</li>`).join('');
      openModal(`<h2>${first ? 'Your 12 hands' : 'Session goals'} <em>♠</em></h2><p class="lead">${first ? `Twelve hands, three goals, then a summary of how it went. Play your own game${sess.rivalName ? ` and keep an eye on <b>${sess.rivalName.replace(/</g, '&lt;')}</b>, who looks like trouble` : ''}.` : `Hand ${sess.played} of ${sess.total} · ${fmt(Math.abs(sess.net))} ${sess.net >= 0 ? 'up' : 'down'}`}</p><ul class="ss-goals big">${li}</ul>
        <button class="go" id="gsGo">${first ? 'DEAL ME IN' : 'Back to the table'}</button>`, !first);
      $('#gsGo').onclick = () => { closeModal(); res(); };
      if (!first) { const mo = new MutationObserver(() => { if ($('#modal').classList.contains('hidden')) { mo.disconnect(); res(); } }); mo.observe($('#modal'), { attributes: true, attributeFilter: ['class'] }); }
      else if (PM.talk) PM.talk.sessionStart('12');
    });
  }
  function standRows() {
    return PM.session.standings.rank().map(r => Object.assign(r, { av: r.img ? `<img src="${r.img}" alt="" draggable="false">` : PM.me.img() ? `<img src="${PM.me.img()}" alt="" draggable="false">` : G.avatar({ skin: '#e2b48c', hair: 'short', hc: '#2b1d12', acc: 'none', shirt: '#e6c36a' }, 'rk') }));
  }
  function endSession(my) {
    return new Promise(res => {
      if (PM.pnet && PM.pnet.sessionEnd) { try { PM.pnet.sessionEnd(PM.session.standings.rank()); } catch (e) { console.error(e); } }
      PM.session.finish(sess); const car = PM.session.record(sess); sess.over = true; setSessBar(); saveNow();
      const rv = A.nemesis(game); if (PM.talk) PM.talk.sessionEnd(sess.net > 0, PM.session.goalsDone(sess));
      const dl = PM.talk && PM.talk.dealer(sess.net > 0 ? 'session_end_win' : 'session_end_lose', (() => { let run = 0; for (let i = sess.hands.length - 1; i >= 0 && (sess.net > 0 ? sess.hands[i].net > 0 : sess.hands[i].net < 0); i--) run++; return run >= 2 ? { streak: String(run) } : {}; })());
      openModal(PM.session.summaryHtml(sess, { standings: standRows(), rival: rv && (rv.persona && rv.persona.short || rv.name), career: car }) + (dl ? `<p class="ss-dealer">“${dl.replace(/</g, '&lt;')}” <i>— ${game.dealer.name}</i></p>` : '') +
        (String(cfg.drills) === 'true' ? '' : `<p class="mut ss-hint">Want a quick no-pressure warm-up between sessions? <a href="#" id="ssDrills">Turn on the Drills tab</a> (it stays off until you do).</p>`) + `<button class="go" id="ssAgain">Play another 12</button><button class="small-btn" style="width:100%;margin-top:8px" id="ssKeep">Keep playing here</button><button class="small-btn" style="width:100%;margin-top:8px" id="ssLog">Export play log for AI review…</button><button class="small-btn" style="width:100%;margin-top:8px" id="ssLeave">Change table…</button>`);
      { const lg = $('#ssLog'); if (lg) lg.onclick = () => exportLog('session'); }
      const dr = $('#ssDrills'); if (dr) dr.onclick = e => { e.preventDefault(); cfg.drills = true; save(); applyLive(); dr.parentNode.textContent = 'Drills tab is on — find it in the Coach panel.'; };
      $('#ssAgain').onclick = () => { cfg.session = '12'; randomLook(); save(); closeModal(); newSession(); };
      $('#ssKeep').onclick = () => { sess = null; setSessBar(); closeModal(); res(); };
      $('#ssLeave').onclick = () => { closeModal(); openSetup(false); const mo = new MutationObserver(() => { if ($('#modal').classList.contains('hidden')) { mo.disconnect(); sess = null; setSessBar(); if (my === sid) res(); } }); mo.observe($('#modal'), { attributes: true, attributeFilter: ['class'] }); };
    });
  }
  /* a friend at the host's table gets the same end-of-session screen: their own result and play grade, plus the table's standings */
  function guestSummary(rows) {
    if (!gActive || !gSess || !gSess.hands.length || !Array.isArray(rows)) return;
    const n = v => (typeof v === 'number' && isFinite(v) && Math.abs(v) < 1e12 ? v : 0), t = v => String(v == null ? '' : v).replace(/[<>&"'`]/g, '').slice(0, 40);
    const rk = rows.slice(0, 12).map(r => { const img = /^assets\/avatars\/[a-z0-9_]+\.jpg$/.test(r && r.img) ? r.img : '';
      return { name: r.me ? 'You' : t(r.name), hero: !!r.me, rank: n(r.rank), stack: n(r.stack), net: n(r.net), outAt: r.outAt == null ? null : n(r.outAt), av: img ? `<img src="${img}" alt="" draggable="false">` : G.avatar({ skin: '#e2b48c', hair: 'short', hc: '#2b1d12', acc: 'none', shirt: '#e6c36a' }, 'rk') }; });
    const s = gSess; s.played = s.hands.length; s.hands = s.hands.slice(-12);
    openModal(PM.session.summaryHtml(s, { standings: rk }) + '<button class="go" id="gsClose">Back to the table</button>');
    $('#gsClose').onclick = closeModal;
  }
  function startTalk(announce) {
    const my = sid; if (!PM.talk) return;
    PM.talk.init(game, { bot: (s, t) => { if (cfg.banter && my === sid) UI.chat(s, t); }, dealer: t => { if (cfg.commentary && cfg.commentary !== 'off' && my === sid) UI.dsay(t, 8500); } }).then(() => { if (my === sid && announce && !sess) PM.talk.sessionStart('free'); });
  }
  function cancelWaits() { clearTimeout(autoTimer); if (rtCancel) rtCancel(); if (humanResolve) humanResolve({ type: 'fold' }); /* wrap() tears down its own key handler */ if (nextResolve) { const r = nextResolve; nextResolve = null; r(); } }

  let lastSwaps = [];
  function reseat() {
    lastSwaps = [];
    // rebuys / replacements for broke bots (returns true when something changed on the table)
    const st = STAKES[cfg.stakeIdx]; let changed = false;
    for (const s of game.seats) {
      if (s.isHuman || s.remote || s.stack >= st.bb || s.sittingOut) continue; changed = true;
      if (sess && !sess.over) { s.stack = 0; s.sittingOut = true; toast(`💥 ${s.name} is knocked out`); try { UI.say && UI.say(`${s.name} is out!`, 2200); PM.sfx && PM.sfx.thud && PM.sfx.thud(); } catch (e) { } lastSwaps.push({ id: s.id, old: s.name, kind: 'out' }); continue; }   // a 12-hand session is a shrinking field: nobody rebuys, nobody new sits down
      if (R.rand() < 0.5) { s.stack = stackFor(st.bb, true); toast(`${s.name} rebuys for ${fmt(s.stack)}`); lastSwaps.push({ id: s.id, old: s.name, kind: 'rebuy' }); }
      else { const taken = game.seats.map(x => x.face); const id = pickRoster(1, cfg.field === 'custom' ? 'mix' : cfg.field, [], taken)[0]; const P = A.byId[id]; if (skipping) toast(`${s.name} busted — ${P.name} sits down`); lastSwaps.push({ id: s.id, old: s.name, name: P.name, kind: 'new' }); Object.assign(s, { name: P.name, persona: P, face: id, stack: stackFor(st.bb, true), ai: null, stats: { hands: 0, vpip: 0, pfr: 0, bets: 0, calls: 0, folds: 0, facedBet: 0, foldedToBet: 0, wtsd: 0, saw_flop: 0, won: 0, net: 0 } }); }
    }
    return changed;
  }
  /* ---------- tournaments ---------- */
  /* push the tournament's blinds, ante and the table-wide context (for bot pressure) into the live game */
  function tSync() {
    const T = tourney; if (!T || !game) return; const b = PM.tourney.blinds(T), n = PM.tourney.aliveCount(T);
    game.sb = b[0]; game.bb = b[1]; game.opts.ante = PM.tourney.anteFor(T.level); game.tnCtx = { n, paid: PM.tourney.TIERS[T.tier].paid, avg: PM.tourney.totalChips(T) / Math.max(1, n), h4h: !!T.h4h };
  }
  const tLabel = () => { const b = PM.tourney.blinds(tourney), a = PM.tourney.anteFor(tourney.level); return `Table ${tourney.players[0].table + 1} · L${tourney.level + 1} · ${b.join('/')}${a ? ' +' + a : ''}`; };
  function tSeat(T, i) {
    const id = T.seatMap[i], p = id != null ? T.players[id] : null, P = p && p.pid && A.byId[p.pid] ? A.byId[p.pid] : A.ROSTER[i % A.ROSTER.length];
    if (!p) return { name: 'Empty seat', persona: Object.assign({}, P, { name: 'Empty seat', short: 'Empty', empty: true }), face: P.id, stack: 0, sittingOut: true };
    return { name: p.name, persona: Object.assign({}, P, { name: p.name, short: String(p.name).split(' ')[0], alias: true }), face: P.id, stack: p.chips };   // alias: the tournament field's own name on a persona's face, so persona-name voice clips and self-introductions must not play
  }
  const tFresh = () => ({ hands: 0, vpip: 0, pfr: 0, bets: 0, calls: 0, folds: 0, facedBet: 0, foldedToBet: 0, wtsd: 0, saw_flop: 0, won: 0, net: 0 });
  function tCab() {
    const T = PM.tourney, c = T.blankCab(); try {
      const j = JSON.parse(localStorage.getItem(CKEY) || '{}'), n = (v, d, hi) => Number.isFinite(+v) ? Math.max(0, Math.min(hi || 1e12, Math.floor(+v))) : d;
      c.unlocked = Math.max(1, Math.min(T.TIERS.length, n(j.unlocked, 1))); c.cashes = n(j.cashes, 0); c.played = n(j.played, 0); c.won = n(j.won, 0); c.winnings = n(j.winnings, 0);
      T.TIERS.forEach(t => { if (j.trophies && j.trophies[t.id]) c.trophies[t.id] = n(j.trophies[t.id], 1, 1e6); if (j.best && j.best[t.id]) c.best[t.id] = n(j.best[t.id], 0, 1e4); });
      if (j.pending && typeof j.pending === 'object') c.pending = { tier: n(j.pending.tier, 0, T.TIERS.length - 1), place: n(j.pending.place, 1, 1e4), money: n(j.pending.money, 0), unlockedNew: !!j.pending.unlockedNew };
    } catch (e) { } return c;
  }
  function tSaved() { try { return PM.tourney.valid(JSON.parse(localStorage.getItem(TKEY) || 'null')); } catch (e) { return null; } }
  function tStore() { try { if (tourney && !tourney.finished) localStorage.setItem(TKEY, JSON.stringify(tourney)); } catch (e) { } }
  function tBlocked() { if (PM.pnet && PM.pnet.role && PM.pnet.role !== 'solo') { toast('Leave the multiplayer table first (tap 👥), then start a tournament.'); return true; } return false; }
  function tStart(tier) { if (tBlocked()) return; const T = PM.tourney.create(tier, { personas: A.ROSTER, hero: 'You' }); tourney = T; tPend = null; tStore(); newSession(true); }
  function tResume() { if (tBlocked()) return; const T = tSaved(); if (!T) return; PM.tourney.resumeFold(T); PM.tourney.refit(T, A.ROSTER); tourney = T; tPend = null; tStore(); newSession(true); toast('Welcome back. ' + PM.tourney.aliveCount(T) + ' players left.'); }
  function tQuit() { tToasts.forEach(clearTimeout); tStore(); tourney = null; tPend = null; sid++; cancelWaits(); try { PM.voice && PM.voice.stop && PM.voice.stop(); PM.commentary && PM.commentary.stop && PM.commentary.stop(); } catch (e) { } setSessBar(); PM.tourneyUI.lobby(); }
  /* right after a hand: update the field now (and save), so quitting at the result screen never loses it */
  function tAfterHand() {
    const T = tourney; if (!T || T.finished) return;
    T.hp = null; const stacks = game.seats.map(s => s.stack); tPend = PM.tourney.afterHand(T, stacks, Math.random, A.ROSTER); setSessBar();
    if (!T.finished) { const b = tPend.blinds, M = T.players[0].chips / (b[0] + b[1] + (tPend.ante || 0)), lvl = M < 6 ? 2 : M < 10 ? 1 : 0; if (M >= 13) T.ma = 0; else if (lvl > (T.ma || 0)) { T.ma = lvl; tPend.moments.push({ k: lvl === 2 ? 'short6' : 'short10' }); } }
    if (T.finished) { const rec = PM.tourney.record(tCab(), T); try { localStorage.setItem(CKEY, JSON.stringify(rec.cab)); localStorage.removeItem(TKEY); } catch (e) { } tPend.rec = rec; rec.cab.pending = { tier: T.tier, place: T.heroPlace, money: rec.money, unlockedNew: rec.unlockedNew }; try { localStorage.setItem(CKEY, JSON.stringify(rec.cab)); } catch (e) { } } else tStore();   // an ended event is recorded the moment it ends, so closing the page at the result can't replay it
  }
  /* tournament: every blind level gets a new room and dealer (worked out from the event's start time and the level, so Resume brings back the same look; level 1 keeps your own settings) */
  function tLookFor(T) {
    if (!T || !(T.level > 0)) return null;
    const pool = Object.keys(THEMES).concat('hs', SCENE_IDS), h = ((T.started | 0) >>> 0) % 997, i = (h + 3 * T.level) % pool.length, k = pool[i];   // 3 and 7 share no factor, so two levels in a row never match
    const ds = PM.dealers.DEALERS, dl = cfg.dealer === 'random' ? ds[(h + 5 * T.level) % ds.length].id : null;   // a dealer you picked yourself stays
    return { th: k === 'hs' || SCENE_IDS.includes(k) ? cfg.theme : k, ts: k === 'hs' || SCENE_IDS.includes(k) ? k : 'classic', dl };
  }
  /* after you've read the result: seat changes, new blinds, events, and the end of the event. Returns true when the event is over. */
  async function tApply(my) {
    const T = tourney, r = tPend; tPend = null; if (!T || !r) return false;
    if (T.finished) {
      tourney = null; setSessBar(); const cb = tCab(); delete cb.pending; try { localStorage.setItem(CKEY, JSON.stringify(cb)); } catch (e) { } PM.tourneyUI.finish(T, r.rec); return true;
    }
    tSync(); $('#pBlinds').textContent = tLabel();
    if (r.levelUp) {
      const tl = tLookFor(T), room = tl ? (tl.ts === 'hs' ? 'High-stakes table' : SCENE_IDS.includes(tl.ts) ? SCENES.find(x => x[0] === tl.ts)[1] + ' table' : THEMES[tl.th] ? THEMES[tl.th][0] : '') : '', nd = !!(tl && tl.dl && PM.dealers.byId[tl.dl] && game.dealer.id !== tl.dl), dn = nd ? PM.dealers.byId[tl.dl].name : '';
      if (!skipping) {   // say so first, then change the room behind the card, so the new look is never a surprise
        const ban = document.createElement('div'); ban.className = 'lvl-ban'; ban.setAttribute('role', 'status');
        ban.innerHTML = `<div><small>Level ${T.level + 1}</small><b>Blinds ${r.blinds[0]}/${r.blinds[1]}${r.ante ? ' + ' + r.ante + ' ante' : ''}</b>${tl ? `<span>New room: ${room}${nd ? ' · Dealer: ' + dn : ''}</span>` : ''}</div>`;
        document.body.appendChild(ban); void ban.offsetWidth; ban.classList.add('on');
        const wait = ms => new Promise(res => setTimeout(res, ms));
        await wait(650); if (my !== sid) { ban.remove(); return false; }
        if (tl) { if (nd) { game.dealer = PM.dealers.byId[tl.dl]; PM.commentary.setDealer(game.dealer); } applyLive(); if (nd) UI.setDealer && UI.setDealer(game.dealer); UI.init(game); }
        await wait(1700); ban.classList.remove('on'); setTimeout(() => ban.remove(), 500); if (my !== sid) return false;
      } else {
        toast(`Blinds up: ${r.blinds[0]}/${r.blinds[1]}${r.ante ? ' + ' + r.ante + ' ante' : ''}`);
        if (tl) { if (nd) { game.dealer = PM.dealers.byId[tl.dl]; PM.commentary.setDealer(game.dealer); } applyLive(); if (nd) UI.setDealer && UI.setDealer(game.dealer); UI.init(game); }
      }
    }
    { const imp = r.moments.length ? [] : r.events.filter(t => /BUBBLE|FINAL|Your table|HEADS|HAND-FOR|burst/.test(t)), rest = r.events.filter(t => !imp.includes(t)).slice(-1); tToasts.forEach(clearTimeout); tToasts = imp.concat(rest).slice(0, 3).map((t, i) => setTimeout(() => toast(t), 1200 * (i + 1))); }
    if (r.changes.length) {
      lastSwaps = [];
      r.changes.forEach(c => { const s = game.seats[c.seat], prev = s.name; const ns = tSeat(T, c.seat); Object.assign(s, ns, { ai: null, stats: tFresh(), sittingOut: !!ns.sittingOut, hole: [], bet: 0, total: 0, folded: !!ns.sittingOut, out: !!ns.sittingOut, allIn: false }); lastSwaps.push({ id: c.seat, old: prev, name: ns.name, kind: c.now == null ? 'out' : 'new' }); });
      const swaps = lastSwaps; lastSwaps = [];
      if (UI.seatLeave && !skipping) await UI.seatLeave(swaps); if (my !== sid) return false;
      UI.init(game); if (UI.seatArrive && !skipping) UI.seatArrive(swaps);
    }
    if (!skipping) for (const m of r.moments) { await PM.tourneyUI.moment(m.k, T); if (my !== sid) return false; }
    return false;
  }
  function waitNext(my) {
    return new Promise(res => {
      nextResolve = res; const bar = $('#nextBar'), h = game.seats[0]; bar.classList.remove('hidden');
      const hf = h.folded; if (skipping) { skipping = false; UI.cfg.speed = speedMul(); }   // the skipped hand ran fast; the result now stays up until you deal
      const over = !!(tPend && tPend.over), wait = over ? 0 : cfg.auto ? (hf ? 1800 : 5200) : 0;
      const b = $('#aNext'); b.innerHTML = over ? 'See your result <kbd>Space</kbd>' : 'Deal next hand <kbd>Space</kbd>';
      const done = () => { clearTimeout(autoTimer); nextResolve = null; bar.classList.add('hidden'); res(); };
      b.onclick = done; nextResolve = done;
      { const rb = $('#aRabbit'), rc = !tourney && PM.pnet && PM.pnet.role === 'solo' && game.rabbit ? game.rabbit() : null; if (rb) { rb.hidden = !rc; rb.onclick = () => { clearTimeout(autoTimer); if (wait) autoTimer = setTimeout(done, 7000); UI.rabbit(rc, hf ? h.hole : null); rb.hidden = true; }; } }
      if (wait && UI.revealActive && UI.revealActive()) UI.onRevealGone(() => { if (nextResolve === done) autoTimer = setTimeout(done, 900); });   // the winning hand stays up for ten seconds or until tapped; the next deal waits for that
      else if (wait) autoTimer = setTimeout(done, wait);
    });
  }
  async function heroBust(my) {
    if (PM.pnet && PM.pnet.role === 'host') {   // friends are waiting: never hold the table on a sheet, just reload the host's chips
      const st = STAKES[cfg.stakeIdx], h = game.seats[0]; h.stack = st.bb * cfg.buyin; h.stack0 = h.stack0 || h.stack; toast('You rebuy for ' + fmt(h.stack)); updatePills(); return;
    }
    return new Promise(res => {
      const st = STAKES[cfg.stakeIdx];
      let rep = ''; try { const m = Pn.critiqueData(); if (m && m.hands >= 3) rep = PM.critique.html(PM.critique.build(m)); } catch (e) { console.error(e); }
      openModal(`<h2>Busted <em>♠</em></h2>${rep}<p class="lead">You're out of chips. A fresh buy-in is ${fmt(st.bb * cfg.buyin)} (${cfg.buyin} big blinds).</p>
        <button class="go" id="rebuy">Rebuy ${fmt(st.bb * cfg.buyin)}</button><button class="small-btn" style="margin-top:10px;width:100%" id="leave">Change table…</button><button class="small-btn" style="margin-top:8px;width:100%" id="restart">Start over</button>`);
      $('#restart').onclick = () => startOver();
      $('#rebuy').onclick = () => { const h = game.seats[0]; h.stack = st.bb * cfg.buyin; h.stack0 = h.stack0 || h.stack; closeModal(); updatePills(); res(); };
      $('#leave').onclick = () => {   // stay paused: either Settings starts a new session, or it closes and the bust sheet comes back
        closeModal(); openSetup(false);
        const mo = new MutationObserver(() => { if ($('#modal').classList.contains('hidden')) { mo.disconnect(); if (my === sid && game.seats[0].stack <= 0) heroBust(my).then(res); } });
        mo.observe($('#modal'), { attributes: true, attributeFilter: ['class'] });
      };
    });
  }

  /* ---------- random off-topic table banter ---------- */
  const TRIG = ['deal_hole', 'flop', 'turn', 'river', 'showdown', 'award'];
  let plan = [], lastSpeaker = -1;
  function planBlurts() { plan = []; if (!cfg.banter) return; if (R.rand() < 0.3) { plan.push(TRIG[R.randInt(TRIG.length)]); if (R.rand() < 0.05) plan.push(TRIG[R.randInt(TRIG.length)]); } }
  function maybeBlurt(key) {
    const i = plan.indexOf(key); if (i < 0 || !cfg.banter) return; plan.splice(i, 1);
    const pool = game.seats.filter(s => !s.isHuman && !s.remote && !s.out && s.persona && s.id !== lastSpeaker && !(PM.talk && PM.talk.has(s.persona.id))); if (!pool.length) return;
    const sp = pool[R.randInt(pool.length)]; lastSpeaker = sp.id; const mySid = sid; setTimeout(() => { if (cfg.banter && mySid === sid) UI.blurt(sp, PM.blurts.lineFor(sp.persona.id)); }, 350 + R.randInt(900));
  }
  function setBanterBtn() { const b = $('#bChat'); b.classList.toggle('off', !cfg.banter); b.title = 'Random table banter: ' + (cfg.banter ? 'on' : 'off'); }

  /* your-turn chime: with the full coach on, its pitch hints the advice (bright = bet or raise, plain = check or call, low = fold); otherwise the plain one */
  function turnChime(my, task) {
    const hint = String(cfg.chimeHint) !== 'false' && Pn.state.level === 'coach'; let done = false;
    const go = () => { if (done) return; done = true; if (my !== sid || !Pn.state.myTurn) return; const a = hint && Pn.state.lastAdvice; S.turn(a ? ({ raise: 'hi', fold: 'lo' })[a.cls] : undefined); };
    if (!hint || !task || !task.then) return go(); task.then(go, go); setTimeout(go, 900);   // never keep the player waiting for the odds
  }
  /* ---------- engine events ---------- */
  async function onEvent(my, type, d) {
    if (my !== sid) throw new Abort();
    const h = game.seats[0];
    if (PM.handlog) { let ex = null; if (type === 'action' && d.seat && d.seat.isHuman) { const c = PM.panel.state.coach; if (c && c.handNo === game.handNo && c.street === d.action.street) ex = { eq: c.eq, advice: c.advice }; } PM.handlog.onEvent(type, d, game, ex); }
    if (PM.pnet) PM.pnet.onEvent(type, d);
    if (type === 'hand_start') { { const cr = $('#critique'); if (cr) cr.classList.remove('on'); } Pn.bust(); PM.panel.state.coach = null; $('#t-odds').innerHTML = '<div class="card-b"><div class="big">New hand…</div><div class="mut">Shuffling up and dealing.</div></div>'; Pn.renderCards(); updatePills(); }
    if (type === 'hand_start') PM.session.standings.update(game, true);
    if (type === 'blinds' && tourney && !tourney.finished) { tourney.hp = { posted: Math.max(0, game.seats[0].total || 0) }; tStore(); }   // a hand is live: leaving now counts as a fold
    if (type === 'action' && tourney && !tourney.finished && d.seat && d.seat.id === 0 && tourney.hp) { tourney.hp.posted = Math.max(0, game.seats[0].total || 0); tourney.hp.allIn = !!game.seats[0].allIn; tStore(); }   // what you have committed is saved after every action of yours, so leaving can't refund a bet
    if (type === 'hand_start') { skipping = false; UI.cfg.speed = speedMul(); $('#skipBar').classList.add('hidden'); }
    if (type === 'action' && !skipping) { if (canSkip(d)) { if (cfg.foldSkip && !cfg.foldReveal && d.seat && d.seat.isHuman && d.action.type === 'fold') doSkip(my); else showSkip(my); } else $('#skipBar').classList.add('hidden'); }
    if (type === 'hand_start') { PM.panel.state.myTurn = false; planBlurts(); Pn.clearBadge(); PM.panel.state.lastAdvice = null; Pn.hideCoach(); }
    if (type === 'hand_end') { Pn.clearBadge(); Pn.hideCoach(); $('#skipBar').classList.add('hidden'); }
    if (PM.talk) PM.talk.prepare(type, d);
    await UI.onEvent(type, d);
    if (my !== sid) throw new Abort();
    if (PM.talk) PM.talk.onEvent(type, d);
    if (PM.relics) PM.relics.onEvent(type, d, game);
    if (type === 'hand_start' && sess && !sess.over) { sess.live = true; setSessBar(); }   // the counter names the hand being played, like the Hand # pill
    if (type === 'hand_start' && sess && !sess.over && (sess.played === 5 || sess.played === 11)) { const t = PM.talk && PM.talk.dealer(sess.played === 5 ? 'session_halfway' : 'session_last_hand', { n: String(sess.played + 1) }); if (t && cfg.commentary !== 'off') setTimeout(() => { if (my === sid) UI.dsay(t, 5500); }, 2400); }
    if (type === 'deal_hole' || type === 'showdown' || type === 'award') maybeBlurt(type); else if (type === 'street') maybeBlurt(d.street);
    if (type === 'award' && gActive && gSess) { try { PM.session.onHandEnd(gSess, game, d, { decs: Pn.state.decisions.filter(x => x.hand === game.handNo) }); } catch (e) { console.error('gsum', e); } }   // a friend's own session record
    switch (type) {
      case 'deal_hole': Pn.renderCards(); if (!h.out) Pn.refreshOdds(); break;
      case 'turn': if (d.seat.isHuman) { Pn.state.myTurn = true; const co = Pn.refreshOdds(); if (!q) turnChime(my, co); } break;
      case 'street': Pn.state.myTurn = false; Pn.renderCards(); if (!h.folded && !h.out) Pn.refreshOdds(); break;
      case 'showdown': Pn.renderCards(); break;
      case 'action': updatePills(); if (d.seat && d.seat.isHuman) { Pn.state.myTurn = false; Pn.state.lastAdvice = null; Pn.hideCoach(); } break;
      case 'hand_end': A.onHandEnd(game, d); Pn.logHand(d); Pn.renderCards(); updatePills(); if (h.folded || h.out) { /* keep odds for study */ } break;
    }
    if (type === 'hand_start' || type === 'hand_end' || type === 'street' || type === 'showdown' || type === 'award') qClear();
    if (type === 'deal_hole') qLive = true; else if (type === 'hand_end' || type === 'showdown' || type === 'award') qLive = false;
    if (type === 'action' && q) qCheck();
    qSync();
  }

  /* skipping is offered only once you have folded and no other human (a friend, or the host as seen by a guest) is still in the hand */
  function canSkip(d) {
    const fo = (s) => s.folded || s.out || (d && d.action && d.action.type === 'fold' && d.seat === s);
    const h = game.seats[0]; if (!fo(h)) return false;
    return !game.seats.some(s => s !== h && !fo(s) && (s.remote || (s.persona && /^(friend\d|host$)/.test(s.persona.id))));
  }
  function showSkip(my) {
    const bar = $('#skipBar'), b = $('#aSkip'); bar.classList.remove('hidden');
    b.onclick = () => doSkip(my);
  }
  function doSkip(my) { if (my !== sid) return; skipping = true; UI.cfg.speed = 0.02; $('#skipBar').classList.add('hidden'); try { PM.voice && PM.voice.stop && PM.voice.stop(); PM.commentary && PM.commentary.stop && PM.commentary.stop(); } catch (e) { } }

  /* ---------- decisions ---------- */
  async function onAct(my, seat, info) {
    if (my !== sid) throw new Abort();
    if (seat.isHuman) { const t0 = Date.now(); const r = await humanAct(my, info); decLog(Date.now() - t0); return r; }
    if (seat.remote && PM.pnet) return PM.pnet.act(seat, info);
    const a = A.decide(info); const h = game.seats[0];
    let ms = Math.min(4500, A.thinkTime(info, a, speedMul() * (skipping ? 0.05 : h.folded ? 0.45 : 1))); await UI.sleep(ms); // capped: a slow persona on Relaxed could otherwise take 20s+
    if (my !== sid) throw new Abort(); return a;
  }

  /* decisions per minute: your last 20 decisions (a fold you queue up counts too); shown once there are a few to average */
  const decs = [];
  function decLog(ms) { decs.push({ at: Date.now(), ms }); if (decs.length > 20) decs.shift(); const p = $('#pDpm'); if (!p) return; const n = decs.length; if (n < 4) { p.classList.add('hidden'); return; }
    const mins = Math.max(0.2, (decs[n - 1].at - decs[0].at) / 60000), rate = Math.round((n - 1) / mins), avg = decs.reduce((a, d) => a + d.ms, 0) / n / 1000; p.classList.remove('hidden'); p.textContent = '⚡' + Math.min(99, rate); p.title = Math.min(99, rate) + ' decisions per minute. Your average decision takes ' + avg.toFixed(1) + 's (last ' + n + ')'; }
  /* ---------- pre-action queue ----------
     Pre-select what you will do when the action reaches you. Only choices that cannot hurt you are offered:
     Check/Fold (check if it is free, fold if there is a bet) and a Call for the exact amount (or a Check).
     No raises, never an all-in call. Anything that changes the price cancels it and hands the decision back. */
  let q = null, qLive = false, lastQTap = 0;
  const qToCall = () => { const h = game && game.seats[0]; return h ? Math.max(0, Math.min(game.currentBet - h.bet, h.stack)) : 0; };
  const qLabel = k => k.k === 'cf' ? 'Check/Fold' : (k.amt ? 'Call ' + fmt(k.amt) : 'Check');
  function qClear() { q = null; qSync(); }
  function qCancel(msg) { const l = q && qLabel(q); q = null; qSync(); if (l && msg) toast(msg.replace('%', l)); }
  let qPriceAt = 0;
  function qCheck() { if (q && q.k === 'call' && qToCall() !== q.amt) qCancel('The bet changed, so your queued % was cancelled.'); }
  function qSync() {
    const bar = $('#qBar'); if (!bar) return; const h = game && game.seats[0];
    const on = cfg.queue !== false && qLive && h && !h.folded && !h.out && !h.allIn && !humanResolve && !Pn.state.myTurn;
    bar.classList.toggle('hidden', !on); if (!on) return;
    const tc = qToCall(), can = tc < h.stack;   // an all-in call is never queued
    const cf = $('#qCF'), ca = $('#qCall');
    cf.classList.toggle('on', !!q && q.k === 'cf'); ca.hidden = !can; ca.textContent = tc ? 'Call ' + fmt(tc) : 'Check'; if (ca.dataset.amt !== String(tc)) qPriceAt = Date.now(); ca.dataset.amt = tc; ca.classList.toggle('on', !!q && q.k === 'call');
    $('#qHint').textContent = q ? (q.k === 'cf' ? 'Auto: ' + qLabel(q) + ' when it\'s your turn. Tap to undo.' : 'Auto: ' + qLabel(q) + ' unless the bet changes. Tap to undo.') : 'Pre-select your move, or just wait for your turn';
  }
  function qPick(k) { lastQTap = Date.now(); const same = q && q.k === k.k && (k.k === 'cf' || q.amt === k.amt); q = same ? null : k; qSync(); try { S.check(); } catch (e) { } }
  /* at your turn: what the queue does (null = hand the decision back to you) */
  function qResolve(info) {
    if (!q) return null; const k = q; q = null; qSync(); const tc = info.toCall;
    if (k.k === 'cf') {
      if (tc === 0) return { a: { type: 'check' }, label: 'Check/Fold → check' };
      const cheap = tc <= info.pot * 0.15 || (info.street === 'preflop' && tc <= Math.max(game.bb / 2, game.bb - game.sb));
      if (cheap) { toast('Small bet, so it\'s your call, not the queue\'s.'); return null; }   // a nearly-free price deserves a look
      return { a: { type: 'fold' }, label: 'Check/Fold → fold' };
    }
    if (tc !== k.amt || tc >= info.stack) { toast('The bet changed, so your queued ' + qLabel(k) + ' was cancelled.'); return null; }
    return { a: { type: tc ? 'call' : 'check' }, label: qLabel(k) };
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#qCF,#qCall'); if (!b) return; if (b.id === 'qCall' && Date.now() - qPriceAt < 300) return; qPick(b.id === 'qCF' ? { k: 'cf' } : { k: 'call', amt: +b.dataset.amt || 0 }); });
  function humanAct(my, info) {
    return new Promise(resolve => {
      const bar = $('#actionBar'), bb = game.bb, q = A.chipQ(bb);
      const toCall = info.toCall, pot = info.pot, canRaise = info.canRaise;
      bar.classList.remove('hidden', 'sizing'); UI.setAct(game.seats[0], '');
      const callAll = toCall >= info.stack;
      $('#aFold').style.display = ''; $('#aFold').disabled = toCall === 0;
      $('#aCall').dataset.g = toCall === 0 ? 'check' : 'call'; $('#aCall').innerHTML = toCall === 0 ? '<span>Check</span><kbd>C</kbd>' : `<span>${callAll ? 'Call all-in ' : 'Call '}${fmt(toCall)}</span><kbd>C</kbd>`;
      const rb = $('.raisebox'); rb.style.display = canRaise ? '' : 'none';
      const sl = $('#rSlide'), amt = $('#rAmt'), rbtn = $('#aRaise');
      const lo = info.minTo, hi = info.maxTo; let cur = lo, touched = false;   // touched: you moved the size yourself, so the coach's number no longer overrides it
      const clampAmt = v => Math.max(lo, Math.min(hi, Math.round(v)));
      const setAmt = v => { cur = clampAmt(v); amt.value = cur; sl.value = hi > lo ? Math.round((cur - lo) / (hi - lo) * 100) : 100; const allin = cur >= hi; rbtn.dataset.g = allin ? 'allin' : (info.currentBet === 0 ? 'bet' : 'raise'); rbtn.innerHTML = `<span>${allin ? 'All-in ' + fmt(cur) : (info.currentBet === 0 ? 'Bet ' : 'Raise <i class="to">to </i>') + fmt(cur)}</span><kbd>R</kbd>`; };
      const userAmt = v => { touched = true; setAmt(v); };
      const potTo = f => info.currentBet + f * (pot + toCall) ;
      $$('.sizes button', bar).forEach(b => { const s = b.dataset.s; b.onclick = () => userAmt(s === 'min' ? lo : s === 'allin' ? hi : potTo(+s)); });
      sl.oninput = () => userAmt(lo + (hi - lo) * sl.value / 100); amt.oninput = () => { touched = true; cur = +amt.value || lo; }; amt.onchange = () => userAmt(+amt.value || lo); amt.min = lo; amt.max = hi; amt.step = q;
      setAmt(Math.min(hi, Math.max(lo, game.street === 'preflop' && game.raisesPreflop === 0 && game.straddleIdx < 0 ? (3 + (info.limpers || 0)) * game.bb : info.currentBet === 0 ? pot * 0.6 : potTo(0.6))));   // an unraised preflop pot opens to 3 big blinds (+1 per limper), the size the coach quotes
      const potEff = info.callPot;   // a bet bigger than your stack is partly returned
      const need = toCall > 0 ? toCall / (potEff + toCall) : 0;
      $('#aCall').innerHTML = toCall === 0 ? '<span class="lbl"><b>Check</b><small>free</small></span><kbd>C</kbd>' : `<span class="lbl"><b>${callAll ? 'Call all-in ' : 'Call '}${fmt(toCall)}</b>${cfg.coach !== 'blind' ? `<small>need ${(need * 100).toFixed(0)}%</small>` : ''}</span><kbd>C</kbd>`;
      $('#aFold').style.display = toCall === 0 ? 'none' : '';   // folding when checking is free is never right: the button steps aside
      /* nobody has bet: Check plus three one-tap bets (the slider is still behind the arrow) */
      const presets = $('#presets'); presets.innerHTML = ''; bar.classList.remove('presets');
      if (toCall === 0 && canRaise) {
        const pre = game.street === 'preflop', lim = info.limpers || 0, seen = new Set();
        const defs = pre ? [3, 4, 5].map(m => ({ top: (m + lim) + 'bb', to: (m + lim) * bb })) : [[1 / 3, '\u2153 pot'], [2 / 3, '\u2154 pot'], [1, 'Pot']].map(([f, t]) => ({ top: t, to: potTo(f) }));
        for (const df of defs) { const to = clampAmt(Math.round(df.to / q) * q), allin = to >= hi; if (seen.has(to)) continue; seen.add(to);
          const b = document.createElement('button'); b.type = 'button'; b.className = 'act pre'; b.dataset.g = 'potbet'; b.innerHTML = `<span class="lbl"><b>${allin ? 'All-in' : df.top}</b><small>${fmt(to)}</small></span>`; b.onclick = () => tap({ type: 'raise', to }); presets.appendChild(b); if (allin) break; }
        if (presets.children.length) bar.classList.add('presets');
      }
      $('#actInfo').innerHTML = `Pot <b>${fmt(potEff)}</b> · ${toCall > 0 ? `To call <b>${fmt(toCall)}</b>${cfg.coach !== 'blind' ? ` · need <b>${(need * 100).toFixed(0)}%</b> equity (${(potEff / toCall).toFixed(1)}:1)` : ''}` : 'Check is free'} · Your stack <b>${fmt(info.stack)}</b>${info.stack / bb ? ` (${(info.stack / bb).toFixed(0)} bb)` : ''}`;
      const auto = qResolve(info); if (auto) $('#actInfo').innerHTML = '<b>⏩ Auto: ' + auto.label + '</b> · tap anything to take over · ' + $('#actInfo').innerHTML;
      const baseInfo = $('#actInfo').innerHTML;
      PM.panel.onCoach = (c, rng) => { if (cfg.coach === 'blind' && !PM.panel.state.peek) return; $('#actInfo').innerHTML = baseInfo + ` · equity <b>${(c.eq * 100).toFixed(0)}%</b>`; cEq = c.eq; shape(); };
      const stamp = { handNo: game.handNo, street: game.street, rp: game.raisesPreflop };
      /* the coach in the layout: Fold grows when it is the right play and shrinks when folding would be a clear mistake (full coach only; it never changes the other buttons) */
      let adv = Pn.state.lastAdvice, cEq = null;
      const shape = () => { let v = ''; if (cfg.coach === 'coach' && toCall > 0 && adv && adv.handNo === stamp.handNo && adv.street === stamp.street) { if (adv.cls === 'fold') v = 'fold'; else if (adv.cls === 'raise' || (adv.cls === 'call' && cEq != null && cEq >= need + 0.1)) v = 'go'; } bar.dataset.advice = v; };
      const coachSize = a => { if (!touched && a && a.sizeTo && a.handNo === stamp.handNo && a.street === stamp.street) setAmt(a.sizeTo); };   // the Bet / Raise button starts at the size the coach quotes
      shape(); coachSize(adv); PM.panel.onAdvice = a => { adv = a; shape(); coachSize(a); const ai = $('#actInfo'); if (ai && a && a.plain && !ai.querySelector('.asay')) ai.insertAdjacentHTML('beforeend', `<span class="asay"><b>${a.head}.</b> ${String(a.plain).replace(/<[^>]+>/g, '')}</span>`); };
      let settled = false;
      const wrap = (a) => { if (settled) return; settled = true; humanResolve = null; document.removeEventListener('keydown', key); bar.classList.add('hidden'); bar.classList.remove('sizing'); bar.dataset.advice = ''; PM.panel.onCoach = null; PM.panel.onAdvice = null; if (my === sid) { const c = Pn.state.coach, shove = (a.type === 'raise' && a.to >= hi) || (a.type === 'call' && toCall >= info.stack); if (shove && c && c.handNo === stamp.handNo && c.street === stamp.street && c.eq !== undefined) Pn.state.allInSnap = { handNo: stamp.handNo, eq: c.eq };   // the equity you really had when the chips went in
          if (!a.cancel) Pn.whenCoachReady(() => Pn.grade(a, info, stamp)); } resolve(a); };
      const armAt = Date.now() - lastQTap < 800 ? Date.now() + 450 : 0;   // the queue strip sits where the action bar appears: a tap that was meant for it must never land on Raise
      let autoT = 0, autoBt = null;
      const tap = a => { if (Date.now() < armAt) { if (autoT) { clearTimeout(autoT); autoT = 0; if (autoBt) autoBt.classList.remove('auto'); } return; } wrap(a); };   // a tap in the guard window never acts, but it DOES stop a queued auto-play: you keep control and tap again on purpose
      const key = e => {
        if (my !== sid) { settled = true; document.removeEventListener('keydown', key); return; }
        if (e.target.tagName === 'INPUT' && e.target.type === 'number' && e.key !== 'Enter') return;
        if (!$('#modal').classList.contains('hidden') || e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'number' || e.ctrlKey || e.metaKey || e.altKey) return;   // never act from behind a dialog / while typing
        const k = e.key.toLowerCase();
        if (k === 'f' && toCall > 0) tap({ type: 'fold' }); else if (k === 'c') tap({ type: toCall ? 'call' : 'check' });
        else if ((k === 'r' || k === 'enter') && canRaise) tap({ type: 'raise', to: cur }); else if (k === 'a' && canRaise) tap({ type: 'raise', to: hi });
        else if (k === 'arrowup' && canRaise) { userAmt(cur + bb); e.preventDefault(); } else if (k === 'arrowdown' && canRaise) { userAmt(cur - bb); e.preventDefault(); }
      };
      $('#aSize').onclick = () => bar.classList.toggle('sizing'); $('#aFold').onclick = () => tap({ type: 'fold' }); $('#aCall').onclick = () => tap({ type: toCall ? 'call' : 'check' }); rbtn.onclick = () => tap({ type: 'raise', to: cur });
      humanResolve = wrap; document.addEventListener('keydown', key);
      if (auto) { const bt = auto.a.type === 'fold' ? $('#aFold') : $('#aCall'); autoBt = bt; bt.classList.add('auto'); autoT = setTimeout(() => { autoT = 0; bt.classList.remove('auto'); wrap(auto.a); }, skipping ? 0 : 480); }   // a short beat: you can see it happen, and tapping anything else takes over
    });
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modalEsc && !$('#modal').classList.contains('hidden')) { e.preventDefault(); closeModal(); return; }
    if (e.code === 'Space' && nextResolve && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName) && $('#modal').classList.contains('hidden')) { e.preventDefault(); nextResolve(); }
  });
  $('#modal').addEventListener('pointerdown', e => { if (e.target === $('#modal') && modalEsc) closeModal(); });

  /* ---------- modal: setup / settings ---------- */
  let modalEsc = false;   // Escape / tapping outside closes only the dialogs that are safe to dismiss (not the welcome, bust or run-twice sheets)
  function openModal(html, dismissable) { $('#sheet').innerHTML = html; modalEsc = !!dismissable; $('#modal').classList.remove('hidden'); }

  /* ---------- export play log: text a player can paste into any LLM ---------- */
  function exportLog(scope0) {
    const HL = PM.handlog; if (!HL) return;
    const old = document.getElementById('logov'); if (old) old.remove();
    const ov = document.createElement('div'); ov.id = 'logov'; ov.className = 'logov';
    const nS = HL.sessionCount(), nA = HL.count(); scope0 = scope0 === 'session' && nS > 0 ? 'session' : 'last12';
    ov.innerHTML = `<div class="box" role="dialog" aria-label="Export play log"><h2>Export play log</h2>
      <p class="mut">Copy your hands as plain text and paste them into any AI chat (Claude, ChatGPT, Gemini…) for a deeper review than the Coach panel gives. A review request is added at the top. It stays on this device until you paste it somewhere.</p>
      ${nA ? `<div class="lgrow"><label><input type="radio" name="lgs" value="session" ${scope0 === 'session' ? 'checked' : ''} ${nS ? '' : 'disabled'}> This session (${nS} hand${nS === 1 ? '' : 's'})</label>
      <label><input type="radio" name="lgs" value="last12" ${scope0 === 'last12' ? 'checked' : ''}> Last 12 hands</label>
      <label><input type="radio" name="lgs" value="last30"> Last 30 hands</label>
      <label><input type="radio" name="lgs" value="all"> Everything saved (${nA})</label></div>
      <div class="lgrow"><label><input type="checkbox" id="lgLost"> Only hands where I lost money</label>
      <label><input type="checkbox" id="lgNotes" checked> Include the Coach's notes on my decisions</label>
      <label><input type="checkbox" id="lgStyles"> Include the opponents' play-style write-ups</label>
      <label><input type="checkbox" id="lgPrompt" checked> Add the review request at the top</label></div>
      <div class="mut" id="lgInfo"></div>
      <button class="go" id="lgCopy">Copy to clipboard</button><button class="small-btn" id="lgSave" style="width:100%;margin-top:8px">Save as a text file</button>` : '<p>No hands saved yet. Play a hand and it will show up here.</p>'}
      <button class="small-btn" id="lgClose" style="width:100%;margin-top:8px">Close</button></div>`;
    document.body.appendChild(ov);
    const opts = () => { const v = (ov.querySelector('input[name=lgs]:checked') || {}).value || 'last12'; return { scope: v === 'session' ? 'session' : v === 'all' ? 'all' : 'last', n: v === 'last30' ? 30 : 12, onlyLost: !!(ov.querySelector('#lgLost') || {}).checked, notes: !(ov.querySelector('#lgNotes') || {}).checked === false, styles: !!(ov.querySelector('#lgStyles') || {}).checked, prompt: !(ov.querySelector('#lgPrompt') || {}).checked === false }; };
    const upd = () => { const i = ov.querySelector('#lgInfo'); if (!i) return; const t = HL.text(opts()); i.textContent = t ? `About ${Math.round(t.length / 1000 * 10) / 10}k characters, ready to paste.` : 'No hands match those choices.'; };
    ov.querySelectorAll('input').forEach(e => { e.onchange = upd; }); upd();
    const close = () => ov.remove(); ov.querySelector('#lgClose').onclick = close; ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const cp = ov.querySelector('#lgCopy'); if (cp) cp.onclick = async () => {
      const t = HL.text(opts()); if (!t) { toast('Nothing to copy with those choices'); return; }
      try { await navigator.clipboard.writeText(t); toast('Copied. Paste it into your AI chat.'); } catch (e) {
        const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0'; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { /* blocked */ } ta.remove(); toast(ok ? 'Copied. Paste it into your AI chat.' : 'Copy was blocked; use Save as a text file instead');
      }
    };
    const sv = ov.querySelector('#lgSave'); if (sv) sv.onclick = () => {
      const t = HL.text(opts()); if (!t) { toast('Nothing to save with those choices'); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = 'pokermania-play-log.txt'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    };
  }
  function closeModal() { modalEsc = false; $('#modal').classList.add('hidden'); }
  /* ---------- welcome screen: resume / fast start / last setup / customize ---------- */
  const LAST_KEY = 'pokermania.last.v1', LAST_FIELDS = ['opps', 'stakeIdx', 'buyin', 'field', 'custom', 'dealer', 'coach', 'speed', 'rake', 'straddle', 'runTwice', 'reveal', 'profiles'];
  function readLast() { try { const d = JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); return d && typeof d.opps === 'number' ? d : null; } catch (e) { return null; } }
  function rememberLast() { try { const o = {}; LAST_FIELDS.forEach(k => o[k] = cfg[k]); localStorage.setItem(LAST_KEY, JSON.stringify(o)); } catch (e) { } }
  function describeLast(d) { const s = STAKES[d.stakeIdx] || STAKES[0]; return `${s.n} · ${d.opps + 1}-handed · ${d.buyin} bb · ${(FIELDS[d.field] || { n: d.field }).n}`; }
  function openWelcome() {
    const sv = readSave(), last = readLast(), ts = tSaved(), car = PM.session.career(), esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const svTitle = sv ? (() => { try { const st = STAKES[sv.cfg && sv.cfg.stakeIdx] || null; return (sv.cfg && sv.cfg.session === '12' ? '12-hand session' : 'Cash game') + (st ? ' · ' + st.n : ''); } catch (e) { return 'Cash game'; } })() : '';
    const tsTitle = ts ? (() => { try { const T = PM.tourney.TIERS[ts.tier]; return `${T.name} · level ${ts.level + 1} · ${PM.tourney.aliveCount(ts)} of ${T.field} left`; } catch (e) { return 'Tournament in progress'; } })() : '';
    const tile = (id, ico, title, sub, stat, cls) => `<button class="hm-tile ${cls || ''}" id="${id}"><span class="hm-ico">${ico}</span><span class="hm-tx"><b>${title}</b><span>${sub}</span>${stat ? `<em>${stat}</em>` : ''}</span><i class="hm-go" aria-hidden="true">›</i></button>`;
    openModal(`<div class="hm">
      <div class="hm-head"><div class="hm-logo">Poker<span>Mania</span> <em>♠</em><small>Texas Hold’em practice room</small></div><div class="hm-me">${PM.me.fieldHTML('wName', { ph: 'Your name' })}</div></div>
      ${sv || ts ? `<div class="hm-cont"><div class="hm-lab">Continue where you left off</div>
        ${sv ? `<div class="hm-row"><div><b>${esc(svTitle)}</b><span>${esc(describeSave(sv))}</span></div><button class="go" id="wResume">Resume</button></div>` : ''}
        ${ts ? `<div class="hm-row"><div><b>🏆 ${esc(tsTitle)}</b><span>Saved tournament</span></div><button class="go" id="wTResume">Resume</button></div>` : ''}</div>` : ''}
      <div class="hm-lab">Play</div>
      <div class="hm-grid">
        ${tile('w12', '🎯', '12-hand session', 'Three goals and a summary<i class="hm-long"> at the end. About ten minutes, with a new table look every time.</i>', car.sessions ? `${car.sessions} played · best ${car.bestBB > 0 ? '+' : ''}${car.bestBB} bb` : 'A good first game', sv || ts ? '' : 'pick')}
        ${tile('wTourney', '🏆', 'Tournaments', 'Kitchen table to Main Event<i class="hm-long">. Blinds rise, players bust, one winner.</i>', ts ? 'One in progress' : '5 events', '')}
        ${tile('wFast', '🎲', 'Free play', 'Open-ended cash game<i class="hm-long">. Random stakes, 6-handed, coach on, opponents’ cards hidden.</i>', '', '')}
        ${tile('wTogether', '👥', 'Play together', 'Friends on separate phones<i class="hm-long">, one table. Share a link; bots fill the empty seats.</i>', '', '')}
      </div>
      <div class="hm-more"><div class="hm-lab">Set up your own</div>
        <div class="hm-chips">${last ? `<button class="hm-chip" id="wLast"><span>↺ Same setup as last time</span><small>${esc(describeLast(last))}</small></button>` : ''}<button class="hm-chip" id="wCustom"><span>⚙ Customize a table…</span><small>Stakes, opponents, dealer, rules</small></button></div></div>
    </div>`, false);
    PM.me.wire($('#sheet'));
    S.unlock && $('#sheet').addEventListener('pointerdown', () => S.unlock(), { once: true });
    const rb = $('#wResume'); if (rb) rb.onclick = () => { S.unlock(); const d = readSave(); if (d) { closeModal(); resumeSession(d); } };
    const tb = $('#wTResume'); if (tb) tb.onclick = () => { S.unlock(); closeModal(); tResume(); };
    $('#w12').onclick = () => {
      S.unlock(); Object.assign(cfg, { opps: 5, stakeIdx: R.randInt(3), buyin: 100, field: 'mix', custom: [], dealer: 'random', coach: 'coach', reveal: false, profiles: false, rake: 'off', straddle: 'off', runTwice: 'off', session: '12' });
      randomLook(); save(); closeModal(); newSession();
    };
    $('#wTourney').onclick = () => { S.unlock(); PM.tourneyUI.lobby(); };
    $('#wFast').onclick = () => {
      S.unlock(); Object.assign(cfg, { session: 'free', opps: 5, stakeIdx: R.randInt(3), buyin: 100, field: 'mix', custom: [], dealer: 'random', coach: 'coach', reveal: false, profiles: false, rake: 'off', straddle: 'off', runTwice: 'off' });
      save(); closeModal(); newSession();
    };
    const lb = $('#wLast'); if (lb) lb.onclick = () => { S.unlock(); Object.assign(cfg, last); save(); closeModal(); newSession(); };
    $('#wCustom').onclick = () => openSetup(true);
    $('#wTogether').onclick = () => { S.unlock && S.unlock(); PM.pnet.ui(); };
  }
  function openSetup(first) {
    const draft = Object.assign({}, cfg); const st = STAKES;
    const seg = (name, items, cur, fmtFn) => `<div class="opts" data-seg="${name}">${items.map(([v, t, d]) => `<button class="opt ${String(cur) === String(v) ? 'on' : ''}" data-v="${v}"><b>${t}</b>${d ? `<span>${d}</span>` : ''}</button>`).join('')}</div>`;
    const html = () => `<h2>${first ? 'Take a seat at the table' : 'Table settings'} <em>♠</em></h2><p class="lead">A full no-limit Texas Hold’em cash game against human-like opponents with live odds, outs, equity and a card tracker. Everything runs locally in your browser.</p>
      ${(() => { const sv = readSave(); return `<div class="fld" style="padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:#ffffff08">${sv ? `<button class="go" id="resumeBtn" style="margin:0 0 6px">RESUME SAVED GAME</button><div class="mut">${describeSave(sv)}</div>` : '<div class="mut">Your game saves automatically after every hand, in this browser only.</div>'}<div style="display:flex;gap:8px;margin-top:8px"><button class="small-btn" id="dlSave" style="flex:1">Download save</button><button class="small-btn" id="ldSave" style="flex:1">Load save file</button>${sv ? '<button class="small-btn" id="rmSave" style="flex:1">Delete save</button>' : ''}</div><input type="file" id="saveFile" accept="application/json,.json" hidden></div>`; })()}
      ${first ? '' : `<button class="small-btn" id="relicBtn" style="width:100%;margin:-4px 0 8px">Relics ${PM.relics ? PM.relics.count() : 0}/20 ▸</button>`}
      ${first ? '' : '<button class="small-btn" id="logBtn" style="width:100%;margin:-4px 0 8px">Export play log for AI review…</button>'}
      ${first ? '' : '<button class="small-btn" id="startOver" style="width:100%;margin:-4px 0 12px">Start over (fresh bankroll, stats and history)</button>'}
      <div class="fld"><label>Your player</label>${PM.me.fieldHTML('sName')}</div>
      <div class="fld"><label>Session</label>${seg('session', [['free', 'Open-ended', 'Play as long as you like'], ['12', '12-hand session', 'Three goals, a scoreboard and a summary']], draft.session || 'free')}</div>
      <div class="fld"><label>Opponents at the table <b id="oc">${draft.opps}</b></label><input type="range" id="oppN" min="1" max="9" value="${draft.opps}" style="width:100%;accent-color:#e6c36a"><div class="mut" style="font-size:12px">${draft.opps + 1}-handed with you${draft.opps <= 5 ? ' (6-max)' : draft.opps >= 8 ? ' (full ring)' : ''} · a dealer deals every hand</div></div>
      <div class="fld"><label>Stakes</label>${seg('stake', st.map((s, i) => [i, s.n, 'Blinds ' + fmt(s.sb) + '/' + fmt(s.bb)]), draft.stakeIdx)}</div>
      <div class="fld"><label>Your buy-in</label>${seg('buyin', [[40, '40 bb', 'Short stack'], [100, '100 bb', fmt(st[draft.stakeIdx].bb * 100)], [200, '200 bb', 'Deep stack']], draft.buyin)}</div>
      <div class="fld"><label>Who’s at the table</label>${seg('field', Object.entries(FIELDS).map(([k, f]) => [k, f.n, f.d]), draft.field)}
        ${draft.field === 'custom' ? `<div class="seatpick" style="margin-top:10px">${Array.from({ length: draft.opps }, (_, i) => `<select data-seat="${i}">${A.ROSTER.map(p => `<option value="${p.id}" ${draft.custom[i] === p.id ? 'selected' : ''}>${p.name} — ${p.style} (${p.tier})</option>`).join('')}</select>`).join('')}</div>` : ''}</div>
      <div class="fld"><label>All-in face-off <small class="mut">(big versus screen when two players are all in)</small></label>${seg('faceoff', [['hero', 'My all-ins', 'Only when you are in it'], ['always', 'Every all-in', 'Bot vs bot too'], ['off', 'Off', 'No versus screen']], draft.faceoff || 'hero')}</div>
      <div class="fld"><label>Dealer commentary <small class="mut">(helpful facts + dry asides)</small></label>${seg('commentary', [['text', 'Text', 'Speech bubble'], ['voice', 'Text + voice', 'Spoken (your device’s voices)'], ['off', 'Off', 'Quiet dealer']], draft.commentary)}</div>
      <div class="fld"><label>Dealer talk <small class="mut">(how much the dealer says)</small></label>${seg('talk', [['basic', 'Basics', 'Just the cards, the pot and who won'], ['full', 'Chatty', 'Board reading, odds and asides']], draft.talk || 'basic')}</div>
      <div class="fld"><label>Drills tab <small class="mut">(optional quick practice questions)</small></label>${seg('drills', [[false, 'Hidden', 'Not shown'], [true, 'Show', 'Adds a Drills tab to the panel']], draft.drills)}</div>
      <div class="fld"><label>Casino rules <small class="mut">(optional realism)</small></label>
        <div class="mut" style="margin:0 0 4px">Rake · the house takes a cut of pots that see a flop</div>${seg('rake', [['off', 'None', 'Free'], ['light', 'Light', '5%, cap 1.5 big blinds'], ['vegas', 'Vegas', '10%, cap 2.5 big blinds']], draft.rake)}
        <div class="mut" style="margin:8px 0 4px">Straddle · a bot sometimes posts an extra 2× blind UTG</div>${seg('straddle', [['off', 'Off', ''], ['sometimes', 'Sometimes', 'Now and then']], draft.straddle)}
        <div class="mut" style="margin:8px 0 4px">Run it twice · offered when everyone is all-in</div>${seg('runTwice', [['off', 'Off', ''], ['ask', 'Offer it', 'Bots agree ~65%']], draft.runTwice)}</div>
      <div class="fld"><label>Room</label>${seg('theme', Object.entries(THEMES).map(([k, t]) => [k, t[0], t[1]]), draft.theme)}</div>
      <div class="fld"><label>Your dealer</label><div class="opts" data-seg="dealer">${[['random', 'Surprise me', 'A random dealer personality']].concat(PM.dealers.DEALERS.map(d => [d.id, d.name, d.tag])).map(([v, t, d]) => `<button class="opt ${String(draft.dealer) === v ? 'on' : ''}" data-v="${v}"><b>${t}</b><span>${d}</span></button>`).join('')}</div></div>
      <div class="fld"><label>Practice assistance</label>${seg('coach', [['coach', 'Full coach', 'Odds + advice + decision grading'], ['odds', 'Odds only', 'Equity, outs, pot odds — no advice'], ['blind', 'Vegas mode', 'Nothing until you peek']], draft.coach)}</div>
      <div class="fld"><label>Table style</label>${seg('tableStyle', [['classic', 'Classic'], ['hs', 'High stakes']].concat(SCENES), draft.tableStyle || 'classic')}</div>
      <div class="fld"><label>Game speed</label>${seg('speed', [['slow', 'Relaxed', 'slower pauses and animations'], ['normal', 'Normal', 'casino pace'], ['fast', 'Fast', 'quicker pauses and animations']], draft.speed)}</div>
      <div class="fld"><label>Options</label>
        <div class="chk"><input type="checkbox" id="cFour" ${draft.fourColor ? 'checked' : ''}><label for="cFour">Four-color deck (clubs green, diamonds blue)</label></div>
        <div class="chk"><input type="checkbox" id="cBanter" ${draft.banter ? 'checked' : ''}><label for="cBanter">Random off-topic table banter (players blurt odd thoughts now and then)</label></div>
        <div class="chk"><input type="checkbox" id="cAuto" ${draft.auto ? 'checked' : ''}><label for="cAuto">Auto-deal the next hand</label></div>
        <div class="chk"><input type="checkbox" id="cFoldSkip" ${draft.foldSkip ? 'checked' : ''}><label for="cFoldSkip">After I fold, skip straight to the next hand (off while the bots&rsquo; cards are shown)</label></div>
        <div class="chk"><input type="checkbox" id="cFoldRev" ${draft.foldReveal ? 'checked' : ''}><label for="cFoldRev">After I fold, show the bots’ cards with live win odds</label></div>
        <div class="chk"><input type="checkbox" id="cQueue" ${draft.queue !== false ? 'checked' : ''}><label for="cQueue">Pre-select Check/Fold or Call before my turn</label></div>
        <div class="chk"><input type="checkbox" id="cHud" ${draft.hud ? 'checked' : ''}><label for="cHud">Show opponent VPIP/PFR on seats (online-style HUD)</label></div>
        <div class="chk"><input type="checkbox" id="cProf" ${draft.profiles ? 'checked' : ''}><label for="cProf">Reveal opponent play-styles (study mode)</label></div>
        <div class="chk"><input type="checkbox" id="cRev" ${draft.reveal ? 'checked' : ''}><label for="cRev">Show opponents’ hole cards (study mode — spoils the hand!)</label></div>
        <div class="chk"><input type="checkbox" id="cShowWin" ${String(draft.showWin) !== 'false' ? 'checked' : ''}><label for="cShowWin">Show the winner’s cards when everyone else folds</label></div>
        <div class="chk"><input type="checkbox" id="cShowHand" ${String(draft.showHand) !== 'false' ? 'checked' : ''}><label for="cShowHand">Show the winning hand after a showdown (the best five cards, large)</label></div>
        <div class="fld" id="handSecsBox" style="${String(draft.showHand) !== 'false' ? '' : 'opacity:.45'}"><label>Keep it up for <b id="hsv">${+draft.handSecs > 0 ? Math.min(30, +draft.handSecs) + ' seconds' : 'until I tap it'}</b></label><input type="range" id="hSecs" min="5" max="35" step="5" value="${+draft.handSecs > 0 ? Math.min(30, +draft.handSecs) : 35}" style="width:100%;accent-color:#e6c36a" ${String(draft.showHand) !== 'false' ? '' : 'disabled'}><div class="mut" style="font-size:12px">Tap or click it to close it sooner. The next hand waits while it is showing.</div></div>
        <div class="fld"><label>Pixel effects and slow-motion on big plays</label>${seg('fx', [['auto', 'Auto', 'Lighter on phones'], ['full', 'Full', 'Everything'], ['lite', 'Lite', 'Fewer, chunkier'], ['off', 'Off']], fxLevel(draft.fx))}</div>
        <div class="fld"><label>Chip stacks (sized to each stack)</label>${seg('stackMode', [['auto', 'Auto', 'Tidy on phones'], ['full', 'Full', 'Big piles'], ['tidy', 'Tidy', 'Small towers'], ['off', 'Off', 'Numbers only']], draft.stackMode || (String(draft.stacks) === 'false' ? 'off' : 'auto'))}</div>
        <div class="chk"><input type="checkbox" id="cChime" ${String(draft.chimeHint) !== 'false' ? 'checked' : ''}><label for="cChime">Your-turn chime hints the coach’s advice: higher = bet, lower = fold (full coach only)</label></div>
        <div class="chk"><input type="checkbox" id="cHaptic" ${String(draft.haptics) !== 'false' ? 'checked' : ''}><label for="cHaptic">Vibrate on your turn and on wins/losses (Android phones)</label></div></div>
      <button class="go" id="goBtn">${first ? 'DEAL ME IN' : 'APPLY'}</button><button class="small-btn" style="width:100%;margin-top:10px" id="glossBtn">Poker glossary</button><button class="small-btn" style="width:100%;margin-top:10px" id="cancelBtn">${first ? '← Back' : 'Close'}</button>`;
    const render = () => {
      openModal(html(), !first);
      { const rb = $('#resumeBtn'); if (rb) rb.onclick = () => { S.unlock(); const d = readSave(); if (d) { closeModal(); resumeSession(d); } };
        $('#dlSave').onclick = exportSave; $('#ldSave').onclick = () => $('#saveFile').click(); $('#saveFile').onchange = e => { if (e.target.files[0]) importSave(e.target.files[0]); };
        const rm = $('#rmSave'); if (rm) rm.onclick = () => { if (confirm('Delete your saved game?')) { clearSave(); render(); } }; }
      $$('[data-seg]').forEach(g => $$('.opt', g).forEach(b => b.onclick = () => { const k = g.dataset.seg, v = b.dataset.v; if (k === 'stake') draft.stakeIdx = +v; else if (k === 'buyin') draft.buyin = +v; else draft[k] = v; render(); }));
      const rng = $('#oppN'); rng.oninput = () => { draft.opps = +rng.value; $('#oc').textContent = rng.value; }; rng.onchange = render;
      { const hs = $('#hSecs'), tg = $('#cShowHand'), bx = $('#handSecsBox'); if (hs && tg) {   // the time slider only works while the winning hand is switched on
          hs.oninput = () => { draft.handSecs = +hs.value >= 35 ? 0 : +hs.value; $('#hsv').textContent = +hs.value >= 35 ? 'until I tap it' : hs.value + ' seconds'; };
          tg.onchange = () => { draft.showHand = tg.checked; hs.disabled = !tg.checked; bx.style.opacity = tg.checked ? '' : '.45'; }; } }
      $$('.seatpick select').forEach(s => s.onchange = () => { draft.custom[+s.dataset.seat] = s.value; });
      if (draft.field === 'custom') { for (let i = 0; i < draft.opps; i++) if (!draft.custom[i]) draft.custom[i] = A.ROSTER[i % A.ROSTER.length].id; $$('.seatpick select').forEach(s => s.value = draft.custom[+s.dataset.seat]); }
      $('#goBtn').onclick = () => {
        S.unlock(); const dealerChanged = !first && game && draft.dealer !== cfg.dealer; const structural = first || !game || ['opps', 'stakeIdx', 'buyin', 'field', 'session'].some(k => draft[k] !== cfg[k]) || (draft.field === 'custom' && JSON.stringify(draft.custom) !== JSON.stringify(cfg.custom));
        readChecks(draft);
        if (structural && !first && game && game.handNo > 0 && PM.pnet && PM.pnet.role === 'host' && !confirm('Changing this starts a new game: chips and standings reset for everyone at the table. Continue?')) return;
        Object.assign(cfg, draft); save(); closeModal(); if (structural) newSession(); else { if (dealerChanged) { game.dealer = cfg.dealer === 'random' || !PM.dealers.byId[cfg.dealer] ? PM.dealers.random() : PM.dealers.byId[cfg.dealer]; PM.commentary.setDealer(game.dealer); UI.setDealer && UI.setDealer(game.dealer); } applyLive(); toast('Settings applied'); }
      };
      PM.me.wire($('#sheet'));
      { const lb = $('#logBtn'); if (lb) lb.onclick = () => exportLog(); }
      { const rb = $('#relicBtn'); if (rb) rb.onclick = () => { openModal(PM.relics.shelfHtml() + '<button class="go" id="rlClose">Back</button>'); PM.relics.wireShelf($('#modal')); $('#rlClose').onclick = () => { closeModal(); openSetup(false); }; }; }
      const so = $('#startOver'); if (so) so.onclick = () => { if (confirm('Start over? This resets your bankroll, stats and hand history.')) startOver(draft); };
      const gb = $('#glossBtn'); if (gb) gb.onclick = () => { closeModal(); openGlossary(); };
      const c = $('#cancelBtn'); if (c) c.onclick = first ? openWelcome : closeModal;
    };
    render();
  }

  function openGlossary() {
    const groups = PM.gloss.listAll();
    const render = q => { q = (q || '').toLowerCase(); return Object.entries(groups).map(([gname, items]) => { const rows = items.filter(([k, v]) => !q || (v[0] + ' ' + v[1]).toLowerCase().includes(q)); return rows.length ? `<h3 class="gh">${gname}</h3>` + rows.map(([k, v]) => `<div class="gi"><b>${v[0]}</b><p>${v[1]}${v[3] ? ` <i>${v[3]}</i>` : ''}</p></div>`).join('') : ''; }).join('') || '<p class="mut">No matches.</p>'; };
    openModal(`<h2>Poker glossary <em>♠</em></h2><p class="lead">Tip: hover any dotted-underline term (desktop) or long-press / tap it (mobile) for a plain-English explanation. Try the hand shorthand too: “AQo” = Ace-Queen offsuit.</p><input id="gq" class="gsearch" placeholder="Search terms…" autocomplete="off"><div id="gl">${render('')}</div><button class="small-btn" style="width:100%;margin-top:14px" id="gx">Close</button>`, true);
    $('#gq').oninput = e => { $('#gl').innerHTML = render(e.target.value); }; $('#gx').onclick = closeModal;
  }

  /* ---------- boot ---------- */
  document.body.insertAdjacentHTML('afterbegin', G.DEFS);
  Pn.initTabs();
  $('#bGloss').onclick = openGlossary; PM.gloss.init();
  $('#bChat').onclick = () => { cfg.banter = !cfg.banter; save(); setBanterBtn(); toast(cfg.banter ? 'Table banter on' : 'Table banter off'); };
  $('#bSettings').onclick = () => openSetup(false);
  { const vb = $('#bVoice'); if (vb) vb.onclick = () => { cfg.voiceMute = !(String(cfg.voiceMute) === 'true'); save(); applyLive(); toast(cfg.voiceMute ? 'Dealer voice muted (text only)' : 'Dealer voice on'); }; }
  $('#bSound').onclick = () => { cfg.sound = !cfg.sound; save(); applyLive(); S.unlock(); };
  $('#bPanel').onclick = () => { if (matchMedia('(max-width:900px)').matches) $('#panel').classList.toggle('open'); else { document.body.classList.toggle('nopanel'); const p = $('#panel'); p.style.display = document.body.classList.contains('nopanel') ? 'none' : ''; setTimeout(UI.layout, 50); } };
  $('#pClose').onclick = () => $('#panel').classList.remove('open');
  /* tap an opponent -> profile card; long-press (or tap the % badge) on your own hand -> coach pop-up */
  $('#seats').addEventListener('click', e => {
    const d = e.target.closest('.seat'); if (!d || e.target.closest('[data-g]')) return;
    if (d.classList.contains('hero')) { if (e.target.closest('.hbadge') && !lpFired) Pn.showCoach(); return; }
    const i = Array.from(d.parentNode.children).indexOf(d), s = game && game.seats[i]; if (!s || !s.persona) return; if (s.remote) { toast(s.name + ' (a friend at the table)'); return; }
    openModal(PM.profiles.html((s.sittingOut && !(s.stack > 0)) || s.name === 'Empty seat' ? Object.assign({}, s.persona, { empty: true }) : s.persona, cfg.profiles) + '<button class="small-btn" style="width:100%;margin-top:12px" id="pfClose">Close</button>', true);
    $('#pfClose').onclick = closeModal;
  });
  let lpT = null, lpFired = false;
  $('#seats').addEventListener('pointerdown', e => {
    const d = e.target.closest('.seat.hero'); if (!d || !(e.target.closest('.hole') || e.target.closest('.hbadge') || e.target.closest('.plate'))) return;
    lpFired = false; clearTimeout(lpT); lpT = setTimeout(() => { lpFired = true; if (navigator.vibrate) navigator.vibrate(15); Pn.showCoach(); }, 450);
  });
  ['pointerup', 'pointercancel', 'pointermove', 'pointerleave'].forEach(t => $('#seats').addEventListener(t, e => { if (t === 'pointermove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 3) return; clearTimeout(lpT); }));
  $('#seats').addEventListener('contextmenu', e => { if (e.target.closest('.seat.hero')) { e.preventDefault(); Pn.showCoach(); } });
  ['selectstart', 'dragstart'].forEach(t => document.addEventListener(t, e => { if (e.target.closest && e.target.closest('#table,#coachPop,#actionBar') && !e.target.closest('input,textarea')) e.preventDefault(); }, true));
  function showCritique() {
    let m = null; try { m = Pn.critiqueData(); } catch (e) { console.error(e); }
    openModal(`<h2>Session critique <em>♠</em></h2>${m && m.hands >= 3 ? PM.critique.html(PM.critique.build(m)) : '<p class="lead">Play a few hands first; there is nothing to critique yet.</p>'}<button class="small-btn" style="width:100%;margin-top:6px" id="critClose">Close</button>`, true);
    $('#critClose').onclick = closeModal;
  }
  PM.app = { inTourney: () => !!tourney, tn: { cabinet: tCab, saved: tSaved, start: tStart, resume: tResume, quit: tQuit, clearPending: () => { const c = tCab(); delete c.pending; try { localStorage.setItem(CKEY, JSON.stringify(c)); } catch (e) { } } }, ui: { open: openModal, close: closeModal }, guestSummary, exportLog, guestDirty: () => gDirty, cancelAct: () => { if (humanResolve) humanResolve({ type: 'fold', cancel: true }); }, guestLook, look: () => ({ th: cfg.theme, ts: cfg.tableStyle === 'hs' ? 'hs' : '' }), guestTable, welcome: openWelcome, stopLocal: () => { sid++; cancelWaits(); try { PM.voice && PM.voice.stop && PM.voice.stop(); PM.commentary && PM.commentary.stop && PM.commentary.stop(); } catch (e) { } }, toast, critique, showCritique, cfg: () => cfg, game: () => game, restart: n => { if (n) cfg.opps = n; newSession(); } };   // (restart: used by the layout checker to seat 2..9 players)
  PM.sfx.preload(); openWelcome();
})(window);
try { if (/[?&]debug/.test(location.search)) document.body.classList.add('debug'); } catch (e) { }
/* seat labels (action / hand names) near the screen edge: slide them back inside the viewport */
try {
  let fixQ = 0; const fix = () => { fixQ = 0; document.querySelectorAll('.seat .act.on').forEach(e => { e.style.marginLeft = '0px'; const r = e.getBoundingClientRect(), W = document.documentElement.clientWidth; let d = 0; if (r.right > W - 4) d = W - 4 - r.right; else if (r.left < 4) d = 4 - r.left; if (d) e.style.marginLeft = Math.round(d) + 'px'; }); };
  new MutationObserver(() => { if (!fixQ) fixQ = requestAnimationFrame(fix); }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'], characterData: true });
} catch (e) { }
