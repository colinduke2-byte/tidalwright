// node tests/zone/prof.mjs [hour] : per-frame cost of zones.update at the atoll (helm, then diving at a reef site) and in
// the kelp forest and wreck field, split into zones.js's own work and the reef owner's hook (reef-life.js / reef.js).
import { open } from './harness.mjs';
const hour = process.argv[2] || '22';
const h = await open('index-zone.html', 'play=1&hour=' + hour);
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const SPOTS = [
  ['atoll helm', 1900 + 560, -1300 + 120, 'helm'],
  ['atoll dive', null, null, 'dive'],
  ['kelp dive', -4300 + 380, -1900 + 260, 'dive'],
  ['wreck dive', 3100 + 150 + 20, -3200 - 40 + 15, 'dive'],
  ['open helm', 1200, 1500, 'helm'],
];
for (const [name, x, z, mode] of SPOTS) {
  const r = await h.ev(([x, z, mode]) => {
    if (x == null) { const s = __tw.reefSites.sites().filter((s) => s.id && s.state !== 'out')[0] ?? __tw.reefSites.sites()[0]; x = s.x; z = s.z; }
    __twTeleport(x, z, mode, mode === 'dive' ? -6 : null, 0.6);
    __tw.advance(8);   // let everything stream in
    const Z = __tw.zones, all = [], own = [], reef = [];
    for (let i = 0; i < 240; i++) { __tw.advance(1 / 60, 1 / 60); all.push(Z.stats.cpuMs); own.push(Z.stats.ownMs); reef.push(Z.stats.reefMs); }
    const st = (a) => { const b = [...a].sort((p, q) => p - q); return { mean: +(b.reduce((p, q) => p + q, 0) / b.length).toFixed(3), p95: +b[Math.floor(b.length * 0.95)].toFixed(2), max: +b[b.length - 1].toFixed(2) }; };
    return { at: [Math.round(x), Math.round(z)], mode: __tw.player.mode, all: st(all), own: st(own), reef: st(reef), sites: __tw.reefSites.sites().filter((s) => s.state !== 'out').length };
  }, [x, z, mode]);
  console.log(name, JSON.stringify(r));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
