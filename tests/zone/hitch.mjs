// node tests/zone/hitch.mjs [runs] [hour] : sail through every zone at 15 m/s in 1/60 s steps and record the per-frame cost of
// zones.update (stats.cpuMs) and the wreck finishing step. Prints max, p99 and mean per run.
import { open } from './harness.mjs';
const h = await open('index-zone.html', 'play=1&hour=' + (process.argv[3] || '11'));
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const ONLY = process.argv[2] || '';
const RUNS = [
  ['to wrecks', 3100 - 1100, -3200 + 300, 3100 + 400, -3200 - 200],
  ['through kelp', -4300 - 700, -1900, -4300 + 700, -1900 + 200],
  ['to trench', 700 - 400, 5600 - 1300, 700 - 400, 5600 + 100],
  ['flats', 2300 - 900, 2500, 2300 + 500, 2500 - 300],
  ['atoll', 1900 + 1100, -1300 + 400, 1900 + 300, -1300 + 100],
];
for (const [name, x0, z0, x1, z1] of RUNS) {
  if (ONLY && !ONLY.split(',').some((o) => name.includes(o))) continue;
  const r = await h.ev(([x0, z0, x1, z1]) => {
    __twTeleport(x0, z0, 'helm'); __tw.advance(1);
    const Z = __tw.zones, len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 15 * 60), ms = [], own = [], reef = [];
    Z.stats.finishMs = 0; Z.stats.stepMs = 0; Z.cellMax.ms = 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n; __tw.boat.position.set(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t);
      __tw.advance(1 / 60, 1 / 60); ms.push(Z.stats.cpuMs); own.push(Z.stats.ownMs); reef.push(Z.stats.reefMs);
    }
    ms.sort((a, b) => a - b);
    const mean = (a) => +(a.reduce((p, q) => p + q, 0) / a.length).toFixed(3);
    return { sys: Object.fromEntries(Object.entries(Z.stats.sys).map(([k, v]) => [k, +v.toFixed(3)])), ownMean: mean(own), reefMean: mean(reef), ownMax: +Math.max(...own).toFixed(1), reefMax: +Math.max(...reef).toFixed(1), frames: ms.length, max: +ms[ms.length - 1].toFixed(2), p99: +ms[Math.floor(ms.length * 0.99)].toFixed(2), mean: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(3),
      over8: ms.filter((v) => v > 8).length, finishMs: +Z.stats.finishMs.toFixed(2), cellMax: +Z.cellMax.ms.toFixed(2), step: Z.stats.stepWhat + ' ' + Z.stats.stepMs.toFixed(1), slow: ms.slice(-6).map((v) => +v.toFixed(1)).join(' '), wrecks: Z.wrecks.map((w) => w.state).join(',') };
  }, [x0, z0, x1, z1]);
  console.log(name, JSON.stringify(r));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
