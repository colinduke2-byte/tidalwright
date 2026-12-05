// Camera roll test: the dive camera never rolls (the horizon stays level), whatever the diver does; the body may bank.
//   node --import ./tests/zone/on-index.mjs tests/dive/camroll.mjs
// The diver swims (W held) while the view turns steadily one way and then the other, over a reef at 6 m and in blue
// water over the deep (where bluewater.js used to add its own slow roll). Every step the camera's right vector must be
// level: its height is the sine of the roll. Fails on more than 0.1 degree.
// TW_BEFORE=<dir>: serve camera.js and bluewater.js from that directory (the old code rolled by up to about 3.5 degrees).
import { open } from './harness.mjs';
import { readFileSync } from 'fs';
const LIMIT = 0.1;   // degrees
const B = process.env.TW_BEFORE, override = B ? Object.fromEntries(['camera.js', 'bluewater.js'].map((f) => [f, readFileSync(B + '/' + f, 'utf8')])) : {};
const h = await open('index.html', 'play=1&mute=1', { override });
h.page.setDefaultTimeout(240000);
let worst = 0, fails = 0;
for (const [nm, x, z, y] of [['reef', 60, -84, -6], ['blue', 0, -850, -20]]) {
  await h.go(x, y, z, 0, 0.1, 2);
  await h.page.keyboard.down('w');
  const r = await h.ev(async () => {
    const THREE = await import('three');
    const tw = window.__tw, R = new THREE.Vector3();
    let max = 0, yaw = 0;
    for (let k = 0; k < 160; k++) {
      yaw += (k < 80 ? 1 : -1) * 1.6 * 0.05;   // turning at 1.6 rad/s, then back
      tw.cam.reset(yaw);
      tw.advance(0.05);
      // the camera's right vector: its height is the sine of the roll
      R.set(1, 0, 0).applyQuaternion(tw.camera.quaternion);
      max = Math.max(max, Math.abs(Math.asin(Math.max(-1, Math.min(1, R.y)))) * 180 / Math.PI);
    }
    return { max: +max.toFixed(3), mode: tw.player.mode, under: tw.dive.under };
  });
  await h.page.keyboard.up('w');
  const ok = r.max <= LIMIT && r.under;
  if (!ok) fails++; worst = Math.max(worst, r.max);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${nm.padEnd(5)} largest camera roll ${r.max} deg (limit ${LIMIT})  mode ${r.mode}${r.under ? '' : ', NOT under water'}`);
}
console.log(h.errors.length ? 'CONSOLE:\n' + h.errors.join('\n') : 'no console errors');
await h.browser.close();
if (fails || h.errors.length) { console.log(`camroll: ${fails} failure(s)`); process.exit(1); }
console.log(`camroll: ALL PASS (largest roll ${worst} deg)`);
