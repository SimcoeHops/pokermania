// random-hand driver: H.fuzz(count, seed) -> array of hero-decision records (JSON-safe)
H.fuzz = async function (count, seed, opts) {
  opts = opts || {}; H.setSeed(seed); const out = [];
  for (let k = 0; k < count; k++) {
    const n = opts.n || (2 + H.ri(5)), bbv = 2, bbs = [30, 60, 100, 200, 15][H.ri(5)];
    const stacks = Array.from({ length: n }, () => Math.max(4, Math.round(bbv * bbs * (0.2 + H.rnd() * 1.3))));
    stacks[0] = Math.max(4, Math.round(bbv * bbs * (0.3 + H.rnd() * 1.2)));
    const st = { open: 0.1 + H.rnd() * 0.5, limp: H.rnd() * 0.3, threebet: H.rnd() * 0.18, station: H.rnd() * 0.4, bet: 0.2 + H.rnd() * 0.5, raise: H.rnd() * 0.2 };
    const cfg = { n, stacks, bb: bbv, button: H.ri(n), villain: H.randomVillain(st), hero: H.randomHero(H.rnd() < 0.5 ? 'passive' : 'random') };
    try { const recs = await H.run(cfg); recs.forEach(r => { r.hand = k; r.st = st; out.push(r); }); } catch (e) { out.push({ error: String(e && e.stack || e), hand: k }); }
  }
  return out;
};
