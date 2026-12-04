// Agent T: screenshots of the island places into p4shots/isle4/.
import { open, ROOT } from '../zone/harness.mjs';
import { join } from 'path';
const OUT = join(ROOT, 'p4shots/isle4/');
const T = await open('index-isle4.html', 'play=1');
await T.page.waitForTimeout(1500);
await T.ev(() => { __tw.freeze = true; document.querySelectorAll('.tw-hint, #hint').forEach((e) => (e.style.opacity = 1)); });
async function shot(name, fn, arg) {
  await T.ev(fn, arg);
  await T.page.waitForTimeout(400);
  await T.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await T.page.screenshot({ path: OUT + name + '.png' });
  console.log('shot', name);
}
// place the player (mode) at (x,z), stream, then put the camera at (cx,cy,cz) looking at (lx,ly,lz)
const SETUP = (a) => {
  const tw = __tw, st = tw.state;
  if (a.day) st.g.day = a.day; st.g.time = a.hour / 24 * 1200;
  if (a.force != null) tw.isle.ember.forceEruption(a.force); else tw.isle.ember.forceEruption(null);
  if (a.gate != null) tw.isle.gull.forceGate(a.gate); else tw.isle.gull.forceGate(null);
  if (a.mode === 'helm') { tw.player.setMode('helm'); tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = a.heading ?? 0; tw.boat.speed = 0; }
  else __twTeleport(a.x, a.z, a.mode, a.y ?? null, a.yaw ?? 0, a.pitch ?? null);
  if (a.build) tw.isle.gull.buildNow();
  tw.advance(a.secs ?? 4);
  tw.advance(0.05);   // one more step after updateUI so HUD lines that read it (the tide line under the sail hint) settle
  if (a.cam) { if (a.camG != null) a.cam[1] = tw.world.groundAt(a.cam[0], a.cam[2]) + a.camG; tw.camera.position.set(...a.cam); tw.camera.lookAt(...a.look); tw.camera.updateMatrixWorld(); }
};
const P = await T.ev(() => { const E = __tw.isle.ember.plan, G = __tw.isle.gull; return { pts: E.trail.pts, ys: E.trail.ys, br: E.bridge, pools: E.pools, sul: E.sulphur, fum: E.fumaroles,
  arches: G.plan.arches.map((a) => ({ x: a.x, z: a.z, tx: a.tx, tz: a.tz, rx: a.rx, rz: a.rz, W: a.W })), C: { mo: G.C.mouthOut, mi: G.C.mouthIn, ch: G.C.chamber, beach: G.C.beach, rx: G.C.rx, rz: G.C.rz } }; });
const n = P.pts.length, p0 = P.pts[0], p6 = P.pts[6];
const yaw = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
await shot('01-trailhead', SETUP, { hour: 9.5, mode: 'walk', x: p0[0], z: p0[1], yaw: yaw(p0, p6), pitch: 0.05 });
const b = P.br;
await shot('02-rope-bridge', SETUP, { hour: 15.5, mode: 'walk', x: b.x - b.fx * 10, z: b.z - b.fz * 10, cam: [b.x + b.gx * 14 - b.fx * 4, b.y + 6, b.z + b.gz * 14 - b.fz * 4], look: [b.x, b.y - 2, b.z] });
const e = P.pts[n - 1];
await shot('03-crater-lake', SETUP, { hour: 11, mode: 'walk', x: e[0], z: e[1], cam: [-2700 + (e[0] + 2700) * 1.9, 152, 1500 + (e[1] - 1500) * 1.9], look: [-2700, 122, 1500] });
const pl = P.pools[0];
await shot('04-hot-spring', SETUP, { hour: 17.5, mode: 'walk', x: pl.x + 0.3, z: pl.z + 0.3, cam: [pl.x + 7, pl.y + 4, pl.z + 5], look: [pl.x, pl.y - 0.5, pl.z] });
const s = P.sul[0];
await shot('05-fumarole-sulphur', SETUP, { hour: 10, mode: 'walk', x: s.x - 6, z: s.z - 6, camG: 1.6, cam: [s.x + (s.x + 2700) * 0.035, 0, s.z + (s.z - 1500) * 0.035], look: [s.x, s.y, s.z] });
const A = P.arches[0];
await shot('06-gannet-arch', SETUP, { hour: 10.5, mode: 'helm', x: A.x - A.tx * 22, z: A.z - A.tz * 22, heading: Math.atan2(A.tx, A.tz), cam: [A.x - A.tx * 75 + A.rx * 18, 12, A.z - A.tz * 75 + A.rz * 18], look: [A.x, 14, A.z] });
const K = P.arches[1];
await shot('07-keyhole-arch', SETUP, { hour: 18.5, mode: 'helm', x: K.x + K.tx * 30, z: K.z + K.tz * 30, heading: Math.atan2(-K.tx, -K.tz), cam: [K.x + K.tx * 120 - K.rx * 30, 9, K.z + K.tz * 120 - K.rz * 30], look: [K.x, 12, K.z] });
const C = P.C;
await shot('08-tidegate-low', SETUP, { hour: 12, gate: true, build: true, mode: 'swim', x: C.mo.x + C.rx * 10, z: C.mo.z + C.rz * 10, cam: [C.mo.x + C.rx * 26, 4, C.mo.z + C.rz * 26], look: [C.mo.x, 0, C.mo.z] });
await shot('09-tidegate-high', SETUP, { hour: 12, gate: false, build: true, mode: 'swim', x: C.mo.x + C.rx * 10, z: C.mo.z + C.rz * 10, cam: [C.mo.x + C.rx * 26, 4, C.mo.z + C.rz * 26], look: [C.mo.x, 0, C.mo.z] });
await shot('10-grotto', SETUP, { hour: 12, gate: true, build: true, mode: 'walk', x: C.beach.x, z: C.beach.z, cam: [C.mi.x - C.rx * 0.5, 1.6, C.mi.z - C.rz * 0.5], look: [C.beach.x, 0.8, C.beach.z] });
await shot('11-eruption-from-sea', SETUP, { day: 8, hour: 22.5, force: 1, mode: 'helm', x: e[0] + 2600, z: e[1] + 600, heading: -1.8, secs: 3, cam: [e[0] + 2600, 14, e[1] + 600], look: [e[0], 150, e[1]] });
await shot('12-eruption-rim', SETUP, { day: 8, hour: 22.5, force: 1, mode: 'walk', x: P.pts[n - 25][0], z: P.pts[n - 25][1], secs: 3, cam: [e[0] + (e[0] + 2700) * 0.1, 130.5, e[1] + (e[1] - 1500) * 0.1], look: [-2700, 150, 1500] });
await shot('13b-tidegate-high-mid', SETUP, { hour: 12, gate: false, build: true, mode: 'swim', x: C.mo.x + C.rx * 30, z: C.mo.z + C.rz * 30, cam: [C.mo.x + C.rx * 18, 2.5, C.mo.z + C.rz * 18], look: [C.mo.x, 0, C.mo.z] });
await shot('14-helm-hud', SETUP, { hour: 9, mode: 'helm', x: A.x - A.tx * 120, z: A.z - A.tz * 120, heading: Math.atan2(A.tx, A.tz) });
await shot('13-tide-hud', SETUP, { hour: 9, mode: 'walk', x: p0[0], z: p0[1], yaw: yaw(p0, p6) + 3.1 });
console.log('errors', T.errors.length, T.errors.slice(0, 5));
await T.close();
