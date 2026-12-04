// node tests/species/inzone.mjs [ids] : in-game close-ups of species (p4shots/species/game-<id>.png) on index-species.html.
// Teleports to a zone of the species, re-places the fish around the diver, finds the nearest one and frames it.
// Also prints the console errors of the page (there should be none).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/species/'; mkdirSync(OUT, { recursive: true });
const only = (process.argv[2] || '').split(',').filter(Boolean);
const h = await open('index-species.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const AT = { reef: [60, -84], kelp: [-3920, -1640], deep: [2400, 6900], wreck: [3228, -3244], flats: [1920, 2200], open: [1200, 1500] };
const info = await h.ev(async () => { const m = await import('/sealife.js'); return { n: m.SPECIES.length, all: m.ALL_SPECIES.length, list: m.SPECIES.map((s) => [s.id, s.zones[0]]) }; });
console.log(`SPECIES ${info.n}, ALL_SPECIES ${info.all}`);
const list = info.list.filter(([id]) => !only.length || only.includes(id));
for (const [id, zone] of list) {
  const [x, z] = AT[zone];
  const r = await h.ev(([id, x, z]) => {
    __twTeleport(x - 4, z, 'dive', -5, 0); __tw.boat.position.set(x + 70, 0, z + 70);
    __tw.advance(2);
    let f = null;
    for (let tries = 0; tries < 8 && !f; tries++) {
      __tw.life.reset(__tw.player.position); __tw.advance(1);
      const p = __tw.player.position;
      f = __tw.life.fishNear(p.x, p.y, p.z, 400).find((q) => q.species.id === id) || null;
    }
    if (!f) return { id, found: false };
    const L = (f.species.length ?? 1) * (f.species.show ?? 1), d = Math.max(1.6, L * 1.8), c = __tw.camera;
    const y = Math.min(f.y, -0.8);
    __tw.player.position.set(f.x + 30, Math.min(f.y, -3), f.z + 30);
    c.position.set(f.x + d * 0.75, y + d * 0.35, f.z + d * 0.75); c.lookAt(f.x, y, f.z); c.updateMatrixWorld();
    return { id, found: true, y: +f.y.toFixed(1), len: +L.toFixed(2) };
  }, [id, x, z]);
  if (r.found) await h.page.screenshot({ path: OUT + 'game-' + id + '.png' });
  console.log(JSON.stringify(r));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
