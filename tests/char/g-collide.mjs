// Collision and standing height through world.obstaclesNear / boxesNear / walkHeight.
export default async (h) => {
  await h.open();
  const r = await h.ev(() => { const w = __tw.world, p = __tw.player, a = __tw.cam.yaw, fx = Math.sin(a), fz = Math.cos(a), o = w.obstacles.find((q) => q.r > 0.3 && w.groundAt(q.x - fx * (q.r + 2), q.z - fz * (q.r + 2)) > 0.3) ?? w.obstacles[0];
    p.setMode('walk', { x: o.x - fx * (o.r + 2), z: o.z - fz * (o.r + 2), facing: a }); return { o: { x: o.x, z: o.z, r: o.r }, has: [!!w.obstaclesNear, !!w.boxesNear, !!w.walkHeight] }; });
  await h.keys(['KeyW']); await h.adv(2.5); await h.clear();
  const p = await h.P(); const d = Math.hypot(p.x - r.o.x, p.z - r.o.z);
  h.log('api', JSON.stringify(r.has), 'obstacle r', r.o.r.toFixed(2), 'distance kept', d.toFixed(2), d >= r.o.r + 0.34 ? 'OK' : 'WALKED THROUGH');
  const dk = await h.ev(() => { const w = __tw.world, d = w.dockDeck.segments[0], p = __tw.player; p.setMode('walk', { x: (d.x0 + d.x1) / 2, z: (d.z0 + d.z1) / 2, y: w.dockDeck.y }); return w.dockDeck.y; });
  await h.adv(1.0);
  const q = await h.P(); h.log('on dock y', q.y, 'deck', dk.toFixed(2), Math.abs(q.y - dk) < 0.05 ? 'OK' : 'FELL');
};
