import { pre as p0 } from './b3.mjs';
export const pre = p0 + `
import('three').catch(()=>{});
const halfLen = () => { const g = boat.group; const old = boat.heading; const bb = { minZ: 1e9, maxZ: -1e9 }; return null; };
const sternZ = [-3.6, -4.6, -6.2, -8.0];
`;
export const scenes = [];
for (let t = 0; t < 4; t++) {
  scenes.push({ name: `t${t}-transom`, js: `own(${t}); sea('calm', 11, 3); boat.speed = 0; look(-0.15, 1.7, sternZ[${t}] - 4.5, -0.15, 0.7, sternZ[${t}], 40); return info();` });
  scenes.push({ name: `t${t}-transom-q`, js: `look(-4.5, 2.2, sternZ[${t}] - 3, -0.15, 0.7, sternZ[${t}], 40); return 1;` });
  scenes.push({ name: `t${t}-vane`, js: `look(1.5, 5.5, sternZ[${t}] - 2.5, 0, 3.2, sternZ[${t}] + 2, 55); return 1;` });
}
