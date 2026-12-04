// Review probe: what the shared audio costs when it starts (first click), and where the cost comes from.
//   node tests/review/audio-mem.mjs            everything as shipped
//   STUB=music,boatsound node tests/review/audio-mem.mjs    the named modules replaced by empty stand-ins (served by the route, no game file is edited)
// It counts AudioContexts, nodes made and AudioBuffer bytes (an init script wraps the constructors), and samples the JS heap.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const STUBS = {
  'music.js': 'export const MOODS=[];export const STRINGS=[];export function ksRender(){}export function createMusicEngine(){}export const music={enabled:true,volume:0,mood:null,wanted:"day",seed:0,engine:null,setEnabled(){},setVolume(){},subscribe(){return()=>{}},moodFor(){return "day"},update(){}};',
  'boatsound.js': 'export function createBoatSound(){}export const boatsound={engine:null,update(){}};',
};
const stub = new Set((process.env.STUB || '').split(',').filter(Boolean).map((s) => s + '.js'));
const SECS = +(process.env.SECS || 40);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
const errors = []; let crashed = false;
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('crash', () => { crashed = true; console.log('PAGE CRASHED'); });
await page.addInitScript(() => {
  const C = window.__ac = { ctx: 0, nodes: {}, bufBytes: 0, bufs: 0, events: 0 };
  const AC = window.AudioContext; if (!AC) return;
  window.AudioContext = class extends AC { constructor(...a) { super(...a); C.ctx++; } };
  for (const k of Object.getOwnPropertyNames(BaseAudioContext.prototype)) {
    if (!k.startsWith('create')) continue; const f = BaseAudioContext.prototype[k];
    BaseAudioContext.prototype[k] = function (...a) { C.nodes[k] = (C.nodes[k] | 0) + 1; if (k === 'createBuffer') { C.bufs++; C.bufBytes += (a[0] | 0) * (a[1] | 0) * 4; } return f.apply(this, a); };
  }
  for (const k of ['setValueAtTime', 'setTargetAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']) { const f = AudioParam.prototype[k]; AudioParam.prototype[k] = function (...a) { C.events++; return f.apply(this, a); }; }
});
await page.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url()), name = u.pathname.replace(/^\//, '');
  if (stub.has(name)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: STUBS[name] });
  const f = join(ROOT, decodeURIComponent(u.pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
const snap = () => page.evaluate(() => ({ heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576), ac: JSON.parse(JSON.stringify(window.__ac)), state: window.__tw?.renderer ? 'ok' : '?', frames: window.__tw?.renderer?.info?.render?.frame | 0,
  t: (() => { try { return +((window.__twAudio && 0) || 0); } catch (e) { return 0; } })() }));
try {
  await page.goto('http://tw.test/index.html?play=1&hour=11' + (process.env.Q ? '&' + process.env.Q : ''));
  await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 300000 });
  await page.waitForTimeout(4000);
  console.log('before click', JSON.stringify(await snap()));
  await page.mouse.click(480, 270);
  const t0 = Date.now();
  while (Date.now() - t0 < SECS * 1000 && !crashed) { await page.waitForTimeout(5000); const s = await snap(); const n = Object.values(s.ac.nodes).reduce((a, b) => a + b, 0); console.log(`+${Math.round((Date.now() - t0) / 1000)}s heap ${s.heapMB} MB, contexts ${s.ac.ctx}, nodes made ${n}, buffers ${s.ac.bufs} (${(s.ac.bufBytes / 1048576).toFixed(1)} MB), param events ${s.ac.events}, frames ${s.frames}`); if (Date.now() - t0 > (SECS - 6) * 1000) console.log(JSON.stringify(s.ac.nodes)); }
} catch (e) { console.log('ERROR', String(e.message).split('\n')[0]); }
console.log('crashed:', crashed, 'errors:', errors.slice(0, 5));
await browser.close().catch(() => {});
