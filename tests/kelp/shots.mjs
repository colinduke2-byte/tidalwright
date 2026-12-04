// node tests/kelp/shots.mjs [names,comma] : screenshots of the kelp forest and blue water -> p4shots/kelp/
import { open, ROOT } from '../dive/harness.mjs';
import { join } from 'path';
const OUT = join(ROOT, 'p4shots/kelp/');
const only = process.argv[2] || '';
const h = await open('index-kelp.html', 'play=1&hour=11');
const want = (n) => !only || only.split(',').some((o) => n.includes(o));
const L = await h.ev(() => ({ cl: __tw.kelp.clearings.map((c) => ({ x: c.x, z: c.z, g: c.g, r: c.r })), otter: __tw.kelp.otter.raft, items: __tw.kelp.items.map((i) => ({ id: i.id, x: i.x, y: i.y, z: i.z })) }));
async function shot(name) {
  await h.page.evaluate(() => { __tw.kelp.buildNow(__tw.player.position.x, __tw.player.position.z); __tw.advance(0.1); });
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: OUT + name + '.png' });
  const info = await h.ev(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, kelp: __tw.kelp.measure().tris, bw: __tw.bluewater.factor.toFixed(2), cover: __tw.kelp.stats.cover.toFixed(2) }; });
  console.log(name, JSON.stringify(info));
}
const S = async (name, x, y, z, yaw, pitch, secs = 2, mode = 'dive', extra = null) => { if (!want(name)) return; const r = await h.go(x, y, z, yaw, pitch, secs, mode); if (extra) await h.ev(extra); console.log(name, JSON.stringify({ p: r.p, g: r.g, under: r.under })); await shot(name); };
const c0 = L.cl[0], c2 = L.cl[2];
// inside the forest looking up at the canopy (between the cathedral and the next clearing: dense)
await S('01-forest-look-up', c0.x + 34, c0.g + 3, c0.z + 6, 1.2, -1.0);
await S('02-forest-level', c0.x + 34, -8, c0.z + 6, 1.2, 0.12);
await S('03-cathedral', c0.x - c0.r - 4, c0.g + 4, c0.z, Math.PI / 2, -0.15);
await S('04-cathedral-from-above', c0.x - c0.r * 0.6, -5, c0.z - 4, Math.PI / 2 - 0.3, 0.6);
const kn = L.items.find((i) => i.id === 'kelp-knife'), pot = L.items.find((i) => i.id === 'kelp-pot-1'), tin = L.items.find((i) => i.id === 'kelp-tinbox');
if (kn) await S('05-knife', kn.x - 3, kn.y + 1.2, kn.z - 1, 1.25, 0.35);
if (pot) await S('06-pot', pot.x - 3.5, pot.y + 1.5, pot.z - 1, 1.3, 0.4);
if (tin) await S('07-rowboat', tin.x - 5, tin.y + 2.5, tin.z - 2, 1.2, 0.45);
// surface canopy from the boat
if (want('08')) {
  await h.ev(([x, z]) => { const tw = __tw; tw.boat.position.set(x, 0, z); tw.boat.heading = 0.6; tw.boat.speed = 0; tw.player.setMode('helm'); tw.cam.reset(0.6, 0.45); tw.cam.settle(); tw.advance(3); }, [c0.x - 60, c0.z - 60]);
  await shot('08-canopy-from-boat');
  await h.ev(() => { __tw.cam.zoom = 0.6; __tw.advance(1); });
  await shot('09-canopy-from-boat-close');
}
if (L.otter && want('10')) await S('10-otters', L.otter.x - 14, -0.2, L.otter.z - 4, 1.3, 0.15, 2, 'swim');
// blue water: open sea west of the kelp, seabed ~60 m; and the western deep
await S('11-blue-down', -5600, -14, -1900, 0.4, 1.25, 3);
await S('12-blue-level', -5600, -14, -1900, 0.4, 0.05, 3);
await S('13-blue-up', -5600, -18, -1900, 0.4, -1.1, 3);
await S('14-deep-down', -7000, -22, 0, 0.4, 1.25, 3);
await S('15-deep-level', -7000, -22, 0, 0.4, 0.1, 3);
await h.close();
