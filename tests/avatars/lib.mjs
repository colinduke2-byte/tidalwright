import { createRequire } from 'module';
const require = createRequire('/tmp/claude-0/-home-user-Paper-Trading-App/1a36a0b4-d2b1-56ce-be4a-36ac0f6d8992/scratchpad/demo/shot.mjs');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
export async function open(query = 'mode=walk&play=1', viewport = { width: 1280, height: 720 }, extra = []) {
  const browser = await chromium.launch({ args: [...extra, '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall'))) logs.push(m.type() + ': ' + m.text()); if (m.type() === 'log') console.log('page:', m.text()); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  await page.goto('http://127.0.0.1:8773/index-avatars.html?' + query);
  await page.waitForFunction(() => window.__tw && window.__tw.remote, null, { timeout: 30000 });
  await page.evaluate(() => { window.__tw.freeze = true; });
  return { browser, page, logs };
}
