import { open } from './lib.mjs';
const { browser, page, logs } = await open('mode=walk&play=1&px=22&pz=-16', { width: 1280, height: 720 }, ['--js-flags=--expose-gc', '--enable-precise-memory-info']);
const res = await page.evaluate(async () => {
  const { walkPath } = await import('/tests/avatars/fakenet.js');
  const { fake, remote, world, renderer, scene, camera } = __tw;
  const out = {};
  fake.clear(); __tw.advance(1);
  renderer.info.autoReset = false;
  const calls = () => { renderer.info.reset(); renderer.render(scene, camera); return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; };
  out.without = calls(); renderer.shadowMap.enabled = false; out.withoutNoShadow = calls(); renderer.shadowMap.enabled = true;
  const gy = (x, z) => world.groundAt(x, z);
  fake.add('a', { name: 'Sam', pal: 'coral', path: walkPath({ cx: 22, cz: -16, r: 4, speed: 3.3, phase: 0, y: gy }) });
  fake.add('b', { name: 'Ana', pal: 'moss', path: walkPath({ cx: 22, cz: -16, r: 6, speed: 4, phase: 2, y: gy, tool: 'rod' }) });
  fake.add('c', { name: 'Kai', pal: 'dusk', path: walkPath({ cx: 22, cz: -16, r: 3, speed: 2, phase: 4, y: gy }) });
  __tw.advance(6);
  out.with3 = calls();
  out.perPlayerCalls = (out.with3.calls - out.without.calls) / 3; renderer.shadowMap.enabled = false; out.with3NoShadow = calls(); renderer.shadowMap.enabled = true; out.perPlayerMainPassCalls = (out.with3NoShadow.calls - out.withoutNoShadow.calls) / 3; out.meshesPerCharacter = __tw.remote.debug.get('a').rig.stats.meshes;
  // CPU and allocation of remote.update alone, with a stub net whose presence mutates in place
  const mk = (id, pal, tool) => ({ peer: id, isMe: false, name: id, pal, p: { sent: 1e6, pl: { m: 'walk', x: 22, y: 2, z: -16, f: 0, vx: 3, vz: 0, tool, seat: null, a: tool === 'rod' ? { rs: 6, rt: 0.7, rf: 2, bx: 22, by: 0, bz: -30 } : { c: 0.5 } } } });
  const peers = [mk('p1', 'coral', 'spear'), mk('p2', 'moss', 'rod'), mk('p3', 'dusk', 'spear')];
  const stub = { peers: () => peers };
  const { createRemotePlayers } = await import('/remote-players.js');
  const rp = createRemotePlayers({ scene, net: stub, ocean: __tw.ocean, world, boat: __tw.boat, camera });
  let t = 0;
  const tick = (n) => { for (let i = 0; i < n; i++) { t += 1 / 60; for (const p of peers) { p.p.sent += 16.67; p.p.pl.x += 0.05; p.p.pl.z += 0.01; p.p.pl.f += 0.001; } rp.update(1 / 60); } };
  tick(300); gc(); gc();
  const h0 = performance.memory.usedJSHeapSize, t0 = performance.now();
  tick(3000);
  const t1 = performance.now(), h1 = performance.memory.usedJSHeapSize;
  out.update = { msPerFrame3Players: +((t1 - t0) / 3000).toFixed(4), heapBytesPerFrame: Math.round((h1 - h0) / 3000), heapDeltaKB: Math.round((h1 - h0) / 1024) };
  // the same with name tags hidden off screen (camera looking away) to separate DOM string cost
  camera.position.set(0, 500, 0); camera.lookAt(0, 500, 1000); camera.updateMatrixWorld(true);
  gc(); gc(); const h2 = performance.memory.usedJSHeapSize; tick(3000); const h3 = performance.memory.usedJSHeapSize;
  out.updateTagsOffscreen = { heapBytesPerFrame: Math.round((h3 - h2) / 3000) };
  rp.dispose();
  return out;
});
console.log(JSON.stringify(res, null, 1)); console.log('console problems:', logs.length ? logs.join('\n') : 'none');
await browser.close();
