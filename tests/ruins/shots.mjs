// Screenshots of the ruins -> p4shots/ruins/. node tests/ruins/shots.mjs [names,comma]
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = new URL('../../p4shots/ruins/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || '';
const want = (n) => !only || only.split(',').some((o) => n.includes(o));
const h = await open('index-ruins.html', 'play=1&hour=11');
const S = await h.ev(() => { const R = __tw.ruins, o = {}; for (const r of R.defs) o[r.d.id] = { x: r.d.x, z: r.d.z }; return o; });
const shot = async (name, fn) => {
  if (!want(name)) return;
  const r = await fn();
  await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
  await h.page.screenshot({ path: OUT + name + '.png' });
  const info = await h.ev(() => ({ calls: __tw.renderer.info.render.calls, tris: __tw.renderer.info.render.triangles }));
  console.log(name, JSON.stringify(r), JSON.stringify(info));
};
const build = (id) => h.ev((id) => { const r = __tw.ruins.defs.find((q) => q.d.id === id); __tw.ruins.buildNow(r.d.x, r.d.z, 1); }, id);
const A = { x: 1900, z: -1300 };
await shot('01-seren-above', async () => {
  await build('seren'); await h.go(A.x - 150, -1.0, A.z + 40, Math.PI / 2 + 0.25, 1.05, 2);
  return h.ev(([x, z]) => { const c = __tw.camera; c.position.set(x - 180, -0.7, z + 74); c.lookAt(x - 138, -7.5, z + 30); c.updateMatrixWorld(); return c.position.toArray().map((v) => +v.toFixed(1)); }, [A.x, A.z]);
});
await shot('02-seren-street', async () => { await build('seren'); return h.go(A.x - 196, -4.2, A.z + 40, Math.PI / 2, 0.15, 2); });
await shot('03-seren-inside', async () => { await build('seren'); return h.go(A.x - 155, -6.0, A.z + 31.5, 0.0, 0.55, 2); });
await shot('04-seren-temple', async () => { await build('seren'); return h.go(A.x - 104, -4.5, A.z + 30, Math.PI, 0.2, 2); });
await shot('05-seren-from-boat', async () => {
  await build('seren');
  return h.ev(([x, z]) => { const tw = __tw; tw.boat.position.set(x, 0, z); tw.boat.heading = -Math.PI / 2 - 0.3; tw.boat.speed = 0; tw.player.setMode('helm'); tw.advance(2); tw.cam.reset(tw.boat.heading, 0.25); tw.cam.settle(); tw.advance(0.5); return { mode: tw.player.mode }; }, [A.x - 50, A.z + 40]);
});
await shot('06-watcher', async () => {
  await build('watcher');
  return h.ev((W) => { const r = __tw.ruins.defs.find((q) => q.d.id === 'watcher'); const yaw = Math.atan2(1900 - r.d.x, -1300 - r.d.z) + 0.35, d = 11;
    const x = r.d.x + Math.sin(yaw) * d, z = r.d.z + Math.cos(yaw) * d; __twTeleport(x, z, 'dive', __tw.world.groundAt(r.d.x, r.d.z) + 4.5, yaw + Math.PI, 0.05); __tw.advance(2);
    __tw.player.position.set(x, __tw.world.groundAt(r.d.x, r.d.z) + 4.5, z); __tw.cam.reset(yaw + Math.PI, 0.05); __tw.cam.settle(); __tw.advance(0.4); return { p: __tw.player.position.toArray().map((v) => +v.toFixed(1)) }; });
});
await shot('07-ring', async () => { await build('ring'); const g = await h.ev(() => __tw.world.groundAt(-1300, 3000)); return h.go(-1300, g + 9, 3000 - 22, 0, 0.45, 2); });
await shot('08-stair', async () => { await build('stair'); const s = S.stair; const g = await h.ev(([x, z]) => __tw.world.groundAt(x, z), [s.x, s.z]); return h.go(s.x + 14, g + 4, s.z + 4, -Math.PI / 2 - 0.4, 0.3, 2); });
await shot('09-halls-outside', async () => { await build('halls'); const g = await h.ev(() => __tw.world.groundAt(-1096, -3479)); return h.go(-1096 - 0.23 * 20, g + 4, -3479 + 0.97 * 20, Math.PI - 0.23, 0.15, 2); });
await shot('10-halls-inside', async () => {
  await build('halls');
  await h.ev(() => { __tw.state.g.upgrades.diveLight = 1; if (__tw.dive.light && !__tw.dive.light.on) __tw.dive.light.toggle(); });
  const g = await h.ev(() => __tw.world.groundAt(-1096, -3479)); return h.go(-1096 + 0.23 * 4, g + 2.2, -3479 + 0.97 * 4 - 3, Math.PI - 0.23, 0.1, 2);
});
await shot('11-landing', async () => { await build('landing'); const s = S.landing; const g = await h.ev(([x, z]) => __tw.world.groundAt(x, z), [s.x, s.z]); return h.go(s.x - 16, g + 2.5, s.z + 6, 1.18 + 0.2, 0.2, 2); });
await shot('12-fragment-page', async () => { await build('seren'); return h.ev(() => { __tw.ruins.story.read('f05'); return __tw.ruins.story.count(); }); });
await shot('13-journal', async () => h.ev(() => { __tw.ruins.story.close(); const j = __tw.journal; if (j.open) j.open('lost'); else if (j.toggle) j.toggle(); if ('page' in j) j.page = 'lost'; return { page: j.page, open: j.isOpen }; }));
await h.close();
