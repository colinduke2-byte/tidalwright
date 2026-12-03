// node evalshot.mjs <port> <out.png> <query> <waitMs> <js-to-eval-before-shot>
import { createRequire } from 'module';
const { chromium } = createRequire('/tmp/claude-0/-home-user-Paper-Trading-App/1a36a0b4-d2b1-56ce-be4a-36ac0f6d8992/scratchpad/demo/shot.mjs')('playwright');
const [port, out, query = '', wait = '2500', js = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (['error'].includes(m.type()) || m.text().startsWith('OUT')) logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:${port}/index.html${query ? '?' + query : ''}`);
await page.waitForTimeout(Number(wait));
if (js) console.log('eval:', JSON.stringify(await page.evaluate(js)));
await page.waitForTimeout(1500);
await page.screenshot({ path: out });
console.log(logs.slice(0, 20).join('\n') || 'no console errors');
await browser.close();
