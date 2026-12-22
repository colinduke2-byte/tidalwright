// Phase 14 landforms (islandsC), node only:  node --import ./tests/zone/on-index.mjs tests/land/landforms14-node.mjs
// Pins the shape fixes of the island review (docs/BACKLOG.md "Island shapes"): each island keeps the character it was given,
// and the far versions grow about as many trees as the near ones. The places that must not move are checked by
// tests/land/landforms-node.mjs (KEEP), tests/region/*-islands.mjs and the walk probes in tests/land/walk-slope-node.mjs.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

let fails = 0;
const ok = (name, cond, why = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); if (!cond) fails++; };
const maxOver = (H, x0, z0, R, step) => { let best = { y: -1e9 }; for (let x = x0 - R; x <= x0 + R; x += step) for (let z = z0 - R; z <= z0 + R; z += step) { const y = H(x, z); if (y != null && y > best.y) best = { x, z, y }; } return best; };

// --- north: the Skerries (I-09, I-12)
{
  const L = await import('../../regions/north/layout.js'), SK = L.ISLANDS.find((i) => i.kind === 'skerries' || i.id === 'north-skerries');
  const P = L.SKERRIES;
  const ang = P.islets.map((q) => Math.atan2(q.x - SK.x, q.z - SK.z)).sort((a, b) => a - b), gaps = ang.map((v, i) => (i + 1 < ang.length ? ang[i + 1] : ang[0] + 2 * Math.PI) - v);
  const mean = gaps.reduce((t, v) => t + v, 0) / gaps.length, sd = Math.sqrt(gaps.reduce((t, v) => t + (v - mean) ** 2, 0) / gaps.length);
  ok(`Skerries: the rocks lie in clusters, not evenly round a ring (the gaps between them round the ring vary by ${(sd / mean).toFixed(2)} of their mean, at least 0.7; it was 0.33)`, sd / mean >= 0.7);
  ok(`Skerries: at least three rocks have a neighbour within a quarter of a radian round the ring (${gaps.filter((g) => g < 0.25).length}; there were none)`, gaps.filter((g) => g < 0.25).length >= 3);
  ok('Skerries: the seal ledges stay where they were (rock-0, rock-3, rock-6)', [['rock-0', -412, 476], ['rock-3', 524, 150], ['rock-6', -583, -485]].every(([id, x, z]) => { const q = P.islets.find((r) => r.id === id); return q && q.seals && Math.abs(q.x - SK.x - x) < 1 && Math.abs(q.z - SK.z - z) < 1; }));
  ok(`Skerries: awash reefs join some of the rocks (${P.reefs?.length ?? 0})`, (P.reefs?.length ?? 0) >= 1);
  const mod = await import('../../regions/north/islands/skerries.js'), H = mod.shape(SK).height, st = P.stack;
  const top = maxOver(H, st.x, st.z, st.rad * 1.4, 3);
  ok(`Puffin Stack: its top stands ${top.y.toFixed(1)} m, between ${st.top - 6} and ${st.top + 22} (with the needle)`, top.y > st.top - 6 && top.y < st.top + 22);
  // I-12: sheer from the waterline: 6 m in from where the ground meets the sea it is already over 8 m high, all round
  let low = 1e9;
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); let r = st.rad * 1.6; while (r > 5 && (H(st.x + s * r, st.z + c * r) ?? -9) < 0) r -= 0.5;
    const y = H(st.x + s * (r - 6), st.z + c * (r - 6)); if (y != null) low = Math.min(low, y);
  }
  ok(`Puffin Stack: 6 m in from the waterline the ground is over 6 m high on every bearing (lowest ${low.toFixed(1)} m)`, low > 6);
}

// --- coral: Ringwater (I-08) and Shearwater (I-10)
{
  const L = await import('../../regions/coral/layout.js'), { ringPlan, highPlan, GATE } = await import('../../regions/coral/islands/plan.js');  const { shiftOf } = await import('../../places.js'), sh = shiftOf('coral-ringwater');   // (in the package's own metres)
  const RW = L.ISLANDS.find((i) => i.id === 'coral-ringwater'), P = ringPlan(RW);
  let lo = 1e9, hi = 0; for (let k = 0; k < 72; k++) { const th = (k / 72) * Math.PI * 2, R = P.ringR(Math.cos(th), Math.sin(th)); lo = Math.min(lo, R); hi = Math.max(hi, R); }
  ok(`Ringwater: the ring is no circle (radius ${lo.toFixed(0)} to ${hi.toFixed(0)} m, at least 300 m between them)`, hi - lo >= 300);
  ok('Ringwater: the Gate, Manta Rock and the three motu are where they were', Math.abs(P.gate.x - sh.x + 3237.3) < 1 && Math.abs(P.gate.z - sh.z - 350.7) < 1 && Math.abs(P.mantaRock.x - sh.x + 3240.2) < 1 && Math.abs(P.mantaRock.z - sh.z - 300.8) < 1
    && [[-430.7, -1106.6], [-1222.7, 2036.1], [239.5, 585.0]].every(([x, z], i) => Math.abs(P.motu[i].x - sh.x - x) < 1 && Math.abs(P.motu[i].z - sh.z - z) < 1));
  ok(`Ringwater: an islet marks the Gate (${P.gateIslet ? 'r ' + P.gateIslet.r : 'none'}), beyond its flat edge (${GATE.edge} m)`, !!P.gateIslet && Math.hypot(P.gateIslet.x - P.gate.x, P.gateIslet.z - P.gate.z) > GATE.edge);
  const SW = L.ISLANDS.find((i) => i.id === 'coral-shearwater'), HP = highPlan(SW), hm = await import('../../regions/coral/islands/highisle.js'), H = hm.shape(SW).height;
  const top = maxOver(H, SW.x, SW.z, SW.r * 0.6, 4), fine = maxOver(H, top.x, top.z, 6, 0.5);
  ok(`Shearwater: the summit is the layout's ${HP.P} m (${fine.y.toFixed(1)})`, Math.abs(fine.y - HP.P) < 2);
  const off = Math.hypot(fine.x - SW.x, fine.z - SW.z);
  ok(`Shearwater: the summit stands off the middle (${off.toFixed(0)} m, at least 12; it was 4)`, off >= 12);
  // the star is broken: the heights round a ring half way down differ more than a six-fold pattern would
  const rr = HP.Rc0 * 0.5, ring = []; for (let k = 0; k < 120; k++) { const a = (k / 120) * Math.PI * 2; ring.push(H(SW.x + Math.sin(a) * rr, SW.z + Math.cos(a) * rr) ?? 0); }
  let sixfold = 0; for (let k = 0; k < 120; k++) sixfold += Math.abs(ring[k] - ring[(k + 20) % 120]); sixfold /= 120;
  ok(`Shearwater: the slopes are not a six-fold star (mean change a sixth of a turn round: ${sixfold.toFixed(1)} m, at least 6)`, sixfold >= 6);
}

// --- home: Gullhaven (I-15), Stillwater Rock (I-16), Lantern Cays (I-18), the far versions (I-11)
const { ISLANDS, W } = await import('../layout/world-node.mjs');
{
  const I = ISLANDS.find((i) => i.id === 'kelprock'), K = await import('../../islands/kelprock.js'), shp = K.shape(I), Z = K.LAND.zawn;
  const [mx, mz] = shp.zawnAt(2), [hx, hz] = shp.zawnAt(shp.zawnLen);
  ok(`Stillwater Rock: the zawn's mouth is open water (${shp.height(mx, mz).toFixed(1)} m)`, shp.height(mx, mz) < -0.8);
  ok(`Stillwater Rock: the blowhole goes down into the sea (${shp.height(hx, hz).toFixed(1)} m)`, shp.height(hx, hz) < 0);
  const side = Math.max(...[-1, 1].map((sg) => { const a = Z.th + Math.PI / 2; return shp.height(hx + Math.sin(a) * sg * 6, hz + Math.cos(a) * sg * 6); }));
  ok(`Stillwater Rock: rock stands round the blowhole (${side.toFixed(1)} m 6 m to the side)`, side > 2);
}
{
  const I = ISLANDS.find((i) => i.id === 'cays'), C = await import('../../islands/cays.js'), shp = C.shape(I);
  const run = (u, v, du, dv) => { let n = 0; for (let k = 1; k < 200; k++) { const [x, z] = shp.toBar(u + du * k, v + dv * k); if (shp.height(x, z) < 0.3) break; n = k; } return n; };
  const shapeOf = ([u, v]) => { const l = run(u, v, 1, 0) + run(u, v, -1, 0), w = run(u, v, 0, 1) + run(u, v, 0, -1); return { l, w, k: l / Math.max(1, w) }; };
  const cays = [[-250, 6], [-150, -2], [-2, 3], [112, -8], [238, 2]].map(shapeOf), ks = cays.map((c) => c.k);
  ok(`Lantern Cays: the cays differ in shape (length over width ${ks.map((k) => k.toFixed(1)).join(', ')}; the slenderest at least twice the roundest)`, Math.max(...ks) >= 2 * Math.min(...ks));
  ok(`Lantern Cays: one is a long spit (${cays[1].l} by ${cays[1].w} m)`, cays[1].k >= 3.5);
  const [bx, bz] = shp.toBar(C.BIRD_ROCK.u, C.BIRD_ROCK.v);
  ok(`Lantern Cays: the bird rock stands ${shp.height(bx, bz).toFixed(1)} m (2 to 4.5)`, shp.height(bx, bz) > 2 && shp.height(bx, bz) < 4.5);
  const [lx, lz] = shp.toBar((C.LOW_BAR.u0 + C.LOW_BAR.u1) / 2, (C.LOW_BAR.v0 + C.LOW_BAR.v1) / 2 + 4 * Math.sin(1.55)), lb = shp.height(lx, lz);
  ok(`Lantern Cays: the bar between the west cays dries at low water and floods at high (${lb.toFixed(2)} m, between -1.0 and -0.1)`, lb > -1.0 && lb < -0.1);
}
{
  const S = await import('../../shore.js'), THREE = await import('three');
  await import('../../flora.js');
  const { makeToonMaterial } = await import('../../shared.js'), { mulberry } = await import('../../islands/common.js');
  const TREES = /^isle-(windtree|deadtree|gumbo|palm\d)$/;
  for (const [id, lo, hi] of [['cliffs', 0.6, 1.6], ['whalebone', 0.6, 1.6], ['cays', 0.8, 1.25], ['kelprock', 0, 0]]) {
    const I = ISLANDS.find((q) => q.id === id), mod = await import(`../../islands/${I.kind}.js`);
    const ctx = { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } };
    const res = S.runToEnd(mod.build(I, ctx)); let near = 0; res.group.traverse((o) => { if (o.isInstancedMesh && TREES.test(o.name)) near += o.count; });
    const far = mod.buildFar(I, ctx), fg = far.group || far; let ft = 0; fg.traverse((o) => { if ((o.name === 'far-fur' || o.name === 'far-props') && o.userData.trees) ft += o.userData.trees; });
    ok(`${id}: the far version has about as many trees as the near one (far ${ft}, near ${near})`, hi === 0 ? ft === 0 : ft >= lo * near && ft <= hi * near);
    res.dispose?.();
  }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
