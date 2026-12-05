import { pre as p0 } from './b3.mjs';
export const pre = p0 + `
const trader = (i) => { const S = __tw.town.sails[i]; const isl = world.islands.find(r => r.id === S.bound); const dx = isl.x - S.x, dz = isl.z - S.z, d = Math.hypot(dx, dz); return { S, ux: dx / d, uz: dz / d }; };
const nearTrader = (i, side, up, ahead = 0, fov = 45) => { const { S, ux, uz } = trader(i); const px = uz, pz = -ux; camera.position.set(S.x + px * side + ux * ahead, up, S.z + pz * side + uz * ahead); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(S.x, 3, S.z); boat.viewFade(camera.position, null, false, 0.016); return S; };
const park = (i) => { const { S, ux, uz } = trader(i); boat.position.set(S.x - ux * 120 + uz * 60, 0, S.z - uz * 120 - ux * 60); boat.speed = 0; advance(2); };
`;
export const scenes = [
  { name: 'trader-day-abeam', js: `own(0); sea('calm', 11, 3); park(0); advance(0.1); const S = nearTrader(0, 26, 6); return { S, sails: __tw.town.sails };` },
  { name: 'trader-day-close', js: `const S = nearTrader(0, 12, 3.5); return S;` },
  { name: 'trader-day-bow', js: `const S = nearTrader(0, 8, 2.5, 30, 50); return S;` },
  { name: 'trader-storm-abeam', js: `sea('storm', 11, 3); advance(90); park(0); const S = nearTrader(0, 26, 6); return { w: __tw.ocean.wind };` },
  { name: 'trader-night', js: `sea('calm', 22.5, 3); park(0); const S = nearTrader(0, 26, 6); return S;` },
  { name: 'trader-far', js: `sea('calm', 11, 3); park(0); const S = nearTrader(0, 500, 8, 0, 35); return S;` },
  { name: 'buoys-calm', js: `sea('calm', 11, 3); const W = __tw.town.layout.W; const w = W(30, -6); boat.position.set(w.x, 0, w.z - 40); advance(3); at(w.x + 4, 2.2, w.z - 7, w.x, 0, w.z, 50); return { w, g: world.groundAt(w.x, w.z) };` },
  { name: 'buoys-storm', js: `sea('storm', 11, 3); advance(90); const W = __tw.town.layout.W; const w = W(30, -6); at(w.x + 4, 2.2, w.z - 7, w.x, 0, w.z, 50); return { h: __tw.ocean.heightAt(w.x, w.z, __tw.clock.t) };` },
];
