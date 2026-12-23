// Ringwater's own ground and what stands on it (22 December 2026), headless, on the chain's own record.
//   node --import ./tests/zone/on-index.mjs tests/region/coral-ringwater-land-node.mjs
// 1. The places that must not move: the ground under Brightwater (houses, green, stall, shed, jetty) and under the six story stones.
// 2. The ring: its lagoon edge is lobed, not a drawn curve, but as it was off the jetty; every hoa (plan.js) is a channel a wader or a
//    dinghy crosses and a keel boat cannot, well clear of the stones; each motu has its storm ridge over the hollow behind it.
// 3. The footpath (shape().trail()): from both ends of the village's path to the two tips and over to the ocean beach three times, dry,
//    no step over 0.45 m, no slope past the walking limit, no wall or post on it, and painted so that it shows.
// 4. The build: what stands along the path is where the plan says, twice the same, and the near group is under its 250 000 cap.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const shore = await import('../../shore.js');
const { makeToonMaterial } = await import('../../shared.js');
const { mulberry, angDiff } = await import('../../islands/common.js');
const { default: PKG } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const { STORY } = await import('../../regions/coral/story.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const I = PKG.atlas.islands.find((q) => q.kind === 'ringatoll'), S = RA.shape(I), H = S.height, P = S.plan, m = P.motu[0], plan = V.villagePlan(I, H);

// ---- 1. what must not move -------------------------------------------------------------------------------------------------------
{
  const was = [['green', plan.centre, 2.55], ['fire', plan.fire, 3.10], ['oven', plan.oven, 3.42], ['stall', plan.stall, 2.24], ['racks', plan.racks, 3.86], ['meeting', plan.meeting, 3.76], ['shed door', plan.shed.door, 1.23], ['slip', plan.shed.slip, 0.76],
    ['jetty end', plan.jetty.end, -4.99], ['taro', plan.taro, 3.77], ...[3.19, 3.82, 3.56, 3.58, 3.75, -0.81, -0.80, -0.79].map((h, i) => [plan.houses[i].id, plan.houses[i], h])];
  const off = was.filter(([, p, h]) => Math.abs(H(p.x, p.z) - h) > 0.02);
  ok(`the ground under ${was.length} places of Brightwater is what it was before the motu were reshaped`, !off.length, off.map(([n, p, h]) => `${n} ${H(p.x, p.z).toFixed(2)} (${h})`).join(', '));
  const st = [-0.76, -0.90, -0.78, -0.88, -0.89, -0.91], bad = STORY.stones.filter((s, i) => Math.abs(H(s.x, s.z) - st[i]) > 0.02);
  ok('the six story stones stand on the ground they stood on', !bad.length, bad.map((s) => `${s.id} ${H(s.x, s.z).toFixed(2)}`).join(', '));
}

// ---- 2. the ring and the motu ----------------------------------------------------------------------------------------------------
{
  const edge = (th, sd) => { const s = Math.sin(th), c = Math.cos(th), R = P.ringR(c, s), g = {}; S.geo(I.x + s * (R + sd * 5), I.z + c * (R + sd * 5), g); return 5 - g.e - P.flatW(c, s, th); };   // the flat's edge less the planned half width
  let n = 0, v = 0, near = 0;
  for (let k = 0; k < 720; k++) { const th = k / 720 * Math.PI * 2, e = edge(th, -1); if (Math.abs(angDiff(th, m.th)) * P.R0 < 200) near = Math.max(near, Math.abs(e)); else { n++; v += e * e; } }
  ok(`the lagoon's edge strays from its planned curve (${Math.sqrt(v / n).toFixed(1)} m rms), but not within 200 m of the jetty (${near.toFixed(2)} m)`, Math.sqrt(v / n) > 6 && near < 0.05);
  const bad = [];
  for (const h of P.hoa) {
    const th = P.thG + h.a, s = Math.sin(th), c = Math.cos(th), R = P.ringR(c, s), hw = P.flatW(c, s, th); let top = -9;
    for (let q = -hw * 0.8; q <= hw * 0.8; q += 3) { let low = 9; for (let l = -h.hw - 14; l <= h.hw + 14; l += 2) low = Math.min(low, H(I.x + s * (R + q) + c * l, I.z + c * (R + q) - s * l)); top = Math.max(top, low); }
    const stone = Math.min(...STORY.stones.map((q) => Math.hypot(q.x - I.x - s * R, q.z - I.z - c * R)));
    if (top > -1 || top < -1.9 || stone < 60 + h.hw) bad.push(`${h.a}: ${top.toFixed(2)} m, stone ${stone.toFixed(0)} m`);
  }
  ok(`${P.hoa.length} hoa cross the flat, 1 to 1.9 m deep all the way (a keel boat needs 2), clear of the stones`, P.hoa.length >= 8 && !bad.length, bad.join('; '));
  for (const q of P.motu) {
    let better = 0, n2 = 0;
    for (let da = -q.len * 0.55; da <= q.len * 0.55; da += 10) { let ridge = -9, low = 9; for (let ac = 0; ac < q.w * 1.2; ac += 2) { const p = S.toXZ(q, da, ac), h = H(p.x, p.z); if (ac > q.w * 0.35) ridge = Math.max(ridge, h); else if (ac > 6) low = Math.min(low, h); } n2++; if (ridge > low + 0.4) better++; }
    ok(`${q.name}: a storm ridge toward the ocean over the hollow behind it (${better} of ${n2} sections)`, better > n2 * 0.6);
  }
}

// ---- 4. the build (first, as the path is walked on it) -----------------------------------------------------------------------------
const make = () => { const ctx = { makeToonMaterial, THREE, rng: mulberry((I.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null }; return shore.runToEnd(RA.build(I, ctx)); };
const res = make(), again = make(), props = (r) => { let g = null; r.group.traverse((o) => { if (o.name === 'isle-props') g = o.geometry.attributes.position.array; }); return g; };
{
  const a = props(res), b = props(again); let same = a.length === b.length; for (let i = 0; same && i < a.length; i++) if (a[i] !== b[i]) same = false;
  ok('built twice, every prop is in the same place (co-op)', same && res.obstacles.length === again.obstacles.length);
  const t = shore.stats(res.group); res.group.traverse((o) => { if (o.isMesh && /^(brightwater-skin|town-room)/.test(o.name)) t.tris -= o.geometry.attributes.position.count / 3; });   // (Brightwater's close-up surfaces and rooms are drawn only near them and have caps of their own: coral-rooms-node.mjs)
  console.log(`the near group: ${t.tris} triangles, ${t.calls} calls`);
  ok('the near group is under its 250 000 triangles', t.tris < 250000, String(t.tris));
  ok('the well, the log seat, the old outrigger and the hearth stand on dry ground, clear of the village', res.anchors.sights.length === 4 && res.anchors.sights.every((s) => H(s.x, s.z) > 0.7 && Math.hypot(s.x - m.x, s.z - m.z) > 200), res.anchors.sights.map((s) => H(s.x, s.z).toFixed(2)).join(' '));
}

// ---- 3. the footpath ---------------------------------------------------------------------------------------------------------------
{
  const T = S.trail(), lines = [];
  for (const sd of [0, 1]) { const L = []; for (let da = T.ends[sd]; Math.abs(da) < T.half - 2; da += sd ? 0.5 : -0.5) L.push(T.xz(da, T.at(da))); lines.push([sd ? 'to the tip by the knot stone' : 'to the tip by the last stone', L]); }
  for (const c of T.cross) { const L = []; for (let ac = c.from; ac < c.to - 1; ac += 0.5) L.push(T.xz(T.crossDa(c, ac), ac)); lines.push([`over to the ocean beach at ${c.da} m`, L]); }
  const inBox = (b, x, z) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0); return Math.abs(dx * c - dz * s) <= b.hw + 0.25 && Math.abs(dx * s + dz * c) <= b.hd + 0.25; };
  for (const [name, L] of lines) {
    let low = 9, step = 0, slope = 0, hit = '';
    L.forEach((p, i) => {
      const h = H(p.x, p.z); low = Math.min(low, h); slope = Math.max(slope, shore.slopeAt(H, p.x, p.z)); if (i) step = Math.max(step, Math.abs(h - H(L[i - 1].x, L[i - 1].z)));
      const o = res.obstacles.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.r + 0.3) || res.boxes.find((b) => inBox(b, p.x, p.z)); if (o && !hit) hit = `${(i * 0.5).toFixed(0)} m along`;
    });
    ok(`the footpath ${name}: ${(L.length / 2).toFixed(0)} m, dry (lowest ${low.toFixed(2)} m), steps to ${step.toFixed(2)} m, slope to ${slope.toFixed(2)}, nothing standing on it`, low > 0.25 && step < 0.45 && slope < 0.7 && !hit, hit);
  }
  const c = new THREE.Color(), lum = (p) => { S.color(p.x, p.z, H(p.x, p.z), 1, c); return c.r; }; let shows = 0, n = 0;
  for (const da of [-300, -240, -180, 180, 240, 300]) for (let k = 0; k < 40; k += 4) { const a = da + k, on = lum(T.xz(a, T.at(a))), by = lum(T.xz(a, T.at(a) + 5)); n++; if (on > by + 0.08) shows++; }
  ok(`the path is paler than the ground beside it (${shows} of ${n} places)`, shows > n * 0.75);
  let sand = 0, grass = 0, all = 0; for (let s = -80; s <= 80; s += 2) for (let d = 6; d < 30; d += 2) { const p = plan.pt(s, d); if (H(p.x, p.z) < 1.2) continue; S.color(p.x, p.z, H(p.x, p.z), 1, c); all++; if (c.r > c.g * 1.1) sand++; else if (c.g > c.r * 1.25) grass++; }
  ok(`Brightwater's ground is swept sand and islands of grass, not one green (${(100 * sand / all).toFixed(0)}% sand, ${(100 * grass / all).toFixed(0)}% grass)`, sand > all * 0.3 && grass > all * 0.2);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
