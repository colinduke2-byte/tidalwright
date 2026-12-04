// Sea life mesh streaming: node tests/school/stream.mjs
// Startup cost and memory with lazy species meshes vs. every mesh built at the start (?eager=1), then a tour through
// the zones: meshes built per stop, the worst frame spent building, and disposals after leaving a zone.
import { open } from '../zone/harness.mjs';
const measure = async (eager) => {
  const h = await open('index-school.html', `play=1&hour=11${eager ? '&eager=1' : ''}`);
  const r = await h.ev(() => {
    const T = __tw; T.freeze = true; T.noRender = true; T.advance(0.2);
    const s = T.life.stats, mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    return { ...s, geometries: T.renderer.info.memory.geometries, heapMB: mem };
  });
  return { h, r };
};
const med = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1];
for (const eager of [true, false, true, false]) {
  const M = await measure(eager);
  console.log(eager ? 'eager' : 'lazy ', JSON.stringify({ built: M.r.built, startMs: Math.round(M.r.startMs), ctorMs: Math.round(M.r.ctorMs), MB: +(M.r.bytes / 1048576).toFixed(1), heapMB: M.r.heapMB, geometries: M.r.geometries }));
  await M.h.close();
}
const A = await measure(true);
console.log('eager (all meshes at start):', JSON.stringify({ species: A.r.species, built: A.r.built, startMs: Math.round(A.r.startMs), MB: +(A.r.bytes / 1048576).toFixed(1), heapMB: A.r.heapMB }));
console.log(A.h.errors.length ? A.h.errors.slice(0, 5).join('\n') : 'no console errors'); await A.h.close();
const B = await measure(false);
console.log('lazy  (zones near the start):', JSON.stringify({ species: B.r.species, built: B.r.built, startMs: Math.round(B.r.startMs), MB: +(B.r.bytes / 1048576).toFixed(1), heapMB: B.r.heapMB }));
const tour = await B.h.ev(() => {
  const T = __tw, out = [];
  const stops = [['open', 3000, 1200, 'helm'], ['kelp', -3900, -1700, 'dive'], ['wreck', 3150, -3200, 'dive'], ['flats', 2500, 2500, 'dive'], ['deep', 600, 6900, 'helm'], ['home', 0, -90, 'helm']];
  for (const [name, x, z, mode] of stops) {
    if (mode === 'helm') { T.boat.position.set(x, 0, z); T.boat.speed = 0; T.player.setMode('helm'); } else __twTeleport(x, z, 'dive', -5, 0);
    T.life.reset(T.player.position);   // as after a respawn or a load: start around the new focus
    const b0 = T.life.stats.builds, d0 = T.life.stats.disposals;
    for (let k = 0; k < 90; k++) { if (mode !== 'helm') { T.player.position.set(x, -5, z); T.player.velocity.set(0, 0, 0); T.player.breath = 1; } else { T.boat.position.set(x, 0, z); T.boat.speed = 0; } T.advance(1); }
    const s = T.life.stats;
    out.push({ stop: name, built: s.built, newBuilds: s.builds - b0, disposed: s.disposals - d0, MB: +(s.bytes / 1048576).toFixed(1), worstBuildFrameMs: +s.maxFrameMs.toFixed(1), awake: T.life.awakeSpecies.length, candidates: s.candidates, benched: s.benched, rosterTris: s.rosterTris, fishNear: T.life.fishNear(T.player.position.x, T.player.position.y, T.player.position.z, 60).length });
  }
  return out;
});
for (const r of tour) console.log(JSON.stringify(r));
console.log(B.h.errors.length ? B.h.errors.slice(0, 5).join('\n') : 'no console errors'); await B.h.close();
