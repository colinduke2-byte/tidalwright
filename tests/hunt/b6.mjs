import { pre as p0 } from './b3.mjs';
export const pre = p0 + `
const park = (x, z, hd) => { boat.position.set(x, 0, z); boat.heading = hd; boat.speed = 0; advance(2); };
const DOCKS = [['home', 1, -49, 3.14], ['atoll', 1827, -1100, 3.14], ['cliffs', -1528, -3118, 0], ['cays', 4179, -308, 0], ['whale', 567, 5365, 3.14]];
`;
export const scenes = [];
for (const t of [0, 3]) for (const [id, x, z, hd] of [['home', 1, -49, 3.14], ['atoll', 1827, -1100, 3.14], ['whale', 567, 5365, 3.14]]) {
  scenes.push({ name: `t${t}-dock-${id}`, js: `own(${t}); sea('calm', 11, 2); player.setMode('helm'); park(${x} + 4.5, ${z} + (${hd} ? -6 : 6), ${hd}); advance(3); look(-dist[${t}]*0.9, 6, -dist[${t}]*0.2, 0, 1.5, 0, 50); return { gx: world.groundAt(${x}, ${z}), bx: boat.position.x, bz: boat.position.z };` });
}
for (const t of [0, 2, 3]) {
  scenes.push({ name: `t${t}-night-lamps`, js: `own(${t}); yard.buyUp('lights'); sea('calm', 22.5, 4); advance(4); look(dist[${t}] * 0.5, 4.5, -dist[${t}] * 0.6, 0, 3.0, mid[${t}], 48); return info();` });
  scenes.push({ name: `t${t}-night-helm`, js: `cam.reset(boat.heading); cam.settle(); advance(2); return info();` });
}
for (const [t, D] of [[3, 120], [3, 900], [0, 350]]) {
  scenes.push({ name: `t${t}-far${D}`, js: `own(${t}); sea('calm', 11, 6); look(-${D}, 4, 0, 0, 3, 0, 30); return ${D};` });
}
scenes.push({ name: 'sounder', js: `own(2); yard.buyUp('sonar'); yard.buyUp('sonar'); sea('calm', 11, 6); player.setMode('helm'); advance(10); cam.reset(boat.heading); cam.settle(); advance(3); return yard.record.up;` });
scenes.push({ name: 'map', js: `__tw.map && (__tw.map.open ? __tw.map.open() : null); return Object.keys(__tw.map || {}).join(',');` });
