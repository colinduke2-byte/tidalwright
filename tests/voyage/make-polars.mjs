// Writes voyage-polars.json, the passage speed table of a standing watch (Phase 11 task 3.1), from the real boat run headless
// (ocean.js createBoat with shipyard.js applyTune and createSailPlan, as tests/yard/polars.mjs does). voyage-rules.js documents the format.
//   node --import ./tests/zone/on-index.mjs tests/voyage/make-polars.mjs [--jobs=3] [--tier=sloop,cutter]
// Slow: about 8 minutes of one core per tier (14 tiers), so it runs the tiers in --jobs child processes (default 3).
// --tier=... measures only those tiers and keeps the others already in voyage-polars.json. --sea-only measures only the seaway factors again. Not a test: tests/voyage/polars.mjs checks the table.
//
// What is measured, per tier (stock: no upgrades, no wear, full sail, every sheet trimmed, the wind steady with no cat's-paws):
//   speed   the steady speed holding each true wind angle with the helm, from a warm start, until it settles
//   drive   with her speed held at speed x vk[k], the sails' drive: the speed change of one step over tune.acc and dt, plus the
//           hull drag at that speed (ocean.js's formula, the constants in DRAG below)
//   leeK    her steady leeway over her speed;   reef  the drive left with 1, 2 and 3 reefs (at 85% of her speed, 7 m/s)
//   sea     her mean speed over 4 x 75 s in a seaway (wave 1.15, 1.3, 1.5) over her flat-sea speed, at 7 m/s
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const TWA = [30, 40, 45, 50, 55, 60, 70, 80, 90, 105, 120, 135, 150, 165, 180];   // closer near the no-go zone, where the polar bends most
export const TWS = [2, 3, 4, 5, 6, 7, 8.5, 10, 11.5, 13];   // a watch is kept only up to 13 m/s (voyage-rules.js PASSAGE.maxWind): past that a gale
// blows her bow off and she broaches under full sail, and the helm cannot hold an angle to measure
export const VK = [0.4, 0.65, 0.85, 1, 1.15, 1.3, 1.5];
export const SEA_WAVE = [1.15, 1.3, 1.5], SEA_TWA = [45, 60, 90, 120, 135, 150, 165, 180];   // (angles of TWA)
// ocean.js (near "const DRAG_LIN"): DRAG_LIN, DRAG_QUAD, DRAG_WALL, HULL_SPEED. Not exported there; tests/voyage/polars.mjs fails if they drift.
export const DRAG = { lin: 0.04, quad: 0.008, wall: 0.05, hull: 3.2 };
const OUT = new URL('../../voyage-polars.json', import.meta.url);
const h = 1 / 30, D2R = Math.PI / 180;
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const r4 = (v) => Math.round(v * 1e4) / 1e4, sig = (v) => +v.toPrecision(5);

/** A headless boat of a tier in a steady true wind (tws m/s), heading for twa (deg). opts: { up, dm, reef, wave, hullK, t0, x0 }. */
export async function rig(tier, tws, twaDeg, o = {}) {
  const THREE = await import('three');
  const { SHARED } = await import('../../shared.js');
  const { createOcean, createBoat } = await import('../../ocean.js');
  const { applyTune, createSailPlan } = await import('../../shipyard.js');
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windSpeed: tws, wave: o.wave ?? 1, gust: 0 });
  const wind = { dir: ocean.wind.dir, speed: tws };
  ocean.windAt = () => wind;   // a steady wind: the boat reads ocean.windAt(t) every step (the game's has slow swings, a few percent)
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: o.x0 ?? 0, z: o.x0 ?? 0, heading: 0 } });
  applyTune(boat, tier, o.up || {});
  if (o.hullK) boat.tune.hull *= o.hullK;   // damage.js (bilge water) and shipyard.js wear both scale tune.hull
  const plan = createSailPlan(boat, tier); if (plan) plan.auto = true;
  boat.autoTrim = true; boat.driveMult = o.dm ?? 1;
  if (o.reef) { boat.restoreRig({ reef: o.reef }); if (plan) plan.followReef(o.reef); }
  let a = twaDeg * D2R, t = o.t0 ?? 0;
  boat.heading = wind.dir + Math.PI - a;
  const R = {
    boat, ocean, wind, plan, get t() { return t; },
    setTwa(deg) { a = deg * D2R; boat.heading = wind.dir + Math.PI - a; },
    setTws(v) { wind.speed = v; ocean.setWeather({ windSpeed: v }); },
    /** One step of the helm holding the angle; with hold, her speed is put back to hold first. */
    step(hold = null) {
      t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h;
      if (hold != null) boat.speed = hold;
      const e = wrapPi(boat.twa - a);
      boat.update(h, t, { rudder: Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate)), trim: 0, crewed: true });
    },
    /** Sail until her speed settles (or max s); returns it. */
    settle(min = 6, max = 90) {
      let prev = -1;
      for (let n = 1; n <= max / h; n++) {
        R.step();
        if (n % 60 === 0) { const v = boat.speed; if (n * h >= min && Math.abs(v - prev) < 2e-4 * Math.max(1, v)) return v; prev = v; }
      }
      return boat.speed;
    },
    /** Mean speed over secs of free sailing. */
    mean(secs) { let s = 0, n = 0; for (let i = 0; i < secs / h; i++) { R.step(); s += boat.speed; n++; } return s / n; },
    /** The sails' drive per unit driveMult with her speed held at v: settle, then average over half a second. */
    driveAt(v, settle = 75) {
      for (let n = 0; n < settle; n++) R.step(v);
      let f = 0; const N = 15;
      for (let n = 0; n < N; n++) {
        const yr = boat.yawRate, W = boat.tune.hull * boat.driveMult, over = Math.max(0, Math.abs(v) - DRAG.hull * W);
        R.step(v);
        f += (boat.speed - v) / (boat.tune.acc * h) + v * (DRAG.lin + DRAG.quad * Math.abs(v) + DRAG.wall * over * over + 0.12 * Math.abs(yr));
      }
      return f / N / (boat.driveMult || 1);
    },
  };
  return R;
}

async function measureTier(tier) {
  const { TIERS } = await import('../../shipyard.js');
  const probe = await rig(tier, 7, 90);
  const out = { hull: r4(probe.boat.tune.hull), lee: r4(probe.boat.tune.lee), speed: [], drive: [], leeK: [], reef: [[], [], []], sea: { wave: SEA_WAVE, twa: SEA_TWA, k: SEA_WAVE.map(() => []) } };
  const v7 = {};
  for (const A of TWA) {
    const S = await rig(tier, TWS[0], A), sp = [], dr = [], lk = [];
    let warm = 0;
    for (const W of TWS) {
      S.setTws(W); S.boat.speed = warm;
      let v0 = S.settle(S.plan && S.plan.spin ? 30 : warm ? 6 : 15);   // (the yacht's spinnaker takes some 14 s to set)
      if (Math.abs(wrapPi(S.boat.twa - A * D2R)) > 2 * D2R) v0 = 0;   // the helm could not hold the angle (in irons, she falls off): no speed there
      const lee = Math.abs(S.boat.debug.st.lee);
      sp.push(r4(Math.max(0, v0))); lk.push(v0 > 0.05 ? r4(lee / v0) : 0);
      const d = new Array(VK.length).fill(0);
      if (v0 > 0.05) for (const k of [3, 4, 5, 6, 2, 1, 0]) d[k] = sig(S.driveAt(v0 * VK[k]));
      dr.push(d);
      if (v0 > 0.05) { S.boat.speed = v0; warm = v0; } else { S.setTwa(A); S.boat.speed = warm; }
      if (W === 7) v7[A] = v0;
    }
    out.speed.push(sp); out.drive.push(dr); out.leeK.push(lk);
  }
  // reefs: the drive left, at 85% of her full-sail speed in 7 m/s
  for (const A of TWA) {
    const v = v7[A] * 0.85;
    if (!(v > 0.05)) { for (let r = 1; r <= 3; r++) out.reef[r - 1].push(1); continue; }
    const full = (await rig(tier, 7, A)).driveAt(v, 150);
    for (let r = 1; r <= 3; r++) out.reef[r - 1].push(r4((await rig(tier, 7, A, { reef: r })).driveAt(v, 150) / full));
  }
  out.sea = await measureSea(tier, v7);
  return [TIERS[tier].id, out];
}

// The seaway: her mean speed over four runs of 75 s (other start times and places) in each sea state, over her flat-sea speed v7[twa].
const SEA_RUNS = [[0, 0], [700, 350], [1400, -500], [2100, 900]];
async function measureSea(tier, v7) {
  const sea = { wave: SEA_WAVE, twa: SEA_TWA, k: SEA_WAVE.map(() => []) };
  for (let w = 0; w < SEA_WAVE.length; w++) for (const A of SEA_TWA) {
    const calm = await rig(tier, 7, A); calm.boat.speed = v7[A] ?? 0; const base = calm.settle(6);
    let s = 0;
    for (const [t0, x0] of SEA_RUNS) { const R = await rig(tier, 7, A, { wave: SEA_WAVE[w], t0, x0 }); R.boat.speed = base; R.mean(15); s += R.mean(75); }
    sea.k[w].push(base > 0.05 ? r4(s / SEA_RUNS.length / base) : 1);
  }
  return sea;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] === self) {
  const { TIERS } = await import('../../shipyard.js');
  const part = process.argv.find((a) => a.startsWith('--part='));
  if (part) {   // a child: one tier, JSON on stdout
    const i = +part.slice(7);
    let id, out;
    if (process.argv.includes('--sea-only')) {   // keep the table, measure the seaway again
      id = TIERS[i].id; out = JSON.parse(readFileSync(OUT, 'utf8')).tiers[id];
      const v7 = Object.fromEntries(TWA.map((A, a) => [A, out.speed[a][TWS.indexOf(7)]]));
      out.sea = await measureSea(i, v7);
    } else [id, out] = await measureTier(i);
    process.stdout.write(JSON.stringify({ id, out }));
  } else {
    const jobs = Math.max(1, +((process.argv.find((a) => a.startsWith('--jobs=')) || '--jobs=3').slice(7)) || 3);
    const only = (process.argv.find((a) => a.startsWith('--tier=')) || '').slice(7).split(',').filter(Boolean);
    const seaOnly = process.argv.includes('--sea-only');
    const old = (only.length || seaOnly) && existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
    const todo = TIERS.map((T, i) => i).filter((i) => !only.length || only.includes(TIERS[i].id));
    const tiers = old ? { ...old.tiers } : {};
    const t0 = Date.now();
    const runOne = (i) => new Promise((res, rej) => {
      const c = spawn(process.execPath, [...process.execArgv, self, `--part=${i}`, ...(seaOnly ? ['--sea-only'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
      let buf = ''; c.stdout.on('data', (d) => { buf += d; });
      c.on('close', (code) => { if (code) return rej(new Error(`tier ${TIERS[i].id} failed (${code})`)); const { id, out } = JSON.parse(buf); tiers[id] = out; console.log(`${id.padEnd(10)} done after ${((Date.now() - t0) / 60000).toFixed(1)} min: beam reach 7 m/s ${out.speed[TWA.indexOf(90)][TWS.indexOf(7)]} m/s`); res(); });
    });
    const queue = [...todo];
    await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) await runOne(queue.shift()); }));
    const P = { version: 1, made: 'tests/voyage/make-polars.mjs', note: 'Passage speeds of a standing watch, measured from the real boat. Format: voyage-rules.js.',
      twa: TWA, tws: TWS, vk: VK, drag: DRAG, tiers: Object.fromEntries(TIERS.map((T) => [T.id, tiers[T.id]]).filter(([, v]) => v)) };
    writeFileSync(OUT, JSON.stringify(P) + '\n');
    console.log(`wrote voyage-polars.json: ${Object.keys(P.tiers).length} tiers in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  }
}
