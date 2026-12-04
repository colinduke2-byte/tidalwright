// node pshot.mjs <port> <out.png> <query> <waitMs> [evalJsFile]
// Loads the page, waits, optionally runs an async JS body from a file in the page (await allowed), then screenshots.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('/tmp/claude-0/-home-user-Paper-Trading-App/1a36a0b4-d2b1-56ce-be4a-36ac0f6d8992/scratchpad/demo/shot.mjs');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
const [port, out, query = '', wait = '2500', evalFile] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall'))) logs.push(m.type() + ': ' + m.text()); if (m.type() === 'log') console.log('page:', m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:${port}/index-wx.html${query ? '?' + query : ''}`);
await page.waitForTimeout(Number(wait));
if (evalFile) {
  const body = fs.readFileSync(evalFile, 'utf8');
  const steps = body.split('\n//--MOUSE--\n');
  // segments alternate: page JS, then a node-side mouse action line "down x y" / "up" / "move x y" / "wait ms"
  for (const seg of steps) {
    if (seg.startsWith('#node')) {
      for (const line of seg.split('\n').slice(1)) {
        const [cmd, a, b] = line.trim().split(/\s+/);
        if (cmd === 'move') await page.mouse.move(+a, +b);
        else if (cmd === 'down') await page.mouse.down({ button: a || 'left' });
        else if (cmd === 'up') await page.mouse.up({ button: a || 'left' });
        else if (cmd === 'wait') await page.waitForTimeout(+a);
        else if (cmd === 'key') await page.keyboard.press(a);
      }
    } else if (seg.trim()) {
      const r = await page.evaluate(`(async () => { ${seg} })()`);
      if (r !== undefined) console.log('result:', JSON.stringify(r));
    }
  }
}
await page.screenshot({ path: out });
console.log(logs.slice(0, 20).join('\n') || 'no console errors');
await browser.close();
