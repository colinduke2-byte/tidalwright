// Reaction sequences: the diver approaches each creature; frames are captured over time and combined into contact sheets.
import { open } from './lib.mjs';
import { execFileSync } from 'child_process';
const only = process.argv[2];
const { browser, page, logs } = await open('play=1&mode=dive&hour=' + (process.env.HOUR || '10'));
await page.evaluate(() => {
  const tw = window.__tw, S = tw.reefLife.systems, A = tw.reefLife.anchors, g = (x, z) => tw.world.groundAt(x, z);
  tw.boatMarker.update = () => {}; const bm = tw.scene.getObjectByName('boat-marker'); if (bm) bm.visible = false;
  tw.advance(3);
  // move the diver in a straight line from a to b over secs (fixed steps), then optionally hold
  window.__move = (a, b, secs) => {
    const n = Math.max(1, Math.round(secs * 30));
    for (let i = 1; i <= n; i++) { const u = i / n; tw.player.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u); tw.player.velocity?.set(0, 0, 0); tw.player.breath = 1; tw.advance(1 / 30); }
  };
  window.__hold = (p, secs) => window.__move(p, p, secs);
  window.__cam = (t, d, yaw, pitch) => {
    const c = tw.camera;
    c.position.set(t[0] + Math.sin(yaw) * Math.cos(pitch) * d, t[1] + Math.sin(pitch) * d, t[2] + Math.cos(yaw) * Math.cos(pitch) * d);
    c.lookAt(t[0], t[1], t[2]); c.updateMatrixWorld();
    tw.reefLife.update(1e-4, tw.clock.t, tw.player.position, tw.player.mode);
  };
  const an = A.anemones[0], hd = S.swarms.heads[0], mh = S.morays.holes[0], cr = S.crabs.state[0], oc = S.octopus.state, ry = S.rays.state[0], pf = S.puffers.state[0];
  const eelC = (() => { const it = S.eels; return it; })();
  void eelC;
  const sand = A.sand.find(() => true);
  const eelCol = (() => { const k = S.eels.mesh.instanceMatrix.array; return [k[12], k[13], k[14]]; })();
  // each: target (camera look), camera dist/yaw/pitch, diver start, diver end, approach seconds
  const T = (x, y, z) => [x, y, z];
  // The diver comes from behind the subject (as seen from the camera), so it never blocks the view.
  const plan = (t, d, far, near, secs, yaw = 0.7, pitch = 0.6, up = 0.8) => {
    const bx = -Math.sin(yaw), bz = -Math.cos(yaw), sx = Math.cos(yaw) * 0.35, sz = -Math.sin(yaw) * 0.35;
    return { t, d, yaw, pitch, secs, from: T(t[0] + (bx + sx) * far, t[1] + up + 0.6, t[2] + (bz + sz) * far), to: T(t[0] + bx * near, t[1] + up, t[2] + bz * near) };
  };
  const crab = S.crabs.state.find((c) => !c.hm.rock) ?? S.crabs.state[0]; crab.mode = 0; crab.timer = 30;
  ry.mode = 'rest'; ry.timer = 60; ry.y = tw.world.groundAt(ry.x, ry.z) - 0.02; ry.speed = 0; ry.bury = 1;
  pf.timer = 30; pf.tx = pf.x; pf.ty = pf.y; pf.tz = pf.z;
  window.__plans = {
    clownfish: plan(T(an.x, an.y + 0.4, an.z), 3, 8, 1.2, 6, 0.7, 0.95, 0.5),
    swarm: { t: T(hd.x, hd.y + 1.2, hd.z), d: 7, yaw: 0.7, pitch: 0.7, from: T(hd.x - 8, hd.y + 1.3, hd.z + 2), to: T(hd.x + 8, hd.y + 1.3, hd.z - 2), secs: 6 },
    gardeneels: plan(T(eelCol[0], eelCol[1] + 0.4, eelCol[2]), 6, 10, 0.8, 6, 0.7, 0.6, 1.6),
    moray: { ...plan(T(mh.x + mh.nx * 0.5, mh.y, mh.z + mh.nz * 0.5), 3.2, 8, 1.4, 5, Math.atan2(mh.nx, mh.nz) + 0.6, 0.45, 0.4) },
    crab: plan(T(crab.x, crab.y + 0.1, crab.z), 3.5, 7, 1.0, 5, 0.7, 1.35, 0.9),
    octopus: plan(T(oc.x, oc.y + 0.2, oc.z), 9, 7, 1.5, 2.4, 0.7, 1.15, 0.6),
    stingray: plan(T(ry.x, ry.y + 0.2, ry.z), 6, 9, 1.5, 5, 0.7, 1.4, 1.0),
    puffer: plan(T(pf.x, pf.y, pf.z), 3.5, 6, 0.7, 4, 0.7, 0.5, 0.1),
  };
  void sand; void g;
});
const plans = await page.evaluate(() => Object.keys(window.__plans));
const dir = 'p2shots/life';
for (const name of plans) {
  if (only && !only.split(',').includes(name)) continue;
  const frames = [];
  const snap = async (label) => {
    await page.evaluate((name) => { const P = window.__plans[name]; window.__cam(P.t, P.d, P.yaw, P.pitch); }, name);
    await page.waitForTimeout(2600);
    const f = `${dir}/_f-${name}-${frames.length}.png`; await page.screenshot({ path: f }); frames.push([f, label]);
  };
  await page.evaluate((name) => { const P = window.__plans[name]; window.__hold(P.from, 1); }, name);
  await snap('before: diver away');
  await page.evaluate((name) => { const P = window.__plans[name]; window.__move(P.from, [(P.from[0] + P.to[0]) / 2, (P.from[1] + P.to[1]) / 2, (P.from[2] + P.to[2]) / 2], P.secs / 2); }, name);
  await snap('diver approaching');
  await page.evaluate((name) => { const P = window.__plans[name]; window.__move([(P.from[0] + P.to[0]) / 2, (P.from[1] + P.to[1]) / 2, (P.from[2] + P.to[2]) / 2], P.to, P.secs / 2); window.__hold(P.to, 0.6); }, name);
  await snap('diver close');
  await page.evaluate((name) => { const P = window.__plans[name]; window.__hold(P.to, 2.5); }, name);
  await snap('+2.5 s');
  await page.evaluate((name) => { const P = window.__plans[name]; window.__move(P.to, P.from, 3); window.__hold(P.from, 9); }, name);
  await snap('diver left, +12 s');
  execFileSync('python3', ['tests/life/sheet.py', `${dir}/react-${name}.png`, name, ...frames.flat()]);
  console.log('sheet', name);
}
console.log(logs.slice(0, 5).join('\n') || 'no console errors');
await browser.close();
