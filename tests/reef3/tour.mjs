// Visit every reef: home and each outer dive site. Teleport, dive, look, measure, screenshot.
// node tests/reef3/tour.mjs [hour] [only-site-substring]
import { open } from './harness.mjs';
const hour = process.argv[2] || '11', only = process.argv[3] || '';
const h = await open('index-reef3.html', `play=1&only=home,atoll,cays&hour=${hour}`);
const tag = hour === '11' ? '' : '-h' + hour;
async function goDive(x, z, y, face) {
  await h.ev(([x, z, y, face]) => { __twTeleport(x - 4, z, 'dive', y, face); __tw.cam.reset(face); __tw.cam.settle(); }, [x, z, y, face]);
}
async function look(name) {
  const info = await h.info();
  const reef = await h.without('^reef-|^reefs-');
  const life = await h.without('^reeflife');
  const z = await h.without('^zones-');
  const ms = await h.ev(() => __tw.reefSites.measure());
  console.log(name.padEnd(22), 'total', info.tris, 'calls', info.calls, '| coral+rock', reef.delta, 'calls', reef.dCalls, '| life', life.delta, 'calls', life.dCalls, '| zones', z.delta, '| sites lod/full', ms.tris, ms.full);
  await h.shot(name + tag);
}
if (!only || 'home'.includes(only)) {
  // home reef from the boat and in the water
  await h.ev(() => { __twTeleport(60, -150, 'helm', null, 0.2); }); await h.adv(2); await look('home-boat');
  await goDive(64, -96, -4, 3.3); await h.adv(2); await look('home-dive');
  await goDive(66, -138, -9, 0.0); await h.adv(2); await look('home-wall');
}
// outer sites: sail near the zone so zones.js asks for it, then visit each site
for (const [zx, zz] of [[1900, -1300], [4300, -300]]) {
  await h.ev(([x, z]) => { __twTeleport(x, z, 'helm'); }, [zx, zz]); await h.adv(1);
  const sites = await h.ev(() => __tw.reefSites.sites());
  for (const s of sites) {
    if (only && !s.id.includes(only)) continue;
    const back = 9, ang = Math.atan2(s.x - zx, s.z - zz);   // stand off the site on the island side and look out to sea
    const px = s.x - Math.sin(ang) * back, pz = s.z - Math.cos(ang) * back;
    await goDive(px + 4, pz, s.y + 3.2, ang);
    for (let i = 0; i < 16; i++) { await h.adv(0.5); const st = await h.ev((id) => __tw.reefSites.sites().find((q) => q.id === id), s.id); if (st && st.state === 'in' && st.life) break; }
    await h.adv(1.5);
    const st = await h.ev((id) => __tw.reefSites.sites().find((q) => q.id === id), s.id);
    console.log(s.id, 'state', st.state, 'at', s.x.toFixed(0), s.z.toFixed(0), s.y.toFixed(1), 'features', st.features.join(','), 'life', JSON.stringify(st.life));
    await look(s.id.replace(':', '-'));
  }
}
const perf = await h.ev(() => ({ zones: __tw.zones.stats.cpuAvg, life: __tw.reefLife.stats.cpuAvg, sites: __tw.reefSites.stats }));
console.log('cpu', JSON.stringify(perf));
console.log(h.errors.length ? 'ERRORS:\n' + h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
