/* draws the home-screen icons (no image service needed): node tools/make_icons.js */
const { chromium } = require('playwright'), path = require('path');
const SPADE = 'M50 7C50 7 11 38 11 60c0 14 11 22 22 22 7 0 12-3 15.5-7.5C48 85 44 91 35 95h30c-9-4-13-10-13.5-20.5C55 79 60 82 67 82c11 0 22-8 22-22C89 38 50 7 50 7Z';
const svg = (maskable) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
<defs><radialGradient id="g" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#1b6a46"/><stop offset=".55" stop-color="#0d3a27"/><stop offset="1" stop-color="#050f0a"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6e4a6"/><stop offset=".5" stop-color="#e6c36a"/><stop offset="1" stop-color="#a97f2a"/></linearGradient></defs>
<rect width="100" height="100" fill="url(#g)"/>
${maskable ? '' : '<circle cx="50" cy="50" r="45" fill="none" stroke="#e6c36a" stroke-opacity=".55" stroke-width="1.1"/><circle cx="50" cy="50" r="41.5" fill="none" stroke="#e6c36a" stroke-opacity=".25" stroke-width=".6"/>'}
<g transform="translate(50 52) scale(${maskable ? 0.52 : 0.62}) translate(-50 -52)"><path d="${SPADE}" fill="#000" opacity=".35" transform="translate(0 2.5)"/><path d="${SPADE}" fill="url(#gold)" stroke="#fff3c4" stroke-opacity=".5" stroke-width=".6"/></g></svg>`;
(async () => {
  const b = await chromium.launch(), out = path.join(__dirname, '..', 'assets', 'icons');
  for (const [name, size, mask] of [['icon-512.png', 512, false], ['icon-192.png', 192, false], ['apple-touch-icon.png', 180, false], ['maskable-512.png', 512, true]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<body style="margin:0">${svg(mask).replace('width="1024" height="1024"', `width="${size}" height="${size}"`)}</body>`);
    await p.screenshot({ path: path.join(out, name) }); await p.close(); console.log('wrote', name);
  }
  await b.close();
})();
