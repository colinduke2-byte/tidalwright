// Quick look: a few screenshots near home.
import { openBirds, shotFrom, SHOTS } from './lib.mjs';
const h = await openBirds('play=1&hour=10', { width: 1280, height: 720 });
const info = await h.ev(() => {
  const tw = window.__tw, D = tw.world.dock; tw.player.setMode('walk', { x: D.x, z: D.zroot + 6, facing: Math.PI }); tw.advance(15);
  const col = [...tw.birds._test.islandCols][0];
  return { D: { x: D.x, z0: D.zroot, z1: D.zend, y: D.y }, gulls: col ? col.agents.filter((a) => a.B.id === 'gull').map((a) => [a.st, a.x.toFixed(1), a.y.toFixed(1), a.z.toFixed(1)]) : null, stats: tw.birds.stats };
});
console.log(JSON.stringify(info));
const D = info.D;
await shotFrom(h, 'look-dock', [D.x + 5, 3.2, D.z1 + 8], [D.x, 1.4, D.z1 + 1], 40);
const w = await h.ev(() => { const tw = window.__tw; const col = [...tw.birds._test.islandCols][0]; const s = col.agents.find((a) => a.B.id === 'sanderling'); const he = col.agents.find((a) => a.B.id === 'heron'); return { s: s && [s.x, s.y, s.z], he: he && [he.x, he.y, he.z] }; });
if (w.s) await shotFrom(h, 'look-sanderlings', [w.s[0] + 4, w.s[1] + 1.6, w.s[2] + 4], [w.s[0], w.s[1] + 0.1, w.s[2]], 40);
if (w.he) await shotFrom(h, 'look-heron', [w.he[0] + 4, w.he[1] + 1.8, w.he[2] + 4], [w.he[0], w.he[1] + 0.6, w.he[2]], 40);
console.log('errors', h.errors.length, h.errors.slice(0, 5).join('\n'));
await h.close();
