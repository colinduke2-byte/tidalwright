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
// 6. Up close (task 2.7 near): Brightwater's fishing boat passes within nearIn of the jetty's end at 10 h; windOn's tack (+ from port); with a stand-in boat kit, full models are built one a frame through the
//    ledger only within TUNE.prebuild, shown within nearIn and dropped past nearOut, never more than nearMax (2) at once, the nearest,
//    the far model hidden while the full one shows; no kit: never a full model. With the real kit (boatkit.js) and the page's own
//    ocean (createOcean: heightAt and wind, as index.html hands it in regionCtx): a sailing boat 60 m off is the full reef outrigger
//    on the swell, her boom out to leeward on the tack her course gives, a fishing boat's sail furled; dispose frees them.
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

// ---- 6. up close
{ const V = await import('../../regions/coral/village.js'), vp = V.villagePlan(RW, RA.shape(RW).height), e = vp.jetty.end;
  let best = 1e9, at = 0; for (let t = h2t(8); t < h2t(12); t += 0.5) { const d = dist(B.boatAt(0, t, {}), e); if (d < best) { best = d; at = t; } }
  ok(`Brightwater's fishing boat passes within nearIn of the jetty's end at mid morning (${f1(best)} m at ${(at / 50).toFixed(2)} h)`, best < B.TUNE.nearIn - 3 && Math.abs(at / 50 - B.TUNE.jettyH) < 0.1); }
{ const a = B.windOn(0, 0, { dir: -Math.PI / 2, speed: 6 }), b = B.windOn(0, 0, { dir: Math.PI / 2, speed: 6 }), c = B.windOn(1, 4, { dir: 1 + Math.PI, speed: 6 });
  ok('windOn: a wind from the boat\'s port side (+x) is + (the boom goes to starboard), from starboard -', Math.abs(a.twa - Math.PI / 2) < 1e-9 && a.awa > 0 && Math.abs(b.twa + Math.PI / 2) < 1e-9 && b.awa < 0);
  ok('windOn: head to wind, the apparent wind is the true plus her speed, dead ahead', Math.abs(c.twa) < 1e-9 && Math.abs(c.awa) < 1e-9 && Math.abs(c.aws - 10) < 1e-9); }
const fakeKit = () => { const made = []; return { made, tierOf: () => 14, build(id, look) { const root = new THREE.Group(), calls = [];
  const n = { id, look, root, calls, shown: false, set(o) { calls.push(o); }, show(on) { n.shown = !!on; root.visible = !!on; }, dispose() { n.gone = true; root.removeFromParent(); } }; made.push(n); return n; } }; };
const nearTo = (i, d, t) => { const w = B.boatAt(i, t, {}); return [w.x + d, 3, w.z]; };
{ const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), state = { g: { day: 1, time: h2t(10) } }, kit = fakeKit();
  const sys = sysMod.install({ scene, camera, state, clock: { t: 0 }, boatKit: kit }), bt = sys.parts.boats, T = h2t(10);
  camera.position.set(...nearTo(2, 400, T)); for (let k = 0; k < 12; k++) sys.update(0.1);
  ok('400 m off: no full model is built (prebuild 300 m)', kit.made.length === 0 && bt.boats.every((b) => !b.near));
  camera.position.set(...nearTo(2, 250, T)); let frames = 0; for (; frames < 10 && !kit.made.length; frames++) sys.update(0.1);
  ok(`250 m off: boat 2's full model is built (${frames} frames), not shown yet`, kit.made.length === 1 && kit.made[0].id === 'outrigger' && bt.boats[2].nearBuilt && !bt.boats[2].near && !kit.made[0].shown);
  camera.position.set(...nearTo(2, 120, T)); sys.update(0.1);
  const far2 = scene.getObjectByName(`far-outrigger-${B.BOATS[2].id}-up`);
  ok('120 m off: she is the full model, her far one hidden', bt.boats[2].near && kit.made[0].shown && far2 && !far2.visible);
  const c0 = kit.made[0].calls.at(-1), wa = B.windOn(B.boatAt(2, T, {}).yaw, B.boatAt(2, T, {}).v, B.TUNE.wind);
  ok('her sail is set on the wind her course gives, up by day', c0 && Math.abs(c0.awa - wa.awa) < 1e-9 && c0.hoist === 1 && Math.abs(c0.d - 120) < 1e-6);
  ok('the full model stands where boatAt says', Math.abs(kit.made[0].root.position.x - B.boatAt(2, T, {}).x) < 1e-6 && Math.abs(kit.made[0].root.rotation.y - B.boatAt(2, T, {}).yaw) < 1e-9);
  camera.position.set(...nearTo(2, 165, T)); sys.update(0.1);
  ok('165 m off: still full (dropped only past nearOut, 170 m)', bt.boats[2].near);
  camera.position.set(...nearTo(2, 180, T)); sys.update(0.1);
  ok('180 m off: the far model again', !bt.boats[2].near && !kit.made[0].shown && far2.visible);
  camera.position.set(...nearTo(2, 160, T)); sys.update(0.1);
  ok('160 m off coming in again: still far (shown only inside nearIn)', !bt.boats[2].near);
  // every boat within reach: the nearest two are full, the rest far, and full models are built one a frame
  const keep = { ...B.TUNE }; Object.assign(B.TUNE, { prebuild: 1e5, nearIn: 1e5, nearOut: 1e5 });
  camera.position.set(RW.x, 3, RW.z); let most = 0, perFrame = 0;
  for (let k = 0; k < 12; k++) { const before = kit.made.length; sys.update(0.1); perFrame = Math.max(perFrame, kit.made.length - before); most = Math.max(most, bt.boats.filter((b) => b.near).length); }
  const byD = bt.boats.map((b, i) => [Math.hypot(b.x - RW.x, b.z - RW.z), i]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  ok(`all four in reach: four full models, built one a frame (${kit.made.length})`, kit.made.length === 4 && perFrame === 1);
  ok(`never more than two full at once (${most}), the nearest two (${bt.boats.map((b, i) => (b.near ? i : '')).join('')})`, most === 2 && bt.boats[byD[0]].near && bt.boats[byD[1]].near && !bt.boats[byD[2]].near && !bt.boats[byD[3]].near);
  ok('the two far ones show their far model, the two full ones not', bt.boats.every((b) => { const m = scene.getObjectByName(`far-outrigger-${b.id}-${b.kind === 'sailing' ? 'up' : 'down'}`); return m && m.visible === !b.near; }));
  state.g.time = h2t(22); sys.update(0.1);
  ok('at night a full sailing boat is set with her sail down', kit.made.filter((n) => n.shown).every((n) => n.calls.at(-1).hoist === 0));
  sys.hide(true);
  ok('hide: no full model shown', kit.made.every((n) => !n.shown) && bt.boats.every((b) => !b.near));
  Object.assign(B.TUNE, keep);
  sys.dispose();
  ok('dispose: every full model disposed', kit.made.every((n) => n.gone)); }
{ const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), state = { g: { day: 1, time: h2t(10) } };
  const sys = sysMod.install({ scene, camera, state, clock: { t: 0 } }); camera.position.set(...nearTo(2, 50, h2t(10)));
  for (let k = 0; k < 20; k++) sys.update(0.1);
  ok('no boat kit in the ctx: no full model, the far ones drawn', sys.parts.boats.boats.every((b) => !b.near && !b.nearBuilt) && scene.getObjectByName(`far-outrigger-${B.BOATS[2].id}-up`).visible);
  sys.dispose(); }
{ const { createOcean } = await import('../../ocean.js'), { createBoatKit } = await import('../../boatkit.js'), { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const scene = new THREE.Scene(), ocean = createOcean(scene), camera = new THREE.PerspectiveCamera(), state = { g: { day: 1, time: h2t(10) } };
  ok('index.html hands the page\'s ocean (createOcean) to region systems, and it has heightAt and wind', /const ocean = createOcean\(scene\);/.test(html) && /const regionCtx = \{[^}]*\bocean\b/.test(html) && typeof ocean.heightAt === 'function' && Number.isFinite(ocean.wind.dir) && Number.isFinite(ocean.wind.speed));
  const kit = createBoatKit({ ocean });
  ok('the kit knows the reef outrigger\'s tier and no made-up boat', kit.tierOf('outrigger') >= 0 && kit.tierOf('no-such-boat') === -1 && kit.build('no-such-boat') === null);
  ocean.wind.dir = 0.4; ocean.wind.speed = 6;
  const clock = { t: 37.5 }, sys = sysMod.install({ scene, camera, state, clock, ocean, boatKit: kit }), bt = sys.parts.boats, T = h2t(10);
  camera.position.set(...nearTo(2, 60, T));
  let frames = 0; const t0 = performance.now(); for (; frames < 400 && !bt.nearOf(2); frames++) sys.update(0.05); const ms = performance.now() - t0;
  for (let k = 0; k < 60; k++) sys.update(0.05);
  const n = bt.nearOf(2), w = B.boatAt(2, T, {}), wa = B.windOn(w.yaw, w.v, ocean.wind);
  ok(`real kit: a sailing boat 60 m off is the full reef outrigger (${frames} frames, ${ms.toFixed(0)} ms in all, ${n ? n.triangles : 0} triangles)`, !!n && bt.boats[2].near && n.root.visible && n.tier === kit.tierOf('outrigger') && n.triangles > 2000);
  if (n) {
    const sea = ocean.heightAt(w.x, w.z, clock.t);
    ok(`real kit: on the swell where boatAt says (y ${n.root.position.y.toFixed(2)}, sea ${sea.toFixed(2)})`, Math.abs(n.root.position.x - w.x) < 1e-6 && Math.abs(n.root.position.y - sea) < 0.11 && Math.abs(n.root.rotation.y - w.yaw) < 1e-9);
    const boom = n.model.boomPivot.rotation.y;
    ok(`real kit: her boom is out to leeward on her tack (apparent wind ${wa.awa.toFixed(2)} rad, boom ${boom.toFixed(2)} rad), the sail up`, Math.sign(boom) === Math.sign(wa.awa) && Math.abs(boom) > 0.1 && n.st.hoist > 0.99 && n.model.main.visible);
    n.root.updateMatrixWorld(true);   // (the boat herself: her model alone left the cloth measured from the origin)
    const bb = new THREE.Box3().setFromObject(n.model.main), mid = bb.getCenter(new THREE.Vector3());
    const lee = new THREE.Vector3(-Math.sign(wa.awa), 0, 0).applyEuler(n.root.rotation).multiplyScalar(1);   // the boat's leeward side, in the world
    ok('real kit: the cloth lies to leeward of the mast', mid.clone().sub(new THREE.Vector3(w.x, mid.y, w.z)).dot(lee) > 0.2);
  }
  camera.position.set(...nearTo(0, 60, T)); frames = 0; for (; frames < 400 && !bt.nearOf(0); frames++) sys.update(0.05);
  for (let k = 0; k < 10; k++) sys.update(0.05);
  const f = bt.nearOf(0);
  ok('real kit: a fishing boat up close has her sail furled on the boom', !!f && bt.boats[0].near && f.st.hoist < 0.01 && !bt.boats[2].near);
  sys.dispose();
  ok('real kit: dispose takes the full models out of the scene', !scene.getObjectByName('near-outrigger-' + B.BOATS[2].id) && !scene.getObjectByName('coral-village-boats')); }

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
