// An island left half built (sailed away from while it was still being put up) leaves nothing behind once it is built again:
//   node --import ./tests/zone/on-index.mjs tests/land/half-built-node.mjs
// The mangrove forest is put on the runtime's list (mangroves.js REG) while its island is still being built; a build dropped after
// that (world.js Islands.unload) used to leave it there for good, a second forest over the first, with roots of its own.
import { register } from 'node:module';
register(new URL('../ship/hooks.mjs', import.meta.url).href);
const THREE = await import('three'), W = await import('../../world.js'), shore = await import('../../shore.js'), { REG } = await import('../../mangroves.js');
let fails = 0; const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const kinds = { mangrove: await import('../../islands/mangrove.js') }, IS = W.createWorld(new THREE.Scene(), { kinds, shore })._islands, E = IS.list.find((q) => q.I.id === 'mangrove');
const forests = () => [...REG.forests].filter((f) => f.island === 'mangrove').length;
IS.start(E); while (E.gen && !forests()) if (E.gen.next().done) break;
ok('the forest stands on the list while its island is still being built', forests() === 1 && E.state === 'loading');
IS.unload(E, false); IS.start(E); IS.drain(E);
ok('left half built and built again: one forest', E.state === 'loaded' && forests() === 1, `${E.state}, ${forests()} forests`);
IS.unload(E, false); ok('and none when it is let go', forests() === 0, `${forests()}`);
IS.start(E); IS.drain(E); ok('a whole build after a whole build: one forest', forests() === 1); IS.unload(E, false); ok('none again', forests() === 0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
