// Close-in tour (Phase 4 performance pass): node tests/perf/tour.mjs [leg,...] [--page=index.html] [--runs=3]
// Moves through the places a player actually visits, in 1/30 s steps without rendering, and times every step and every
// module's update inside it: land at Gullhaven quay (from out of range, so the island and the town build on the way), walk
// the Emberpeak trail to the summit, dive the home reef, sail into the Palm Ring lagoon and dive it, sail to the cays and
// dive a bommie. Each leg starts with a jump; the world settles for 8 s after it (not counted). The sail-in legs start out of
// range of the island (and of Gullhaven's town), so its build happens on the way in, as it does in play. Prints per leg: mean, p99 and worst step, steps over 8 ms, and the modules behind the worst steps.
// The times are JavaScript only (software GL here says nothing about the GPU); a build hitch shows as one long step.
import { open } from '../zone/harness.mjs';
const args = process.argv.slice(2), only = (args.find((a) => !a.startsWith('--')) || '').split(',').filter(Boolean);
const RUNS = Number((args.find((a) => a.startsWith('--runs=')) || '--runs=3').slice(7));
const PAGE = (args.find((a) => a.startsWith('--page=')) || '--page=index.html').slice(7);
async function runOnce() {
const h = await open(PAGE, 'play=1&hour=11'), legs = [];
await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(0.5);
  const acc = window.__pf = { cur: {}, names: [] };
  const wrap = (name, obj, fn = 'update') => {
    if (!obj || typeof obj[fn] !== 'function') return;
    const f = obj[fn].bind(obj); acc.names.push(name);
    obj[fn] = function (...a) { const t0 = performance.now(); const r = f(...a); acc.cur[name] = (acc.cur[name] || 0) + performance.now() - t0; return r; };
  };
  for (const k of Object.keys(tw)) { const o = tw[k]; if (o && typeof o === 'object' && k !== 'fishing') wrap(k, o); }
  wrap('reefSites.updateCorals', tw.reefSites, 'updateCorals'); wrap('world.tiles', tw.world._tiles); wrap('world.islands', tw.world._islands);
  if (tw.world.reefApi) wrap('world.reef', tw.world.reefApi);
});
// a leg: [name, mode, [[x, z], ...] waypoints, speed m/s, depth (dive)]
// the town's layout is read only after the first leg, so that leg pays for computing it, as a player's first visit does
const townSpots = () => h.ev(() => { const L = window.__tw.town.layout || window.__tw.town.computeLayout(); return { root: L.spots.quayRoot, end: L.spots.quayEnd, head: L.spots.head, tavern: L.spots.tavern }; });
const LEGS = [
  ['gullhaven: sail in from 2.6 km', 'helm', [[1000, -3020], [-21, -3042], [-1380, -3060], [-1443, -3071]], 14],
  ['gullhaven: walk quay and street', 'walk', (G) => [[G.end.x, G.end.z], [G.root.x, G.root.z], [G.head.x, G.head.z], [G.tavern.x, G.tavern.z]], 3.2],
  ['emberpeak: sail in from 2 km', 'helm', [[-900, 900], [-2330, 1150]], 14],
  ['emberpeak: walk the trail to the summit', 'walk', [[-2400, 1215], [-2520, 1330], [-2600, 1420], [-2672.3, 1484.1]], 3.2],
  ['home reef: sail out and dive', 'helm', [[14, -88], [60, -84]], 6],
  ['home reef: dive around', 'dive', [[60, -84], [90, -110], [40, -130], [60, -84]], 2.2, -5],
  ['palm ring: sail in from 2 km', 'helm', [[400, -500], [1500, -1000], [1900, -1300]], 14],
  ['palm ring: dive the lagoon', 'dive', [[1900, -1300], [1960, -1330], [1900, -1380]], 2.2, -3],
  ['cays: sail in from 2 km', 'helm', [[2900, 300], [4300, -150], [4338, -182]], 14],
  ['cays: dive the bommie', 'dive', [[4338, -182], [4370, -200], [4320, -230]], 2.2, -6],
].filter((l) => !only.length || only.some((o) => l[0].includes(o)));
for (const [name, mode, pts0, speed, depth] of LEGS) {
  const pts = typeof pts0 === 'function' ? pts0(await townSpots()) : pts0;
  const r = await h.ev(([mode, pts, speed, depth, warm]) => {
    const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player, acc = window.__pf;
    const [x0, z0] = pts[0];
    const place = (x, z, yaw) => {
      if (mode === 'helm') { B.position.set(x, 0, z); B.heading = yaw; B.speed = 0; }
      else if (mode === 'walk') { P.position.x = x; P.position.z = z; P.position.y = W.walkHeight(x, z); P.facing = yaw; }
      else { P.position.set(x, Math.max(depth, W.groundAt(x, z) + 1.2), z); P.facing = yaw; }
    };
    if (mode === 'helm') { B.position.set(x0, 0, z0); P.setMode('helm'); }
    else { B.position.set(x0 + 30, 0, z0 + 30); B.speed = 0; P.setMode(mode, { x: x0, z: z0, y: mode === 'dive' ? depth : undefined, facing: 0 }); }
    tw.cam.reset(0); tw.cam.settle();
    // the jump to the start of a leg is not something a player does: let the world settle there first (not counted)
    for (let k = 0; k < 240; k++) { const p = P.position.clone(); tw.advance(1 / 30, 1 / 30); if (mode === 'dive') P.position.copy(p); }
    const steps = [], worst = [];
    for (let s = 0; s + 1 < pts.length; s++) {
      const [ax, az] = pts[s], [bx, bz] = pts[s + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / speed * 30)), yaw = Math.atan2(bx - ax, bz - az);
      for (let i = 1; i <= n; i++) {
        place(ax + (bx - ax) * i / n, az + (bz - az) * i / n, yaw);
        acc.cur = {};
        const t0 = performance.now(); tw.advance(1 / 30, 1 / 30); const ms = performance.now() - t0;
        steps.push(ms);
        if (ms > 6) { const top = Object.entries(acc.cur).sort((p, q) => q[1] - p[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '); worst.push([ms, `${ms.toFixed(1)} ms at (${Math.round(P.mode === 'helm' ? B.position.x : P.position.x)}, ${Math.round(P.mode === 'helm' ? B.position.z : P.position.z)}): ${top}`]); }
      }
    }
    // stand still at the end until streaming settles (builds that finish after arriving)
    for (let k = 0; k < 150; k++) { acc.cur = {}; const p = P.position.clone(), t0 = performance.now(); tw.advance(1 / 30, 1 / 30); const ms = performance.now() - t0; if (mode === 'dive') P.position.copy(p); steps.push(ms);
      if (ms > 6) { const top = Object.entries(acc.cur).sort((p, q) => q[1] - p[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '); worst.push([ms, `${ms.toFixed(1)} ms standing at the end: ${top}`]); } }
    return { steps, worst: worst.sort((a, b) => b[0] - a[0]).slice(0, 8), mode: P.mode };
  }, [mode, pts, speed, depth ?? 0, name.includes('gullhaven: sail')]);
  legs.push({ name, ...r });
}
const errors = h.errors.slice(0, 20);
await h.close();
return { legs, errors };
}
// A step is wall time and the machine may be busy, so the tour is run RUNS times (fresh page each) and a step counts as
// slow only if every run was slow within 4 steps of it: a build hitch happens at the same place every time, noise does not.
const runs = []; for (let k = 0; k < RUNS; k++) runs.push(await runOnce());
const WIN = 4;
runs[0].legs.forEach((leg, li) => {
  const all = runs.map((r) => r.legs[li].steps), n = Math.min(...all.map((a) => a.length)), rob = new Float64Array(n);
  for (let i = 0; i < n; i++) { let m = Infinity; for (const a of all) { let w = 0; for (let j = Math.max(0, i - WIN); j <= Math.min(n - 1, i + WIN); j++) if (a[j] > w) w = a[j]; if (w < m) m = w; } rob[i] = m; }
  const mean = all.map((a) => a.reduce((p, q) => p + q, 0) / a.length).sort((p, q) => p - q)[0];
  const sorted = Array.from(rob).sort((a, b) => a - b), max = sorted[n - 1];
  let over8 = 0, over16 = 0; for (let i = 0; i < n; i++) { if (rob[i] > 8 && (i === 0 || rob[i - 1] <= 8)) over8++; if (rob[i] > 16 && (i === 0 || rob[i - 1] <= 16)) over16++; }
  console.log(`${leg.name.padEnd(42)} ${String(n).padStart(5)} steps  mean ${mean.toFixed(2)}  worst ${max.toFixed(1)} ms  hitches over 8 ms: ${over8}  over 16 ms: ${over16}  (${leg.mode}; raw worst per run ${runs.map((r) => Math.max(...r.legs[li].steps).toFixed(0)).join(' / ')})`);
  if (max > 6) for (const w of runs[0].legs[li].worst.slice(0, 4)) console.log('      run 1: ' + w[1]);
});
const errs = runs.flatMap((r) => r.errors);
console.log(errs.length ? errs.join('\n') : 'no console errors');
