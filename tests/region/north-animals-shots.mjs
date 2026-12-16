// Pictures of the cold north's big animals (Phase 13 task 2.3), for a look by eye. One headless browser, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-animals-shots.mjs
// Writes p4shots/north-animals/*.png: the humpbacks' bubble net from a boat (the ring rising, the herring boiling, the lunge with
// the jaws open, the whales resting with the gulls over them), the bubble spiral from under the water, the orca pod in the fjord,
// the seals on their ledge and Puffin Stack's colony (from off the stack, and close at the ledges and the puffins' turf). Each sight is forced (encounters.force) where it belongs, in calm weather at
// 10:00. The lunge is taken from the boat's deck 40, 80 and 150 m off, close from the side and at the jaws, from above, sinking
// back, and from the water while swimming; the colony from a boat 150 and 80 m off its sunlit side and 110 m off its shadow side.
// --only=lunge,colony,others takes a part. Prints each show's cost (draw calls, triangles of its own meshes), the programs linked
// since the bout began, and exits 1 on a console error.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ROOT } from '../dive/harness.mjs';

const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/north/region.js');
const OUT = join(ROOT, 'p4shots/north-animals/'); mkdirSync(OUT, { recursive: true });
const S = P.sites, L = P.life;
const ONLY = (process.argv.find((q) => q.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean), want = (k) => !ONLY.length || ONLY.includes(k);   // --only=lunge,colony,others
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

/** What is drawn now: draw calls and triangles of one frame, and the programs linked so far. */
// (a frame is several passes: the counters are left to add up over one whole frame, two frames in)
const frameInfo = () => h.page.evaluate(() => new Promise((res) => { const i = window.__tw.renderer.info; requestAnimationFrame(() => requestAnimationFrame(() => { i.autoReset = false; i.reset(); requestAnimationFrame(() => { const o = { calls: i.render.calls, tris: i.render.triangles, programs: i.programs.length, names: i.programs.map((q) => (q.name || '') + '|' + ((String(q.cacheKey || '').match(/tw-[A-Za-z0-9_-]+/) || [String(q.cacheKey || '').slice(0, 24) + ' :: ' + (() => { try { const gl = window.__tw.renderer.getContext(), src = gl.getShaderSource(q.fragmentShader) || ''; return src.slice(-420).replace(/\s+/g, ' '); } catch (e) { return String(e); } })()])[0])) }; i.autoReset = true; res(o); }); })); }));
/** The show's own cost: the frame with its meshes (names starting with one of `names`) shown, less the same frame with them hidden. */
const costOf = async (names) => {
  const on = await frameInfo();
  await h.ev((names) => { const tw = window.__tw; tw.__hid = []; tw.scene.traverse((o) => { if (o.visible && names.some((n) => (o.name || '').startsWith(n))) { o.visible = false; tw.__hid.push(o); } }); }, names);
  const off = await frameInfo();
  const list = await h.ev(() => { const tw = window.__tw, l = tw.__hid.map((o) => `${o.name}${o.isInstancedMesh ? ' x' + o.count : ''}`); for (const o of tw.__hid) o.visible = true; tw.__hid = null; return l; });
  return { calls: on.calls - off.calls, tris: on.tris - off.tris, meshes: list };
};

// 1. the bubble net from a boat
if (want('lunge')) {
  // first a minute at the grounds with no bout, so what links there anyway (the far shadow map's depth pass, farshadow.js, when it
  // first redraws) is told apart from what the bout links
  { await aboard(S.herring.x, S.herring.z, 0.6, null, 0.05); const q0 = await frameInfo(); await h.ev(() => { for (let k = 0; k < 300; k++) window.__tw.advance(0.2); }); const q1 = await frameInfo();
    console.log(`  programs linked in a minute at the grounds before any bout: ${q1.programs - q0.programs} ${JSON.stringify(q1.names.slice(q0.names.length).map((n) => n.slice(0, 40) + ' ... ' + n.slice(-60)))}`); }
  console.log('forced:', await aboard(S.herring.x, S.herring.z, 0.6, 'bubblenet', 0.05));
  const p0 = await frameInfo();
  for (const [T, name, d0, y0] of [[9.5, 'bubblenet-1-ring', 45, 9], [13.8, 'bubblenet-2-herring', 40, 7]]) {
    const d = await until('bubblenet', T); console.log(`  T ${d && d.T.toFixed(1)}: parts ${d && d.parts}, foam ${d && d.foam}`);
    if (d) await look(d.x, d.z, Math.PI + 0.6, d0, y0, 1); await shot(name);
  }
  /** The whale most out of the water just now (the lunge model is drawn while `lunging`). */
  const topWhale = (d) => d && d.whales.filter((w) => w.lunging).reduce((m, w) => (!m || w.y > m.y ? w : m), null);
  // the lunge at its height, from the boat's deck 40, 80 and 150 m off; then close from the side and at the jaws
  { const d = await until('bubblenet', 16.5); const w = topWhale(d); console.log(`  T ${d && d.T.toFixed(1)}: parts ${d && d.parts}, foam ${d && d.foam}, whales ${d && JSON.stringify(d.whales.map((q) => [q.y, q.pitch, q.open, q.side]))}`);
    for (const dist of [40, 80, 150]) { if (d) await look(d.x, d.z, Math.PI + 0.6 + (dist > 60 ? 0.3 : 0), dist, 3, 1.5); await shot(`lunge-boat-${dist}m`); }   // (the 80 and 150 m ones from beside her own boat, which lies 70 m off)
    if (d) { await look(d.x, d.z, Math.PI + 0.6, 40, 3, 1.5); const c = await costOf(['encounter-']); console.log(`  the show at the lunge: ${c.calls} draw calls, ${c.tris} triangles (${c.meshes.join(', ')}); `); const p1 = await frameInfo(), had = p0.names.slice(); const fresh = p1.names.filter((q) => { const k = had.indexOf(q); if (k < 0) return true; had.splice(k, 1); return false; }); console.log(`  programs linked since the bout began: ${p1.programs - p0.programs} ${JSON.stringify(fresh)}`); }
    if (w) { await look(w.x + Math.sin(w.yaw) * 3, w.z + Math.cos(w.yaw) * 3, w.yaw + Math.PI / 2, 17, 2.2, 1.8); } await shot('lunge-side-close');
    if (w) { const hx = w.x + Math.sin(w.yaw) * 4, hz = w.z + Math.cos(w.yaw) * 4; await look(hx, hz, w.yaw + 0.7, 15, 2.4, 2.2); } await shot('lunge-jaws-close');
    if (d) await look(d.x, d.z, Math.PI + 0.6 + 2.2, 30, 9, 1); await shot('lunge-from-above'); }
  { const d = await until('bubblenet', 18.9); if (d) await look(d.x, d.z, Math.PI + 0.6, 40, 3, 1.5); await shot('lunge-sinking-back'); }
  { const d = await until('bubblenet', 27); if (d) await look(d.x, d.z, Math.PI + 0.6, 55, 3, 1); await shot('bubblenet-5-gulls'); }
  // 1b. mid-lunge from the surface, swimming: a swimmer 24 m from the net, the game's own swimming camera turned to the whales
  await h.ev(([x, z]) => { const tw = window.__tw; tw.encounters.stop(); window.__twTeleport(x, z, 'swim', null, 0.6, 0.02); tw.advance(1); return tw.encounters.force('bubblenet'); }, [S.herring.x + 300, S.herring.z + 200]);
  { const d = await h.ev(() => { const tw = window.__tw, P = tw.player.position; let e = tw.encounters.get('bubblenet'); if (!e) return null; const D0 = e.debug, a = 0.6 + Math.PI + 0.9, x = D0.x + Math.sin(a) * 24, z = D0.z + Math.cos(a) * 24, yaw = Math.atan2(D0.x - x, D0.z - z);
      window.__twTeleport(x, z, 'swim', null, yaw, 0.02);
      for (let k = 0; k < 400; k++) { e = tw.encounters.get('bubblenet'); if (!e || e.debug.T >= 16.4) break; tw.advance(0.1); P.x = x; P.z = z; }
      tw.cam.reset(yaw, 0.02); tw.cam.settle(); tw.advance(0.05); P.x = x; P.z = z; return { mode: tw.player.mode, T: e && e.debug.T, cam: tw.camera.position.toArray().map((v) => +v.toFixed(1)) }; });
    console.log('  swimming:', JSON.stringify(d)); await shot('lunge-swimming'); }
  // 2. the spiral from under the water: a diver 30 m off the ring, 10 m down, looking at it
  await h.ev(([x, z]) => { const tw = window.__tw; tw.encounters.stop(); window.__twTeleport(x, z, 'dive', -10, 0.6, -0.05); tw.advance(1); tw.cam.reset(0.6, -0.05); tw.cam.settle(); return tw.encounters.force('bubblenet'); }, [S.herring.x - 40, S.herring.z - 40]);
  { const d = await h.ev(() => { const tw = window.__tw, P = tw.player.position, x = P.x, y = P.y, z = P.z; for (let k = 0; k < 80; k++) { tw.advance(0.1); P.set(x, y, z); } return tw.encounters.get('bubblenet')?.debug; });
    if (d) await look(d.x, d.z, Math.PI + 0.6, d.RR + 9, -9, -9); await shot('bubblenet-6-underwater-spiral'); }
  await h.ev(() => window.__tw.encounters.stop());
}
if (want('others')) {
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
}
// 5. Puffin Stack's colony: from a boat off the stack, then the camera close at the ledges (guillemots and kittiwakes) and the
// turf cap (puffins), looking in at the birds
if (want('colony')) { const C = L.colonies.find((c) => c.id === 'puffin-stack'), a = C.th + Math.PI, foot = ST.rad * 0.8;   // (a: the side the morning sun is on)
  // from a boat 80 m and 150 m off the rock's foot (the camera on her deck, 3 m up), then the long lens on the ledges and the turf
  for (const off of [150, 80]) {
    await aboard(C.x + Math.sin(a) * (foot + off), C.z + Math.cos(a) * (foot + off), a + Math.PI, null, -0.05); await h.ev(() => { for (let k = 0; k < 30; k++) window.__tw.advance(0.2); });
    await look(C.x, C.z, a + 0.16, foot + off, 3, 24); await shot(`colony-boat-${off}m`);   // (from beside her, clear of her sail)
  }
  { const c = await costOf(['colony-crowd']); const st = await h.ev(() => { const s = window.__tw.birds.stats; return { crowd: s.crowd, agents: s.agents, birdDraws: s.drawCalls, birdTris: s.tris }; }); console.log(`  the colony's crowd: ${c.calls} draw calls, ${c.tris} triangles (${c.meshes.join(', ')}); ${JSON.stringify(st)}`); }
  await look(C.x, C.z, a + 0.5, foot + 28, 14, 27); await shot('colony-ledges-close');
  await look(C.x, C.z, a - 0.4, foot + 14, 30, 34); await shot('colony-ledges-closer');
  await look(C.x, C.z, a + 1.2, foot + 6, ST.top + 4, ST.top - 3); await shot('colony-turf-puffins');
  await look(C.x, C.z, a + Math.PI, foot + 110, 3, 24); await shot('colony-boat-110m-shadow-side');
}
const bad = h.errors.length;
await h.close();
process.exit(bad ? 1 : 0);
