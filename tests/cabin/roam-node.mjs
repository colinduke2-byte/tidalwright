// Moving about below, in every cabin you can walk in: from the foot of the ladder you reach every room there is a doorway to and
// never stand in the furniture; every thing E uses can be used by walking up to it and looking at it; the furniture you set out
// yourself (ownership.js: the table, the chart table) leaves the way through open; your eyes stay under the deckhead. No browser.
//   node --import ./tests/zone/on-index.mjs tests/cabin/roam-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
await import('../../ocean.js');
const CAB = await import('../../cabins.js'), Y = await import('../../shipyard.js'), OW = await import('../../ownership.js');
let fails = 0;
const ok = (c, msg, extra) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}${!c && extra ? ' ' + JSON.stringify(extra) : ''}`); if (!c) fails++; };
const st = 0.05, inside = (b, x, z, e = 1e-6) => x > b.x0 + e && x < b.x1 - e && z > b.z0 + e && z < b.z1 - e;
function flood(P) {
  const W = P.walk, zones = W.zones || [{ x0: -W.x, x1: W.x, z0: W.z0, z1: W.z1 }], key = (x, z) => `${Math.round(x / st)},${Math.round(z / st)}`, seen = new Map([[key(0, W.z0), [0, W.z0]]]), q = [[0, W.z0]];
  while (q.length && seen.size < 100000) { const [x, z] = q.pop(); for (let a = 0; a < 8; a++) { const p = CAB.constrainZones({ x: x + st * Math.cos(a * Math.PI / 4), z: z + st * Math.sin(a * Math.PI / 4) }, x, z, zones, P.blocks || []), k = key(p.x, p.z); if (!seen.has(k)) { seen.set(k, [p.x, p.z]); q.push([p.x, p.z]); } } }
  return [...seen.values()];
}
let n = 0;
for (let t = 0; t < Y.TIERS.length; t++) {
  if (!CAB.hasCabinFor(t)) continue;
  for (const setOut of [0, 1]) for (const bunk of [0, 1]) {
    const P = CAB.buildInterior(t, { bunk, livewell: 1, icebox: 1 }).plan;
    if (setOut) { const S = CAB.cabinSpec(t); OW.planCabin(P, { S }, { table: 1, chart: S.sit ? 0 : 1 }, null); }
    const name = `${Y.TIERS[t].name.toLowerCase()}${bunk ? ', bunk' : ''}${setOut ? ', table and chart table set out' : ''}`;
    if (!P.roam) { ok(P.sit, `${name}: a cabin you only sit in`); continue; }
    n++;
    const pts = flood(P), W = P.walk, reach = Math.max(...pts.map((p) => p[1])), rooms = W.zones ? W.zones.filter((z) => !(P.doors || []).some((d) => z.z0 < d.z && z.z1 > d.z && z.x1 - z.x0 < 1)) : [W];
    ok(rooms.every((z) => pts.some(([x, zz]) => x >= (z.x0 ?? -W.x) - 1e-6 && x <= (z.x1 ?? W.x) + 1e-6 && zz >= z.z0 - 1e-6 && zz <= z.z1 + 1e-6)), `${name}: every room is reached (to z ${reach.toFixed(2)}, ${pts.length} places)`);
    ok(!P.doors || reach > P.doors[P.doors.length - 1].z + 0.5, `${name}: you walk through ${(P.doors || []).length} doorway(s)`);
    ok(!(P.blocks || []).some((b) => pts.some(([x, z]) => inside(b, x, z))), `${name}: never in the furniture`);
    ok(pts.every(([, z]) => P.eyeY(z) > P.sole + 0.55), `${name}: your eyes stay above your knees`);
    const lost = P.spots.filter((sp) => !pts.some(([x, z]) => { const dx = sp.at[0] - x, dz = sp.at[1] - z; return CAB.pickSpot(P, { x, z }, Math.atan2(dx, dz), Math.max(-1.1, Math.min(0.9, Math.atan2(P.eyeY(z) - sp.y, Math.max(0.25, Math.hypot(dx, dz))))), { night: true }) === sp; }));
    ok(!lost.length, `${name}: all ${P.spots.length} things E uses answer when you walk up and look at them`, lost.map((s) => s.id));
    if (!setOut) {   // and from the place each names for itself (where the browser test stands: x, z), as far as the furniture lets you stand there
      const Z = W.zones || [{ x0: -W.x, x1: W.x, z0: W.z0, z1: W.z1 }];
      const mute = P.spots.filter((sp) => { if (sp.x == null || sp.id === 'fit-look' || (sp.id === 'hold')) return false; const p = CAB.constrainZones({ x: sp.x, z: sp.z }, 0, W.z0, Z, P.blocks || []), dx = sp.at[0] - p.x, dz = sp.at[1] - p.z;
        const got = CAB.pickSpot(P, p, Math.atan2(dx, dz), Math.max(-1.1, Math.min(0.9, Math.atan2(P.eyeY(p.z) - sp.y, Math.max(0.25, Math.hypot(dx, dz))))), { night: sp.id === 'bunk' }); return !got || got.id !== sp.id; });
      ok(!mute.length, `${name}: each answers from its own place`, mute.map((s) => s.id));
    }
  }
}
ok(n >= 40, `(${n} cabins as fitted)`);
console.log(fails ? `${fails} checks failed` : 'ALL PASS');
process.exit(fails ? 1 : 0);
