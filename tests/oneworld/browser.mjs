// The one connected sea in the real page: node --import ./tests/zone/on-index.mjs tests/oneworld/browser.mjs <outdir> [name ... | part=k/n]   (through blane.sh)
//   the boat put at places along the crossings and off every island, six seconds of the game each: a picture, and counts of what is drawn
import { open } from '../dive/harness.mjs';
const [out, ...names] = process.argv.slice(2); let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${w}`); };
const at = (x, z, ix, iz) => [x, z, Math.atan2(ix - x, iz - z)];
export const SPOTS = {   // boat x, z, heading the camera looks along
  key: at(120, 330, 0, 0), palmring: at(2400, -1750, 1900, -1300), ember: at(-2100, 2200, -2700, 1500), tangle: at(3000, 2900, 2300, 2500), gullhaven: at(-1330, -2760, -1600, -3300), cays: at(4300, 250, 4300, -300),
  stillwater: at(-4080, -2250, -4300, -1900), whalebone: at(1200, 5250, 700, 5700), ring: at(6300, 700, 9050, 700), shear: at(5200, 3700, 6000, 4200), skerries: at(-2800, -5500, -3700, -6500), raven: at(-1245, -8900, -800, -9500), mouth: at(-1586, -7865, -500, -9000),
  gullnorth: at(-1000, -4300, -1500, -7700), north2: at(-1200, -5700, -1200, -9000), backhome: at(-1200, -5700, -1600, -3300), caysout: at(5100, 700, 9050, 700), tangleout: at(4000, 3300, 6000, 4200), whaleout: at(2400, 5200, 6000, 4200), midsea: at(3000, 1200, 3000, 0),
};
if (process.argv[1].endsWith('browser.mjs')) {
  const t0 = Date.now(), h = await open('index.html', 'play=1&x=3000&z=1200&hour=11&wx=calm&mute=1', { width: 960, height: 540 });
  // part=k/n: every n-th place, so that the n parts together go round all of them once (each place is 15 to 40 s: part=k/6 keeps a part near 3 minutes)
  const part = names.length === 1 && /^part=(\d+)\/(\d+)$/.exec(names[0]), all = Object.keys(SPOTS);
  if (part && !(+part[1] >= 1 && +part[1] <= +part[2])) throw new Error('part=k/n with 1 <= k <= n');
  const list = part ? all.filter((_, i) => i % +part[2] === part[1] - 1) : names.length ? names : all;
  for (const n of list) {
    const [x, z, hd] = SPOTS[n], a = Date.now();
    await h.ev(([x, z, hd]) => { const b = __tw.boat; b.position.set(x, 0, z); b.speed = 0; b.heading = hd; __tw.player.setMode('helm'); __tw.cam.reset(hd); __tw.cam.settle(); }, [x, z, hd]);
    for (let i = 0; i < 8; i++) { await h.adv(0.75); await new Promise((r) => setTimeout(r, 60)); }
    const s = await h.ev(async () => { const b = __tw.boat, i = __tw.renderer.info.render, R = await import('./region.js'), O = await import('./oneworld.js'), N = __tw.regionLoader?.near;
      return { at: [b.position.x | 0, b.position.z | 0], floor: +__tw.world.groundAt(b.position.x, b.position.z).toFixed(1), wind: +__tw.ocean.wind.dir.toFixed(2), rules: R.REGION.id, w: Object.values(O.NOW.w).map((v) => +v.toFixed(2)), near: N && N.list.map((q) => `${q.id}:${q.status}${q.sys ? (q.shown ? '+' : '-') : ''}`).join(' '), calls: i.calls, tris: i.triangles, geo: __tw.renderer.info.memory.geometries, prog: __tw.renderer.info.programs.length }; });
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 82 });
    console.log(n, JSON.stringify(s), `${((Date.now() - a) / 1000).toFixed(0)} s`);
  }
  ok('no console errors', h.errors.length === 0, [...new Set(h.errors)].slice(0, 12).join(' | ').slice(0, 3000));
  await h.browser.close(); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(fails ? 1 : 0);
}
