import { pre as p0 } from './b1.mjs';
export const pre = p0 + `
const mid = [0.5, 1.6, 3.4, 5.4], dist = [15, 19, 25, 31];
const pt = (T, tier, w = 'breezy', sec = 9) => { sea(w, 11, 6); boat.heading = __tw.ocean.wind.dir + Math.PI - T; boat.autoTrim = true; advance(sec); };
`;
export const scenes = [];
const pts = [['irons', 0], ['close', 0.75], ['beam', 1.57], ['broad', 2.4], ['run', 3.1], ['beamS', -1.57]];
for (let t = 0; t < 4; t++) for (const [n, T] of pts) {
  scenes.push({ name: `t${t}-${n}`, js: `own(${t}); pt(${T}, ${t}); look(${n === 'irons' ? '' : ''}dist[${t}] * 0.5 * (${T} < 0 ? -1 : 1), 4.5, -dist[${t}] * 0.6, 0, 3.0 + ${t}*0.4, mid[${t}], 42); return info();` });
}
