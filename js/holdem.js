/* No-limit Texas Hold'em engine: dealing, betting rounds (incl. short all-in rules), side pots, showdown.
   UI/AI plug in through hooks:  event(type, data) -> Promise|void,  act(seat, info) -> Promise<action>. */
(function (root) {
  'use strict';
  const PM = root.PM, { evalCards, describe } = PM.eval;

  const POS6 = { 2: ['BTN', 'BB'], 3: ['BTN', 'SB', 'BB'], 4: ['BTN', 'SB', 'BB', 'CO'], 5: ['BTN', 'SB', 'BB', 'UTG', 'CO'], 6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'],
    7: ['BTN', 'SB', 'BB', 'UTG', 'MP', 'HJ', 'CO'], 8: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'LJ', 'HJ', 'CO'], 9: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO'],
    10: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO'] };

  class Game {
    constructor(opts) {
      this.sb = opts.sb || 10; this.bb = opts.bb || 20;
      this.seats = opts.seats.map((s, i) => Object.assign({
        id: i, name: 'Seat ' + i, stack: 2000, hole: [], bet: 0, total: 0, folded: false, allIn: false, out: false,
        acted: false, seenCount: -1, isHuman: false, persona: null, lastAction: null, handsPlayed: 0,
        stats: { hands: 0, vpip: 0, pfr: 0, bets: 0, calls: 0, folds: 0, facedBet: 0, foldedToBet: 0, wtsd: 0, saw_flop: 0, won: 0, net: 0 }
      }, s));
      this.opts = { rake: opts.rake || null, straddle: opts.straddle || 0, runTwice: !!opts.runTwice, ante: opts.ante || 0 }; this.rakeTotal = 0;
      this.hooks = opts.hooks || {}; this.makeDeck = opts.makeDeck || (() => PM.rng.shuffle(PM.cards.newDeck()));
      this.button = opts.button !== undefined ? opts.button : this.seats.length - 1;
      this.handNo = 0; this.board = []; this.deck = []; this.burned = []; this.street = 'idle';
      this.log = []; this.pot = 0; this.dealtThisHand = [];
    }
    async emit(type, data) { if (this.hooks.event) return this.hooks.event(type, data || {}, this); }

    get n() { return this.seats.length; }
    nextIdx(i, pred) { for (let k = 1; k <= this.n; k++) { const j = (i + k) % this.n; if (pred(this.seats[j])) return j; } return -1; }
    inHand() { return this.seats.filter(s => !s.out && !s.folded); }
    canAct(s) { return !s.out && !s.folded && !s.allIn; }
    totalChips() { return this.seats.reduce((a, s) => a + s.stack + s.total, 0) + this.rakeTotal; }

    positionOf(seat) {
      const live = this.handSeats; const order = []; let i = this.button;
      for (let k = 0; k < this.n; k++) { const j = (this.button + k) % this.n; if (live.includes(this.seats[j])) order.push(this.seats[j]); }
      const names = POS6[Math.min(10, Math.max(2, order.length))];
      return names[order.indexOf(seat)] || '';
    }

    draw() { const c = this.deck.pop(); this.dealtThisHand.push(c); return c; }
    /** the board cards that never came out because the hand ended early, in the order they would have been dealt (a burn card before each street); null if the hand reached the river */
    rabbit() {
      if (!this.deck || this.board.length >= 5 || this.board.length === 1 || this.board.length === 2) return null;
      const d = this.deck.slice(), out = []; let need = this.board.length === 0 ? [3, 1, 1] : this.board.length === 3 ? [1, 1] : [1];
      for (const n of need) { d.pop(); for (let k = 0; k < n; k++) out.push(d.pop()); }
      return out.every(c => c != null) ? out : null;
    }

    async playHand() {
      const alive = this.seats.filter(s => s.stack > 0 && !s.sittingOut);
      if (alive.length < 2) return null;
      this.handNo++; this.street = 'preflop'; this.board = []; this.burned = []; this.dealtThisHand = []; this.log = [];
      this.seats.forEach(s => { s.hole = []; s.bet = 0; s.total = 0; s.dead = 0; s.folded = s.stack <= 0 || !!s.sittingOut; s.out = s.folded; s.allIn = false; s.acted = false; s.seenCount = -1; s.lastAction = null; s.startStack = s.stack; s.vpipd = false; s.pfrd = false; s.shown = false; s.sawFlop = false; });
      this.handSeats = this.seats.filter(s => !s.out);
      this.button = this.nextIdx(this.button, s => !s.out);
      this.deck = this.makeDeck();
      this.pot = 0; this.currentBet = 0; this.minRaise = this.bb; this.fullRaiseCount = 0; this.raisesPreflop = 0; this.preflopAggressor = -1;
      const hs = this.handSeats, heads = hs.length === 2;
      const sbIdx = heads ? this.button : this.nextIdx(this.button, s => !s.out);
      const bbIdx = this.nextIdx(sbIdx, s => !s.out);
      this.sbIdx = sbIdx; this.bbIdx = bbIdx;
      this.handSeats.forEach(s => { s.stats.hands++; s.position = this.positionOf(s); });
      await this.emit('hand_start', { handNo: this.handNo, button: this.button, sbIdx, bbIdx });
      if (this.opts.ante > 0) this.postAnte(this.seats[bbIdx], this.opts.ante);   // a big-blind ante: dead money from the big blind only, posted before the blinds
      this.post(this.seats[sbIdx], this.sb); this.post(this.seats[bbIdx], this.bb);
      this.seats.forEach(s => { s.straddled = false; }); this.straddleIdx = -1; this.sawFlopHand = false;
      if (this.opts.straddle > 0 && hs.length >= 4) { // optional UTG straddle (bots only): 2x the big blind, acts last pre-flop
        const u = this.nextIdx(bbIdx, s => !s.out), us = this.seats[u];
        const loose = us.persona ? Math.max(0.4, Math.min(1.8, us.persona.loose || 1)) : 1;
        if (!us.isHuman && !us.remote && us.stack > this.bb * 4 && PM.rng.rand() < this.opts.straddle * loose) { this.post(us, this.bb * 2); us.straddled = true; this.straddleIdx = u; }
      }
      // the price to enter is always the full big blind (or straddle), even when a short stack could only post part of it
      this.currentBet = Math.max(this.bb, this.seats[sbIdx].bet, this.seats[bbIdx].bet, this.straddleIdx >= 0 ? this.seats[this.straddleIdx].bet : 0);
      if (this.straddleIdx >= 0) this.minRaise = this.bb * 2;   // the straddle is the opening bet: a raise must at least double it (to 4bb)
      await this.emit('blinds', { sbIdx, bbIdx, straddleIdx: this.straddleIdx });
      // deal two cards each, starting left of button
      const dealOrder = []; let di = this.button; for (let k = 0; k < hs.length; k++) { di = this.nextIdx(di, s => !s.out); dealOrder.push(di); }
      for (let r = 0; r < 2; r++) for (const i of dealOrder) { this.seats[i].hole.push(this.draw()); }
      await this.emit('deal_hole', { order: dealOrder });

      let first = this.nextIdx(this.straddleIdx >= 0 ? this.straddleIdx : bbIdx, s => this.canAct(s));
      let done = await this.bettingRound(first);
      const streets = ['flop', 'turn', 'river'];
      for (let si = 0; si < 3 && !done; si++) {
        if (this.inHand().length > 1 && this.seats.filter(x => this.canAct(x)).length <= 1) break; // all-in: finish() runs the board out (once or twice)
        this.collectBets();
        this.burned.push(this.draw());
        const cards = []; const n = si === 0 ? 3 : 1; for (let k = 0; k < n; k++) { const c = this.draw(); this.board.push(c); cards.push(c); }
        this.street = streets[si]; this.sawFlopHand = true;
        this.currentBet = 0; this.minRaise = this.bb; this.fullRaiseCount = 0;
        this.seats.forEach(s => { s.acted = false; s.seenCount = -1; s.bet = 0; if (!s.folded && !s.out && si === 0) s.sawFlop = true; });
        await this.emit('street', { street: this.street, cards });
        const actors = this.seats.filter(s => this.canAct(s));
        if (this.inHand().length > 1 && actors.length > 1) {
          done = await this.bettingRound(this.nextIdx(this.button, s => this.canAct(s)));
        } else if (this.inHand().length <= 1) done = true;
      }
      this.collectBets();
      const result = await this.finish();
      return result;
    }

    postAnte(s, amt) { const a = Math.min(amt, s.stack); s.stack -= a; s.total += a; s.dead = (s.dead || 0) + a; if (s.stack === 0) s.allIn = true; this.pot += a; this.anteAmt = a; }   // dead money: it is in the pot (and in the seat's total for side pots) but is not part of any bet to call
    post(s, amt) { const a = Math.min(amt, s.stack); s.stack -= a; s.bet += a; s.total += a; if (s.stack === 0) s.allIn = true; this.pot += a; }
    collectBets() { this.seats.forEach(s => { s.bet = 0; }); this.currentBet = 0; }

    legal(s) {
      const toCall = Math.min(this.currentBet - s.bet, s.stack);
      const maxTo = s.stack + s.bet;
      // someone who already acted may raise again only if what they now face (cumulative, so two short all-ins can add up) is at least a full raise
      const canRaise = maxTo > this.currentBet && !(s.acted && this.currentBet - s.bet < this.minRaise) &&
        // someone must be able to call a raise
        this.seats.some(o => o !== s && this.canAct(o));
      const minTo = Math.min(maxTo, this.currentBet + this.minRaise);
      return { toCall, canCheck: toCall === 0, canRaise, minTo, maxTo };
    }

    /** The pot you are actually playing for if you call: every contribution is capped at what you can match (bets above that come back to their owners / sit in side pots). */
    callPot(s) {
      const toCall = Math.min(this.currentBet - s.bet, s.stack), cap = s.total - (s.dead || 0) + toCall;   // dead money (an ante) is never part of a bet, so it is never capped
      return this.seats.reduce((a, o) => a + (o === s ? o.total : (o.dead || 0) + Math.min(o.total - (o.dead || 0), cap)), 0);
    }
    info(s) {
      const L = this.legal(s);
      const live = this.inHand();
      return Object.assign({
        seat: s, seatIdx: s.id, hole: s.hole.slice(), board: this.board.slice(), street: this.street, pot: this.pot, bb: this.bb,
        currentBet: this.currentBet, bet: s.bet, stack: s.stack, position: s.position, button: this.button,
        opponents: live.filter(o => o !== s).map(o => Object.assign({}, o, { hole: undefined })), // never expose hidden cards to decision code
         numLive: live.length, numCanAct: this.seats.filter(o => this.canAct(o) && o !== s).length, numPending: this.seats.filter(o => o !== s && this.canAct(o) && !o.acted).length, callPot: this.callPot(s),
        log: this.log, handNo: this.handNo, raisesPreflop: this.raisesPreflop, preflopAggressor: this.preflopAggressor, game: this,
        limpers: this.log.filter(a => a.street === 'preflop' && a.type === 'call' && a.to <= (this.straddleIdx >= 0 ? this.bb * 2 : this.bb)).length
      }, L);
    }

    async bettingRound(startIdx) {
      if (startIdx < 0) return this.inHand().length <= 1;
      let i = startIdx;
      for (let guard = 0; guard < 500; guard++) {
        if (this.inHand().length <= 1) return true;
        const pending = this.seats.filter(s => this.canAct(s) && (!s.acted || s.bet < this.currentBet));
        if (pending.length === 0) break;
        // lone player who is already matched with everyone else all-in needs no action
        const canActN = this.seats.filter(s => this.canAct(s));
        if (canActN.length === 1 && canActN[0].bet >= Math.max(0, ...this.seats.filter(o => o !== canActN[0]).map(o => o.bet))) break;
        const s = this.seats[i];
        if (this.canAct(s) && (!s.acted || s.bet < this.currentBet)) {
          const info = this.info(s);
          await this.emit('turn', { seat: s, info });
          let act = await this.hooks.act(s, info);
          act = this.sanitize(s, act, info);
          await this.apply(s, act, info);
          if (this.inHand().length <= 1) return true;
        }
        i = (i + 1) % this.n;
      }
      return false;
    }

    sanitize(s, a, info) {
      a = a || { type: 'fold' };
      if (a.type === 'fold' && info.toCall === 0) return { type: 'check' };
      if (a.type === 'check' && info.toCall > 0) return { type: 'fold' };
      if (a.type === 'call' && info.toCall === 0) return { type: 'check' };
      if (a.type === 'raise' || a.type === 'bet') {
        if (!info.canRaise) return info.toCall > 0 ? { type: 'call' } : { type: 'check' };
        let to = a.to === Infinity ? info.maxTo : Math.round(a.to); if (!isFinite(to)) to = info.minTo;
        to = Math.max(info.minTo, Math.min(info.maxTo, to));
        // a "raise" that's really just calling all-in
        if (to <= this.currentBet) return { type: 'call' };
        return { type: 'raise', to };
      }
      if (a.type === 'fold' || a.type === 'check' || a.type === 'call') return a;
      return info.toCall > 0 ? { type: 'fold' } : { type: 'check' };   // anything else (a forged or garbled action) is a fold, or a check when it is free
    }

    async apply(s, a, info) {
      const street = this.street, rec = { seat: s.id, street, type: a.type, pot: this.pot, toCall: info.toCall };
      const pre = street === 'preflop';
      if (a.type === 'fold') { s.folded = true; s.stats.folds++; if (info.toCall > 0) { s.stats.foldedToBet++; } }
      else if (a.type === 'check') { /* nothing */ }
      else if (a.type === 'call') {
        const amt = info.toCall; s.stack -= amt; s.bet += amt; s.total += amt; this.pot += amt; if (s.stack === 0) s.allIn = true; rec.amount = amt; rec.to = s.bet; s.stats.calls++;
        if (pre) s.vpipd = true;   // BB checking its option is a 'check', so any preflop call is voluntary
      } else if (a.type === 'raise') {
        const amt = a.to - s.bet; s.stack -= amt; s.bet = a.to; s.total += amt; this.pot += amt; if (s.stack === 0) s.allIn = true;
        const inc = a.to - this.currentBet; const wasBet = this.currentBet === 0;
        rec.amount = amt; rec.to = a.to; rec.isBet = wasBet; rec.allIn = s.allIn;
        // Only a FULL raise re-opens the betting; a short all-in raises the price but earlier actors may just call or fold.
        if (inc >= this.minRaise) { this.minRaise = inc; this.fullRaiseCount++; this.seats.forEach(o => { if (o !== s) o.acted = false; }); }
        this.currentBet = a.to;
        s.stats.bets++;
        if (pre) { this.raisesPreflop++; this.preflopAggressor = s.id; s.vpipd = true; s.pfrd = true; }
      }
      if (info.toCall > 0 && a.type !== 'fold') { /* faced bet & continued */ }
      if (info.toCall > 0) s.stats.facedBet++;
      if (!pre) { const q = s.stats.pf || (s.stats.pf = { bets: 0, calls: 0, faced: 0, folded: 0 }); if (a.type === 'raise') q.bets++; else if (a.type === 'call') q.calls++; if (info.toCall > 0) { q.faced++; if (a.type === 'fold') q.folded++; } }   // postflop-only tendencies, for bots reading the player
      s.acted = true; s.seenCount = this.fullRaiseCount; s.lastAction = a.type === 'raise' ? (rec.isBet ? 'bet' : 'raise') : a.type;
      rec.label = s.lastAction; this.log.push(rec);
      await this.emit('action', { seat: s, action: rec, info });
    }

    /** Build main/side pots from contributions. */
    buildPots() {
      /* layers are built on real bets (total minus dead money): an ante belongs to the whole pot, so it can never be handed back to the big blind who posted it */
      const eff = s => s.total - (s.dead || 0), contrib = this.seats.filter(s => s.total > 0), D = contrib.reduce((a, s) => a + (s.dead || 0), 0);
      const levels = [...new Set(contrib.filter(s => !s.folded).map(eff))].sort((a, b) => a - b);
      const pots = []; let prev = 0, first = true;
      for (const lvl of levels) {
        let amount = first ? D : 0; const elig = [];
        for (const s of contrib) { amount += Math.max(0, Math.min(eff(s), lvl) - Math.min(eff(s), prev)); }
        for (const s of contrib) if (!s.folded && eff(s) >= lvl) elig.push(s);
        if (amount > 0) pots.push({ amount, eligible: elig }); first = first && amount <= 0 ? true : false;
        prev = lvl;
      }
      const maxLive = levels.length ? levels[levels.length - 1] : 0;
      let extra = 0; for (const s of contrib) if (eff(s) > maxLive) extra += eff(s) - Math.max(maxLive, 0);
      if (extra > 0 && pots.length) pots[pots.length - 1].amount += extra;
      return pots;
    }

    /** "No flop, no drop" rake taken from the pots in order (main pot first). Returns chips raked. */
    applyRake(pots, contested) {
      const r = this.opts.rake; if (!r || !r.pct || !(contested || this.sawFlopHand)) return 0;
      const total = pots.reduce((a, p) => a + p.amount, 0); let rake = Math.min(r.cap || Infinity, Math.floor(total * r.pct));
      rake = Math.min(rake, Math.max(0, total - 1)); const out = rake;
      for (const p of pots) { const t = Math.min(p.amount, rake); p.amount -= t; rake -= t; if (rake <= 0) break; }
      return out;
    }

    /** Pay each pot to its best hand(s) on the given board; `part` = fraction of each pot handled by this run (1, or 1/2 each when run twice). */
    awardPots(pots, live, board, awards, runIdx, runs) {
      live.forEach(s => { s.score = evalCards(s.hole.concat(board), 7); s.handName = describe(s.score); });
      pots.forEach((p, idx) => {
        const amount = runs === 1 ? p.amount : (runIdx === 0 ? Math.floor(p.amount / 2) : p.amount - Math.floor(p.amount / 2));
        if (amount <= 0) return;
        let best = -1; p.eligible.forEach(s => { if (s.score > best) best = s.score; });
        const winners = p.eligible.filter(s => s.score === best);
        const share = Math.floor(amount / winners.length); let rem = amount - share * winners.length;
        const ordered = []; for (let k = 1; k <= this.n; k++) { const s = this.seats[(this.button + k) % this.n]; if (winners.includes(s)) ordered.push(s); }
        ordered.forEach(s => { let amt = share; if (rem > 0) { amt++; rem--; } if (amt <= 0) return; awards.push({ seat: s, amount: amt, pot: idx, hand: s.handName, run: runIdx, main: idx === 0 && pots.length > 0, contested: p.eligible.length > 1 }); });
      });
    }

    async dealRunout(label) {
      while (this.board.length < 5) {
        this.burned.push(this.draw());
        const n = this.board.length === 0 ? 3 : 1; const cards = []; for (let k = 0; k < n; k++) { const c = this.draw(); this.board.push(c); cards.push(c); }
        if (n === 3) { this.sawFlopHand = true; this.seats.forEach(x => { if (!x.folded && !x.out) x.sawFlop = true; }); }   // an all-in runout still means everyone left saw the flop
        this.street = this.board.length === 3 ? 'flop' : this.board.length === 4 ? 'turn' : 'river';
        await this.emit('street', { street: this.street, cards, runout: true, run: label });
      }
    }

    /** The part of the biggest bet that nobody matched goes straight back to its owner; it is never a pot that can be "won". */
    returnUncalled() {
      const eff = s => s.total - (s.dead || 0);   // only real bets can come back, not an ante
      const c = this.seats.filter(s => eff(s) > 0).sort((a, b) => eff(b) - eff(a));
      if (!c.length || c[0].folded || c[0].out) return null;
      const top = c[0], refund = eff(top) - (c[1] ? eff(c[1]) : 0);
      if (refund <= 0) return null;
      top.total -= refund; top.stack += refund; this.pot -= refund;
      return { seat: top, amount: refund };
    }
    async finish() {
      const uncalled = this.returnUncalled();
      if (uncalled) await this.emit('uncalled', uncalled);
      const live = this.inHand();
      const awards = []; let showdown = false, rake = 0, twice = false; const runBoards = [];
      const pots = this.buildPots();
      if (live.length === 1) {
        rake = this.applyRake(pots, false);
        const w = live[0]; const amt = pots.reduce((a, p) => a + p.amount, 0);
        awards.push({ seat: w, amount: amt, pot: 0, hand: null });
        await this.emit('uncontested', { winner: w, amount: amt });
      } else {
        showdown = true;
        rake = this.applyRake(pots, true);
        if (this.board.length < 5) {
          const snap = this.board.slice();
          if (this.opts.runTwice && this.hooks.runTwice) twice = !!(await this.hooks.runTwice(live, this));
          await this.emit('runout_start', { twice });
          await this.dealRunout(1);
          runBoards.push(this.board.slice());
          this.street = 'showdown';
          if (twice) {
            this.awardPots(pots, live, this.board, awards, 0, 2); live.forEach(s => { s.shown = true; });
            await this.emit('showdown', { live, run: 1 });
            this.board = snap.slice();
            await this.emit('run_two', { keep: snap.length });
            await this.dealRunout(2);
            runBoards.push(this.board.slice());
            this.street = 'showdown';
            this.awardPots(pots, live, this.board, awards, 1, 2);
            live.forEach(s => { s.shown = true; });
            await this.emit('showdown', { live, run: 2 });
          }
        }
        if (!twice) {
          this.street = 'showdown'; live.forEach(s => { s.shown = true; });
          this.awardPots(pots, live, this.board, awards, 0, 1);
          await this.emit('showdown', { live });
        }
        live.forEach(s => { s.stats.wtsd++; });
      }
      // pay
      const net = {};
      awards.forEach(a => { a.seat.stack += a.amount; net[a.seat.id] = (net[a.seat.id] || 0) + a.amount; });
      this.rakeTotal += rake;
      this.seats.forEach(s => { if (!s.out) { s.stats.net += (net[s.id] || 0) - s.total; } if (s.vpipd) s.stats.vpip++; if (s.pfrd) s.stats.pfr++; if (s.sawFlop) s.stats.saw_flop++; });
      const winners = [...new Set(awards.map(a => a.seat))]; winners.forEach(w => w.stats.won++);
      this.pot = 0;
      const result = { uncalled, handNo: this.handNo, awards, showdown, board: this.board.slice(), pots, rake, twice, runBoards, results: this.seats.filter(s => !s.out).map(s => ({ seat: s, net: (net[s.id] || 0) - s.total, start: s.startStack, end: s.stack })) };
      this.seats.forEach(s => { s.invested = s.total; s.total = 0; });
      await this.emit('award', result);
      await this.emit('hand_end', result);
      return result;
    }
  }
  PM.Game = Game;
})(typeof window !== 'undefined' ? window : globalThis);
