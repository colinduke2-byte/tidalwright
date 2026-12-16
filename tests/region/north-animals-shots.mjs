// Pictures of the cold north's big animals (Phase 13 task 2.3), for a look by eye. One headless browser, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-animals-shots.mjs
// Writes p4shots/north-animals/*.png: the humpbacks' bubble net from a boat (the ring rising, the herring boiling, the lunge with
// the jaws open, the whales resting with the gulls over them), the bubble spiral from under the water, the orca pod in the fjord,
// the seals on their ledge and Puffin Stack's colony. Each sight is forced (encounters.force) where it belongs, in calm weather at
// 10:00. Prints what each picture holds (draw calls, triangles) and exits 1 on a console error.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ROOT } from '../dive/harness.mjs';

const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/north/region.js');
const OUT = join(ROOT, 'p4shots/north-animals/'); mkdirSync(OUT, { recursive: true });
const S = P.sites, L = P.life;
const h = await open('index.html', `region=north&hour=10&mute=1&x=${S.herring.x.toFixed(1)}&z=${S.herring.z.toFixed(1)}`, { width: 960, height: 540 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 }).catch(() => {});
/** A close look: the camera `d` m from (x, z) on bearing `a`, `y` m up, looking at a point `ty` m up there (after the game's camera). */
const look = (x, z, a, d, y, ty) => h.ev(([x, z, a, d, y, ty]) => { const c = window.__tw.camera; c.position.set(x + Math.sin(a) * d, y, z + Math.cos(a) * d); c.lookAt(x, ty, z); c.updateMatrixWorld(true); }, [x, z, a, d, y, ty]);
const shot = async (name) => {
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: OUT + name + '.png' });
  const i = await h.ev(() => { const r = window.__tw.renderer.info.render; return { calls: r.calls, tris: r.triangles }; });
  console.log(`${OUT}${name}.png  ${i.calls} calls, ${(i.tris / 1e6).toFixed(2)} M triangles`);
};
/** The boat at (x, z) heading `yaw`, held still, the camera behind her; then `id` forced 70 m ahead (or near). */
const aboard = (x, z, yaw, id, pitch = 0.1) => h.ev(([x, z, yaw, id, pitch]) => {
  const tw = window.__tw, B = tw.boat, Pl = tw.player;
  tw.weather.force('calm', { instant: true }); tw.state.g.time = 10 / 24 * 1200;
  window.__twTeleport(x, z, 'swim', null, yaw, 0.1); tw.advance(0.5);
  Pl.setMode('helm'); B.position.set(x, 0, z); B.heading = yaw; B.speed = 0;
  for (let k = 0; k < 10; k++) { tw.advance(0.3); B.position.x = x; B.position.z = z; B.heading = yaw; B.speed = 0; }
  tw.cam.reset(yaw, pitch); tw.cam.settle(); tw.encounters.stop();
  return id ? tw.encounters.force(id) : true;
}, [x, z, yaw, id, pitch]);
/** Step the game to `T` seconds into the current bubble net (its own clock), holding the boat. */
const until = (id, T, maxS = 80) => h.ev(([id, T, maxS]) => {
  const tw = window.__tw, B = tw.boat, x = B.position.x, z = B.position.z, yaw = B.heading;
  for (let k = 0; k < maxS * 10; k++) { const e = tw.encounters.get(id); if (!e || (e.debug.T ?? 1e9) >= T) break; tw.advance(0.1); B.position.x = x; B.position.z = z; B.heading = yaw; B.speed = 0; }
  const e = tw.encounters.get(id); return e ? e.debug : null;
}, [id, T, maxS]);

// 1. the bubble net from a boat
console.log('forced:', await aboard(S.herring.x, S.herring.z, 0.6, 'bubblenet', 0.05));
for (const [T, name, d0, y0] of [[9.5, 'bubblenet-1-ring', 45, 9], [13.8, 'bubblenet-2-herring', 40, 7], [15.6, 'bubblenet-3-lunge', 38, 3], [16.8, 'bubblenet-4-jaws', 32, 2.5], [27, 'bubblenet-5-gulls', 55, 3]]) {
  const d = await until('bubblenet', T); console.log(`  T ${d && d.T.toFixed(1)}: whales ${d && JSON.stringify(d.whales)}`);
  if (d) await look(d.x, d.z, Math.PI + 0.6, d0, y0, 1); await shot(name);
}
// 2. the spiral from under the water: a diver 30 m off the ring, 10 m down, looking at it
await h.ev(([x, z]) => { const tw = window.__tw; tw.encounters.stop(); window.__twTeleport(x, z, 'dive', -10, 0.6, -0.05); tw.advance(1); tw.cam.reset(0.6, -0.05); tw.cam.settle(); return tw.encounters.force('bubblenet'); }, [S.herring.x - 40, S.herring.z - 40]);
{ const d = await h.ev(() => { const tw = window.__tw, P = tw.player.position, x = P.x, y = P.y, z = P.z; for (let k = 0; k < 80; k++) { tw.advance(0.1); P.set(x, y, z); } return tw.encounters.get('bubblenet')?.debug; });
  if (d) await look(d.x, d.z, Math.PI + 0.6, d.RR + 9, -9, -9); await shot('bubblenet-6-underwater-spiral'); }
// 3. the orca pod in the fjord basin
await aboard(S.basin.x, S.basin.z, 2.3, 'orcas', 0.08);
await h.ev(() => { const tw = window.__tw, B = tw.boat, x = B.position.x, z = B.position.z; for (let k = 0; k < 400; k++) { tw.advance(0.1); B.position.x = x; B.position.z = z; B.speed = 0; const e = tw.encounters.get('orcas'); if (k > 60 && e && e.debug.animals.filter((a) => a.y > -1.2).length >= 2) break; } });
{ const d = await h.ev(() => window.__tw.encounters.get('orcas')?.debug); console.log('  orcas:', JSON.stringify(d));
  const a = d && d.animals.reduce((m, q) => (q.y > m.y ? q : m), d.animals[0]);
  if (a) await look(a.x, a.z, 2.3 + Math.PI + 0.5, 30, 4, 0); await shot('orcas'); }
// 4. the seals on a ledge, from a boat 45 m off it
{ const q = L.haulouts.ledges[0], x = q.x + Math.sin(q.heading) * 48, z = q.z + Math.cos(q.heading) * 48;
  await aboard(x, z, q.heading + Math.PI, 'seals', 0.1); const d = await h.ev(() => { for (let k = 0; k < 30; k++) window.__tw.advance(0.1); return window.__tw.encounters.get('seals')?.debug; });
  console.log('  seals:', JSON.stringify(d)); await look(q.x, q.z, q.heading, 26, 5, 0.5); await shot('seals-ledge'); }
// 5. Puffin Stack's colony, from 220 m off
{ const C = L.colonies.find((c) => c.id === 'puffin-stack'), a = C.th, x = C.x + Math.sin(a) * 220, z = C.z + Math.cos(a) * 220;
  await aboard(x, z, a + Math.PI, null, -0.05); await h.ev(() => { for (let k = 0; k < 60; k++) window.__tw.advance(0.2); });
  const n = await h.ev(() => (window.__tw.birds._test.regionCols.get('puffin-stack')?.agents.length) ?? 0); console.log('  colony birds:', n);
  await look(C.x, C.z, a, 110, 12, 40); await shot('puffin-stack'); }
const bad = h.errors.length;
await h.close();
process.exit(bad ? 1 : 0);
