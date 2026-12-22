// Node test: where a pot is set decides how it fishes (activities.js potGround, rollPot), and a pot from an older save is unchanged.
//   node --import ./tests/zone/on-index.mjs tests/fishing/pots-node.mjs
import { register } from 'node:module'; import { pathToFileURL } from 'node:url';
const ROOT = new URL('../../', import.meta.url).pathname;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(ROOT + 'vendor/three.module.js').href)}, shortCircuit: true }; return n(s, c); }`));
const A = await import(pathToFileURL(ROOT + 'activities.js').href); let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const flat = () => -4, ledge = (x) => -4 + 2 * Math.min(1, Math.max(0, (x - 1) / 2)), gentle = (x) => -4 + x * 0.05;
const q = [flat, gentle, ledge].map((f) => A.potGround(f, 0, 0)); ok('flat sand is poor ground, the foot of a ledge is good', q[0] === 0 && q[1] < 0.35 && q[2] > 0.7, q.map((v) => v.toFixed(2)).join(' '));
const mean = (Q) => { let n = 0, e = 0; for (let i = 1; i <= 600; i++) { const c = A.rollPot({ id: i, setAbs: i * 977, zone: 'reef', depth: 8, ...(Q == null ? {} : { q: Q }) }, 1.5); n += c.length; if (!c.length) e++; } return [n / 600, e / 600]; };
const old = mean(null), lo = mean(0), hi = mean(1); console.log(`  animals a pot after a day and a half: bare sand ${lo[0].toFixed(2)} (empty ${(lo[1] * 100).toFixed(0)}%), an old save's ${old[0].toFixed(2)} (${(old[1] * 100).toFixed(0)}%), a ledge ${hi[0].toFixed(2)} (${(hi[1] * 100).toFixed(0)}%)`);
ok('a well placed pot fishes better, a careless one still fishes', hi[0] > lo[0] * 1.3 && lo[0] > old[0] * 0.75 && hi[1] < 0.02);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
