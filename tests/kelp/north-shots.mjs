// Kelp Sound shots (Phase 13 task 2.1): one headless page started in the north (?region=north), the diver put among the plants
// beside the big clearing, looking into it, looking up through the forest, low over the stones, and from 3 m under the surface.
// Saves p3shots/dive/kelpsound-*.png and prints what the forest draws in each. Run alone (one browser):
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/kelp/north-shots.mjs [hour]
import { open } from '../dive/harness.mjs';
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { KELP } = await import('../../regions/north/kelp.js');
const hour = Number(process.argv[2] || 11);
const hall = KELP.clearings[0], x = hall.x + hall.r + 7, z = hall.z;
const h = await open('index.html', `region=north&hour=${hour}&mute=1&x=${x}&z=${z}`, { width: 1280, height: 720 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 }).catch(() => {});
const views = [
  ['beside', x, -8.5, z, -Math.PI / 2, 0.05],      // among the plants, looking west into the hall
  ['up', x + 4, -10, z + 3, -Math.PI / 2 + 0.6, -0.75],   // looking up through the fronds
  ['low', x + 20, -10.4, z - 10, 0.9, 0.1],        // low over the stones, along the forest
  ['top', x, -3, z, -Math.PI / 2, 0.55],           // 3 m under the surface, looking down on it
];
for (const [name, vx, vy, vz, yaw, pitch] of views) {
  const p = await h.go(vx, vy, vz, yaw, pitch, 3);
  const s = await h.shot(`kelpsound-${name}`);
  const k = await h.ev(() => { const R = __tw.kelp.region; if (!R) return null; const m = R.measure(); return { ready: R.stats.ready, tris: m.tris, calls: m.drawCalls, plants: R.stats.plants, cover: +R.stats.cover.toFixed(2), crabs: R.crabs ? R.crabs.filter((c) => c.on).length : 0 }; });
  console.log(name, JSON.stringify({ p: p.p, g: p.g, under: p.under, frame: { calls: s.calls, tris: s.tris }, kelp: k }));
}
await h.close();
