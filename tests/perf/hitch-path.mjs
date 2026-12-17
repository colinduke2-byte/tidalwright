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
// Each frame also carries `led`: the frame-build ledger's takers (lod.js frameBudget) that built in it and their ms.
// --coral (Phase 12 task 3.4): the crossing into the far coral chain instead of the home path: after New game and Set sail the boat is carried
// out over the home ring on the chain's side (leave), across the open sea in 2 km steps (sea), held at sea while the package is fetched and
// warmed (warm), carried in over the chain's ring (cross), sailed STEP m a frame round the Long Reef's south end to Brightwater's jetty while
// the region streams in (lagoon), then held 60 m off the two village outriggers nearest each other at 13 h until both are full models (boats).
// Prints every frame over 100 ms with its causes, the near outrigger builds (the 'coral-boats' taker) and the programs compiled after the warm
// (--check fails on those).
// --north (Phase 13 task 1.7, a skeleton): the same crossing into the cold north (regions/north/): leave, sea, warm, cross, then 'arrive', 60
// frames held at the ring with the fjord streaming in. Later tasks add their legs after 'arrive' (the town and its boats, the ice, the kelp
// sound; task 3.6). --check fails on a program compiled after the warm. Until regions/north/region.js exists (task 1.1), --north says so and
// exits 1: it never passes by default.
// Task 3.6 (first pass): after 'arrive', across the open water to 2.5 km off the mouth at 150 m a frame, then in through the mouth at STEP
// m a frame to Ravenhithe's anchorage (fjord), held 60 m off the two town boats nearest each other on day 2 at 10.4 h until both are full models
// (boats), then up the fjord at 50 m a frame to 350 m off the Ice Wall (ice). --check
// also fails on a frame over 100 ms of which the north's own builds took more than 30 ms (the ledger's 'north...' and 'region' takers,
// or the region loader's update, where the north's systems run).
// Task 3.6 (second pass): after 'ice', the legs of what came to main since: ashore in Ravenhithe's yard before the hall until its
// people are built (town; their rig steps are the 'ravenhithe' taker), a dive at the Kenwyn on the Sill (wreck), back down the fjord
// at 100 m a frame past the cairns and out to the Herring Grounds, where a bubble net is forced and played to past the lunge (whales),
// a dive among Kelp Sound's plants (kelp), and Ravenhithe at dusk and at night, ashore (dusk). The pack ice and the bergs are met on
// the way up the fjord (ice). It prints the most each north taker (the ledger's 'north...', 'ravenhithe' and 'region') took of one
// frame and the longest townsperson rig step; --check fails on a frame over 100 ms of which they took more than 30 ms.
import { createRequire } from 'module';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const label = args.find((a) => !a.startsWith('--')) || 'now';
const [VW, VH] = arg('size', '480x270').split('x').map(Number), STEP = +arg('step', 20), SHOTS = args.includes('--shots'), CHECK = args.includes('--check'), NORTH = args.includes('--north'), CORAL = args.includes('--coral') || NORTH, RID = NORTH ? 'north' : 'coral';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
mkdirSync(join(ROOT, 'tests/perf/out'), { recursive: true });
if (NORTH && !existsSync(join(ROOT, 'regions/north/region.js'))) { console.log('FAIL --north: regions/north/region.js does not exist yet (Phase 13 task 1.1), so there is nothing to cross into'); process.exit(1); }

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
      const fb = window.__fb, led = fb ? Object.values(fb.stats.takers).filter((T) => T.frame === fb.stats.frame && T.spent > 0.5).sort((x, y) => y.spent - x.spent).slice(0, 5).map((T) => T.name + ':' + T.spent.toFixed(1)) : [];
      window.__ft.push({ n: n++, at: a, d, leg: window.__leg || '', prog: p1, newProg: p1 > p0 ? i.programs.slice(p0).map((p) => (p.name || '') + ':' + String(p.cacheKey || '').slice(0, 60)) : null,
        tex: i ? i.memory.textures : 0, geo: i ? i.memory.geometries : 0, calls: i ? i.render.calls : 0, glc: acc.glc, glt: acc.glt, glb: acc.glb, kb: acc.bytes >> 10, heap: h1 - h0, top, led,
        region: window.__tw && window.__tw.regionLoader ? window.__tw.regionLoader.state : '' });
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
  // (an accessor is left alone: discs.js keeps `update` as a getter/setter pair round index.html's gate, and wrapping it recursed forever)
  const wrap = (o, k, m) => { const pd = Object.getOwnPropertyDescriptor(o, m); if (pd && !('value' in pd)) return; const f = o[m]; if (typeof f !== 'function' || f.__w) return; const g = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { acc.sys[k] = (acc.sys[k] || 0) + performance.now() - t; } }; g.__w = 1; o[m] = g; };
  for (const k of Object.keys(tw)) {
    const d = Object.getOwnPropertyDescriptor(tw, k); if (!d || !('value' in d)) continue;
    const o = d.value; if (!o || typeof o !== 'object') continue;
    for (const m of ['update', 'updateCorals', 'prepass']) { try { wrap(o, k + (m === 'update' ? '' : '.' + m), m); } catch (e) { /* frozen */ } }
  }
  try { wrap(tw.post, 'post.render', 'render'); } catch (e) { /* none */ }
});
await page.evaluate(async () => { window.__fb = (await import('/lod.js')).frameBudget; window.__O = await import('/origin.js'); });   // the page's own ledger and origin (same modules)
// legs are counted in game frames, not seconds, so a slow machine runs the same path (frames here can take seconds each)
const wait = async (n) => { const f0 = await page.evaluate(() => window.__ft.length); await page.waitForFunction((f) => window.__ft.length >= f, f0 + n, { polling: 250 }); };
const leg = async (name) => { const n = await page.evaluate((n) => { window.__leg = n; return window.__ft.length; }, name); if (CORAL) console.log(`leg ${name} from frame ${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); };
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
let LEGS = ['title', 'newgame', 'harbour', 'passage', 'dive', 'town', 'night'];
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
// The coral path (--coral): the course is in global metres (the origin shifts under the boat at each region change), `step` m a frame
const carryG = async (name, pts, step, until = null) => {
  if (name) await leg(name);
  await page.evaluate(([pts, step, until]) => {
    const tw = window.__tw, b = tw.boat, O = window.__O.ORIGIN; let i = 0;
    if (tw.player.mode !== 'helm') tw.player.setMode('helm');
    b.anchorState = 'up'; if (tw.docking && tw.docking.castOff) try { tw.docking.castOff(); } catch (e) { /* not moored */ }
    window.__arrived = false;
    window.__drive = () => {
      if (until && (until === 'region' ? tw.regionLoader.state === window.__rid : until === 'open' ? tw.regionLoader.state === 'sea' : false)) { window.__drive = null; window.__arrived = true; return; }
      const x = b.position.x + O.x, z = b.position.z + O.z, [tx, tz] = pts[i], dx = tx - x, dz = tz - z, L = Math.hypot(dx, dz);
      if (L < step) { b.position.x = tx - O.x; b.position.z = tz - O.z; if (++i >= pts.length) { window.__drive = null; window.__arrived = true; } return; }
      b.position.x += dx / L * step; b.position.z += dz / L * step; b.heading = Math.atan2(dx, dz); b.speed = 6;
    };
  }, [pts, step, until]);
  await framesUntil(() => window.__arrived, null, 3600);
  await page.evaluate(() => { window.__drive = null; });
};
if (CORAL) {
  LEGS = NORTH ? ['title', 'newgame', 'leave', 'sea', 'warm', 'cross', 'arrive', 'fjord', 'boats', 'town', 'wreck', 'ice', 'whales', 'kelp', 'dusk'] : ['title', 'newgame', 'leave', 'sea', 'warm', 'cross', 'lagoon', 'boats'];
  const C = await page.evaluate(async (rid) => {
    window.__rid = rid;
    const tw = window.__tw, CO = (await import(`/regions/${rid}/region.js`)).default, { ringOf } = await import('/regions/loader.js'), HOME = (await import('/regions/home/region.js')).default;
    tw.weather.force('calm', { instant: true }); tw.state.g.time = 12.9 / 24 * 1200;   // the village boats pass each other off Brightwater at about 13 h
    const l = Math.hypot(CO.at.x, CO.at.z);
    return { at: CO.at, ring: ringOf(CO), hring: ringOf(HOME), ux: CO.at.x / l, uz: CO.at.z / l };
  }, RID);
  const { at, ring, hring, ux, uz } = C, stage = ring + 3500;
  await page.evaluate(([x, z]) => { const tw = window.__tw, O = window.__O.ORIGIN; tw.boat.position.set(x - O.x, 0, z - O.z); }, [ux * (hring - 900), uz * (hring - 900)]);
  await wait(10);
  await carryG('leave', [[ux * (hring + 1500), uz * (hring + 1500)]], 100);
  await wait(30);
  await carryG('sea', [[at.x - ux * stage, at.z - uz * stage]], 2000);
  await leg('warm');
  await page.evaluate(([ux, uz]) => { const b = window.__tw.boat; window.__drive = () => { b.position.x += ux * 0.2; b.position.z += uz * 0.2; b.speed = 6; }; }, [ux, uz]);   // on at 6 m/s
  await framesUntil(() => { const L = window.__tw.regionLoader, R = L.regions.get(window.__rid); return R && R.status === 'ready' && L.state === 'sea'; }, null, 3600);
  await wait(20);
  await page.evaluate(() => { window.__drive = null; });
  const warmEnd = await page.evaluate(() => window.__ft.length);
  await carryG('cross', [[at.x, at.z]], 300, 'region');
  if (NORTH) {
    await leg('arrive'); await wait(60);
    // (3.6 second pass) each of the north's systems timed in the frame's `top` as north.<part> (they run inside the region loader's update)
    await page.evaluate(() => { const acc = window.__acc, parts = window.__tw.regionLoader.regions.get('north').sys.parts;
      for (const [k, P] of Object.entries(parts)) { if (!P || typeof P.update !== 'function' || P.update.__w) continue; const f = P.update; const g = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { acc.sys['north.' + k] = (acc.sys['north.' + k] || 0) + performance.now() - t; } }; g.__w = 1; P.update = g; } });
    // Task 3.6 (first pass): in through the mouth to Ravenhithe's anchorage (fjord), held 60 m off the two town boats nearest each other
    // until both are full models (boats, as the coral chain's), then up the fjord to 350 m off the Ice Wall (ice). Global metres.
    const NF = await page.evaluate(async () => { const F = (await import('/regions/north/layout.js')).FJORD, p = (s) => { const q = F.at(s, 0); return [q.x, q.z]; };
      const L = await import('/regions/north/layout.js'), T = (await import('/regions/north/town.js')).ravenhithe(), S = L.SITES;
      return { off: p(-2500), mouth: [p(-900), p(0)], harbour: [F.harbour.x, F.harbour.z], up: [p(2000), p(4000), p(6000), p(F.iceFront.s - 350)],
        down: [p(4000), p(2000), p(0), p(-900)], herring: [S.herring.x, S.herring.z], kelp: [S.kelpSound.x, S.kelpSound.z], wreck: [S.wreck.x, S.wreck.z],
        yard: [T.centre.x, T.centre.z, Math.atan2(T.hall.x - T.centre.x, T.hall.z - T.centre.z)] }; });
    const G = (p) => [at.x + p[0], at.z + p[1]];
    await leg('fjord');
    await carryG(null, [G(NF.off)], 150);   // the open water from the ring (16.7 km out) to 2.5 km off the mouth, 150 m a frame
    await carryG(null, [...NF.mouth.map(G), G(NF.harbour)], STEP);
    await leg('boats');
    await page.evaluate(() => {
      const tw = window.__tw, sys = tw.regionLoader.regions.get('north').sys.parts.boats, b = tw.boat; tw.state.g.day = 2; tw.state.g.time = 10.4 / 24 * 1200;   // (day 2 is calm: the rower is out, and passes the quay's fishing boat about 100 m off at 10.5 h)
      let pr = null; const bs = sys.boats; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const d = Math.hypot(bs[i].x - bs[j].x, bs[i].z - bs[j].z); if (!pr || d < pr.d) pr = { d, i, j }; }
      window.__drive = () => {
        const q = sys.boats, p = q[pr.i], r = q[pr.j], mx = (p.x + r.x) / 2, mz = (p.z + r.z) / 2, dx = r.x - p.x, dz = r.z - p.z, l = Math.hypot(dx, dz) || 1;
        b.position.x = mx - dz / l * 60; b.position.z = mz + dx / l * 60; b.heading = Math.atan2(mx - b.position.x, mz - b.position.z); b.speed = 0;
      };
    });
    await framesUntil(() => window.__tw.regionLoader.regions.get('north').sys.parts.boats.boats.filter((b) => b.near).length >= 2, null, 900);
    await wait(30);
    const nb = await page.evaluate(() => { window.__drive = null; return window.__tw.regionLoader.regions.get('north').sys.parts.boats.boats.map((b) => `${b.id}${b.near ? ' (full)' : ''}${b.nearBuilt ? ' built' : ''}`); });
    console.log('town boats:', nb.join(', '));
    // Task 3.6 (second pass): ashore in the yard before the hall at 10.5 h until Ravenhithe's people are built and drawn round you
    await leg('town');
    const ashore = (y) => page.evaluate((y) => { const tw = window.__tw; tw.boat.speed = 0; window.__twTeleport(y[0], y[1], 'walk', null, y[2], 0.12); }, y);
    await ashore(NF.yard);
    await framesUntil(() => { const t = window.__tw.regionLoader.regions.get('north').sys.parts.town; return t && t.people.every((q) => q.built); }, null, 900);
    await wait(30);
    const TP = await page.evaluate(() => { const t = window.__tw.regionLoader.regions.get('north').sys.parts.town, st = t.steps, w = st.reduce((m, q) => (q.ms > m.ms ? q : m), { ms: 0 });
      return { built: t.people.filter((q) => q.built).length, of: t.people.length, drawn: t.people.filter((q) => q.visible).length, steps: st.length, worst: w.ms ? `${w.ms.toFixed(1)} ms (${w.id} ${w.step})` : 'none' }; });
    console.log(`Ravenhithe's people: ${TP.built} of ${TP.of} built, ${TP.drawn} drawn; ${TP.steps} rig steps, the longest ${TP.worst}`);
    // a dive at the Kenwyn, 3 m over her (the boat lying over her)
    await leg('wreck');
    await page.evaluate((w) => { const tw = window.__tw, gnd = tw.world.groundAt(w[0], w[1]); tw.boat.position.set(w[0] - 6, 0, w[1]); tw.boat.speed = 0; tw.player.setMode('dive', { x: w[0] + 8, z: w[1], y: gnd + 4, facing: -Math.PI / 2 }); tw.cam.reset(-Math.PI / 2); tw.cam.settle(); }, NF.wreck);
    await wait(40);
    await page.evaluate((w) => { const tw = window.__tw; tw.boat.position.set(w[0], 0, w[1]); tw.player.setMode('helm'); }, NF.harbour);
    await carryG('ice', NF.up.map(G), 50);   // up the fjord 50 m a frame (7 km: a slow frame here can take seconds), through the pack's lead
    await wait(30);
    // back down the fjord past the cairns and out to the Herring Grounds, 100 m a frame; a bubble net forced and played past the lunge
    await carryG('whales', [...NF.down, NF.herring].map(G), 100);
    await page.evaluate(() => { const tw = window.__tw; tw.state.g.time = 10.5 / 24 * 1200; tw.encounters.stop(); window.__bn = !!tw.encounters.force('bubblenet'); });
    await framesUntil(() => { const e = window.__tw.encounters.get('bubblenet'); return !e || (e.debug.T ?? 0) > 19; }, null, 900);
    await wait(10);
    // a dive among Kelp Sound's plants, 100 m a frame there
    await carryG('kelp', [NF.kelp].map(G), 100);
    await page.evaluate((k) => { const tw = window.__tw, gnd = tw.world.groundAt(k[0], k[1]); tw.boat.speed = 0; tw.player.setMode('dive', { x: k[0] + 4, z: k[1], y: Math.max(gnd + 3, -9), facing: 0.6 }); tw.cam.reset(0.6); tw.cam.settle(); }, NF.kelp);
    await wait(40);
    // Ravenhithe at dusk and at night, ashore in the yard
    await page.evaluate((h) => { const tw = window.__tw; tw.player.setMode('helm'); tw.boat.position.set(h[0], 0, h[1]); }, NF.harbour);
    await leg('dusk');
    await ashore(NF.yard);
    await page.evaluate(() => { window.__tw.state.g.time = 19.4 / 24 * 1200; });
    await wait(30);
    await page.evaluate(() => { window.__tw.state.g.time = 22 / 24 * 1200; });
    await wait(20);
  } else {
  const J = await page.evaluate(() => { const v = window.__tw.regionLoader.regions.get('coral').sys.parts.village; return v && v.plan ? [v.plan.jetty.end.x + 12, v.plan.jetty.end.z] : [-548, -940]; });
  await carryG('lagoon', [[at.x + 3300, at.z - 5600], [at.x + J[0], at.z + J[1]]], STEP);
  await leg('boats');
  const B = await page.evaluate(() => {
    // the clock ran on while the boat came in (slow frames here are each up to a tenth of a game second): back to 13.2 h, when
    // two of them pass each other off Brightwater, and the boat kept 60 m off that pair as they move
    const tw = window.__tw, sys = tw.regionLoader.regions.get('coral').sys.parts.boats, b = tw.boat; tw.state.g.time = 13.2 / 24 * 1200;
    const pair = () => { const bs = sys.boats; let pr = null; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const d = Math.hypot(bs[i].x - bs[j].x, bs[i].z - bs[j].z); if (!pr || d < pr.d) pr = { d, i, j }; } return pr; };
    const pr = pair();
    window.__drive = () => {
      const bs = sys.boats, p = bs[pr.i], q = bs[pr.j], mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      b.position.x = mx - dz / l * 60; b.position.z = mz + dx / l * 60; b.heading = Math.atan2(mx - b.position.x, mz - b.position.z); b.speed = 0;
    };
    return { pair: [sys.boats[pr.i].id, sys.boats[pr.j].id], d: +pr.d.toFixed(0) };
  });
  await framesUntil(() => window.__tw.regionLoader.regions.get('coral').sys.parts.boats.boats.filter((b) => b.near).length >= 2, null, 900);
  await wait(30);
  const nb = await page.evaluate(() => { window.__drive = null; return window.__tw.regionLoader.regions.get('coral').sys.parts.boats.boats.map((b) => `${b.id}${b.near ? ' (full)' : ''}${b.nearBuilt ? ' built' : ''}`); });
  console.log('village boats: the pair', B.pair.join(' and '), `${B.d} m apart;`, nb.join(', '));
  }
  await leg('end');
  await page.evaluate((n) => { window.__warmEnd = n; }, warmEnd);
} else {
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
}

const ft = await page.evaluate(() => window.__ft), lt = await page.evaluate(() => window.__lt);
const pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] : 0;
const play = ft.filter((r) => r.leg && r.leg !== 'title');
const sum = (rows) => { const d = rows.map((r) => r.d); return { frames: d.length, p50: +pct(d, 0.5).toFixed(1), p99: +pct(d, 0.99).toFixed(1), worst: +Math.max(0, ...d).toFixed(1), over25: d.filter((x) => x > 25).length, over50: d.filter((x) => x > 50).length,
  programs: rows.length ? rows[rows.length - 1].prog - (rows[0].prog - (rows[0].newProg ? rows[0].newProg.length : 0)) : 0, gc: rows.filter((r) => r.heap < -2e6).length }; };
const out = { label, size: [VW, VH], prewarm: pw, legs: {}, all: sum(play) };
for (const L of LEGS) { out.legs[L] = sum(ft.filter((r) => r.leg === L)); console.log(L.padEnd(8), JSON.stringify(out.legs[L])); }
console.log('ALL     ', JSON.stringify(out.all));
const med = pct(play.map((r) => r.d), 0.5);
const brief = (r) => ({ n: r.n, leg: r.leg, ms: +r.d.toFixed(0), over: +(r.d - med).toFixed(0), compile: +r.glc.toFixed(0), tex: +r.glt.toFixed(0), buf: +r.glb.toFixed(0), kb: r.kb, gc: r.heap < -2e6, newProg: r.newProg, top: r.top, led: r.led });
out.worst = play.slice().sort((a, b) => b.d - a.d).slice(0, 25).map(brief);
console.log('worst frames (ms over the median; compile/tex/buf = WebGL time in the frame; top = update() times):');
for (const w of out.worst) console.log(' ', JSON.stringify(w));
if (CORAL) {
  out.over100 = play.filter((r) => r.d > 100).map(brief);
  console.log(`frames over 100 ms: ${out.over100.length} of ${play.length} (compile/tex/buf = WebGL ms; top = update() ms; led = the build ledger's takers, ms)`);
  for (const w of out.over100) console.log(' ', JSON.stringify(w));
  const BT = `${RID}-boats:`;   // the region's boats' taker on the ledger: coral-boats (the village outriggers), north-boats (the town boats)
  out.boatBuilds = play.filter((r) => r.led.some((e) => e.startsWith(BT) && parseFloat(e.split(':')[1]) > 20)).map((r) => ({ n: r.n, leg: r.leg, ms: +r.d.toFixed(0), boats: parseFloat(r.led.find((e) => e.startsWith(BT)).split(':')[1]) }));
  console.log(`near ${NORTH ? 'town boat' : 'village outrigger'} builds (${BT.slice(0, -1)} over 20 ms in a frame):`, JSON.stringify(out.boatBuilds));
  const we = await page.evaluate(() => window.__warmEnd || 0), late = play.filter((r) => r.n >= we && r.newProg);
  out.afterWarm = late.map((r) => ({ leg: r.leg, n: r.n, names: r.newProg }));
  console.log('programs compiled after the warm:', late.reduce((a, r) => a + r.newProg.length, 0), JSON.stringify(out.afterWarm).slice(0, 1500));
  if (NORTH) {   // Task 3.6: a frame over 100 ms is the north's own when its builds took more than 30 ms of it: the ledger's north takers and the
    // loader's warm ('north...', 'region'), or the region loader's update (the north's systems, its town boats among them, run inside it)
    const ms = (e) => parseFloat(e.slice(e.lastIndexOf(':') + 1)) || 0;
    const own = (r) => Math.max(r.led.filter((e) => /^(north|region|ravenhithe)/.test(e)).reduce((a, e) => a + ms(e), 0), ms(r.top.find((e) => e.startsWith('regionLoader:')) || ':0'));
    const per = {}; for (const r of play) for (const e of r.led) { const k = e.slice(0, e.lastIndexOf(':')); if (/^(north|region|ravenhithe)/.test(k) && ms(e) > (per[k] ? per[k].ms : 0)) per[k] = { ms: +ms(e).toFixed(1), n: r.n, leg: r.leg }; }
    out.northTakers = per;   // (the ledger keeps the five biggest takers of each frame)
    console.log('the most each north taker took of one frame (ms):', JSON.stringify(per));
    out.northHitches = play.filter((r) => r.d > 100 && own(r) > 30).map((r) => ({ ...brief(r), north: +own(r).toFixed(0) }));
    const worstOwn = play.reduce((m, r) => (own(r) > m.v ? { v: own(r), r } : m), { v: 0, r: null });
    console.log(`frames over 100 ms caused by the north's own builds (more than 30 ms of the frame): ${out.northHitches.length}; the most the north's builds took of one frame: ${worstOwn.v.toFixed(0)} ms${worstOwn.r ? ` (frame ${worstOwn.r.n}, ${worstOwn.r.leg}, ${worstOwn.r.d.toFixed(0)} ms: ${worstOwn.r.led.join(' ')})` : ''}`);
    for (const w of out.northHitches) console.log(' ', JSON.stringify(w));
  }
}
out.newPrograms = play.filter((r) => r.newProg).map((r) => ({ leg: r.leg, n: r.n, names: r.newProg }));
console.log('programs compiled after the card:', out.newPrograms.reduce((a, r) => a + r.names.length, 0), JSON.stringify(out.newPrograms).slice(0, 1500));
out.longTasksOutsideFrames = lt.filter((t) => !ft.some((r) => r.at >= t.at - 1 && r.at <= t.at + t.d)).filter((t) => t.d > 50).map((t) => +t.d.toFixed(0));
console.log('long tasks (> 50 ms) with no game frame in them:', out.longTasksOutsideFrames.length, out.longTasksOutsideFrames.slice(0, 20).join(' '));
writeFileSync(join(ROOT, `tests/perf/out/path-${label}.json`), JSON.stringify({ ...out, frames: ft }, null, 0));
console.log(errors.length ? 'CONSOLE:\n' + errors.slice(0, 10).join('\n') : 'no console errors');
await browser.close();
if (CHECK && CORAL) {
  const n = out.afterWarm.reduce((a, r) => a + r.names.length, 0), hn = NORTH ? out.northHitches.length : 0;
  console.log(n ? `FAIL ${n} shader programs compiled after the ${RID} warm` : `PASS no shader program compiled after the ${RID} warm`);
  if (NORTH) console.log(hn ? `FAIL ${hn} frames over 100 ms caused by the north's own builds` : 'PASS no frame over 100 ms caused by the north\'s own builds');
  process.exit(n || hn ? 1 : 0);
}
if (CHECK) { const n = out.newPrograms.reduce((a, r) => a + r.names.length, 0); console.log(n ? `FAIL ${n} shader programs compiled in play after the warm-up` : 'PASS no shader program compiled in play after the warm-up'); process.exit(n ? 1 : 0); }
