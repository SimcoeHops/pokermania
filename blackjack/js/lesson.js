/* Counting 101: the dealer teaches card counting from zero, out loud (browser speech, in the dealer's own pitch and pace) with captions,
   real cards and a small practice after each idea. Nothing moves on until the player has got it. */
(function () {
  'use strict';
  const BJ = window.BJ, E = BJ.engine, $ = (s, r) => (r || document).querySelector(s);
  const KEY = 'pm.bj.v1.cfg';
  const card = (r, s) => r * 4 + (s == null ? 3 : s);            // rank 0='2' .. 12='A'
  const tag = c => E.hilo(c), sg = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
  const TEN = [8, 9, 10, 11];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let tts = true, cur = null, token = 0, voice = null;

  function dealer() { let id = 'sal'; try { id = JSON.parse(localStorage.getItem(KEY) || '{}').dealer || 'sal'; } catch (e) { } return (PM.dealers && PM.dealers.byId[id]) || { id, name: 'Dealer', pitch: 1, rate: 1, img: 'assets/avatars/' + id + '.jpg' }; }
  function pickVoice() { try { const vs = speechSynthesis.getVoices(); voice = vs.find(v => /^en[-_]US/i.test(v.lang) && /Samantha|Daniel|Google US|Aaron|Alex/i.test(v.name)) || vs.find(v => /^en/i.test(v.lang)) || null; } catch (e) { } }
  if (window.speechSynthesis) { pickVoice(); try { speechSynthesis.onvoiceschanged = pickVoice; } catch (e) { } }
  function speak(text) {
    const my = ++token; return new Promise(res => {
      try { speechSynthesis.cancel(); } catch (e) { }
      if (!tts || !window.speechSynthesis) { setTimeout(res, Math.min(5000, 600 + text.length * 38)); return; }
      const d = dealer(), u = new SpeechSynthesisUtterance(text.replace(/<[^>]+>/g, '').replace(/[+]/g, ' plus ').replace(/−/g, ' minus '));
      u.pitch = d.pitch || 1; u.rate = Math.min(1.05, (d.rate || 1) * .95); u.volume = .95; if (voice) u.voice = voice;
      u.onend = u.onerror = () => res(); speechSynthesis.speak(u); const guard = setTimeout(res, 14000); u.onend = u.onerror = () => { clearTimeout(guard); res(); };
    });
  }
  const stopSpeech = () => { token++; try { speechSynthesis.cancel(); } catch (e) { } };

  /* ---------- the lesson steps ----------
     say: what the dealer says (also the caption). stage(el): draws the cards/diagram. ask: an optional practice question. */
  const cardRow = (cs, tags) => '<div class="lrow">' + cs.map(c => `<div class="lc">${PM.gfx.cardEl(c, true).outerHTML.replace('class="card', 'class="card up')}${tags ? `<b class="tg ${tag(c) > 0 ? 'pos' : tag(c) < 0 ? 'neg' : ''}">${sg(tag(c))}</b>` : ''}</div>`).join('') + '</div>';
  const R = () => Math.floor(Math.random() * 13), anyCard = () => card(R(), Math.floor(Math.random() * 4));

  const STEPS = [
    { title: 'Welcome', say: "Welcome to the table. I'm going to teach you card counting from nothing. No maths degree, no secret code. It takes about five minutes to understand, and a few days of practice to do. First, the big idea. A deck of cards has a memory, and I'll show you why that matters.", stage: () => '<div class="lbig">🃏</div>' },
    { title: 'Why it works', say: "Here is the whole secret. When the shoe is full of ten-value cards and aces, that is good for you, the player. You get blackjacks, which pay three to two. You win more doubles. And I, the dealer, bust more, because I am forced to draw on sixteen. When the shoe is full of small cards, the reverse. So if you can keep track of which kind is left, you know when to bet more.", stage: () => cardRow([card(8), card(9), card(10), card(11), card(12)]) + '<p class="lcap">Tens and aces left in the shoe: good for you.</p>' },
    { title: 'Three kinds of card', say: "To keep track, we sort every card into three groups. Two through six are the low cards. We give each one a plus one. Seven, eight and nine are neutral. They are worth nothing, zero. And tens, face cards and aces are the high cards. Each is a minus one. That's the whole system. It's called Hi-Lo.", stage: () => '<div class="ltable"><div class="lo"><b>+1</b>2 3 4 5 6</div><div class="mid"><b>0</b>7 8 9</div><div class="hi"><b>−1</b>10 J Q K A</div></div>' },
    { title: 'Why plus for the small cards?', say: "Think of it like this. When a low card leaves the shoe, what's left gets richer in tens, so the count goes up. When a ten or an ace comes out, what's left is poorer, so the count goes down. A high count means a good shoe for you.", stage: () => '<div class="ltable"><div class="lo"><b>+1</b>low card gone → shoe is richer</div><div class="hi"><b>−1</b>high card gone → shoe is poorer</div></div>' },
    { title: 'Practice: tag a card', say: "Your turn. I will show you a card. Tap its value: plus one, zero, or minus one. Get five in a row.", practice: 'tag' },
    { title: 'The running count', say: "Now we keep a running total, called the running count. You start at zero. Every card you see, you add or subtract. Watch. A five: plus one, so the count is one. A king: minus one, so back to zero. A nine: zero, still zero. A two: plus one. A three: plus one, so the count is two. That's it. Just keep one number in your head.", demo: [card(3), card(11), card(7), card(0), card(1)] },
    { title: 'A trick: cancel pairs', say: "Here is how pros stay fast. Don't add card by card. Look for pairs that cancel. A low card and a high card make zero together. A six and a queen? Cancel, nothing happens. Only count what's left over. That makes it quick enough to do at a real table.", stage: () => cardRow([card(4), card(10)]) + '<p class="lcap">+1 and −1 cancel: 0</p>' },
    { title: 'Practice: running count', say: "Now try a short run. I will show you four cards one at a time. Keep the running count in your head, then tell me the total.", practice: 'run' },
    { title: 'Decks matter: the true count', say: "One more step. A running count of plus six means very little when there are six decks left, but it means a lot when there is only one deck left. So we divide the running count by the number of decks still in the shoe. That is the true count. Running count six, two decks left: true count three. You can round to the nearest whole number.", stage: () => '<div class="ltable"><div class="mid"><b>6 ÷ 2 = +3</b>running count ÷ decks left = true count</div></div>' },
    { title: 'Practice: true count', say: "Let's try it. Divide the running count by the decks left, and round.", practice: 'tc' },
    { title: 'What it is worth', say: "Now, what does the true count do for you? Each plus one of true count is worth roughly half a percent to your edge. The house starts about half a percent ahead of you. So at true count plus one, you are about even. At plus two or three, you are ahead. That is when you bet big. At minus or zero, you bet the table minimum and wait.", stage: () => '<div class="ltable"><div class="hi"><b>TC ≤ 0</b>bet 1 unit</div><div class="mid"><b>TC +1</b>about even</div><div class="lo"><b>TC +2…+5</b>bet 2 to 8 units</div></div>' },
    { title: 'At the table', say: "Here is how to use this game. In Learn mode, the Count tab keeps the numbers for you, so you can watch how they move. In Practice mode, the count is hidden and you keep it yourself, then check. Start with the speed drill in the training room. When you can count a full deck down to zero in under a minute, you are ready.", stage: () => '<div class="lbig">🎯</div>' },
    { title: 'The honest part', say: "One honest word. Counting is legal. It is a mental skill, not cheating. But casinos can ask you to stop playing. It will not make you rich. Your edge is small and the swings are big. And a continuous shuffling machine ruins it completely. Treat it as a fascinating game of probability. And that is exactly what this is. Good luck at the tables.", stage: () => '<div class="lbig">♠ ♥ ♣ ♦</div>' }
  ];

  /* ---------- the player ---------- */
  function start() {
    const m = $('#modal'), s = $('#sheet'); m.classList.remove('hidden'); s.classList.add('lesson'); let i = 0; const d = dealer();
    const close = () => { stopSpeech(); m.classList.add('hidden'); s.classList.remove('lesson'); cur = null; m.onclick = null; };
    m.onclick = e => { if (e.target === m) close(); };
    async function show() {
      const st = STEPS[i]; const my = ++token;
      s.innerHTML = `<div class="lhead"><img src="${d.img}" alt=""><div><b>${d.name}</b><small>Counting 101 · step ${i + 1} of ${STEPS.length}</small></div><button class="lmute" id="lMute" aria-label="Voice on or off">${tts ? '🔊' : '🔇'}</button><button class="lx" id="lX" aria-label="Close">✕</button></div>
        <div class="lbar"><i style="width:${(i) / STEPS.length * 100}%"></i></div><h3 class="ltitle">${st.title}</h3><div class="lstage" id="lStage"></div><div class="lsay" id="lSay">${st.say}</div><div class="lfoot"><button class="lnk" id="lAgain">↻ Hear it again</button><button class="act call" id="lNext"><span>${st.practice ? 'Skip practice' : i === STEPS.length - 1 ? 'Finish' : 'Next'}</span></button></div>`;
      $('#lX').onclick = close; $('#lMute').onclick = () => { tts = !tts; $('#lMute').textContent = tts ? '🔊' : '🔇'; if (!tts) stopSpeech(); };
      $('#lAgain').onclick = () => speak(st.say);
      const next = $('#lNext'); const advance = () => { if (i >= STEPS.length - 1) { try { localStorage.setItem('pm.bj.v1.learned', '1'); } catch (e) { } return close(); } i++; show(); };
      next.onclick = advance;
      const stage = $('#lStage');
      if (st.stage) stage.innerHTML = st.stage();
      if (st.demo) demo(stage, st.demo, my);
      if (st.practice) practice(st.practice, stage, () => { next.firstElementChild.textContent = i === STEPS.length - 1 ? 'Finish' : 'Next'; next.classList.add('pulse'); say2('Well done.'); });
      speak(st.say);
    }
    const say2 = t => { const e = $('#lSay'); if (e) e.innerHTML = t; };
    show();
  }

  /* a worked example: cards appear one by one with the running count beside them */
  async function demo(el, cs, my) {
    let rc = 0; el.innerHTML = '<div class="lrow" id="dRow"></div><div class="lrc">Running count: <b id="dRc">0</b></div>';
    let first = true; for (const c of cs) { await sleep(tts ? (first ? 7500 : 3300) : 900); first = false; if (!$('#dRow')) return; rc += tag(c); const w = document.createElement('div'); w.className = 'lc'; w.innerHTML = PM.gfx.cardEl(c, true).outerHTML.replace('class="card', 'class="card up') + `<b class="tg ${tag(c) > 0 ? 'pos' : tag(c) < 0 ? 'neg' : ''}">${sg(tag(c))}</b>`; $('#dRow').appendChild(w); $('#dRc').textContent = sg(rc) === '0' ? '0' : sg(rc); try { PM.sfx.deal(); } catch (e) { } }
  }

  /* the three little practices */
  function practice(kind, el, done) {
    if (kind === 'tag') {
      let streak = 0, c = anyCard();
      const draw = () => { el.innerHTML = `<div class="lrow">${PM.gfx.cardEl(c, true).outerHTML.replace('class="card', 'class="card up')}</div><div class="lch"><button data-v="1" class="lo">+1</button><button data-v="0" class="mid">0</button><button data-v="-1" class="hi">−1</button></div><div class="lres">Streak: ${streak} / 5</div>`;
        el.querySelectorAll('.lch button').forEach(b => b.onclick = () => { const ok = +b.dataset.v === tag(c); if (ok) { streak++; try { PM.sfx.shine(); } catch (e) { } } else { streak = 0; try { PM.sfx.lose(); } catch (e) { } el.querySelector('.lres').innerHTML = `<span class="bad">Not quite: that card is ${sg(tag(c))}. ${tag(c) > 0 ? 'Low cards, 2 to 6, are plus one.' : tag(c) < 0 ? 'Tens and aces are minus one.' : 'Seven, eight and nine are zero.'}</span>`; setTimeout(() => { c = anyCard(); draw(); }, 1700); return; } if (streak >= 5) { el.querySelector('.lres').innerHTML = '<span class="ok">Five in a row!</span>'; done(); return; } c = anyCard(); draw(); }); };
      draw();
    } else if (kind === 'run') {
      const cs = []; for (let k = 0; k < 4; k++) cs.push(anyCard()); const rc = cs.reduce((a, c) => a + tag(c), 0); let g = 0;
      el.innerHTML = '<div class="lrow" id="pRow"></div><div id="pAsk"></div>';
      (async () => { for (const c of cs) { await sleep(1300); if (!$('#pRow')) return; $('#pRow').innerHTML = PM.gfx.cardEl(c, true).outerHTML.replace('class="card', 'class="card up'); try { PM.sfx.deal(); } catch (e) { } await sleep(900); if ($('#pRow')) $('#pRow').innerHTML = '<div class="lbig dim">?</div>'; }
        if (!$('#pAsk')) return; $('#pAsk').innerHTML = '<p>What is the running count?</p><div class="guess"><button data-g="-1">−</button><b id="pv">0</b><button data-g="1">+</button></div><button class="act call wide" id="pChk"><span>Check</span></button><div class="lres" id="pRes"></div>';
        el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { g += +b.dataset.g; $('#pv').textContent = sg(g) === '0' ? '0' : sg(g); });
        $('#pChk').onclick = () => { const ok = g === rc; $('#pRes').innerHTML = ok ? '<span class="ok">Yes! The count is ' + sg(rc) + '.</span>' : `<span class="bad">The count was ${sg(rc)}: ${cs.map(c => sg(tag(c))).join(' ')}. Try again.</span>`; if (ok) done(); else { g = 0; $('#pv').textContent = '0'; } }; })();
    } else {
      const dl = [1, 2, 2, 3, 4][Math.floor(Math.random() * 5)], rc = dl * (1 + Math.floor(Math.random() * 3)) + (Math.random() < .5 ? 0 : 1), tc = Math.round(rc / dl); let g = 0;
      el.innerHTML = `<div class="big"><div><small>RUNNING COUNT</small><b>${sg(rc)}</b></div><div><small>DECKS LEFT</small><b>${dl}</b></div></div><div class="guess"><button data-g="-1">−</button><b id="pv">0</b><button data-g="1">+</button></div><button class="act call wide" id="pChk"><span>Check</span></button><div class="lres" id="pRes"></div>`;
      el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { g += +b.dataset.g; $('#pv').textContent = sg(g) === '0' ? '0' : sg(g); });
      $('#pChk').onclick = () => { const ok = g === tc; $('#pRes').innerHTML = ok ? `<span class="ok">Right: ${sg(rc)} ÷ ${dl} = ${sg(tc)}.</span>` : `<span class="bad">${sg(rc)} ÷ ${dl} = ${(rc / dl).toFixed(1)}, which rounds to ${sg(tc)}. Try the next one.</span>`; if (ok) done(); else setTimeout(() => practice('tc', el, done), 1800); };
    }
  }

  BJ.lesson = { start, stop: stopSpeech, steps: STEPS };
})();
