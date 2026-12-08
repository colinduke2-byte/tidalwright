// Hitches while a game starts and when new kinds of things first appear.
//   node --import ./tests/zone/on-index.mjs tests/perf/hitch.mjs [label] [--secs=30] [--scene=start,town,reef,animal] [--size=640x360]
// Loads index.html?play=1 (a new game: state.newGame) with the real frame loop running (nothing frozen, nothing skipped) and
// records, for every game frame, how long the frame() callback ran (JS and the graphics calls it makes, which is where a shader
// compile or a geometry or texture upload stalls the page) and how many shader programs, textures and geometries exist after
// it. Scenes, one after the other in the same page, each timed for a few seconds in the real loop:
//   start    the first --secs seconds after the game's first frame (a new game)
//   town     the first sight of Gullhaven town (teleport to the quay, walking)
//   reef     the first reef dive (teleport into the water at the home reef)
//   animal   the first big animal: a great white shark spawned 14 m from the diver
// Prints, per scene: frames, median, p95, worst frame (callback ms), frames over 50 ms, shader programs compiled during it,
// textures and geometries first uploaded during it, and the worst frame's time. The machine here has no GPU (software GL): the
// callback time is the stall the page sees, while drawing itself is done off the main thread, so the numbers are a floor of
// what a real GPU shows, not the 4070 Ti's. Writes tests/perf/out/hitch-<label>.json.
import { createRequire } from 'module';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const label = args.find((a) => !a.startsWith('--')) || 'now';
const SECS = +arg('secs', 30), SCENES = arg('scene', 'start,town,reef,animal').split(','), [VW, VH] = arg('size', '640x360').split('x').map(Number);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };

const t0 = Date.now();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
page.setDefaultTimeout(600000);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
// the recorder wraps the game's frame callback (the one named "frame") before the page's own scripts run
await page.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.__ft = []; window.__ftOn = true; let n = 0;
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (cb.name !== 'frame' || !window.__ftOn) return cb(t);
    const a = performance.now();
    try { cb(t); } finally {
      const d = performance.now() - a, R = window.__tw && window.__tw.renderer, i = R && R.info;
      window.__ft.push({ n: n++, at: a, d, prog: i && i.programs ? i.programs.length : 0, tex: i ? i.memory.textures : 0, geo: i ? i.memory.geometries : 0 });
    }
  });
});
await page.goto('http://tw.test/index.html?play=1&mute=1&hour=11' + (arg('query', '') ? '&' + arg('query', '') : ''));
await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 600000 });
const loadMs = Date.now() - t0;
console.log(`page ready after ${(loadMs / 1000).toFixed(1)} s (module load, world build, any prewarm)`);

const out = { label, size: [VW, VH], loadMs, scenes: {} };
let prewarmInfo = null;
if (/prewarm=1/.test(arg('query', ''))) {   // the first frame waits for the prewarm: time it from page start, then record the first 30 s of play
  await page.waitForFunction(() => window.__prewarm, null, { timeout: 900000 });
  prewarmInfo = await page.evaluate(() => window.__prewarm);
  console.log(`prewarm done after ${((Date.now() - t0) / 1000).toFixed(1)} s from page start (prewarm itself ${prewarmInfo.ms} ms, ${prewarmInfo.programs1 - prewarmInfo.programs0} programs, ${prewarmInfo.textures} textures; steps ${JSON.stringify(prewarmInfo.steps)})`);
  out.prewarm = prewarmInfo; out.readyMs = Date.now() - t0;
}
const mark = () => page.evaluate(() => window.__ft.length);
const slice = (from) => page.evaluate((from) => window.__ft.slice(from), from);
const names = () => page.evaluate(() => (window.__tw.renderer.info.programs || []).map((p) => p.name + ':' + (p.cacheKey || '').slice(0, 140)));
const pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] : 0;
function summarise(name, rows, wallS) {
  const d = rows.map((r) => r.d), over = d.filter((x) => x > 50).length, worst = d.length ? Math.max(...d) : 0;
  const wi = d.indexOf(worst), p0 = rows.length ? rows[0].prog : 0, last = rows.length ? rows[rows.length - 1] : { prog: 0, tex: 0, geo: 0 };
  const s = { frames: rows.length, seconds: +wallS.toFixed(1), median: +pct(d, 0.5).toFixed(1), p95: +pct(d, 0.95).toFixed(1), worst: +worst.toFixed(1), worstAtFrame: wi, over50: over, over100: d.filter((x) => x > 100).length,
    programs: last.prog - p0, textures: last.tex - (rows[0] ? rows[0].tex : 0), geometries: last.geo - (rows[0] ? rows[0].geo : 0),
    top5: d.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(([x, i]) => `#${i}:${x.toFixed(0)}ms`) };
  out.scenes[name] = s; console.log(`${name.padEnd(8)} frames ${String(s.frames).padStart(4)}  median ${s.median} ms  p95 ${s.p95}  worst ${s.worst} ms  >50 ms: ${s.over50}  >100 ms: ${s.over100}  new programs ${s.programs}  new textures ${s.textures}  new geometries ${s.geometries}  top ${s.top5.join(' ')}`);
}

try {
  if (SCENES.includes('start')) {
    const from = 0, w0 = Date.now(), prog0 = await names();
    await page.waitForTimeout(SECS * 1000);
    const rows = await slice(from); summarise('start', rows, (Date.now() - w0) / 1000);
    const prog1 = await names(); out.startPrograms = prog1.length; out.newProgramNames = prog1.slice(prog0.length);
  }
  const go = async (name, setup, secs) => {
    await page.evaluate(() => { window.__tw.advance && 0; });
    const from = await mark(), w0 = Date.now(), before = await names();
    await page.evaluate(setup);
    await page.waitForTimeout(secs * 1000);
    const rows = (await slice(from)); summarise(name, rows, (Date.now() - w0) / 1000);
    out.scenes[name].programNames = (await names()).slice(before.length);
  };
  if (SCENES.includes('town')) await go('town', () => {
    const tw = window.__tw, L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayRoot;
    tw.boat.position.set(q.x + 40, 0, q.z + 40); tw.player.setMode('walk', { x: q.x, z: q.z, facing: Math.atan2(L.ax, L.az) + 2.4 }); tw.cam.reset(Math.atan2(L.ax, L.az) + 2.4); tw.cam.settle();
  }, 10);
  if (SCENES.includes('reef')) await go('reef', () => {
    const tw = window.__tw, W = tw.world, x = W.reef.x, z = W.reef.z;
    tw.boat.position.set(x - 4, 0, z); tw.boat.speed = 0; tw.player.setMode('dive', { x, z, y: -5, facing: 0.8 }); tw.cam.reset(0.8); tw.cam.settle();
  }, 10);
  if (SCENES.includes('animal')) await go('animal', () => {
    const tw = window.__tw; tw.sharks.debug.G.censusT = 1e9;
    for (let k = 0; k < 16; k++) { const s = tw.sharks.debug.spawn('greatwhite', 14, (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39); if (s) break; }
  }, 8);
} finally {
  mkdirSync(join(ROOT, 'tests/perf/out'), { recursive: true });
  writeFileSync(join(ROOT, `tests/perf/out/hitch-${label}.json`), JSON.stringify(out, null, 1));
  console.log(errors.length ? 'CONSOLE:\n' + errors.slice(0, 10).join('\n') : 'no console errors');
  await browser.close();
}
