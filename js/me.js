/* The player's own profile: a name and one of 32 painted characters. Stored on this device only.
   The name is the same one the multiplayer screens already used (pm.pnet.name); the character is new (pm.me.hero).
   fieldHTML() is one compact control (portrait chip + name box, tap the portrait to open the character grid) that every screen shares:
   the welcome screen, table settings, the host screen and both join screens. */
(function (g) {
  const PM = g.PM = g.PM || {};
  const HEROES = [['blackcat', 'Shadow'], ['teen', 'Bubbles'], ['nana', 'Nana'], ['hustler', 'Hustler'], ['rookie', 'Rookie'], ['salesman', 'Slick'], ['sweats', 'Sweats'], ['bartender', 'Bartender'], ['persian', 'Duchess'], ['dog', 'Duke'], ['boxer', 'Rocky'], ['professor', 'Prof'], ['thinker', 'Thinker'], ['bossl', 'Boss Lady'], ['fisher', 'Grandpa'], ['tiki', 'Mahalo'], ['pro', 'The Pro'], ['cowboy', 'Dusty'], ['biker', 'Tank'], ['bulldog', 'Bruno'], ['tabby', 'Ginger'], ['kid', 'Lucky'], ['tourist', 'Tourist'], ['sheriff', 'Sheriff'], ['showgirl', 'Vegas Vi'], ['magician', 'Magica'], ['shades', 'Cool Kid'], ['astro', 'Astro'], ['retriever', 'Sir Biscuit'], ['capkid', 'Cap'], ['roller', 'High Roller'], ['gent', 'The Gent']];
  const NK = 'pm.pnet.name', HK = 'pm.me.hero', listeners = [];
  const clean = s => String(s || '').replace(/[<>&"'`]/g, '').trim().slice(0, 12);
  const ok = id => HEROES.some(h => h[0] === id);
  const get = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  const random = () => HEROES[Math.floor(Math.random() * HEROES.length)][0];
  const hero = () => { const v = get(HK); if (ok(v)) return v; const n = random(); put(HK, n); return n; };
  const name = () => get(NK);
  const img = id => { id = id === undefined ? hero() : id; return ok(id) ? 'assets/avatars/hero_' + id + '.jpg' : ''; };
  const label = id => (HEROES.find(h => h[0] === id) || [0, ''])[1];
  const setName = n => put(NK, clean(n));
  function setHero(id) { id = ok(id) ? id : ''; put(HK, id); listeners.forEach(f => { try { f(id); } catch (e) { } }); }
  const face = id => id ? `<img src="${img(id)}" alt="" draggable="false">` : '<span class="mean">?</span>';
  /** inputId: the id the host/join code already reads the name from */
  function fieldHTML(inputId, opts) {
    opts = opts || {}; const cur = hero();
    return `<div class="mefield"><div class="merow"><button type="button" class="mechip" aria-label="Choose your character" aria-expanded="false">${face(cur)}<i>change</i></button>
      <input id="${inputId}" class="menm" maxlength="12" value="${name()}" placeholder="${opts.ph || 'Your name'}" autocomplete="off" enterkeyhint="done"></div>
      <div class="herogrid" hidden>${HEROES.map(h => `<button type="button" class="hg ${h[0] === cur ? 'on' : ''}" data-h="${h[0]}" title="${h[1]}"><img src="${img(h[0])}" alt="${h[1]}" draggable="false" loading="lazy"><span>${h[1]}</span></button>`).join('')}</div></div>`;
  }
  /** hooks up a field inside root; picking a character saves it at once (and suggests its name if the box is empty) */
  function wire(root, inputId) {
    const f = root.querySelector('.mefield'); if (!f) return; const chip = f.querySelector('.mechip'), grid = f.querySelector('.herogrid'), inp = f.querySelector('.menm');
    chip.onclick = () => { grid.hidden = !grid.hidden; chip.setAttribute('aria-expanded', String(!grid.hidden)); };
    inp.addEventListener('change', () => setName(inp.value)); inp.addEventListener('blur', () => setName(inp.value));
    grid.querySelectorAll('.hg').forEach(b => b.onclick = () => {
      const id = b.dataset.h; setHero(id); grid.querySelectorAll('.hg').forEach(x => x.classList.toggle('on', x === b)); chip.firstElementChild.outerHTML = face(id);
      if (!inp.value.trim()) { inp.value = label(id); setName(inp.value); }
      grid.hidden = true; chip.setAttribute('aria-expanded', 'false');
    });
  }
  PM.me = { HEROES, random, hero, name, img, label, setName, setHero, fieldHTML, wire, onHero: f => listeners.push(f), valid: ok };
})(window);
