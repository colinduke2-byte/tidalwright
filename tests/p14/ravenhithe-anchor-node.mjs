// Phase 14 (B17): a player who follows the guide can anchor off Ravenhithe. The north's "Ravenhithe, the anchorage" approach, the
// harbour site and the berth of the town's sailing boat are all in water the anchor reaches (ocean.js ANCHOR_DEPTH, 40 m, unchanged).
//   node --import ./tests/zone/on-index.mjs tests/p14/ravenhithe-anchor-node.mjs
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const { createField } = await import('../../terrain.js');
const { default: P } = await import('../../regions/north/region.js');
const L = await import('../../regions/north/layout.js');
const B = await import('../../regions/north/boats.js');
const MAX = +/const ANCHOR_DEPTH = (\d+)/.exec(readFileSync(new URL('../../ocean.js', import.meta.url), 'utf8'))[1];
const mods = {}; for (const I of P.atlas.islands) mods[I.kind] = await P.kinds[I.kind]();
const NF = createField({ kinds: mods, islands: P.atlas.islands, seabed: P.seabed, zones: P.atlas.zones, mods: false });
const depth = (x, z) => -NF.groundAt(x, z);
let fails = 0;
const ok = (n, c, d = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d ? '  ' + d : ''}`); };
ok('the anchor rule is still 40 m', MAX === 40, `(${MAX})`);
const A = L.APPROACHES.find((a) => a.id === 'ravenhithe');
ok('the approach marker is in water the anchor reaches', depth(A.x, A.z) > 1.5 && depth(A.x, A.z) <= MAX, `${depth(A.x, A.z).toFixed(1)} m`);
ok('the harbour site is inside its stated 12 to 35 m', depth(L.FJORD.harbour.x, L.FJORD.harbour.z) >= 12 && depth(L.FJORD.harbour.x, L.FJORD.harbour.z) <= 35);
const q = B.BOATS.find((b) => b.id === 'sail-skerries').path[0];
ok('the sailing boat\'s berth off the quay is anchorable water', depth(q.x, q.z) > 1.5 && depth(q.x, q.z) <= MAX, `${depth(q.x, q.z).toFixed(1)} m`);
// a ring 40 m round the marker: most of it is water the anchor reaches (the player need not be exact)
let good = 0, n = 0; for (let a = 0; a < 360; a += 15) { const d = depth(A.x + 40 * Math.cos(a * Math.PI / 180), A.z + 40 * Math.sin(a * Math.PI / 180)); n++; if (d > 1.5 && d <= MAX) good++; }
ok('within 40 m of the marker at least two thirds of the ring can be anchored', good / n >= 2 / 3, `${good}/${n}`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
