/* Learn Texas Hold'em: the lesson engine.
   Lessons run ON the real table: a real Game with a rigged deck and scripted opponents, narrated beat by beat, with spotlight rings, a question at
   your turn, and full-table "stage" cards for ladders, quizzes and flip cards. Progress is saved after every step, so you can leave any time. */
(function (root) {
  'use strict';
  const PM = root.PM; PM.commentary = PM.commentary || { setDealer() { }, handStart: () => null, street: () => null, allIn: () => null, heroTurn: () => null, heroFold: () => null, award: () => null, rules: () => null, textureLine: () => null, speak() { }, stop() { }, takeCue: () => null };   // the lesson text does the talking, not random dealer commentary
  const UI = PM.UI, G = PM.gfx, S = PM.sfx, C = PM.cards, R = PM.rng, E = PM.eval;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const KEY = 'pm.learn.v1';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let st = { done: {}, at: null, level: null, voice: false, teacher: 'pearl', grad: false, quiz: {}, seen: {} };
  try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); if (o && typeof o === 'object') st = Object.assign(st, o); } catch (e) { }
  const obj = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  st.done = obj(st.done); st.quiz = obj(st.quiz); st.seen = obj(st.seen); st.at = st.at && typeof st.at === 'object' ? st.at : null; if (typeof st.teacher !== 'string') st.teacher = 'pearl';
  let saveWarned = false;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { if (!saveWarned) { saveWarned = true; try { const t = document.getElementById('toast'); if (t) { t.textContent = "Can't save your place in this browser (private mode?). Lessons still work."; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 4500); } } catch (e2) { } } } };
  const teacher = () => PM.dealers.byId[st.teacher] || PM.dealers.byId.pearl;

  /* ---------- helpers handed to the lesson text ---------- */
  const parse = s => C.parseHand(s);
  function cards(str, o) {
    o = o || {}; const hl = o.hl || [], mute = o.mute || [];
    return '<div class="row"' + (o.cw ? ` style="--cw:${o.cw}px"` : '') + '>' + parse(str).map((c, i) => { const el = G.cardEl(c, true); if (hl.includes(i)) el.classList.add('hl'); if (mute.includes(i)) el.classList.add('mute'); return el.outerHTML; }).join('') + '</div>';
  }
  const score = str => E.evalCards(parse(str));
  const name = str => E.describe(score(str)).replace(/^an? /, m => m.toLowerCase());
  const H = { cards, parse, score, name, esc, E, st: () => st };

  /* ---------- the card (bottom on a phone, right-hand side on a wide screen) ---------- */
  let scn = null, tk = 0, cur = null, game = null, hlSpec = [], hlTimer = 0, speakTok = 0;
  const chapters = () => PM.learn.chapters;
  const lc = () => $('#lcard');
  function dots() { const ch = chapters()[cur.c]; return ch.steps.map((_, i) => `<u class="${i < cur.s ? 'on' : i === cur.s ? 'cur' : ''}"></u>`).join(''); }
  function frame(title, html, o) {
    o = o || {}; const ch = chapters()[cur.c], t = teacher(); if (typeof html === 'function') html = html(H);
    lc().innerHTML = `<div class="lc-head"><img class="lc-av" src="${t.img}" alt=""><div><b>${esc(t.name)}</b><small>Chapter ${cur.c + 1} · ${esc(ch.title)}</small></div><span class="lc-dots">${dots()}</span><button class="lb ghost" id="lAgain" title="Restart this step" aria-label="Restart this step">↻</button></div>
      <div class="lc-body" id="lBody">${title ? `<h3>${title}</h3>` : ''}<div class="lc-text" id="lText" aria-live="polite">${html || ''}</div></div><div id="lExtra"></div>
      <div class="lc-foot"><button class="lb ghost" id="lBack" aria-label="Previous step">◂ Back</button><button class="lb go" id="lNext" ${o.wait ? 'disabled' : ''}>${o.next || 'Next ▸'}</button></div>`;
    $('#lBack').onclick = () => back(); $('#lAgain').onclick = () => go(cur.c, cur.s);
    $('#lNext').onclick = () => { if (!$('#lNext').disabled) { S && S.check && S.check(); (o.onNext || adv)(); } };
    $('#lPill').textContent = `Ch ${cur.c + 1} · ${cur.s + 1}/${ch.steps.length}`;
    glx(); try { const hh = $('#lBody h3'); if (hh) { hh.tabIndex = -1; hh.focus({ preventScroll: true }); } } catch (e) { }
    if (o.say !== false) speak(html);
  }
  /* lesson terms that carry a glossary tip become tappable (the glossary only opens on tap for .gl) */
  function glx() { $$('#lcard [data-g]').forEach(e => { if (!e.classList.contains('gl')) { e.classList.add('gl'); e.tabIndex = 0; } }); }
  const setNext = (label, fn, dis) => { const b = $('#lNext'); if (!b) return; b.textContent = label || 'Next ▸'; b.disabled = !!dis; b.onclick = () => { if (!b.disabled) { S && S.check && S.check(); (fn || adv)(); } }; };
  const setText = (title, html) => { const b = $('#lBody'); if (!b) return; if (scn) { if (scn.rv >= 0) reviewEnd(true); scn.hist.push({ t: title || (b.querySelector('h3') && b.querySelector('h3').innerHTML) || '', s: html, h: null }); } b.querySelector('h3') ? (title ? b.querySelector('h3').innerHTML = title : 0) : (title && b.insertAdjacentHTML('afterbegin', `<h3>${title}</h3>`)); $('#lText').innerHTML = html; $('#lExtra').innerHTML = ''; b.scrollTop = 0; glx(); speak(html); };

  /* ---------- reading aloud (optional) ---------- */
  const GL = { '♠': ' spades', '♥': ' hearts', '♦': ' diamonds', '♣': ' clubs', '÷': ' divided by ', '≈': ' about ', '→': ' then ', '≠': ' is not ', '×': ' times ', '·': ', ', '▸': '', '◂': '' };
  const plain = h => String(h).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/[♠♥♦♣÷≈→≠×·▸◂]/g, c => GL[c]).replace(/\bUTG\b/g, 'under the gun').replace(/\bBTN\b/g, 'button').replace(/\bSB\b/g, 'small blind').replace(/\bBB\b/g, 'big blind').replace(/\$(\d+)/g, '$1 dollars').replace(/\s+/g, ' ').trim();
  function speak(html) {
    speakTok++; try { speechSynthesis.cancel(); } catch (e) { } if (!st.voice || !root.speechSynthesis || !html) return;
    const t = teacher(), u = new SpeechSynthesisUtterance(plain(html)); u.pitch = t.pitch || 1; u.rate = Math.min(1.05, (t.rate || 1) * .98); u.volume = .95;
    try { const vs = speechSynthesis.getVoices(); const v = vs.find(x => /^en[-_]US/i.test(x.lang) && /Samantha|Google US|Aaron|Alex|Daniel/i.test(x.name)) || vs.find(x => /^en/i.test(x.lang)); if (v) u.voice = v; speechSynthesis.speak(u); } catch (e) { }
  }

  /* ---------- spotlight rings ---------- */
  function targets(t) {
    const seat = i => UI.seatEl(+i);
    let m;
    if (t === 'hole') return $$('.seat.hero .hole .card');
    if (t === 'pot') return [$('#potBox')]; if (t === 'btn') return $$('#table .seat .tag').filter(e => /BTN/.test(e.textContent)).slice(0, 1); if (t === 'dealer') return [$('.dealerFig')];
    if (t === 'board') { const c = $$('#board .card'); return c.length ? c : [$('#board')]; }
    if ((m = /^board:(\d)-(\d)$/.exec(t))) return $$('#board .card').slice(+m[1], +m[2] + 1);
    if ((m = /^board:(\d)$/.exec(t))) return $$('#board .card').slice(+m[1], +m[1] + 1);
    if ((m = /^seat:(\d+)$/.exec(t))) { const d = seat(m[1]); return d ? [$('.plate', d)] : []; }
    if ((m = /^cards:(\d+)$/.exec(t))) { const d = seat(m[1]); return d ? $$('.hole .card', d) : []; }
    if ((m = /^bet:(\d+)$/.exec(t))) return [$$('#table > .bet')[+m[1]]];
    if ((m = /^stack:(\d+)$/.exec(t))) return [$$('#table > .rackwrap')[+m[1]]];
    if (t === 'actions') return [];
    return [];
  }
  function drawHl() {
    const box = $('#lhl'), tb = $('#table'); if (!box || !tb) return; const tr = tb.getBoundingClientRect(); let k = 0;
    hlSpec.forEach(sp => {
      const els = targets(sp.t).filter(e => e && e.getBoundingClientRect().width > 2); if (!els.length) return;
      let l = 1e9, t = 1e9, r = -1e9, b = -1e9; els.forEach(e => { const q = e.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); });
      let d = box.children[k++]; if (!d) { d = document.createElement('div'); box.appendChild(d); }   // rings are reused, so the pulse animation is never restarted
      const cls = 'hl' + (sp.round ? ' round' : ''), pad = sp.pad == null ? 5 : sp.pad, css = `left:${Math.round(l - tr.left - pad)}px;top:${Math.round(t - tr.top - pad)}px;width:${Math.round(r - l + pad * 2)}px;height:${Math.round(b - t + pad * 2)}px`, lab = sp.lbl ? `<em class="${t - tr.top < 34 ? 'below' : ''}">${esc(sp.lbl)}</em>` : '';
      if (d.className !== cls) d.className = cls; if (d.getAttribute('style') !== css) d.style.cssText = css; if (d.innerHTML !== lab) d.innerHTML = lab;
    });
    while (box.children.length > k) box.lastChild.remove();
  }
  function hl(list) { const prev = JSON.stringify(hlSpec); if (scn && scn.hist.length && scn.rv < 0 && !scn.hist[scn.hist.length - 1].h) scn.hist[scn.hist.length - 1].h = (list || []).slice(); hlSpec = (list || []).map(x => typeof x === 'string' ? { t: x } : x); if (JSON.stringify(hlSpec) !== prev) { const b = $('#lhl'); if (b) b.innerHTML = ''; } clearInterval(hlTimer); drawHl(); if (hlSpec.length) hlTimer = setInterval(drawHl, 240); else { const b = $('#lhl'); if (b) b.innerHTML = ''; } }

  /* ---------- flow ---------- */
  const lastStep = () => { const cs = chapters(); return cur.c === cs.length - 1 && cur.s === cs[cur.c].steps.length - 1; };
  function adv() { const cs = chapters(), ch = cs[cur.c]; if (cur.s < ch.steps.length - 1) return go(cur.c, cur.s + 1); st.done[ch.id] = true; save(); if (cur.c === cs.length - 1) return graduate(); chapterDone(cur.c); }
  function reviewShow(i) {
    const h = scn.hist[i], b = $('#lBody'); scn.rv = i; if (b.querySelector('h3')) b.querySelector('h3').innerHTML = h.t; $('#lText').innerHTML = h.s; b.scrollTop = 0; glx(); hl(h.h || []); speak(h.s);
    const nb = $('#lNext'); nb.disabled = false; nb.textContent = 'Continue ▸'; nb.onclick = () => { if (i + 1 >= scn.hist.length - 1) reviewEnd(); else { scn.rv = i + 1; reviewShow(i + 1); } };
    $('#lcard').classList.add('rv');
  }
  function reviewEnd(drop) {
    const L = scn.live; scn.rv = -1; $('#lcard').classList.remove('rv'); if (!L) return;
    if (!drop) { const b = $('#lBody'); if (b.querySelector('h3')) b.querySelector('h3').innerHTML = L.t; $('#lText').innerHTML = L.s; $('#lExtra').innerHTML = ''; $('#lExtra').appendChild(L.ex); const nb = $('#lNext'); nb.textContent = L.nt; nb.disabled = L.nd; nb.onclick = L.no; hl(L.h); glx(); speak(L.s); }
    scn.live = null;
  }
  function back() {
    if (scn && scn.hist.length > 1) {
      if (scn.rv < 0) { const b = $('#lBody'), nb = $('#lNext'), ex = $('#lExtra'), fr = document.createDocumentFragment(); while (ex.firstChild) fr.appendChild(ex.firstChild); scn.live = { t: b.querySelector('h3') ? b.querySelector('h3').innerHTML : '', s: $('#lText').innerHTML, ex: fr, nt: nb.textContent, nd: nb.disabled, no: nb.onclick, h: hlSpec.slice() }; return reviewShow(scn.hist.length - 2); }
      if (scn.rv > 0) return reviewShow(scn.rv - 1);
    }
    if (cur.s > 0) return go(cur.c, cur.s - 1); if (cur.c > 0) return go(cur.c - 1, chapters()[cur.c - 1].steps.length - 1); }
  function stop() { tk++; try { UI.halt && UI.halt(); } catch (e) { } hl([]); try { speechSynthesis.cancel(); } catch (e) { } try { PM.fx && PM.fx.clear && PM.fx.clear(); } catch (e) { } }
  function go(c, s) {
    c = Math.max(0, Math.min(chapters().length - 1, Number.isInteger(c) ? c : 0)); s = Math.max(0, Math.min(chapters()[c].steps.length - 1, Number.isInteger(s) ? s : 0));
    stop(); scn = null; lc().classList.remove('rv'); const my = tk; cur = { c, s }; st.at = { c, s, id: chapters()[c].id }; save(); const step = chapters()[c].steps[s];
    const stage = $('#lstage'); stage.classList.add('hidden'); stage.innerHTML = '';
    const K = KINDS[step.k]; if (!K) { console.error('unknown step', step); return adv(); }
    K(step, my);
  }
  const fitStage = () => { const s = $('#lstage'), t = $('#table'), w = $('#tableWrap'); if (!s || !t || !w) return; const a = t.getBoundingClientRect(), b = w.getBoundingClientRect(); s.style.cssText = `left:${a.left - b.left}px;top:${a.top - b.top}px;width:${a.width}px;height:${a.height}px`; };
  const showStage = (html) => { const s = $('#lstage'); s.innerHTML = `<div class="st-in">${html}</div>`; fitStage(); s.classList.remove('hidden'); s.scrollTop = 0; return s; };
  const quip = q => { if (q) try { UI.dsay(q, 4200); } catch (e) { } };

  /* ---------- step kinds ---------- */
  const KINDS = {
    /* words on the card, with an optional picture on the felt */
    card(step) {
      frame(step.t, step.s, { next: step.n });
      if (step.vis) showStage(typeof step.vis === 'function' ? step.vis(H) : step.vis);
      if (step.q) quip(step.q);
    },
    ladder(step) {
      frame(step.t, step.s); const rows = step.rows; let seen = 0;
      showStage(`<div class="ladder">${rows.map((r, i) => `<button class="rung" data-i="${i}"><span class="n">${rows.length - i}</span><span><b>${esc(r.n)}</b><small>${esc(r.d)}</small></span><span class="rc">${r.ex ? cards(r.ex).replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '') : ''}</span><span class="more">${r.more}${r.odds ? ` <span class="odds">· ${esc(r.odds)}</span>` : ''}</span></button>`).join('')}</div>`);
      $$('#lstage .rung').forEach(b => b.onclick = () => { const was = b.classList.contains('open'); $$('#lstage .rung').forEach(x => x.classList.remove('open')); if (!was) { b.classList.add('open'); if (!b.classList.contains('seen')) { b.classList.add('seen'); seen++; } } S && S.chip && S.chip(1); setNext(seen >= rows.length ? 'Next ▸' : `Tap at least 4 (${seen}/${rows.length}) · all of them is better`, adv, seen < Math.min(rows.length, 4)); if (seen >= rows.length) $('#lNext').disabled = false; });
      setNext(`Tap the hands to see them (0/${rows.length})`, adv, true);
    },
    quiz(step) {
      frame(step.t, step.s, { wait: true, next: 'Next ▸' }); let done = false;
      showStage(`<div class="qz">${step.vis ? (typeof step.vis === 'function' ? step.vis(H) : step.vis) : ''}<p class="q">${step.q}</p><div class="opts">${step.opts.map((o, i) => `<button class="lb" data-i="${i}">${o.l}</button>`).join('')}</div></div>`);
      $$('#lstage .opts .lb').forEach(b => b.onclick = () => { if (done) return; const o = step.opts[+b.dataset.i]; if (o.ok) { done = true; b.classList.add('good'); S && S.win && S.win(); setText(step.t, (step.ok || '') + `<span class="yes">${o.why || ''}</span>`); setNext('Next ▸', adv, false); } else { b.classList.add('bad'); b.disabled = true; $('#lText').insertAdjacentHTML('beforeend', `<span class="oops">${o.why || 'Not quite. Have another go.'}</span>`); $('#lBody').scrollTop = 1e5; } });
    },
    /* which hand wins? scored by the real evaluator */
    pick(step) {
      frame(step.t, step.s, { wait: true }); let done = false;
      const sc = step.hands.map(h => score(h.h + ' ' + step.board)), best = Math.max.apply(null, sc), winners = sc.map((v, i) => v === best ? i : -1).filter(i => i >= 0), tie = winners.length > 1;
      const bestFive = (h) => { const all = parse(h + ' ' + step.board); let b = -1, pk = null; for (let a = 0; a < all.length; a++) for (let c = a + 1; c < all.length; c++) { const x = all.filter((_, i) => i !== a && i !== c); if (x.length === 5) { const v = E.evalCards(x); if (v > b) { b = v; pk = x; } } } return pk || all; };
      showStage(`<div class="qz"><p class="q">${step.q || 'Who wins?'}</p><div class="board" id="pkBoard">${cards(step.board).replace(/^<div class="row">|<\/div>$/g, '')}</div><div class="hands">${step.hands.map((h, i) => `<button class="who" data-i="${i}"><b>${esc(h.n)}</b>${cards(h.h)}<small></small></button>`).join('')}</div>${step.split !== false ? '<button class="lb" id="pkTie">It\'s a split pot</button>' : ''}</div>`);
      const reveal = (pickedIdx) => {
        done = true; const ok = tie ? pickedIdx === -1 : winners[0] === pickedIdx;
        $$('#lstage .who').forEach((w, i) => { const v = sc[i]; w.querySelector('small').textContent = E.describe(v).replace(/^a /, ''); { const cl = winners.includes(i) ? (tie ? 'tie' : 'good') : (i === pickedIdx ? 'bad' : ''); if (cl) w.classList.add(cl); } const five = bestFive(step.hands[i].h).map(c => c); $$('.card', w).forEach((el, k) => el.classList.toggle('mute', !five.includes(parse(step.hands[i].h)[k]))); });
        $$('#pkBoard .card').forEach((el, k) => { const used = winners.some(wi => bestFive(step.hands[wi].h).includes(parse(step.board)[k])); el.classList.toggle('mute', !used); });
        const why = tie ? `That's a <b>split</b>: both players make ${E.describe(best).replace(/^a /, '')} with the same five cards, so the pot is chopped.` : `<b>${esc(step.hands[winners[0]].n)}</b> wins with ${E.describe(best).replace(/^a /, '')}.`;
        setText(step.t, (ok ? '<span class="yes">Yes! ' : '<span class="oops">Not this time. ') + why + '</span>' + (step.why ? `<p style="margin-top:8px">${step.why}</p>` : '')); if (ok) S && S.win && S.win(); st.quiz[step.id || 'x'] = ok ? 1 : 0; save(); setNext('Next ▸', adv, false);
      };
      $$('#lstage .who').forEach(w => w.onclick = () => { if (!done) reveal(+w.dataset.i); }); const t = $('#pkTie'); if (t) t.onclick = () => { if (!done) reveal(-1); };
    },
    flip(step) {
      frame(step.t, step.s); let seen = 0;
      showStage(`<div class="flips">${step.items.map(it => `<button class="flip"><span class="fi"><span class="ff"><b>${it.h}</b><small>${it.sub || 'tap to flip'}</small></span><span class="fb"><b style="color:#f4e3b0">${it.h}</b><br>${it.b}</span></span></button>`).join('')}</div>`);
      $$('#lstage .flip').forEach(f => f.onclick = () => { f.classList.toggle('on'); if (!f.classList.contains('seen')) { f.classList.add('seen'); seen++; } S && S.chip && S.chip(1); });
    },
    calc(step) {
      frame(step.t, step.s, {});
      showStage(`<div class="calc"><label><span>Pot</span><input type="range" id="cP" min="4" max="200" value="20" step="2"><output id="oP">$20</output></label><label><span>Their bet</span><input type="range" id="cB" min="1" max="150" value="10" step="1"><output id="oB">$10</output></label><div class="bar"><i id="cBar"></i></div><div class="res" id="cRes"></div></div>${step.after || ''}`);
      const upd = () => { const P = +$('#cP').value, B = +$('#cB').value, need = B / (P + B + B) * 100; $('#oP').textContent = '$' + P; $('#oB').textContent = '$' + B; $('#cBar').style.width = Math.min(100, need) + '%'; $('#cRes').innerHTML = `Pot before their bet <b>$${P}</b>, they bet <b>$${B}</b>.<br>You pay <b>$${B}</b> to win <b>$${P + B + B}</b>: you must win <b>${need.toFixed(0)}%</b> of the time to break even.`; };
      $('#cP').oninput = $('#cB').oninput = upd; upd();
    },
    scene(step, my) { runScene(step, my); }
  };

  /* ---------- scenes: a real hand, rigged and narrated ---------- */
  const ACT = { fold: { type: 'fold' }, check: { type: 'check' }, call: { type: 'call' } };
  function toAct(a) { if (typeof a === 'object') return a; if (ACT[a]) return ACT[a]; const m = /^(?:raise|bet):(\d+)$/.exec(a); if (m) return { type: 'raise', to: +m[1] }; if (a === 'allin') return { type: 'raise', to: Infinity }; return ACT.call; }
  function label(o, info) {
    const m = /^(?:raise|bet):(\d+)$/.exec(o);
    if (o === 'fold') return ['Fold', 'fold']; if (o === 'check') return ['Check', 'call']; if (o === 'call') return [`Call ${UI.fmt(info.toCall)}`, 'call'];
    if (m) return [(info.currentBet ? 'Raise to ' : 'Bet ') + UI.fmt(+m[1]), 'raise']; if (o === 'allin') return [`All-in ${UI.fmt(info.stack + info.bet)}`, 'raise']; return [o, ''];
  }
  const keyOf = o => /^(raise|bet):/.test(o) ? 'raise' : o;
  async function runScene(step, my) {
    const sp = step.scene, bots = sp.bots || ['ana', 'gus', 'chad'], n = bots.length + 1, btn = sp.button == null ? 0 : sp.button, stacks = sp.stacks || [];
    const seats = [{ name: 'You', isHuman: true, stack: stacks[0] || sp.stack || 200 }].concat(bots.map((id, i) => { const p = PM.AI.byId[id] || PM.AI.ROSTER[i]; return { name: p.name, persona: p, stack: stacks[i + 1] || sp.stack || 200, face: p.id }; }));
    const beats = (step.beats || []).map(b => Object.assign({}, b)), script = {}, heroQ = (sp.hero || []).slice(); Object.keys(sp.script || {}).forEach(k => script[k] = sp.script[k].slice());
    const deck = PM.learn.rigDeck(sp, n, btn); let heroPick = null;
    const check = () => { if (my !== tk) throw new PM.Abort(); }; scn = { hist: [], rv: -1, live: null }; scn.hist.push({ t: step.t, s: typeof step.s === 'function' ? step.s(H) : step.s, h: [] });
    UI.cfg.speed = 1; UI.cfg.commentary = 'text'; UI.cfg.showHand = false; UI.cfg.reveal = !!sp.reveal; UI.cfg.hud = false; UI.cfg.profiles = false;
    game = new PM.Game({ sb: (sp.blinds || [1, 2])[0], bb: (sp.blinds || [1, 2])[1], seats, button: (btn + n - 1) % n, makeDeck: () => deck.slice(), hooks: { event: onEvent, act: onAct } });
    game.dealer = PM.dealers.byId[sp.dealer || st.teacher] || PM.dealers.byId.pearl; PM.game = game; document.body.dataset.room = 'vegas';
    UI.setDealer(game.dealer); UI.init(game); $('#lstage').classList.add('hidden');
    frame(step.t, step.s, { wait: !!step.autostart, next: step.n || 'Deal the cards ▸', onNext: () => { play(); } }); if (step.q) quip(step.q);
    if (step.vis && !step.autostart) showStage(typeof step.vis === 'function' ? step.vis(H) : step.vis);
    let started = false;
    async function play() {
      if (started) return; started = true; $('#lstage').classList.add('hidden'); hl([]); setNext('…', null, true);
      try { await game.playHand(); check(); const eb = beats.find(b => b.on === 'end' && !b.used); if (eb) { eb.used = true; await beat(eb, {}, true); } else setNext('Next ▸', adv, false); } catch (e) { if (!(e instanceof PM.Abort)) console.error(e); }
    }
    if (step.autostart) play();
    async function onEvent(type, d) {
      check(); await UI.onEvent(type, d); check();
      const keys = PM.learn.eventKeys(type, d);
      let b; while ((b = PM.learn.nextBeat(beats, keys, game.street))) { b.used = true; const r = await beat(b, d, !!b.cut); check(); if (type === 'turn' && d.seat.isHuman && b.ask) heroPick = r; }
    }
    async function onAct(seat, info) {
      check(); if (seat.isHuman) { const a = heroPick || toAct(heroQ.shift() || (info.toCall ? 'call' : 'check')); heroPick = null; return a; }
      await UI.sleep(650); check(); const q = script[seat.id], a = q && q.length ? q.shift() : (info.toCall > 0 ? 'call' : 'check'); return toAct(a);
    }
    /* one narrated moment: text, spotlights, and either a Next button or a question */
    function beat(b, d, isEnd) {
      return new Promise(res => {
        if (b.t || b.s) setText(b.t || $('#lBody h3') && $('#lBody h3').innerHTML, b.s || ''); hl(b.hl); quip(b.q);
        if (b.ask) return ask(b.ask, d.info, res);
        if (isEnd) return setNext(b.n || 'Next ▸', adv, false);   // the last word of a scene: the game stops here
        if (b.auto) return setTimeout(res, b.auto);
        setNext(b.n || 'Continue ▸', () => { hl([]); setNext('…', null, true); res(); }, false);
      });
    }
    function ask(a, info, res) {
      const right = [].concat(a.right || []), ex = $('#lExtra'); let tries = 0, done = false;
      ex.innerHTML = '<div class="lc-opts">' + a.opts.map((o, i) => { const l = label(o, info); return `<button class="lb ${l[1]}" data-o="${esc(o)}">${esc(l[0])}</button>`; }).join('') + '</div>'; setNext('Choose a move', null, true);
      $$('.lc-opts .lb', ex).forEach(btn => btn.onclick = () => {
        if (done) return; const o = btn.dataset.o, k = keyOf(o), good = a.free || right.includes(o) || right.includes(k);
        const fb = (a.fb || {})[o] || (a.fb || {})[k];
        if (good) { done = true; btn.classList.add('good'); $$('.lc-opts .lb', ex).forEach(x => x.disabled = true); S && S.win && S.win(); const tx = $('#lText'); tx.insertAdjacentHTML('beforeend', `<span class="yes">${fb || a.ok || 'Right.'}</span>`); $('#lBody').scrollTop = 1e5; hl(a.hlOk || []); setNext(a.go || 'Make the move ▸', () => { hl([]); setNext('…', null, true); res(toAct(o)); }, false); }
        else { tries++; btn.classList.add('bad'); btn.disabled = true; $('#lText').insertAdjacentHTML('beforeend', `<span class="oops">${fb || 'Not the best choice here. Have another look.'}</span>`); $('#lBody').scrollTop = 1e5; if (tries >= 2 && right.length) { const rb = $$('.lc-opts .lb', ex).find(x => right.includes(x.dataset.o) || right.includes(keyOf(x.dataset.o))); if (rb) rb.classList.add('good'); } }
      });
    }
  }

  /* ---------- menu, placement, resume, graduation ---------- */
  const sheet = html => { const m = $('#modal'), s = $('#sheet'); s.className = 'sheet lsheet'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true'); s.innerHTML = html; m.classList.remove('hidden'); const f = $('h2', s); if (f) { f.tabIndex = -1; f.focus({ preventScroll: true }); } return s; };
  const closeSheet = () => $('#modal').classList.add('hidden');
  const totalMin = () => chapters().reduce((a, c) => a + c.min, 0);
  function menu() {
    const cs = chapters(), parts = [['hands', 'Part 1 · The hands'], ['holdem', "Part 2 · Texas Hold'em"]];
    const html = parts.map(([p, ttl]) => `<h4>${ttl}</h4>` + cs.map((c, i) => c.part === p ? `<button class="mi ${st.done[c.id] ? 'done' : ''} ${cur && cur.c === i ? 'cur' : ''}" data-c="${i}"><span class="no">${st.done[c.id] ? '✓' : i + 1}</span><span><b>${esc(c.title)}</b><small>${esc(c.blurb)}</small></span><em>${c.min} min</em></button>` : '').join('')).join('');
    const s = sheet(`<h2>All lessons</h2><p class="lead">Jump to anything. Your place is saved automatically, so leave whenever you like.</p><div class="mn">${html}</div><div class="big2"><button class="lb" id="mCheat">📋 Cheat sheet</button><button class="lb" id="mGloss">? Glossary</button></div><button class="lb" id="mClose" style="width:100%">Close</button>`);
    $('#mCheat', s).onclick = cheat; $('#mGloss', s).onclick = glossary;
    $$('.mi', s).forEach(b => b.onclick = () => { closeSheet(); go(+b.dataset.c, 0); }); $('#mClose', s).onclick = closeSheet;
  }
  function chapterDone(c) {
    const cs = chapters(), nx = cs[c + 1]; if (!nx) return graduate(); S && S.win && S.win(); try { PM.fx.sparkles(innerWidth / 2, innerHeight / 3, 120, 60); } catch (e) { }
    stop(); $('#lstage').classList.add('hidden'); hl([]);
    const s = sheet(`<h2>Chapter ${c + 1} done ✓</h2><p class="lead"><b>${esc(cs[c].title)}.</b> ${esc(cs[c].wrap || 'Nicely done.')}</p><p class="lead" style="color:#9fe0b6">Up next: <b>${esc(nx.title)}</b></p><div class="big2"><button class="lb go" id="cNext" style="margin:0">Keep going ▸</button><button class="lb" id="cMenu">All lessons</button></div><button class="lb ghost" id="cRe" style="width:100%">↻ Replay this chapter</button>`);
    $('#cNext', s).onclick = () => { closeSheet(); go(c + 1, 0); }; $('#cMenu', s).onclick = menu; $('#cRe', s).onclick = () => { closeSheet(); go(c, 0); };
    st.at = { c: c + 1, s: 0 }; save();
  }
  function graduate() {
    stop(); st.grad = true; st.done.__all = true; save(); S && S.win && S.win(); try { PM.fx.sparkles(innerWidth / 2, innerHeight / 3, 160, 80); PM.fx.coins && PM.fx.coins(innerWidth / 2, innerHeight / 2, 20); } catch (e) { }
    const s = sheet(`<div class="badge">♠</div><h2 style="text-align:center">You can play Texas Hold'em</h2><p class="lead" style="text-align:center">That's the whole game. You know the hands, the rounds, the moves, the odds, the etiquette and the traps. The rest is practice, and the practice room is next door with a coach and some very opinionated opponents.</p><div class="big2"><a class="lb go" href="poker.html" style="margin:0;text-decoration:none;text-align:center">Play at the real table ▸</a><button class="lb" id="gMenu">Replay a chapter</button></div>`);
    $('#gMenu', s).onclick = menu;
  }
  function glossary() { const groups = PM.gloss.listAll(), rd = q => { q = (q || '').toLowerCase(); return Object.entries(groups).map(([gn, it]) => { const rows = it.filter(([k, v]) => !q || (v[0] + ' ' + v[1]).toLowerCase().includes(q)); return rows.length ? `<h4>${gn}</h4>` + rows.map(([k, v]) => `<div style="margin:0 0 8px"><b style="color:#f4e3b0;font:700 13px Inter">${v[0]}</b><div style="font:500 12.5px/1.45 Inter;color:#cfe0d5">${v[1]}</div></div>`).join('') : ''; }).join('') || '<p class="lead">No matches.</p>'; };
      const sh = sheet(`<h2>Poker glossary</h2><input id="gq" placeholder="Search terms…" autocomplete="off" style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #ffffff30;background:#0006;color:#fff;font:500 14px Inter;margin-bottom:8px"><div class="mn" id="gl">${rd('')}</div><button class="lb" id="gx" style="width:100%;margin-top:10px">Close</button>`); $('#gq', sh).oninput = e => { $('#gl', sh).innerHTML = rd(e.target.value); }; $('#gx', sh).onclick = closeSheet; }
  function cheat() {
    const s = sheet(`<h2>Cheat sheet 📋</h2><div class="cheat"><h4>Hands, best to worst</h4><table>${PM.learn.cheatHands.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table><h4>A hand in order</h4><table>${PM.learn.cheatFlow.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table><h4>Your moves</h4><table>${PM.learn.cheatMoves.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table></div><button class="lb" id="chX" style="width:100%">Close</button>`);
    $('#chX', s).onclick = closeSheet;
  }
  function welcome() {
    const t = teacher(), seen = !!(st.at || st.level), cs = chapters();
    if (seen && st.at && !st.grad) {
      const c = cs[st.at.c], s = sheet(`<h2>Welcome back</h2><p class="lead">You were in <b>Chapter ${st.at.c + 1}: ${esc(c.title)}</b>, step ${st.at.s + 1} of ${c.steps.length}. I kept your seat warm.</p><div class="big2"><button class="lb go" id="wGo" style="margin:0">Pick up where I left off ▸</button><button class="lb" id="wMenu">Choose a lesson</button></div><button class="lb ghost" id="wRe" style="width:100%">Start over from the very beginning</button>`);
      $('#wGo', s).onclick = () => { closeSheet(); go(st.at.c, st.at.s); }; $('#wMenu', s).onclick = menu; $('#wRe', s).onclick = () => { st.done = {}; st.at = null; st.level = null; st.grad = false; save(); welcome(); }; return;
    }
    const s = sheet(`<div style="display:flex;gap:12px;align-items:center;margin-bottom:6px"><img class="lc-av" style="width:54px;height:54px" src="${t.img}" alt=""><div><h2 style="margin:0">Learn Texas Hold'em</h2><div class="lead" style="margin:0;color:#a8bdb0;font-size:12.5px">With ${esc(t.name)} · about ${totalMin()} minutes · go at your own pace</div></div></div><p class="lead">No experience needed, and no judgment either. We'll play real hands on the real table. You can leave at any moment and I'll remember where you were.</p><p class="lead"><b>One question first:</b> do you already know the poker hands, like a flush beats a straight and a full house beats a flush?</p><div class="big2"><button class="lb" id="pYes">Yes, I know the hands<br><small style="font-weight:500;opacity:.75">Start with the Hold'em rules</small></button><button class="lb" id="pNo">No, start from zero<br><small style="font-weight:500;opacity:.75">Begin with the hands</small></button></div><button class="lb ghost" id="pTest" style="width:100%">Not sure. Test me (3 quick questions)</button>`);
    const start = (lvl) => { st.level = lvl; save(); closeSheet(); go(lvl === 'holdem' ? chapters().findIndex(c => c.part === 'holdem') : 0, 0); };
    $('#pYes', s).onclick = () => start('holdem'); $('#pNo', s).onclick = () => start('hands'); $('#pTest', s).onclick = placement;
  }
  function placement() {
    const Q = PM.learn.placement; let i = 0, ok = 0;
    const ask = () => { const q = Q[i], s = sheet(`<h2>Quick check ${i + 1}/${Q.length}</h2>${q.vis ? `<div class="st-in" style="--cw:42px;margin:6px 0">${q.vis(H)}</div>` : ''}<p class="lead">${q.q}</p><div class="opts" style="flex-direction:column">${q.opts.map((o, k) => `<button class="lb" data-k="${k}">${o}</button>`).join('')}</div>`);
      $$('.opts .lb', s).forEach(b => b.onclick = () => { if (+b.dataset.k === q.ok) ok++; i++; if (i < Q.length) ask(); else { done(ok >= 2); } }); };
    const done = (pass) => { const s = sheet(`<h2>${ok} of ${Q.length}</h2><p class="lead">${pass ? "Solid. You've got the hands down, so we'll skip straight to how Hold'em works. (Chapters 1 to 4 stay in the menu if you want a refresher.)" : "A little rust, and that's completely normal. We'll start with the hands, and it goes fast."}</p><button class="lb go" id="rGo" style="width:100%">${pass ? "Start with Hold'em ▸" : 'Start with the hands ▸'}</button>`); $('#rGo', s).onclick = () => { st.level = pass ? 'holdem' : 'hands'; save(); closeSheet(); go(pass ? chapters().findIndex(c => c.part === 'holdem') : 0, 0); }; };
    ask();
  }

  /* ---------- boot ---------- */
  function init() {
    PM.learn.helpers = H; PM.learn.chapters = PM.learn.build(H);
    try { PM.fx.enable(true); PM.fx.theme('vegas'); } catch (e) { } S.set(true); document.body.dataset.room = 'vegas';
    $('#bMenu').onclick = menu; $('#bCheat').onclick = cheat; const v = $('#bVoice'); v.textContent = st.voice ? '🔊' : '🔇'; v.onclick = () => { st.voice = !st.voice; v.textContent = st.voice ? '🔊' : '🔇'; save(); if (!st.voice) try { speechSynthesis.cancel(); } catch (e) { } else { const b = $('#lText'); if (b) speak(b.innerHTML); } };
    document.body.insertAdjacentHTML('afterbegin', G.DEFS); try { PM.gloss.init(); } catch (e) { }
    $('#bGloss').onclick = glossary;
    document.addEventListener('pointerdown', () => { try { S.unlock && S.unlock(); } catch (e) { } }, { once: true });
    $('#modal').addEventListener('click', e => { if (e.target === $('#modal') && cur) closeSheet(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeSheet(); });
    document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.target.closest('button,a,input') && $('#modal').classList.contains('hidden')) { const n = $('#lNext'); if (n && !n.disabled) n.click(); } });
    addEventListener('resize', () => { drawHl(); fitStage(); }); try { new ResizeObserver(fitStage).observe($('#table')); } catch (e) { }
    const dummy = new PM.Game({ sb: 1, bb: 2, seats: [{ name: 'You', isHuman: true, stack: 200 }, { name: 'Ana', persona: PM.AI.byId.ana, stack: 200, face: 'ana' }, { name: 'Gus', persona: PM.AI.byId.gus, stack: 200, face: 'gus' }] }); dummy.dealer = teacher(); UI.setDealer(dummy.dealer); UI.init(dummy);   // an empty table behind the welcome sheet
    if (st.at) { let i = chapters().findIndex(c => c.id === st.at.id); if (i < 0 && Number.isInteger(st.at.c) && !st.at.id) i = st.at.c; const ch = chapters()[i]; if (ch && Number.isInteger(st.at.s) && st.at.s >= 0 && st.at.s < ch.steps.length) st.at = { c: i, s: st.at.s, id: ch.id }; else st.at = null; }
    const q = new URLSearchParams(location.search), jump = q.get('c');
    if (jump !== null && /^\d{1,2}$/.test(jump) && chapters()[+jump]) go(+jump, /^\d{1,3}$/.test(q.get('s') || '') ? +q.get('s') : 0); else welcome();
    PM.learn.api = { go, adv, menu, state: () => st, cur: () => cur };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
