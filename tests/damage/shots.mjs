// Screenshots of the damage looks into p4shots/damage/: node --import ./tests/zone/on-index.mjs tests/damage/shots.mjs [label]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/damage', { recursive: true });
const label = process.argv[2] || 'now';
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 600)));
const scene = async (name, setup, cam) => {
  await h.page.evaluate(`(async () => { const tw = __tw, { boat, camera, yard, damage } = tw; tw.freeze = true; tw.noRender = false;
    boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0; ${setup}; damage.debug.rebuild(); tw.advance(0.2); tw.advance(0.2);
    const hd = boat.heading, c = Math.cos(hd), s = Math.sin(hd), p = boat.position, W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
    const [dx, dy, dz, tx, ty, tz, fov] = ${JSON.stringify(cam)};
    camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016); })()`);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/damage/${label}-${name}.png` });
  console.log('shot', name);
};
const worn = "yard.addWear('hull', 40); yard.addWear('sail', 60); state = tw.state;";
await scene('hull-starboard', "yard.addWear('hull', 40)", [-9, 2.2, 0.5, 0, 0.5, 0.5, 40]);
await scene('hull-port', "yard.addWear('hull', 40)", [9, 2.2, 0.5, 0, 0.5, 0.5, 40]);
await scene('sail-main-side', "yard.addWear('sail', 60)", [-9, 4, -1, 0, 4.4, -1, 55]);
await scene('sail-main-other', "yard.addWear('sail', 60)", [9, 4, -1, 0, 4.4, -1, 55]);
await scene('sail-light', "yard.addWear('sail', 20)", [-9, 4, -1, 0, 4.4, -1, 55]);
await scene('all-quarter', "yard.addWear('hull', 55); yard.addWear('sail', 55); tw.state.g.dmg.boats[0].water = 55; tw.state.g.dmg.boats[0].holes = 1; tw.state.g.dmg.boats[0].fray = 40", [-13, 4.5, -8, 0, 3.0, 0.5, 48]);
console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
await h.close();
