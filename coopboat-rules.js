// Tidewright: a co-op guest's own boat when the session ends (Phase 14, audit C8). Pure rules, no DOM:
// tests/coop/own-boat.mjs. crew.js uses them in switchMode.
//
// In a session a guest's boat is drawn and moved as the host's boat (crew.js, boat.puppet). When the session ended she was
// left wherever the host's boat had been, unanchored and still moving, even with the guest ashore three kilometres away.
//   ownBoatRecord(...)    taken on joining: where our own boat was (as a global place: local + origin), and how she lay
//   boatAfterSession(...) on leaving: what to do with her
//     'stay'     we are aboard: she is under our feet and we take her helm where she is; nothing moves
//     'restore'  we are ashore and not beside her, in the region we joined in: she goes back where she was before we joined,
//                stopped and at anchor (if the water there is shallow enough to anchor in, as for any boat)
//     'anchor'   anything else (we are swimming or diving, or standing near her, or the region changed, or we have no
//                record): she stays where she is, stopped and at anchor, so she is still there when we reach her

export const OWN_BOAT_NEAR = 150;   // metres: nearer than this we are using her (on the quay beside her, wading out)

/** Our own boat on joining. boat: { position: { x, z }, heading, anchored, reef }; origin: origin.js ORIGIN; region: its id. */
export function ownBoatRecord(boat, origin, region) {
  if (!boat || !boat.position || !Number.isFinite(boat.position.x) || !Number.isFinite(boat.position.z)) return null;
  return { gx: boat.position.x + (origin ? origin.x : 0), gz: boat.position.z + (origin ? origin.z : 0), heading: Number.isFinite(boat.heading) ? boat.heading : 0,
    anchor: boat.anchored ? 1 : 0, reef: Number.isFinite(boat.reef) ? boat.reef : 0, region: region || 'home' };
}

/** rec: ownBoatRecord's (or null); mode: player.mode at the end; dist: metres from the player to the boat now; origin and
 *  region: as they are now. Returns { kind: 'stay' } or { kind: 'restore' | 'anchor', x, z, heading, reef } (x, z local). */
export function boatAfterSession(rec, { mode = 'walk', dist = Infinity, origin = null, region = 'home', boat = null } = {}) {
  if (mode === 'helm' || mode === 'crew') return { kind: 'stay' };
  const here = { kind: 'anchor', x: boat ? boat.position.x : 0, z: boat ? boat.position.z : 0, heading: boat ? boat.heading : 0, reef: rec ? rec.reef : 0 };
  if (!rec || rec.region !== (region || 'home') || mode !== 'walk' || !(dist > OWN_BOAT_NEAR)) return here;
  const x = rec.gx - (origin ? origin.x : 0), z = rec.gz - (origin ? origin.z : 0);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return here;
  return { kind: 'restore', x, z, heading: rec.heading, reef: rec.reef };
}
