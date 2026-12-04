// Integration helper (agent Z): node tests/zone/z-eval.mjs <file.js> [query] [page]  -- runs the file's body as an async function in the page
// (window.__tw ready, frozen, not rendering), prints the returned value and console errors.
import { open } from './harness.mjs';
import { readFileSync } from 'fs';
const [file, q = 'play=1', pg = 'index.html'] = process.argv.slice(2);
const h = await open(pg, q, process.env.VIEW ? { width: +process.env.VIEW.split('x')[0], height: +process.env.VIEW.split('x')[1] } : {});
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const out = await h.ev(`(async () => { ${readFileSync(file, 'utf8')} })()`);
console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 1));
if (process.env.SHOT) { await h.ev(() => { window.__tw.noRender = false; }); await h.page.waitForTimeout(+(process.env.WAIT || 2500)); await h.page.screenshot({ path: process.env.SHOT }); }
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n').slice(0, 3000) : 'no console errors');
await h.close();
