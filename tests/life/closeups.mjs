// Close-up of each creature: freeze the sim, place the camera by hand, render.
import { open } from './lib.mjs';
const only = process.argv[2];
const { browser, page, logs } = await open('play=1&mode=dive&hour=' + (process.env.HOUR || '10'));
await page.evaluate(() => {
  const tw = window.__tw;
  tw.advance(4);
  window.__cam = (x, y, z, dist, yaw, pitch) => {
    const c = tw.camera, L = tw.reefLife;
    c.position.set(x + Math.sin(yaw) * Math.cos(pitch) * dist, y + Math.sin(pitch) * dist, z + Math.cos(yaw) * Math.cos(pitch) * dist);
    c.lookAt(x, y, z); c.updateMatrixWorld();
    if (window.__diverAway !== false) tw.player.position.set(x + 9, Math.min(y + 1, -0.6), z + 6);
    L.update(1 / 30, tw.clock.t, tw.player.position, tw.player.mode);
  };
  window.__where = () => {
    const S = tw.reefLife.systems, A = tw.reefLife.anchors;
    const an = A.anemones[0], h = S.morays.holes[0], s = A.sand[0], hd = S.shrimp.heads[0];
    const nud = S.bottom.kinds.find((k) => k.name === 'nudibranch').items[0], urch = S.bottom.kinds.find((k) => k.name === 'urchin').items[0];
    const star = S.bottom.kinds.find((k) => k.name === 'starfish').items[0], cuc = S.bottom.kinds.find((k) => k.name === 'cucumber').items[0];
    const c = S.crabs.state[0], o = S.octopus.state, t = S.turtles.state[0], r = S.rays.state[0], p = S.puffers.state[0], b = S.boxfish.state[0];
    return {
      clownfish: [an.x, an.y + 0.4, an.z, 3.2], moray: [h.x + h.nx * 0.5, h.y, h.z + h.nz * 0.5, 3, Math.atan2(h.nx, h.nz), 0.45], gardeneels: [s.x, world_g(s.x, s.z) + 0.3, s.z, 5],
      crab: [c.x, c.y, c.z, 2], octopus: [o.x, o.y, o.z, 3], turtle: [t.x, t.y, t.z, 4], stingray: [r.x, r.y, r.z, 4], shrimp: [hd.x, hd.y, hd.z, 2.5],
      puffer: [p.x, p.y, p.z, 2], boxfish: [b.x, b.y, b.z, 2], nudibranch: [nud.x, nud.y, nud.z, 1.3], urchin: [urch.x, urch.y, urch.z, 1.6],
      starfish: [star.x, star.y, star.z, 1.6], cucumber: [cuc.x, cuc.y, cuc.z, 1.6], swarm: [A.heads[0].x, A.heads[0].y + 1, A.heads[0].z, 9],
    };
    function world_g(x, z) { return tw.world.groundAt(x, z); }
  };
});
const where = await page.evaluate(() => window.__where());
for (const [name, [x, y, z, d, yaw = 0.7, pitch = 0.55]] of Object.entries(where)) {
  if (only && !only.split(',').includes(name)) continue;
  await page.evaluate(([x, y, z, d, yaw, pitch]) => window.__cam(x, y, z, d, yaw, pitch), [x, y, z, d, yaw, pitch]);
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `p2shots/life/${process.env.PREFIX || 'close'}-${name}.png` });
  console.log(name, x.toFixed(1), y.toFixed(1), z.toFixed(1));
}
console.log(logs.slice(0, 5).join('\n') || 'no console errors');
await browser.close();
