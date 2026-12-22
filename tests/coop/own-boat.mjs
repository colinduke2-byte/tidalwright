// A co-op guest's own boat when the session ends (Phase 14, audit C8; coopboat-rules.js, used by crew.js switchMode).
// Node only, no browser:   node --import ./tests/zone/on-index.mjs tests/coop/own-boat.mjs
// The audit's case: the guest stands ashore at (1, -32), its boat lay at (36, -78); the host sails to (3044, 1426) and
// leaves. Before: the guest's boat was left at the host's place, 3.4 km away, unanchored and moving.
import { readFileSync } from 'node:fs';
import { ownBoatRecord, boatAfterSession, OWN_BOAT_NEAR } from '../../coopboat-rules.js';

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fail++; };
const B = (x, z, heading = 0, anchored = false, reef = 0) => ({ position: { x, z }, heading, anchored, reef });

const rec = ownBoatRecord(B(36, -78, 1.2, true, 2), { x: 0, z: 0 }, 'home');
ok('joining keeps where our own boat lay, her heading, anchor and reef', rec.gx === 36 && rec.gz === -78 && rec.heading === 1.2 && rec.anchor === 1 && rec.reef === 2 && rec.region === 'home', rec);

const hostAt = B(3044, 1426, 0.4);
{
  const r = boatAfterSession(rec, { mode: 'walk', dist: 3379, origin: { x: 0, z: 0 }, region: 'home', boat: hostAt });
  ok('the audit\'s case (ashore, the host 3.4 km off): our boat goes back where she lay', r.kind === 'restore' && r.x === 36 && r.z === -78 && r.heading === 1.2 && r.reef === 2, r);
}
{
  const r = boatAfterSession(rec, { mode: 'crew', dist: 2, origin: { x: 0, z: 0 }, region: 'home', boat: hostAt });
  const h = boatAfterSession(rec, { mode: 'helm', dist: 1, origin: { x: 0, z: 0 }, region: 'home', boat: hostAt });
  ok('aboard (on deck or at the helm): she stays under our feet, nothing moves', r.kind === 'stay' && h.kind === 'stay', { r, h });
}
for (const mode of ['swim', 'dive']) {
  const r = boatAfterSession(rec, { mode, dist: 400, origin: { x: 0, z: 0 }, region: 'home', boat: hostAt });
  ok(`in the water (${mode}): she is not taken away, she is stopped and anchored where she is`, r.kind === 'anchor' && r.x === 3044 && r.z === 1426 && r.heading === 0.4, r);
}
{
  const r = boatAfterSession(rec, { mode: 'walk', dist: OWN_BOAT_NEAR - 1, origin: { x: 0, z: 0 }, region: 'home', boat: hostAt });
  const f = boatAfterSession(rec, { mode: 'walk', dist: OWN_BOAT_NEAR + 1, origin: { x: 0, z: 0 }, region: 'home', boat: hostAt });
  ok('on the quay beside her: she stays there at anchor; further off she goes back', r.kind === 'anchor' && f.kind === 'restore', { r, f });
}
{
  const r = boatAfterSession(rec, { mode: 'walk', dist: 900, origin: { x: 8192, z: -4096 }, region: 'coral', boat: B(120, 40, 2) });
  ok('the session ends in another region: she is anchored where she is, not put at home coordinates in the wrong sea', r.kind === 'anchor' && r.x === 120 && r.z === 40, r);
  const s = boatAfterSession(rec, { mode: 'walk', dist: 900, origin: { x: 4096, z: 0 }, region: 'home', boat: B(120, 40, 2) });
  ok('the same region with the origin moved since joining: back to the same place in the new frame', s.kind === 'restore' && s.x === 36 - 4096 && s.z === -78, s);
  const far = ownBoatRecord(B(100, 50, 0, false, 0), { x: 4096, z: 8192 }, 'open');
  ok('a record taken with the origin away from zero is the global place', far.gx === 4196 && far.gz === 8242 && far.anchor === 0);
}
{
  const r = boatAfterSession(null, { mode: 'walk', dist: 900, origin: { x: 0, z: 0 }, region: 'home', boat: hostAt });
  ok('no record: she is anchored where she is', r.kind === 'anchor' && r.x === 3044 && r.reef === 0, r);
  ok('a boat with no place gives no record', ownBoatRecord({ position: { x: NaN, z: 0 } }, null, 'home') === null && ownBoatRecord(null) === null);
}

// crew.js uses them where the session starts and ends
{
  const src = readFileSync(new URL('../../crew.js', import.meta.url), 'utf8');
  ok('crew.js records our boat on joining, before the host\'s boat takes her place', /if \(to === 'guest' && from === 'solo'\) ownBoat = ownBoatRecord\(boat, ORIGIN, worldId\(\)\);/.test(src));
  ok('crew.js puts her back or anchors her when a guest\'s session ends', /if \(wasGuest\) ownBoatBack\(\);/.test(src) && /boat\.speed = 0;/.test(src) && /boat\.restoreRig\(\{ reef: to\.reef, anchor: 1 \}\)/.test(src));
}

console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
