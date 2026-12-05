export const pre = `
const { boat, camera, advance, player, yard, state, weather, world, cam } = __tw;
__tw.freeze = true; state.g.money = 1e7;
const own = (t) => { boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); const r = yard.buyTier(t); advance(0.2); return r; };
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
const sea = (kind, hour = 11, sec = 14, hd = 2.2) => { weather.force(kind); state.g.time = hour * 50; advance(1); player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = hd; boat.anchorState === 'set' && boat.toggleAnchor(); boat.autoTrim = true; advance(sec); };
const info = () => ({ kn: +(boat.speed * 1.944).toFixed(1), heading: +boat.heading.toFixed(2), tier: yard.record.tier, anchor: boat.anchorState, wind: __tw.ocean.wind });
`;
export const scenes = [];
for (let t = 0; t < 4; t++) for (const w of ['calm', 'breezy', 'storm']) {
  scenes.push({ name: `t${t}-${w}-helm`, js: `own(${t}); sea('${w}', 11, 25); cam.reset(boat.heading); cam.settle(); advance(2); return info();` });
}
