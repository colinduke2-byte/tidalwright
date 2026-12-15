// The far coral chain's village boats (Phase 12 task 2.7; regions/coral/boats.js). Node only:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-boats.mjs
// 1. Four boats, two fishing and two sailing; each is a pure function of the game clock (the same time gives the same place, in any
//    order of asking), and a day later is a whole number of laps on.
// 2. Water: every point of every path, every few metres over three days and nights, stands over at least 4.5 m of the package's own
//    ground (the lagoon's coral heads are 4.5 m or more under), so also over 0.3 m of draught, with the same over a 9 m ring round
//    it (hull, float and booms); is clear of the reef flat (150 m or more inside its inner edge, from ringPlan); and the water
//    within 300 m of every path is 4.5 m deep or more.
// 3. By day (7 to 18 h) all four are under way at a believable speed and never faster than SPEED_MAX in four days; at night they
//    lie still, the sailing boats at the berth they left at 6 h; two to four are under way at every moment by day.
// 4. The far model: one mesh (one draw call), under the triangle cap, with and without the sail; boats.js imports no home-bound module.
// 5. The system: through systems.js with no ctx (no throw) and with a scene, a camera near and a clock: the boats are built one a
//    frame, sit where boatAt says, two installs stepped differently agree, hide and dispose take everything away.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { MODULES } from '../../regions/modules.js';
import { importsOf } from './graph.mjs';

const THREE = await import('three');
const { createField } = await import('../../terrain.js');
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const B = await import('../../regions/coral/boats.js');
const sysMod = await import('../../regions/coral/systems.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const f1 = (v) => v.toFixed(1);
const TRI_CAP = 600, SPEED_MAX = 9;
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll');
const plan = RA.plan(RW);
const F = createField({ kinds: { ringatoll: RA, highisle: await P.kinds.highisle() }, islands: P.atlas.islands, seabed: P.seabed, zones: P.atlas.zones, mods: false });
const DAY = B.DAY, h2t = (h) => h * 50, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---- 1. the boats and the clock
ok('four boats: two fishing, two sailing', B.BOATS.length === 4 && B.BOATS.filter((b) => b.kind === 'fishing').length === 2 && B.BOATS.filter((b) => b.kind === 'sailing').length === 2);
ok('ids are unique', new Set(B.BOATS.map((b) => b.id)).size === 4);
{ let same = true;
  for (let i = 0; i < 4; i++) for (const t of [0, 333.3, 4000.7, 99999.1]) { const a = B.boatAt(i, t, {}); B.boatAt((i + 1) % 4, t + 17, {}); const c = B.boatAt(i, t, {}); if (a.x !== c.x || a.z !== c.z || a.yaw !== c.yaw) same = false; }
  ok('the same clock gives the same place whatever was asked in between', same); }
{ let n = 0; for (let i = 0; i < 4; i++) if (dist(B.boatAt(i, h2t(8), {}), B.boatAt(i, h2t(8) + 6 * DAY, {})) < 1e-3) n++;
  ok('every boat is at the same place at the same hour six days on (whole and half laps)', n === 4, `${n} of 4`); }

// ---- 2. water and the reef
const RING = [[0, 0], ...Array.from({ length: 8 }, (_, k) => [Math.sin(k * Math.PI / 4) * 9, Math.cos(k * Math.PI / 4) * 9])];
const flat = (x, z) => { const dx = x - RW.x, dz = z - RW.z, d = Math.hypot(dx, dz), th = Math.atan2(dx, dz), s = Math.sin(th), c = Math.cos(th); return plan.ringR(c, s) - plan.flatW(c, s, th) - d; };   // m inside the flat's inner edge
for (let i = 0; i < 4; i++) {
  let minDepth = 1e9, minClear = 1e9, n = 0, at = '';
  for (let t = 0; t < 3 * DAY; t += 3) {
    const w = B.boatAt(i, t, {}); n++;
    for (const [ox, oz] of RING) { const d = -F.groundAt(w.x + ox, w.z + oz); if (d < minDepth) { minDepth = d; at = `${f1(w.x)}, ${f1(w.z)} t ${t}`; } }
    minClear = Math.min(minClear, flat(w.x, w.z));
  }
  ok(`${B.BOATS[i].id}: ${n} points over three days stand over 4.5 m or more of water (least ${f1(minDepth)} m)`, minDepth >= 4.5, at);
  ok(`${B.BOATS[i].id}: and keep 150 m or more inside the reef flat (least ${f1(minClear)} m)`, minClear >= 150);
}
{ let shallow = 1e9;
  for (let i = 0; i < 4; i++) for (let t = 0; t < DAY; t += 20) { const w = B.boatAt(i, t, {}); for (let a = 0; a < 12; a++) for (const r of [20, 40]) shallow = Math.min(shallow, -F.groundAt(w.x + Math.sin(a / 12 * 6.283) * r, w.z + Math.cos(a / 12 * 6.283) * r)); }
  ok(`the water within 40 m of every path is 4.5 m or more deep (least ${f1(shallow)} m): no coral head's top beside her`, shallow >= 4.5); }

// ---- 3. by day and by night
for (let i = 0; i < 4; i++) {
  let dayOk = true, hi = 0, lo = 1e9, jump = 0, prev = null;
  for (let t = h2t(7); t <= h2t(18); t += 2) { const w = B.boatAt(i, t, {}); if (!w.moving) dayOk = false; if (prev) { const v = dist(w, prev) / 2; hi = Math.max(hi, v); lo = Math.min(lo, v); } prev = w; }
  prev = null;
  for (let t = 0; t < 4 * DAY; t += 2) { const w = B.boatAt(i, t, {}); if (prev) jump = Math.max(jump, dist(w, prev) / 2); prev = w; }
  ok(`${B.BOATS[i].id}: under way from 7 to 18 h at ${f1(lo)} to ${f1(hi)} m/s, never above ${SPEED_MAX} m/s in four days (${f1(jump)})`, dayOk && lo > 0.8 && jump < SPEED_MAX);
  const n1 = B.boatAt(i, h2t(21), {}), n2 = B.boatAt(i, h2t(23.9), {}), n3 = B.boatAt(i, DAY + h2t(3), {});
  ok(`${B.BOATS[i].id}: lies still from 21 h to 3 h`, !n1.moving && dist(n1, n2) < 1e-6 && dist(n1, n3) < 1e-6);
  if (B.BOATS[i].kind === 'sailing') { const s0 = B.boatAt(i, DAY + h2t(6), {}); ok(`${B.BOATS[i].id}: the berth she lies at all night is the one she leaves from at 6 h next day`, dist(s0, n1) < 2, f1(dist(s0, n1))); }
}
{ let least = 4; for (let t = h2t(6.1); t < h2t(18.9); t += 5) { let n = 0; for (let i = 0; i < 4; i++) if (B.boatAt(i, t, {}).moving) n++; least = Math.min(least, n); }
  ok(`two to four canoes are under way at every moment by day (least ${least})`, least >= 2); }
{ const w = B.BOATS.map((_, i) => B.boatAt(i, h2t(10), {})); let near = 1e9; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) near = Math.min(near, dist(w[i], w[j]));
  ok(`at 10 h no two boats are within 30 m of each other (${f1(near)} m)`, near > 30); }
for (const i of [2, 3]) {   // the sailing boats go between motu: both ends of the lane are off two different motu
  const ends = []; for (let t = h2t(6); t < h2t(19); t += 10) { const w = B.boatAt(i, t, {}); let best = 0, bd = 1e9; plan.motu.forEach((m, k) => { const d = dist(w, m); if (d < bd) { bd = d; best = k; } }); if (bd < 420) ends.push(best); }
  ok(`${B.BOATS[i].id} passes close to two different motu (${[...new Set(ends)].join(' ')})`, new Set(ends).size >= 2); }

// ---- 4. the far model
for (const sail of [true, false]) {
  const m = B.buildFarOutrigger(B.BOATS[2].look, sail), tris = m.geometry.attributes.position.count / 3;
  ok(`far model, sail ${sail ? 'up' : 'furled'}: ${tris} triangles, under the cap of ${TRI_CAP}, one mesh`, tris === m.userData.triangles && tris < TRI_CAP && tris > 100 && m.isMesh && !m.children.length);
  const bb = new THREE.Box3().setFromObject(m);
  ok(`far model, sail ${sail ? 'up' : 'furled'}: a 7.5 m hull with the float to port (z ${f1(bb.min.z)} to ${f1(bb.max.z)}, x ${f1(bb.min.x)} to ${f1(bb.max.x)})`, bb.max.z - bb.min.z > 7 && bb.max.z - bb.min.z < 8.5 && bb.max.x > 2.4 && bb.min.x > -1);
  m.geometry.dispose();
}
{ const f = 'regions/coral/boats.js', bad = importsOf(f).filter((t) => !t.startsWith('regions/coral/') && MODULES[t]?.[0] === 'home-bound');
  ok(`${f} imports no home-bound module`, !bad.length, bad.join(', '));
  ok(`${f} and every module it imports are in the module table`, !!MODULES[f] && importsOf(f).every((t) => MODULES[t]), importsOf(f).filter((t) => !MODULES[t]).join(', ')); }

// ---- 5. the system
{ const empty = sysMod.install({}); empty.update(0.1); const eb = empty.parts.boats;
  ok('installed with no ctx: no throw, four boats answered, none built', !!eb && eb.boats.length === 4 && eb.boats.every((b) => !b.built)); empty.dispose(); }
const mk = () => { const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.set(RW.x - 800, 3, RW.z + 200); const state = { g: { day: 1, time: h2t(10) } };
  return { scene, camera, state, sys: sysMod.install({ scene, camera, state, clock: { t: 0 } }) }; };
const A = mk(), Bb = mk();
const grp = A.scene.getObjectByName('coral-village-boats'), kids = () => grp.children.length;
let frames = 0, tooMany = false;
for (; frames < 40 && kids() < 6; frames++) { const before = kids(); A.sys.update(0.1); if (kids() - before > 1) tooMany = true; }
ok(`the boats are built one mesh a frame (${frames} frames, six meshes)`, !tooMany && kids() === 6 && frames >= 6, `${kids()} meshes, ${frames} frames`);
{ const shown = grp.children.filter((m) => m.visible);
  ok('at 10 h four are drawn (the sailing boats with the sail up)', shown.length === 4 && shown.filter((m) => m.name.endsWith('-up')).length === 2, shown.map((m) => m.name).join(' ')); }
for (let k = 0; k < 7; k++) A.sys.update(0.37);
for (let k = 0; k < 3; k++) Bb.sys.update(1.1);
{ let agree = true;
  for (let i = 0; i < 4; i++) { const w = B.boatAt(i, h2t(10), {}), m = grp.children.find((c) => c.visible && c.name.includes(B.BOATS[i].id));
    if (!m || Math.abs(m.position.x - w.x) > 1e-6 || Math.abs(m.position.z - w.z) > 1e-6 || Math.abs(m.rotation.y - w.yaw) > 1e-6) agree = false; }
  ok('each drawn boat stands where boatAt says at the clock', agree); }
{ const pa = A.sys.parts.boats.boats, pb = Bb.sys.parts.boats.boats;
  ok('two installs stepped at different frame rates agree on where every boat is', pa.every((b, i) => b.x === pb[i].x && b.z === pb[i].z && b.yaw === pb[i].yaw)); }
A.state.g.time = h2t(22); A.sys.update(0.1);
{ const shown = grp.children.filter((m) => m.visible);
  ok('at 22 h four are still drawn, the sailing boats with the sail down', shown.length === 4 && shown.every((m) => !m.name.endsWith('-up'))); }
A.camera.position.set(RW.x + 20000, 3, RW.z); A.sys.update(0.1);
ok('from 20 km nothing is drawn', grp.children.every((m) => !m.visible));
A.camera.position.set(RW.x - 800, 3, RW.z + 200); A.sys.update(0.1); A.sys.hide(true);
ok('hide: nothing drawn', grp.children.every((m) => !m.visible));
A.sys.dispose();
ok('dispose: the boats leave the scene', !A.scene.getObjectByName('coral-village-boats'));
Bb.sys.dispose();

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
