// Agent M (island life) test helpers: open index-fauna.html in headless Chromium (SwiftShader), freeze the loop.
import { createRequire } from 'module';
const require = createRequire('/opt/node-tools/node_modules/x.js');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
export async function open(query = 'play=1', viewport = { width: 1280, height: 720 }, page0 = 'index-fauna.html') {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall'))) logs.push(m.type() + ': ' + m.text()); if (m.type() === 'log') console.log('page:', m.text()); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  await page.goto(`http://127.0.0.1:8793/${page0}?` + query);
  let err = null; page.on('pageerror', (e) => { err = err || e; });
  for (let i = 0; i < 480; i++) { if (!err && logs.some((l) => l.startsWith('pageerror'))) err = new Error(logs.join('\n')); if (err) { console.log(logs.join('\n')); throw err; } if (await page.evaluate(() => !!(window.__tw && window.__tw.islandLife))) break; await page.waitForTimeout(500); }
  if (!(await page.evaluate(() => !!(window.__tw && window.__tw.islandLife)))) throw new Error('page never came up: ' + logs.join('\n'));
  await page.evaluate(() => { window.__tw.freeze = true; });
  return { browser, page, logs };
}
