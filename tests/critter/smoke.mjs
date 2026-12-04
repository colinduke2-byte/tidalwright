import { open } from './lib.mjs';
const T = await open('play=1&hour=11');
try {
  const r = await T.ev(() => {
    const tw = window.__tw, reef = tw.world.reef || { x: 60, z: -84 };
    window.__twTeleport(reef.x + 6, reef.z + 6, 'dive', tw.world.groundAt(reef.x + 6, reef.z + 6) + 2.5);
    tw.advance(6);
    const c = tw.critters;
    return { stats: c.stats, homes: tw.guides.homes, counts: Object.fromEntries(Object.entries(c.systems).map(([k, s]) => [k, s.active ? s.active.length ?? s.active : s.count ?? null])) };
  });
  console.log(JSON.stringify(r, null, 1));
  await T.shot('smoke-reef');
} finally { console.log('errors', T.errors.length, T.errors.slice(0, 5).join('\n')); await T.close(); }
