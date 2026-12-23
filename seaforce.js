// Tidewright: what the sea does to things in it, besides lifting them. Asked for by place and time, in local metres:
//   ocean.force.shelterAt(x, z)            0 dead calm .. 1 open sea (a harbour, a lee)
//   ocean.force.depthAt(x, z)              m of water as the waves know it (at most 60; 60 far from land; to about 12 m of ground)
//   ocean.force.surfAt(x, z, t, out)       { k, x, z }: k 0..1 how hard the swell is breaking here now; x, z the way it runs (unit)
//   ocean.force.currentAt(x, z, t, out)    { x, z } m/s: the rush of a breaking wave and the draw back after it, and a gentle
//                                          stream along the coasts that turns with the clock. Exactly 0 in open water.
//   ocean.force.wakeAt(x, z, t, except)    m: the height of the waves other boats leave behind them (except: the asker's own object)
//   ocean.feelAt(x, z, t, except)          heightAt + wakeAt: what a floating thing rides
//   ocean.force.ownWake(...)               the wake she laid herself, where she meets it again (createTrack below)
// A moving boat's wake lies along the way she came, as it is drawn (ocean.js LONG_WAKE: the same samples, the same age and width): two
// ridges along the edges of the wedge, a trough between, broken water down the middle. Too low to be drawn as displaced water. A boat
// that has not moved since she came into view has the plain wedge of diverging waves astern (wakeWave).
// Look only code never needs this; it reads the wave field (wavefield.js) and keeps no state but the player's own boat's pose.
import { TIDE_SEA } from './sealevel.js';
const G = 9.81, TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const FORCE = {
  rush: 1.9, back: 0.55,      // m/s: the most a breaking wave carries a swimmer in, and draws back out
  stream: 0.28,               // m/s: the coastal stream at its strongest with the tide switched off (tidestream.js has the real one); 0: no stream at all
  streamDepth: [1.5, 4, 14, 26],   // m of water where it starts, is full, starts to fade, is gone
  period: 621,                // s of play from low water to low water (tides.js 12.42 game hours of 50 s): only used where no tide is handed over (F.tide)
  shoal: 0.8, shoalDepth: [2.2, 7],   // how far a fair-weather swell over a shoal counts as a seaway for a boat (0..1), and the m of water where it is full, and gone (ocean.js)
  wake: 0.017, wakeMax: 0.3, wakeReach: 95,   // m of wake wave per m/s (for a 7 m hull), the most, and how far astern it is felt
  own: 0.036, ownMax: 0.42,   // the same two for the wake along a boat's track: what is drawn as two swells and churned water
};
const CA = Math.cos(35.26 * Math.PI / 180), SA = Math.sin(35.26 * Math.PI / 180), TAN = Math.tan(19.47 * Math.PI / 180);
/** Height (m) of a boat's wake waves at d m astern of her bow and w m out from her track. v: her speed (m/s), len: her length (m). */
export function wakeWave(d, w, v, len) {
  if (d < 3 || d > FORCE.wakeReach || v < 0.8) return 0;
  const lim = d * TAN; if (w > lim * 1.1) return 0;
  const A = Math.min(FORCE.wakeMax, FORCE.wake * v * Math.sqrt(len / 7)), L = Math.max(0.3, TAU * v * v / G * CA * CA);
  const u = w / lim, edge = 0.25 + 0.75 * sm(0.35, 0.85, u) * (1 - sm(0.95, 1.1, u));
  return A * edge * (1 - sm(1.0, 1.1, u)) * Math.pow(8 / Math.max(d, 8), 0.4) * sm(3, 10, d) * (1 - sm(FORCE.wakeReach * 0.55, FORCE.wakeReach, d)) * Math.cos((d * CA + w * SA) / L * TAU);
}
/**
 * The way a boat came and the wake along it. L: ocean.js LONG_WAKE (how far apart the samples lie, how many are kept, how long, how wide).
 *   lay(t, x, z, fx, fz, v, len, wk, wl)   each frame: her bow, her heading, her speed; len: her hull (m); wk, wl: the drawn wake's width and length
 *   at(x, z, t, rough, fx, fz, near)       m: the wake's height there; rough 0..1: a rough sea hides it. near > 0 (her own hull's length):
 *                                          leave out the water she is making on this course, which she always rides: only what she
 *                                          laid on another heading (fx, fz: her heading now) or long enough ago counts
 */
export function createTrack(L, max = L.max) {
  const N = max, X = new Float64Array(N), Z = new Float64Array(N), FX = new Float64Array(N), FZ = new Float64Array(N), T = new Float64Array(N), V = new Float64Array(N), O = new Float64Array(N);
  let n = 0, top = -1, hx = 0, hz = 0, hfx = 0, hfz = 1, ho = 0, hv = 0, len = 7, wk = 1, wl = 1, x0 = 0, x1 = 0, z0 = 0, z1 = 0;   // a ring: top is the newest; h*: her bow now; x0..z1: the box they lie in
  const tan = Math.tan(L.halfAngle * Math.PI / 180), K = {
    get n() { return n; },
    clear() { n = 0; },
    shift(dx, dz) { for (let i = 0; i < N; i++) { X[i] -= dx; Z[i] -= dz; } hx -= dx; hz -= dz; x0 -= dx; x1 -= dx; z0 -= dz; z1 -= dz; },
    lay(t, x, z, fx, fz, v, length, widthK = 1, lengthK = 1) {
      len = length; wk = widthK; wl = lengthK; let i = top;
      if (n && (t < T[i] || (x - X[i]) ** 2 + (z - Z[i]) ** 2 > 1600)) n = 0;   // the clock or the boat jumped
      while (n && (X[i] - x) * fx + (Z[i] - z) * fz > 0.05) { n--; i = top = (top + N - 1) % N; }   // going astern: she takes it back (ocean.js backOver)
      const d = n ? Math.sqrt((x - X[i]) ** 2 + (z - Z[i]) ** 2) : 0; let laid = false;
      hx = x; hz = z; hfx = fx; hfz = fz; hv = v; ho = (n ? O[i] : 0) + d;
      if (!n || d > L.step) { i = top = (top + 1) % N; X[i] = x; Z[i] = z; FX[i] = fx; FZ[i] = fz; T[i] = t; V[i] = v; O[i] = ho; if (n < N) n++; laid = true; }
      while (n && t - T[(top - n + 1 + N) % N] > L.life) { n--; laid = true; }
      if (laid) { x0 = z0 = 1e12; x1 = z1 = -1e12; for (let k = 0; k < n; k++) { const j = (top - k + N) % N; if (X[j] < x0) x0 = X[j]; if (X[j] > x1) x1 = X[j]; if (Z[j] < z0) z0 = Z[j]; if (Z[j] > z1) z1 = Z[j]; } }
    },
    /** Can the wake reach a place within r of (x, z)? */
    near(x, z, r) { const w = r + L.widthMax * wk + L.step; return n > 0 && x > x0 - w && x < x1 + w && z > z0 - w && z < z1 + w; },
    at(x, z, t, rough = 0, fx = 0, fz = 0, near = 0) {
      if (n < 2) return 0;
      let y = 0, ax = hx, az = hz, afx = hfx, afz = hfz, at = t, av = hv, ao = ho, sa = (x - hx) * hfx + (z - hz) * hfz;   // a: the newer end of a piece, b: the older; s: how far ahead of its line across the track
      for (let k = 0; k < n; k++) {
        const j = (top - k + N) % N, bx = X[j], bz = Z[j], bfx = FX[j], bfz = FZ[j], sb = (x - bx) * bfx + (z - bz) * bfz;
        if (sa < 0 && sb >= 0) {
          const u = sb / (sb - sa), w = Math.abs((x - bx - (ax - bx) * u) * (bfz + (afz - bfz) * u) - (z - bz - (az - bz) * u) * (bfx + (afx - bfx) * u)), o = O[j] + (ao - O[j]) * u, back = (ho - o) / wl, hw = Math.min(back * tan, L.widthMax * wk);
          if (w < hw) {
            let g = 1;
            if (near > 0) { const c = fx === 0 && fz === 0 ? 1 : fx * (bfx + (afx - bfx) * u) + fz * (bfz + (afz - bfz) * u); g = Math.max(sm(0.06, 0.45, 1 - c), sm(near + 4, near + 12, ho - o)); }
            if (g > 0) y += g * K.wave(back, w, hw, (t - T[j] - (at - T[j]) * u) / L.life, V[j] + (av - V[j]) * u, o, rough);
          }
        }
        ax = bx; az = bz; afx = bfx; afz = bfz; at = T[j]; av = V[j]; ao = O[j]; sa = sb;
      }
      return y;
    },
    /** The wake's height across it: d m astern (for a hull of the sloop's length), w m out of hw, age 0..1, laid at v m/s; o: where along the track. */
    wave(d, w, hw, age, v, o, rough) {
      const fade = sm(L.speedMin, L.speedFull, v) * sm(5, 16, d) * Math.pow(8 / Math.max(d, 8), 0.33) * (1 - sm(0.35 - 0.2 * rough, 0.85 - 0.3 * rough, age)) * (1 - 0.6 * rough);
      const m = Math.sqrt(len / 7), A = Math.min(FORCE.ownMax, FORCE.own * v * m), young = 1 - age / 0.325, cw = (1.05 + 0.13 * Math.max(0, d - 4)) * wk;
      let y = 0;
      if (fade > 0) { const wd = 0.55 + 0.035 * hw, q = hw - w, u = w / hw, q1 = (q - 1.4 * wd) / wd, q2 = (q - 5.4 * wd) / (1.25 * wd), qt = (q - 3.4 * wd) / (1.2 * wd); y = fade * ((Math.exp(-q1 * q1) + 0.5 * Math.exp(-q2 * q2)) * (1 - sm(0.9, 1, u)) - 0.6 * Math.exp(-qt * qt) * sm(0.15, 0.4, u)); }   // (the shader's own crests and trough)
      if (young > 0 && w < 1.1 * cw) y += 0.6 * young * Math.sqrt(young) * sm(0.3, 3.2, v) * sm(5, 7.4, d) * (1 - sm(0.5, 1.1, w / cw)) * Math.sin(o * 1.9 / m) * Math.cos(w * 1.3 / m + o * 0.7 / m);   // the white water down the middle (createWake: 13 s of the 40)
      return A * y;
    },
  };
  return K;
}
const NOW = { x: 0, z: 0 };
/** field: wavefield.js. swell(): its amplitude at sea (m). main(): the 58 m wave { k, w, dx, dz, ph } now. hulls: ocean.hulls. broke, breaking: wavefield.js. */
export function createSeaForce({ waveAt = null, field, swell, main, hulls, broke, breaking, heightAt, wake: LW, windK }) {
  const track = createTrack(LW), OW = { h: 0, p: 0, r: 0, twist: 0, on: false, amp: 0 };   // her own track; what of it is under her now
  const roughOf = () => sm(1, 1.8, windK()), TRACKS = 60;   // (another boat's track: this many samples)
  const own = { on: false, x: 0, z: 0, fx: 0, fz: 1, v: 0, len: 7, obj: null }, _s = { k: 0, x: 0, z: 0 };
  const depth = (x, z) => (field.near(x, z) ? field.at(x, z)[9] : 60);
  const F = {
    /** How the tidal stream runs now (tidestream.js), -1 .. 1: + the flood, 0 at slack water, less at neaps. slack 0..1: 0 holds it still
     *  (a race: hush, eased by ocean.update, so every start and every ghost meets the same water). */
    range: null, slack: 1, hush: false,
    flow: (t) => (TIDE_SEA.on && F.slack > 0 && FORCE.stream > 0 ? Math.sin((F.tide ? F.tide() : t / FORCE.period) * TAU) * (F.range ? F.range() : 1) * F.slack : 0),
    /** m/s: how hard the stream runs at (x, z) now. */
    streamAt(x, z) { const v = F.streamNow(x, z); return Math.hypot(v.x, v.z); },
    /** The tidal stream alone at (x, z) now, m/s (one shared object: read it at once). */
    streamNow(x, z) { NOW.x = NOW.z = 0; if (TIDE_SEA.on && field.near(x, z)) { const f = field.at(x, z), k = F.flow(0); NOW.x = f[10] * k; NOW.z = f[11] * k; } return NOW; },
    tide: null,   // () => tides.js phase 0 low water .. 0.5 high .. 1 (index.html): the stream turns with the tide that wets the sand, also after a night's sleep
    own(obj, x, z, fx, fz, v, len, t, wk = 1, wl = 1) { own.on = true; own.obj = obj; own.x = x; own.z = z; own.fx = fx; own.fz = fz; own.v = v; own.len = len; if (t !== undefined) track.lay(t, x, z, fx, fz, v, len, wk, wl); },
    track, shift(dx, dz) { track.shift(dx, dz); own.x -= dx; own.z -= dz; if (hulls) for (const h of hulls.list) if (h._tr) h._tr.shift(dx, dz); },
    /** Another boat's track, each frame she is near enough to be felt (ocean.hulls.sync). */
    follow(h, t, P) {   // P: her profile { z0, z1 }
      const e = h.object.matrixWorld.elements, z1 = P.z1, len = P.z1 - P.z0, l = Math.hypot(e[8], e[10]) || 1, v = Math.abs(h.speed) || 0;
      if (v < 0.3 && !(h._tr && h._tr.n)) return;
      (h._tr || (h._tr = createTrack(LW, TRACKS))).lay(t, e[12] + e[8] * z1, e[14] + e[10] * z1, e[8] / l, e[10] / l, v, len);
    },
    /**
     * Her own wake under her hull at (x, z), heading (fx, fz), port (lx, lz): zb, zs m from there to her bow and stern stations, b her half breadth.
     * { on, h (m), p (rad, + bow up), r (rad, + port up), twist (the slope across her at the bow less that at the stern), amp (m, how rough) }.
     * All 0 on a straight course: she meets only what she laid on another heading, or long ago. cross: only the second.
     */
    ownWake(x, z, fx, fz, lx, lz, t, zb, zs, b, cross) {
      const len = Math.max(own.len, zb + zs); OW.on = false; if (track.n < 3 || !track.near(x, z, len)) { OW.h = OW.p = OW.r = OW.twist = OW.amp = 0; return OW; }
      const ro = roughOf(), nx = cross ? 0 : fx, nz = cross ? 0 : fz, bp = track.at(x + fx * zb + lx * b * 0.7, z + fz * zb + lz * b * 0.7, t, ro, nx, nz, len), bs = track.at(x + fx * zb - lx * b * 0.7, z + fz * zb - lz * b * 0.7, t, ro, nx, nz, len);
      const m = (zb - zs) / 2, mp = track.at(x + fx * m + lx * b, z + fz * m + lz * b, t, ro, nx, nz, len), ms = track.at(x + fx * m - lx * b, z + fz * m - lz * b, t, ro, nx, nz, len);
      const sp = track.at(x - fx * zs + lx * b, z - fz * zs + lz * b, t, ro, nx, nz, len), ss = track.at(x - fx * zs - lx * b, z - fz * zs - lz * b, t, ro, nx, nz, len);
      OW.on = true; OW.h = (bp + bs + sp + ss + 2 * (mp + ms)) / 8; OW.p = Math.atan((bp + bs - sp - ss) / (2 * (zb + zs))); OW.r = Math.atan(((bp - bs) * 0.7 + mp - ms + sp - ss) / (5 * b));
      OW.twist = ((bp - bs) * 1.4 - (sp - ss)) / (2 * b); OW.amp = (Math.abs(bp) + Math.abs(bs) + Math.abs(mp) + Math.abs(ms) + Math.abs(sp) + Math.abs(ss)) / 6;
      return OW;
    },
    depthAt: depth,
    shelterAt(x, z) { if (!field.near(x, z)) return 1; const f = field.at(x, z), b = broke(f[9], swell() * f[3]); return clamp(Math.max(f[3], 0.6 * f[7]) * b, 0, 1); },
    surfAt(x, z, t, out = { k: 0, x: 0, z: 0 }) {
      out.k = out.x = out.z = 0; if (!field.near(x, z)) return out;
      const f = field.at(x, z), a = swell() * f[3], lead = f[0], r = breaking(f[9], a); if (r < 0.02 || f[9] < -0.3) return out;
      const W = main(), e = 6, gx = (field.at(x + e, z)[0] - field.at(x - e, z)[0]) / (2 * e) + W.k * W.dx, gz = (field.at(x, z + e)[0] - field.at(x, z - e)[0]) / (2 * e) + W.k * W.dz, l = Math.hypot(gx, gz) || 1;
      const f0 = 1.85 - (W.k * (W.dx * x + W.dz * z) - W.w * t + W.ph + lead), u = f0 / TAU - Math.floor(f0 / TAU);   // 0 as the crest arrives .. 1 the next one (the shader's twCap)
      out.k = r * sm(0, 0.05, u) * Math.exp(-u * 4) * Math.min(1, a / 0.35); out.x = gx / l; out.z = gz / l; out.u = u; out.r = r * Math.min(1, a / 0.35);
      return out;
    },
    currentAt(x, z, t, out = { x: 0, z: 0 }) {
      out.x = out.z = out.sx = out.sz = 0; if (!field.near(x, z)) return out;   // sx, sz: the stream's own part, which goes deep
      const d = field.at(x, z)[9], D = FORCE.streamDepth;
      if (TIDE_SEA.on) { const f = field.at(x, z), k = F.flow(t); out.x = out.sx = f[10] * k; out.z = out.sz = f[11] * k; }
      else if (d < D[3] && d > D[0]) {
        const e = 24, gx = depth(x + e, z) - depth(x - e, z), gz = depth(x, z + e) - depth(x, z - e), l = Math.hypot(gx, gz);
        if (l > 0.3) { const k = FORCE.stream * Math.sin((F.tide ? F.tide() : t / FORCE.period) * TAU) * sm(D[0], D[1], d) * (1 - sm(D[2], D[3], d)) * sm(0.3, 2, l) / l; out.x = out.sx = -gz * k; out.z = out.sz = gx * k; }
      }
      const s = F.surfAt(x, z, t, _s);
      if (s.r > 0) { const k = FORCE.rush * s.k - FORCE.back * s.r * sm(0.35, 0.6, s.u) * (1 - sm(0.85, 1, s.u)); out.x += s.x * k; out.z += s.z * k; }
      _s.r = 0; return out;
    },
    wakeAt(x, z, t, except = null) {
      let y = 0; const R2 = FORCE.wakeReach * FORCE.wakeReach;
      if (own.on && own.obj !== except && track.n > 2) { if (track.near(x, z, 0)) y += track.at(x, z, t, roughOf()); } else if (own.on && own.obj !== except && own.v > 0.8) { const rx = x - own.x, rz = z - own.z; if (rx * rx + rz * rz < R2) y += wakeWave(-(rx * own.fx + rz * own.fz), Math.abs(rx * own.fz - rz * own.fx), own.v, own.len); }
      if (hulls) for (const h of hulls.list) {
        if (!h.on || h.noBow || h.object === except || !h.object) continue;
        if (h._tr && h._tr.n > 2) { if (h._tr.near(x, z, 0)) y += h._tr.at(x, z, t, roughOf()); continue; }
        if (!(Math.abs(h.speed) > 0.8)) continue;
        const e = h.object.matrixWorld.elements, z1 = h._p ? h._p.z1 : 5, len = h._p ? h._p.z1 - h._p.z0 : 10, rx = x - e[12] - e[8] * z1, rz = z - e[14] - e[10] * z1; if (rx * rx + rz * rz > R2) continue;
        y += wakeWave(-(rx * e[8] + rz * e[10]), Math.abs(rx * e[0] + rz * e[2]), Math.abs(h.speed), len);
      }
      return y;
    },
  };
  return { force: F, feelAt: (x, z, t, except = null) => heightAt(x, z, t) + F.wakeAt(x, z, t, except), feelWave: (x, z, t, except = null) => (waveAt || heightAt)(x, z, t) + F.wakeAt(x, z, t, except) };
}
