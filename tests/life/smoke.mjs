import { open } from './lib.mjs';
import { measure } from './calls.mjs';
const { browser, page, logs } = await open(process.argv[2] || 'play=1&mode=dive');
await page.evaluate(() => window.__tw.advance(3));
await page.waitForTimeout(1500);
await page.screenshot({ path: 'p2shots/life/_smoke.png' });
console.log(JSON.stringify(await measure(page)));
console.log(logs.slice(0, 5).join('\n') || 'no console errors');
await browser.close();
