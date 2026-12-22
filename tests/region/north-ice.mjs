// The cold north's icebergs and the Ice Wall's calving (Phase 13 task 2.2; ice.js, regions/north/ice.js, damage.js's moving-obstacle
// hook). Node only, no browser, about half a minute:
//   node --import ./tests/zone/on-index.mjs tests/region/north-ice.mjs
// 1. The package's ice record has the documented shape; ice.js is global in the module table and imports no home-bound module.
// 2. Paths: 80 bergs, each sampled every 30 s of its life against the ground the terrain draws (the fjord's generator where it gives
//    a height, the seabed elsewhere): never touching bottom unless it is sitting on the Sill (its inner slope), always clear of the
//    walls' foot (the 60 m the walls run on under water); each starts off the Ice Wall and ends outside the mouth; one or more
//    passes Ravenhithe every game day; it goes out on the ebb (it makes more way on the ebb than on the flood); a big one grounds on
//    the Sill for some hours and floats off smaller.
// 3. Alike: two players (two installs, each with its own clock) at four frame rates (20, 30, 60 and 144 frames a second) see the
//    same bergs in the same places after two game minutes, to the millimetre; the calvings are the same.
// 4. Models: a near berg is irregular (no two of eight alike in size or outline; many facets facing many ways), white above and
//    turquoise below, deeper below than it stands; built through the frame-build ledger with no slice of 30 ms or more; its far
//    model is the part above water, under 400 triangles. Only the shore kit's materials are used (no new program).
// 5. A boat that meets one (damage.js with a stand-in page): at 6 knots she takes a hit, wear and a sentence, is put back outside
//    the ice and bounces off; at 1 knot she stops against it with no hit; with no ice installed (home) the hook does nothing.
// 6. The calving: a boat 80 m off the front is knocked when the wave passes (once) and told what happened; one 2 km off is not.
// 7. The pack ice (task 3.3): the floe field fills the inner fjord below the Ice Wall, off the walls and the face's water, with an
//    open lead from its edge to the glacier (deep water, no solid floe in it); the pans are irregular, white on top with a
//    snow relief and blue-green at the edge; the field and its near tiles build through the ledger with no slice of 30 ms or more.
//    Alike: two players (two installs at 20 and 144 frames a second, and a guest on the host's day) have the same floes in the
//    same places. The drag: exactly none anywhere outside the field (the whole region, the fjord below the field's edge, the
//    lead's mouth outside it) and none at home; a boat in the lead loses way slowly, one in the pack fast. A boat that meets a
//    solid floe at speed takes a hit and the floe's sentence; at 1 knot she stops with none. A berg in the pack pushes floes aside.
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { MODULES } from '../../regions/modules.js';
import { importsOf } from './graph.mjs';

const THREE = await import('three');
const { ICE } = await import('../../regions/north/ice.js');
const { default: P } = await import('../../regions/north/region.js');
const { seabed } = await import('../../regions/north/seabed.js');
const { ISLANDS, FJORD } = await import('../../regions/north/layout.js');
const FL = await import('../../regions/north/islands/fjordland.js');
const IC = await import('../../ice.js');
const shore = await import('../../shore.js');
const { frameBudget } = await import('../../lod.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${why ? '  ' + why : ''}`); };
const t0 = performance.now();

// ---- 1. the record and the imports --------------------------------------------------------------------------------------------
ok('the package\'s ice is regions/north/ice.js ICE, with the fjord plan, bergs and front', P.ice === ICE && ICE.fjord === FJORD && !!ICE.bergs && !!ICE.front && ICE.front.calving.every > 0);
ok('ice.js is a global module in the table, and systems.js installs it', MODULES['ice.js']?.[0] === 'global' && importsOf('regions/north/systems.js').includes('ice.js'));
const homeImp = importsOf('ice.js').filter((t) => MODULES[t]?.[0] === 'home-bound' || /atlas\.js|regions\//.test(t));
ok('ice.js imports no home-bound module and no region\'s files', !homeImp.length, homeImp.join(', '));

// ---- 2. the paths ---------------------------------------------------------------------------------------------------------------
const LF = ISLANDS.find((I) => I.kind === 'fjordland'), LS = FL.shape(LF), H = LS.height, ground = (x, z) => H(x, z) ?? seabed(x, z);
const clk = IC.createIceClock(ICE, seabed), B = ICE.bergs, Pth = B.path, F = FJORD;
const NB = 80, bad = [], walls = [], grounds = [], badGround = [], ends = [], o = {};
let ebbWay = 0, ebbT = 0, floodWay = 0, floodT = 0;
for (let k = 0; k < NB; k++) {
  const q = clk.spec(k), z = clk.sched(k);
  let prev = null;
  for (let t = z.born; t < z.end; t += 30) {
    clk.at(k, t, o);
    const R = Math.max(q.a, q.b) * o.m * 0.8;
    let water = -ground(o.x, o.z); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; water = Math.min(water, -ground(o.x + Math.sin(a) * R, o.z + Math.cos(a) * R)); }
    if (!o.grounded && water < q.D * o.m + 0.3) bad.push(`berg ${k} at s ${o.s.toFixed(0)}: ${water.toFixed(1)} m of water for ${(q.D * o.m).toFixed(1)} m of ice`);
    if (o.s > 0 && o.s < F.len && Math.abs(o.u) + q.a * o.m > F.halfW(o.s) - 60) walls.push(`berg ${k} at s ${o.s.toFixed(0)}: ${(F.halfW(o.s) - Math.abs(o.u) - q.a * o.m).toFixed(0)} m off the channel's edge`);
    if (prev && !o.grounded && !prev.grounded) { const way = prev.s - o.s, e = IC.ebbNow(t - 15); if (e > 0.5) { ebbWay += way; ebbT += 30; } else if (e === 0) { floodWay += way; floodT += 30; } }
    prev = { s: o.s, grounded: o.grounded };
  }
  if (z.tG !== null) { grounds.push({ k, s: z.sG, hours: (z.tR - z.tG) / 50, mG: z.mG, mR: z.mR }); if (z.sG < F.sill.s - 150 || z.sG > F.sill.s + 500) badGround.push(`berg ${k} at s ${z.sG.toFixed(0)}`); }
  clk.at(k, z.born + 1, o); const s0 = o.s; clk.at(k, z.end - 1, o); ends.push([s0, o.s]);
}
ok(`paths in water: ${NB} bergs, every 30 s of their lives, never touching bottom save on the Sill`, !bad.length, bad.slice(0, 5).join('; '));
ok('paths clear of the walls: never within 60 m of the channel\'s edge (the walls\' foot under water)', !walls.length, walls.slice(0, 5).join('; '));
ok('each berg starts off the Ice Wall and is gone outside the mouth', ends.every(([a, b]) => a > F.len - 200 && b < -1500), ends.filter(([a, b]) => !(a > F.len - 200 && b < -1500)).slice(0, 4).map((e) => e.map((v) => v.toFixed(0)).join('->')).join(' '));
ok(`some big bergs ground, all on the Sill's inner slope (${grounds.length} of ${NB}: s ${Math.min(...grounds.map((g) => g.s)).toFixed(0)} to ${Math.max(...grounds.map((g) => g.s)).toFixed(0)}; the crest is at ${F.sill.s.toFixed(0)})`, grounds.length >= 5 && grounds.length < NB * 0.7 && !badGround.length, badGround.join(', '));
ok('a grounded berg sits for some hours and floats off smaller', grounds.every((g) => g.hours >= Pth.ground.hours[0] - 0.01 && g.hours <= Pth.ground.hours[1] + 0.01 && g.mR <= g.mG), grounds.slice(0, 3).map((g) => `${g.hours.toFixed(1)} h ${g.mG.toFixed(2)}->${g.mR.toFixed(2)}`).join(', '));
ok(`out on the ebb: ${(ebbWay / ebbT).toFixed(2)} m/s on a strong ebb, ${(floodWay / floodT).toFixed(2)} m/s on the flood`, ebbWay / ebbT > 2.5 * floodWay / floodT && floodWay / floodT > 0.2);
{ // the Ice Wall's face (fjordland.js, one continuous cliff standing 6 to 45 m out over the water): the falls start at its foot and
  // the slabs fall clear of it, and every berg is born clear of it
  const W = FL.iceWallPlan(LS.plan, LF.seed || 7), us = []; for (let u = -F.halfW(F.len) + 60; u < F.halfW(F.len) - 60; u += 7) us.push(u);
  const same = us.every((u) => Math.abs(W.out(u) - ICE.front.out(u)) < 1e-9), outs = us.map((u) => ICE.front.out(u));
  ok(`the face line is the islands' own (fjordland.js iceWallPlan): ${Math.min(...outs).toFixed(0)} to ${Math.max(...outs).toFixed(0)} m out over the water`, same && Math.max(...outs) > 20);
  const faceMin = (u0, half) => { let m = 1e9; for (let u = u0 - half; u <= u0 + half; u += 1) m = Math.min(m, clk.face(u)); return m; };
  const slabs = [], splash = [];
  for (let j = 0; j < 400; j++) {
    const c = clk.calving(j), sc = c.size / 12, ft = clk.foot(c.u), st = { x: ft.x - F.d.x * IC.slabOff(c.size), z: ft.z - F.d.z * IC.slabOff(c.size) }, fr = F.frame(st.x, st.z);
    const back = fr.s + IC.SLAB.b * 1.35 * sc, room = faceMin(fr.u, IC.SLAB.a * 1.35 * sc + 2) - back;   // (s runs up the fjord: the face is up-fjord of the slab)
    if (room < 1) slabs.push(`fall ${j} at u ${c.u.toFixed(0)}: ${room.toFixed(1)} m`);
    const so = IC.slabOff(c.size) + 10 + IC.SLAB.H * sc * 0.6, sp = { x: ft.x - F.d.x * so, z: ft.z - F.d.z * so };
    if (ground(sp.x, sp.z) > -8) splash.push(`fall ${j}: ${ground(sp.x, sp.z).toFixed(1)} m`);
  }
  ok('400 falls: each slab starts with its back at least 1 m in front of the face, all along its width', !slabs.length, slabs.slice(0, 4).join('; '));
  ok('each splash and wave starts over 8 m of water or more in front of the face', !splash.length, splash.slice(0, 4).join('; '));
  const born = [];
  for (let k = 0; k < NB; k++) {
    const q = clk.spec(k), z = clk.sched(k); clk.at(k, z.born, o);
    const ext = Math.max(q.a, q.b) * o.m * 1.25, room = faceMin(o.u, ext) - (o.s + ext);
    if (room < 2) born.push(`berg ${k}: ${room.toFixed(1)} m`);
  }
  ok(`${NB} bergs: each is born clear of the face (2 m or more from its widest reach to the face)`, !born.length, born.slice(0, 4).join('; '));
}
{ // one or more past Ravenhithe every game day, for twenty days
  const days = []; for (let d = 2; d < 22; d++) { let n = 0; for (let k = -12; k < 40; k++) { const a = clk.at(k, (d - 1) * 1200, {}), b = clk.at(k, d * 1200, {}); if (a.s > F.town.s && b.s <= F.town.s && b.alive !== false) n++; } days.push(n); }
  ok(`a berg drifts past Ravenhithe every game day (days 2 to 21: ${days.join(' ')})`, days.every((n) => n >= 1));
}
ok(`several bergs are about at once (${clk.alive(30000).length} at a time on day 26)`, clk.alive(30000).length >= 5 && clk.alive(30000).length <= 14);

// ---- 3. alike for two players at four frame rates -------------------------------------------------------------------------------
const stubState = (day, time) => ({ g: { day, time }, emit() {} });
const runs = [];
for (const fps of [20, 30, 60, 144]) for (const who of ['host', 'guest']) {
  const st = stubState(23, 300), sys = IC.installIce({ pkg: P, state: st });
  const dt = 1 / fps, n = Math.round(120 * fps);
  for (let i = 0; i < n; i++) { st.g.time += dt; sys.update(dt); }
  runs.push({ fps, who, bergs: sys.bergs, calv: sys.calvings(st.g.time).map((c) => c.j), time: st.g.time });
}
{
  const ref = runs[0]; let worst = 0, same = true;
  for (const r of runs) {
    if (r.bergs.length !== ref.bergs.length || r.calv.join() !== ref.calv.join()) same = false;
    for (const b of r.bergs) { const q = ref.bergs.find((x) => x.k === b.k); if (!q) { same = false; continue; } worst = Math.max(worst, Math.hypot(b.x - q.x, b.z - q.z), Math.abs(b.m - q.m) * 50); }
  }
  ok(`two players at 20, 30, 60 and 144 frames a second see the same ${ref.bergs.length} bergs within 1 mm (worst ${(worst * 1000).toFixed(4)} mm)`, same && worst < 0.001 && ref.bergs.length >= 5);
}

// ---- 4. the models ----------------------------------------------------------------------------------------------------------------
const mats = new Set([shore.mats().solid, shore.mats().solid2]);
const near = [], outline = [];
for (let k = 0; k < 8; k++) {
  const q = clk.spec(k), m = IC.bergMesh(q, IC.nearDetail(q), false), p = m.geometry.attributes.position, c = m.geometry.attributes.color, nrm = m.geometry.attributes.normal;
  let top = -1e9, bot = 1e9, above = [0, 0, 0, 0], below = [0, 0, 0, 0], facing = new Set();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i); top = Math.max(top, y); bot = Math.min(bot, y);
    const acc = y > 1.5 ? above : y < -4 ? below : null; if (acc) { acc[0] += c.getX(i); acc[1] += c.getY(i); acc[2] += c.getZ(i); acc[3]++; }
    if (i % 3 === 0) facing.add(`${Math.round(nrm.getX(i) * 4)},${Math.round(nrm.getY(i) * 4)},${Math.round(nrm.getZ(i) * 4)}`);
  }
  const avg = (a) => a.slice(0, 3).map((v) => v / a[3]);
  // the outline at the waterline: the widest reach on 12 bearings (a regular shape would be the same on opposite bearings)
  const reach = Array(12).fill(0);
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i)) < 2) { const a = Math.atan2(p.getZ(i), p.getX(i)), j = ((Math.round(a / (Math.PI / 6)) % 12) + 12) % 12; reach[j] = Math.max(reach[j], Math.hypot(p.getX(i), p.getZ(i))); }
  const asym = reach.slice(0, 6).reduce((s, r, j) => s + Math.abs(r - reach[j + 6]), 0) / reach.reduce((s, r) => s + r, 0) * 2;
  near.push({ k, type: q.type, tris: m.userData.triangles, top, bot, up: avg(above), dn: avg(below), facets: facing.size, asym, mat: mats.has(m.material) });
  outline.push(reach.map((r) => (r / Math.max(...reach)).toFixed(2)).join(','));
  m.geometry.dispose();
}
console.log('near bergs: ' + near.map((n) => `${n.k} ${n.type} ${n.tris} tris, ${n.top.toFixed(0)} m up, ${(-n.bot).toFixed(0)} m down, ${n.facets} facings, asymmetry ${n.asym.toFixed(2)}`).join(' | '));
ok('irregular: eight bergs, eight outlines, each lopsided (opposite sides differ by 4 % or more on average) with 80 or more facings', new Set(outline).size === 8 && near.every((n) => n.asym > 0.04 && n.facets >= 80), near.map((n) => n.asym.toFixed(2)).join(' '));
ok('white above water and pale turquoise below (blue-green over red under water, near white above)', near.every((n) => n.up.every((v) => v > 0.6) && n.dn[1] > n.dn[0] + 0.2 && n.dn[2] > n.dn[0] + 0.2), near.map((n) => `${n.up.map((v) => v.toFixed(2))} / ${n.dn.map((v) => v.toFixed(2))}`).join(' '));
ok('more below than above: each berg reaches deeper under water than it stands', near.every((n) => -n.bot > n.top * 1.5));
ok('only the shore kit\'s vertex-coloured material (no new program to warm)', near.every((n) => n.mat));
{ // blue in the cracks: some faces above water are clearly blue
  const q = clk.spec(3), m = IC.bergMesh(q, 4, false), c = m.geometry.attributes.color, p = m.geometry.attributes.position; let blue = 0, n = 0;
  for (let i = 0; i < p.count; i += 3) if (p.getY(i) > 2) { n++; if (c.getZ(i) - c.getX(i) > 0.25) blue++; }
  ok(`blue in the cracks and fresh breaks (${blue} of ${n} faces above water)`, blue > n * 0.03 && blue < n * 0.6);
  m.geometry.dispose();
}
{ // the silhouette: seen side-on along both axes, no stretch of the top line over a fifth of the width is straight (a box's
  // top is one straight edge), and the mix of shapes holds tabular bergs and pinnacles or domes
  const worst = [], types = new Set();
  for (let k = 0; k < 40; k++) types.add(clk.spec(k).type);
  for (let k = 0; k < 12; k++) {
    const q = clk.spec(k), m = IC.bergMesh(q, IC.nearDetail(q), false), p = m.geometry.attributes.position;
    for (const ax of [0, 2]) {
      const NB = 50, top = Array(NB).fill(-1e9); let lo = 1e9, hi = -1e9;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.3) { const v = ax ? p.getZ(i) : p.getX(i); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.3) { const v = ax ? p.getZ(i) : p.getX(i), j = Math.min(NB - 1, Math.floor((v - lo) / (hi - lo) * NB)); top[j] = Math.max(top[j], p.getY(i)); }
      let minDev = 1e9; const w = NB / 5;
      for (let j = 0; j + w < NB; j++) { let dev = 0; for (let i = 1; i < w; i++) dev = Math.max(dev, Math.abs(top[j + i] - (top[j] + (top[j + w] - top[j]) * i / w))); minDev = Math.min(minDev, dev / q.H); }
      worst.push(minDev);
    }
    m.geometry.dispose();
  }
  ok(`no straight top edge longer than a fifth of the width, side-on both ways (least bend in any fifth: ${Math.min(...worst).toFixed(3)} of the height)`, worst.every((d) => d > 0.008), worst.map((d) => d.toFixed(3)).join(' '));
  ok(`shapes: tabular and pinnacle or dome among the first forty (${[...types].join(' ')})`, types.has('tabular') && (types.has('pinnacle') || types.has('dome')));
}
{ // the ledger build: the near model in slices as the page builds it, the far model in one
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), st = stubState(26, 0), sys = IC.installIce({ pkg: P, state: st, scene, camera });
  sys.update(0); const b = sys.bergs.reduce((a, c) => (c.m > a.m ? c : a));
  camera.position.set(b.x + 150, 10, b.z);
  let worst = 0, frames = 0;
  for (; frames < 400; frames++) { frameBudget.begin(); const s = performance.now(); sys.update(1 / 60); worst = Math.max(worst, performance.now() - s); if (sys.bergs.find((x) => x.k === b.k)?.near) break; }
  const nb = sys.bergs.find((x) => x.k === b.k), mesh = sys.group.getObjectByName(`north-berg-${b.k}`), far = sys.group.children.filter((m) => /north-berg-far/.test(m.name));
  ok(`the near model is built through the ledger in ${frames} frames, the slowest ${worst.toFixed(1)} ms (under 30)`, nb && nb.near && worst < 30 && frames < 400, `${frames} frames`);
  ok(`far models: one each, the part above water, under 400 triangles (${far.map((m) => m.userData.triangles).join(' ')})`, far.length >= 5 && far.every((m) => m.userData.triangles < 400), `${far.length}`);
  ok(`the near model is drawn up close (${mesh ? mesh.userData.triangles : 0} triangles), its far one hidden`, mesh && mesh.visible && !sys.group.getObjectByName(`north-berg-far-${b.k}`).visible);
  sys.hide(true); ok('hide() hides it all', !sys.group.visible);
  sys.dispose(); ok('dispose() takes it out of the scene', !scene.children.includes(sys.group));
}

// ---- 5. a boat meets one ----------------------------------------------------------------------------------------------------------
const el = () => ({ style: {}, hidden: true, innerHTML: '', textContent: '', className: '', setAttribute() {}, appendChild() {}, addEventListener() {} });
globalThis.document ??= { createElement: el, head: el(), body: el() };
globalThis.window ??= { addEventListener() {} };
const D = await import('../../damage.js');
const { TIERS, tierOf } = await import('../../shipyard.js'), { hullMaskProfile } = await import('../../ship.js');
function rig(tier) {
  const said = [], wear = { hull: 0, sail: 0 }, knocks = [];
  const boat = { group: new THREE.Group(), position: new THREE.Vector3(), heading: 0, speed: 0, tune: {}, update() {}, knock(dx, dz, s) { knocks.push(s); } };
  const yard = { record: { tier, up: {}, fleet: { [tier]: { wear } } }, wear: () => wear, addWear(p, n) { wear[p] += n; } };
  const state = { g: {}, emit() {}, paused: false };
  const player = { mode: 'helm', say(t) { said.push(t); } };
  const dmg = D.createDamage({ world: { groundAt: () => -80 }, state, boat, yard, player });
  return { boat, dmg, said, wear, knocks, player, state };
}
{
  ok('home: with no ice installed the hook has no source and changes nothing', D.OBSTACLE_SOURCES.size === 0);
  const r0 = rig(1); r0.boat.position.set(10, 0, 20); r0.boat.speed = 3; r0.dmg.update(0.016, 1);
  ok('home: a boat sails on untouched', r0.boat.position.x === 10 && r0.boat.position.z === 20 && r0.boat.speed === 3 && !r0.said.length);
}
for (const [kn, wantHit] of [[6, true], [1, false]]) {
  const r = rig(1), st = stubState(26, 0), sys = IC.installIce({ pkg: P, state: st, boat: r.boat, player: r.player });
  await new Promise((res) => setTimeout(res, 50));   // (ice.js adds its source to damage.js once that module has loaded)
  sys.update(0);
  const b = sys.bergs.filter((x) => !x.grounded).reduce((a, c) => (c.m > a.m ? c : a)), ob = sys.obstacles({ x: b.x, z: b.z }, 10).filter((x) => x.id === `berg-${b.k}`)[0];
  const T = TIERS[1], ang = 0.4;   // she comes at it from the side, bow first, her bow just touching
  r.boat.heading = ang + Math.PI; r.boat.speed = kn / 1.944;
  const stem = hullMaskProfile(1, new Float32Array(4 * 256)).z1, reach = ob.r - 0.5;   // (hullcontact.js: her real hull meets it, her stem half a metre in)
  r.boat.position.set(ob.x + Math.sin(ang) * reach - Math.sin(r.boat.heading) * stem, 0, ob.z + Math.cos(ang) * reach - Math.cos(r.boat.heading) * stem);
  const v0 = r.boat.speed;
  for (let k = 0; k < 40; k++) r.dmg.update(0.016, 1 + k * 0.016);   // (she is eased out, over half a second, not set back in one step)
  const bow = { x: r.boat.position.x + Math.sin(r.boat.heading) * stem, z: r.boat.position.z + Math.cos(r.boat.heading) * stem }, gap = Math.hypot(bow.x - ob.x, bow.z - ob.z) - ob.r;
  const text = r.said.join(' ');
  if (wantHit) {
    ok(`at ${kn} knots into a berg she takes a hit: hull wear ${r.wear.hull.toFixed(1)} and a sentence ("${text}")`, r.wear.hull > 2 && /^You hit an iceberg at \d+ knots\. /.test(text) && r.dmg.lastHit && r.dmg.lastHit.place === 'reef');
    ok(`she is put back outside the ice (gap ${gap.toFixed(2)} m) and bounces off (speed ${v0.toFixed(2)} -> ${r.boat.speed.toFixed(2)} m/s)`, gap > -0.01 && r.boat.speed < 0);
    r.dmg.update(0.016, 1.7); ok('one hit, not one a frame', r.said.length === 1);
  } else {
    const drift = Math.min(0, (ob.vx || 0) * Math.sin(r.boat.heading) + (ob.vz || 0) * Math.cos(r.boat.heading));   // (the berg drifts, and takes her along)
    ok(`at ${kn} knot she stops against it with no hit (speed ${v0.toFixed(2)} -> ${r.boat.speed.toFixed(2)} m/s, the berg's own ${drift.toFixed(2)}, gap ${gap.toFixed(2)} m)`, !text && r.wear.hull === 0 && r.boat.speed >= drift - 0.005 && r.boat.speed < v0 && gap > -0.01);
  }
  sys.dispose();
}
ok('dispose() takes the bergs out of damage.js again', D.OBSTACLE_SOURCES.size === 0);

// ---- 6. the calving wave --------------------------------------------------------------------------------------------------------
{
  const c = clk.calving(301), fp = clk.foot(c.u), out = { x: -F.d.x, z: -F.d.z };
  const res = [];
  for (const d of [80, 2000]) {
    const r = rig(15), st = stubState(1, 0); st.g.time = c.t - 2;
    r.boat.position.set(fp.x + out.x * d, 0, fp.z + out.z * d);
    const sys = IC.installIce({ pkg: P, state: st, boat: r.boat, player: r.player, camera: { position: r.boat.position } });
    for (let i = 0; i < 60 * 60 * 3; i++) { st.g.time += 1 / 60; sys.update(1 / 60); }
    res.push({ d, knocks: r.knocks, said: r.said });
    sys.dispose();
  }
  ok(`a boat 80 m off the Ice Wall is knocked once by the wave (strength ${res[0].knocks.map((k) => k.toFixed(2)).join(', ')}) and told it calved ("${res[0].said[0] || ''}")`, res[0].knocks.length === 1 && res[0].knocks[0] >= 0.5 && /^The Ice Wall calved\./.test(res[0].said[0] || ''));
  ok(`a boat 2 km down the fjord is not knocked (${res[1].knocks.length} knocks) and is told it calved`, res[1].knocks.length === 0 && /^The Ice Wall calved\./.test(res[1].said[0] || ''));
}


// ---- 7. the pack ice (task 3.3) ---------------------------------------------------------------------------------------------------
{
  const K = ICE.pack, PK = IC.createPack(ICE);
  ok('the package\'s pack record has a lead, floes, drag and a tile size, and ice.js reads it (createPack)', !!K && !!K.lead && !!K.floes && !!K.drag && K.tile > 0 && !!PK);
  const it = PK.gen(null); let rr; while (!(rr = it.next()).done); const { floes, brash } = rr.value;
  const solid = floes.filter((f) => f.r >= K.floes.solid), kinds = [0, 1, 2].map((k) => floes.filter((f) => f.kind === k).length);
  let A = 0, Aice = 0; for (let s = PK.sLo; s < F.len; s += 10) for (let u = -F.halfW(s); u < F.halfW(s); u += 10) if (PK.dens(s, u) > 0.99) A += 100;
  for (const f of floes) { const fr = F.frame(f.x, f.z); if (PK.dens(fr.s, fr.u) > 0.99) Aice += Math.PI * f.r * f.r; }
  ok(`the field: ${floes.length} floes (${kinds[0]} pans, ${kinds[1]} medium floes, ${kinds[2]} cakes), ${brash.length} brash lumps; ice on ${(Aice / A * 100).toFixed(0)} % of the full pack's water`, kinds[0] > 300 && kinds[1] > 100 && kinds[2] > 300 && brash.length > 2000 && Aice / A > 0.4 && Aice / A < 0.85);
  const offWall = [], offFace = [], inLead = [], below = [];
  for (const f of floes) {
    const fr = F.frame(f.x, f.z);
    for (const p of f.poly) { const q = F.frame(f.x + p[0], f.z + p[1]); if (Math.abs(q.u) > F.halfW(q.s) - 2) { offWall.push(f.i); break; } if (q.s > PK.faceS(q.u) - 8) { offFace.push(f.i); break; } }
    if (fr.s < PK.edgeS(fr.u) - 20) below.push(f.i);
  }
  for (const f of solid) for (const c of f.circles) { const q = F.frame(f.x + c[0], f.z + c[1]); if (PK.leadGap(q.s, q.u, c[2] + 10) < c[2] - 0.5) { inLead.push(f.i); break; } }
  ok('every floe is in the inner fjord: off the walls\' waterline, clear of the Ice Wall, none below the field\'s edge', !offWall.length && !offFace.length && !below.length, `walls ${offWall.length} face ${offFace.length} below ${below.length}`);
  ok(`no solid floe stands in the lead (${solid.length} solid floes)`, !inLead.length, inLead.slice(0, 5).join(' '));
  { // the lead: open and deep from the field's edge to the face
    const bad = []; let s0 = null;
    for (let s = PK.sLo; s < F.len; s += 5) {
      const u = PK.leadU(s), p = F.at(s, u); if (s > PK.faceS(u) - 3) break;
      if (PK.dens(s, u + 60) > 0 && s0 === null) s0 = s;
      if (PK.leadW(s) < 30 || -ground(p.x, p.z) < 20) bad.push(`s ${s}: ${PK.leadW(s).toFixed(0)} m wide, ${(-ground(p.x, p.z)).toFixed(0)} m deep`);
    }
    ok(`the lead runs from the field's edge (s ${s0}) to the Ice Wall, 30 m wide or more and over 20 m of water all the way`, s0 !== null && !bad.length, bad.slice(0, 3).join('; '));
  }
  { // the pans' looks: not flat tiles
    const P2 = [], C2 = [], tops = [], edges = [], whites = [], idx = [];
    for (const f of floes.filter((q) => q.kind === 0).slice(0, 40)) {
      P2.length = 0; C2.length = 0; IC.floeTris(f, 2, P2, C2, f.x, f.z);
      let lo = 1e9, hi = -1e9, eb = 0, en = 0, w = 0, wn = 0, n = 0;
      for (let i = 0; i < P2.length; i += 3) {
        const y = P2[i + 1], rr2 = C2[i], g = C2[i + 1], b = C2[i + 2];
        if (y > f.fb * 0.5) { lo = Math.min(lo, y); hi = Math.max(hi, y); w += (rr2 + g + b) / 3; wn++; }
        else if (y > -0.5 && y < 0.2) { eb += (g + b) / 2 - rr2; en++; }
        n++;
      }
      tops.push(hi - lo); edges.push(eb / en); whites.push(w / wn); idx.push(n / 3 / 3);
      const corners = f.poly.length; if (corners < 4) idx.push(-1);
    }
    const shapes = new Set(floes.filter((q) => q.kind === 0).slice(0, 40).map((f) => f.poly.map((p) => Math.hypot(p[0], p[1]).toFixed(1)).join()));
    ok(`pans are irregular: 40 pans, 40 outlines, ${Math.min(...floes.filter((q) => q.kind === 0).slice(0, 40).map((f) => f.poly.length))} to ${Math.max(...floes.filter((q) => q.kind === 0).slice(0, 40).map((f) => f.poly.length))} corners before wear`, shapes.size === 40);
    ok(`not flat: each pan's top rises and falls (least ${Math.min(...tops).toFixed(2)} m, most ${Math.max(...tops).toFixed(2)} m between its high and low points)`, tops.every((d) => d > 0.12));
    ok(`white on top (linear colour ${(whites.reduce((a, v) => a + v, 0) / whites.length).toFixed(2)} on average, the greyest wet floe ${Math.min(...whites).toFixed(2)}) and blue-green at the edge (green and blue over red by ${Math.min(...edges).toFixed(2)} at the least)`, whites.reduce((a, v) => a + v, 0) / whites.length > 0.72 && whites.every((v) => v > 0.55) && edges.every((v) => v > 0.12));
  }
  // the system: the plan and the tiles built through the ledger, then two players alike
  const mk = (fps, day, time, net = null) => { const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), st = stubState(day, time); return { scene, camera, st, sys: IC.installIce({ pkg: P, state: st, scene, camera, net }) }; };
  const A1 = mk(60, 23, 300), m = F.at(5600, PK.leadU(5600));
  A1.camera.position.set(m.x + 20000, 3, m.z); A1.sys.update(0);   // (the bergs' first schedule, task 2.2's, is outside the measure)
  A1.camera.position.set(m.x, 3, m.z);
  let worst = 0, frames = 0;
  for (; frames < 3000; frames++) {
    frameBudget.begin(); const t1 = performance.now(); A1.st.g.time += 1 / 60; A1.sys.update(1 / 60); worst = Math.max(worst, performance.now() - t1);
    const pk = A1.sys.pack; if (pk.floes && pk.tiles.every((t) => t.far) && pk.tiles.filter((t) => t.d < K.nearIn).every((t) => t.near)) break;
  }
  const pk = A1.sys.pack, nearT = pk.tiles.filter((t) => t.nearOn), farT = pk.tiles.filter((t) => t.visible && !t.nearOn);
  const tri = (L, k) => L.reduce((a, t) => a + t.tris[k], 0);
  console.log(`pack tiles: ${pk.tiles.length}; near ${nearT.length} (${tri(nearT, 0)} triangles), far ${farT.length} (${tri(farT, 1)}); all near ${tri(pk.tiles, 0)}, all far ${tri(pk.tiles, 1)}`);
  ok(`the field builds through the ledger in ${frames} frames, the slowest ${worst.toFixed(1)} ms (under 30)`, frames < 3000 && worst < 30);
  ok(`drawn in tiles: ${nearT.length} near ones round the boat (${tri(nearT, 0)} triangles), ${farT.length} far ones (${tri(farT, 1)}), one draw each`, nearT.length >= 2 && nearT.length <= K.nearMax && farT.length >= 4 && tri(nearT, 0) + tri(farT, 1) < 200000);
  ok('only the shore kit\'s vertex-coloured material (no new program to warm)', pk.group.children.every((o) => o.material === shore.mats().solid));
  { // two players: 20 and 144 frames a second for a game minute; and a guest whose own save is on another day, on the host's
    const host = mk(20, 23, 300), guest = mk(144, 23, 300), other = mk(60, 9, 300, { mode: 'guest', hostPresence: () => ({ w: { clock: { day: 23, time: other.st.g.time } } }) });
    for (const R of [host, guest, other]) R.camera.position.set(m.x, 3, m.z);
    for (const [R, fps] of [[host, 20], [guest, 144], [other, 60]]) for (let i = 0; i < 60 * fps; i++) { frameBudget.begin(); R.st.g.time += 1 / fps; R.sys.update(1 / fps); }
    const sig = (R) => R.sys.pack.floes.map((f) => `${f.x.toFixed(3)},${f.z.toFixed(3)}`).join(';');
    const obs = (R) => R.sys.pack.obstacles({ x: m.x, z: m.z }, 120);
    const o1 = obs(host), o2 = obs(guest), o3 = obs(other); let worst2 = 0;
    for (const [a, b] of [[o1, o2], [o1, o3]]) { if (a.length !== b.length) worst2 = 1e9; else a.forEach((q, i) => { worst2 = Math.max(worst2, Math.hypot(q.x - b[i].x, q.z - b[i].z), Math.abs(q.r - b[i].r)); }); }
    ok(`two players at 20 and 144 frames a second, and a guest on the host's day, have the same ${host.sys.pack.floes.length} floes and the same ${o1.length} solid ones by the boat within 1 mm (worst ${(worst2 * 1000).toFixed(4)} mm; sway ${host.sys.pack.sway.toFixed(3)} m)`,
      sig(host) === sig(guest) && sig(host) === sig(other) && o1.length > 5 && worst2 < 0.001 && Math.abs(host.sys.pack.sway - other.sys.pack.sway) < 1e-9);
    for (const R of [host, guest, other]) R.sys.dispose();
  }
  { // the drag: none anywhere outside the field, some in the lead, more in the pack
    const R0 = P.half, outs = []; let n = 0;
    for (let x = -R0; x <= R0; x += 37) for (let z = -R0; z <= R0; z += 37) { const fr = F.frame(x, z); if (fr.s > PK.sLo - 80 && fr.s < F.len + 40 && fr.t < 1.1) continue; /* (the field and its sway; beyond the head is the glacier) */ n++; for (const t of [0, 7777, 30000]) if (PK.dragAt(x, z, t) !== 0) outs.push(`${x},${z}`); }
    for (let s = -2000; s < PK.sLo - 80; s += 9) for (let u = -700; u <= 700; u += 23) { const p = F.at(s, u); n++; if (PK.dragAt(p.x, p.z, 0) !== 0) outs.push(`s ${s} u ${u}`); }
    ok(`no drag anywhere outside the field: ${n} places over the whole region and the fjord below its edge, at three times`, !outs.length, outs.slice(0, 5).join(' '));
    const speeds = [];
    for (const [name, s, du] of [['outside', PK.sLo - 200, 0], ['lead', 5600, 0], ['pack', 5600, 150]]) {
      const u = PK.leadU(s) + du, p = F.at(s, u), boat = { position: new THREE.Vector3(p.x, 0, p.z), speed: 3, heading: 0 }, st = stubState(23, 300);
      const told = [], sys = IC.installIce({ pkg: P, state: st, boat, player: { mode: 'helm', say: (t) => told.push(t) } });
      for (let i = 0; i < 60; i++) { st.g.time += 1 / 60; sys.update(1 / 60); }
      speeds.push([name, boat.speed, sys.pack.drag, told.filter((t) => /pack ice/.test(t))]); sys.dispose();
    }
    console.log('a boat at 3 m/s, one second on: ' + speeds.map(([n2, v, c]) => `${n2} ${v.toFixed(3)} m/s (ice ${c.toFixed(2)})`).join(', '));
    ok(`told once on coming into the ice ("${speeds[1][3][0] || ''}"), not outside it`, !speeds[0][3].length && speeds[1][3].length === 1 && speeds[2][3].length === 1);
    ok('outside the field her speed is untouched to the last bit; in the lead she loses a little way, in the pack much more', speeds[0][1] === 3 && speeds[1][1] < 2.9 && speeds[1][1] > 1.8 && speeds[2][1] < speeds[1][1] - 0.4);
  }
  { // solid floes: a hit at speed, a stop at 1 knot
    for (const [kn, wantHit] of [[6, true], [1, false]]) {
      const r = rig(tierOf('fjordboat')), st = stubState(23, 300), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
      camera.position.set(m.x, 3, m.z); r.boat.position.set(m.x + 5000, 0, m.z);
      const sys = IC.installIce({ pkg: P, state: st, boat: r.boat, player: r.player, scene, camera });
      await new Promise((res) => setTimeout(res, 50));
      for (let i = 0; i < 2000 && !sys.pack.floes; i++) { frameBudget.begin(); sys.update(0); }
      const big = sys.pack.floes.filter((f) => f.kind === 0 && f.rIn > 8).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0];
      const ob = sys.pack.obstacles({ x: big.x, z: big.z }, 1).find((o) => o.id === `floe-${big.i}` && o.part === 0);
      const T = TIERS[tierOf('fjordboat')], ang = 0.7; r.boat.heading = ang + Math.PI; r.boat.speed = kn / 1.944;
      const reach = ob.r + T.beam * 0.5 - 0.4;
      r.boat.position.set(ob.x + Math.sin(ang) * reach - Math.sin(r.boat.heading) * T.bow * 0.85, 0, ob.z + Math.cos(ang) * reach - Math.cos(r.boat.heading) * T.bow * 0.85);
      const v0 = r.boat.speed; r.dmg.update(0.016, 1); const text = r.said.join(' ');
      if (wantHit) ok(`at ${kn} knots into a pan she takes a hit and the floe's sentence ("${text}")`, r.wear.hull > 1 && /^You hit an ice floe at \d+ knots\. The ice (scuffed the hull|scraped the hull and she is taking a little water)\.$/.test(text) && r.boat.speed < 0);
      else ok(`at ${kn} knot she stops against a pan with no hit (${v0.toFixed(2)} -> ${r.boat.speed.toFixed(2)} m/s)`, !text && r.wear.hull === 0 && r.boat.speed >= 0 && r.boat.speed < v0);
      sys.dispose();
    }
  }
  { // a berg in the pack pushes the floes aside
    const clk2 = IC.createIceClock(ICE, seabed); let tB = null, kB = null;
    for (let t = 20000; t < 200000 && tB === null; t += 600) for (const k of clk2.alive(t)) { const w = clk2.at(k, t); if (w.s > 5600 && w.s < 6500 && w.m > 0.5) { tB = t; kB = k; break; } }
    const day = Math.floor(tB / 1200) + 1, R = mk(60, day, tB - (day - 1) * 1200), w = clk2.at(kB, tB);
    R.camera.position.set(w.x, 3, w.z);
    for (let i = 0; i < 3000 && !(R.sys.pack.floes && R.sys.pack.pushed > 0); i++) { frameBudget.begin(); R.st.g.time += 1 / 60; R.sys.update(1 / 60); }
    const pk2 = R.sys.pack, ob = R.sys.obstacles({ x: w.x, z: w.z }, 200), bc = ob.filter((o) => o.id === `berg-${kB}`), fl = ob.filter((o) => /^floe-/.test(o.id));
    let deep = 0; for (const c of bc) for (const o of fl) deep = Math.max(deep, c.r + o.r - Math.hypot(c.x - o.x, c.z - o.z));
    ok(`a berg in the pack (berg ${kB} at s ${w.s.toFixed(0)}) pushes ${pk2.pushed} floes aside: no solid floe reaches more than 1 m into it (${deep.toFixed(2)} m)`, pk2.pushed > 0 && deep < 1);
    R.sys.dispose();
  }
  A1.sys.dispose();
  ok('dispose() takes the pack out of damage.js and the scene', D.OBSTACLE_SOURCES.size === 0 && !A1.scene.children.length);
}

console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
