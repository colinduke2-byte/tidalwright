// node tests/mark/pelagic.mjs : open-water life by day and night -> p4shots/mark/life-*.png, plus checks that life gathers at landmarks
import { open } from '../zone/harness.mjs';
const shots = [];
for (const hour of ['11', '22']) {
  const h = await open('index-mark.html', `play=1&hour=${hour}`);
  await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
  const tag = hour === '11' ? 'day' : 'night';
  // 1. sailing fast in open water: flying fish ahead, gulls behind, wake sparks at night
  const s1 = await h.ev(() => {
    const x = 600, z = 3000, hd = 0.9; __twTeleport(x, z, 'helm', null, hd); __tw.boat.position.set(x, 0, z); __tw.boat.heading = hd;
    let fly = 0; for (let i = 0; i < 40; i++) { __tw.boat.speed = 5.5; __tw.advance(0.5); fly = Math.max(fly, __tw.pelagic.stats.byKind.fly || 0); }
    const c = __tw.camera, b = __tw.boat.position, fx = Math.sin(hd), fz = Math.cos(hd);
    c.position.set(b.x - fx * 14 + fz * 7, 5, b.z - fz * 14 - fx * 7); c.lookAt(b.x + fx * 30, 0, b.z + fz * 30); c.updateMatrixWorld();
    return { flyMax: fly, gulls: __tw.pelagic.stats.byKind.gull, groups: __tw.pelagic.groups().length };
  });
  await h.shot(`../../p4shots/mark/life-sailing-${tag}`); console.log(tag, 'sailing', JSON.stringify(s1));
  // 2. under the bell buoy: whale shark, jellies (glowing at night), bait
  const s2 = await h.ev(() => {
    const p = __tw.landmarks.places.find((q) => q.id === 'buoy'); __twTeleport(p.x + 22, p.z + 18, 'dive', -4, Math.atan2(-22, -18), -0.1);
    __tw.boat.position.set(p.x + 90, 0, p.z + 90); __tw.advance(4); __tw.cam.reset(Math.atan2(-22, -18), -0.1); __tw.cam.settle(); __tw.advance(1);
    return __tw.pelagic.stats.byKind;
  });
  await h.shot(`../../p4shots/mark/life-buoy-${tag}`); console.log(tag, 'buoy', JSON.stringify(s2));
  // 3. the Crown: sharks, jacks and mantas at the cleaning station
  const s3 = await h.ev(() => {
    const p = __tw.landmarks.places.find((q) => q.id === 'crown'); __twTeleport(p.x - 20, p.z + 26, 'dive', -6, Math.atan2(14, -16), 0.15);
    __tw.boat.position.set(p.x + 90, 0, p.z + 90); __tw.landmarks.buildNow(p.x, p.z, 10); __tw.advance(4); __tw.cam.reset(Math.atan2(14, -16), 0.15); __tw.cam.settle(); __tw.advance(1);
    return __tw.pelagic.stats.byKind;
  });
  await h.shot(`../../p4shots/mark/life-crown-${tag}`); console.log(tag, 'crown', JSON.stringify(s3));
  // 4. birds over the Crown seen from the boat (the tell that something is below)
  const s4 = await h.ev(() => {
    const p = __tw.landmarks.places.find((q) => q.id === 'crown'), bx = p.x + 160, bz = p.z + 120, yaw = Math.atan2(p.x - bx, p.z - bz);
    __twTeleport(bx, bz, 'helm', null, yaw); __tw.boat.position.set(bx, 0, bz); __tw.boat.heading = yaw; __tw.boat.speed = 0; __tw.advance(4);
    const c = __tw.camera, fx = Math.sin(yaw), fz = Math.cos(yaw); c.position.set(bx - fx * 20, 6, bz - fz * 20); c.lookAt(p.x, 8, p.z); c.updateMatrixWorld();
    return __tw.pelagic.stats.byKind;
  });
  await h.shot(`../../p4shots/mark/life-crown-birds-${tag}`); console.log(tag, 'crown birds', JSON.stringify(s4));
  // 5. a jelly drift or turtle in open water, background life
  const s5 = await h.ev(() => {
    const g = __tw.pelagic.groups().find((q) => q.kind === 'drift') || __tw.pelagic.groups().find((q) => !q.landmark && q.kind !== 'boat');
    if (!g) return null;
    __twTeleport(g.x + 12, g.z + 12, 'dive', -5, Math.atan2(-12, -12), 0); __tw.boat.position.set(g.x + 90, 0, g.z + 90); __tw.advance(3); __tw.cam.reset(Math.atan2(-12, -12), 0); __tw.cam.settle(); __tw.advance(0.5);
    return { kind: g.kind, by: __tw.pelagic.stats.byKind };
  });
  await h.shot(`../../p4shots/mark/life-open-${tag}`); console.log(tag, 'open', JSON.stringify(s5));
  // birds off: everything bird-shaped goes away
  const off = await h.ev(() => { __tw.pelagic.setBirds(false); __tw.advance(1); const g = __tw.pelagic.stats.byKind.gull; __tw.pelagic.setBirds(true); return g; });
  console.log(tag, 'gulls after setBirds(false):', off);
  console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
  await h.close();
}
