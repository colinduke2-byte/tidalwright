// Island tour (run with tests/world/run.mjs index-world.html play=1 8000 tests/world/tour.js):
// teleports the boat offshore of every atlas island facing it, lets the world stream, takes a screenshot from the sea,
// and records renderer.info and streaming stats. Also a mid-sea shot and a far horizon shot.
const tw = window.__tw; tw.freeze = true;
const r = tw.renderer, W = tw.world;
const { ISLANDS } = await import('/atlas.js');
const res = {};
const frame = () => { r.render(tw.scene, tw.camera); return { calls: r.info.render.calls, tris: r.info.render.triangles }; };
async function visit(name, x, z, lookX, lookZ, secs = 4, pitchUp = 0.42) {
  const h = Math.atan2(lookX - x, lookZ - z);
  tw.boat.position.set(x, 0, z); tw.boat.heading = h; tw.boat.speed = 0;
  tw.cam.reset(h); tw.cam.turn(0, -pitchUp);
  const t0 = performance.now(); tw.advance(secs); const ms = performance.now() - t0;
  tw.cam.reset(h); tw.cam.turn(0, -pitchUp); tw.advance(0.05);   // the helm view eases back when idle; set it again
  const f = frame();
  res[name] = { ...f, ground: +W.groundAt(x, z).toFixed(1), tilesDrawn: W.stats.tiles.drawn, tilesLive: W.stats.tiles.live, queued: W.stats.tiles.queued,
    islandsLoaded: W.islands.filter((i) => i.loaded).map((i) => i.id).join(','), advanceMs: Math.round(ms) };
  await shot('tour-' + name);
}
await visit('home', W.spawn.x, W.spawn.z, 0, 0, 1, 0);
await visit('home-horizon', 0, -260, 1900, -1300, 2);
await visit('midsea', 3000, 1200, 3000, 0, 3, 0);
for (const I of ISLANDS) {
  if (I.kind === 'home') continue;
  const dx = -I.x, dz = -I.z, l = Math.hypot(dx, dz), d = I.r + 380;
  await visit(I.id, I.x + dx / l * d, I.z + dz / l * d, I.x, I.z, 5);
}
// a long view: from between home and the atoll, looking at Gullhaven 3+ km off
await visit('far-gullhaven', -400, -900, -1600, -3300, 3);
res.islandStats = JSON.parse(JSON.stringify(W.stats.islands));
res.maxTileStepMs = W.stats.tiles.maxStepMs;
return res;
