// The barque's walk forward below (cabins.js walkForward, constrainZones): from the foot of the ladder you walk through the
// saloon's door into the hold and through the next doorway into the half deck, every step kept in the rooms, through the
// doorways only, and never into the cargo, the chests or the mast. The walk is searched every 5 cm with the same rule the
// player's steps use. Every other cabin keeps its single rectangle. No browser.
//   node --import ./tests/zone/on-index.mjs tests/cabin/walk-fwd-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
await import('../../ocean.js');
const CAB = await import('../../cabins.js');
const Y = await import('../../shipyard.js');
let fails = 0;
const ok = (c, msg, extra) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}${!c && extra ? ' ' + JSON.stringify(extra) : ''}`); if (!c) fails++; };

const T = Y.tierOf('barque');
for (const bunk of [0, 1]) {
  const P = CAB.buildInterior(T, { bunk }).plan, W = P.walk, tag = `barque${bunk ? ' (bunk)' : ''}`;
  ok(Array.isArray(W.zones) && W.zones.length === 5 && P.sole2 > P.sole, `${tag}: five walk zones (saloon, door, hold, doorway, half deck) and the step up`, W.zones);
  ok(W.x >= 1.7, `${tag}: the saloon is about 2 m from the centreline to the settees (walk ${W.x.toFixed(2)} m each side)`);
  // search the walk: 5 cm steps in eight directions, each kept by constrainZones as the player's steps are
  const key = (x, z) => `${Math.round(x * 20)},${Math.round(z * 20)}`, seen = new Map(), q = [[0, W.z0]];
  seen.set(key(0, W.z0), [0, W.z0]);
  const dirs = []; for (let k = 0; k < 8; k++) dirs.push([Math.cos(k * Math.PI / 4) * 0.05, Math.sin(k * Math.PI / 4) * 0.05]);
  while (q.length && seen.size < 200000) {
    const [x, z] = q.pop();
    for (const [dx, dz] of dirs) {
      const p = CAB.constrainZones({ x: x + dx, z: z + dz }, x, z, W.zones, P.blocks), k = key(p.x, p.z);
      if (!seen.has(k)) { seen.set(k, [p.x, p.z]); q.push([p.x, p.z]); }
    }
  }
  const pts = [...seen.values()], zMax = Math.max(...pts.map((p) => p[1]));
  ok(zMax > P.zx - 0.6, `${tag}: you walk forward into the half deck (to z ${zMax.toFixed(2)}, its bulkhead at ${P.zx.toFixed(2)})`);
  const inZone = (x, z) => W.zones.some((w) => x >= w.x0 - 1e-6 && x <= w.x1 + 1e-6 && z >= w.z0 - 1e-6 && z <= w.z1 + 1e-6);
  ok(pts.every(([x, z]) => inZone(x, z)), `${tag}: every place reached is inside a room or a doorway (${pts.length} places)`);
  const inBlock = pts.filter(([x, z]) => P.blocks.some((b) => x > b.x0 + 1e-6 && x < b.x1 - 1e-6 && z > b.z0 + 1e-6 && z < b.z1 - 1e-6));
  ok(inBlock.length === 0, `${tag}: no place reached is inside the cargo, the chests, the open door or the mast`, inBlock.slice(0, 3));
  const through = (zb, d) => pts.filter(([x, z]) => Math.abs(z - zb) < 0.1).every(([x]) => x > d.x0 && x < d.x1);
  ok(through(P.zf, P.door), `${tag}: the saloon's bulkhead is crossed only through its door (${P.door.x0.toFixed(2)} to ${P.door.x1.toFixed(2)})`);
  const part = W.zones[3];
  ok(pts.filter(([, z]) => Math.abs(z - (part.z0 + part.z1) / 2) < 0.1).every(([x]) => x >= part.x0 - 1e-6 && x <= part.x1 + 1e-6), `${tag}: the half deck's bulkhead is crossed only through its doorway`);
  const hold = pts.filter(([, z]) => z > P.zf + 0.5 && z < W.zones[2].z1 - 0.3), wide = Math.max(...hold.map((p) => p[0])) - Math.min(...hold.map((p) => p[0]));
  ok(wide > 5, `${tag}: the hold is open to walk about in (${wide.toFixed(1)} m across)`);
}
// every other cabin: one rectangle, as before
let others = 0;
for (let t = 0; t < Y.TIERS.length; t++) if (t !== T && CAB.hasCabinFor(t)) { const P = CAB.buildInterior(t, {}).plan; if (P.walk.zones || P.sole2 != null) ok(false, `tier ${t}: no walk zones`); others++; }
ok(others > 5, `every other cabin keeps its single walk (${others} cabins)`);
console.log(fails ? `${fails} checks failed` : 'ALL PASS');
process.exit(fails ? 1 : 0);
