// Tidewright: the moving origin (Phase 11, docs/PHASE11.md section 3). Every system works in local metres, as it always
// has; ORIGIN is where local zero sits in the global sea, in float64:
//   global = local + ORIGIN,  local = global - ORIGIN.
// ORIGIN is always a whole multiple of SHIFT_STEP (4096 m), and so are the regions' `at`, so a region's own atlas
// coordinates are local metres once the origin stands on it. The home sea is ORIGIN (0, 0) and never shifts.
//
//   import { ORIGIN, onShift, shift, shiftTo, maybeShift, toGlobal, toLocal, setRegionFrame, REGION_FRAME } from './origin.js';
//   ORIGIN                       { x, z, seq } (seq counts the shifts)
//   onShift(fn)                  fn(dx, dz) after every shift: anything that stores a local position subtracts (dx, dz).
//                                Returns a function that unregisters fn.
//   shift(dx, dz)                move the origin by (dx, dz) (whole multiples of SHIFT_STEP); calls the subscribers
//   shiftTo(x, z)                move it to (x, z) (a region's `at`)
//   maybeShift(fx, fz, open)     the per-frame rule (top of the frame, before weather and boat): on the open sea only, with
//                                the focus more than SHIFT_AT from local zero on an axis, shift by the nearest multiple of
//                                SHIFT_STEP. Returns true when it shifted.
//   REGION_FRAME, setRegionFrame(x, z)   the `at` of the region whose atlas the weather cells use (home: 0, 0); weather.js
//                                reads region-local places as local + ORIGIN - REGION_FRAME.
//   wrapPhase(k, dx, dz)         (k (d . ORIGIN)) mod 2 pi in float64: the phase a wave of number k running along (dx, dz)
//                                has gained at local zero. Exactly 0 at ORIGIN (0, 0).
//   onShift(fn, name)            name: the module, for shiftSubscribers() (tests/region/shift-scene.mjs checks the list)
//   shiftXZ(dx, dz, ...v)        subscriber helpers: v.x -= dx, v.z -= dz on each { x, z } (Vector3 or plain; null skipped);
//   shiftArray(a, dx, dz, stride, n, xOff, zOff)   the same on n items of a flat array (default xyz triples);
//   shiftObjects(dx, dz, ...o)   on the positions of Object3Ds (an array of them is walked); shiftInstances(mesh, dx, dz, n)
//                                on the first n instance matrices of an InstancedMesh (marked for upload).
// Subscribers run in the order they registered. Things hashed by place (cat's-paws, fronts) read global coordinates.
export const SHIFT_STEP = 4096, SHIFT_AT = 6144;
const TAU = Math.PI * 2;

export const ORIGIN = { x: 0, z: 0, seq: 0 };
/** The main loop calls maybeShift only while this is on (index.html, task 2.3). Off by default: the region loader (2.1) turns it on. */
export const AUTO_SHIFT = { on: false };
export const REGION_FRAME = { x: 0, z: 0 };
const subs = [], names = [];

const whole = (v) => Number.isFinite(v) && Math.round(v / SHIFT_STEP) * SHIFT_STEP === v;

export function onShift(fn, name = '') {
  if (typeof fn !== 'function') throw new Error('onShift needs a function.');
  subs.push(fn); names.push(String(name));
  return () => { const i = subs.indexOf(fn); if (i >= 0) { subs.splice(i, 1); names.splice(i, 1); } };
}
/** The names the subscribers gave (in order; '' for none). */
export const shiftSubscribers = () => names.slice();

export function shiftXZ(dx, dz, ...vs) { for (const v of vs) if (v) { v.x -= dx; v.z -= dz; } }
export function shiftArray(a, dx, dz, stride = 3, n = Infinity, xOff = 0, zOff = 2) {
  if (!a) return;
  const m = Math.min(n, Math.floor(a.length / stride));
  for (let i = 0, o = 0; i < m; i++, o += stride) { a[o + xOff] -= dx; a[o + zOff] -= dz; }
}
export function shiftObjects(dx, dz, ...os) {
  for (const o of os) {
    if (!o) continue;
    if (Array.isArray(o)) shiftObjects(dx, dz, ...o);
    else if (o.position) { o.position.x -= dx; o.position.z -= dz; }
  }
}
export function shiftInstances(mesh, dx, dz, n = mesh.count) {
  const a = mesh.instanceMatrix.array, m = Math.min(n, mesh.instanceMatrix.count);
  for (let i = 0; i < m; i++) { a[i * 16 + 12] -= dx; a[i * 16 + 14] -= dz; }
  if (m) mesh.instanceMatrix.needsUpdate = true;
}

export function shift(dx, dz) {
  dx = dx || 0; dz = dz || 0;   // (-0 becomes +0)
  if (!whole(dx) || !whole(dz)) throw new Error(`The origin moves only in whole steps of ${SHIFT_STEP} m, not (${dx}, ${dz}).`);
  if (dx === 0 && dz === 0) return false;
  ORIGIN.x += dx; ORIGIN.z += dz; ORIGIN.seq++;
  for (const fn of subs.slice()) fn(dx, dz);
  return true;
}

export const shiftTo = (x, z) => shift(x - ORIGIN.x, z - ORIGIN.z);

/** The shift the per-frame rule asks for at focus (fx, fz) (local): { dx, dz }, both 0 for none. */
export function shiftFor(fx, fz) {
  const pick = (v) => (Math.abs(v) > SHIFT_AT ? Math.round(v / SHIFT_STEP) * SHIFT_STEP : 0);
  return { dx: pick(fx) || 0, dz: pick(fz) || 0 };
}

export function maybeShift(fx, fz, open) {
  if (!open) return false;
  const { dx, dz } = shiftFor(fx, fz);
  return shift(dx, dz);
}

export const toGlobal = (x, z, out = { x: 0, z: 0 }) => { out.x = x + ORIGIN.x; out.z = z + ORIGIN.z; return out; };
export const toLocal = (x, z, out = { x: 0, z: 0 }) => { out.x = x - ORIGIN.x; out.z = z - ORIGIN.z; return out; };

export function setRegionFrame(x, z) {
  if (!whole(x) || !whole(z)) throw new Error(`A region sits on whole steps of ${SHIFT_STEP} m, not (${x}, ${z}).`);
  REGION_FRAME.x = x; REGION_FRAME.z = z;
}

export function wrapPhase(k, dx, dz) {
  if (ORIGIN.x === 0 && ORIGIN.z === 0) return 0;
  const f = (k * (dx * ORIGIN.x + dz * ORIGIN.z)) % TAU;
  return f < 0 ? f + TAU : f;
}

/** v mod m in [0, m), float64 (the shaders get small offsets instead of huge global coordinates). */
export const wrapMod = (v, m) => { const r = v % m; return r < 0 ? r + m : r || 0; };

// Look-only patterns on the water (noise, textures, ripples) keep their home look bit for bit and still do not move when
// the origin does: each one is read at local p plus an offset the CPU works out from the origin in float64 (exactly 0 at
// home), wrapped into one period of the pattern. A noise lattice has no period of its own, so it is read on a lattice that
// wraps every nzPeriod(s) cells, centred on 0 so that across the home sea (NZ_REACH m either way) the wrap does nothing.
export const NZ_REACH = 16384;
/** The lattice period (whole, even) for a noise read at frequency s cells per metre. */
export const nzPeriod = (s) => (s ? 2 * Math.ceil(Math.abs(s) * NZ_REACH) : 2);
/** v wrapped into [-P/2, P/2), float64; 0 stays +0. */
export const nzWrap = (v, P) => { const r = v - P * Math.floor((v + P / 2) / P); return r || 0; };
