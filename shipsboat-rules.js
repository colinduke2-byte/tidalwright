// The ship's boat's saved place (pure; node-tested by tests/saves/shipsboat-node.mjs). state.g.shipsBoat is
// { out, x, z, h, tier, region, origin: { ix, iz } }: where the ship lies, in the metres local to `origin` (in SHIFT steps) of
// region `region`, the way index.html writeWorld saves the player's boat. origin + local is the global place.
export const STEP = 4096;   // origin.js SHIFT_STEP

const whole = (n) => Number.isInteger(n);
const originOf = (r) => (r && r.origin && whole(r.origin.ix) && whole(r.origin.iz) ? r.origin : { ix: 0, iz: 0 });   // (a v2 or early v3 save has none: the home sea, origin 0)

/** Put the region and origin marks on a record whose x and z are local to the frame (regionId, ORIGIN x and z in metres). */
export function stamp(r, regionId, ox, oz) {
  r.region = regionId; r.origin = { ix: Math.round(ox / STEP), iz: Math.round(oz / STEP) };
  return r;
}

/** Is the record out, and in the region being entered (regionId)? A boat left in another region stays recorded there. */
export const isHere = (r, regionId) => !!(r && r.out && (r.region || 'home') === regionId);

/** The record's x and z in the frame whose origin is (ox, oz) metres: its own local place plus the difference of the frames. */
export function localIn(r, ox, oz) {
  const o = originOf(r);
  return { x: r.x + o.ix * STEP - ox, z: r.z + o.iz * STEP - oz };
}

/** Bring a record that is here into the current frame, in place (a load whose origin is not the saved one). */
export function adopt(r, ox, oz) {
  const p = localIn(r, ox, oz); r.x = p.x; r.z = p.z;
  r.origin = { ix: Math.round(ox / STEP), iz: Math.round(oz / STEP) };
  return r;
}
