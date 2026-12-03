import { createRequire } from 'module';
const require = createRequire('/tmp/claude-0/-home-user-Paper-Trading-App/1a36a0b4-d2b1-56ce-be4a-36ac0f6d8992/scratchpad/demo/shot.mjs');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs=[]; page.on('console', m=>{ if(['error','warning'].includes(m.type())) logs.push(m.type()+': '+m.text()); }); page.on('pageerror', e=>logs.push('pageerror '+e.message));
await page.goto('http://127.0.0.1:8773/index-avatars.html?mode=walk&play=1');
await page.waitForTimeout(3000);
const r = await page.evaluate(() => { const w=__tw.world; const out={dock:w.dock, spawnBoat:[__tw.boat.position.x,__tw.boat.position.z], reef:w.reef, g:[]};
 for (let z=-60; z<=0; z+=5) out.g.push([z, [-10,0,10,20].map(x=>+w.groundAt(x,z).toFixed(2))]); out.p=[__tw.player.position.x,__tw.player.position.y,__tw.player.position.z]; return out; });
console.log(JSON.stringify(r)); console.log(logs.join('\n')); await browser.close();
