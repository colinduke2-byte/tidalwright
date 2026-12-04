// Solo play through the real keys (X anchor, R reef) at the home dock, plus render numbers. Run on index.html or index-ship.html.
const pre = `const { boat, camera, ocean, state, advance, player, cam, world, renderer, scene, pressed, keys } = __tw;
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
const key = (c, s = 0.2) => { pressed.add(c); advance(1 / 30); pressed.delete(c); advance(s); };
const msg = () => player.message;
`;
export default [
  { name: '60-at-the-dock', js: pre + `advance(1); look(-9, 3.5, -8, 0, 2.4, 0.5, 42); return { mode: player.mode, pos: boat.position.toArray().map((v) => +v.toFixed(1)) };` },
  { name: '61-info', shot: false, js: pre + `
      let boatTris = 0, boatCalls = 0, sailorTris = 0;
      const cap = boat.debug.model.captain;
      boat.group.traverse((o) => { if (!o.isMesh || !o.visible) return; let inCap = false; for (let p = o; p; p = p.parent) if (p === cap) inCap = true;
        const n = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
        if (inCap) sailorTris += n; else { boatTris += n; boatCalls++; } });
      renderer.info.autoReset = true; renderer.render(scene, camera);
      return { boatTrianglesInGroup: Math.round(boatTris), boatDrawCalls: boatCalls, helmSailorTriangles: Math.round(sailorTris), apiTriangles: boat.triangles, frame: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles } };` },
  { name: '62-keys', shot: false, js: pre + `
      const out = [];
      keys.add('KeyW'); advance(12); keys.delete('KeyW'); out.push(['sailed off', +boat.speed.toFixed(2)]);
      key('KeyR'); out.push(['R', boat.reef, msg()]); key('KeyR'); key('KeyR'); out.push(['R R', boat.reef, msg()]); key('KeyR'); out.push(['R', boat.reef, msg()]);
      key('KeyX', 1); out.push(['X', boat.anchorState, msg()]);
      advance(40); out.push(['40 s later', boat.anchorState, +boat.speed.toFixed(2), +boat.hoist.toFixed(2), boat.status]);
      const p0 = boat.position.clone();
      key('KeyE', 2); out.push(['E overboard', player.mode]); advance(30); out.push(['boat moved while swimming 30 s', +p0.distanceTo(boat.position).toFixed(2), boat.anchorState]);
      player.setMode('helm'); advance(1);
      key('KeyX', 1); out.push(['X', boat.anchorState, msg()]); advance(20); out.push(['20 s later', boat.anchorState, +boat.hoist.toFixed(2), +boat.speed.toFixed(2)]);
      return out;` },
];
