// The page before the game stands (index.html, the plain script): a loading card with a bar, a plain line when a file cannot be had,
// and the card for phones and tablets, up before anything is downloaded, with a way on.
//   bash blane.sh timeout 230 node --import ./tests/zone/on-index.mjs tests/boot/start-browser.mjs [picture folder]
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, OUT = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
/** matchMedia is told what the device has: Chromium's own emulation knows only "touch or not". */
async function visit(ctx, pointers, { lose = null, hold = null } = {}) {
  const c = await browser.newContext(ctx), reqs = [];
  if (pointers) await c.addInitScript((P) => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q in P ? { matches: P[q], media: q, addEventListener() {}, removeEventListener() {}, addListener() {} } : real(q)); }, pointers);
  await c.route('**/*', async (r) => { const p = decodeURIComponent(new URL(r.request().url()).pathname), f = join(ROOT, p); reqs.push(p);
    if (hold && hold.test(p)) return;   // never answered
    if ((lose && lose.test(p)) || !existsSync(f)) return r.fulfill({ status: 404, body: '' }).catch(() => {});
    r.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }).catch(() => {}); });
  const page = await c.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
  page.goto('http://tw.test/index.html?mute=1').catch(() => {});
  await page.waitForSelector('#boot'); return { c, page, reqs, errors, js: () => reqs.filter((p) => p.endsWith('.js')).length, says: () => page.evaluate(() => document.querySelector('#boot')?.innerText.replace(/\s+/g, ' ') || '') };
}
const TOUCH = { '(pointer: coarse)': true, '(any-pointer: coarse)': true, '(any-pointer: fine)': false }, BOTH = { '(pointer: coarse)': false, '(any-pointer: coarse)': true, '(any-pointer: fine)': true };
const { defaultBrowserType: a, ...iphone } = devices['iPhone 13'], { defaultBrowserType: b, ...pixel } = devices['Pixel 7'], { defaultBrowserType: d, ...ipad } = devices['iPad Pro 11'];

for (const [n, ctx, P] of [['iPhone', iphone, TOUCH], ['Android phone that claims a fine pointer', pixel, { ...TOUCH, '(any-pointer: fine)': true }], ['iPad', ipad, TOUCH]]) {
  const v = await visit(ctx, P); await v.page.waitForTimeout(700);
  ok(`${n}: told what the game needs, nothing downloaded`, /needs a computer with a keyboard and a mouse/.test(await v.says()) && v.js() === 0, `${v.reqs.length} request(s): ${await v.says()}`);
  if (OUT) await v.page.screenshot({ path: join(OUT, `boot-${n.split(' ')[0]}.png`) });
  if (n === 'iPad') {
    await v.page.locator('#boot button').tap(); await v.page.waitForTimeout(300);
    ok('Continue anyway: the loading card, and the files start', /Loading the game/.test(await v.says()) && v.js() > 0, `${v.js()} files so far`);
    await v.page.waitForFunction(() => window.__tw && window.__tw.player && !document.getElementById('boot'), null, { timeout: 120000 });
    ok('and the game stands, its title up, no error', await v.page.evaluate(() => window.__tw.menu.onTitle && !document.getElementById('later')) && !v.errors.length, v.errors.join('; '));
  }
  await v.c.close();
}
{
  const v = await visit({ viewport: { width: 1280, height: 800 }, hasTouch: true }, BOTH, { hold: /ocean\.js$/ }); await v.page.waitForTimeout(2500);
  ok('a touch-screen laptop: no such card, the game loads', /Loading the game/.test(await v.says()) && v.js() > 50, `${v.js()} files`);
  const w = await v.page.evaluate(() => parseFloat(document.querySelector('#boot .bar i').style.width) || 0);
  ok('the bar moves as the files arrive', w > 5 && w < 100, `${w} %`);
  if (OUT) await v.page.screenshot({ path: join(OUT, 'boot-loading.png') });
  await v.c.close();
}
{
  const v = await visit({ viewport: { width: 1280, height: 800 } }, null, { lose: /\/ocean\.js$/ }); await v.page.waitForTimeout(3000);
  ok('a file that cannot be had: a plain line', /could not be loaded/.test(await v.says()), await v.says());
  if (OUT) await v.page.screenshot({ path: join(OUT, 'boot-failed.png') });
  await v.c.close();
}
{
  const v = await visit({ viewport: { width: 1280, height: 800 } }, null);
  await v.page.waitForFunction(() => window.__tw && window.__tw.player && !document.getElementById('boot'), null, { timeout: 120000 });
  ok('a computer: the card goes when the game stands', v.errors.length === 0, `${v.js()} files at a start (the bar counts on 480)`);
  await v.c.close();
}
await browser.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
