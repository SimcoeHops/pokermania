/* A small generative grammar for table talk. Banked lines (assets/lines) are complete sentences written offline; this assembles NEW ones at play time from nested wildcards,
   so the same moment is rarely worded the same way twice. Still no network and no language model: just a recursive template expander.

   Template syntax (everything inside [ ]; {slots} such as {opp} {pot} {hand} are left alone for talk.js to fill from the real game):
     [cat]            a random fragment from category `cat` (the speaker's own voice fragments are preferred where they exist; fragments can contain more wildcards)
     [cat:a]          modifiers: a (a/an), cap, low, up
     [?cat]           optional, 50 percent;  [??cat] 25 percent;  [???cat] 12 percent
     [x|y|z]          inline choice (each part can hold wildcards);  [x||] allows "nothing"
     [=n:cat]         pick from cat, remember it as n and print it;  [$n] prints it again (callbacks: "A flush? A FLUSH?")
     [@fn]            a live value: time of day, street, pot size in words, a nickname for the opponent... (see FN); fails the attempt if it has nothing to say */
(function (root) {
  'use strict';
  const PM = root.PM = root.PM || {}, R = PM.rng;
  const G = {}, T = { b: {}, d: {} }, V = {}, FN = {}, recentFrag = {};
  const Fail = new Error('gram-fail');
  const rnd = a => a[R.randInt(a.length)];
  const vowel = /^(?:[aeiou]|hour|honest|heir|8|11|18|ex|x|f\b|l\b|m\b|n\b|r\b|s\b)/i, notVowel = /^(?:uni|use|usu|one|once|eu|ubiq)/i;
  const article = w => (/^\s*$/.test(w) ? '' : ((vowel.test(w.trim()) && !notVowel.test(w.trim())) ? 'an ' : 'a '));

  function matching(s, i) { let d = 0; for (let k = i; k < s.length; k++) { if (s[k] === '[') d++; else if (s[k] === ']') { d--; if (!d) return k; } } return -1; }
  function splitTop(s, ch) { const out = []; let d = 0, cur = ''; for (const c of s) { if (c === '[') d++; else if (c === ']') d--; if (c === ch && d === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }

  function poolFor(cat, env) {
    const v = env.id && V[env.id] && V[env.id][cat], g = G[cat];
    if (v && v.length && (!g || R.rand() < 0.72)) return v;
    if (g) return g;
    if (v && v.length) return v;
    throw Fail;
  }
  function fragment(cat, env) {
    const pool = poolFor(cat, env), rf = recentFrag[cat] || (recentFrag[cat] = []);
    let cand = pool.filter(t => !rf.includes(t)); if (!cand.length) cand = pool;
    const t = rnd(cand); rf.push(t); if (rf.length > Math.min(14, Math.floor(pool.length / 2))) rf.shift();
    return t;
  }
  function mods(txt, ms) {
    for (const m of ms) { if (m === 'a') txt = article(txt) + txt; else if (m === 'cap') txt = txt.charAt(0).toUpperCase() + txt.slice(1); else if (m === 'low') txt = txt.charAt(0).toLowerCase() + txt.slice(1); else if (m === 'up') txt = txt.toUpperCase(); }
    return txt;
  }
  function tok(inner, env, depth) {
    let p = 1; const q = /^\?+/.exec(inner);
    if (q) { p = q[0].length === 1 ? 0.5 : q[0].length === 2 ? 0.25 : 0.12; inner = inner.slice(q[0].length); if (R.rand() > p) return ''; }
    const parts = splitTop(inner, '|'); if (parts.length > 1) return expand(rnd(parts), env, depth + 1);
    let m = /^=(\w+):(.+)$/.exec(inner);
    if (m) { const v = tok(m[2], env, depth + 1); env.vars[m[1]] = v; return v; }
    if (!/^[$@]?[A-Za-z_]\w*(\([^)]*\))?(:\w+)*$/.test(inner)) return expand(inner, env, depth + 1);   // plain text such as [?very ] or [?well,]
    const ms = inner.split(':'), head = ms.shift();
    if (head[0] === '$') { const v = env.vars[head.slice(1)]; if (v === undefined) throw Fail; return mods(v, ms); }
    if (head[0] === '@') { const am = /^@(\w+)(?:\(([^)]*)\))?$/.exec(head), f = am && FN[am[1]]; if (!f) throw Fail; const v = f(env, am[2] ? am[2].split(',') : []); if (v === null || v === undefined || v === '') throw Fail; return mods(String(v), ms); }
    return mods(expand(fragment(head, env), env, depth + 1), ms);
  }
  function expand(s, env, depth) {
    if (depth > 7) throw Fail;
    let out = '', i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '[') { const j = matching(s, i); if (j < 0) throw Fail; out += tok(s.slice(i + 1, j), env, depth); i = j + 1; } else { out += c; i++; }
    }
    return out;
  }
  /** spacing, punctuation and capitals after the pieces are glued together */
  function tidy(t) {
    t = t.replace(/\s+/g, ' ').trim().replace(/\s+([,.!?;:])/g, '$1').replace(/([,;:])\s*([.!?])/g, '$2').replace(/([.!?])\s*[.,]+/g, '$1').replace(/,\s*,/g, ',').replace(/\.{2}(?!\.)/g, '.').replace(/\s+—\s+—/g, ' —');
    t = t.replace(/^([^A-Za-z0-9{$"'“]*)([a-z])/, (m, a, b) => a + b.toUpperCase()).replace(/([.!?]["”']?\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());
    if (t && !/[.!?…"”')]$/.test(t)) t += '.';
    return t;
  }

  /* ---------- live values ---------- */
  const num = v => (v == null ? NaN : parseFloat(String(v).replace(/[^0-9.]/g, '')));
  const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const potBB = c => { const p = num(c.pot), b = num(c.bb); return p > 0 && b > 0 ? p / b : NaN; };
  Object.assign(FN, {
    weekday: () => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()],
    daypart: () => { const h = new Date().getHours(); return h < 5 ? 'this late at night' : h < 12 ? 'this morning' : h < 17 ? 'this afternoon' : h < 22 ? 'tonight' : 'this late'; },
    street: env => { const g = env.g, s = g && g.street; return s === 'flop' ? 'the flop' : s === 'turn' ? 'the turn' : s === 'river' ? 'the river' : s === 'preflop' ? 'preflop' : null; },
    numsmall: () => WORDS[2 + R.randInt(6)],
    streak: env => { const n = num(env.ctx.streak); return n >= 1 && n <= 12 ? WORDS[n] : n > 12 ? String(n) : null; },
    handno: env => { const n = num(env.ctx.n); return n ? 'hand ' + n : null; },
    potword: env => {
      const b = potBB(env.ctx); if (!(b > 0)) return null;
      return b < 6 ? rnd(['a little pot', 'a nibble', 'pocket change', 'a snack of a pot']) : b < 20 ? rnd(['a decent pot', 'a respectable pot', 'a fair bit of money', 'a pot with some meat on it']) : b < 60 ? rnd(['a real pot', 'serious money', 'a big one', 'a pot with a pulse']) : rnd(['a monster', 'a house payment', 'a whale of a pot', 'a pot you could rent a boat with']);
    },
    oppref: env => {
      const o = env.ctx.opp; if (!o) return null; if (o === 'you') return rnd(['you', 'you', 'you there', 'our friend across the table']);
      return rnd([o, o, o, 'old ' + o, 'our friend ' + o, o + ' over there', 'good old ' + o]);
    },
    cardname: env => { const c = env.ctx.card; if (!c) return null; const r = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', 10: 'ten', 9: 'nine', 8: 'eight', 7: 'seven', 6: 'six', 5: 'five', 4: 'four', 3: 'three', 2: 'deuce' }[c.slice(0, -1)], s = { '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs' }[c.slice(-1)]; return r && s ? r + ' of ' + s : null; },
    cardslang: env => {
      const c = env.ctx.card; if (!c) return null; const r = c.slice(0, -1), red = /[♥♦]/.test(c);
      const S = { A: ['the bullet', 'the ace', 'the big slick card'], K: ['the cowboy', 'the king'], Q: ['the lady', 'the queen'], J: ['the hook', 'the jack'], 10: ['the dime', 'the ten'], 9: ['the nine'], 8: ['the snowman', 'the eight'], 7: ['the hockey stick', 'the seven'], 6: ['the six'], 5: ['the wheel card', 'the five'], 4: ['the sailboat', 'the four'], 3: ['the crab', 'the three'], 2: ['the duck', 'the deuce'] }[r];
      return S ? rnd(S) + (R.rand() < 0.3 ? (red ? ' in red' : ' in black') : '') : null;
    },
    /** a callback to something that happened earlier in this session ("that bad beat back on hand 4"); nothing to say until something memorable has happened */
    recall: env => {
      const now = num(env.ctx.n) || 0, m = (PM.gram.mem || []).filter(x => x.no < now); if (!m.length) return null; const x = rnd(m), ago = now - x.no;
      return x.text + rnd(ago <= 1 ? [' just now', ' a hand ago'] : ago <= 3 ? [' a few hands back', ' earlier', ' back on hand ' + x.no] : [' way back on hand ' + x.no, ' from earlier', ' a while ago']);
    },
    /** verb agreement when the subject is the human: [@v(rebuys,rebuy)] -> "rebuy" for "you" */
    v: (env, a) => (env.ctx.opp === 'you' ? a[1] : a[0]),
    oppbe: env => (env.ctx.opp ? (env.ctx.opp === 'you' ? 'you are' : env.ctx.opp + ' is') : null),
    opp: env => env.ctx.opp || null,
    tablecount: env => { const g = env.g; return g ? WORDS[Math.min(12, g.seats.filter(s => !s.out).length)] : null; }
  });

  /* ---------- building a line ---------- */
  function make(id, kind, moment, ctx, g) {
    const tl = T[kind] && T[kind][moment]; if (!tl || !tl.length) return null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const env = { id, ctx: ctx || {}, g, vars: {} };
      try {
        let t = tidy(expand(rnd(tl), env, 0)), bad = false;
        t = t.replace(/\{(\w+)\}/g, (m, k) => { const v = (ctx || {})[k]; if (v === undefined || v === null || v === '') { bad = true; return m; } return v; });
        if (!bad) t = tidy(t);
        if (!bad && t.length >= 6 && t.length <= 190 && !/\[|\]|undefined/.test(t)) return t;
      } catch (e) { if (e !== Fail) throw e; }
    }
    return null;
  }
  const add = (target, cat, arr) => { (target[cat] = target[cat] || []).push(...arr); };
  PM.gram = {
    G, T, FN, make, expand: (s, ctx, id, g) => tidy(expand(s, { id, ctx: ctx || {}, g, vars: {} }, 0)), tidy,
    cats: (o) => Object.keys(o).forEach(k => add(G, k, o[k])),
    tmpl: (kind, o) => Object.keys(o).forEach(k => add(T[kind], k, o[k])),
    voice: (id, frags) => { const v = V[id] = V[id] || {}; Object.keys(frags || {}).forEach(k => { if (Array.isArray(frags[k])) add(v, k, frags[k].filter(x => typeof x === 'string')); }); },
    mem: [], hasVoice: id => !!V[id], _V: V
  };
})(typeof window !== 'undefined' ? window : globalThis);
