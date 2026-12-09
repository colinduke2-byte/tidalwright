// Layout review (Phase 8): draws the labels, buildings, docks, lines and marks over the maps made by maps-node.mjs, one PNG per map,
// in a plain static page (no game). node tests/layout/sheet.mjs [dir]   (default p8shots/layout/maps) -> <dir>/../map-<name>.png
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const DIR = (process.argv[2] || new URL('../../p8shots/layout/maps/', import.meta.url).pathname).replace(/\/?$/, '/');
const D = JSON.parse(readFileSync(DIR + 'maps.json', 'utf8'));
const browser = await chromium.launch(); const page = await browser.newPage({ deviceScaleFactor: 1, viewport: { width: 1100, height: 1100 } });
const CAT = { island: '#ffe08a', home: '#ffb067', town: '#ff9b6b', outpost: '#ff6fd8', landmark: '#9ef0ff', ruin: '#c9a6ff', carving: '#ffffff', dive: '#ff5a5a', lighthouse: '#fff36b', spot: '#7dff9b', seafloor: '#b7c7ff', lamp: '#ffd34d' };
for (const M of D.maps) {
  const img = 'data:image/png;base64,' + readFileSync(DIR + M.name + '.png').toString('base64');
  const html = await page.evaluate(({ M, D, CAT, img }) => {
    const S = (x, z) => [(x - M.x0) / M.step, (z - M.z0) / M.step], inside = (x, z) => { const [a, b] = S(x, z); return a >= -5 && b >= -5 && a <= M.n + 5 && b <= M.m + 5; };
    const sea = M.name === 'sea', big = M.step <= 0.5, el = [];
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const label = (x, z, t, c, dy = -6, size = sea ? 12 : 11) => { const [a, b] = S(x, z); el.push(`<text x="${a + 5}" y="${b + dy}" fill="${c}" font-size="${size}" stroke="#000" stroke-width="3" paint-order="stroke">${esc(t)}</text>`); };
    const dot = (x, z, c, r = 3.5) => { const [a, b] = S(x, z); el.push(`<circle cx="${a}" cy="${b}" r="${r}" fill="${c}" stroke="#000" stroke-width="1"/>`); };
    if (sea) { for (const I of D.islands) { const [a, b] = S(I.x, I.z); el.push(`<circle cx="${a}" cy="${b}" r="${I.r / M.step}" fill="none" stroke="#ffffff55" stroke-dasharray="3 3"/>`); label(I.x, I.z + I.r, I.name, '#ffffff', 14, 14); }
      for (let k = -8; k <= 8; k += 2) { const [a] = S(k * 1000, 0), [, b] = S(0, k * 1000); el.push(`<line x1="${a}" y1="0" x2="${a}" y2="${M.m}" stroke="#ffffff22"/><line x1="0" y1="${b}" x2="${M.n}" y2="${b}" stroke="#ffffff22"/>`); } }
    for (const L of D.lines) { const pts = L.pts.filter(([x, z]) => inside(x, z)).map(([x, z]) => S(x, z).join(',')).join(' '); if (pts) el.push(`<polyline points="${pts}" fill="none" stroke="${L.cat === 'street' ? '#ff9b6b' : '#ffe08a'}" stroke-width="${big ? 3 : 2}" stroke-dasharray="${L.cat === 'trail' ? '4 3' : ''}"/>`); }
    for (const B of D.buildings) {
      if (!inside(B.x, B.z) || sea) continue;
      const c = Math.cos(B.ry || 0), s = Math.sin(B.ry || 0), hw = B.w / 2, hd = B.d / 2;
      const P = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => S(B.x + lx * c + lz * s, B.z - lx * s + lz * c).join(',')).join(' ');
      const fr = S(B.x + hd * s, B.z + hd * c), ctr = S(B.x, B.z);
      el.push(`<polygon points="${P}" fill="${B.town === 'settlers' ? '#a0e0ff55' : '#ffffff66'}" stroke="${B.town === 'settlers' ? '#4fc3ff' : '#ff6b3d'}" stroke-width="1.5"/><line x1="${ctr[0]}" y1="${ctr[1]}" x2="${fr[0]}" y2="${fr[1]}" stroke="#000" stroke-width="1.5"/>`);
      if (big) label(B.x, B.z, B.id, '#ffffff', 4, 11);
    }
    for (const K of D.docks) { const b = K.berth; if (!b || !inside(b.x0, b.z0)) continue; const len = b.len ?? 27, a = S(b.x0, b.z0), e = S(b.x0 + b.dx * len, b.z0 + b.dz * len); el.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${e[0]}" y2="${e[1]}" stroke="#8b5a2b" stroke-width="${Math.max(3, (b.w || 2.2) / M.step)}"/>`); if (!sea) label(b.x0 + b.dx * len, b.z0 + b.dz * len, K.name, '#ffcf9e'); }
    for (const p of D.places) {
      if (p.x == null || !inside(p.x, p.z)) continue;
      if (sea && ['lamp', 'home', 'town', 'island'].includes(p.cat)) continue;
      if (p.cat === 'lamp' && !big) continue;
      dot(p.x, p.z, CAT[p.cat] || '#fff', p.cat === 'lamp' ? 2.5 : 3.5);
      if (p.cat !== 'lamp' && (!sea || p.cat !== 'spot')) label(p.x, p.z, (sea ? '' : p.cat + ': ') + p.name, CAT[p.cat] || '#fff');
      if (p.cat === 'dive' && p.landing) dot(p.landing.x, p.landing.z, '#ff5a5a', 2);
      if (p.cat === 'outpost' && p.site && !sea) { const s = p.site, a = S(s.x, s.z), e = S(s.end.x, s.end.z); el.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${e[0]}" y2="${e[1]}" stroke="#ff6fd8" stroke-width="3"/>`); }
    }
    const scaleM = sea ? 2000 : M.step >= 1.5 ? 200 : M.step >= 1 ? 100 : 20, sl = scaleM / M.step;
    el.push(`<rect x="10" y="${M.m - 30}" width="${sl}" height="6" fill="#fff" stroke="#000"/><text x="12" y="${M.m - 36}" fill="#fff" font-size="12" stroke="#000" stroke-width="3" paint-order="stroke">${scaleM} m · north up (-z) · ${M.name} · ${M.step} m per pixel</text>`);
    document.body.style.margin = '0'; document.body.style.background = '#000';
    document.body.innerHTML = `<div style="position:relative;width:${M.n}px;height:${M.m}px;font-family:sans-serif"><img src="${img}" style="position:absolute;left:0;top:0"><svg width="${M.n}" height="${M.m}" style="position:absolute;left:0;top:0">${el.join('')}</svg></div>`;
    return [M.n, M.m];
  }, { M, D, CAT, img });
  await page.setViewportSize({ width: html[0], height: html[1] });
  await page.waitForTimeout(100);
  await page.screenshot({ path: DIR + '../map-' + M.name + '.png' });
  console.log('wrote map-' + M.name + '.png');
}
await browser.close();
