// Tidewright: what the sea does to things in it, besides lifting them. Asked for by place and time, in local metres:
//   ocean.force.shelterAt(x, z)            0 dead calm .. 1 open sea (a harbour, a lee)
//   ocean.force.depthAt(x, z)              m of water as the waves know it (at most 60; 60 far from land; to about 12 m of ground)
//   ocean.force.surfAt(x, z, t, out)       { k, x, z }: k 0..1 how hard the swell is breaking here now; x, z the way it runs (unit)
//   ocean.force.currentAt(x, z, t, out)    { x, z } m/s: the rush of a breaking wave and the draw back after it, and a gentle
//                                          stream along the coasts that turns with the clock. Exactly 0 in open water.
//   ocean.force.wakeAt(x, z, t, except)    m: the height of the waves other boats leave behind them (except: the asker's own object)
//   ocean.feelAt(x, z, t, except)          heightAt + wakeAt: what a floating thing rides
// The wakes are the same diverging waves the long wake draws (ocean.js LONG_WAKE), too low to be drawn as displaced water.
// Look only code never needs this; it reads the wave field (wavefield.js) and keeps no state but the player's own boat's pose.
const G = 9.81, TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const FORCE = {
  rush: 1.9, back: 0.55,      // m/s: the most a breaking wave carries a swimmer in, and draws back out
  stream: 0.28,               // m/s: the coastal stream at its strongest
  streamDepth: [1.5, 4, 14, 26],   // m of water where it starts, is full, starts to fade, is gone
  period: 621,                // s of play from low water to low water (tides.js 12.42 game hours of 50 s): only used where no tide is handed over (F.tide)
  shoal: 0.8, shoalDepth: [2.2, 7],   // how far a fair-weather swell over a shoal counts as a seaway for a boat (0..1), and the m of water where it is full, and gone (ocean.js)
  wake: 0.017, wakeMax: 0.3, wakeReach: 95,   // m of wake wave per m/s (for a 7 m hull), the most, and how far astern it is felt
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
/** field: wavefield.js. swell(): its amplitude at sea (m). main(): the 58 m wave { k, w, dx, dz, ph } now. hulls: ocean.hulls. broke, breaking: wavefield.js. */
export function createSeaForce({ field, swell, main, hulls, broke, breaking, heightAt }) {
  const own = { on: false, x: 0, z: 0, fx: 0, fz: 1, v: 0, len: 7, obj: null }, _s = { k: 0, x: 0, z: 0 };
  const depth = (x, z) => (field.near(x, z) ? field.at(x, z)[9] : 60);
  const F = {
    tide: null,   // () => tides.js phase 0 low water .. 0.5 high .. 1 (index.html): the stream turns with the tide that wets the sand, also after a night's sleep
    own(obj, x, z, fx, fz, v, len) { own.on = true; own.obj = obj; own.x = x; own.z = z; own.fx = fx; own.fz = fz; own.v = v; own.len = len; },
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
      if (d < D[3] && d > D[0]) {
        const e = 24, gx = depth(x + e, z) - depth(x - e, z), gz = depth(x, z + e) - depth(x, z - e), l = Math.hypot(gx, gz);
        if (l > 0.3) { const k = FORCE.stream * Math.sin((F.tide ? F.tide() : t / FORCE.period) * TAU) * sm(D[0], D[1], d) * (1 - sm(D[2], D[3], d)) * sm(0.3, 2, l) / l; out.x = out.sx = -gz * k; out.z = out.sz = gx * k; }
      }
      const s = F.surfAt(x, z, t, _s);
      if (s.r > 0) { const k = FORCE.rush * s.k - FORCE.back * s.r * sm(0.35, 0.6, s.u) * (1 - sm(0.85, 1, s.u)); out.x += s.x * k; out.z += s.z * k; }
      _s.r = 0; return out;
    },
    wakeAt(x, z, t, except = null) {
      let y = 0; const R2 = FORCE.wakeReach * FORCE.wakeReach;
      if (own.on && own.obj !== except && own.v > 0.8) { const rx = x - own.x, rz = z - own.z; if (rx * rx + rz * rz < R2) y += wakeWave(-(rx * own.fx + rz * own.fz), Math.abs(rx * own.fz - rz * own.fx), own.v, own.len); }
      if (hulls) for (const h of hulls.list) {
        if (!h.on || h.noBow || h.object === except || !(Math.abs(h.speed) > 0.8) || !h.object) continue;
        const e = h.object.matrixWorld.elements, z1 = h._p ? h._p.z1 : 5, len = h._p ? h._p.z1 - h._p.z0 : 10, rx = x - e[12] - e[8] * z1, rz = z - e[14] - e[10] * z1; if (rx * rx + rz * rz > R2) continue;
        y += wakeWave(-(rx * e[8] + rz * e[10]), Math.abs(rx * e[0] + rz * e[2]), Math.abs(h.speed), len);
      }
      return y;
    },
  };
  return { force: F, feelAt: (x, z, t, except = null) => heightAt(x, z, t) + F.wakeAt(x, z, t, except) };
}
