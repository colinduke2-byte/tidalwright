// renderer.info at home, mid-sea and next to big islands, with the helm camera tilted up to the horizon (worst case:
// the most terrain in view). Each frame is drawn twice and the second counted (shadow map pass included in three's counts).
const tw = window.__tw; tw.freeze = true; const W = tw.world, r = tw.renderer;
const { ISLANDS } = await import('/atlas.js');
const res = {};
function measure(name, x, z, lookX, lookZ, pitchUp) {
  const h = Math.atan2(lookX - x, lookZ - z);
  tw.boat.position.set(x, 0, z); tw.boat.heading = h; tw.boat.speed = 0;
  tw.advance(5); tw.cam.reset(h); if (pitchUp) tw.cam.turn(0, -pitchUp); tw.advance(0.05);
  r.render(tw.scene, tw.camera); r.render(tw.scene, tw.camera);
  const all = { calls: r.info.render.calls, tris: r.info.render.triangles };
  W._tiles.group.visible = false; r.render(tw.scene, tw.camera); W._tiles.group.visible = true;   // tiles' own share
  const isl = W._islands.group; isl.visible = false; r.render(tw.scene, tw.camera); isl.visible = true;
  const noIsl = { calls: r.info.render.calls, tris: r.info.render.triangles };
  W._tiles.group.visible = false; r.render(tw.scene, tw.camera); const noTiles = { calls: r.info.render.calls, tris: r.info.render.triangles }; W._tiles.group.visible = true;
  res[name] = { calls: all.calls, tris: all.tris, tileCalls: all.calls - noTiles.calls, tileTris: all.tris - noTiles.tris, islandCalls: all.calls - noIsl.calls, islandTris: all.tris - noIsl.tris, tilesSelected: W.stats.tiles.drawn, tilesLive: W.stats.tiles.live, loaded: W.islands.filter((i) => i.loaded).map((i) => i.id).join(',') };
}
const at = (id, k = 1) => { const I = ISLANDS.find((q) => q.id === id); const dx = -I.x, dz = -I.z, l = Math.hypot(dx, dz), d = I.r * k + 250; return [I.x + dx / l * d, I.z + dz / l * d, I.x, I.z]; };
measure('home-default', W.spawn.x, W.spawn.z, 0, 0, 0);
measure('home-horizon', W.spawn.x, W.spawn.z, 0, 0, 0.42);
measure('midsea-horizon', 3000, 1200, 3000, 0, 0.42);
measure('gullhaven-horizon', ...at('cliffs'), 0.42);
measure('atoll-horizon', ...at('atoll'), 0.42);
measure('cays-horizon', ...at('cays'), 0.42);
measure('volcano-horizon', ...at('volcano'), 0.42);
res.islandStats = JSON.parse(JSON.stringify(W.stats.islands));
res.mem = { geometries: r.info.memory.geometries, textures: r.info.memory.textures };
return res;
