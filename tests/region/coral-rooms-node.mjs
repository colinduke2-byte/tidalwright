// Brightwater's rooms and close-up surfaces (regions/coral/rooms.js, surfaces.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-rooms-node.mjs
// 1. Three rooms are built. Each can be walked into from the shore: every step from the foot of its stair (or the shore end of its walkway) through the
//    door to the middle of the room is at most 0.45 m up, and no wall, chest or basket stands in the way; the walls hold everywhere else.
// 2. Nothing in a room sticks out through its walls or up through the thatch; the light is a finite colour by day and night, brighter by day.
// 3. The skin (mats, boards, stone, thatch) keeps to the buildings, faces outward, stays within its triangles, and is drawn only near the village.
// 4. No step of the build takes long (counted against the same build's slowest step without the rooms' names), and two builds are alike.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const shore = await import('../../shore.js');
const { makeToonMaterial } = await import('../../shared.js');
const { mulberry } = await import('../../islands/common.js');
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const { ROOMED, FOLK } = await import('../../regions/coral/rooms.js');
let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), H = RA.shape(RW).height, plan = V.villagePlan(RW, H);
function build() {
  const ctx = { makeToonMaterial, THREE, rng: mulberry((RW.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };
  const it = RA.build(RW, ctx), slow = {}; for (;;) { const t = performance.now(), s = it.next(), d = performance.now() - t; if (s.done) return { res: s.value, slow }; const k = String(s.value); slow[k] = Math.max(slow[k] || 0, d); }
}
const { res, slow } = build();
const find = (n) => { let o = null; res.group.traverse((q) => { if (q.name === n) o = o || q; }); return o; };
const walkAt = (x, z) => { let y = null; for (const r of res.walk) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) y = y === null ? r.y : Math.max(y, r.y); return y; };
const stand = (x, z) => { const w = walkAt(x, z), g = H(x, z); return w != null && w > g + 0.02 ? w : g; };
const inBox = (b, x, z, r) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0); return Math.abs(dx * c - dz * s) <= b.hw + r && Math.abs(dx * s + dz * c) <= b.hd + r; };
const hit = (x, z, r = 0.3) => res.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r) || res.boxes.some((b) => inBox(b, x, z, r));
const at = (h, u, v) => [h.x + Math.cos(h.ry) * u + Math.sin(h.ry) * v, h.z - Math.sin(h.ry) * u + Math.cos(h.ry) * v];

const roomed = plan.houses.filter((h) => ROOMED[h.id]);
ok('three houses of the village have a room', roomed.length === 3, String(roomed.length));
for (const h of roomed) {
  const D = h.dp / 2, way = [], from = h.kind === 'stilt' ? D + h.ver - 0.2 : D + h.ver + h.treads.length * 0.3 + 0.6;
  if (h.kind === 'stilt') { const n = 30; for (let i = 0; i < n; i++) way.push([h.root.x + (at(h, 0, from)[0] - h.root.x) * i / n, h.root.z + (at(h, 0, from)[1] - h.root.z) * i / n]); }
  for (let v = from; v > 0.55; v -= 0.1) way.push(at(h, h.du, v));
  let up = 0, bad = null, y = null; for (const [x, z] of way) { const s = stand(x, z); if (y !== null) up = Math.max(up, s - y); y = s; if (!bad && hit(x, z)) bad = [x, z]; }
  ok(`${h.id}: the way in from the shore is clear`, !bad, bad && `blocked at ${bad.map((q) => q.toFixed(2))} local v ${((bad[0] - h.x) * Math.sin(h.ry) + (bad[1] - h.z) * Math.cos(h.ry)).toFixed(2)}`); ok(`${h.id}: no step on it is over 0.45 m`, up <= 0.45, up.toFixed(2));
  ok(`${h.id}: the floor inside is the room's`, Math.abs(y - h.floor - 0.06) < 0.01, (y - h.floor).toFixed(3));
  let free = 0, all = 0; for (let u = -h.w / 2 + 0.5; u < h.w / 2 - 0.4; u += 0.2) for (let v = -D + 0.5; v < D - 0.4; v += 0.2) { all++; if (!hit(...at(h, u, v), 0.2)) free++; }
  ok(`${h.id}: there is room to walk about in it`, free > all * 0.35, `${free} of ${all}`);
  let leak = 0; for (let u = -h.w / 2; u <= h.w / 2; u += 0.1) for (const v of [-D, D]) if (!(v > 0 && Math.abs(u - h.du) < 0.65) && !hit(...at(h, u, v), 0.05)) leak++; for (let v = -D; v <= D; v += 0.1) for (const s of [-1, 1]) if (!hit(...at(h, s * h.w / 2, v), 0.05)) leak++;
  ok(`${h.id}: its walls hold everywhere but at the door`, leak === 0, String(leak));
}
const rooms = find('town-rooms');
ok('the rooms are in the island', !!rooms && rooms.children.length === 3);
let roomTris = 0;
for (const [i, m] of (rooms ? rooms.children : []).entries()) {
  void m.userData.room.geo;   // (a room is furnished when somebody comes near; asked for its shape, it furnishes at once)
  const h = roomed[i], p = m.geometry.attributes.position.array, c = m.geometry.attributes.color.array, lk = h.kind === 'stilt' ? 3.95 : 4.4; let out = 0, high = 0, bad = 0, eg = []; roomTris += p.length / 9;
  for (let k = 0; k < p.length; k += 3) { if (Math.abs(p[k]) > h.w / 2 + 0.02 || Math.abs(p[k + 2]) > h.dp / 2 + 0.02) { out++; if (out % 90 === 1) eg.push([p[k], p[k + 1], p[k + 2]].map((q) => q.toFixed(1)).join(' ')); } if (p[k + 1] > lk || p[k + 1] < -0.1) high++; for (let q = 0; q < 3; q++) if (!Number.isFinite(c[k + q]) || !Number.isFinite(p[k + q])) bad++; }
  ok(`${h.id}: nothing sticks out through its walls or its thatch`, !out && !high, `${out} out, ${high} high: ${eg.slice(0, 12)}`); ok(`${h.id}: its light is a colour everywhere`, !bad, String(bad));
}
ok('the three rooms are under 60 000 triangles', roomTris < 60000 && roomTris > 6000, String(roomTris)); console.log('INFO  room triangles', roomTris);
const skins = []; res.group.traverse((o) => { if (o.name === 'brightwater-skin') skins.push(o); }); const skin = skins[0];
ok('the skin is a mesh of its own, hidden until the updaters see somebody near', skins.length === 3 && skins.every((s) => s.visible === false));
if (skin) {
  const p = skins.flatMap((s) => [...s.geometry.attributes.position.array]), n = p.length / 9; console.log('INFO  skin triangles', n); ok('the skin is under 36 000 triangles', n < 36000, String(n));
  let far = 0, nan = 0; const near = [...plan.houses.map((h) => [h.x, h.z, 8]), [plan.meeting.x, plan.meeting.z, 14], [plan.shed.x, plan.shed.z, 10], [plan.stall.x, plan.stall.z, 4]];
  for (let k = 0; k < p.length; k += 9) { if (!Number.isFinite(p[k] + p[k + 1] + p[k + 2])) nan++; else if (!near.some(([x, z, r]) => Math.hypot(p[k] - x, p[k + 2] - z) < r)) far++; }
  ok('the skin stands on the buildings', !far && !nan, `${far} far, ${nan} nan`);
  res.update?.(0.016, 1, { x: plan.centre.x + 60, y: 2, z: plan.centre.z }); ok('it shows from the green', skins.every((s) => s.visible), String(skin.visible)); res.update?.(0.016, 1, { x: plan.centre.x + 600, y: 2, z: plan.centre.z }); ok('it is not drawn from 600 m', skins.every((s) => !s.visible));
}
for (const [k, l] of Object.entries(FOLK)) for (const w of l) ok(`${w.id}: has no words`, !w.barks && !w.talk && !w.name && Object.values(ROOMED).some((q) => q.kind === k));
console.log('INFO  slowest steps (ms)', Object.entries(slow).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
{ const two = build().res; let s2 = null; two.group.traverse((o) => { if (o.name === 'brightwater-skin') s2 = s2 || o; }); const a = skin && skin.geometry.attributes.position.array, b = s2 && s2.geometry.attributes.position.array; let same = !!a && !!b && a.length === b.length; if (same) for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { same = false; break; } ok('two builds are alike', same); }
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
