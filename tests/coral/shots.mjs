// Coral screenshots (agent P): node tests/coral/shots.mjs [names,comma] -> p4shots/coral/
// lineup of every kind, each reef type under water and from the boat, night with the dive light.
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/coral/';
mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || '';
const want = (n) => !only || only.split(',').some((o) => n.includes(o));
const h = await open('index-coral.html', 'play=1&hour=11');
const shot = async (name) => {
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: OUT + name + '.png' });
  return h.ev(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles }; });
};
await h.ev(() => { __tw.corals.finish(); __tw.advance(0.5); });
const sites = await h.ev(() => __tw.corals.sitesInfo());
for (const s of sites) console.log(s.id, s.type, s.x, s.z, s.y, JSON.stringify(s.recipe));
const kinds = await h.ev(async () => Object.keys((await import('/corals.js')).CORAL_KINDS));
// 1. the lineup: every kind (all variants) on the sand south of home, four kinds per picture
if (want('lineup')) {
  const rows = await h.ev(async (kinds) => {
    const C = await import('/corals.js'), g = __tw.world.groundAt, out = [];
    for (let row = 0; row * 4 < kinds.length; row++) {   // four kinds per picture, left to right as listed, variants behind
      const items = [], ks = kinds.slice(row * 4, row * 4 + 4), z0 = 150 + row * 30;
      ks.forEach((k, i) => C.CORAL_KINDS[k].variants.forEach((_, v) => { const K = C.CORAL_KINDS[k], x = 5.4 - i * 3.6, z = z0 + v * 3; items.push({ kind: k, v, x, y: g(x, z), z, s: K.s[1] * (K.small ? 1.6 : 1), ry: 0.6 }); }));
      C.createCoralPatch({ items, parent: __tw.scene });
      out.push({ z0, ks });
    }
    return out;
  }, kinds);
  // clear the stage: hide the diver and the scenery clumps (seagrass, kelp, rocks) so every kind can be seen
  const stage = (on) => h.ev((on) => { __tw.player.model.visible = on; __tw.scene.traverse((o) => { if (o.name?.startsWith('scn-')) o.visible = on; }); }, on);
  await stage(false);
  // the diver stays (hidden) behind the camera so its light still falls on the row; the camera is placed by hand
  const frame = (z0, back, up) => h.ev(([z0, back, up]) => {
    const g = __tw.world.groundAt(0, z0 + 3), c = __tw.camera;
    c.position.set(0, Math.min(-0.8, g + up), z0 - back); c.lookAt(0, g + 0.4, z0 + 3); c.updateMatrixWorld();
    __tw.corals.update(0.016, __tw.clock.t, { x: 0, z: z0 });
  }, [z0, back, up]);
  for (let i = 0; i < rows.length; i++) {
    console.log('lineup', i, rows[i].ks.join(', '));
    await h.go(0, -1.4, rows[i].z0 - 16, 0, 0.42, 1); await stage(false); await frame(rows[i].z0, 7.5, 3.2);
    console.log(JSON.stringify(await shot(`lineup-${i + 1}`)));
  }
  // close-ups of the animated and glowing ones at night with the dive light
  await h.ev(() => { __tw.state.g.upgrades.diveLight = 1; __tw.state.g.time = 23 / 24 * 1200; __tw.advance(0.5); if (!__tw.dive.light.on) __tw.dive.light.toggle(); __tw.advance(0.6); });
  for (let i = 0; i < rows.length; i++) { await h.go(0, -1.6, rows[i].z0 - 7, 0, 0.5, 1); await stage(false); await frame(rows[i].z0, 6, 2.6); console.log(JSON.stringify(await shot(`lineup-${i + 1}-night-light`))); }
  await h.ev(() => { __tw.state.g.time = 11 / 24 * 1200; if (__tw.dive.light.on) __tw.dive.light.toggle(); __tw.advance(0.5); });
  await stage(true);
}
// 2. every reef: under water (two views) and from the boat
const VIEW = {   // [s (m seaward of the spot), u (along), height above the floor, yaw offset from seaward, pitch]
  fringing: [[4, -10, 2.2, 0.8, 0.35], [24, 0, 3, 3.14, 0.3]],
  barrier: [[-4, 0, 1.8, 0, 0.45], [26, 6, 4, 2.6, 0.25]],
  patch: [[0, -20, 3, 0.6, 0.35], [0, 0, 6, 1.5, 0.6]],
  pinnacle: [[0, -18, 20, 0, 0.15], [-12, 0, 27, 0.9, 0.45]],
  lagoon: [[0, -24, 2.5, 0.5, 0.3], [6, 6, 4.5, 2.4, 0.55]],
  mesophotic: [[-10, 0, 3, 0.2, 0.35], [0, -20, 3, 1.4, 0.3]],
  spurgroove: [[6, 4.5, 2, 0, 0.25], [-2, -8, 3.5, 0.6, 0.45]],
  cave: [[12, 0, 1.6, 3.14, 0.1], [3.8, 0, 0.4, 3.14, -0.1]],
};
for (const s of sites) {
  const V = VIEW[s.type];
  for (let k = 0; k < V.length; k++) {
    const name = `${s.type}-${k + 1}`; if (!want(name)) continue;
    const [sv, uv, hv, yo, pitch] = V[k];
    const r = await h.ev(([id, sv, uv, hv, yo]) => {
      const S = __tw.corals.sites.find((q) => q.id === id), tx = S.nz, tz = -S.nx, x = S.x + S.nx * sv + tx * uv, z = S.z + S.nz * sv + tz * uv;
      const yaw = Math.atan2(S.nx, S.nz) + yo;
      return { x, z, y: Math.min(-1.2, __tw.world.groundAt(x, z) + hv), yaw };
    }, [s.id, sv, uv, hv, yo]);
    await h.go(r.x, r.y, r.z, r.yaw, pitch, 1.5);
    await h.ev(() => { __tw.corals.finish(); __tw.advance(1.5); });
    await h.go(r.x, r.y, r.z, r.yaw, pitch, 0.6);
    console.log(name, JSON.stringify(await shot(name)), JSON.stringify(await h.ev(() => ({ coral: __tw.corals.stats.lod, loaded: __tw.corals.stats.loaded }))));
  }
  const bname = `${s.type}-boat`;
  if (want(bname)) {
    await h.ev(([id]) => {
      const tw = __tw, S = tw.corals.sites.find((q) => q.id === id), B = tw.boat, P = tw.player;
      const x = S.x - S.nx * 30, z = S.z - S.nz * 30 + 10, yaw = Math.atan2(S.x - x, S.z - z);
      B.position.set(x, 0, z); B.heading = yaw; B.speed = 0; P.setMode('helm'); tw.advance(2); tw.corals.finish(); tw.advance(2); tw.cam.reset(B.heading); tw.cam.settle(); tw.advance(0.3);
    }, [s.id]);
    console.log(bname, JSON.stringify(await shot(bname)));
  }
  const nname = `${s.type}-night`;
  if (want(nname) && ['lagoon', 'cave', 'patch', 'fringing'].includes(s.type)) {
    const V0 = V[s.type === 'cave' ? 1 : 0];
    const r = await h.ev(([id, sv, uv, hv, yo]) => {
      const S = __tw.corals.sites.find((q) => q.id === id), tx = S.nz, tz = -S.nx, x = S.x + S.nx * sv + tx * uv, z = S.z + S.nz * sv + tz * uv;
      __tw.state.g.upgrades.diveLight = 1; __tw.state.g.time = 23 / 24 * 1200; __tw.advance(0.3);
      return { x, z, y: Math.min(-1.2, __tw.world.groundAt(x, z) + hv), yaw: Math.atan2(S.nx, S.nz) + yo };
    }, [s.id, ...V0]);
    await h.go(r.x, r.y, r.z, r.yaw, V0[4], 1);
    await h.ev(() => { if (!__tw.dive.light.on) __tw.dive.light.toggle(); __tw.advance(0.8); });
    console.log(nname, JSON.stringify(await shot(nname)));
    await h.ev(() => { __tw.state.g.time = 11 / 24 * 1200; if (__tw.dive.light.on) __tw.dive.light.toggle(); __tw.advance(0.5); });
  }
}
await h.close();
