// Tidewright: weather you can see coming. The squalls and storms that weather.js moves over the map, seen from a distance: which
// way each lies, how wide and how high it stands, how black it is, and the lightning inside it. clouds.js paints them on the sky
// (and the water mirrors them) from three slots of uniforms; this file only fills the slots, so it costs no draw call.
//   const Q = createSqualls(cloudUniforms);   Q.update(dt, x, z, T, list, veil)
//     x, z   where you are     T   weather time     veil 0..1: how far the sky here is closed over already (the squalls fade into it)
//     list(out) -> how many: fills out[i] = { id, x, z, r, sigma } with the wet weather about: its middle, its radius (across the
//     line of sight) and how hard it blows at the middle (weather.js reads that from the same field you will feel when it arrives)
//   Q.guest   { id, x, z, r, sigma } or null: one more, that is not in the weather's own field (encounters.js: the squall line that runs down on you);
//             over 0..1 while it is on you: weather.js closes the sky and lets it rain
//   Q.slots   what is being shown (tests)
// Where it stands is a pure function of the weather clock, so two players see the same squall in the same place.
import { CLOUDS } from './clouds.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const SQUALL = {
  from: 0.16, full: 0.5,            // sigma: from here it shows as a dark bank, from here it is black with rain under it (weather.js: rain from 0.27)
  near: [0.55, 1.05],               // in radii from its middle: outside the second it stands clear, inside the first you are in it and it is the sky
  far: [7500, 11000],               // m: fades out over this
  height: [900, 1900],              // m: how high the bank stands, weak .. strong
  spread: 0.62,                     // the share of its radius that is dark
  flash: 0.55,                      // sigma from which there is lightning in it
};

/** How a squall at distance d looks: { k strength 0..1, half (rad), top (sin of the angle) } (pure). */
export function squallLook(d, r, sigma, out = {}) {
  const Q = SQUALL, a = Math.max(d, r * 0.4), H = Q.height[0] + (Q.height[1] - Q.height[0]) * sstep(Q.from, 0.9, sigma);
  out.k = sstep(Q.from, Q.full, sigma) * (1 - sstep(Q.far[0], Q.far[1], d)) * sstep(Q.near[0], Q.near[1], d / r);
  out.half = Math.asin(Math.min(0.92, r * Q.spread / a)); out.top = Math.min(0.62, H / Math.sqrt(H * H + a * a));
  return out;
}
/** The light of the lightning in squall `id` at weather time T, 0..1 (pure): a double flicker now and then. */
export function squallFlash(id, T, sigma) {
  if (sigma < SQUALL.flash) return 0;
  const every = 11 - 5 * sigma, n = Math.floor(T / every), h = Math.sin(n * 57.31 + id * 13.7) * 43758.5453, u = h - Math.floor(h), t = T - (n + 0.8 * u) * every;
  if (t < 0 || t > 0.75) return 0;
  return Math.max(Math.exp(-t * 14), t > 0.18 ? 0.7 * Math.exp(-(t - 0.18) * 9) : 0) * (0.5 + 0.5 * u);
}

export function createSqualls(cu) {
  const N = CLOUDS.cells, slots = Array.from({ length: N }, () => ({ id: -1, k: 0, to: 0, x: 0, z: 1, half: 0.3, top: 0.3, sigma: 0, d: 0 }));
  const cand = Array.from({ length: 24 }, () => ({ id: -1, x: 0, z: 0, r: 1, sigma: 0, size: 0 })), L = {};
  return {
    slots, guest: null,
    update(dt, x, z, T, list, veil = 0) {
      let n = Math.min(cand.length, list(cand)); if (this.guest && n < cand.length) Object.assign(cand[n++], this.guest);
      const clear = 1 - 0.92 * sstep(0.4, 0.95, veil);
      for (const s of slots) { s.to = 0; if (dt >= 1e8) { s.k = 0; s.id = -1; } }   // (a jump in time or place: start afresh, every slot free)
      for (let i = 0; i < n; i++) { const c = cand[i]; squallLook(Math.hypot(c.x - x, c.z - z), c.r, c.sigma, L); c.size = L.k * L.half; }
      for (let q = 0; q < N; q++) {   // the most striking first; one that is showing keeps its slot
        let b = -1; for (let i = 0; i < n; i++) if (cand[i].size > 0.004 && (b < 0 || cand[i].size > cand[b].size)) b = i;
        if (b < 0) break;
        const c = cand[b], size = c.size; c.size = 0;
        let s = null; for (const o of slots) if (o.id === c.id) s = o;
        if (!s) for (const o of slots) if (o.k < 0.02 && o.to === 0) { s = o; s.id = c.id; s.k = 0; break; }
        if (!s || size <= 0) continue;
        const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz) || 1; squallLook(d, c.r, c.sigma, L);
        s.x = dx / d; s.z = dz / d; s.half = L.half; s.top = L.top; s.to = L.k * clear; s.sigma = c.sigma; s.d = d;
      }
      const e = dt >= 1e8 ? 1 : 1 - Math.exp(-dt / 2.5);
      for (let i = 0; i < N; i++) {
        const s = slots[i]; s.k += (s.to - s.k) * e; if (s.k < 0.004 && s.to === 0) { s.k = 0; s.id = -1; }
        cu.uCloudCell.value[i].set(s.x, s.z, Math.max(0.02, s.half), s.k);
        cu.uCloudCellY.value.setComponent(i, Math.max(0.02, s.top)); cu.uCloudCellF.value.setComponent(i, s.k > 0 ? squallFlash(s.id, T, s.sigma) * s.k : 0);
      }
    },
  };
}
