// Node test (charfolk, Phase 9): folk-acts.js. Who does what, who they are, the poses, the props, the contact shadows,
// oilskins in a storm and lanterns after dark.
//   node --import ./tests/zone/on-index.mjs tests/town/folk-acts.mjs
// Prints PASS / FAIL rows; exits 1 on any FAIL.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const C = await import('../../character.js');
const FA = await import('../../folk-acts.js');
const { FOLK } = await import('../../town.js');
const { SETTLERS } = await import('../../settlers.js');
const { LOOKS } = await import('../../rescues.js');
const { JOBS } = await import('../../people-data.js');

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + info}`); if (!cond) fail++; };

// ---- who does what
const acts = new Set(Object.keys(FA.ACTS));
const badWork = []; for (const id in FA.TOWN_WORK) for (const s in FA.TOWN_WORK[id]) if (!acts.has(FA.TOWN_WORK[id][s])) badWork.push(id + ':' + s);
ok('every townsperson has work at some stop', FOLK.every((d) => FA.TOWN_WORK[d.id] && Object.keys(FA.TOWN_WORK[d.id]).some((s) => d.stops.includes(s) || s === 'tavern')), FOLK.filter((d) => !FA.TOWN_WORK[d.id]).map((d) => d.id).join());
ok('town work names real acts and real stops', !badWork.length && FOLK.every((d) => Object.keys(FA.TOWN_WORK[d.id] ?? {}).every((s) => d.stops.includes(s))), badWork.join());
ok('every villager job has an act', JOBS.every((j) => acts.has(FA.JOB_ACT[j.id])), JOBS.filter((j) => !acts.has(FA.JOB_ACT[j.id])).map((j) => j.id).join());
ok('every settler has an act', SETTLERS.every((s) => acts.has(FA.SETTLER_ACT[s.id])), SETTLERS.filter((s) => !acts.has(FA.SETTLER_ACT[s.id])).map((s) => s.id).join());
ok('S.act names', FA.actName('sit') === 'sit' && FA.actName('talk') === 'talk' && FA.actName('mend') === 'work:mend' && FA.actName(null) === null);

// ---- who they are (A5)
const everyone = [...FOLK.map((d) => d.id), ...Object.keys(LOOKS), ...SETTLERS.map((s) => s.id)];
ok('everybody has a persona', everyone.every((id) => FA.PERSONA[id]), everyone.filter((id) => !FA.PERSONA[id]).join());
const P = Object.values(FA.PERSONA);
ok('heights 0.92..1.06, builds and ages known', P.every((q) => q.height >= 0.92 && q.height <= 1.06 && C.BUILDS[q.build] && ['young', 'adult', 'old'].includes(q.age)));
ok('pieces are props', P.every((q) => q.pieces.every((k) => FA.PROP_KINDS.includes(k))));
const heights = new Set(FOLK.map((d) => FA.PERSONA[d.id].height)), builds = new Set(FOLK.map((d) => FA.PERSONA[d.id].build));
ok('the town has a spread of heights and builds', heights.size >= 8 && builds.size === 3, `${heights.size} heights, ${builds.size} builds`);
// no two townsfolk alike: hair style + hat + top + legs + shirt colour + hair colour
const sig = FOLK.map((d) => { const L = FA.lookOf(d.id, { palette: d.pal, ...d.look }); return [L.hair, L.hat, L.top, L.legs, L.palette.shirt, L.palette.hair].join('|'); });
ok('no two townsfolk look alike', new Set(sig).size === FOLK.length);
const shirts = new Set(FOLK.map((d) => FA.lookOf(d.id, { palette: d.pal, ...d.look }).palette.shirt));
ok('every townsperson has their own shirt colour', shirts.size === FOLK.length, `${shirts.size} of ${FOLK.length}`);
const tam = FA.lookOf('tam', { palette: 'dusk', tint: { hair: '#ffffff' } });
ok('lookOf: tint over a named palette, age and pace', tam.palette.hair === '#ffffff' && tam.palette.shirt === C.PALETTES.dusk.shirt && tam.age === 'old' && tam.pace < 1 && tam.build === 'sturdy');
const rl = FA.rainLook({ palette: 'coral', hair: 'pony' }, 1);
ok('rain look: oilskin and sou\'wester', rl.top === 'jacket' && rl.hat === 'souwester' && rl.hair === 'pony' && rl.palette.skin === C.PALETTES.coral.skin);

// ---- poses and props
const scene = new THREE.Scene(), sys = FA.folkActs(scene);
ok('one system per scene', FA.folkActs(scene) === sys);
const mk = (id, look = {}, S = null) => { const L = FA.lookOf(id, { palette: 'islander', kit: false, ...look }), rig = C.buildCharacter(L), anim = C.createAnimator(rig); scene.add(rig.root); return { rig, anim, S, p: sys.add(rig, anim, { look: L, id, seed: 1, kit: false, S }) }; };
const a = mk('piran');
ok('height comes from the persona', Math.abs(a.rig.root.scale.x - FA.PERSONA.piran.height) < 1e-6 || a.rig.height != null);
ok('no creel on a townsperson', !a.rig.parts?.creel || a.rig.parts.creel.scale.x < 1e-3);
let t = 0;
const run = (q, act, n = 50, o = {}) => { q.p.want = act; for (let i = 0; i < n; i++) { t += 1 / 30; const S = q.S ?? {}; S.mode = 'walk'; S.speed = o.speed ?? 0; q.anim.update(1 / 30, t, S); sys.step(q.p, 1 / 30, t, { gy: 0, dist: 6, ...o }); sys.shadows.onBeforeRender(); } q.rig.root.updateMatrixWorld(true); };
const v = new THREE.Vector3(), fin = (rig) => rig.bones.every((b) => Number.isFinite(b.rotation.x) && Number.isFinite(b.rotation.y) && Number.isFinite(b.position.y));
const bad = [], feet = [];
for (const act of acts) {
  run(a, act);
  if (a.p.act !== act || a.p.w < 0.99 || !fin(a.rig)) bad.push(act);
  const fl = a.rig.LL.foot.getWorldPosition(v).y, fr = a.rig.RL.foot.getWorldPosition(v).y;
  if (FA.ACTS[act].mask === 'full' && (Math.min(fl, fr) < -0.03 || Math.min(fl, fr) > 0.2)) feet.push(`${act} ${fl.toFixed(2)} ${fr.toFixed(2)}`);
  for (const k of FA.ACTS[act].props) if (!a.p.on[k]) bad.push(act + ' no ' + k);
}
ok('every act blends in, stays finite and shows its props', !bad.length, bad.join());
ok('feet stay on the ground in the full-body acts', !feet.length, feet.join('; '));
run(a, 'sit');
const hip = a.rig.pelvis.getWorldPosition(v).y;
ok('sitting: the hips at the bench', hip > FA.TUNE.seatH && hip < FA.TUNE.seatH + 0.2, hip.toFixed(3));
// ---- the town's day (town-day.js): a bowl on the bench, a raised hand, pointing, clapping, cheering: where the hands go
{
  const h = (q, n) => q.getWorldPosition(new THREE.Vector3()), R = () => h(a.rig.hand), Lh = () => h(a.rig.handL), head = () => h(a.rig.head), span = (act, f, n = 60) => { run(a, act, 40); const v = []; for (let i = 0; i < n; i++) { run(a, act, 1); v.push(f()); } return [Math.min(...v), Math.max(...v)]; };
  const wv = span('wave', () => R().y - head().y); ok('wave: the hand is up beside the head', wv[0] > -0.05 && wv[1] < 0.75, wv.map((x) => x.toFixed(2)).join());
  const pt = span('point', () => R().z, 220); ok('point: the arm goes out in front', pt[1] > 0.45, pt.map((x) => x.toFixed(2)).join());
  const cl = span('clap', () => R().distanceTo(Lh())); ok('clap: the hands meet and part', cl[0] < 0.17 && cl[1] - cl[0] > 0.12, cl.map((x) => x.toFixed(2)).join());
  const ch = span('cheer', () => Math.min(R().y, Lh().y) - head().y); ok('cheer: both hands over the head', ch[0] > 0.05, ch.map((x) => x.toFixed(2)).join());
  const ea = span('eat', () => R().distanceTo(head()), 90), bowl = span('eat', () => Lh().y, 5); ok('eat: the spoon hand comes to the mouth and goes back to the bowl', ea[0] < 0.33 && ea[1] > 0.38 && bowl[0] > 0.6 && bowl[1] < 1.15, [...ea, ...bowl].map((x) => x.toFixed(2)).join());
  run(a, null, 40); const y0 = a.rig.head.getWorldDirection(new THREE.Vector3()); a.p.lookY = 0.9; run(a, null, 1); const y1 = a.rig.head.getWorldDirection(new THREE.Vector3());
  const yaw = (d) => Math.atan2(d.x, d.z); ok('a look turns the head to that side, by about as much', Math.abs(yaw(y1) - yaw(y0) - 0.9) < 0.25, (yaw(y1) - yaw(y0)).toFixed(2)); a.p.lookY = 0; run(a, 'sit', 20);
}
run(a, null, 40);
ok('the act blends out', a.p.act === null && a.p.w === 0 && !a.p.on.mug);
let maxTris = 0; for (const k in sys.meshes) maxTris = Math.max(maxTris, sys.meshes[k].tris);
ok('every prop under 600 triangles', maxTris <= 600, String(maxTris));
ok('one instanced mesh per prop kind, shared by everybody', Object.values(sys.meshes).every((K) => K.im.isInstancedMesh && K.im.parent === scene));

// ---- contact shadows: one mesh for everybody; somebody nobody steps any more loses theirs
const b = mk('tam');
a.p.want = 'coil'; b.p.want = 'pipe';
for (let i = 0; i < 5; i++) { t += 1 / 30; for (const q of [a, b]) { q.anim.update(1 / 30, t, { mode: 'walk' }); sys.step(q.p, 1 / 30, t, { gy: 0, dist: 6 }); } sys.shadows.onBeforeRender(); }
const shIdx = (q) => q.p.sh, scaleOf = (i) => { const m = new THREE.Matrix4(); sys.shadows.getMatrixAt(i, m); return m.elements[0]; };
ok('contact shadows: one instanced mesh, one slot each', sys.shadows.isInstancedMesh && shIdx(a) >= 0 && shIdx(b) >= 0 && shIdx(a) !== shIdx(b) && scaleOf(shIdx(a)) > 0.3);
ok('contact shadows: the count covers every slot in use (it stood at 0, and none drew)', sys.shadows.count > Math.max(shIdx(a), shIdx(b)) && sys.shadows.visible && sys.shadows.instanceMatrix.updateRanges.length === 1 && sys.shadows.instanceMatrix.updateRanges[0].count === sys.shadows.count * 16, `${sys.shadows.count}`);
{ const m = new THREE.Matrix4(), q = new THREE.Vector3(); sys.shadows.getMatrixAt(shIdx(b), m); q.setFromMatrixPosition(m); ok('contact shadows: under the feet', Math.hypot(q.x - b.rig.root.position.x, q.z - b.rig.root.position.z) < 1e-6 && q.y > 0 && q.y < 0.06 && Math.abs(m.elements[0] - FA.TUNE.shadowR * b.p.s) < 0.12, q.toArray().join()); }
{ const P = sys.shadows.geometry.attributes.position, v = (i) => new THREE.Vector3().fromBufferAttribute(P, i); let down = 0; for (let i = 0; i < P.count; i += 3) if (v(i + 1).sub(v(i)).cross(v(i + 2).sub(v(i))).y <= 0) down++;
  ok('contact shadows: the disc faces up (wound the other way it was culled, and none was ever seen)', P.count > 0 && !down, `${down} of ${P.count / 3} face down`); }
run(a, 'coil', 3);   // b is not stepped any more (its island unloaded)
ok('contact shadows: they are drawn (the mesh counts every slot in use)', sys.shadows.count > Math.max(shIdx(a), shIdx(b)) && sys.shadows.count <= 64, String(sys.shadows.count));
ok('a person nobody steps loses props and shadow', !b.p.drawn && scaleOf(shIdx(b)) === 0 && b.p.on.pipe === false, `${b.p.drawn} ${scaleOf(shIdx(b))}`);
sys.remove(b.p); scene.remove(b.rig.root);
ok('remove frees the slots', !sys.people.has(b.p));
ok('the old stoop', (() => { const c = mk('agnes'); run(c, null, 40); const s = c.p.stoop; sys.remove(c.p); scene.remove(c.rig.root); return s > 0.9; })());

// ---- the animator's own clips (S.act, S.seat): asked for where it has them, the overlay otherwise
{
  const q = mk('jory', {}, { mode: 'walk', speed: 0, grounded: true });
  run(q, 'mend', 5);
  const nat = FA.animatorActs(q.anim);
  ok('S.act and S.seat for the animator', nat ? q.S.act === 'work:mend' && q.S.seat === FA.TUNE.stoolH : q.S.act === 'work:mend' && q.S.seat === 0, `${nat} ${q.S.act} ${q.S.seat}`);
  run(q, 'write', 5);
  ok('an act the animator has no clip for stays an overlay', nat ? q.S.act === null : q.S.act === 'work:write', String(q.S.act));
  run(q, 'sit', 60);
  const hip = q.rig.pelvis.getWorldPosition(new THREE.Vector3()).y;
  ok('sitting on a bench either way', hip > FA.TUNE.seatH && hip < FA.TUNE.seatH + 0.22, hip.toFixed(3));
  run(q, null, 40); sys.remove(q.p); scene.remove(q.rig.root);
}

// ---- tavern bench seats: paired benches face their table, two seats each, stepped into from the open side
{
  const tx = 5, tz = -3, benches = [{ x: tx, z: tz - 0.82, y: 0 }, { x: tx, z: tz + 0.82, y: 0 }, { x: 40, z: 40, y: 0, platform: true }];
  const folk = [0, 1, 2, 3, 4].map((i) => ({ d: { stops: ['tavern'] }, seed: i, x: 0, z: 0 })), got = folk.map((F) => sys.seat(F, 20, benches, false, 'tavern'));
  ok('four seats at a table, then none', got.slice(0, 4).every(Boolean) && !got[4] && new Set(got.slice(0, 4).map((g) => g.seat)).size === 4);
  ok('seats clear of the table and of each other', got.slice(0, 4).every((g, i) => Math.hypot(g.x - tx, g.z - tz) > 0.8 && got.slice(0, 4).every((h, j) => i === j || Math.hypot(g.x - h.x, g.z - h.z) > 0.6)));
  ok('the way in is from the open side, straight at the table', got.slice(0, 4).every((g) => Math.hypot(g.via.x - tx, g.via.z - tz) > Math.hypot(g.x - tx, g.z - tz) + 0.6 && Math.abs(Math.atan2(g.x - g.via.x, g.z - g.via.z) - g.seat.ry) < 1e-6));
  for (const F of folk) sys.seat(F, 12, benches, false, 'quay');
  const back = sys.seat(folk[4], 20, benches, false, 'tavern'); sys.seat(folk[4], 12, benches, false, 'quay');
  ok('seats are given back by day', !!back);
}

// ---- street lanes: walkers spread across the street, but never onto a waypoint inside a prop
{
  const st = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }], lanes = new Set([0, 1, 2, 3, 4].map((sd) => FA.laneOf(st, 1, sd).z.toFixed(2)));
  ok('five lanes across the street, within 0.7 m', lanes.size === 5 && [...lanes].every((z) => Math.abs(+z) <= 0.7 + 1e-9), [...lanes].join());
  const obs = [{ x: 10, z: 1.0, r: 0.5 }], lane = (sd) => FA.lanes(st, sd, obs, []);
  ok('a lane that would run into a prop keeps to the street', [0, 1, 2, 3, 4].every((sd) => { const q = lane(sd); return q.every((p, i) => p.x === st[i].x && p.z === st[i].z) || q.every((p) => Math.hypot(p.x - 10, p.z - 1) >= 0.5 + FA.TUNE.laneClear - 1e-9 || p.z <= 0); }), JSON.stringify([0, 1, 2, 3, 4].map((sd) => lane(sd)[1].z)));
  ok('and a lane away from the prop is kept', [0, 1, 2, 3, 4].some((sd) => lane(sd)[1].z < -0.3));
}

// ---- weather and light (B10)
globalThis.__tw = { weather: { state: { rain: 0.9, storm: 0.9, kind: 'storm' } } };
const c = mk('elowen');
const shirt0 = c.rig.palette.shirt;
for (let i = 0; i < 3 && !c.p.gear; i++) { run(c, null, 2); await new Promise((r) => setTimeout(r, (FA.TUNE.restyleGap + 0.05) * 1000)); }
run(c, null, 2);
ok('oilskins in a storm', c.p.gear && c.rig.outfit.top === 'jacket' && c.rig.hatKind === 'souwester' && c.rig.palette.shirt !== shirt0, `${c.p.gear} ${c.rig.outfit?.top} ${c.rig.hatKind}`);
globalThis.__tw.weather.state = { rain: 0, storm: 0, kind: 'calm' };
for (let i = 0; i < 3 && c.p.gear; i++) { await new Promise((r) => setTimeout(r, (FA.TUNE.restyleGap + 0.05) * 1000)); run(c, null, 2); }
ok('and out of them when it clears', !c.p.gear && c.rig.palette.shirt === shirt0 && c.rig.outfit.top !== 'jacket');
const night0 = SHARED.night.value; SHARED.night.value = 0.9;
run(c, null, 40, { speed: 1.3 });
ok('a lantern after dark', c.p.layers.lantern > 0.9 && c.p.on.lantern && c.p.on.glow, String(c.p.layers.lantern));
const hand = c.rig.handL.getWorldPosition(new THREE.Vector3()), m = new THREE.Matrix4(); sys.meshes.lantern.im.getMatrixAt(c.p.slots.lantern, m);
ok('the lantern hangs from the left hand, upright', Math.hypot(m.elements[12] - hand.x, m.elements[13] - hand.y, m.elements[14] - hand.z) < 1e-3 && Math.abs(m.elements[5] / c.p.s - 1) < 1e-3);
ok('the lantern hand is up in front of the body', hand.y > 0.75 && hand.y < 1.25, hand.y.toFixed(2));
SHARED.night.value = night0;
run(c, null, 40, { speed: 1.3 });
ok('no lantern by day', c.p.layers.lantern < 0.05 && !c.p.on.lantern);
const st = sys.stats;
ok('draw calls: the shadows plus one per prop kind in use', st.calls <= 1 + Object.keys(sys.meshes).length && st.calls === 1 + Object.values(sys.meshes).filter((K) => K.im.visible).length, JSON.stringify(st));
sys.step(c.p, 1 / 30, t += 1, { gy: 0, dist: FA.TUNE.propR + 5 }); a.p.want = null; sys.step(a.p, 1 / 30, t, { gy: 0, dist: FA.TUNE.propR + 5 }); sys.shadows.onBeforeRender();
ok('nobody near: no draw call at all', !sys.shadows.visible && Object.values(sys.meshes).every((K) => !K.im.visible) && sys.stats.calls === 0, JSON.stringify(sys.stats));
run(c, null, 2); ok('and the shadow is back with the first one near', sys.shadows.visible && scaleOf(c.p.sh) > 0.3 && sys.shadows.count > c.p.sh);
delete globalThis.__tw;

console.log(fail ? `${fail} failed` : 'all passed');
process.exitCode = fail ? 1 : 0;
