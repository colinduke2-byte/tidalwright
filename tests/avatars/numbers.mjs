import { open } from './lib.mjs';
const q = process.argv[2] || 'mode=walk&play=1';
const { browser, page, logs } = await open(q);
const res = await page.evaluate(async () => {
  const { walkPath } = await import('/tests/avatars/fakenet.js');
  const { fake, remote, world } = __tw;
  const gy = (x, z) => world.groundAt(x, z);
  fake.clear();
  const base = { cx: 22, cz: -16, y: gy };
  fake.add('a', { name: 'Sam', pal: 'coral', path: walkPath({ ...base, r: 8, speed: 3.3, phase: 0 }) });
  fake.add('b', { name: 'Ana', pal: 'moss', path: walkPath({ ...base, r: 11, speed: 6.0, phase: 2 }) });
  fake.add('c', { name: 'Kai', pal: 'dusk', path: walkPath({ ...base, r: 5, speed: 1.2, phase: 4 }) });
  const off = fake.opts.clockOffset, dt = 1 / 30, N = 30 * 60;
  const st = {};
  for (const id of ['a', 'b', 'c']) st[id] = { err: [], lag: [], step: [], prev: null, extrapFrames: 0, frames: 0, maxGap: 0 };
  for (let i = 0; i < N; i++) {
    __tw.advance(dt);
    if (fake.T < 4) continue;                     // warm-up
    for (const id of ['a', 'b', 'c']) {
      const d = remote.debug.get(id), s = st[id]; if (!d) continue;
      const tr = fake.truth(id, d.rt - off);
      s.err.push(Math.hypot(d.x - tr.x, d.z - tr.z));
      s.lag.push(fake.T + off - d.rt);
      if (s.prev) s.step.push(Math.hypot(d.x - s.prev.x, d.z - s.prev.z) / dt);
      s.prev = { x: d.x, z: d.z };
      s.frames++; if (d.extrap) s.extrapFrames++; s.maxGap = Math.max(s.maxGap, d.gap);
    }
  }
  const stats = (a) => { const n = a.length, m = a.reduce((x, y) => x + y, 0) / n, sd = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / n); return { mean: +m.toFixed(4), sd: +sd.toFixed(4), max: +Math.max(...a).toFixed(4), min: +Math.min(...a).toFixed(4) }; };
  const out = {};
  for (const id of ['a', 'b', 'c']) {
    const s = st[id], d = remote.debug.get(id), speed = { a: 3.3, b: 6, c: 1.2 }[id];
    out[id] = { speed, err_m: stats(s.err), lag_s: stats(s.lag), step_mps: stats(s.step), extrapPct: +(100 * s.extrapFrames / s.frames).toFixed(1), maxGap_s: +s.maxGap.toFixed(3), snaps: d.snaps, delay: +d.delay.toFixed(3) };
  }
  out.net = fake.opts; return out;
});
for (const id of ['a', 'b', 'c']) { const r = res[id]; console.log(`${q.padEnd(44)} ${id} v=${r.speed} err mean ${r.err_m.mean} max ${r.err_m.max} m | lag ${r.lag_s.mean}s sd ${r.lag_s.sd} | step sd ${r.step_mps.sd} (min ${r.step_mps.min} max ${r.step_mps.max}) m/s | extrap ${r.extrapPct}% maxgap ${r.maxGap_s}s | snaps ${r.snaps} delay ${r.delay}`); } console.log('console problems:', logs.length ? logs.join('\n') : 'none');
await browser.close();
