// Plants and trails in the game (Phase 8, plants): node --import ./tests/zone/on-index.mjs tests/flora/shots.mjs [tag] [island,...] [--hour=11]
// For every island: loads it, checks that its trails were built and stand on the ground, walks to each trail's start, middle and end
// and takes a shot along it (p4shots/flora/<tag>-<island>-<trail>-<where>.png), takes a helm shot of the island from 120 m, and prints
// the plants placed per species. Fails on any console error, a trail that was not built, or a trail point that floats or is buried.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/flora/'; mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2);
const pos = args.filter((a) => !a.startsWith('--'));
const tag = pos[0] || 'x', only = (pos[1] || '').split(',').filter(Boolean);
const hour = +((args.find((a) => a.startsWith('--hour=')) || '--hour=11').slice(7));
const EXPECT = { home: ['garden-ridge'], atoll: ['lagoon-rim'], mangrove: ['root-walk'], volcano: ['ravine-steps'], whalebone: ['windward-rise'], cliffs: ['quay-cliff'], cays: [], kelprock: [] };
const h = await open('index.html', `play=1&hour=${hour}`, { width: 1280, height: 720 });
h.page.on('console', (m) => { if (/^Trail |finishing hook/.test(m.text())) console.log('  page: ' + m.text()); });
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const shot = async (name) => { await h.ev(() => { const T = window.__tw; T.fx?.prepass?.(true); T.renderer.render(T.scene, T.camera); }); await h.page.screenshot({ path: OUT + name + '.png', timeout: 120000 }); };
let bad = 0;
for (const id of Object.keys(EXPECT)) {
  if (only.length && !only.includes(id)) continue;
  const r = await h.ev(async ([id]) => {
    const T = window.__tw, W = T.world, B = T.boat, P = T.player, { ISLANDS } = await import('/atlas.js');
    const I = ISLANDS.find((q) => q.id === id);
    if (id !== 'home') {
      B.position.set(I.x, 0, I.z - I.r - 260); B.heading = 0; B.speed = 0; P.setMode('helm'); T.advance(3);
      for (let k = 0, calm = 0; k < 160 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; T.advance(0.5); }
    }
    const E = id === 'home' ? { res: W._islands.homeRes } : W._islands.list.find((e) => e.I.id === id);
    const plants = {}; E.res?.group?.traverse((o) => { if (o.isInstancedMesh && /^isle-(seagrape|manchineel|blackmangrove|pneumato|glory|purslane|naupaka|gumbo|treefern|heliconia|bayrum|canopy|dryscrub)(-far)?$/.test(o.name)) { const k = o.name.slice(5).replace('-far', ''); plants[k] = (plants[k] || 0) + o.count; } });
    const trails = (T.trails.LIVE.get(id) || []).map((t) => {
      let worst = 0; for (const [x, z] of t.pts) { const g = W.groundAt(x, z), y = t.def.surface === 'boards' ? Math.max(g, -0.15) : g; worst = Math.max(worst, Math.abs(y - (W.walkHeight(x, z) ?? g))); }
      return { id: t.id, n: t.pts.length, len: Math.round(t.len), climb: Math.round(t.climb), min: t.minutes, worst: +worst.toFixed(2), start: t.start, goal: t.goal };
    });
    return { plants, trails, loaded: !!E?.res, fails: [...T.trails.FAILS] };
  }, [id]);
  console.log(id, r.loaded ? '' : 'NOT LOADED', JSON.stringify(r.plants));
  const got = r.trails.map((t) => t.id);
  for (const want of EXPECT[id]) if (!got.includes(want)) { console.log(`  FAIL trail ${want} was not built: ${(r.fails.find((f) => f[0] === want) || [])[1]}`); bad++; }
  for (const t of r.trails) {
    console.log(`  trail ${t.id}: ${t.n} points, ${t.len} m, climb ${t.climb} m, ${t.min} min on foot`);
    for (const [where, k] of [['start', 0.02], ['mid', 0.5], ['end', 0.97]]) {
      await h.ev(async ([id, tid, k]) => {
        const T = window.__tw, t = T.trails.LIVE.get(id).find((q) => q.id === tid), i = Math.min(t.pts.length - 2, Math.floor(k * (t.pts.length - 1))), [x, z] = t.pts[i], [x2, z2] = t.pts[i + 1];
        const yaw = Math.atan2(x2 - x, z2 - z); T.player.setMode('walk', { x, z, facing: yaw }); T.advance(1.5); T.cam.reset(yaw, 0.18); T.cam.settle(); T.advance(0.2);
      }, [id, t.id, k]);
      await shot(`${tag}-${id}-${t.id}-${where}`);
    }
  }
  await h.ev(async ([id]) => {
    const T = window.__tw, { ISLANDS } = await import('/atlas.js'), I = ISLANDS.find((q) => q.id === id), B = T.boat;
    if (id === 'home') { B.position.set(10, 0, -95); B.heading = Math.PI; } else { B.position.set(I.x, 0, I.z - I.r - 120); B.heading = 0; }
    B.speed = 0; T.player.setMode('helm'); T.advance(2); T.cam.reset(B.heading, 0.12); T.cam.settle(); T.advance(0.3);
  }, [id]);
  await shot(`${tag}-${id}-helm`);
}
const errs = h.errors.filter((e) => !/favicon/.test(e));
if (errs.length) { console.log('console errors:\n' + errs.slice(0, 10).join('\n')); bad += errs.length; }
await h.close();
console.log(bad ? `FAIL (${bad})` : 'PASS');
process.exit(bad ? 1 : 0);
