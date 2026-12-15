// Height field checks for the seafloor ground mods (node, no browser):
//   1. every mod is the identity on its bounding box's edge (no seam where the box ends)
//   2. groundAt is finite and continuous everywhere except the two intended wall steps
//   3. cost of groundAt inside each mod's box
import { loadField } from './field.mjs';
const S = await import('../../seafloor.js');
const before = await loadField();   // field without our mods?  no: mods are global; build the base from baseHeight instead
S.withSeafloor();
const { field } = before, g = field.groundAt, base = field.baseHeight;
const { WALLS, CAN, DUNE, BENCH } = S.SEAFLOOR_LAYOUT;
let fail = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fail++; };
const boxes = { whalewall: WALLS[0].box, emberwall: WALLS[1].box, canyon: CAN.box, dunes: DUNE.box, bench: BENCH.box };
for (const [name, b] of Object.entries(boxes)) {
  let worst = 0, n = 0;
  for (let t = 0; t <= 1; t += 1 / 4000) for (const [x, z] of [[b[0] + 0.01 + (b[2] - b[0] - 0.02) * t, b[1] + 0.01], [b[0] + 0.01 + (b[2] - b[0] - 0.02) * t, b[3] - 0.01], [b[0] + 0.01, b[1] + (b[3] - b[1]) * t], [b[2] - 0.01, b[1] + (b[3] - b[1]) * t]]) {
    const d = Math.abs(g(x, z) - base(x, z)); if (d > worst) worst = d; n++;
  }
  ok(worst < 1e-3, `${name}: identity on the box edge (worst change ${worst.toExponential(2)} m over ${n} points)`);
}
// continuity: step 0.25 m along many lines through each box; biggest jump, excluding the wall steps (found by wall coords) and
// steps that are the unmodified field's own: where it jumps over 0.5 m in one 0.25 m step (an island's shore or dock inside
// the box) and the mod's own change steps under 0.15 m there
const wallStep = (x, z) => WALLS.some((W) => { const dx = x - W.cx, dz = z - W.cz, d = Math.hypot(dx, dz); let a = Math.atan2(dx, dz) - W.th0; a -= 2 * Math.PI * Math.round(a / (2 * Math.PI)); return Math.abs(a) < W.half && Math.abs(d - W.R0) < 12; });
for (const [name, b] of Object.entries(boxes)) {
  let worst = 0, wx = 0, wz = 0, bad = 0, n = 0, worstBase = 0;
  for (let k = 0; k < 60; k++) {
    for (const dir of [0, 1]) {
      const c = dir ? b[1] + (b[3] - b[1]) * (k + 0.5) / 60 : b[0] + (b[2] - b[0]) * (k + 0.5) / 60, lo = (dir ? b[0] : b[1]) - 20, hi = (dir ? b[2] : b[3]) + 20;
      let prev = null, pb = null;
      for (let v = lo; v <= hi; v += 0.25) {
        const x = dir ? v : c, z = dir ? c : v, h = g(x, z), hb = base(x, z); n++;
        if (!Number.isFinite(h)) bad++;
        if (prev != null && !wallStep(x, z)) { const d = Math.abs(h - prev), db = Math.abs(hb - pb), own = db > 0.5 && Math.abs((h - hb) - (prev - pb)) < 0.15; if (d > worst && !own) { worst = d; wx = x; wz = z; } if (db > worstBase) worstBase = db; }
        prev = h; pb = hb;
      }
    }
  }
  ok(bad === 0, `${name}: groundAt finite at ${n} points`);
  // a steep slope is not a break: at the worst place the change must shrink with the step (0.025 m steps around it)
  let fine = 0; for (const [ax, az] of [[1, 0], [0, 1]]) for (let v = -0.5; v < 0.5; v += 0.025) fine = Math.max(fine, Math.abs(g(wx + ax * v, wz + az * v) - g(wx + ax * (v + 0.025), wz + az * (v + 0.025))));
  ok(fine < 0.25 && fine < worst * 0.3 + 0.02, `${name}: continuous away from the wall step: biggest change over 0.25 m is ${worst.toFixed(3)} m at (${wx.toFixed(1)}, ${wz.toFixed(1)}), and over 0.025 m there ${fine.toFixed(3)} m; the unmodified field's biggest over 0.25 m is ${worstBase.toFixed(3)} m`);
}
// the wall step itself: how tall, and that it is where the face mesh expects it (s = 0)
for (const W of WALLS) {
  let hMin = 1e9, hMax = 0;
  for (let u = -W.len / 2 * 0.6; u <= W.len / 2 * 0.6; u += 5) {
    const a = u / W.R0, th = W.th0 + a, wig = (s) => s; void wig;
    // find the step by scanning radially
    let best = 0; for (let r = W.R0 - 14; r < W.R0 + 14; r += 0.1) { const d = g(W.cx + Math.sin(th) * r, W.cz + Math.cos(th) * r) - g(W.cx + Math.sin(th) * (r + 0.1), W.cz + Math.cos(th) * (r + 0.1)); if (d > best) best = d; }
    hMin = Math.min(hMin, best); hMax = Math.max(hMax, best);
  }
  ok(hMin > 60, `${W.id}: the step is ${hMin.toFixed(0)} to ${hMax.toFixed(0)} m tall along the middle 60 % of the wall`);
}
{ // the Organ Pipes stand in open water: the floor round them is well under their tops (an island's coast once buried them)
  const O = S.SEAFLOOR_LAYOUT.ORGAN; let hi = -1e9, lo = 1e9;
  for (let a = 0; a < 32; a++) for (const r of [0, 3, 6, 10]) { const h = g(O.x + Math.sin(a / 32 * 2 * Math.PI) * r, O.z + Math.cos(a / 32 * 2 * Math.PI) * r); hi = Math.max(hi, h); lo = Math.min(lo, h); }
  ok(hi < O.top - 8, `organ: sea floor within 10 m of the Organ Pipes is ${lo.toFixed(1)} to ${hi.toFixed(1)} m, under their ${O.top} m tops`);
}
for (const [name, b] of Object.entries(boxes)) {
  const t0 = performance.now(); let acc = 0; const N = 150000;
  for (let i = 0; i < N; i++) acc += g(b[0] + (b[2] - b[0]) * ((i * 0.61803) % 1), b[1] + (b[3] - b[1]) * ((i * 0.41421) % 1));
  console.log(`cost ${name}: ${((performance.now() - t0) / N * 1000).toFixed(2)} us per groundAt`);
}
{ const t0 = performance.now(); let acc = 0; const N = 150000; for (let i = 0; i < N; i++) acc += g(-900 + (i % 300), 900 + (i / 300 | 0) * 0.3); console.log(`cost open sea (no mod box): ${((performance.now() - t0) / N * 1000).toFixed(2)} us per groundAt`); }
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
