// Sitting at a cabin table and resting in the bunk by day, without a browser: every seat (built in, and at the table you set out)
// has room for a body, a clear view over its table, and answers when you walk up and look at it; the bunk answers by day too; the
// words for the way out say "door" only where it is one; the day's rest passes the same gates as the night's sleep and wakes at 18:00.
//   node --import ./tests/zone/on-index.mjs tests/cabin/sit-rest-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three'), { createOcean, createBoat } = await import('../../ocean.js'), { refitBoatModel } = await import('../../ship.js');
const CAB = await import('../../cabins.js'), Y = await import('../../shipyard.js'), OW = await import('../../ownership.js'), DL = await import('../../boatlooks.js'), CR = await import('../../coophome-rules.js');
const { TRAVEL } = await import('../../travel.js'), { readFileSync } = await import('node:fs');
let fails = 0; const ok = (c, msg, extra) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}${extra !== undefined && (!c || process.env.V) ? ' ' + JSON.stringify(extra) : ''}`); if (!c) fails++; };
const scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
const state = { g: { money: 1e6, deck: null, own: null, day: 9, stats: { best: {} } }, on() {}, emit() {}, save() {}, addLoot() { return 'bag'; } };
let rec = Y.cleanYard({ tier: 0, owned: [0], up: { bunk: 1 } }); const yard = { get record() { return rec; }, get shown() { return rec; }, update() {} };
DL.createBoatLooks({ state, boat, yard }); const own = OW.createOwnership({ state, boat, yard, journal: { sets: () => [] } });
const st = 0.05;
function flood(P) {
  const W = P.walk, zones = W.zones || [{ x0: -W.x, x1: W.x, z0: W.z0, z1: W.z1 }], key = (x, z) => `${Math.round(x / st)},${Math.round(z / st)}`, seen = new Map([[key(0, W.z0), [0, W.z0]]]), q = [[0, W.z0]];
  const T = W.zones ? null : W.table;
  while (q.length && seen.size < 60000) { const [x, z] = q.pop(); for (let a = 0; a < 8; a++) { const p = CAB.constrainZones({ x: x + st * Math.cos(a * Math.PI / 4), z: z + st * Math.sin(a * Math.PI / 4) }, x, z, zones, P.blocks || []); if (T && p.x > T.x && p.z > T.z) continue; const k = key(p.x, p.z); if (!seen.has(k)) { seen.set(k, [p.x, p.z]); q.push([p.x, p.z]); } } }
  return [...seen.values()];
}
const has = {};
for (let t = 0; t < Y.TIERS.length; t++) {
  if (!CAB.hasCabinFor(t)) continue; const id = Y.TIERS[t].id;
  for (const [table, bunk] of [[0, 1], [1, 1], [2, 0]]) {
    rec = Y.cleanYard({ tier: t, owned: [0, t], up: bunk ? { bunk: 1 } : {} }); refitBoatModel(model, ocean.look, Y.specOf(rec, 0)); own.giveAll(table ? { table } : {}); yard.update(0, 0);
    const I = CAB.buildInterior(t, rec.up), P = I.plan, name = `${id}${table ? ', table set out' : ''}${bunk ? ', bunk' : ''}`, pts = flood(P); I.group.visible = true; I.group.updateMatrixWorld(true);
    const seats = P.spots.filter((s) => s.seat), meshes = []; I.group.traverse((o) => { if (o.isMesh && !/shaft|glass|glow/i.test(o.name) && o.geometry.attributes.position) { o.material = new THREE.MeshBasicMaterial({ side: 2 }); meshes.push(o); } });
    (has[id] ||= []).push(seats.length);
    const answers = (sp, o) => pts.some(([x, z]) => { const dx = sp.at[0] - x, dz = sp.at[1] - z; return CAB.pickSpot(P, { x, z }, Math.atan2(dx, dz), Math.max(-1.1, Math.min(0.9, Math.atan2(P.eyeY(z) - sp.y, Math.max(0.25, Math.hypot(dx, dz))))), o) === sp; });
    for (const s of seats) {
      const q = s.seat, R = new THREE.Raycaster(), hits = [];
      ok(s.label === 'E sit at the table' && answers(s, { night: false, day: true }) && answers(s, { night: true }), `${name}: ${s.id} answers when you look at it`, { at: s.at, y: s.y, reach: s.reach });
      for (const [dx, dz] of [[0, 0], [0.09, 0], [-0.06, 0], [0, 0.09], [0, -0.09]]) {   // up the back, which leans to the table by a hand
        const o = new THREE.Vector3(q.x + dx, q.y + 0.2, q.z + dz), d = new THREE.Vector3(Math.sin(q.f) * 0.1, q.eye + 0.06 - o.y, Math.cos(q.f) * 0.1); R.far = d.length(); R.set(o, d.normalize());
        for (const h of R.intersectObjects(meshes, false)) hits.push([h.object.name, ...h.point.toArray().map((v) => +v.toFixed(2)), dx, dz]);
      }
      ok(!hits.length, `${name}: ${s.id} has room for a body up to the eyes (${(q.eye - q.y).toFixed(2)} m over the seat, seat ${(q.y - P.sole).toFixed(2)} over the sole)`, hits.slice(0, 4));
      R.set(new THREE.Vector3(q.x, q.y + 0.2, q.z), new THREE.Vector3(0, -1, 0)); R.far = 0.45; const h0 = R.intersectObjects(meshes, false)[0]; ok(h0 && Math.abs(h0.point.y - q.y) < 0.13, `${name}: ${s.id} sits on something`, h0 && [h0.point.y - q.y]);
      const e = new THREE.Vector3(q.x + Math.sin(q.f) * 0.1, q.eye, q.z + Math.cos(q.f) * 0.1); let seen = null; for (let a = 0.35; a < 1.45 && !seen; a += 0.05) { for (const b of [0, 0.35, -0.35]) { R.set(e, new THREE.Vector3(Math.sin(q.f + b) * Math.cos(a), -Math.sin(a), Math.cos(q.f + b) * Math.cos(a))); R.far = 1.4; const h = R.intersectObjects(meshes, false)[0]; if (h && h.point.y > q.y + 0.16 && h.face && Math.abs(h.face.normal.y) > 0.5) seen = h; } }
      ok(!!seen, `${name}: ${s.id} looks down on its table`, seen && [+(q.eye - seen.point.y).toFixed(2), +seen.distance.toFixed(2)]);
    }
    const lost = P.spots.filter((s) => !answers(s, { night: true }) || !answers(s, { night: false, day: true }));
    ok(!lost.length, `${name}: all ${P.spots.length} things still answer, day and night`, lost.map((s) => s.id));
    I.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}
console.log(JSON.stringify(has));
ok(has.catamaran[0] >= 1 && has.barque[0] === 3, 'the catamaran\'s dinette and the barque\'s three benches have seats as built', has);
ok(Object.entries(has).every(([id, n]) => id === 'catamaran' || n[1] > n[0]), 'a table you set out is one you can sit at, wherever it has room (the catamaran\'s is a bedside table)', has);
// ── the words ──
const door = Y.TIERS.map((T, t) => t).filter((t) => CAB.cabinSpec(t)?.wayOut === 'door').map((t) => Y.TIERS[t].id);
ok(JSON.stringify(door) === JSON.stringify(['sloop', 'lugger', 'catamaran']), 'the way out is called a door on these', door);
const src = readFileSync(new URL('../../cabins.js', import.meta.url), 'utf8');
ok(src.includes("'Below deck. WASD to move about, E at the door to go up.'") && src.includes("'Below deck. WASD to move about, E at the ladder to go up.'"), 'both approved lines are there, word for word');
ok(CAB.REST_LABEL === 'E rest until evening' && CR.bunkPrompt(CAB.REST_LABEL, 'host', false) === CAB.REST_LABEL && /Esc/.test(CR.bunkPrompt(CAB.REST_LABEL, 'guest', true)), 'by day the bunk says "E rest until evening", in co-op too');
ok(TRAVEL.sleep.rest === 18, 'a day\'s rest ends at 18:00');
console.log(fails ? `${fails} checks failed` : 'ALL PASS'); process.exit(fails ? 1 : 0);
