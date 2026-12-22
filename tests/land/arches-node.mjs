// Gullhaven's two sea arches without a browser: what is drawn against what is hit and against the clear opening the boats need
// (tests/isle4/arches.mjs drives every boat through them in the game; this holds the rock to the same numbers).
//   node --import ./tests/reef/register.mjs tests/land/arches-node.mjs
import * as THREE from 'three';
import * as S from '../../shore.js';
import '../../flora.js';
import { ISLANDS } from '../../atlas.js';
import { makeToonMaterial } from '../../shared.js';
import { mulberry } from '../../islands/common.js';
import { TIERS } from '../../shipyard.js';
import { archClear } from '../../islands-extra/gullhaven.js';
import * as M from '../../islands/cliffs.js';
const I = ISLANDS.find((i) => i.id === 'cliffs'), sh = M.shape(I), ctx = { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } };
const near = S.runToEnd(M.build(I, ctx)), f = M.buildFar(I, ctx), far = f.group || f, H = (x, z) => sh.height(x, z) ?? -40;
let bad = 0; const say = (ok, t) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${t}`); if (!ok) bad++; };
const mixN = (a, b, t) => a + (b - a) * t, find = (root, name) => { let m = null; root.traverse((o) => { if (o.name === name) m = o; }); return m; };
const farM = find(far, 'far-arches'), farLand = farM.userData.land?.from ?? farM.geometry.attributes.position.count;
const outline = (A, g, n0, n1) => {   // the highest drawn point over each metre of the span, and the widest at each height
  const p = g.attributes.position, top = new Float32Array(80).fill(-99), wide = new Float32Array(40).fill(0); let into = 0, reach = 0, low = 0;
  for (let t = n0; t < n1; t += 3) {
    const P = [0, 1, 2].map((k) => { const x = p.getX(t + k) - A.x, z = p.getZ(t + k) - A.z; return [x * A.rx + z * A.rz, p.getY(t + k), x * A.tx + z * A.tz]; }); if (Math.abs(P[0][0]) > 60 || Math.abs(P[0][2]) > 60) continue;
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12 - i; j++) {
      const a = i / 12, b = j / 12, c = 1 - a - b, u = P[0][0] * a + P[1][0] * b + P[2][0] * c, y = P[0][1] * a + P[1][1] * b + P[2][1] * c, s = P[0][2] * a + P[1][2] * b + P[2][2] * c;
      if (y > -1.2) { into = Math.max(into, archClear(A, u) - y > 0 ? Math.min(A.W - Math.abs(u), archClear(A, u) - y) : 0); if (y < 2.6) reach = Math.max(reach, Math.hypot(Math.abs(u) - A.W - A.pr, s) - A.pr); }
      else if (Math.abs(u) < A.W) low = Math.max(low, y - H(A.x + A.rx * u + A.tx * s, A.z + A.rz * u + A.tz * s));
      const q = Math.floor(u) + 40; if (q >= 0 && q < 80) top[q] = Math.max(top[q], y); if (y > 0 && y < 40) wide[y | 0] = Math.max(wide[y | 0], Math.abs(u));
    }
  }
  return { top, wide, into, reach, low };
};
for (const A of sh.gull.arches) {
  const m = find(near.group, 'isx-arch-' + A.id), g = m.geometry, N = outline(A, g, 0, g.attributes.position.count), F = outline(A, farM.geometry, 0, farLand);
  say(N.into < 0.02 && F.into < 0.35, `${A.id}: no drawn rock in the clear opening (near ${N.into.toFixed(3)} m in, far ${F.into.toFixed(2)})`);
  say(N.reach <= 1.5, `${A.id}: at the waterline the rock stands at most ${N.reach.toFixed(2)} m outside the pillar a boat meets (1.5 allowed)`);
  say(N.low < 1.2, `${A.id}: under the opening nothing rises more than ${N.low.toFixed(2)} m from the sea bed`);
  let dt = 0, dw = 0, k = 0; for (let i = 14; i < 66; i++) if (N.top[i] > 0) { dt += Math.abs(N.top[i] - F.top[i]); k++; } for (let y = 3; y < 33; y++) dw = Math.max(dw, Math.abs(N.wide[y] - F.wide[y]));
  say(dt / k < 0.8 && dw < 1.6, `${A.id}: the far arch keeps the near one's outline (top ${(dt / k).toFixed(2)} m off on average, sides at most ${dw.toFixed(2)})`);
  const mc = [[0, 0, 0], [0, 0, 0]], nn = [0, 0], va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();   // the mean colour of the rock, by area
  [[g, g.attributes.position.count, 0], [farM.geometry, farLand, 1]].forEach(([G, n, w]) => { const p = G.attributes.position, c = G.attributes.color; for (let i = 0; i < n; i += 3) if (p.getY(i) > 3 && p.getY(i) < 33 && Math.hypot(p.getX(i) - A.x, p.getZ(i) - A.z) < 45) { va.fromBufferAttribute(p, i); vb.fromBufferAttribute(p, i + 1).sub(va); vc.fromBufferAttribute(p, i + 2).sub(va); const q = vb.cross(vc).length() / 3; nn[w] += q * 3; for (let k = 0; k < 3; k++) { mc[w][0] += c.getX(i + k) * q; mc[w][1] += c.getY(i + k) * q; mc[w][2] += c.getZ(i + k) * q; } } });
  const d = Math.max(...[0, 1, 2].map((q) => Math.abs(mc[0][q] / nn[0] - mc[1][q] / nn[1]))); say(d < 0.08, `${A.id}: and its colour (near ${(mc[0][1] / nn[0]).toFixed(2)}, far ${(mc[1][1] / nn[1]).toFixed(2)} in linear light)`);
  for (const T of TIERS) {   // the tallest mast through the drawn arch, heeled as in tests/isle4/arches.mjs
    const heel = (T.stats.heel + 4) * Math.PI / 180, off = T.mastH * Math.sin(heel), h = T.mastH * Math.cos(heel) + 0.5; if (T.mastH + 0.5 > A.spring + A.rise || T.mastH < Math.max(...TIERS.map((q) => q.mastH).filter((q) => q + 0.5 < A.spring + A.rise))) continue;   // (a barque's mast is taller than the arches: she goes round)
    say(h < archClear(A, off) && h < Math.min(...[-2, -1, 0, 1, 2].map((u) => { let lo = 99; const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) - A.x, z = p.getZ(i) - A.z, uu = x * A.rx + z * A.rz; if (Math.abs(uu - off - u) < 1.5 && p.getY(i) > 5) lo = Math.min(lo, p.getY(i)); } return lo; })), `${A.id}: ${T.id}'s mast (${T.mastH} m, heeled ${(T.stats.heel + 4)} degrees) clears the drawn rock`);
  }
  console.log(`     ${A.id}: ${g.attributes.position.count / 3} triangles near`);
}
// the tide-gate buttress: what is drawn stands within a hand's breadth or two of what is hit, and the mouth stays open
{
  const G = await import('../../islands-extra/gullhaven.js'), root = new THREE.Group(), st = { g: { found: {} }, addInteractable() {}, save() {}, on() {} };
  const T = G.createGullhaven({ world: { field: { shapes: [{ I, shape: sh }] }, groundAt: H }, state: st, player: null, ui: { toast() {} }, root }); T.buildNow();
  const g = root.children[0].children[0].geometry, p = g.attributes.position, used = new Set(g.index.array), C = T.C, q = {}; let out = 0, high = 0, block = 0;
  for (const i of used) {   // out: how far a drawn point stands off the solid (found by pushing a small ball)
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y < -1 || y > 13.5 || H(x, z) > y - 0.3) continue; let d = 0; for (; d < 2 && !T.solidAt(x, y, z) && d < 2; d += 0.1) { const f = Math.atan2(x - C.body.x, z - C.body.z); if (T.solidAt(x - Math.sin(f) * d, y, z - Math.cos(f) * d)) break; } if (y < 4) out = Math.max(out, d); else high = Math.max(high, d);
  }
  for (let s = 0; s <= 1.0001; s += 0.05) for (const [a, b] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7]]) { q.x = mixN(C.mouthIn.x, C.mouthOut.x, s) + C.tx * a; q.z = mixN(C.mouthIn.z, C.mouthOut.z, s) + C.tz * a; q.y = C.mouthIn.y + b; if (T.solidAt(q.x, q.y, q.z)) block++; }
  const ray = new THREE.Raycaster(new THREE.Vector3(C.mouthOut.x, C.mouthOut.y, C.mouthOut.z), new THREE.Vector3(C.mouthIn.x - C.mouthOut.x, 0, C.mouthIn.z - C.mouthOut.z).normalize(), 0, 15.4); const hit = ray.intersectObject(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
  say(out < 0.9 && high < 1.6, `buttress: drawn rock stands at most ${out.toFixed(1)} m off the rock a swimmer meets, ${high.toFixed(1)} m on the ledges high up`); say(!block && !hit.length, `buttress: the mouth is open, drawn and solid`); console.log(`     buttress ${g.index.count / 3} triangles`);
}
console.log(`     far arches ${farLand / 3} triangles with the buttress's stand-in`);
console.log(bad ? `FAIL (${bad})` : 'PASS'); process.exit(bad ? 1 : 0);
