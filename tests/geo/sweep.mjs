// Wall collision sweeps without a browser (node): the same seafloor.collide the game chains into player.collide,
// on the real height field. Spheres of 0.45 m are driven at both walls from many places and directions in 0.3 m steps.
import { loadField } from './field.mjs';
const S = await import('../../seafloor.js'); const { field } = await loadField(); S.withSeafloor();
const s = S.createSeafloor({ scene: { add() {} }, world: { groundAt: field.groundAt, field }, state: { g: { found: {}, day: 1 } } });
const g = field.groundAt; let fail = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fail++; };
const STEP = Number(process.argv[2] || 0.3);
for (let i = 0; i < 2; i++) {
  const W = s.layout.WALLS[i]; let minD = 1e9, cross = 0, n = 0, runs = 0, reached = 0, worst = null, worstD = null, camIn = 0;
  for (let u = -W.len / 2 * 0.97; u <= W.len / 2 * 0.97; u += 3.7) {
    const f0 = s.faceAt(i, u, -40); if (f0.yT - f0.yB < 3) continue;
    for (let y = f0.yT + 1; y > f0.yB - 2; y -= 3.1) for (const [vy, du] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 14], [-0.4, -14], [-2.5, 3], [2.5, -3], [0.2, 40]]) {
      const a = s.wallWorld(i, u + du, 24), b = s.wallWorld(i, u, -3), nl = Math.hypot(1, vy), p = { x: a.x, y: y - vy * 24 / 1, z: a.z };
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz); dx /= l; dz /= l; runs++; let near = false;
      for (let k = 0; k < Math.ceil(42 / STEP); k++) {
        p.x += dx * STEP / nl; p.z += dz * STEP / nl; p.y += vy * STEP / nl; s.collide(p, 0.45);
        const gr = g(p.x, p.z); if (p.y < gr + 0.45) p.y = gr + 0.45; if (p.y > -0.5) p.y = -0.5;
        const loc = s.wallLocal(i, p.x, p.z); if (!loc) continue; n++;
        const d = s.wallDist(i, p.x, p.y, p.z); if (d < 0.8) near = true;
        if (d < minD) { minD = d; worstD = { d: +d.toFixed(3), u: +loc.u.toFixed(1), s: +loc.s.toFixed(2), y: +p.y.toFixed(2), vy, du, k }; }
        const f = s.faceAt(i, loc.u, p.y);
        if (p.y < f.yT && p.y > f.yB && loc.s >= 0 && loc.s < f.s) { cross++; if (!worst || f.s - loc.s > worst.in) worst = { in: +(f.s - loc.s).toFixed(2), u: +loc.u.toFixed(1), s: +loc.s.toFixed(2), y: +p.y.toFixed(2), yT: +f.yT.toFixed(1), yB: +f.yB.toFixed(1), f: +f.s.toFixed(2), vy, du, k, u0: u, y0: y }; }
      }
      if (near) reached++;
    }
  }
  if (cross || minD < 0.3) console.log('  worst:', JSON.stringify(worst), JSON.stringify(worstD));
  ok(cross === 0, `${W.id}: ${runs} sweeps (${n} steps of ${STEP} m near the wall, ${reached} reached the rock): the sphere's centre was behind the face ${cross} times`);
  ok(minD > 0.15, `${W.id}: closest the 0.45 m sphere's centre came to the rock: ${minD.toFixed(3)} m`);
}
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
