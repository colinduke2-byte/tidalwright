// Large-animal behaviour in the real game: whales sometimes roll onto a flank or spy-hop, dolphins come up to breathe and
// sometimes spin in their leaps. Reads the encounter meshes' instance matrices. Motion only: the encounters still run to the end.
// node --import ./tests/zone/on-index.mjs tests/anim/encounters.mjs
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 480, height: 300 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __twTeleport(-200, -300, 'helm'); });
// pose of instance i of a mesh: height, nose pitch (+ up), and how far the back leans (cos of the tilt of the body's up axis)
const POSE = `(re, i) => { let r = null; __tw.scene.traverse((o) => { if (r || !o.isInstancedMesh || !re.test(o.name) || o.count <= i) return; const m = o.instanceMatrix.array, k = i * 16;
  if (m[k + 13] < -9000) return; const L = Math.hypot(m[k + 8], m[k + 9], m[k + 10]), U = Math.hypot(m[k + 4], m[k + 5], m[k + 6]);
  r = { y: m[k + 13], pitch: Math.asin(Math.max(-1, Math.min(1, m[k + 9] / L))), up: m[k + 5] / U }; }); return r; }`;
// start() draws the encounter's seed with one Math.random() call (under 1e6) and everything the animals do after that comes from that seed.
// So the test hands force() a fixed draw: whale k always gets seed SEEDS[k], and the five poses are the same on every run.
const SEEDS = [101, 202, 303, 404, 505];
async function watch(kind, re, seconds, step, seed) {
  const out = []; await h.ev(([k, sd]) => { const r = Math.random; Math.random = () => sd / 1e6; try { __tw.encounters.force(k); } finally { Math.random = r; } }, [kind, seed]);
  for (let t = 0; t < seconds; t += step) { await h.ev((s) => __tw.advance(s), step); const p = await h.ev(([src, re]) => eval(src)(new RegExp(re), 0), [POSE, re]); if (p) out.push(p); }
  await h.ev(() => __tw.encounters.stop());
  return out;
}
// longest stretch (in seconds) for which cond holds on consecutive samples
const run = (s, step, cond) => { let best = 0, cur = 0; for (const p of s) { cur = cond(p) ? cur + step : 0; best = Math.max(best, cur); } return best; };
let spy = 0, roll = 0, bad = 0; const runs = 5;
for (let k = 0; k < runs; k++) {
  const s = await watch('whale', 'encounter-humpback', 80, 0.5, SEEDS[k]);
  bad += s.filter((p) => !Number.isFinite(p.y + p.pitch + p.up) || p.y < -40 || p.y > 12).length;
  if (run(s, 0.5, (p) => p.pitch > 1.0 && p.y < -0.5) >= 3) spy++;   // nose up and held for seconds under water: a spy-hop (a breach's gather lasts 1.6 s)
  if (run(s.slice(0, 32), 0.5, (p) => Math.abs(p.up) < 0.5 && Math.abs(p.pitch) < 0.4) >= 1) roll++;   // on its flank during the first surfacing (before 16 s; the breach and its landing come later)
}
ok('whale poses stay finite and in range', bad === 0, `${bad} bad samples over ${runs} whales`);
ok('some whales spy-hop and some roll, not all', spy > 0 && roll > 0 && roll < runs, `${spy} spy-hops, ${roll} rolls in ${runs} whales (each whale has its own fixed seed)`);
const d = await watch('dolphins', 'encounter-dolphin', 60, 0.25, 777);
ok('dolphin poses finite', d.every((p) => Number.isFinite(p.y + p.pitch + p.up)));
ok('dolphin leaps', d.some((p) => p.y > 0));
const errs = h.errors.filter((x) => !/favicon/.test(x)); ok('no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await h.browser.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
