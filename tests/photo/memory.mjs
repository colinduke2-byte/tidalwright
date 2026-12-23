// What a picture costs in memory: 30 pictures in a row in the real game, with the browser's own numbers beside them.
//   node --import ./tests/zone/on-index.mjs tests/photo/memory.mjs [shots=30]
// Every WebGL allocation is counted by a wrapper put in before the page starts (bytes asked for, less bytes given back), so the numbers are
// those of the game and not of this machine's software drawing. BIG=1: a 3840 x 2160 window. NODRAW=1: every draw call is skipped (textures
// and buffers are still made): the only way a 4K window is bearable without a graphics card. LOCK=1: the mouse is captured, as a player's
// is; headless Chrome's page then grows by itself (see CONTROL). CONTROL=1: no game at all, one empty page with the mouse captured. GAME=dir: another copy of the game.
import { createRequire } from 'module';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const N = +process.argv[2] || 30, E = process.env, BIG = !!E.BIG, W = BIG ? 3840 : 640, H = BIG ? 2160 : 360, MB = (b) => +(b / 1048576).toFixed(1);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('crash', () => console.log('THE PAGE CRASHED'));
page.setDefaultTimeout(200000);
/** Memory of each process of this browser, MB (a page's own process is 'renderer'). */
function rss() {
  const kids = new Map(), info = new Map();
  for (const p of readdirSync('/proc')) if (/^\d+$/.test(p)) try {
    const st = readFileSync(`/proc/${p}/stat`, 'utf8'), pp = +st.slice(st.lastIndexOf(')') + 2).split(' ')[1]; if (!kids.has(pp)) kids.set(pp, []); kids.get(pp).push(+p);
    const cmd = readFileSync(`/proc/${p}/cmdline`, 'utf8'); info.set(+p, { t: (/--type=([\w-]+)/.exec(cmd) || [0, 'browser'])[1], kb: +(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${p}/status`, 'utf8')) || [0, 0])[1], chrome: /chrom|headless/i.test(cmd) });
  } catch (e) { /* gone */ }
  const out = {}, go = (p) => { for (const k of kids.get(p) || []) { const i = info.get(k); if (i && i.chrome) out[i.t] = Math.round((out[i.t] || 0) + i.kb / 1024); go(k); } }; go(process.pid);
  return `page ${out.renderer || 0} MB, drawing ${out['gpu-process'] || 0} MB`;
}
const lock = !!(E.LOCK || E.CONTROL);
await page.addInitScript(([nodraw, lock]) => {
  if (!lock) Element.prototype.requestPointerLock = function () { return Promise.reject(new Error('no mouse capture in this test')); };
  const G = window.__gpu = { tex: 0, buf: 0, rb: 0, nTex: 0, nFb: 0, nBuf: 0, nRb: 0, nProg: 0, canvases: 0, canvasPx: 0, urls: 0, urlBytes: 0, moves: 0 };
  window.addEventListener('mousemove', () => { G.moves++; }, true);
  const P = WebGL2RenderingContext.prototype, wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { return f.call(this, o, a); }; };
  const bpp = (f) => ({ 0x8814: 16, 0x881A: 8, 0x8C3A: 4, 0x8229: 1, 0x822B: 2, 0x822D: 2, 0x822E: 4, 0x8230: 8, 0x81A5: 2 }[f] || 4), T = new WeakMap(), B = new WeakMap(), R = new WeakMap();
  const bound = {}, key = (t) => (t >= 0x8515 && t <= 0x851A ? 0x8513 : t), rec = (t) => { const x = bound[key(t)]; if (!x) return null; if (!T.has(x)) T.set(x, {}); return T.get(x); };
  const put = (t, face, lvl, b) => { const r = rec(t); if (!r) return; const k = face + ':' + lvl; G.tex += b - (r[k] || 0); r[k] = b; };
  wrap('bindTexture', function (o, a) { bound[a[0]] = a[1]; return o.apply(this, a); });
  wrap('activeTexture', function (o, a) { const r = o.apply(this, a); for (const t of [0x0DE1, 0x8513, 0x806F, 0x8C1A]) bound[t] = this.getParameter({ 0x0DE1: 0x8069, 0x8513: 0x8514, 0x806F: 0x806A, 0x8C1A: 0x8C1D }[t]); return r; });
  wrap('texStorage2D', function (o, a) { let b = 0; for (let i = 0; i < a[1]; i++) b += Math.max(1, a[3] >> i) * Math.max(1, a[4] >> i) * bpp(a[2]); put(a[0], 'all', 0, b * (a[0] === 0x8513 ? 6 : 1)); return o.apply(this, a); });
  wrap('texStorage3D', function (o, a) { let b = 0; for (let i = 0; i < a[1]; i++) b += Math.max(1, a[3] >> i) * Math.max(1, a[4] >> i) * a[5] * bpp(a[2]); put(a[0], 'all', 0, b); return o.apply(this, a); });
  wrap('texImage2D', function (o, a) { const s = a[a.length - 1], w = a.length > 6 ? a[3] : s && s.width, h = a.length > 6 ? a[4] : s && s.height; put(a[0], a[0], a[1], (w || 0) * (h || 0) * bpp(a[2])); return o.apply(this, a); });
  wrap('createTexture', function (o, a) { G.nTex++; return o.apply(this, a); }); wrap('deleteTexture', function (o, a) { if (a[0]) { G.nTex--; const r = T.get(a[0]); if (r) for (const k in r) G.tex -= r[k]; T.delete(a[0]); } return o.apply(this, a); });
  wrap('createFramebuffer', function (o, a) { G.nFb++; return o.apply(this, a); }); wrap('deleteFramebuffer', function (o, a) { if (a[0]) G.nFb--; return o.apply(this, a); });
  let rb = null; wrap('createRenderbuffer', function (o, a) { G.nRb++; return o.apply(this, a); }); wrap('deleteRenderbuffer', function (o, a) { if (a[0]) { G.nRb--; G.rb -= R.get(a[0]) || 0; R.delete(a[0]); } return o.apply(this, a); });
  wrap('bindRenderbuffer', function (o, a) { rb = a[1]; return o.apply(this, a); });
  const rbs = (w, h, f, n) => { if (rb) { const b = w * h * bpp(f) * Math.max(1, n); G.rb += b - (R.get(rb) || 0); R.set(rb, b); } };
  wrap('renderbufferStorage', function (o, a) { rbs(a[2], a[3], a[1], 1); return o.apply(this, a); }); wrap('renderbufferStorageMultisample', function (o, a) { rbs(a[3], a[4], a[2], a[1]); return o.apply(this, a); });
  wrap('createBuffer', function (o, a) { G.nBuf++; return o.apply(this, a); }); wrap('deleteBuffer', function (o, a) { if (a[0]) { G.nBuf--; G.buf -= B.get(a[0]) || 0; B.delete(a[0]); } return o.apply(this, a); });
  wrap('bufferData', function (o, a) { const b = this.getParameter({ 0x8892: 0x8894, 0x8893: 0x8895, 0x8A11: 0x8A28 }[a[0]] || 0x8894), n = typeof a[1] === 'number' ? a[1] : a[1] ? a[1].byteLength : 0; if (b) { G.buf += n - (B.get(b) || 0); B.set(b, n); } return o.apply(this, a); });
  wrap('createProgram', function (o, a) { G.nProg++; return o.apply(this, a); });
  if (nodraw) for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) P[n] = function () {};
  const ce = document.createElement.bind(document); document.createElement = (n, ...a) => { if (String(n).toLowerCase() === 'canvas') G.canvases++; return ce(n, ...a); };
  const tu = HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL = function (...a) { const u = tu.apply(this, a); G.urls++; G.urlBytes += u.length; G.canvasPx = Math.max(G.canvasPx, this.width * this.height); return u; };
}, [!!E.NODRAW, lock]);
const cdp = await page.context().newCDPSession(page);
if (E.CONTROL) {
  await page.setContent('<canvas width=300 height=200 style="width:100%;height:100%"></canvas><script>document.querySelector("canvas").addEventListener("click", (e) => e.target.requestPointerLock())</script>');
  console.log('empty page: ' + rss()); await page.mouse.click(200, 150);
  for (let s = 5; s <= 40; s += 5) { await page.waitForTimeout(5000); console.log(`${s} s after the capture: ${rss()}; captured ${await page.evaluate(() => !!document.pointerLockElement)}, ${await page.evaluate(() => window.__gpu?.moves)} mouse moves`); }
  await browser.close(); process.exit(0);
}
const ROOT = E.GAME ? E.GAME + '/' : new URL('../../', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
await page.route('http://tw.test/**', (route) => { const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname)); return existsSync(f) ? route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: 'not found' }); });
await page.goto('http://tw.test/index.html?play=1&mode=walk&px=0&pz=-30&hour=12');
await page.waitForFunction(() => window.__tw && window.__tw.wildlife && window.__tw.photo && window.__tw.post, null, { timeout: 150000 });
await page.evaluate(() => { const tw = __tw; tw.freeze = true; tw.noRender = true; tw.advance(2); if (!(tw.state.g.wild && tw.state.g.wild.cam)) { tw.state.g.money = 5000; tw.wildlife.camera.buy(); } tw.player.tool = 'camera'; tw.advance(0.3); });
if (lock) await page.mouse.click(W / 2, H / 2); else await page.evaluate(() => __tw.photo.raise());
await page.evaluate(() => { __tw.advance(0.5); for (let i = 0; i < 2; i++) __tw.post.render(__tw.scene, __tw.camera); });
const read = async () => { const { usedSize } = (await cdp.send('HeapProfiler.collectGarbage'), await cdp.send('Runtime.getHeapUsage')); return { heap: usedSize, os: rss(), ...(await page.evaluate(() => { const i = __tw.renderer.info.memory, ls = Object.keys(localStorage).map((k) => localStorage[k].length); __tw.state.save && __tw.state.save();
  return { ...window.__gpu, geo: i.geometries, save: JSON.stringify(__tw.state.g).length, store: ls.reduce((a, b) => a + b, 0), album: __tw.wildlife.camera.thumbs.size, shots: __tw.photo.shots, up: __tw.wildlife.camera.active }; })) }; };
const line = (n, r) => console.log(`${String(n).padStart(3)} heap ${MB(r.heap)} MB; textures ${r.nTex} (${MB(r.tex)} MB), render buffers ${r.nRb} (${MB(r.rb)} MB), frame buffers ${r.nFb}, geometry ${r.geo} (${MB(r.buf)} MB), programs ${r.nProg}; canvases made ${r.canvases}, data URLs ${r.urls} (${(r.urlBytes / 1024).toFixed(0)} KB); save ${(r.save / 1024).toFixed(0)} KB, album ${r.album}; ${r.os}`);
let first = null, last = null; const ms = [];
const SHOT0 = (await page.evaluate(() => __tw.photo.shots)) | 0;
console.log(`${W} x ${H}${E.NODRAW ? ', draw calls skipped' : ''}${lock ? ', mouse captured' : ''}`); line('at eye', await read());
// the same twelve views with no picture taken, round after round, until a round loads nothing more: what the world still loads is not a picture's cost
let calm = await read(), rounds = 0;
for (; rounds < 8; rounds++) { for (let i = 0; i < 12; i++) await page.evaluate((i) => { const tw = __tw; tw.photo.look(i * Math.PI / 6, -0.05); tw.advance(2); tw.post.render(tw.scene, tw.camera); }, i); const r = await read(); line('look', r); const same = r.nTex === calm.nTex && r.nProg === calm.nProg && r.canvases === calm.canvases && Math.abs(r.geo - calm.geo) < 3; calm = r; if (same) break; }
for (let i = 0; i < N; i++) {
  // another way to look each time round, and the same twelve views again after twelve: what the first round loads is not a leak
  const t = await page.evaluate((i) => { const tw = __tw; tw.photo.look((i % 12) * Math.PI / 6, -0.05); tw.advance(0.8); const t = performance.now(); const o = { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 300, clientY: 180, pointerType: 'mouse' }, el = tw.renderer.domElement; el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })); return performance.now() - t; }, i); ms.push(t);
  if (i === 11 || i === N - 1 || i % 6 === 5) { const r = await read(); line(i + 1, r); if (i === 11) first = r; last = r; }
}
let bad = 0; const ok = (s, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${s}  ${i}`); if (!c) bad++; };
const n = N - 12;
ok(`${N} pictures were taken`, last.shots - SHOT0 >= N, String(last.shots - SHOT0));
ok('the world had finished loading before the first picture', rounds < 8, `${rounds + 1} rounds of looking`);
if (first && last !== first) {
  ok('after the first twelve views no texture, render buffer or frame buffer is added', last.nTex <= first.nTex + 2 && last.nRb <= first.nRb && last.nFb <= first.nFb, `${last.nTex - first.nTex}, ${last.nRb - first.nRb}, ${last.nFb - first.nFb}`);
  ok('and no graphics memory', last.tex + last.rb - first.tex - first.rb < 2e6, `${MB(last.tex + last.rb - first.tex - first.rb)} MB in ${n} pictures`);
  ok('the page\'s own memory does not grow by more than 0.2 MB a picture', last.heap - first.heap < n * 0.2e6, `${MB(last.heap - first.heap)} MB in ${n}`);
  ok('the save grows by less than 100 bytes a picture', last.save - first.save < n * 100, `${last.save - first.save} bytes in ${n}`);
}
ok('no picture is copied larger than the album\'s small size', last.canvasPx <= 160 * 90 * 4, String(last.canvasPx));
ok('no canvas is made for each picture', last.canvases - (first || last).canvases <= 1, `${last.canvases - (first || last).canvases} in ${n}`);
console.log(`one picture: middle ${ms.slice().sort((a, b) => a - b)[N >> 1].toFixed(0)} ms, longest ${Math.max(...ms).toFixed(0)} ms (this machine draws in software)`);
if (errors.length) console.log('page errors: ' + errors.slice(0, 4).join(' | '));
await browser.close(); process.exit(bad ? 1 : 0);
