/* Play log: records each hand as plain data and writes it out as text a person can paste into any LLM for a deeper review.
   Hand-history style (positions, stacks, every action by street, showdown), plus the pot odds and coach read at each of the player's decisions.
   No timing is recorded or written, on purpose: how long someone took says nothing useful about how they played.
   Kept on this device only; nothing leaves it unless the player copies or saves the text themselves. */
(function (root) {
  'use strict';
  const PM = root.PM = root.PM || {};
  const KEY = 'pokermania.handlog.v1', KEEP = 120;
  let cur = null, hands = [], sessionFrom = 0;

  const money = n => (n < 0 ? '-' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-US');
  const cs = c => (PM.cards ? PM.cards.str(c) : String(c));
  const nm = s => (s.isHuman ? 'Hero' : ((s.persona && s.persona.short) || s.name || 'Seat ' + s.id));
  const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(a)) hands = a.filter(h => h && typeof h === 'object' && h.no > 0).slice(-KEEP); } catch (e) { hands = []; } sessionFrom = hands.length; };
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(hands.slice(-KEEP))); } catch (e) { /* storage full or blocked: the in-memory copy still works */ } };

  /** a new session (or a fresh table): later "this session" exports start from here */
  function markSession() { sessionFrom = hands.length; }
  function clear() { hands = []; sessionFrom = 0; cur = null; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }

  /** feed every engine event; `extra` carries the coach's read for the player's own decisions */
  function onEvent(type, d, game, extra) {
    if (!game) return;
    if (type === 'hand_start') {
      cur = { no: game.handNo, sb: game.sb, bb: game.bb, n: game.handSeats.length, button: game.button, board: [], streets: [], acts: [], show: [], res: [], decs: [],
        seats: game.handSeats.map(s => ({ id: s.id, name: nm(s), pid: s.persona ? s.persona.id : '', hero: !!s.isHuman, pos: s.position || '', stack: s.startStack })) };
      return;
    }
    if (!cur) return;
    if (type === 'blinds') { cur.sbId = d.sbIdx; cur.bbId = d.bbIdx; cur.straddleId = d.straddleIdx >= 0 ? d.straddleIdx : -1; }
    else if (type === 'deal_hole') { const h = game.seats.find(s => s.isHuman); if (h && h.hole.length) cur.hole = h.hole.map(cs); }
    else if (type === 'street') { const cards = d.cards.map(cs); if (d.run === 'second' || d.run === 2) cur.streets.push({ street: d.street, cards, run: 2 }); else cur.streets.push({ street: d.street, cards, run: d.runout ? 1 : 0 }); }
    else if (type === 'action' && d.seat) {
      const a = d.action, rec = { id: d.seat.id, street: a.street, type: a.type, label: a.label, amount: a.amount || 0, to: a.to || 0, pot: a.pot, toCall: a.toCall || 0, allIn: !!a.allIn };
      if (d.seat.isHuman && extra) rec.coach = extra;
      cur.acts.push(rec);
    } else if (type === 'uncalled') cur.uncalled = { id: d.seat.id, amount: d.amount };
    else if (type === 'showdown') { (d.live || []).forEach(s => { if (!cur.show.some(x => x.id === s.id)) cur.show.push({ id: s.id, hole: s.hole.map(cs), hand: s.handName || '' }); }); if (d.run === 2) cur.twice = true; }
    else if (type === 'award') {
      cur.board = (d.board || []).map(cs); cur.twice = !!d.twice; cur.rake = d.rake || 0;
      cur.awards = (d.awards || []).map(a => ({ id: a.seat.id, amount: a.amount, hand: a.hand || '' }));
      cur.res = (d.results || []).map(r => ({ id: r.seat.id, net: r.net, end: r.end }));
      if (d.showdown) cur.showdown = true;
    }
  }
  /** called once the hand is over, with the coach's graded decisions for it */
  function endHand(decs) {
    if (!cur || !cur.res.length) { cur = null; return; }
    cur.decs = (decs || []).map(x => ({ street: x.street || '', head: x.head || '', why: x.why || '', bad: !!x.bad }));
    hands.push(cur); cur = null; if (hands.length > KEEP) hands = hands.slice(-KEEP); store();
  }

  const POSORDER = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN'];
  const STREET = { preflop: 'PREFLOP', flop: 'FLOP', turn: 'TURN', river: 'RIVER' };

  const ORD = ['', 'first', 'second', 'third'];
  function fmtHand(h, o) {
    o = o || {}; const by = {}; h.seats.forEach(s => { by[s.id] = s; });
    const heroId = (h.seats.find(s => s.hero) || {}).id;
    const nameOf = id => { const s = by[id]; return s ? (s.hero ? 'I' : s.name) : 'Seat ' + id; };
    const who = id => { const s = by[id]; return s ? (s.hero ? 'I' : s.name) + (s.pos ? ' (' + s.pos + ')' : '') : 'Seat ' + id; };
    const vb = (id, base) => (id === heroId ? base : (base === 'check' || base === 'bet' || base === 'call' || base === 'fold' || base === 'raise' ? base + 's' : base));
    const posOrder = p => { const i = POSORDER.indexOf(p); return i < 0 ? 99 : i; };
    const L = [];
    L.push(`### Hand ${h.no} · $${h.sb}/$${h.bb} no-limit hold'em · ${h.n}-handed`);
    L.push('Stacks: ' + h.seats.slice().sort((x, y) => posOrder(x.pos) - posOrder(y.pos)).map(s => `${s.hero ? 'I have' : s.name + ' has'} ${money(s.stack)}${s.pos ? ' on the ' + (s.pos === 'BTN' ? 'button' : s.pos) : ''}`).join(', '));
    if (h.hole) L.push('My cards: ' + h.hole.join(' '));
    if (o.styles) { const t = h.seats.filter(s => !s.hero && s.pid && PM.profiles && PM.profiles.bio && PM.profiles.bio(s.pid) && PM.profiles.bio(s.pid).play).map(s => `- ${s.name}: ${PM.profiles.bio(s.pid).play}`); if (t.length) L.push('How the table plays (written for fun, treat as hints, not facts):\n' + t.join('\n')); }
    const order = ['preflop', 'flop', 'turn', 'river'];
    for (const st of order) {
      const acts = h.acts.filter(a => a.street === st);
      const sc = h.streets.find(x => x.street === st && !x.run);
      if (st !== 'preflop' && !sc && !acts.length) continue;
      const boardSoFar = st === 'preflop' ? '' : h.streets.filter(x => !x.run && order.indexOf(x.street) <= order.indexOf(st)).map(x => x.cards.join(' ')).join(' ');
      const first = acts[0];
      L.push(`${STREET[st]}${boardSoFar ? ' [' + boardSoFar + ']' : ''}${first ? ' (pot ' + money(first.pot) + ')' : ''}`);
      let raises = 0; const checked = {};
      for (const a of acts) {
        let verb;
        if (a.type === 'fold') verb = vb(a.id, 'fold');
        else if (a.type === 'check') { verb = vb(a.id, 'check'); checked[a.id] = true; }
        else if (a.type === 'call') verb = vb(a.id, 'call') + ' ' + money(a.amount);
        else {
          raises++;
          if (st === 'preflop') verb = (raises === 1 ? (a.id === heroId ? 'open' : 'opens') : (a.id === heroId ? 'raise' : 'raises')) + (raises === 1 ? ' to ' : raises === 2 ? ' (3-bet) to ' : raises === 3 ? ' (4-bet) to ' : ' (' + (raises + 1) + '-bet) to ') + money(a.to);
          else verb = a.label === 'bet' ? vb(a.id, 'bet') + ' ' + money(a.to) : (checked[a.id] ? (a.id === heroId ? 'check-raise' : 'check-raises') : vb(a.id, 'raise')) + ' to ' + money(a.to);
          if (st === 'preflop' && raises === 1 && acts.slice(0, acts.indexOf(a)).some(x => x.type === 'call')) verb = (a.id === heroId ? 'raise' : 'raises') + ' (over the limpers) to ' + money(a.to);
        }
        let line = `- ${who(a.id)} ${verb}${a.allIn ? ' and is all-in' : ''}`;
        if (a.id === heroId && a.coach) {
          const c = a.coach, bits = [];
          if (a.toCall > 0 && (a.type === 'call' || a.type === 'fold')) bits.push(`${money(a.toCall)} to call into ${money(a.pot)}, so I needed about ${Math.round(a.toCall / (a.pot + a.toCall) * 100)}% to call`);
          if (typeof c.eq === 'number') bits.push(`the practice tool put my equity vs a realistic range at about ${Math.round(c.eq * 100)}%`);
          if (c.advice) bits.push(`the tool suggested: ${c.advice}`);
          if (bits.length) line += '   [' + bits.join('; ') + ']';
        }
        L.push(line);
      }
    }
    const extra = h.streets.filter(x => x.run);
    if (extra.length) L.push('Ran it out: ' + extra.map(x => (x.run === 2 ? 'second time, ' : '') + x.street + ' ' + x.cards.join(' ')).join(', '));
    if (h.uncalled) L.push(`${who(h.uncalled.id)} ${h.uncalled.id === heroId ? 'get' : 'gets'} ${money(h.uncalled.amount)} back (uncalled bet)`);
    if (h.showdown && h.show.length) L.push('Showdown: ' + h.show.map(x => `${who(x.id)} ${x.hole.join(' ')}${x.hand ? ' (' + x.hand + ')' : ''}`).join('; '));
    if (h.board && h.board.length) L.push('Final board: ' + h.board.join(' '));
    const me = h.res.find(r => r.id === heroId);
    const winners = (h.awards || []).map(a => `${nameOf(a.id)} ${a.id === heroId ? 'win' : 'wins'} ${money(a.amount)}`).filter((v, i, ar) => ar.indexOf(v) === i);
    L.push('Result: ' + (winners.length ? winners.join('; ') : 'no winner recorded') + (me ? ` · I ${me.net >= 0 ? 'won' : 'lost'} ${money(Math.abs(me.net))} on the hand` : '') + (h.rake ? ` · the house took ${money(h.rake)}` : ''));
    if (o.notes !== false && h.decs && h.decs.length) L.push('The practice tool\'s read of my decisions: ' + h.decs.map(d => `${d.street ? d.street + ': ' : ''}${d.head}${d.why ? ' ' + d.why : ''}${d.bad ? ' [it flagged this one]' : ''}`).join(' | '));
    return L.join('\n');
  }

  const PROMPT = `I'm a semi-amateur live cash-game player. I play $1/$2 and $2/$5 no-limit hold'em in Las Vegas poker rooms, mostly on weekends and trips. Below are hands from my practice sessions against computer opponents (play money, but treat the stacks and pots as real dollars). In the log, "I" is me and the other players are named characters.

Please review my play the way a good live-game coach would, in plain language and live-cash terms (buy-ins, opening size, 3-bets, c-bets, button/cutoff/hijack, stack depth, calling stations, etc.). Skip solver and GTO jargon unless you explain it in a sentence.
1. Find my 3 biggest recurring leaks, with the hand numbers that show each one.
2. For the two hands where I lost the most money, tell me what I should have done differently and why, including whether I just ran into a bad beat.
3. Tell me what I'm doing well and should keep doing.
4. Give me one concrete thing to work on at my next session, with a number or rule of thumb I can actually use at the table.
5. Where it matters, say how the advice changes against typical live players (they limp a lot, call too wide, and rarely fold top pair).
Notes: the bracketed "practice tool" comments come from a simple rule-based tool and can be wrong, so disagree with it when you think it's wrong. Dollar amounts are real chip counts for each hand; blinds are shown on each hand's heading.
`;

  /** scope: 'session' (since the last session marker), 'last' (last n hands), 'all'; filter: 'lost' keeps only hands where you lost chips */
  function text(o) {
    o = o || {}; let hs = hands.slice();
    if (o.scope === 'session') hs = hs.slice(sessionFrom); else if (o.scope === 'last') hs = hs.slice(-Math.max(1, +o.n || 12));
    if (o.onlyLost) hs = hs.filter(h => { const me = h.res.find(r => (h.seats.find(s => s.id === r.id) || {}).hero); return me && me.net < 0; });
    if (!hs.length) return '';
    const body = hs.map(h => fmtHand(h, o)).join('\n\n');
    const net = hs.reduce((a, h) => { const me = h.res.find(r => (h.seats.find(s => s.id === r.id) || {}).hero); return a + (me ? me.net : 0); }, 0);
    return (o.prompt === false ? '' : PROMPT + '\n') + `## ${hs.length} hand${hs.length === 1 ? '' : 's'} · net ${money(net)}\n\n` + body + '\n';
  }
  function count() { return hands.length; }
  function sessionCount() { return Math.max(0, hands.length - sessionFrom); }

  load();
  PM.handlog = { onEvent, endHand, text, count, sessionCount, markSession, clear, load, _hands: () => hands, _fmt: fmtHand };
})(typeof window !== 'undefined' ? window : globalThis);
