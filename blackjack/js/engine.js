/* PokerMania Blackjack: the rules engine. Pure logic (no DOM), so it runs in the browser, in tests and in the simulator.
   Cards are the same ints as the poker game: rank = c>>2 (0='2' .. 7='9', 8..11 = T J Q K, 12 = Ace), suit = c&3. */
(function (root) {
  'use strict';
  const BJ = root.BJ = root.BJ || {};
  const PM = root.PM || (typeof require === 'function' ? (function () { try { const r = {}; global.window = global; global.PM = global.PM || {}; require('../../js/core.js'); return global.PM; } catch (e) { return {}; } })() : {});

  /* ---------- card values ---------- */
  const rankOf = c => c >> 2;
  const val = c => { const r = c >> 2; return r < 8 ? r + 2 : r < 12 ? 10 : 11; };       // an ace counts 11 here; evalHand() softens it
  const isAce = c => (c >> 2) === 12;
  const isTen = c => (c >> 2) >= 8 && (c >> 2) < 12;
  const label = c => 'A23456789TJQK'.length ? '23456789TJQKA'[c >> 2] : '';
  /** value class used by strategy tables: 2..9, 10 (any ten-card), 11 (ace) */
  const cls = c => val(c);

  /** { total, soft, bust, bj } for a list of cards. `bj` = a natural (two cards, 21): the caller decides whether it counts (not after a split). */
  function evalHand(cards) {
    let t = 0, aces = 0;
    for (let i = 0; i < cards.length; i++) { const v = val(cards[i]); t += v; if (v === 11) aces++; }
    while (t > 21 && aces > 0) { t -= 10; aces--; }
    return { total: t, soft: aces > 0, bust: t > 21, bj: cards.length === 2 && t === 21 };
  }

  /* ---------- rules ---------- */
  const DEFAULT_RULES = {
    name: 'Las Vegas Strip', decks: 6, s17: true, bjPays: 1.5, das: true, doubleOn: 'any', maxHands: 4, resplitAces: false, hitSplitAces: false,
    surrender: 'none', peek: true, insurance: true, penetration: 0.75, csm: false, minBet: 10, maxBet: 500
  };
  /* real-world game types, so you can feel why the casino picks the rules it does */
  const PRESETS = {
    strip:    { name: 'Las Vegas Strip', blurb: '6 decks, dealer stands on soft 17, double after split, 3:2. The standard good game.', rules: {} },
    downtown: { name: 'Downtown Vegas', blurb: '2 decks but the dealer HITS soft 17, no surrender. Fewer decks, worse rules.', rules: { decks: 2, s17: false, penetration: 0.6 } },
    surrender:{ name: 'Strip, late surrender', blurb: 'Like the Strip game, plus you may give up half your bet on a bad hand.', rules: { surrender: 'late' } },
    h17:      { name: 'Modern Strip (H17)', blurb: '6 decks, dealer hits soft 17. Most new Strip tables; about 0.2% worse for you.', rules: { s17: false } },
    six5:     { name: '6:5 blackjack (avoid!)', blurb: 'Naturals pay 6:5 instead of 3:2. The worst rule change in the game: it costs you about 1.4% more.', rules: { bjPays: 1.2, s17: false } },
    single:   { name: 'Single deck', blurb: 'One deck, 3:2, dealer hits soft 17, no double after split. The classic counter\'s game (rare today).', rules: { decks: 1, s17: false, das: false, penetration: 0.5 } },
    csm:      { name: 'Continuous shuffler', blurb: 'The shoe is reshuffled after every hand. Card counting cannot work here: see for yourself.', rules: { csm: true } },
    eight:    { name: 'Atlantic City (8 deck)', blurb: '8 decks, dealer stands on soft 17, late surrender.', rules: { decks: 8, surrender: 'late' } }
  };
  const makeRules = (over) => Object.assign({}, DEFAULT_RULES, over || {});

  /* ---------- the shoe ---------- */
  class Shoe {
    constructor(rules, rng) {
      this.rules = rules; this.rng = rng || (PM.rng || { randInt: n => Math.floor(Math.random() * n), shuffle: a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; } });
      this.shuffle();
    }
    shuffle() {
      const n = this.rules.decks * 52, a = new Array(n); for (let i = 0; i < n; i++) a[i] = i % 52;
      this.cards = this.rng.shuffle(a); this.pos = 0; this.burned = 0; this.cutAt = Math.floor(n * this.rules.penetration);
      this.seen = new Array(13).fill(0); this.seenN = 0; this.rc = 0; this.shuffles = (this.shuffles || 0) + 1;
      if (!this.rules.csm) { this.cards.pop(); this.burned = 1; }       // the burn card goes face down: nobody sees it, so it stays "unseen"
    }
    get total() { return this.rules.decks * 52; }
    get left() { return this.cards.length - this.pos; }                // cards still in the shoe (includes the unseen burn effect: see unseen())
    draw() { if (this.pos >= this.cards.length) this.shuffle(); return this.cards[this.pos++]; }
    /** a card turns face up for everyone: it enters the count */
    reveal(c) { this.seen[c >> 2]++; this.seenN++; this.rc += hilo(c); }
    needShuffle() { return this.rules.csm || this.pos >= this.cutAt; }
    /** how many of each rank are still unseen by a player (the dealer's face-down card and the burn card count as unseen) */
    unseen() { const u = new Array(13).fill(this.rules.decks * 4); for (let r = 0; r < 13; r++) u[r] -= this.seen[r]; return u; }
    unseenN() { return this.total - this.seenN; }
    decksLeft() { return (this.total - this.seenN) / 52; }
  }

  /* ---------- Hi-Lo ---------- */
  const hilo = c => { const v = val(c); return v <= 6 ? 1 : v >= 10 ? -1 : 0; };       // 2-6 = +1, 7-9 = 0, T-A = -1

  /* ---------- a round of play ----------
     Seats are independent players ({bet, name}); the user is usually seat 0. All mutating calls return a list of events for the UI to animate:
     {t:'deal', seat, hand, card, up} {t:'dealer', card, up} {t:'flip', card} {t:'split'|'double'|'stand'|'bust'|'surrender'|'insurance'|...} */
  class Round {
    constructor(shoe, rules, seatBets) {
      this.shoe = shoe; this.rules = rules; this.phase = 'init'; this.log = [];
      this.seats = seatBets.map((b, i) => ({ id: i, bet: b.bet, name: b.name || ('Seat ' + (i + 1)), hands: [], insurance: 0, evenMoney: false, done: false }));
      this.dealer = { cards: [], holeUp: false }; this.turn = null; this.results = null;
    }
    _deal(seat, hand, up) { const c = this.shoe.draw(); (this.seats[seat].hands[hand].cards).push(c); if (up !== false) this.shoe.reveal(c); return { t: 'deal', seat, hand, card: c, up: up !== false }; }
    /** deal two cards to each seat and the dealer (first card up, second card face down), in casino order */
    deal() {
      const ev = []; this.seats.forEach(s => { s.hands = [{ cards: [], bet: s.bet, doubled: false, fromSplit: false, done: false, surrendered: false, acesSplit: false }]; });
      this.dealer = { cards: [], holeUp: false };
      for (const s of this.seats) ev.push(this._deal(s.id, 0));
      { const c = this.shoe.draw(); this.dealer.cards.push(c); this.shoe.reveal(c); ev.push({ t: 'dealer', card: c, up: true }); }
      for (const s of this.seats) ev.push(this._deal(s.id, 0));
      { const c = this.shoe.draw(); this.dealer.cards.push(c); ev.push({ t: 'dealer', card: c, up: false }); }     // the hole card: drawn, not yet seen
      const up = this.dealer.cards[0];
      this.phase = this.rules.insurance && isAce(up) ? 'insurance' : this._maybePeek(ev);
      if (this.phase === 'play') this._startPlay(ev);
      return ev;
    }
    _hasBJ(cards) { return cards.length === 2 && evalHand(cards).total === 21; }
    dealerBJ() { return this._hasBJ(this.dealer.cards); }
    _maybePeek(ev) {
      const up = this.dealer.cards[0];
      if (this.rules.peek && (isAce(up) || isTen(up))) {
        if (this.dealerBJ()) { this._flipHole(ev); this.phase = 'done'; ev.push({ t: 'dealerBJ' }); this._settle(); return 'done'; }
        ev.push({ t: 'peek', blackjack: false });
      }
      return 'play';
    }
    _flipHole(ev) { if (!this.dealer.holeUp) { this.dealer.holeUp = true; this.shoe.reveal(this.dealer.cards[1]); ev.push({ t: 'flip', card: this.dealer.cards[1] }); } }
    /** answer the insurance question for a seat (also "even money" for a natural). Call for every seat with the choice, then finishInsurance(). */
    takeInsurance(seat, yes) {
      const s = this.seats[seat]; if (!yes) { s.insurance = 0; s.evenMoney = false; return; }
      const h = s.hands[0]; if (this._hasBJ(h.cards)) { s.evenMoney = true; s.insurance = 0; } else s.insurance = s.bet / 2;
    }
    finishInsurance() {
      const ev = []; if (this.phase !== 'insurance') return ev;
      this.phase = 'play';
      if (this.rules.peek) { if (this.dealerBJ()) { this._flipHole(ev); this.phase = 'done'; ev.push({ t: 'dealerBJ' }); this._settle(); return ev; } ev.push({ t: 'peek', blackjack: false }); }
      this._startPlay(ev); return ev;
    }
    _startPlay(ev) {
      this.phase = 'play'; this.turn = null; this._advance(ev);
    }
    /** find the next hand that needs a decision */
    _advance(ev) {
      for (const s of this.seats) for (let i = 0; i < s.hands.length; i++) {
        const h = s.hands[i]; if (h.done) continue;
        const e = evalHand(h.cards);
        if ((e.bj && !h.fromSplit) || e.total >= 21 || (h.acesSplit && !this.rules.hitSplitAces && h.cards.length >= 2)) { h.done = true; continue; }
        if (h.cards.length === 1) { h.cards.push(this.shoe.draw()); this.shoe.reveal(h.cards[1]); ev.push({ t: 'deal', seat: s.id, hand: i, card: h.cards[1], up: true }); const e2 = evalHand(h.cards); if (e2.total >= 21 || (h.acesSplit && !this.rules.hitSplitAces)) { h.done = true; continue; } }
        this.turn = { seat: s.id, hand: i }; return;
      }
      this.turn = null; this.phase = 'dealer';
    }
    curHand() { return this.turn ? this.seats[this.turn.seat].hands[this.turn.hand] : null; }
    legal() {
      const h = this.curHand(); if (!h || this.phase !== 'play') return [];
      const s = this.seats[this.turn.seat], e = evalHand(h.cards), out = ['hit', 'stand'], r = this.rules;
      if (h.cards.length === 2) {
        const okDouble = (r.doubleOn === 'any' || (r.doubleOn === '9-11' && e.total >= 9 && e.total <= 11) || (r.doubleOn === '10-11' && e.total >= 10 && e.total <= 11)) && (!h.fromSplit || r.das) && !(h.acesSplit && !r.hitSplitAces);
        if (okDouble) out.push('double');
        if (val(h.cards[0]) === val(h.cards[1]) && s.hands.length < r.maxHands && !(h.acesSplit && !r.resplitAces)) out.push('split');
        if (r.surrender === 'late' && !h.fromSplit && s.hands.length === 1) out.push('surrender');
      }
      return out;
    }
    act(a) {
      const ev = []; const h = this.curHand(); if (!h || !this.legal().includes(a)) throw new Error('illegal action ' + a);
      const sid = this.turn.seat, hi = this.turn.hand, s = this.seats[sid];
      if (a === 'hit') { ev.push(this._deal(sid, hi, true)); const e = evalHand(h.cards); if (e.bust) { h.done = true; ev.push({ t: 'bust', seat: sid, hand: hi }); } else if (e.total === 21) h.done = true; }
      else if (a === 'stand') { h.done = true; ev.push({ t: 'stand', seat: sid, hand: hi }); }
      else if (a === 'double') { h.doubled = true; ev.push({ t: 'double', seat: sid, hand: hi }); ev.push(this._deal(sid, hi, true)); h.done = true; if (evalHand(h.cards).bust) ev.push({ t: 'bust', seat: sid, hand: hi }); }
      else if (a === 'surrender') { h.surrendered = true; h.done = true; ev.push({ t: 'surrender', seat: sid, hand: hi }); }
      else if (a === 'split') {
        const second = h.cards.pop(), aces = isAce(second);
        const nh = { cards: [second], bet: h.bet, doubled: false, fromSplit: true, done: false, surrendered: false, acesSplit: aces };
        h.fromSplit = true; h.acesSplit = aces; s.hands.splice(hi + 1, 0, nh); ev.push({ t: 'split', seat: sid, hand: hi });
        // the first split hand gets its second card now
        ev.push(this._deal(sid, hi, true));
      }
      if (h.done || a === 'split') this._advanceAfter(ev);
      return ev;
    }
    _advanceAfter(ev) {
      const sid = this.turn.seat, hi = this.turn.hand, s = this.seats[sid], h = s.hands[hi];
      if (!h.done) { const e = evalHand(h.cards); if (e.total >= 21 || (h.acesSplit && !this.rules.hitSplitAces)) h.done = true; }
      this._advance(ev);
    }
    /** play out the dealer: flip the hole card, draw by the house rules. Returns events. Settles the round. */
    dealerPlay() {
      const ev = []; if (this.phase !== 'dealer') return ev;
      this._flipHole(ev);
      const live = this.seats.some(s => s.hands.some(h => !h.surrendered && !evalHand(h.cards).bust && !(this._hasBJ(h.cards) && !h.fromSplit)));
      const mustDraw = this.seats.some(s => s.hands.some(h => !h.surrendered && !evalHand(h.cards).bust && !(this._hasBJ(h.cards) && !h.fromSplit)));
      if (mustDraw) {
        for (;;) {
          const e = evalHand(this.dealer.cards);
          if (e.total > 17 || (e.total === 17 && (!e.soft || this.rules.s17))) break;
          const c = this.shoe.draw(); this.dealer.cards.push(c); this.shoe.reveal(c); ev.push({ t: 'dealer', card: c, up: true });
        }
      }
      this.phase = 'done'; this._settle(); ev.push({ t: 'settled' }); return ev;
    }
    _settle() {
      const dEval = evalHand(this.dealer.cards), dBJ = this._hasBJ(this.dealer.cards), r = this.rules; const out = [];
      for (const s of this.seats) {
        const res = { seat: s.id, hands: [], insurance: 0, net: 0 };
        for (const h of s.hands) {
          const e = evalHand(h.cards), pBJ = e.bj && !h.fromSplit, stake = h.bet * (h.doubled ? 2 : 1); let o, net;
          if (h.surrendered) { o = 'surrender'; net = -h.bet / 2; }
          else if (s.evenMoney && pBJ) { o = 'evenmoney'; net = h.bet; }
          else if (pBJ && dBJ) { o = 'push'; net = 0; }
          else if (pBJ) { o = 'blackjack'; net = h.bet * r.bjPays; }
          else if (dBJ) { o = 'lose'; net = -stake; }
          else if (e.bust) { o = 'bust'; net = -stake; }
          else if (dEval.bust) { o = 'win'; net = stake; }
          else if (e.total > dEval.total) { o = 'win'; net = stake; }
          else if (e.total < dEval.total) { o = 'lose'; net = -stake; }
          else { o = 'push'; net = 0; }
          res.hands.push({ outcome: o, net, bet: stake, total: e.total }); res.net += net;
        }
        if (s.insurance) { res.insurance = dBJ ? s.insurance * 2 : -s.insurance; res.net += res.insurance; }
        out.push(res);
      }
      this.results = out; this.dealerTotal = dEval.total; this.dealerBJFlag = dBJ;
    }
  }

  /* ---------- helpers for coaches ---------- */
  /** the key the strategy tables use: dealer upcard value (2..11) */
  const upVal = round => val(round.dealer.cards[0]);

  BJ.engine = { rankOf, val, isAce, isTen, label, cls, evalHand, hilo, DEFAULT_RULES, PRESETS, makeRules, Shoe, Round, upVal };
  if (typeof module !== 'undefined' && module.exports) module.exports = BJ.engine;
})(typeof window !== 'undefined' ? window : globalThis);
