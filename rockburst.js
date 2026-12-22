// Tidewright: the swell bursting on rock. Where the land stands straight up out of the water (a cliff foot, a sea stack, a
// boulder shore) each crest that arrives throws water up the face, as hard as the wave that hits: nothing in a lee or a calm.
// A few such places are kept round the focus, found a little at a time from the seabed; the drops are spray.js's own pool, so
// there is no extra draw call. Look only.
//   const r = createRockBursts({ sea: { heightAt, shelterAt, swell() }, spray }); r.attach(world); r.update(dt, t, focus); r.shift(dx, dz)
export const BURST = { sites: 14, near: 12, far: 85, tries: 2, rise: 0.9, gap: [2.2, 3.4], drops: [5, 26], up: 3.1, minSwell: 0.12 };
export function createRockBursts({ sea, spray }) {
  const S = Array.from({ length: BURST.sites }, () => ({ on: false, x: 0, z: 0, nx: 0, nz: 0, h: 0, cool: 0 }));
  let world = null, seed = 99173, scan = 0, turn = 0; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const g = (x, z) => world.groundAt(x, z);
  function look(f) {   // one try: a random place in the ring round the focus that is water with a rock face beside it
    const a = rnd() * 6.2832, r = BURST.near + (BURST.far - BURST.near) * Math.sqrt(rnd()), x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r, d = g(x, z); if (d > -0.4 || d < -7) return;
    const e = 2.5, gx = g(x + e, z) - g(x - e, z), gz = g(x, z + e) - g(x, z - e), l = Math.hypot(gx, gz); if (l < 1.2) return;
    const nx = -gx / l, nz = -gz / l; let k = 0; while (k < 4 && g(x - nx * k, z - nz * k) < -0.35) k++;   // walk in to the face
    if (g(x - nx * (k + 1.6), z - nz * (k + 1.6)) < BURST.rise) return;                                      // a beach, not a wall
    let s = null; for (const q of S) { if (!q.on) s = s || q; else if (Math.hypot(q.x - x, q.z - z) < 5) return; } if (!s) return;
    s.on = true; s.x = x - nx * (k - 0.6); s.z = z - nz * (k - 0.6); s.nx = nx; s.nz = nz; s.h = 0; s.cool = rnd() * 2;
  }
  return {
    sites: S, attach(w) { world = w && typeof w.groundAt === 'function' ? w : null; for (const s of S) s.on = false; },
    shift(dx, dz) { for (const s of S) { s.x -= dx; s.z -= dz; } },
    update(dt, t, f) {
      if (!world || !(dt > 0)) return 0; let made = 0; const A = sea.swell(); if (A < BURST.minSwell) return 0;
      if (++scan % 3 === 0) for (let i = 0; i < BURST.tries; i++) look(f);
      for (let i = 0; i < S.length; i++) {
        const s = S[i]; if (!s.on) continue; s.cool -= dt;
        if ((i + turn) % 3) continue;   // (each is looked at every third frame)
        if (Math.hypot(s.x - f.x, s.z - f.z) > BURST.far + 15) { s.on = false; continue; }
        const h = sea.heightAt(s.x + s.nx, s.z + s.nz, t), up = h - s.h; s.h = h;
        if (s.cool > 0 || up <= 0 || h < 0.3 * A + 0.08) continue;
        const k = Math.min(1, h / 1.2) * Math.min(1, sea.shelterAt(s.x + s.nx * 3, s.z + s.nz * 3)); if (k < 0.12) continue;
        const n = Math.round(BURST.drops[0] + (BURST.drops[1] - BURST.drops[0]) * k), v = BURST.up * (0.5 + 1.1 * k), tx = s.nz, tz = -s.nx; s.cool = BURST.gap[0] + rnd() * (BURST.gap[1] - BURST.gap[0]); made += n;
        for (let j = 0; j < n; j++) { const w = (rnd() - 0.5) * 3.2, o = rnd(); spray.put(s.x + tx * w, h + 0.05, s.z + tz * w, s.nx * (0.3 + o) + tx * w * 0.3, v * (0.45 + 0.75 * rnd()), s.nz * (0.3 + o) + tz * w * 0.3, 0.07 + 0.10 * rnd() * (0.6 + k), 0.7 + 0.6 * rnd(), 1); }
      }
      turn++; return made;
    },
  };
}
