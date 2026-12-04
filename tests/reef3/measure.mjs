// Triangle and draw-call numbers at each reef. node tests/reef3/measure.mjs [page]
import { open } from './harness.mjs';
const pageName = process.argv[2] || 'index-reef3.html';
const h = await open(pageName, 'play=1&hour=11');
const spots = [
  { name: 'home-boat', x: 60, z: -150, mode: 'helm', heading: 3.14 },
  { name: 'home-dive', x: 60, z: -100, mode: 'dive', y: -5 },
  { name: 'home-dive-wall', x: 70, z: -140, mode: 'dive', y: -8 },
];
const extra = JSON.parse(process.argv[3] || '[]');
for (const s of spots.concat(extra)) {
  await h.ev((s) => { __twTeleport(s.x, s.z, s.mode, s.y ?? null, s.heading ?? null); }, s);
  for (let i = 0; i < 6; i++) await h.adv(0.5);
  const info = await h.info();
  const reef = await h.without('^reef-|^reef$|^reefs-');
  const life = await h.without('^reeflife-');
  const zones = await h.without('^zones-');
  console.log(s.name, JSON.stringify({ total: info, reefTris: reef.delta, reefCalls: reef.dCalls, lifeTris: life.delta, lifeCalls: life.dCalls, zonesTris: zones.delta, zonesCalls: zones.dCalls }));
  await h.shot('measure-' + s.name);
}
console.log(h.errors.length ? 'ERRORS:\n' + h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
