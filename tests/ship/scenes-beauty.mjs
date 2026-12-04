// Beauty shots of the ship. Helper `look(dx, dy, dz, tx, ty, tz)`: camera offset and target in boat space (+z bow, +x port).
const pre = `
const { boat, camera, ocean, state, advance, player } = __tw;
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
`;
export default [
  { name: '00-setup', shot: false, js: pre + `boat.position.set(160, 0, -260); boat.heading = 2.2; boat.autoTrim = true; advance(20); return { speed: boat.speed, heel: boat.heel, tris: boat.triangles };` },
  { name: '01-side', js: pre + `look(-15, 3.2, 1.0, 0, 3.6, 0.2, 38);` },
  { name: '02-side-port', js: pre + `look(13, 2.4, 4, 0, 3.6, 0.2, 40);` },
  { name: '03-stern', js: pre + `look(-2.5, 2.6, -11, 0, 2.8, 0, 42);` },
  { name: '04-transom-close', js: pre + `look(-1.2, 1.5, -6.2, -0.1, 1.0, -3, 40);` },
  { name: '05-bow', js: pre + `look(5, 2.2, 12, 0, 3.2, 1, 42);` },
  { name: '06-deck-close', js: pre + `look(-3.2, 4.2, -5.5, 0, 1.0, 0.3, 45);` },
  { name: '07-above', js: pre + `look(-4, 16, -6, 0, 1, 0.5, 40);` },
  { name: '08-helm-view', js: pre + `camera.fov = 45; camera.updateProjectionMatrix(); __tw.cam.zoom = 0.6; __tw.cam.reset(boat.heading); __tw.freeze = false; await new Promise((r) => setTimeout(r, 6000)); __tw.freeze = true;` },
  { name: '08b-far-lod', js: pre + `look(-70, 14, -20, 0, 3, 0, 30); return { detailShown: boat.detailShown, tris: boat.triangles };` },
  { name: '08c-foredeck', js: pre + `look(-2.2, 2.6, 5.6, 0.1, 0.9, 2.6, 44); return { detailShown: boat.detailShown };` },
  { name: '08d-cockpit', js: pre + `look(1.6, 2.5, -4.6, -0.1, 0.9, -1.4, 46);` },
  { name: '09-masthead', js: pre + `look(-5, 8.5, -3.5, 0, 7.6, 1.2, 40);` },
];
