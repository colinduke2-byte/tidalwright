import { open } from './lib.mjs';
const { browser, page, logs } = await open('mode=walk&play=1&px=22&pz=-16');
const r = await page.evaluate(async () => {
  const { walkPath } = await import('/tests/avatars/fakenet.js');
  const { fake, remote, world } = __tw;
  fake.clear();
  fake.add('a', { name: 'Sam', pal: 'coral', path: walkPath({ cx: 22, cz: -16, r: 8, speed: 3.3, phase: 0, y: (x,z)=>world.groundAt(x,z) }) });
  fake.add('b', { name: 'Ana', pal: 'moss', path: walkPath({ cx: 22, cz: -16, r: 11, speed: 6, phase: 2, y: (x,z)=>world.groundAt(x,z) }) });
  fake.add('c', { name: 'Kai', pal: 'dusk', path: walkPath({ cx: 22, cz: -16, r: 5, speed: 1.2, phase: 4, y: (x,z)=>world.groundAt(x,z) }) });
  const off = fake.opts.clockOffset, dt = 1/30; const out = []; let prev = null;
  for (let i = 0; i < 1800; i++) { __tw.advance(dt); if (fake.T < 4) continue; const d = remote.debug.get('b'); const e = remote.entries.find(q=>q.id==='b');
    if (prev) { const s = Math.hypot(d.x - prev.x, d.z - prev.z) / dt; if (s < 4.5 || s > 7) out.push({ T: +fake.T.toFixed(2), s: +s.toFixed(2), extrap: d.extrap, gap: +d.gap.toFixed(3), rt: +(d.rt).toFixed(3), prevExtrap: prev.extrap, ex: +e.ex.toFixed(3), ez: +e.ez.toFixed(3) }); }
    prev = d; }
  return out.slice(0, 12);
});
console.log(JSON.stringify(r)); await browser.close();
