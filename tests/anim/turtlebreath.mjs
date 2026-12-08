// The open-water turtles (pelagic.js) come up to breathe and go back down without flicking their pitch.
//   node --import ./tests/zone/on-index.mjs tests/anim/turtlebreath.mjs
// Beside a turtle cell off the home reef, 150 s at 1/30 s steps. FAIL on a drawn pitch rate over 1 rad/s or a pitch
// acceleration over 10 rad/s^2 (the old code: 15 rad/s and 460 rad/s^2 on reaching and leaving the surface), or when no
// turtle breathed at the surface.
import { open } from '../dive/harness.mjs';
import { poseOfMatrix } from '../../swimpose.js';
const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 320, height: 200 });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
const fr = await h.ev(() => {
  const T = __tw; __twTeleport(127.9, -377, 'swim', null, 0); T.advance(3);
  let m = null; T.scene.traverse((o) => { if (o.name === 'pelagic-turtle') m = o; });
  const out = []; for (let k = 0; k < 150 * 30; k++) { T.advance(1 / 30); const L = []; for (let i = 0; i < m.count; i++) { const e = Array.from(m.instanceMatrix.array.slice(i * 16, i * 16 + 16)); if (e[13] < -9000 || Math.abs(e[0]) < 1e-6 && Math.abs(e[10]) < 1e-6) continue; L.push([i, e]); } out.push(L); }
  return out;
});
let wy = 0, wp = 0, wa = 0, n = 0, surf = 0; const dt = 1 / 30;
for (let k = 2; k < fr.length; k++) for (const [i, e] of fr[k]) {
  const b = fr[k - 1].find((q) => q[0] === i), a = fr[k - 2].find((q) => q[0] === i); if (!a || !b) continue;
  if (Math.hypot(e[12] - b[1][12], e[14] - b[1][14]) > 1) continue;
  const pa = poseOfMatrix(a[1]), pb = poseOfMatrix(b[1]), pc = poseOfMatrix(e); n++; if (e[13] > -0.6) surf++;
  const r1 = (pb.pitch - pa.pitch) / dt, r2 = (pc.pitch - pb.pitch) / dt; wp = Math.max(wp, Math.abs(r2)); wa = Math.max(wa, Math.abs(r2 - r1) / dt);
  let dy = pc.yaw - pb.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); wy = Math.max(wy, Math.abs(dy) / dt);
}
const info = `turtle samples ${n} (${surf} at the surface): worst yaw rate ${wy.toFixed(2)}, pitch rate ${wp.toFixed(2)} rad/s, pitch accel ${wa.toFixed(1)} rad/s^2`;
await h.close();
const okAll = n > 1000 && surf > 60 && wp < 1 && wa < 10;
console.log((okAll ? 'PASS' : 'FAIL') + ' turtles breathe and dive without a pitch flick  ' + info);
console.log(okAll ? 'ALL PASS' : '1 FAILED');
process.exit(okAll ? 0 : 1);
