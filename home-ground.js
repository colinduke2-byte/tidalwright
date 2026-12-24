// home-ground.js: Driftwood Key's own plants and stones give way to what is built there. They are one mesh (world.js buildProps), made before
// anything is built, so a tuft of grass on a plot would come up through the floor of the house. world.keyClear(plots) folds away those that
// stand under a building, and puts them back when it is gone (another save, a friend's Key).
//   clearing(geometry, loose)   -> clearFor(plots): how many are away. loose: [{ x, z, r, i0, i1 }], its corners i0 .. i1
//   groundPlots(plot, info)     the rectangles one building covers: its plot, its floors, its solid parts. -> [{ x, z, c, s, x0, x1, z0, z1 }]

/** Everything building `info` (home-look.js drawBuilding) covers on plot p, in the plot's frame. */
export function groundPlots(p, info) {
  const c = Math.cos(p.ry), s = Math.sin(p.ry), at = (x0, x1, z0, z1) => ({ x: p.x, z: p.z, c, s, x0, x1, z0, z1 }), out = [at(-p.w / 2, p.w / 2, -p.d / 2, p.d / 2)];
  for (const w of info.walk || []) out.push(at(w.x0, w.x1, w.z0, w.z1)); return out;
}
/** Is a round thing at (x, z) under any of them, or within r of one? */
export const under = (L, x, z, r = 0) => { for (const q of L) { const dx = x - q.x, dz = z - q.z, u = dx * q.c - dz * q.s, v = dx * q.s + dz * q.c; if (u > q.x0 - r && u < q.x1 + r && v > q.z0 - r && v < q.z1 + r) return true; } return false; };
export function clearing(geo, loose) {
  const A = geo.attributes.position, away = new Map();
  const fn = (plots) => {
    let any = false; for (const q of loose) {
      const off = under(plots, q.x, q.z, q.r), was = away.get(q); if (off === !!was) continue; any = true; const a = A.array, i = q.i0 * 3, e = q.i1 * 3;
      if (was) { a.set(was, i); away.delete(q); } else { away.set(q, a.slice(i, e)); for (let k = i; k < e; k += 3) { a[k] = q.x; a[k + 1] = -60; a[k + 2] = q.z; } }   // (all in one point far under the island: nothing is drawn)
    }
    if (any) A.needsUpdate = true; return away.size;
  };
  fn.loose = loose; fn.geo = geo; fn.away = away; return fn;   // (tests)
}
