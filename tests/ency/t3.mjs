// 112-species scale test: clones fill the book to 112 (route-patched, game files untouched).
import { open, ROOT } from './h.mjs';
import { readFileSync } from 'fs';
const W = +process.argv[2] || 1280, H = +process.argv[3] || 720, tag = process.argv[4] || '1280';
const h = await (async () => {
  // patch journal.js on the way in
  const { chromium } = await import('/opt/node-tools/node_modules/playwright/index.js').then((m) => m.default ?? m);
  return null;
})();
import { createRequire } from 'module';
const { chromium } = createRequire('/opt/node-tools/node_modules/playwright/index.js')('/opt/node-tools/node_modules/playwright');
import { existsSync } from 'fs'; import { join, extname } from 'path';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const CLONES = `const ALL_SPECIES = () => { const base = [...SPECIES, ...EXTRA_SPECIES], out = [...base], Z = ['reef','kelp','wreck','flats','open','deep'], R = ['common','common','uncommon','rare','legendary'], T = ['day','night','dusk','any'];
  for (let i = 0; out.length < 112; i++) { const b = base[i % 14]; out.push({ ...b, id: 'x' + i, name: 'Test fish ' + (i + 1) + ' of the ' + Z[i % 6], latin: 'Testus fishus ' + i, zones: [Z[i % 6], Z[(i * 5 + 1) % 6]], rarity: R[i % 5], time: T[i % 4], depth: [1 + (i % 7), 8 + i % 40], size: [0.2 + (i % 9) * 0.1, 0.5 + (i % 9) * 0.3], facts: ['It is a test fish number ' + i + '.', 'It lives where the test says.'], encounter: false, protect: undefined }); }
  return out; };`;
await page.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
  let body = readFileSync(f);
  if (u.pathname === '/journal.js') body = body.toString().replace("const ALL_SPECIES = () => [...SPECIES, ...EXTRA_SPECIES];", CLONES);
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body });
});
await page.goto('http://tw.test/index-ency.html?play=1');
await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await page.waitForTimeout(1500);
const ev = (fn, a) => page.evaluate(fn, a);
const out = {};
out.total = await ev(() => window.__tw.journal.counts().creatures);
// open once so the creature list exists, get ids in guide order
await ev(() => { window.__tw.journal.open('creatures'); window.__tw.journal.ency.filter({ sort: 'habitat' }); });
const ids = await ev(() => { const j = window.__tw.journal; j.ency.filter({ status: '' , sort: 'habitat'}); return j.ency.shown(); });
out.shownAll = ids.length;
// caught 60, seen 30, unknown 22
const res = await ev(async (ids) => {
  const j = window.__tw.journal, st = window.__tw.state; j.close();
  ids.forEach((id, i) => {
    if (i < 60) { for (let n = 0; n < 2; n++) { st.g.day = 10 + i + n; { const it = { speciesId: id, name: id, length: 0.3 + n * 0.1, weight: 1.234 + i + n, method: 'rod', caughtDay: 10 + i + n }; st.g.stats.best[id] = Math.max(st.g.stats.best[id] ?? 0, it.weight); st.emit('catch', it, 'bag'); } } }
    else if (i < 90) j.noteSpecies(id, 'seen');
  });
  const fullBytes = j.saveBytes();
  // and the same with every species caught, 3 times each, to get the upper bound
  const solo = JSON.stringify(j.data());
  ids.forEach((id, i) => { if (i >= 60) { st.g.day = 99; { const it = { speciesId: id, name: id, length: 12.345, weight: 987.654, method: 'rod', caughtDay: 99 }; st.g.stats.best[id] = it.weight; st.emit('catch', it, 'bag'); } } });
  return { mixed: fullBytes, allCaught: j.saveBytes(), saveStr: JSON.stringify(window.__tw.state.g).length, keys: Object.keys(j.data().p).length, known: j.known.length, sample: JSON.stringify(j.data().p).slice(-200) };
}, ids);
out.saveSize = res;
console.log(JSON.stringify(out));
await browser.close();
console.log(errors.join('\n') || 'no console errors');
