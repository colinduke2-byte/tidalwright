// Frame sequences for looking at avoidance: node --import ./tests/zone/on-index.mjs tests/avoid/shots.mjs [off] [scene,...]
// Scenes: whale-boat (helm camera on an anchored three-masted schooner, a humpback and calf on her line: the player's report),
// whaleshark-boat (a whale shark on her line), pod (diver beside a whale and calf), school (diver in a fish school), dolphins
// (round an anchored boat), bow (a pod on the bow of the boat under way).
// Saves p4shots/avoid/<scene>-<on|off>-NN.png.
import { open, OUT } from './lib.mjs';
const off = process.argv[2] === 'off';
const want = (process.argv[3] || 'whale-boat,whaleshark-boat,pod,school,dolphins,bow').split(',');
const tag = off ? 'off' : 'on';
const h = await open(off ? 'play=1&hour=10&mute=1&noavoid=1' : 'play=1&hour=10&mute=1');
await h.page.setViewportSize({ width: 960, height: 540 });
await h.page.evaluate(() => { __tw.freeze = true; });   // the simulation runs only through advance(); the page renders what it shows
const set = (fn, arg) => h.page.evaluate(fn, arg);
const frames = async (name, n, every, hook = null) => {
  for (let k = 0; k < n; k++) {
    if (hook) await set(hook, k);
    await h.adv(every);
    await h.shot(`${name}-${tag}-${String(k).padStart(2, '0')}`);
  }
};
async function anchorAt(x, z, depth, tier = 3, heading = 0.6) {
  const w = await h.findWater(x, z, depth, 500);
  await set(([w, tier, heading]) => {
    const T = __tw; T.yard.preview({ tier, owned: [0, 1, 2, 3] }); T.encounters.stop(); T.sharks.debug.clear();
    T.boat.position.set(w.x, 0, w.z); T.boat.heading = heading; T.boat.speed = 0; T.player.setMode('helm'); T.advance(1);
    T.boat.setAnchor(true); T.advance(6);
  }, [w, tier, heading]);
}
const ONLINE = (name, minL, ahead) => `() => { const T = __tw, B = __avm.bodies(400).filter((b) => /${name}/.test(b.name) && b.L > ${minL}).sort((a, b) => b.L - a.L)[0]; if (!B) return;
  const dx = B.bx - B.ax, dz = B.bz - B.az, n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n;
  T.boat.restoreRig({ anchor: 0 }); T.boat.position.set(B.cx + ux * ${ahead}, 0, B.cz + uz * ${ahead}); T.boat.speed = 0; T.boat.heading = Math.atan2(uz, ux) + 1.2; T.boat.restoreRig({ anchor: 1 }); T.advance(2); }`;
const camAt = (yaw, pitch) => set(([y, p]) => { __tw.cam.reset(y, p); __tw.cam.settle(); }, [yaw, pitch]);
if (want.includes('whale-boat')) {
  await h.seed(100); await anchorAt(-200, 600, 24);
  await set(() => { __tw.encounters.force('whale'); __tw.advance(0.5); });
  await set(new Function('return ' + ONLINE('humpback', 8, 45))());
  // helm camera looking at the water the whale comes from; frames every 2.5 s as it passes
  await set(() => { const T = __tw; const B = __avm.bodies(400).find((b) => /humpback/.test(b.name) && b.L > 8); if (B) { const bp = T.boat.position; T.cam.reset(Math.atan2(B.cx - bp.x, B.cz - bp.z), 0.12); T.cam.settle(); } });
  await frames('whale-boat', 14, 2.5);
}
if (want.includes('whaleshark-boat')) {
  await h.seed(101); await anchorAt(-200, 600, 24);
  await set(() => { __tw.encounters.force('whaleshark'); __tw.advance(0.5); });
  await set(new Function('return ' + ONLINE('whaleshark', 4, 25))());
  await camAt(0.6 + Math.PI, 0.25);
  await frames('whaleshark-boat', 10, 3);
}
if (want.includes('pod')) {
  await h.seed(102);
  const w = await h.findWater(-200, 600, 40, 500);
  await set((w) => { const T = __tw; T.encounters.stop(); T.player.setMode('dive', { x: w.x, z: w.z, y: -6 }); T.encounters.force('whale'); T.advance(0.5); }, w);
  await frames('pod', 12, 4, () => { const T = __tw; const B = __avm.bodies(300).find((b) => /humpback/.test(b.name) && b.L > 8); if (B) { const p = T.player.position; T.cam.reset(Math.atan2(B.cx - p.x, B.cz - p.z), 0.05); T.cam.settle(); } });
}
if (want.includes('school')) {
  await h.seed(103);
  const w = await h.findWater(900, 2050, 20, 500);
  await set((w) => { const T = __tw; T.encounters.stop(); T.sharks.debug.clear(); T.player.setMode('dive', { x: w.x, z: w.z, y: -6 }); T.advance(20); }, w);
  await frames('school', 6, 3);
}
if (want.includes('dolphins')) {
  await h.seed(104); await anchorAt(-200, 600, 24);
  await set(() => { __tw.encounters.force('dolphins'); __tw.advance(0.5); });
  await camAt(0.6, 0.15);
  await frames('dolphins', 8, 2.5);
}
if (want.includes('bow')) {   // the boat under way at 4.5 m/s with a pod riding her bow: camera low off her bow quarter
  await h.seed(105); await anchorAt(-200, 600, 24);
  await set(() => { const T = __tw; T.boat.setAnchor(false); T.advance(0.5); T.encounters.force('dolphins'); });
  for (let k = 0; k < 10; k++) {
    await set(() => { const T = __tw; for (let i = 0; i < 45; i++) { T.boat.speed = 4.5; T.advance(1 / 30); } T.cam.reset(T.boat.heading + 2.5, 0.2); T.cam.settle(); });
    await h.shot(`bow-${tag}-${String(k).padStart(2, '0')}`);
  }
}
// Under water: a diver (the player) placed each frame beside the boat, looking at her hull with the animals passing it.
const DIVER_AT = `(T, side, ahead, y, look) => { const bp = T.boat.position, h = T.boat.heading, fx = Math.sin(h), fz = Math.cos(h), x = bp.x + fx * ahead + fz * side, z = bp.z + fz * ahead - fx * side;
  T.player.setMode('dive', { x, z, y }); const tx = bp.x + fx * look - x, tz = bp.z + fz * look - z; T.cam.reset(Math.atan2(tx, tz), 0.05); T.cam.settle(); }`;
if (want.includes('whale-under')) {   // as whale-boat: the diver 12 m off her side, 4 m down, the whale passing between
  await h.seed(100); await anchorAt(-200, 600, 24);
  await set(() => { __tw.encounters.force('whale'); __tw.advance(0.5); });
  await set(new Function('return ' + ONLINE('humpback', 8, 45))());
  await frames('whale-under', 14, 2.5, new Function('return () => { const T = __tw; const B = __avm.bodies(400).find((b) => /humpback/.test(b.name) && b.L > 8); const bp = T.boat.position, h = T.boat.heading;'
    + ' const side = B ? Math.sign((B.cx - bp.x) * Math.cos(h) - (B.cz - bp.z) * Math.sin(h)) || 1 : 1; (' + DIVER_AT + ')(T, -side * 12, 0, -4, 0); }')());
}
if (want.includes('bow-under')) {   // as bow: the diver kept 14 m ahead and 6 m off her bow, 2.5 m down, looking at her stem
  await h.seed(105); await anchorAt(-200, 600, 24);
  await set(() => { const T = __tw; T.boat.setAnchor(false); T.advance(0.5); T.encounters.force('dolphins'); });
  for (let k = 0; k < 10; k++) {
    await set(new Function('return () => { const T = __tw; for (let i = 0; i < 45; i++) { T.boat.speed = 4.5; (' + DIVER_AT + ')(T, 6, 14, -2.5, 4); T.advance(1 / 30); } }')());
    await h.shot(`bow-under-${tag}-${String(k).padStart(2, '0')}`);
  }
}
console.log('shots saved to', OUT, ' console errors:', h.errors.length ? h.errors.slice(0, 5) : 'none');
await h.close();
