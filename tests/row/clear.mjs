// Oars and sweeps clear of the boat: node --import ./tests/zone/on-index.mjs tests/row/clear.mjs [tiers, default every boat that rows]
// Each boat rows in open water; over two full strokes (and while the oars are shipped, step by step, and once stowed) every oar's shaft,
// from the handle to the blade, is sampled every 4 cm and must stay clear of every named part of the boat (ship.js makeBatch
// tags: houses, masts, shrouds, channels, rails ...) by more than the loom's own radius (it thickens with length). The pairs nobody rows lie stowed on deck the whole time and
// are checked there, and after shipping every oar is checked in its stowed place. The stretch of shaft that lies in
// its oarlock and runs out over the side (within 0.7 m of the lock) is not counted against the rail it rests on (cap,
// bulwark, rails, hull, and a small boat's own rowlocks): a loom bears on the rail there.
// Prints the nearest approach per oar station and part, and one line per contact. Exit code 1 on any contact.
// ROWZ=z,z,.. tries other oarlock stations for the (single) tier given, without changing rowing.js.
// ROWUP=voyage fits the voyage gear (parts2.js VOYAGE_PARTS) at its best, ROWUP=all every part that fits her at its best, so deck
// gear is checked against the oars too (by default she rows bare, as before).
import { open } from '../zone/harness.mjs';
const ROWZ = process.env.ROWZ ? process.env.ROWZ.split(',').map(Number) : null;
const ROWUP = process.env.ROWUP || '';
const h = await open('index-yard.html', 'play=1', { width: 480, height: 300 });
// by default every tier in rowing.js ROW_TIERS that ships oars or sweeps (the brigantine and the barque have none: too big to row)
const tiers = process.argv[2] ? process.argv[2].split(',').map(Number)
  : await h.page.evaluate(async () => (await import('./rowing.js')).ROW_TIERS.map((t, i) => (t.pairs > 0 ? i : -1)).filter((i) => i >= 0));
console.log(`tiers ${tiers.join(', ')}`);
let fails = 0;
for (const tier of tiers) {
  const r = await h.page.evaluate(async ([tier, ROWZ, ROWUP]) => {
    const tw = window.__tw, THREE = await import('three'), R = await import('./rowing.js');
    if (ROWZ) R.ROW_TIERS[tier].z = ROWZ;
    const { boat, advance, player, yard, state } = tw;
    tw.freeze = true; tw.noRender = true;
    const up = {};
    if (ROWUP) { const Y = await import('./shipyard.js'), P2 = await import('./parts2.js');
      for (const k of Y.UP_KEYS) if (Y.partFits(tier, k) && (ROWUP === 'all' || P2.VOYAGE_PARTS[k])) up[k] = P2.VOYAGE_PARTS[k] ? P2.VOYAGE_PARTS[k].levels.length : Y.UPGRADES[k].levels.length; }
    yard.preview({ tier, owned: [0, tier], up, look: {}, paid: {}, name: '', cloth: 0 });
    state.g.time = 11 * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 0; boat.speed = 0; advance(0.5);
    if (!tw.rowing.out) tw.rowing.toggle(0);
    tw.keys.clear(); tw.keys.add('KeyW'); advance(4);
    // the boat's named parts in the frame the oars live in (boat.group)
    const grp = boat.group, root = boat.debug.model.root;
    grp.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(grp.matrixWorld).invert(), mrel = new THREE.Matrix4(), v = new THREE.Vector3();
    const parts = {};
    const tris = (mesh, from, to, out) => {
      mrel.multiplyMatrices(inv, mesh.matrixWorld);
      const g = mesh.geometry, P = g.attributes.position, I = g.index, n = I ? I.count : P.count;
      for (let i = Math.floor(from / 3) * 3; i + 2 < Math.min(n, to); i += 3) {
        const t = new Float64Array(9);
        for (let k = 0; k < 3; k++) { const vi = I ? I.getX(i + k) : i + k; if (mesh.isSkinnedMesh) mesh.getVertexPosition(vi, v); else v.fromBufferAttribute(P, vi); v.applyMatrix4(mrel); t[k * 3] = v.x; t[k * 3 + 1] = v.y; t[k * 3 + 2] = v.z; }
        out.push(t);
      }
    };
    root.traverse((m) => {
      if (!m.isMesh || !m.visible || !m.geometry?.attributes?.position) return;
      let vis = true; for (let p = m; p; p = p.parent) if (!p.visible) { vis = false; break; } if (!vis) return;
      const ps = m.userData.parts, n = m.geometry.attributes.position.count;
      if (!ps || !ps.length) return;   // sails, flags and the like are not tagged: they are furled while she rows
      ps.forEach(([name, s], i) => { const e = i + 1 < ps.length ? ps[i + 1][1] : n; tris(m, s, e, (parts[name] ||= [])); });
    });
    // grids of 0.25 m cells per part
    const C = 0.25, grids = {};
    for (const [name, ts] of Object.entries(parts)) {
      const G = new Map();
      ts.forEach((t, i) => {
        const lo = [0, 1, 2].map((k) => Math.floor(Math.min(t[k], t[k + 3], t[k + 6]) / C)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(t[k], t[k + 3], t[k + 6]) / C));
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const key = x + ',' + y + ',' + z; let a = G.get(key); if (!a) G.set(key, (a = [])); a.push(i); }
      });
      grids[name] = G;
    }
    const ptTri = (px, py, pz, t) => {   // point to triangle distance (Ericson 5.1.5)
      const ax = t[0], ay = t[1], az = t[2], abx = t[3] - ax, aby = t[4] - ay, abz = t[5] - az, acx = t[6] - ax, acy = t[7] - ay, acz = t[8] - az;
      const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
      const D = (qx, qy, qz) => Math.hypot(px - qx, py - qy, pz - qz);
      if (d1 <= 0 && d2 <= 0) return D(ax, ay, az);
      const bpx = px - t[3], bpy = py - t[4], bpz = pz - t[5], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) return D(t[3], t[4], t[5]);
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const w = d1 / (d1 - d3); return D(ax + w * abx, ay + w * aby, az + w * abz); }
      const cpx = px - t[6], cpy = py - t[7], cpz = pz - t[8], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
      if (d6 >= 0 && d5 <= d6) return D(t[6], t[7], t[8]);
      const vb = d5 * d2 - d1 * d6;
      if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return D(ax + w * acx, ay + w * acy, az + w * acz); }
      const va = d3 * d6 - d5 * d4;
      if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return D(t[3] + w * (t[6] - t[3]), t[4] + w * (t[7] - t[4]), t[5] + w * (t[8] - t[5])); }
      const dn = 1 / (va + vb + vc), vv = vb * dn, ww = vc * dn;
      return D(ax + abx * vv + acx * ww, ay + aby * vv + acy * ww, az + abz * vv + acz * ww);
    };
    const RAIL = new Set(['cap', 'bulwark', 'rails', 'hull', 'locks']);
    const P = R.ROW_TIERS[tier], nO = P.pairs * 2, D = tw.rowing.debug, near = {}, hits = [];
    const sample = (label) => {
      for (let i = 0; i < nO; i++) {
        const a = D.handles[i], b = D.tips[i], L = a.distanceTo(b), lock = D.locks[i], st = `${i & 1 ? 'starboard' : 'port'} ${(i >> 1) + 1}`;
        const SHAFT = 0.034 * D.oars[i].userData.th, out = D.oars[i].out;   // the loom's own radius; a stowed oar is not in its lock
        for (let s = 0; s <= L; s += 0.04) {
          const px = a.x + (b.x - a.x) * s / L, py = a.y + (b.y - a.y) * s / L, pz = a.z + (b.z - a.z) * s / L;
          const inLock = out && Math.hypot(px - lock.x, py - lock.y, pz - lock.z) < 0.7;
          const cx = Math.floor(px / C), cy = Math.floor(py / C), cz = Math.floor(pz / C);
          for (const [name, G] of Object.entries(grids)) {
            if (inLock && RAIL.has(name)) continue;
            let best = 1e9;
            for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) {
              const arr = G.get(x + ',' + y + ',' + z); if (!arr) continue;
              for (const ti of arr) best = Math.min(best, ptTri(px, py, pz, parts[name][ti]));
            }
            if (best > 0.3) continue;
            const k = `${(i >> 1) + 1} ${name}`; if (!(k in near) || best < near[k]) near[k] = best;
            if (best < SHAFT) hits.push(`${st} oar (station z ${lock.z.toFixed(2)}) ${label}: shaft ${(s).toFixed(2)} m from the handle is ${(best * 100).toFixed(1)} cm from ${name} at (${px.toFixed(2)}, ${py.toFixed(2)}, ${pz.toFixed(2)})`);
          }
        }
      }
    };
    // two full strokes, 24 samples each; then easy (no effort) and half shipped
    const per = P.period;
    for (let k = 0; k < 48; k++) { advance(per / 24); sample(`stroke ${(k % 24) + 1}/24`); }
    tw.keys.clear(); advance(2); sample('resting');
    tw.rowing.toggle(0); for (const dt of [0.2, 0.2, 0.2, 0.2, 0.2, 0.3, 0.5]) { advance(dt); sample('shipping'); }
    advance(3); sample('stowed');
    return { stations: Array.from({ length: P.pairs }, (_, k) => +D.locks[2 * k].z.toFixed(2)), near: Object.fromEntries(Object.entries(near).sort((a, b) => a[1] - b[1]).slice(0, 12).map(([k, d]) => [k, +(d * 100).toFixed(1)])), hits: [...new Set(hits)].slice(0, 30), nHits: hits.length };
  }, [tier, ROWZ, ROWUP]);
  console.log(`tier ${tier} (stations ${r.stations.join(', ')}): nearest approaches, cm: ${JSON.stringify(r.near)}`);
  for (const l of r.hits) console.log('  CONTACT ' + l);
  if (r.nHits) { fails++; console.log(`  FAIL tier ${tier}: ${r.nHits} contact samples`); } else console.log(`  ok   tier ${tier}: every oar clear of the boat`);
}
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
await h.close();
console.log(fails ? `${fails} tier(s) FAILED` : 'all oars clear');
process.exit(fails ? 1 : 0);
