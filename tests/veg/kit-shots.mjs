// A proving ground for the vegetation and rock kit: node --import ./tests/zone/on-index.mjs tests/veg/kit-shots.mjs [tag]
// Builds a flat platform in the sky over the sea (so no island is in the way) and lays out: every rock key, the palms and understorey, a slope
// with rocks and trees on it, and a jetty. Writes p4shots/veg/kit-<view>-<tag>.png. Look at the pictures; there is no verdict.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const tag = process.argv[2] || 'now', OUT = ROOT + 'p4shots/veg/'; mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
await h.page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
await h.ev(() => { window.__tw.freeze = true; });
const views = await h.ev(async () => {
  const T = window.__tw, THREE = await import('three'), S = await import('/shore.js'), R = await import('/rock-kit.js');
  const BX = 0, BZ = -2400, Y = 40;   // the platform's centre
  const grp = new THREE.Group(); grp.name = 'kitlab'; T.scene.add(grp);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 120).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#c9b98a' })); floor.position.set(BX, Y - 0.05, BZ); grp.add(floor);
  const flat = () => Y, slope = (x, z) => Y + 0.55 * (x - BX - 40) * (x > BX + 40 ? 1 : 0), rng = (() => { let a = 5; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
  const sc = new S.Scatter();
  { const g = new THREE.PlaneGeometry(60, 120, 1, 1).rotateX(-Math.PI / 2), pa = g.attributes.position; for (let q = 0; q < pa.count; q++) pa.setY(q, 0.55 * (pa.getX(q) + 30)); g.computeVertexNormals(); const ramp = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#b5a574', side: THREE.DoubleSide })); ramp.position.set(BX + 40 + 30, Y, BZ); grp.add(ramp); }   // the visible slope the props stand on
  // rocks, two rows: every key at scale 1.4 on flat ground
  let i = 0; const keys = Object.values(R.ROCK_KITS).flat(), old = ['rockA', 'rockB', 'rockC', 'slab'];
  for (const k of keys) { const kit = Object.keys(R.ROCK_KITS).find((q) => R.ROCK_KITS[q].includes(k)); sc.addOn(flat, k, BX - 50 + (i++) * 6, BZ - 20, { s: 1.4, ry: 0.4, c: R.rockTint(kit, rng) }); }
  i = 0; for (const k of old) sc.addOn(flat, k, BX - 50 + (i++) * 6, BZ - 28, { s: 1.4, ry: 0.4 });
  // palms and understorey
  for (let q = 0; q < 4; q++) sc.addOn(flat, 'palm' + q, BX - 42 + q * 12, BZ + 2, { s: 1, ry: q });
  for (let q = 0; q < 6; q++) { sc.addOn(flat, q < 3 ? 'undergrowthA' : 'undergrowthB', BX - 36 + q * 4, BZ - 8, { s: 1.2, ry: q }); }
  sc.addOn(flat, 'shrubA', BX + 6, BZ - 8, { s: 1.2 }); sc.addOn(flat, 'shrubB', BX + 11, BZ - 8, { s: 1.2 }); sc.addOn(flat, 'gorse', BX + 16, BZ - 8, { s: 1.2 }); sc.addOn(flat, 'fern', BX + 20, BZ - 8, { s: 1.2 });
  // a slope: rocks, palms, pines, a bush
  for (let q = 0; q < 5; q++) { sc.addOn(slope, 'palm1', BX + 46 + q * 6, BZ + 6 - q, { s: 1 }); R.placeRock(sc, slope, 'granite', BX + 46 + q * 6, BZ - 4, rng, { s: 1.6 }); R.placeRock(sc, slope, 'basalt', BX + 46 + q * 6, BZ - 14, rng, { s: 1.8 }); sc.addOn(slope, 'pine', BX + 46 + q * 6, BZ + 14, { s: 1 }); sc.addOn(slope, 'shrubA', BX + 46 + q * 6, BZ - 22, { s: 1.2 }); }
  sc.finish(grp);
  // a jetty on the platform
  const b = new S.Builder(5), r = S.addDock(b, rng, () => Y - 1.6, BX - 20, BZ + 40, 's', 14);
  const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.position.y = Y - 1.1 + 0.0; m.position.y = 0; grp.add(m);
  // the dock's own height is its y option (1.1 above 0); lift the whole thing to the platform: its piles reach down to G
  m.position.y = Y - 0.0;
  const cam = (cx, cy, cz, tx, ty, tz) => ({ cx: BX + cx, cy: Y + cy, cz: BZ + cz, tx: BX + tx, ty: Y + ty, tz: BZ + tz });
  return { bx: BX, bz: BZ, list: {
    rocks: cam(-23, 5, -2, -23, 1, -24), rocks2: cam(-30, 2.2, -12, -30, 1, -25), palms: cam(-24, 6, 30, -24, 6, 0), under: cam(-30, 2.5, 0, -28, 0.6, -8), slope: cam(34, 6, 36, 62, 10, -4), jetty: cam(-26, 5, 20, -20, 1, 52),
  } };
});
for (const [name, c] of Object.entries(views.list)) {
  await h.ev((c) => { const T = window.__tw; T.boat.position.set(c.cx, 0, c.cz - 40); T.boat.speed = 0; T.player.setMode('helm'); T.advance(1); const C = T.camera; C.position.set(c.cx, c.cy, c.cz); C.lookAt(c.tx, c.ty, c.tz); C.updateMatrixWorld(); T.noRender = false; }, c);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.waitForTimeout(500);
  await h.ev((c) => { const C = window.__tw.camera; C.position.set(c.cx, c.cy, c.cz); C.lookAt(c.tx, c.ty, c.tz); C.updateMatrixWorld(); }, c);
  await h.page.screenshot({ path: `${OUT}kit-${name}-${tag}.png` });
  console.log('shot', `kit-${name}-${tag}.png`);
}
console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
await h.close();
