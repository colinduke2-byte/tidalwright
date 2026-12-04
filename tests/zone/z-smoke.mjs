// Integration smoke (agent Z): load a page, advance, list console messages. node tests/zone/z-smoke.mjs [page] [query] [seconds]
import { open } from './harness.mjs';
const [pg = 'index.html', q = 'play=1', secs = '6'] = process.argv.slice(2);
const t0 = Date.now();
const h = await open(pg, q);
const warns = []; h.page.on('console', (m) => { if (m.type() === 'warning') warns.push(m.text()); });
console.log('loaded in', Date.now() - t0, 'ms');
const r = await h.ev((s) => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; const t = performance.now(); tw.advance(s); return { ms: performance.now() - t, mode: tw.player.mode, keys: Object.keys(tw).length, err: document.getElementById('err').textContent }; }, Number(secs));
console.log(JSON.stringify(r));
await h.ev(() => { window.__tw.noRender = false; window.__tw.freeze = false; });
await h.page.waitForTimeout(3000);
await h.page.screenshot({ path: process.env.SHOT || '/tmp/z-smoke.png' });
console.log('errors', h.errors.length); for (const e of h.errors.slice(0, 20)) console.log(' ', e.slice(0, 600));
console.log('warnings', warns.length); for (const e of warns.slice(0, 10)) console.log(' ', e.slice(0, 300));
await h.close();
