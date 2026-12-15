/* Tournament screens: the lobby (ladder + trophy cabinet), the live standings sheet, and the finish / trophy ceremony.
   Rules and state live in js/tourney.js; app.js owns the table. This file only draws sheets and calls back through PM.app.tn. */
(function (root) {
  'use strict';
  const PM = root.PM, Tn = PM.tourney, $ = s => document.querySelector(s);
  const A = () => PM.app.tn, UI = () => PM.app.ui;
  const money = Tn.fmtMoney;

  /* a trophy in SVG: bronze, silver or gold; the Main Event cup is the big gold one with handles and a star */
  function trophySvg(kind, size, glow) {
    const c = { bronze: ['#e0a070', '#a8683a', '#6f3f1d'], silver: ['#f4f6f8', '#aeb6c0', '#6c7682'], gold: ['#fff0b0', '#e6c36a', '#a77a1a'] }[kind] || ['#fff0b0', '#e6c36a', '#a77a1a'], id = 'tg' + kind + Math.floor(Math.random() * 1e6);
    return `<svg viewBox="0 0 100 120" width="${size}" height="${Math.round(size * 1.2)}" style="${glow ? 'filter:drop-shadow(0 0 14px ' + c[1] + 'aa)' : ''}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="${c[2]}"/><stop offset=".35" stop-color="${c[0]}"/><stop offset=".7" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></linearGradient></defs>
      <path d="M22 18 C4 18 4 52 28 56" fill="none" stroke="url(#${id})" stroke-width="7" stroke-linecap="round"/><path d="M78 18 C96 18 96 52 72 56" fill="none" stroke="url(#${id})" stroke-width="7" stroke-linecap="round"/>
      <path d="M20 10 H80 C80 52 68 70 54 74 V90 H66 V100 H34 V90 H46 V74 C32 70 20 52 20 10 Z" fill="url(#${id})" stroke="${c[2]}" stroke-width="1.5"/>
      <rect x="28" y="100" width="44" height="10" rx="3" fill="url(#${id})" stroke="${c[2]}" stroke-width="1.5"/>
      <path d="M50 24 l4.4 9 9.9 1.4 -7.2 7 1.8 9.8 -8.9 -4.7 -8.9 4.7 1.8 -9.8 -7.2 -7 9.9 -1.4 z" fill="${c[2]}" opacity=".55"/><path d="M30 16 C30 40 36 56 46 64" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round"/></svg>`;
  }

  function lobby() {
    const cab = A().cabinet(), saved = A().saved(), U = UI();
    if (cab.pending) { const pd = cab.pending; A().clearPending(); return finish({ tier: pd.tier, heroPlace: pd.place }, { money: pd.money, unlockedNew: pd.unlockedNew }); }   // you left at the result screen: the ceremony is waiting
    const tiers = Tn.TIERS.map((t, i) => {
      const open = i < cab.unlocked, best = cab.best[t.id], tro = cab.trophies[t.id] || 0, pool = t.buyin * t.field;
      return `<div class="tl-row ${open ? '' : 'lock'}"><div class="tl-ic">${open ? t.icon : '🔒'}</div><div class="tl-mid"><b>${t.name}</b><small>${open ? t.sub : 'Finish in the money at ' + Tn.TIERS[i - 1].name + ' to earn a seat'}</small>
        <small>${t.field} players · top ${t.paid} paid · ${money(pool)} prize pool${best ? ' · best: ' + Tn.ord(best) : ''}</small></div>
        <div class="tl-go">${tro ? '<span class="tl-tro">' + trophySvg(t.trophy, 26) + (tro > 1 ? '×' + tro : '') + '</span>' : ''}${open ? `<button class="small-btn" data-tier="${i}">Enter</button>` : ''}</div></div>`;
    }).join('');
    const cabinet = Object.keys(cab.trophies).length ? Tn.TIERS.filter(t => cab.trophies[t.id]).map(t => `<div class="tl-cup">${trophySvg(t.trophy, t.trophy === 'gold' ? 54 : 38, t.trophy === 'gold')}<small>${t.name.replace('The ', '')}</small></div>`).join('') : '<small class="mut">No trophies yet. Win an event to put one here.</small>';
    const sv = saved ? `<div class="tl-resume"><div><b>Resume: ${Tn.TIERS[saved.tier].name}</b><small>Level ${saved.level + 1} · ${Tn.aliveCount(saved)} of ${Tn.TIERS[saved.tier].field} left · you are ${Tn.ord(Tn.rankOf(saved, 0))} in chips</small></div><button class="go" id="tlResume" style="margin:0;width:auto;padding:10px 18px">Resume</button></div>` : '';
    U.open(`<h2>Tournaments <em>♠</em></h2><p class="lead">Climb the ladder from the kitchen table to the World Series of PokerMania. Your table plays out live; the rest of the room plays on in the background. Your progress saves after every hand, so you can leave and come back.</p>
      ${sv}<div class="tl-list">${tiers}</div><div class="tl-cab"><h3>Trophy cabinet</h3><div class="tl-cups">${cabinet}</div><small class="mut">Events played ${cab.played} · cashes ${cab.cashes} · titles ${cab.won} · career winnings ${money(cab.winnings)}</small></div>
      <button class="small-btn" id="tlBack" style="width:100%;margin-top:12px">Back</button>`, true);
    $('#tlBack').onclick = () => { U.close(); PM.app.welcome(); };
    const r = $('#tlResume'); if (r) r.onclick = () => { U.close(); A().resume(); };
    document.querySelectorAll('[data-tier]').forEach(b => { b.onclick = () => { const i = +b.dataset.tier; if (saved && !confirm('Leave your saved ' + Tn.TIERS[saved.tier].name + ' and start a new event? The saved one will be lost.')) return; U.close(); A().start(i); }; });
  }

  /* live standings: where you are, what the blinds are, what the next place is worth */
  function standings(T) {
    const U = UI(), tier = Tn.TIERS[T.tier], n = Tn.aliveCount(T), me = T.players[0], bl = Tn.blinds(T), rank = Tn.rankOf(T, 0), avg = Tn.totalChips(T) / n;
    const lvLeft = tier.lvl - T.handsInLevel, nxt = Tn.blinds({ level: T.level + 1 }), m = Math.round(me.chips / (bl[0] + bl[1]));
    const top = Tn.alive(T).sort((a, b) => b.chips - a.chips).slice(0, 8), pay = Tn.payouts(tier);
    const toMoney = n > tier.paid ? (n - tier.paid) + ' more out before the money' : 'You are in the money: ' + money(pay[n - 1] || 0) + ' guaranteed';
    const jump = n <= tier.paid && n > 1 ? 'Each place up is worth ' + money((pay[n - 2] || 0) - (pay[n - 1] || 0)) + ' more.' : n > tier.paid ? 'First prize: ' + money(pay[0]) + '.' : '';
    const rows = top.map((p, i) => `<tr class="${p.hero ? 'me' : ''}"><td>${i + 1}</td><td>${p.hero ? 'You' : p.name}</td><td>${p.chips.toLocaleString('en-US')}</td></tr>`).join('') + (rank > 8 ? `<tr class="me"><td>${rank}</td><td>You</td><td>${me.chips.toLocaleString('en-US')}</td></tr>` : '');
    const log = T.log.slice(-5).reverse().map(x => `<li>${x}</li>`).join('');
    U.open(`<h2>${tier.name} <em>${tier.icon}</em></h2>
      <div class="ts-grid"><div><small>Level</small><b>${T.level + 1}</b></div><div><small>Blinds</small><b>${bl[0]}/${bl[1]}</b></div><div><small>Players</small><b>${n}/${tier.field}</b></div><div><small>Your rank</small><b>${Tn.ord(rank)}</b></div></div>
      <p class="lead" style="margin:8px 0">You have ${me.chips.toLocaleString('en-US')} (${Math.round(me.chips / bl[1])} big blinds, M ${m}). Average stack ${Math.round(avg).toLocaleString('en-US')}. ${lvLeft} hand${lvLeft === 1 ? '' : 's'} until blinds go to ${nxt[0]}/${nxt[1]}.</p>
      <p class="lead" style="margin:6px 0"><b>${toMoney}.</b> ${jump}</p>
      <table class="ts-tbl"><tr><th>#</th><th>Chip leaders</th><th>Chips</th></tr>${rows}</table>${log ? `<ul class="ts-log">${log}</ul>` : ''}
      <button class="go" id="tsBack">Back to the table</button><button class="small-btn" id="tsQuit" style="width:100%;margin-top:8px">Save &amp; leave (resume any time)</button>`, true);
    $('#tsBack').onclick = () => U.close();
    $('#tsQuit').onclick = () => { U.close(); A().quit(); };
  }

  /* the end of an event: a bust, a cash, a title */
  function finish(T, rec) {
    const U = UI(), tier = Tn.TIERS[T.tier], pl = T.heroPlace, win = pl === 1, cash = Tn.inMoney(T, pl);
    const nextTier = Tn.TIERS[T.tier + 1], unlock = rec.unlockedNew && nextTier;
    const head = win ? (tier.trophy === 'gold' ? 'WORLD CHAMPION!' : 'You won it!') : cash ? 'In the money!' : 'Knocked out';
    const body = win ? `You beat all ${tier.field} players and win ${money(rec.money)}.` : `You finished <b>${Tn.ord(pl)}</b> of ${tier.field}${rec.money ? ' and cash ' + money(rec.money) : (pl <= tier.paid + 3 ? ', so close to the money (' + tier.paid + ' were paid)' : '')}.`;
    U.open(`<div style="text-align:center">${win ? trophySvg(tier.trophy, tier.trophy === 'gold' ? 150 : 110, true) : cash ? '<div style="font-size:56px">💰</div>' : '<div style="font-size:48px">🂠</div>'}
      <h2 style="margin:6px 0">${head}</h2><p class="lead">${tier.name}<br>${body}</p>
      ${unlock ? `<p class="lead" style="color:#e6c36a"><b>You earned a seat at the ${nextTier.name}!</b></p>` : ''}
      ${win && tier.trophy === 'gold' ? '<p class="lead">Your name goes on the PokerMania trophy. Nobody can take it from you.</p>' : ''}
      <button class="go" id="tfAgain">${win || cash ? 'Back to the lobby' : 'Try again'}</button>${win || cash ? '' : '<button class="small-btn" id="tfLobby" style="width:100%;margin-top:8px">Back to the lobby</button>'}</div>`);
    $('#tfAgain').onclick = () => { U.close(); if (!win && !cash) A().start(T.tier); else lobby(); };
    const tl = $('#tfLobby'); if (tl) tl.onclick = () => { U.close(); lobby(); };
    if (win) { try { PM.fx.confetti(160); setTimeout(() => PM.fx.fireworks && PM.fx.fireworks(), 400); PM.sfx.win && PM.sfx.win(); } catch (e) { } }
  }

  PM.tourneyUI = { lobby, standings, finish, trophySvg };
})(window);
