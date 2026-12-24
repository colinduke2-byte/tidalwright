// Tidewright: what the land hides. In a town at the bottom of a combe the hills round it stand before most of their island, of the sea floor and
// of the sea on the far side, and all of that was drawn every frame. This keeps, round the player, how high the ground stands in every direction:
//   SKYLINE.update(o)             once a frame, when the camera has its place: measures the ground a little a frame, anew every few metres
//   SKYLINE.hides(x, z, r, top)   true when a thing within r of (x, z), nowhere above `top`, cannot be seen past the ground
//   SKYLINE.serial                changes when the answers do (a set packed by them packs again); SKYLINE.ok: it has answers now
//   SKYLINE.check(camera)         once more, just before the picture is drawn
//   SKYLINE.watch(fn)             fn() after each update: for whole meshes, shown or hidden just before the frame is drawn
// It says yes only when that is sure: the ground counts as lower than it is (margin), as low as its lowest over the width that is in doubt, and the
// camera may be anywhere within `reach` of the place it was measured from and no higher than `y`. Anywhere else (the free camera, a telescope's
// tower, under water, a fast boat) it says no to everything, from that very frame. Only the ground hides, never a house or a tree: they are not
// asked. A thing whose shadow could be seen where it cannot itself must be asked for with its shadow in r.
//   VIEW { on, x, y, z, lens }    the camera's place, and how much its lens brings near (1: the game's own), for whoever picks a cheaper shape by distance
import { onShift } from './origin.js';
export const LINE = { n: 192, near: 14, far: 620, ratio: 1.11, redo: 4.5, margin: 1.2, slopeK: 0.12, rate: 20000, fast: 7 };
export const VIEW = { on: false, x: 0, y: 0, z: 0, lens: 1 };
const TAU = Math.PI * 2, R = []; for (let d = LINE.near; d < LINE.far; d *= LINE.ratio) R.push(d);
const NR = R.length, NA = LINE.n, SN = Float64Array.from({ length: NA }, (_, i) => Math.sin(i / NA * TAU)), CS = Float64Array.from({ length: NA }, (_, i) => Math.cos(i / NA * TAU));
const LENS0 = Math.tan(19 * Math.PI / 180);

export function createSkyline() {
  const mk = () => ({ h: new Float32Array(NA * NR), up: new Float32Array(NA * NR), x: 0, y: 0, z: 0, reach: 16 });   // two of them: one is asked while the other is measured
  let now = mk(), next = mk(), k = -1, ok = false, serial = 0, on = true, fx = 0, fz = 0, v = 0, first = true, land = false, landN = 0;
  const low = new Float32Array(NA), watchers = [];
  /** From the heights to what is asked: for each direction the steepest line of sight the ground up to ring i closes, from any eye within reach. */
  function close(S) {
    for (let i = 0; i < NR; i++) {
      const s = R[i], step = s * TAU / NA, w = Math.ceil((S.reach + step * 0.5) / step), o = i * NA, m = LINE.margin + step * LINE.slopeK * 2, off = s < S.reach * 1.25 || w * 2 >= NA;
      if (!off) for (let a = 0; a < NA; a++) { let lo = Infinity; for (let j = -w; j <= w; j++) { const h = S.h[o + (a + j + NA) % NA]; if (h < lo) lo = h; } low[a] = lo; }
      for (let a = 0; a < NA; a++) { let t = -1e6; if (!off) { const dh = low[a] - m - S.y; t = dh > 0 ? dh / (s + S.reach) : dh / (s - S.reach); } S.up[o + a] = i ? Math.max(S.up[o - NA + a], t) : t; }
    }
  }
  function measure(heightAt, n) {
    const S = next, end = Math.min(NA * NR, k + n);
    for (; k < end; k++) { const a = k % NA, d = R[(k / NA) | 0], h = heightAt(S.x + SN[a] * d, S.z + CS[a] * d); S.h[k] = Number.isFinite(h) ? h : -1e3; }
    if (k < NA * NR) return;
    close(S); k = -1; [now, next] = [next, now]; ok = true; serial++;
  }
  const lose = () => { k = -1; if (ok) { ok = false; serial++; } };
  const out = (p) => (p.x - now.x) ** 2 + (p.z - now.z) ** 2 > (now.reach - 1) ** 2 || p.y > now.y || p.y < 0, tell = () => { for (let i = 0; i < watchers.length; i++) watchers[i](); };
  const api = {
    get serial() { return serial; }, get ok() { return ok; }, get on() { return on; }, set on(q) { on = !!q; if (!on) lose(); },
    watch(fn) { watchers.push(fn); return () => { const i = watchers.indexOf(fn); if (i >= 0) watchers.splice(i, 1); }; },
    /** o: { camera, focus, dt, heightAt(x, z) (the ground as drawn), islands ([{ x, z, r }]), under (the camera is under water), at once (true: measure it all now, for tests) } */
    update(o) {
      const p = o.camera.position, f = o.focus, dt = o.dt || 0;
      VIEW.on = true; VIEW.x = p.x; VIEW.y = p.y; VIEW.z = p.z; VIEW.lens = LENS0 * o.camera.projectionMatrix.elements[5];
      const dx = f.x - fx, dz = f.z - fz, step = Math.sqrt(dx * dx + dz * dz); fx = f.x; fz = f.z;
      if (first || step > 60) { first = false; v = 0; landN = 0; } else if (dt > 0) v += (step / dt - v) * Math.min(1, dt * 3);
      if (landN-- <= 0) { landN = 20; land = false; const L = o.islands; for (let i = 0; i < L.length && !land; i++) { const q = L[i], r = q.r + 200; land = (q.x - fx) ** 2 + (q.z - fz) ** 2 < r * r; } }
      if (ok && out(p)) lose();
      if (!on || !land || o.under || v > LINE.fast || o.heightAt(p.x, p.z) > p.y + 0.2) lose();   // (the last: the camera stands under the ground, in a cellar or a cave)
      else {
        const arm = Math.sqrt((p.x - fx) ** 2 + (p.z - fz) ** 2), here = (S) => (fx - S.x) ** 2 + (fz - S.z) ** 2 < LINE.redo ** 2 && p.y < S.y && arm < S.reach - 3;
        if (arm < 40) {
          if (k >= 0 && !here(next)) k = -1;
          if (k < 0 && !(ok && here(now))) { k = 0; next.x = fx; next.z = fz; next.reach = Math.max(14, arm + 7); next.y = Math.max((f.y ?? 0) + 2.5 + 0.6 * arm, p.y + 2); }
          if (k >= 0) measure(o.heightAt, o.atOnce ? Infinity : Math.max(60, Math.min(700, (LINE.rate * Math.min(dt, 0.05)) | 0)));
        } else lose();
      }
      tell();
    },
    /** Just before a picture is drawn: a camera that has left the place since update() (a photo, a test's own view) gets everything back. */
    check(camera) { if (ok && out(camera.position)) { lose(); tell(); } },
    hides(x, z, r, top) {
      if (!ok) return false;
      const S = now, dx = x - S.x, dz = z - S.z, d = Math.sqrt(dx * dx + dz * dz), near = d - r - S.reach; if (!(near >= R[1])) return false;
      const dh = top - S.y, t = dh > 0 ? dh / near : dh / (d + r + S.reach), half = Math.asin(Math.min(1, r / d)) / TAU * NA; if (half > NA * 0.2) return false;
      const c = Math.atan2(dx, dz) / TAU * NA, a1 = Math.ceil(c + half); let i = Math.min(NR - 1, Math.floor(Math.log(near / LINE.near) / Math.log(LINE.ratio))); if (R[i] > near) i--;
      for (let a = Math.floor(c - half), o = i * NA; a <= a1; a++) if (!(S.up[o + ((a % NA) + NA) % NA] > t)) return false;
      return true;
    },
  };
  onShift(() => { lose(); first = true; }, 'skyline');
  return api;
}
/** The game's one skyline (index.html view() updates it). */
export const SKYLINE = createSkyline();
