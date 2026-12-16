// Pictures of the cold north's big animals (Phase 13 task 2.3), for a look by eye. One headless browser, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-animals-shots.mjs
// Writes p4shots/north-animals/*.png: the humpbacks' bubble net from a boat (the ring rising, the herring boiling, the lunge with
// the jaws open, the whales resting with the gulls over them), the bubble spiral from under the water, the orca pod in the fjord,
// the seals on their ledge and Puffin Stack's colony (from off the stack, and close at the ledges and the puffins' turf). Each sight is forced (encounters.force) where it belongs, in calm weather at
// 10:00. Prints what each picture holds (draw calls, triangles) and exits 1 on a console error.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ROOT } from '../dive/harness.mjs';

const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/north/region.js');
const OUT = join(ROOT, 'p4shots/north-animals/'); mkdirSync(OUT, { recursive: true });
const S = P.sites, L = P.life;
const { SKERRIES: { stack: ST } } = await import('../../regions/north/layout.js');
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
for (const [T, name, d0, y0] of [[9.5, 'bubblenet-1-ring', 45, 9], [13.8, 'bubblenet-2-herring', 40, 7]]) {
  const d = await until('bubblenet', T); console.log(`  T ${d && d.T.toFixed(1)}: whales ${d && JSON.stringify(d.whales)}`);
  if (d) await look(d.x, d.z, Math.PI + 0.6, d0, y0, 1); await shot(name);
}
/** The whale most out of the water just now (the lunge model is drawn while `lunging`). */
const topWhale = (d) => d && d.whales.filter((w) => w.lunging).reduce((m, w) => (!m || w.y > m.y ? w : m), null);
// the lunge from the boat's deck, about 40 m off, and the jaws close to, from in front and a little to one side
{ const d = await until('bubblenet', 15.9); const w = topWhale(d); console.log(`  T ${d && d.T.toFixed(1)}: whales ${d && JSON.stringify(d.whales)}`);
  if (d) await look(d.x, d.z, Math.PI + 0.6, 40, 3, 1.5); await shot('bubblenet-3-lunge');
  if (w) { const hx = w.x + Math.sin(w.yaw) * 4, hz = w.z + Math.cos(w.yaw) * 4; await look(hx, hz, w.yaw + 0.75, 15, 2.2, 2.2); } await shot('bubblenet-4-jaws');
  if (w) { await look(w.x + Math.sin(w.yaw) * 3, w.z + Math.cos(w.yaw) * 3, w.yaw + Math.PI / 2, 16, 2, 1.5); } await shot('bubblenet-4b-side'); }
{ const d = await until('bubblenet', 27); if (d) await look(d.x, d.z, Math.PI + 0.6, 55, 3, 1); await shot('bubblenet-5-gulls'); }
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
// 5. Puffin Stack's colony: from a boat off the stack, then the camera close at the ledges (guillemots and kittiwakes) and the
// turf cap (puffins), looking in at the birds
{ const C = L.colonies.find((c) => c.id === 'puffin-stack'), a = C.th, x = C.x + Math.sin(a) * 220, z = C.z + Math.cos(a) * 220;
  await aboard(x, z, a + Math.PI, null, -0.05); await look(C.x, C.z, a, 110, 12, 40); await shot('puffin-stack');
  // close in (the colony draws its birds near the player), then the long lens
  await aboard(C.x + Math.sin(a) * (ST.rad + 45), C.z + Math.cos(a) * (ST.rad + 45), a + Math.PI, null, -0.05); await h.ev(() => { for (let k = 0; k < 60; k++) window.__tw.advance(0.2); });
  const B = await h.ev(() => (window.__tw.birds._test.regionCols.get('puffin-stack')?.agents || []).map((q) => ({ id: q.B.id, x: q.x, y: q.y, z: q.z, v: q.v })));
  console.log('  colony birds:', B.length);
  /** the sitting bird of kind `ids` with the most sitting birds within 8 m, seen through a long lens (as through binoculars) from
   *  `d` m out from the stack's middle and `up` m above it, the camera moved out until its line to the bird is clear of the rock */
  const at = (ids, d, up, fov, name, fromBoat = false) => h.ev(([B, ids, d, up, fov, Cx, Cz, fromBoat]) => {
    const TAU24 = Math.PI / 12, tw = window.__tw, g = (x, z) => tw.world.groundAt(x, z);
    const P0 = tw.boat.position, own = B.filter((q) => ids.includes(q.id) && q.y > 2 && q.v < 0.5 && (!fromBoat || Math.hypot(q.x - P0.x, q.z - P0.z) < Math.hypot(Cx - P0.x, Cz - P0.z))); if (!own.length) return null;
    const best = own.map((q) => [q, own.filter((r) => Math.hypot(r.x - q.x, r.y - q.y, r.z - q.z) < 8).length]).sort((p, q) => q[1] - p[1])[0][0];
    // the bearing (of 24, starting out from the stack's middle) whose line of sight to the bird is clear of the rock nearest in
    const a0 = Math.atan2(best.x - Cx, best.z - Cz), c = tw.camera;
    const clear = (a, r) => { for (let k = 1; k <= 20; k++) if (g(best.x + Math.sin(a) * r * k / 20, best.z + Math.cos(a) * r * k / 20) > best.y + up * k / 20 - 0.25) return false; return true; };
    let a = a0, r = 1e9;
    for (let j = 0; j < 24; j++) { const b = a0 + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * TAU24; for (let q = d; q < Math.min(r, 70); q += 2) if (clear(b, q)) { a = b; r = q; break; } }
    if (r > 1e8) r = d;
    if (fromBoat) { const P = tw.boat.position; a = Math.atan2(P.x - best.x, P.z - best.z); r = Math.hypot(P.x - best.x, P.z - best.z); up = 4 - best.y; }
    // the birds pick near or far drawing (and the frustum) from the camera in their own update: place it, step once, place it again
    const put = () => { c.position.set(best.x + Math.sin(a) * r, best.y + up, best.z + Math.cos(a) * r); c.lookAt(best.x, best.y + 0.2, best.z); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(true); };
    // (the game's camera moves first in a step), so after a step the birds are updated once more with this camera
    c.userData.fov0 = c.fov; put(); tw.advance(0.05); put(); tw.birds.update(0.001, tw.birds._test.E.t + 0.001, tw.player.position, tw.player.mode); put();
    return { id: best.id, r: Math.round(r), bearing: +(a - a0).toFixed(2), near: own.filter((q) => Math.hypot(q.x - best.x, q.y - best.y, q.z - best.z) < 8).length };
  }, [B, ids, d, up, fov, C.x, C.z, fromBoat]).then(async (r) => {
    console.log('  ', name, JSON.stringify(r)); await shot(name);
    await h.ev(() => { const c = window.__tw.camera; if (c.userData.fov0) { c.fov = c.userData.fov0; c.updateProjectionMatrix(); } });
  });
  await at(['guillemot', 'kittiwake'], 12, 2, 7, 'puffin-stack-ledges', true);   // from the boat's deck, through binoculars
  await at(['puffin'], 9, 4, 12, 'puffin-stack-puffins');
}
const bad = h.errors.length;
await h.close();
process.exit(bad ? 1 : 0);
