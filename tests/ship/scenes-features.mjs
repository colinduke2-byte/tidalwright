// Feature shots: reefed, anchored (above and below water), night, gale, knockdown, swimming beside the boat (rig fade).
const pre = `
const { boat, camera, ocean, state, advance, player, cam, world, sky } = __tw;
const DAY = 24 * 60;
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
const live = async (ms) => { __tw.freeze = false; await new Promise((r) => setTimeout(r, ms)); __tw.freeze = true; };
`;
export default [
  { name: '10-setup', shot: false, js: pre + `boat.position.set(160, 0, -260); boat.heading = 2.2; boat.autoTrim = true; advance(15); return { speed: boat.speed };` },
  { name: '11-reef1', js: pre + `boat.reef = 1; advance(10); look(-15, 3.2, 1.0, 0, 3.6, 0.2, 38); return { status: boat.status, speed: boat.speed, heel: boat.heel };` },
  { name: '12-reef2', js: pre + `boat.reef = 2; advance(10); look(-15, 3.2, 1.0, 0, 3.6, 0.2, 38); return { status: boat.status, speed: boat.speed, heel: boat.heel };` },
  { name: '13-reef3', js: pre + `boat.reef = 3; advance(10); look(-15, 3.2, 1.0, 0, 3.6, 0.2, 38); return { status: boat.status, speed: boat.speed, heel: boat.heel };` },
  { name: '14-reef3-close', js: pre + `look(-6, 3.4, -3.5, 0, 2.6, 0.3, 42);` },
  { name: '20-gale-full', js: pre + `boat.reef = 0; advance(8); ocean.setWeather({ windSpeed: 19, wave: 3, chop: 2 }); advance(9); look(-16, 3.5, 3, 0, 3.2, 0.2, 40); return { heel: boat.heel, roll: boat.group.rotation.z, broach: boat.broaching, hint: boat.sailHint, speed: boat.speed };` },
  { name: '21-gale-reefed', js: pre + `boat.reef = 3; advance(14); look(-16, 3.5, 3, 0, 3.2, 0.2, 40); return { heel: boat.heel, roll: boat.group.rotation.z, broach: boat.broaching, hint: boat.sailHint, speed: boat.speed };` },
  { name: '22-knockdown', js: pre + `ocean.setWeather({ windSpeed: 7, wave: 1, chop: 1 }); boat.reef = 0; advance(20); const h = boat.heading; boat.knock(-Math.cos(h), Math.sin(h), 1.3); advance(0.6); look(-3, 3.0, -13, 0, 2.2, 0, 42); return { roll: boat.group.rotation.z, speed: boat.speed, wet: boat.wetness };` },
  { name: '23-after-knockdown', js: pre + `advance(4); look(-3, 3.0, -13, 0, 2.2, 0, 42); return { roll: boat.group.rotation.z, speed: boat.speed };` },
  { name: '30-anchored', js: pre + `boat.position.set(60, 0, -150); boat.speed = 1.5; advance(1); const r = boat.setAnchor(true); advance(45); look(-9, 3.0, 9, 0, 1.6, 2.5, 42); return { r, state: boat.anchorState, depth: boat.anchorPoint.depth, speed: boat.speed, twa: boat.twa, ground: world.groundAt(boat.position.x, boat.position.z) };` },
  { name: '31-anchored-bow', js: pre + `look(2.6, 1.9, 7.5, 0.1, 0.6, 3.9, 40);` },
  { name: '32-anchor-on-bottom', js: pre + `const A = boat.anchorPoint; camera.position.set(A.x + 3.2, -A.depth + 1.5, A.z + 2.5); camera.fov = 50; camera.updateProjectionMatrix(); camera.lookAt(A.x, -A.depth + 0.8, A.z); const d0 = __tw.SHARED_dive; return { x: A.x, z: A.z };` },
  { name: '33-anchor-drop', js: pre + `boat.setAnchor(false); advance(14); const st0 = boat.anchorState; boat.setAnchor(true); advance(0.7); look(3.2, 1.4, 6.6, 0.1, 0.2, 3.9, 44); return { afterRaise: st0, now: boat.anchorState };` },
  { name: '40-night', js: pre + `boat.setAnchor(false); advance(14); boat.position.set(160, 0, -260); boat.heading = 2.2; state.g.time = 22.5 / 24 * (state.g.time / state.hour() * 24); advance(20); look(-11, 2.6, -6.5, 0, 2.8, 0.2, 42); return { hour: state.hour(), night: state.isNight() };` },
  { name: '41-night-side', js: pre + `look(-13, 2.2, 3, 0, 3.4, 0.3, 40);` },
  { name: '50-swim-behind-rig', js: pre + `state.g.time = 10 / 24 * (state.g.time / state.hour() * 24); boat.crewed = true; advance(1); const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
      player.setMode('swim', { x: p.x + 3.0 * c + 1.2 * s, z: p.z - 3.0 * s + 1.2 * c, facing: h - Math.PI / 2 }); cam.reset(h - Math.PI / 2, 0.35); cam.settle?.(); await live(5000); return { fade: boat.rigFade, mode: player.mode, hoist: boat.hoist };` },
  { name: '51-swim-clear', js: pre + `const h = boat.heading; cam.reset(h + Math.PI / 2, 0.35); cam.settle?.(); await live(5000); return { fade: boat.rigFade };` },
];
