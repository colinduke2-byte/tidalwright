// How the cabins are built, in every boat that has one, bare and with every part fitted: no heavier in draw calls than they were, room
// over your head and nothing nearer your eyes than the camera can draw wherever you may stand, everything E uses in sight of where you
// use it, the mast below fuller than the ship's own, and what hangs keeping inside the room however far she heels. No browser.
//   node --import ./tests/zone/on-index.mjs tests/cabin/craft-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three'); await import('../../ocean.js');
const CAB = await import('../../cabins.js'), Y = await import('../../shipyard.js'), KIT = await import('../../cabinkit.js'), { RIG } = await import('../../ship.js');
let fails = 0;
const ok = (c, msg, extra) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}${!c && extra ? ' ' + JSON.stringify(extra) : ''}`); if (!c) fails++; };
const CALLS = { 0: [9, 9], 1: [9, 9], 2: [9, 11], 3: [9, 11], 6: [9, 11], 7: [9, 9], 8: [11, 11], 9: [9, 11], 10: [9, 9], 11: [9, 11], 12: [9, 11], 13: [9, 11] };   // [bare, all fitted] before the cabins were rebuilt
const NEAR = 0.04 * 1.6;   // the near plane's corner is 1.6 times as far off as its middle (a wide picture)
const st = 0.05;
function flood(P) {
  const W = P.walk, zones = W.zones || [{ x0: -W.x, x1: W.x, z0: W.z0, z1: W.z1 }], key = (x, z) => `${Math.round(x / st)},${Math.round(z / st)}`, seen = new Map([[key(0, W.z0), [0, W.z0]]]), q = [[0, W.z0]];
  while (q.length && seen.size < 100000) { const [x, z] = q.pop(); for (let a = 0; a < 8; a++) { const p = CAB.constrainZones({ x: x + st * Math.cos(a * Math.PI / 4), z: z + st * Math.sin(a * Math.PI / 4) }, x, z, zones, P.blocks || []), k = key(p.x, p.z); if (!seen.has(k)) { seen.set(k, [p.x, p.z]); q.push([p.x, p.z]); } } }
  return [...seen.values()];
}
const T = new THREE.Triangle(), c = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
for (let t = 0; t < Y.TIERS.length; t++) {
  if (!CAB.hasCabinFor(t)) continue;
  for (const full of [0, 1]) {
    const up = {}; if (full) for (const k of Y.UP_KEYS) if (Y.partFits(t, k)) up[k] = Y.UPGRADES[k].levels.length;
    const I = CAB.buildInterior(t, up), P = I.plan, name = `${Y.TIERS[t].name.toLowerCase()}${full ? ', all fitted' : ''}`;
    I.group.updateMatrixWorld(true);
    let calls = 0, body = null; I.group.traverse((o) => { if (o.isMesh) { calls++; if (o.name === 'cabin-body') body = o; } });
    ok(calls <= CALLS[t][full], `${name}: ${calls} draw calls, no more than before (${CALLS[t][full]})`);
    // the triangles, as they hang with her upright
    const parts = body.userData.parts || [], partOf = (v) => { let n = '?'; for (const [a2, s2] of parts) if (s2 <= v) n = a2; else break; return n; };
    const g = body.geometry, p = g.attributes.position, k = g.attributes.aDeck, ix = g.index, tris = [], hung = P.hangs.map(() => []);
    for (let i = 0, n = ix ? ix.count : p.count; i < n; i += 3) { const q = [0, 1, 2].map((j) => { const v = ix ? ix.getX(i + j) : i + j; return [p.getX(v), p.getY(v), p.getZ(v), k.getX(v)]; }); q.part = partOf(ix ? ix.getX(i) : i); tris.push(q); const h = Math.floor(q[0][3] / 100 + 0.001); if (h) hung[h - 1].push(...q); }
    ok(P.hangs.length <= KIT.HANGS && hung.every((h) => h.length), `${name}: ${P.hangs.length} things hang, each with something on it`);
    if (P.roam) {
      const eyes = flood(P).map(([x, z]) => [x, P.eyeY(z), z]).filter((e, i) => i % 3 === 0);
      let low = 9, near = 9, lowAt = null, nearAt = null;
      for (const q of tris) {
        a.fromArray(q[0]); b.fromArray(q[1]); d.fromArray(q[2]); T.set(a, b, d);
        const x0 = Math.min(a.x, b.x, d.x), x1 = Math.max(a.x, b.x, d.x), y0 = Math.min(a.y, b.y, d.y), y1 = Math.max(a.y, b.y, d.y), z0 = Math.min(a.z, b.z, d.z), z1 = Math.max(a.z, b.z, d.z);
        for (const e of eyes) {
          if (e[0] < x0 - 0.12 || e[0] > x1 + 0.12 || e[2] < z0 - 0.12 || e[2] > z1 + 0.12 || y1 < e[1] - 0.12 || y0 > e[1] + 0.3) continue;
          c.fromArray(e); T.closestPointToPoint(c, c); const dd = Math.hypot(c.x - e[0], c.y - e[1], c.z - e[2]);
          if (dd < near) { near = dd; nearAt = [q.part, ...e.map((v) => +v.toFixed(2))]; }
          if (c.y > e[1] && Math.hypot(c.x - e[0], c.z - e[2]) < 0.03 && c.y - e[1] < low) { low = c.y - e[1]; lowAt = [q.part, ...e.map((v) => +v.toFixed(2))]; }
        }
      }
      ok(low > 0.05, `${name}: room over your eyes wherever you stand (${low > 8 ? 'over 30 cm' : (low * 100).toFixed(0) + ' cm at the least'})`, lowAt);
      ok(near > NEAR, `${name}: nothing comes so near your eyes that the camera cuts it (${near > 8 ? 'over 12 cm' : (near * 100).toFixed(1) + ' cm'})`, nearAt);
    }
    // the mast below hides the ship's own, whatever its flats
    for (const m of RIG[t].masts || []) if (m.z > P.za + 0.2 && m.z < P.zx - 0.12 && Math.abs(m.z - P.zf) >= 0.1) {
      const y = P.sole + 0.6; let r = 9; for (const q of tris) if (q.some((v) => v[1] < y) && q.some((v) => v[1] > y) && q.part === 'cabin-mast') r = Math.min(r, ...q.map((v) => Math.hypot(v[0], v[2] - m.z)));
      ok(r > Math.min(0.149, 0.088 * m.s), `${name}: the mast at z ${m.z} stands ${(r * 100).toFixed(1)} cm thick about the ship's own`);
    }
    // what hangs, at each end of its swing
    const out = []; P.hangs.forEach((H, i) => { for (const rx of H.lx) for (const rz of H.lz) for (const v of hung[i]) {
      c.set(v[0] - H.x, v[1] - H.y, v[2] - H.z).applyAxisAngle(a.set(1, 0, 0), rx * H.ax).applyAxisAngle(a.set(0, 0, 1), rz * H.az); const z = c.z + H.z, y = c.y + H.y;
      if (z < P.za - 0.02 || z > P.zx + 0.02 || y < P.sole) out.push([i, +z.toFixed(2), +y.toFixed(2)]); } });
    ok(!out.length, `${name}: what hangs keeps inside the room, however far she heels`, out.slice(0, 4));
  }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
