import { pre as p0 } from './b1.mjs';
export const pre = p0 + `
const mid = [0.5, 1.6, 3.4, 5.4], dist = [15, 19, 25, 31];
const shallow = (d0 = 7) => { const hd = boat.heading; for (let r = 40; r < 200; r += 4) for (let a = 0; a < 6.28; a += 0.2) { const x = Math.sin(a) * r, z = Math.cos(a) * r - 25; const g = world.groundAt(x, z); if (g < -d0 + 1 && g > -d0 - 1.5) { boat.position.set(x, 0, z); return -g; } } return null; };
const at = (x, y, z, tx, ty, tz, fov = 45) => { camera.position.set(x, y, z); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(tx, ty, tz); boat.viewFade(camera.position, null, false, 0.016); };
`;
export const scenes = [];
for (let t = 0; t < 4; t++) {
  scenes.push({ name: `t${t}-anchor-set`, js: `own(${t}); weather.force('breezy'); player.setMode('helm'); const d = shallow(7); boat.heading = 1; boat.speed = 0; boat.autoTrim = true; advance(2); const r = boat.setAnchor(true); advance(25); look(dist[${t}]*0.5, 3.5, dist[${t}]*0.9, 0, 0.5, mid[${t}]*1.2+${t}*2, 50); return { d, r, st: boat.anchorState, ap: boat.anchorPoint, kn: boat.speed };` });
  scenes.push({ name: `t${t}-anchor-bowlow`, js: `look(dist[${t}]*0.15, 1.2, dist[${t}]*0.75, 0, 0.5, mid[${t}]*2+${t}*3, 55); return boat.anchorState;` });
  scenes.push({ name: `t${t}-anchor-under`, js: `const p = boat.anchorPoint; at(boat.position.x + 6, -2.5, boat.position.z + 6, boat.position.x, -3, boat.position.z + 10, 60); return p;` });
  scenes.push({ name: `t${t}-weigh`, js: `boat.setAnchor(false); advance(2.5); look(dist[${t}]*0.15, 2.5, dist[${t}]*0.9, 0, 0.5, mid[${t}]*2+${t}*3, 55); return { st: boat.anchorState, ap: boat.anchorPoint };` });
  scenes.push({ name: `t${t}-reef1`, js: `own(${t}); sea('breezy', 11, 6); boat.heading = __tw.ocean.wind.dir + Math.PI - 1.57; boat.reef = 1; advance(14); look(dist[${t}] * 0.5, 4.5, -dist[${t}] * 0.6, 0, 3.0 + ${t}*0.4, mid[${t}], 42); return info();` });
  scenes.push({ name: `t${t}-reef3`, js: `boat.reef = 3; advance(25); look(dist[${t}] * 0.5, 4.5, -dist[${t}] * 0.6, 0, 3.0 + ${t}*0.4, mid[${t}], 42); return { r: boat.reef };` });
  scenes.push({ name: `t${t}-row`, js: `own(${t}); sea('calm', 11, 4); const r = __tw.rowing.toggle(__tw.clock.t); advance(8); look(dist[${t}] * 0.5, 4.5, -dist[${t}] * 0.6, 0, 1.5, mid[${t}], 42); return { r, out: __tw.rowing.out, kn: boat.speed };` });
}
