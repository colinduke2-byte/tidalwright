// Birds smoke test: load the page, walk the dock at home, report bird stats and console errors.
import { open } from '../zone/harness.mjs';
const page = process.argv[2] || 'index-birds.html';
const h = await open(page, 'play=1&hour=10', { width: 960, height: 540 });
const r = await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const D = tw.world.dock; tw.player.setMode('walk', { x: D.x, z: D.zroot - 8, facing: Math.PI });
  tw.advance(20);
  const b = tw.birds; return b ? { ...b.stats, groups: { ...b.stats.groups } } : null;
});
console.log(JSON.stringify(r));
console.log('errors', h.errors.length, h.errors.slice(0, 8).join('\n'));
await h.close();
