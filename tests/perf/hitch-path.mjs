// Hitches over one scripted first session, with the real frame loop and the real loading card (prewarm on):
//   title -> New game -> Set sail -> sail out of the home harbour -> sail to Palm Ring -> dive there -> Gullhaven town -> night.
//   node --import ./tests/zone/on-index.mjs tests/perf/hitch-path.mjs [label] [--size=960x540] [--step=3] [--shots] [--check]
// Every game frame records how long the frame() callback ran (JS plus the graphics calls it makes: a shader compile, a geometry
// or texture upload shows here), the shader programs, textures and geometries that exist after it, the time spent in WebGL
// shader compile/link, texture upload and buffer upload calls, the JS heap (a drop means a garbage collection ran in the frame)
// and the time of each subsystem's update(). Long tasks outside the frame are recorded too.
// Prints, per leg and for the whole path: frames, p50, p99, worst, frames over 25 ms, and the worst frames with their causes.
// The browser here draws in software (SwiftShader) on a busy machine: compare runs with each other, not with a real GPU.
// --check: exit 1 if any shader program is compiled after the loading card (the warm-up guard; prewarm.js).
// --shots: screenshots at fixed points (seeded, frozen) to tests/perf/out/path-<label>-<n>.png, for before/after comparison.
// Writes tests/perf/out/path-<label>.json.
import { createRequire } from 'module';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const label = args.find((a) => !a.startsWith('--')) || 'now';
const [VW, VH] = arg('size', '480x270').split('x').map(Number), STEP = +arg('step', 20), SHOTS = args.includes('--shots'), CHECK = args.includes('--check');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
mkdirSync(join(ROOT, 'tests/perf/out'), { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
page.setDefaultTimeout(900000);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
await page.addInitScript(() => {
  // a fixed random stream, so two runs build the same things
  let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const acc = window.__acc = { glc: 0, glt: 0, glb: 0, bytes: 0, sys: {} };
  const timeGL = (proto, names, key) => { for (const n of names) { const f = proto[n]; if (!f) continue; proto[n] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { acc[key] += performance.now() - t; if (key === 'glb' && a[1] && a[1].byteLength) acc.bytes += a[1].byteLength; } }; } };
  for (const P of [window.WebGL2RenderingContext && WebGL2RenderingContext.prototype].filter(Boolean)) {
    timeGL(P, ['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog'], 'glc');
    timeGL(P, ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'texStorage2D', 'texStorage3D', 'generateMipmap', 'compressedTexImage2D'], 'glt');
    timeGL(P, ['bufferData', 'bufferSubData'], 'glb');
  }
  const raf = window.requestAnimationFrame.bind(window);
  window.__ft = []; window.__lt = []; let n = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ at: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* no long-task API */ }
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (cb.name !== 'frame') return cb(t);
    try { window.__drive && window.__drive(); } catch (e) { console.error('drive: ' + e.message); }
    const R = window.__tw && window.__tw.renderer, i = R && R.info, p0 = i && i.programs ? i.programs.length : 0;
    acc.glc = acc.glt = acc.glb = acc.bytes = 0; acc.sys = {};
    const h0 = performance.memory ? performance.memory.usedJSHeapSize : 0, a = performance.now();
    try { cb(t); } finally {
      const d = performance.now() - a, h1 = performance.memory ? performance.memory.usedJSHeapSize : 0;
      const p1 = i && i.programs ? i.programs.length : 0;
      const top = Object.entries(acc.sys).sort((x, y) => y[1] - x[1]).slice(0, 4).filter((e) => e[1] > 1).map(([k, v]) => k + ':' + v.toFixed(1));
      window.__ft.push({ n: n++, at: a, d, leg: window.__leg || '', prog: p1, newProg: p1 > p0 ? i.programs.slice(p0).map((p) => (p.name || '') + ':' + String(p.cacheKey || '').slice(0, 60)) : null,
        tex: i ? i.memory.textures : 0, geo: i ? i.memory.geometries : 0, calls: i ? i.render.calls : 0, glc: acc.glc, glt: acc.glt, glb: acc.glb, kb: acc.bytes >> 10, heap: h1 - h0, top });
    }
  });
});
const t0 = Date.now();
await page.goto(`http://tw.test/index.html?mute=1&prewarm=1&seed=7`);
await page.waitForFunction(() => window.__tw && window.__tw.player && window.__prewarm, null, { timeout: 900000 });
const pw = await page.evaluate(() => window.__prewarm);
console.log(`title ready after ${((Date.now() - t0) / 1000).toFixed(1)} s; prewarm ${pw.ms} ms, programs ${pw.programs0} -> ${pw.programs1}, steps ${JSON.stringify(pw.steps)}`);
// time each subsystem's update() (wrapped in place; the frame calls them through the object)
await page.evaluate(() => {
  const tw = window.__tw, acc = window.__acc;
  const wrap = (o, k, m) => { const f = o[m]; if (typeof f !== 'function' || f.__w) return; const g = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { acc.sys[k] = (acc.sys[k] || 0) + performance.now() - t; } }; g.__w = 1; o[m] = g; };
  for (const k of Object.keys(tw)) {
    const d = Object.getOwnPropertyDescriptor(tw, k); if (!d || !('value' in d)) continue;
    const o = d.value; if (!o || typeof o !== 'object') continue;
    for (const m of ['update', 'updateCorals', 'prepass']) { try { wrap(o, k + (m === 'update' ? '' : '.' + m), m); } catch (e) { /* frozen */ } }
  }
  try { wrap(tw.post, 'post.render', 'render'); } catch (e) { /* none */ }
});
// legs are counted in game frames, not seconds, so a slow machine runs the same path (frames here can take seconds each)
const wait = async (n) => { const f0 = await page.evaluate(() => window.__ft.length); await page.waitForFunction((f) => window.__ft.length >= f, f0 + n, { polling: 250 }); };
const leg = (name) => page.evaluate((n) => { window.__leg = n; }, name);
const framesUntil = (fn, arg, maxS) => page.waitForFunction(fn, arg, { timeout: maxS * 1000, polling: 500 }).catch(() => console.log('  (leg timed out)'));

// 1. the title screen
await leg('title'); await wait(4);
// 2. New game and Set sail with real clicks
const click = async (sel) => { const r = await page.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel); if (r) await page.mouse.click(r.x, r.y); return !!r; };
await leg('newgame');
console.log('new game click', await click('[data-act="new"]'));
await framesUntil(() => window.__tw.charLooks && window.__tw.charLooks.isOpen, null, 60);
await wait(3);
console.log('set sail click', await click('.twk-panel [data-act="done"]'));
await framesUntil(() => !window.__tw.state.paused, null, 60);
await wait(12);
// 3. sail out of the harbour and on to Palm Ring: the boat is moved STEP metres a frame along the course (she sails herself too)
const sail = async (name, pts) => {
  await leg(name);
  await page.evaluate(([pts, STEP]) => {
    const tw = window.__tw; let i = 0; const b = tw.boat;
    if (tw.player.mode !== 'helm') tw.player.setMode('helm');
    b.anchorState = 'up'; if (tw.docking && tw.docking.castOff) try { tw.docking.castOff(); } catch (e) { /* not moored */ }
    let x = b.position.x, z = b.position.z;
    window.__drive = () => {
      const [tx, tz] = pts[i]; const dx = tx - x, dz = tz - z, L = Math.hypot(dx, dz);
      if (L < STEP) { if (++i >= pts.length) { window.__drive = null; window.__arrived = true; return; } return; }
      x += dx / L * STEP; z += dz / L * STEP; b.position.x = x; b.position.z = z; b.heading = Math.atan2(dx, dz); b.speed = 6;
    };
    window.__arrived = false;
  }, [pts, STEP]);
  await framesUntil(() => window.__arrived, null, 3600);
  await page.evaluate(() => { window.__drive = null; });
};
const home = await page.evaluate(() => { const b = window.__tw.boat.position; return [b.x, b.z]; });
console.log('start at', home.map((v) => v.toFixed(0)).join(','));
await sail('harbour', [[home[0], home[1] - 60], [home[0] + 60, home[1] - 220]]);
await sail('passage', [[1500, -1000], [1830, -1160]]);
await wait(6);
// 4. dive at Palm Ring, on its outer reef
await leg('dive');
await page.evaluate(() => { const tw = window.__tw, b = tw.boat.position, x = b.x + 8, z = b.z + 4; tw.boat.speed = 0; tw.player.setMode('dive', { x, z, y: Math.max(-6, tw.world.groundAt(x, z) + 2), facing: 0.8 }); tw.cam.reset(0.8); tw.cam.settle(); });
await wait(25);
// 5. Gullhaven town: on the quay, walking
await leg('town');
await page.evaluate(() => {
  const tw = window.__tw, L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayRoot;
  tw.boat.position.set(q.x + 40, 0, q.z + 40); tw.player.setMode('walk', { x: q.x, z: q.z, facing: Math.atan2(L.ax, L.az) + 2.4 }); tw.cam.reset(Math.atan2(L.ax, L.az) + 2.4); tw.cam.settle();
});
await wait(30);
// 6. dusk into night in town
await leg('night');
await page.evaluate(() => { window.__tw.state.g.time = 19.4 / 24 * 1200; });   // state.js: a day is 1200 s
await wait(20);
await page.evaluate(() => { window.__tw.state.g.time = 22 / 24 * 1200; });
await wait(15);
await leg('end');

const ft = await page.evaluate(() => window.__ft), lt = await page.evaluate(() => window.__lt);
const pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] : 0;
const play = ft.filter((r) => r.leg && r.leg !== 'title');
const sum = (rows) => { const d = rows.map((r) => r.d); return { frames: d.length, p50: +pct(d, 0.5).toFixed(1), p99: +pct(d, 0.99).toFixed(1), worst: +Math.max(0, ...d).toFixed(1), over25: d.filter((x) => x > 25).length, over50: d.filter((x) => x > 50).length,
  programs: rows.length ? rows[rows.length - 1].prog - (rows[0].prog - (rows[0].newProg ? rows[0].newProg.length : 0)) : 0, gc: rows.filter((r) => r.heap < -2e6).length }; };
const out = { label, size: [VW, VH], prewarm: pw, legs: {}, all: sum(play) };
for (const L of ['title', 'newgame', 'harbour', 'passage', 'dive', 'town', 'night']) { out.legs[L] = sum(ft.filter((r) => r.leg === L)); console.log(L.padEnd(8), JSON.stringify(out.legs[L])); }
console.log('ALL     ', JSON.stringify(out.all));
const med = pct(play.map((r) => r.d), 0.5);
out.worst = play.slice().sort((a, b) => b.d - a.d).slice(0, 25).map((r) => ({ n: r.n, leg: r.leg, ms: +r.d.toFixed(0), over: +(r.d - med).toFixed(0), compile: +r.glc.toFixed(0), tex: +r.glt.toFixed(0), buf: +r.glb.toFixed(0), kb: r.kb, gc: r.heap < -2e6, newProg: r.newProg, top: r.top }));
console.log('worst frames (ms over the median; compile/tex/buf = WebGL time in the frame; top = update() times):');
for (const w of out.worst) console.log(' ', JSON.stringify(w));
out.newPrograms = play.filter((r) => r.newProg).map((r) => ({ leg: r.leg, n: r.n, names: r.newProg }));
console.log('programs compiled after the card:', out.newPrograms.reduce((a, r) => a + r.names.length, 0), JSON.stringify(out.newPrograms).slice(0, 1500));
out.longTasksOutsideFrames = lt.filter((t) => !ft.some((r) => r.at >= t.at - 1 && r.at <= t.at + t.d)).filter((t) => t.d > 50).map((t) => +t.d.toFixed(0));
console.log('long tasks (> 50 ms) with no game frame in them:', out.longTasksOutsideFrames.length, out.longTasksOutsideFrames.slice(0, 20).join(' '));
writeFileSync(join(ROOT, `tests/perf/out/path-${label}.json`), JSON.stringify({ ...out, frames: ft }, null, 0));
console.log(errors.length ? 'CONSOLE:\n' + errors.slice(0, 10).join('\n') : 'no console errors');
await browser.close();
if (CHECK) { const n = out.newPrograms.reduce((a, r) => a + r.names.length, 0); console.log(n ? `FAIL ${n} shader programs compiled in play after the warm-up` : 'PASS no shader program compiled in play after the warm-up'); process.exit(n ? 1 : 0); }
