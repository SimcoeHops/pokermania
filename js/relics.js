/* PokerMania relics: weird little achievements for the human player.
   Every player's own device checks their own hands (a friend at a host's table replays the same events), so this works the same in
   multiplayer with no extra messages. Earned relics live on this device only. Pop-ups are small, wait until the hand is over,
   and never cover the action buttons. */
(function (root) {
  'use strict';
  const PM = root.PM = root.PM || {}, E = PM.eval;
  const KEY = 'pokermania.relics.v1';
  /* id, name, one wacky line, how you get it, rarity (3 = rare, 1 = now and then) */
  const R = [
    ['r01', 'Bullets in the Chamber', 'Two aces, loaded. Try not to shoot your own foot.', 'Get dealt pocket aces.', 3],
    ['r02', 'Cursed Deuce', 'You won with seven-deuce. The curse works for you now.', 'Win a pot holding 7-2 of different suits.', 3],
    ['r03', 'Boat Show', 'A full house on the flop. Please admire the ship.', 'Flop a full house.', 3],
    ['r04', 'Four Walls', 'Four of a kind on the board. The room is just walls.', 'See four of a kind on the board at showdown.', 3],
    ['r05', 'Split Decision', 'You chopped it. Nobody wins, everybody sort of wins.', 'Split a pot.', 1],
    ['r06', 'Smoke and Mirrors', 'You bet the river with nothing and they folded. Illusion complete.', 'Bet the river with a missed hand and win without a showdown.', 1],
    ['r07', "Sheriff's Badge", 'You called the river with nothing and you were right. The law is on your side.', 'Call the river with just a high card and win.', 1],
    ['r08', 'Lightning in a Jar', 'You won the one you had no business winning.', 'Win a big pot after being behind on the flop or turn.', 1],
    ['r09', 'Last Rites', 'Someone left the table in a hurry. You were the reason.', 'Knock a player out of the game.', 1],
    ['r10', 'Door Slam', 'You shoved and everybody left the room.', 'Go all in before the flop and win without a fight.', 1],
    ["r11", "Monk's Vow", 'Ten folds in a row. Silence is a strategy.', 'Fold ten hands in a row.', 1],
    ['r12', 'Hat Trick', 'Three wins in a row. Nobody asked where the doves came from.', 'Win three hands in a row.', 1],
    ['r13', 'Rain Cloud', 'Five losses in a row. It follows you now. Name it.', 'Lose five hands in a row.', 1],
    ['r14', "Dragon's Hoard", 'A giant pot. Do not wake it.', 'Win a pot of 100 big blinds or more.', 1],
    ['r15', 'The Board Provides', 'The board played. You got dinner anyway.', 'Split a pot where the five board cards are the best hand.', 3],
    ['r16', 'Cursed Casserole', 'You lost with a full house or better. It happens. It stings.', 'Lose a showdown holding a full house or better.', 3],
    ['r17', 'Needle Threaded', 'A gutshot straight on the river. Impossible, and yet.', 'Complete an inside straight on the river and win.', 1],
    ['r18', 'Phoenix Ash', 'Back from the ashes and straight into a win.', 'Rebuy after going broke, then win the next hand.', 1],
    ['r19', 'Trap Door', 'Check, raise, collect. The floor opened under them.', 'Check, then raise on the same street, and win.', 1],
    ['r20', 'Rainbow Bridge', 'A straight flush. Tell no one. Tell everyone.', 'Make a straight flush.', 3]
  ];
  const BY = {}; R.forEach(r => { BY[r[0]] = { id: r[0], name: r[1], line: r[2], how: r[3], pri: r[4], img: 'assets/relics/' + r[0] + '.jpg' }; });

  const rk = c => c >> 2, cat = s => s >> 20;
  /** a straight made on the river that needed the middle card (an inside straight) */
  function inside(hole, board) {
    if (board.length !== 5) return false;
    const six = hole.concat(board.slice(0, 4)), all = hole.concat(board), has = (cs, r) => cs.some(c => rk(c) === r || (r === -1 && rk(c) === 12));
    if (cat(E.evalCards(six, 6)) >= 4) return false;
    for (let t = 12; t >= 3; t--) {
      let ok = true; for (let k = 0; k < 5; k++) if (!has(all, t - k)) { ok = false; break; }
      if (!ok) continue;
      const need = rk(board[4]) === 12 && t === 3 ? -1 : rk(board[4]);
      return need !== t && need !== t - 4 && need >= t - 3 && need <= t - 1;
    }
    return false;
  }

  /** which relics did this hand earn? `T` is the running state (streaks, flop flags) */
  function detect(game, d, T, drama) {
    const out = [], hero = game.seats[0]; if (!hero || !hero.isHuman || !hero.hole || hero.hole.length !== 2) return out;
    const hole = hero.hole, board = (d.board || game.board || []).slice(), log = game.log || [], awards = d.awards || [], res = d.results || [];
    const me = res.find(r => r.seat === hero), net = me ? me.net : 0, won = awards.some(a => a.seat === hero), inHand = !hero.folded && !hero.out;
    const sd = !!d.showdown && inHand, mine = (st, ty) => log.some(a => a.seat === hero.id && a.street === st && (Array.isArray(ty) ? ty.includes(a.type) : a.type === ty));
    const full = board.length === 5, score = inHand && full ? E.evalCards(hole.concat(board), 7) : -1, c = score < 0 ? -1 : cat(score), bscore = full ? E.evalCards(board, 5) : -1;
    const bump = id => { if (out.indexOf(id) < 0) out.push(id); };
    if (rk(hole[0]) === 12 && rk(hole[1]) === 12) bump('r01');
    if (won && net > 0 && ((rk(hole[0]) === 5 && rk(hole[1]) === 0) || (rk(hole[0]) === 0 && rk(hole[1]) === 5)) && (hole[0] & 3) !== (hole[1] & 3)) bump('r02');
    if (T.flopBoat) bump('r03');
    if (full && sd) { const cnt = {}; board.forEach(x => { cnt[rk(x)] = (cnt[rk(x)] || 0) + 1; }); if (Object.values(cnt).some(n => n === 4)) bump('r04'); }
    const chop = awards.some(a => a.seat === hero && awards.some(b => b !== a && b.seat !== hero && b.pot === a.pot && b.run === a.run));
    if (chop) { bump('r05'); if (sd && full && score === bscore) bump('r15'); }
    if (won && !d.showdown && full && mine('river', 'raise') && c >= 0 && c <= 1 && c <= cat(bscore)) bump('r06');
    if (won && sd && mine('river', 'call') && c === 0) bump('r07');
    if (won && drama && drama.kinds && drama.kinds.indexOf('bad_beat') >= 0 && drama.winner === hero) bump('r08');
    if (won && net > 0 && res.some(r => r.seat !== hero && r.net < 0 && r.end <= 0)) bump('r09');
    if (won && !d.showdown && board.length === 0 && hero.allIn && mine('preflop', 'raise')) bump('r10');
    if (T.foldRun === 10) bump('r11');
    if (T.winRun === 3) bump('r12');
    if (T.lossRun === 5) bump('r13');
    if (won && awards.reduce((s, a) => s + a.amount, 0) >= 100 * game.bb) bump('r14');
    if (!won && sd && c >= 6 && net < 0) bump('r16');
    if (won && sd && c === 4 && inside(hole, board)) bump('r17');
    if (T.reb && won) bump('r18');
    if (won && net > 0) { for (const st of ['preflop', 'flop', 'turn', 'river']) { const mineActs = log.filter(a => a.seat === hero.id && a.street === st); const i = mineActs.findIndex(a => a.type === 'check'); if (i >= 0 && mineActs.slice(i + 1).some(a => a.type === 'raise')) { bump('r19'); break; } } }
    if (c === 8) bump('r20');
    return out;
  }

  /* ---------- state, per device ---------- */
  const T = { no: -1, winRun: 0, lossRun: 0, foldRun: 0, lastEnd: null, reb: false, flopBoat: false, quiet: 9 };
  const load = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
  const save = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* blocked */ } };
  const count = () => { const o = load(); return R.filter(r => o[r[0]]).length; };

  function onEvent(type, d, game) {
    if (!game || !game.seats) return;
    const hero = game.seats[0]; if (!hero || !hero.isHuman) return;
    if (type === 'hand_start') {
      T.flopBoat = false; T.reb = T.lastEnd !== null && T.lastEnd <= 0 && hero.stack > 0; T.lastEnd = null;
    } else if (type === 'street' && d && d.street === 'flop' && d.cards && d.cards.length === 3 && hero.hole && hero.hole.length === 2 && !hero.folded) {
      try { if (cat(E.evalCards(hero.hole.concat(d.cards), 5)) === 6) T.flopBoat = true; } catch (e) { /* ignore */ }
    } else if (type === 'award') {
      if (!hero.hole || hero.hole.length !== 2 || T.no === game.handNo) return; T.no = game.handNo;
      const me = (d.results || []).find(r => r.seat === hero), net = me ? me.net : 0;
      T.lastEnd = me && typeof me.end === 'number' ? me.end : hero.stack;
      T.winRun = net > 0 ? T.winRun + 1 : 0; T.lossRun = net < 0 ? T.lossRun + 1 : 0; T.foldRun = hero.folded && net <= 0 ? T.foldRun + 1 : 0;
      let ids = []; try { ids = detect(game, d, T, PM.talk && PM.talk.drama ? PM.talk.drama() : null); } catch (e) { console.error('relics', e); }
      T.quiet++;
      if (!ids.length) return;
      const have = load(), fresh = ids.filter(i => !have[i]), pool = fresh.length ? fresh : ids;
      ids.forEach(i => { const e = have[i] || { n: 0, t: Date.now() }; e.n++; have[i] = e; }); save(have);
      pool.sort((a, b) => BY[b].pri - BY[a].pri);
      const pick = pool[0], first = fresh.indexOf(pick) >= 0;
      if (!first && T.quiet < 2) return;   // repeats stay rare: not two pop-ups in a row
      T.quiet = 0; setTimeout(() => show(pick, first, 0), 2200);
    }
  }

  /* ---------- the pop-up ---------- */
  function show(id, first, tries) {
    const b = BY[id]; if (!b || typeof document === 'undefined') return;
    const busy = document.querySelector('#critique.on') || (document.querySelector('#modal') && !document.querySelector('#modal').classList.contains('hidden'));
    if (busy && tries < 6) { setTimeout(() => show(id, first, tries + 1), 1800); return; }
    let el = document.getElementById('relicPop');
    if (!el) { el = document.createElement('div'); el.id = 'relicPop'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.className = first ? 'first' : '';
    el.innerHTML = `<img src="${b.img}" alt="" draggable="false"><div><i>${first ? 'New relic' : 'Relic again'}</i><b>${b.name}</b>${first ? `<span>${b.line}</span>` : ''}</div>`;
    void el.offsetWidth; el.classList.add('on'); try { if (PM.sfx && PM.sfx.play) PM.sfx.play('chip', 2); } catch (e) { /* silent */ }
    clearTimeout(show.t); show.t = setTimeout(() => el.classList.remove('on'), first ? 5200 : 2800);
  }

  /* ---------- the shelf ---------- */
  function shelfHtml() {
    const have = load();
    return `<h2>Relics <em>${count()}/${R.length}</em></h2><p class="mut" style="margin:0 0 10px">Odd little achievements you pick up while you play. Tap one to see how.</p>
      <div class="rl-grid">${R.map(r => `<button type="button" class="rl ${have[r[0]] ? 'got' : ''}" data-r="${r[0]}"><img src="${BY[r[0]].img}" alt="" draggable="false">${have[r[0]] && have[r[0]].n > 1 ? `<u>×${have[r[0]].n}</u>` : ''}</button>`).join('')}</div>
      <div class="rl-cap" id="rlCap">&nbsp;</div>`;
  }
  function wireShelf(root2) {
    const cap = root2.querySelector('#rlCap'), have = load();
    root2.querySelectorAll('.rl').forEach(btn => btn.onclick = () => { const b = BY[btn.dataset.r], got = have[b.id]; cap.innerHTML = got ? `<b>${b.name}</b> ${b.line}` : `<b>???</b> ${b.how}`; });
  }

  PM.relics = { show, list: R, by: BY, detect, onEvent, shelfHtml, wireShelf, count, _T: T, _inside: inside };
})(typeof window !== 'undefined' ? window : globalThis);
