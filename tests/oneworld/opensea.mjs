// The open water between the islands in the real page: node --import ./tests/zone/on-index.mjs tests/oneworld/opensea.mjs <outdir> [shot ...]   (through blane.sh)
//   shot: <place>:<bearing it is seen from>,<distance>,<hour>[,<day>][,<seconds first>]     place: a kind from opensea-rules.js PLACES, or boil, blow, drift, boat, lamps, ghost (the nearest to where one is)
import { open } from '../dive/harness.mjs';
const [out, ...shots] = process.argv.slice(2); const t0 = Date.now(), h = await open('index.html', 'play=1&x=3000&z=1200&hour=11&wx=calm&mute=1', { width: 960, height: 540 }); let fails = 0;
for (const [i, sh] of shots.entries()) {
  const a = Date.now(), [name, rest] = sh.split(':'), [brg, dist, hour, day, secs] = rest.split(',').map(Number);
  const at = await h.ev(async ([name, brg, dist, hour, day]) => {
    const R = await import('./opensea-rules.js'), T = __tw, g = T.state.g; g.time = hour * 50; if (day) g.day = day; const D = (x, z) => -T.world.groundAt(x, z), G = () => g.day * R.DAY + g.time; let p = R.PLACES.find((q) => q.kind === name);
    if (name === 'boil') for (let k = 0; k < 40 && !p; k++) { R.herringAt(-2500, -6000, 2500, G(), D, (x, z) => { if (!p && D(x, z) > 30) p = { x, z }; }); if (!p) g.day++; }
    if (name === 'blow') for (let k = 0; k < 40 && !p; k++) { R.blowsAt(-500, -5500, 5000, G(), D, (x, z) => { p = p || { x, z }; }); if (!p) g.day++; }
    if (name.startsWith('drift')) for (let k = 0; k < 40 && !p; k++) { R.driftAt(0, 0, 6000, G(), D, (x, z, kind) => { if (kind === name.slice(6) || name === 'drift') p = p || { x, z }; }); if (!p) g.day++; }
    if (name === 'boat') { const q = R.GROUNDS.findIndex((_, i) => R.groundOn(i, G())); p = { ...R.lampBoat(q, 0, G()) }; }
    if (name === 'lamps') { while (!R.lampNight(G())) g.day++; p = { ...R.lampAt(8, G(), {}) }; }
    if (name === 'ghost') { while (!R.ghostNight(G())) g.day++; p = { ...R.ghostNight(G()) }; }
    const b = brg * Math.PI / 180, x = p.x + Math.sin(b) * dist, z = p.z - Math.cos(b) * dist, hd = Math.atan2(p.x - x, p.z - z); T.boat.position.set(x, 0, z); T.boat.speed = 0; T.boat.heading = hd; T.player.setMode('helm'); T.cam.reset(hd); T.cam.settle(); return [x | 0, z | 0, D(x, z) | 0, g.day];
  }, [name, brg, dist, hour, day]);
  const n = Math.ceil((secs || 4) / 0.5); for (let k = 0; k < n; k++) { await h.adv(0.5); await new Promise((r) => setTimeout(r, 30)); }
  const s = await h.ev(async () => { const i = __tw.renderer.info.render, L = __tw.landmarks.stats; return { calls: i.calls, tris: i.triangles, sea: __tw.openSea.stats, live: L.live, step: +L.maxStepMs.toFixed(0), build: Object.fromEntries(Object.entries(L.buildMs).filter(([k]) => k.startsWith('os-'))), wx: __tw.weather?.name }; });
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: `${out}/${i}-${name}.jpg`, type: 'jpeg', quality: 84 }); console.log(sh, JSON.stringify(at), JSON.stringify(s), `${((Date.now() - a) / 1000).toFixed(0)} s`);
}
if (h.errors.length) { fails++; console.log('FAIL console: ' + [...new Set(h.errors)].slice(0, 8).join(' | ').slice(0, 2500)); } else console.log('PASS no console errors');
await h.browser.close(); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(fails ? 1 : 0);
