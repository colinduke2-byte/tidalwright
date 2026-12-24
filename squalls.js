// Tidewright: weather you can see coming. The squalls and storms that weather.js moves over the map, seen from a distance: where each
// lies, how wide and how high it stands, how hard it rains under it, and the lightning inside it. stormsky.js paints them on the sky and
// ocean.js darkens the sea under the nearest, from a few slots of uniforms; this file only fills the slots, so it costs no draw call.
//   const Q = createSqualls(cloudUniforms);   Q.update(dt, x, z, T, list, veil, drift, cloud)
//     x, z   where you are     T   weather time     veil 0..1: how far the sky here is closed over (the squalls farther off fade into it)
//     list(out) -> how many: fills out[i] = { id, x, z, r, sigma, long, snow } with the wet weather about: its middle, its radius (along
//     its drift; long: how much longer it is across), how hard it blows at the middle (weather.js reads that from the same field you will
//     feel when it arrives), the share of its rain that falls as snow     drift: the way they go (rad)     cloud 0..1: the cloud over you
//   Q.guest   { id, x, z, r, sigma, long, snow } or null: one more, that is not in the weather's own field (encounters.js: the squall line
//             that runs down on you); over 0..1 while it is on you: weather.js closes the sky and lets it rain
//   Q.slots   what is being shown (tests)
// Its cloud reaches as far as the sky closes over in weather.js, and its rain as far as rain falls there, so what you see come over is
// what you get. Where it stands is a pure function of the weather clock, so two players see the same squall in the same place.
import * as THREE from 'three';
import { CLOUDS } from './clouds.js';
import { HAZE } from './horizon.js';
import { softFlash } from './comfort.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const SQUALL = {
  from: 0.16, full: 0.5,            // sigma: from here it shows as a dark bank, from here it is black with rain under it
  rain: 0.30,                       // sigma where its rain begins (weather.js: rain from 0.27, eased over some seconds)
  near: [0.42, 0.72],               // in radii from its middle: outside the second it stands clear, inside the first you are in it and it is the sky
  far: [13500, 17000],              // m: fades out over this
  height: [950, 1900],             // m: how high its tops stand, weak .. strong
  flash: 0.55,                      // sigma from which there is lightning in it
  air: 24000,                       // m: how far off it has gone a good way into the air's own colour
};
/** Where (in radii) a squall of middle severity `sigma` has fallen to severity `s`: the inverse of weather.js's fall-off (pure). */
export function squallReach(sigma, s) {
  const y = 1 - s / Math.max(sigma, 1e-4); if (y <= 0) return 0;
  return 0.35 + 0.65 * (0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, y)) / 3));
}
/** How a squall at distance d looks: { k strength 0..1, R (m, its cloud), Rr (m, its rain), H (m, its tops), half (rad), top (sin of the angle) } (pure). */
export function squallLook(d, r, sigma, out = {}) {
  const Q = SQUALL;
  out.R = r * Math.max(0.42, squallReach(sigma, Q.from)); out.Rr = r * Math.max(0.2, squallReach(sigma, Q.rain)); out.H = Math.min(Q.height[0] + (Q.height[1] - Q.height[0]) * sstep(Q.from, 0.9, sigma), out.R * 1.45);
  out.k = sstep(Q.from, Q.full, sigma) * (1 - sstep(Q.far[0], Q.far[1], d)) * sstep(Q.near[0], Q.near[1], d / r);
  const a = Math.max(d, r * 0.4); out.half = Math.asin(Math.min(0.92, out.R / a)); out.top = out.H / Math.hypot(out.H, Math.max(a - 0.45 * out.R, 100));
  return out;
}
/** The light of the lightning in squall `id` at weather time T, 0..1 (pure): a double flicker now and then. */
export function squallFlash(id, T, sigma) {
  if (sigma < SQUALL.flash) return 0;
  const every = 11 - 5 * sigma, n = Math.floor(T / every), h = Math.sin(n * 57.31 + id * 13.7) * 43758.5453, u = h - Math.floor(h), t = T - (n + 0.8 * u) * every;
  if (t < 0 || t > 0.75) return 0;
  if (softFlash()) return 0.36 * Math.sin(Math.PI * t / 0.75);   // comfort.js: one slow, faint brightening
  return Math.max(Math.exp(-t * 14), t > 0.18 ? 0.7 * Math.exp(-(t - 0.18) * 9) : 0) * (0.5 + 0.5 * u);
}
const FLASH = new THREE.Color('#c8d4f0');

export function createSqualls(cu) {
  const N = CLOUDS.cells, slots = Array.from({ length: N }, () => ({ id: -1, k: 0, to: 0, x: 0, z: 1, px: 0, pz: 0, half: 0.3, top: 0.3, R: 1000, Rr: 700, H: 1500, long: 1, snow: 0, sigma: 0, d: 1e9, flash: 0 }));
  const cand = Array.from({ length: 40 }, () => ({ id: -1, x: 0, z: 0, r: 1, sigma: 0, long: 1, snow: 0, size: 0 })), L = {}, order = slots.slice();
  return {
    slots, guest: null,
    update(dt, x, z, T, list, veil = 0, drift = 0, cloud = veil) {
      let n = Math.min(cand.length, list(cand)); if (this.guest && n < cand.length) Object.assign(cand[n++], this.guest);
      const clear = 1 - 0.92 * sstep(0.4, 0.95, veil), jump = dt >= 1e8;
      for (const s of slots) { s.to = 0; if (jump) { s.k = 0; s.id = -1; } }   // (a jump in time or place: start afresh, every slot free)
      for (let i = 0; i < n; i++) { const c = cand[i]; squallLook(Math.hypot(c.x - x, c.z - z), c.r, c.sigma, L); c.size = L.k * L.half; }
      for (let q = 0; q < N; q++) {   // the most striking first; one that is showing keeps its slot
        let b = -1; for (let i = 0; i < n; i++) if (cand[i].size > 0.004 && (b < 0 || cand[i].size > cand[b].size)) b = i;
        if (b < 0) break;
        const c = cand[b], size = c.size; c.size = 0;
        let s = null; for (const o of slots) if (o.id === c.id) s = o;
        if (!s) for (const o of slots) if (o.k < 0.02 && o.to === 0) { s = o; s.id = c.id; s.k = 0; s.R = 0; break; }
        if (!s || size <= 0) continue;
        const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz) || 1; squallLook(d, c.r, c.sigma, L);
        const e = s.R === 0 || jump ? 1 : 1 - Math.exp(-dt / 6);   // (its severity is read a few times a second: its size follows without a step)
        s.R += (L.R - s.R) * e; s.Rr += (L.Rr - s.Rr) * e; s.H += (L.H - s.H) * e;
        s.px = c.x; s.pz = c.z; s.x = dx / d; s.z = dz / d; s.half = L.half; s.top = L.top; s.long = c.long || 1; s.snow = c.snow || 0; s.sigma = c.sigma; s.d = d;
        s.to = L.k * (d < c.r * 1.25 ? Math.max(clear, 1 - 0.85 * sstep(0.45, 0.9, veil)) : clear);   // the one coming over you stays till its own cloud has closed the sky
      }
      const e = jump ? 1 : 1 - Math.exp(-dt / 2.5), wx = Math.sin(drift), wz = Math.cos(drift);
      for (const s of slots) { s.k += (s.to - s.k) * e; if (s.k < 0.004 && s.to === 0) { s.k = 0; s.id = -1; s.d = 1e9; } s.flash = s.k > 0 ? squallFlash(s.id, T, s.sigma) : 0; }
      for (let i = 1; i < N; i++) for (let j = i; j > 0 && order[j].d < order[j - 1].d; j--) { const o = order[j]; order[j] = order[j - 1]; order[j - 1] = o; }   // nearest first: it stands before the others
      const hz = HAZE.hz.value, sh = cu.uCloudShade.value; let big = null;
      cu.uStormDrift.value.set(wx, wz);
      for (let i = 0; i < N; i++) {
        const s = order[i], u = s.id * 0.618034 + 0.13, h = u - Math.floor(u);
        cu.uCloudCell.value[i].set(s.x, s.z, s.d, s.k); if (s.k <= 0) continue;
        cu.uStormB.value[i].set(s.R, s.H, s.flash * Math.min(1, s.k * 1.5), (s.long > 1.5 || (h > 0.42 && h < 0.72) ? 2 : s.sigma < 0.42 ? 3 : 1) * (Math.floor(h * 97) % 2 ? 1 : -1));
        cu.uStormC.value[i].set(wx * -s.z + wz * s.x, -(wx * s.x + wz * s.z), sstep(0.24, 0.55, s.sigma), s.snow);
        cu.uStormE.value[i].set(s.Rr, s.long, h * 7, 1 - Math.exp(-Math.max(0, s.d - 0.45 * s.R) / SQUALL.air * (0.6 + 0.5 * HAZE.p.value.x)));
        if (!big || s.k * s.half > big.k * big.half * 1.3) big = s;
      }
      // The colour of its rain, for the haze that way (horizon.js twSky): the far sea, the land and the sky's foot all go into it.
      const v = HAZE.stormCol.value, H = HAZE.storm.value, f = big ? big.flash * big.k : 0;
      v.setRGB((sh.r * 0.65 + hz.r * 0.35) * 0.15 + hz.r * 0.05, (sh.g * 0.65 + hz.g * 0.35) * 0.21 + hz.g * 0.065, (sh.b * 0.65 + hz.b * 0.35) * 0.235 + hz.b * 0.07); if (f > 0) v.lerp(FLASH, 0.30 * f);
      if (big) { const w = Math.min(1.45, Math.asin(Math.min(0.99, big.R * big.long * 1.15 / Math.max(big.d, big.R * 1.17)))); H.set(big.x, big.z, Math.cos(w), 0.85 * Math.min(1, big.k * 1.4) * sstep(0.2, 0.5, big.sigma) * Math.exp(-Math.max(0, big.d - big.R) / 16000) * (1 - 0.7 * big.snow)); } else H.w = 0;
      const o = order[0], S = cu.uStormSea.value;   // the sea under the nearest: as you come under it the weather here takes over
      S.set(o.px, o.pz, o.R, o.k > 0 && o.d < 9000 ? Math.min(1, o.k * 1.5) * (1 - sstep(0.15, 0.8, cloud)) : 0); cu.uStormSea2.value.set(wx, wz, o.Rr, o.long);
    },
  };
}
