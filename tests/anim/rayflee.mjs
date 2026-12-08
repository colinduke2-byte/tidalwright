// A stingray startled off the sand (reef-life.js) turns away from the diver as it lifts, not in one frame, and its turns
// ease in and out.
//   node --import ./tests/zone/on-index.mjs tests/anim/rayflee.mjs
// Diving the home reef: each ray is put to rest on the sand, the diver is brought up to 2 m from it on the side it faces
// (so it has to turn round to flee), and the ray is followed for 8 s in 1/30 s steps. Per ray: the worst turn rate (rad/s)
// and the worst change of turn rate in one step (rad/s^2). The old code turned it straight round in one frame (94 rad/s,
// 2827 rad/s^2).
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'play=1&mode=dive&hour=10&mute=1', { width: 320, height: 200 });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.advance(3); });
const res = await h.ev(() => {
  const T = __tw, R = T.reefLife?.systems?.rays;
  if (!R) return null;
  const out = [], wrap = (a) => a - 6.283185 * Math.round(a / 6.283185);
  for (let i = 0; i < R.state.length; i++) {
    const r = R.state[i];
    r.mode = 'rest'; r.timer = 60; r.speed = 0; if ('w' in r) r.w = 0;
    T.advance(0.5);
    const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw), g = T.world.groundAt(r.x + fx * 2, r.z + fz * 2);
    T.player.position.set(r.x + fx * 2, Math.max(g + 0.8, r.y + 0.8), r.z + fz * 2);
    let last = r.yaw, lastW = 0, wMax = 0, aMax = 0, lifted = false;
    for (let k = 0; k < 240; k++) {
      T.player.velocity?.set?.(0, 0, 0); T.player.breath = 1;
      T.advance(1 / 30);
      if (r.mode !== 'rest') lifted = true;
      const w = wrap(r.yaw - last) * 30; last = r.yaw;
      wMax = Math.max(wMax, Math.abs(w)); if (k > 0) aMax = Math.max(aMax, Math.abs(w - lastW) * 30);
      lastW = w;
    }
    out.push({ i, lifted, fled: !!r.flee, wMax, aMax });
  }
  return out;
});
await h.browser.close();
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + '  ' + info); if (!cond) fails++; };
if (!res || !res.length) ok('rays: found at the home reef', false, 'none');
else for (const r of res) {
  const info = `turn ${r.wMax.toFixed(2)} rad/s, change of turn ${r.aMax.toFixed(0)} rad/s^2`;
  ok(`ray ${r.i}: startled off the sand`, r.lifted && r.fled, `lifted ${r.lifted}, fled ${r.fled}`);
  ok(`ray ${r.i}: turns away, not round in one frame (under 3 rad/s)`, r.wMax < 3, info);
  ok(`ray ${r.i}: no snap (under 20 rad/s^2)`, r.aMax < 20, info);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
