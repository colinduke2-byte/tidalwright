// node tests/mark/voyage.mjs : sail straight lines between every pair of islands (20 m steps) and report the longest stretch
// with nothing notable in view. "Notable" = an island within ISLAND_VIS of its shore, a surface landmark within the range it
// can be picked out from the deck (fog by day is about 3 km), or the surface tell of an underwater landmark (birds diving on
// bait, a turquoise bank, a resting raft of birds) within TELL_VIS. Positions are read from atlas.js and landmarks.js.
import { readFileSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname;
const atlas = readFileSync(ROOT + 'atlas.js', 'utf8'), lm = readFileSync(ROOT + 'landmarks.js', 'utf8');
const isBlock = atlas.slice(atlas.indexOf('export const ISLANDS'), atlas.indexOf('];', atlas.indexOf('export const ISLANDS')));
const IS = [...isBlock.matchAll(/id: '(\w+)'[^\n]*?x:\s*(-?\d+),\s*z:\s*(-?\d+),\s*r:\s*(\d+)/g)].map((m) => [m[1], +m[2], +m[3], +m[4]]);
const LM = [...lm.matchAll(/\{ id: '(\w+)', name: '([^']+)', kind: '\w+', surface: (true|false), x: (-?\d+), z: (-?\d+)/g)].map((m) => ({ id: m[1], name: m[2], surface: m[3] === 'true', x: +m[4], z: +m[5] }));
const ISLAND_VIS = 1200;
// how far each place can be picked out from a boat (m): tall or bright things far, low ones near
const SIGHT = { needle: 2400, lighthouse: 2400, steam: 2200, breaker: 1800, buoy: 1300, raft: 1300, whirlpool: 1200 };
const TELL_VIS = +(process.argv[2] ?? 600);
function seen(x, z, tells) {
  for (const [, ix, iz, r] of IS) if (Math.hypot(x - ix, z - iz) - r < ISLAND_VIS) return true;
  for (const L of LM) { const v = L.surface ? SIGHT[L.id] ?? 1000 : tells ? TELL_VIS : 0; if (v && Math.hypot(x - L.x, z - L.z) < v) return true; }
  return false;
}
console.log(`${IS.length} islands, ${LM.length} landmarks (${LM.filter((l) => l.surface).length} at the surface)`);
for (const tells of [false, true]) {
  const rows = [];
  for (let a = 0; a < IS.length; a++) for (let b = a + 1; b < IS.length; b++) {
    const A = IS[a], B = IS[b], d = Math.hypot(B[1] - A[1], B[2] - A[2]);
    let run = 0, best = 0, at = null, blank = 0;
    for (let s = 0; s <= d; s += 20) { const t = s / d, x = A[1] + (B[1] - A[1]) * t, z = A[2] + (B[2] - A[2]) * t;
      if (seen(x, z, tells)) run = 0; else { run += 20; blank += 20; if (run > best) { best = run; at = [Math.round(x), Math.round(z)]; } } }
    rows.push({ route: A[0] + '-' + B[0], km: +(d / 1000).toFixed(1), gap: best, at, blankPct: Math.round(100 * blank / d) });
  }
  rows.sort((p, q) => q.gap - p.gap);
  console.log(tells ? `\nWith underwater landmarks' surface tells (${TELL_VIS} m):` : '\nSurface landmarks and islands only:');
  for (const r of rows.slice(0, 8)) console.log(`  ${r.route.padEnd(20)} ${String(r.km).padStart(5)} km  longest empty stretch ${r.gap} m${r.at ? ' ending near ' + r.at.join(',') : ''}  (${r.blankPct}% of the route empty)`);
  const sail = (m) => (m / (6 * 0.514) / 60).toFixed(1);   // minutes at 6 knots
  console.log(`  worst: ${rows[0].gap} m (${sail(rows[0].gap)} min at 6 knots) on ${rows[0].route}`);
}
