/* Learn Hold'em: every lesson is checked without a browser.
   - content is well formed (known step kinds, valid cards, every answer is one of the options)
   - every scripted scene is PLAYED through the real engine with its rigged deck, bots and your "right" answers, and every narrated beat must fire */
require('../js/core.js'); require('../js/preflop.js'); require('../js/odds.js'); require('../js/holdem.js'); require('../js/learn_content.js');
const PM = global.PM, L = PM.learn; let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const H = { cards: () => '', parse: s => PM.cards.parseHand(s), score: s => PM.eval.evalCards(PM.cards.parseHand(s)), name: () => '', esc: x => x, E: PM.eval, st: () => ({ quiz: {} }) };
const ch = L.build(H); const KINDS = ['card', 'ladder', 'quiz', 'pick', 'flip', 'calc', 'scene'];
const ACT = { fold: { type: 'fold' }, check: { type: 'check' }, call: { type: 'call' } };
const toAct = a => { if (typeof a === 'object') return a; if (ACT[a]) return ACT[a]; const m = /^(?:raise|bet):(\d+)$/.exec(a); if (m) return { type: 'raise', to: +m[1] }; return ACT.call; };
const cardsOk = s => { try { const c = PM.cards.parseHand(s); return c.length > 0 && c.every(x => Number.isInteger(x) && x >= 0 && x < 52) && new Set(c).size === c.length; } catch (e) { return false; } };

(async () => {
  ok(ch.length >= 14, 'there are chapters'); const ids = new Set();
  for (const c of ch) {
    ok(c.id && !ids.has(c.id), 'unique chapter id ' + c.id); ids.add(c.id); ok(['hands', 'holdem'].includes(c.part), c.id + ': part'); ok(c.title && c.blurb && c.min > 0 && c.steps.length, c.id + ': header');
    for (let si = 0; si < c.steps.length; si++) {
      const s = c.steps[si], tag = c.id + '#' + si;
      ok(KINDS.includes(s.k), tag + ': step kind ' + s.k); ok(s.t || s.k === 'quiz', tag + ': has a title');
      if (s.k === 'pick') { ok(cardsOk(s.board), tag + ': board cards'); const all = s.board + ' ' + s.hands.map(h => h.h).join(' '); ok(cardsOk(all), tag + ': pick cards are valid and not repeated'); ok(s.hands.length === 2, tag + ': two hands'); }
      if (s.k === 'quiz') { ok(s.opts.filter(o => o.ok).length === 1, tag + ': exactly one right answer'); }
      if (s.k === 'ladder') { ok(s.rows.length === 10, tag + ': ten hands'); s.rows.forEach((r, i) => ok(cardsOk(r.ex), tag + ': ladder row ' + i + ' cards')); }
      if (s.k === 'flip') ok(s.items.length >= 4, tag + ': flip items');
      if (s.k !== 'scene') continue;
      const sp = s.scene, bots = sp.bots || ['ana', 'gus', 'chad'], n = bots.length + 1, btn = sp.button == null ? 0 : sp.button;
      Object.keys(sp.hole || {}).forEach(k => ok(+k < n && cardsOk(sp.hole[k]), tag + ': hole cards for seat ' + k)); if (sp.board) ok(cardsOk(sp.board), tag + ': board');
      ok(cardsOk(Object.values(sp.hole || {}).join(' ') + ' ' + (sp.board || '')), tag + ': no card is dealt twice');
      for (const b of s.beats) { ok(b.on, tag + ': beat has a trigger'); if (b.ask) { const keys = b.ask.opts.map(o => /^(raise|bet):/.test(o) ? 'raise' : o); [].concat(b.ask.right || []).forEach(r => ok(b.ask.opts.includes(r) || keys.includes(r), tag + ': right answer ' + r + ' is on the menu')); ok(b.ask.free || [].concat(b.ask.right || []).length, tag + ': ask has an answer'); } }
      /* play it for real: once with every right answer, then once for every wrong or alternative answer, so no branch can stall or be mis-scripted */
      const asks = []; s.beats.forEach((b, bi) => { if (b.ask) b.ask.opts.forEach((o, oi) => asks.push([bi, oi])); });
      const variants = [null].concat(asks);
      for (const v of variants) {
        const vt = tag + (v ? ' [ask ' + v[0] + ' option ' + s.beats[v[0]].ask.opts[v[1]] + ']' : '');
        const beats = s.beats.map(b => Object.assign({}, b)), script = {}; Object.keys(sp.script || {}).forEach(k => script[k] = sp.script[k].slice()); const heroQ = (sp.hero || []).slice(); let pick = null, cut = false, game;
        class Stop extends Error { }
        const seats = [{ name: 'You', isHuman: true, stack: sp.stacks ? sp.stacks[0] : sp.stack || 200 }].concat(bots.map((id, i) => ({ name: id, stack: sp.stacks ? sp.stacks[i + 1] : sp.stack || 200 })));
        const deck = L.rigDeck(sp, n, btn); ok(deck.length === 2 * n + 8 && new Set(deck).size === deck.length, vt + ': deck has no repeats');
        game = new PM.Game({ sb: (sp.blinds || [1, 2])[0], bb: (sp.blinds || [1, 2])[1], seats, button: (btn + n - 1) % n, makeDeck: () => deck.slice(), hooks: {
          async event(type, d) { const keys = L.eventKeys(type, d); let b; while ((b = L.nextBeat(beats, keys, game.street))) { b.used = true; if (b.cut) { cut = true; throw new Stop(); } if (type === 'turn' && d.seat.isHuman && b.ask) { const a = b.ask, r = [].concat(a.right || []); if (!v && a.pot != null) ok(d.info.pot === a.pot, vt + ': the pot at this question is ' + d.info.pot + ', the text assumes ' + a.pot); const bi = s.beats.indexOf(s.beats.find(q => q.ask === a)), o = v && v[0] === bi ? a.opts[v[1]] : a.free ? a.opts[0] : a.opts.find(x => r.includes(x) || r.includes(/^(raise|bet):/.test(x) ? 'raise' : x)); pick = toAct(o); } } },
          async act(seat, info) {
            if (seat.isHuman) { const a = pick || toAct(heroQ.shift() || (info.toCall ? 'call' : 'check')); pick = null; return a; }
            const q = script[seat.id], a = q && q.length ? q.shift() : null;
            if (a == null) { if (!v && sp.script && sp.script[seat.id] && info.toCall > 0 && !s.dry) ok(false, vt + ': ' + seat.name + "'s script ran dry facing a bet, so they just call. Extend the script."); return toAct(info.toCall > 0 ? 'call' : 'check'); }
            if (!v) { if ((a === 'fold' || a === 'call') && !info.toCall) ok(false, vt + ': ' + seat.name + " is scripted to " + a + ' with nothing to call (the engine turns it into a check)'); if (a === 'check' && info.toCall) ok(false, vt + ': ' + seat.name + ' is scripted to check facing a bet (the engine folds them)'); }
            return toAct(a); } } });
        try { await game.playHand(); beats.forEach(b => { if (b.on === 'end') b.used = true; }); } catch (e) { if (!(e instanceof Stop)) { ok(false, vt + ': hand threw ' + e.message); } }
        if (!v) { const missed = beats.filter(b => !b.used); ok(!missed.length, vt + ': every beat fires' + (missed.length ? ' (never: ' + missed.map(b => b.on + (b.st ? '@' + b.st : '')).join(', ') + ')' : '')); const endBeat = beats.find(b => b.on === 'end'); if (endBeat) ok(!cut, vt + ': a scene with an "end" beat is not cut short'); }
      }
    }
  }
  const hs = ch.filter(c => c.part === 'holdem').length, hd = ch.filter(c => c.part === 'hands').length; ok(hs >= 8 && hd >= 3, 'both tracks exist (' + hd + ' + ' + hs + ')');
  console.log(fail ? fail + ' FAILED' : 'learn: all lessons check out (' + ch.length + ' chapters, ' + ch.reduce((a, c) => a + c.steps.length, 0) + ' steps)'); process.exit(fail ? 1 : 0);
})();
