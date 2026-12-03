export default async (h) => {
  await h.open('mode=walk&cam=3.14');
  await h.adv(1.5);
  await h.shot('w0-idle');
  // acceleration trace
  await h.keys(['KeyW']);
  const tr = [];
  for (let i = 0; i < 8; i++) { await h.adv(1 / 30); tr.push((await h.P()).sp); }
  h.log('accel trace (1/30 s steps):', tr.join(' '));
  await h.adv(1); await h.shot('w1-walk');
  await h.keys([], ['KeyW']);
  const tr2 = []; const p0 = await h.P();
  for (let i = 0; i < 8; i++) { await h.adv(1 / 30); tr2.push((await h.P()).sp); }
  const p1 = await h.P();
  h.log('stop trace:', tr2.join(' '), 'stop distance', Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(3));
  // reverse
  await h.keys(['KeyW', 'ShiftLeft']); await h.adv(0.8); await h.shot('w2-run');
  h.log('run', await h.P());
  await h.keys(['KeyS'], ['KeyW']);
  const tr3 = []; for (let i = 0; i < 12; i++) { await h.adv(1 / 30); const p = await h.P(); tr3.push(p.sp + '/' + p.f); }
  h.log('reverse trace sp/facing:', tr3.join(' '));
  await h.clear();
};
