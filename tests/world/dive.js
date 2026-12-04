// Seabed detail near a diver and the look of zone floors (run with tests/world/run.mjs index-world.html play=1 8000 tests/world/dive.js).
const tw = window.__tw; tw.freeze = true; const W = tw.world, r = tw.renderer;
const res = {};
async function dive(name, x, z, above = 4, face = 0) {
  const g = W.groundAt(x, z);
  tw.boat.position.set(x + 25, 0, z + 25); tw.boat.speed = 0;
  tw.player.setMode('dive', { x, y: g + above, z, facing: face }); tw.player.velocity.set(0, 0, 0);
  tw.advance(3);
  tw.player.setMode('dive', { x, y: g + above, z, facing: face }); tw.player.velocity.set(0, 0, 0); tw.advance(0.2);
  r.render(tw.scene, tw.camera);
  const T = W._tiles; let finest = 1e9; T.group.children.forEach((m) => { if (m.visible) { const n = m.userData.node; if (Math.abs(n.x - x) <= n.size / 2 && Math.abs(n.z - z) <= n.size / 2) finest = Math.min(finest, n.size); } });
  res[name] = { ground: +g.toFixed(1), zone: (await import('/atlas.js')).zoneAt(x, z).kind, tileUnderDiver: finest, cellM: finest / 32, calls: r.info.render.calls, tris: r.info.render.triangles };
  await shot('dive-' + name);
}
await dive('kelp', -4300 + 420, -1900 + 300);
await dive('wreckplain', 3100 + 200, -3200 - 150);
await dive('flats', 2300 - 560, 2500 - 300, 0.6);
await dive('open', 3000, 1200, 6);
return res;
