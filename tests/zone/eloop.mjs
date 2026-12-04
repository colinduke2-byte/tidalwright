// node tests/zone/eloop.mjs [script] : runs tests/e-loop.js (the core loop: new game, catch, sell, buy, sleep, save)
// on index.html, served by routing (no web server needed). Prints its result rows and console errors.
import { open } from './harness.mjs';
import { readFileSync } from 'fs';
const file = process.argv[2] || new URL('../e-loop.js', import.meta.url).pathname;
const h = await open(process.env.PAGE || 'index.html', '', {});
await h.page.waitForTimeout(2500);
const body = readFileSync(file, 'utf8');
const rows = await h.ev(`(async () => { ${body} })()`);
for (const r of rows) console.log(JSON.stringify(r));
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
