// Screenshots of the damage looks on all six boats into p4shots/damage/:
//   node --import ./tests/zone/on-index.mjs tests/damage/shots.mjs [label]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/damage', { recursive: true });
const label = process.argv[2] || 'now';
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 600)));
const info = await h.ev(async () => {
  const tw = __tw, { yard, state, boat, world } = tw; tw.freeze = true; tw.noRender = true; state.g.money = 1e6;
  boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); tw.advance(0.2);
  for (let t = 1; t < 6; t++) { yard.buyTier(t); tw.advance(0.2); }
  return { owned: yard.record.owned };
});
console.log('owned', JSON.stringify(info));
const dist = [15, 19, 25, 31, 12, 12], mid = [0.5, 1.6, 3.4, 5.4, 0.3, 0.2];
const shoot = async (name, t, side, close) => {
  await h.page.evaluate(`(async () => { const tw = __tw, { boat, camera, yard, damage, world } = tw; tw.freeze = true; tw.noRender = false;
    if (yard.record.tier !== ${t}) { boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); boat.speed = 0; yard.buyTier(${t}); tw.advance(0.3); }
    boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0;
    const w = yard.wear(${t}); if (w.hull < 40) yard.addWear('hull', 40 - w.hull); if (w.sail < 60) yard.addWear('sail', 60 - w.sail);
    damage.debug.rebuild(); tw.advance(0.2); tw.advance(0.2);
    const hd = boat.heading, c = Math.cos(hd), s = Math.sin(hd), p = boat.position, W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
    if (${close}) {   // straight at a scuff, from outside the hull
      const g = boat.group.children.find((q) => q.name === 'damage-decals'), m = g.children[${side > 0 ? 0 : 1}] || g.children[0], V = camera.position.constructor, Q = camera.quaternion.constructor;
      const wp = m.getWorldPosition(new V()), n = new V(0, 0, 1).applyQuaternion(m.getWorldQuaternion(new Q()));
      camera.position.copy(wp).addScaledVector(n, ${[3.2, 4, 5, 6, 2.4, 2.4][t]}).add(new V(0, 0.8, 0)); camera.fov = 40; camera.updateProjectionMatrix(); camera.lookAt(wp);
    } else {
      const D = ${dist[t]}, sd = ${side};
      camera.position.set(...W(sd * D, 3.0 + ${t} * 0.35, ${mid[t]} + 1)); camera.fov = 42; camera.updateProjectionMatrix(); camera.lookAt(...W(0, 2.5 + 0.4 * ${t}, ${mid[t]}));
    }
    boat.viewFade(camera.position, null, false, 0.016); })()`);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/damage/${label}-t${t}-${name}.png` });
  console.log('shot', t, name, JSON.stringify(await h.ev(() => ({ dec: __tw.damage.debug.decals, mats: __tw.damage.debug.sailMats, v: __tw.damage.view() }))));
};
for (let t = 0; t < 6; t++) { await shoot('side', t, -1, false); await shoot('hull', t, 1, true); }
console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
await h.close();
