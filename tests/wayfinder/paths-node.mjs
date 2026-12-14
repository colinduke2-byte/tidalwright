// node tests/wayfinder/paths-node.mjs : Phase 9 star-path milestones (wayfinder.js pathStep / beginPath / migrateWayfind).
// Read a carved stone in Wayfinder mode, sail its leg within WAYFINDER.pathDays and make landfall at the island cut on it:
// the path counts as sailed (state.g.wayfind.paths), and the first one sailed through the night is "A line through dark".
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const W = await import('../../wayfinder.js');
const { CARVINGS } = await import('../../carvings.js');
const { ISLANDS } = await import('../../atlas.js');
const { nightAt } = await import('../../sky.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const I = Object.fromEntries(ISLANDS.map((i) => [i.id, i]));
const { WAYFINDER: T } = W;
/** A point `d` metres off island `id`'s shore, on the side facing island `toward`. */
const off = (id, toward, d) => { const a = I[id], b = I[toward], L = Math.hypot(b.x - a.x, b.z - a.z); return { x: a.x + (b.x - a.x) / L * (a.r + d), z: a.z + (b.z - a.z) / L * (a.r + d) }; };
const NOON = 12, MIDNIGHT = 0.5;

ok('the hour model: noon is day, half past midnight is night', nightAt(NOON) < 0.5 && nightAt(MIDNIGHT) > 0.5);
ok('every stone has a name, a fisher line and islands on the map', CARVINGS.every((c) => W.PATH_NAMES[c.id] === c.name && W.PATH_LINES[c.id] && I[c.from] && I[c.to]));
ok('the path table sits in WAYFINDER', T.pathDays > 0 && T.pathClear > 0);

// a whole path by day
for (const c of CARVINGS) {
  const g = W.migrateWayfind(null);
  W.beginPath(g, c, 10.5);
  let r = W.pathStep(g, { ...off(c.from, c.to, 20), hour: NOON, now: 10.5 });
  ok(`${c.id}: still at the stone's shore nothing happens`, r === null && g.voyage && !g.voyage.out);
  r = W.pathStep(g, { ...off(c.from, c.to, T.landfallPad + T.pathClear + 50), hour: NOON, now: 10.7 });
  ok(`${c.id}: clear of the shore it is under way`, r === null && g.voyage.out === 1 && g.voyage.dark === 0);
  r = W.pathStep(g, { ...off(c.to, c.from, 30), hour: 15, now: 11.1 });
  ok(`${c.id}: landfall at ${c.to} sails the path, by day`, r && r.kind === 'sailed' && r.id === c.id && r.to === c.to && !r.dark && !r.firstDark && g.paths[c.id] === 11 && g.voyage === null && !Number.isFinite(g.dark), r);
}

// by night, then again
{
  const c = CARVINGS[0], g = W.migrateWayfind(null);
  W.beginPath(g, c, 3.8);
  W.pathStep(g, { ...off(c.from, c.to, 600), hour: 21.5, now: 3.9 });
  const r = W.pathStep(g, { ...off(c.to, c.from, 10), hour: 4, now: 4.17 });
  ok('out at sea after dark and landfall: A line through dark, once', r && r.dark && r.firstDark && g.dark === 4 && g.paths[c.id] === 4, r);
  W.beginPath(g, c, 6.4); W.pathStep(g, { ...off(c.from, c.to, 600), hour: 22, now: 6.9 });
  const r2 = W.pathStep(g, { ...off(c.to, c.from, 10), hour: 2, now: 7.1 });
  ok('sailing it again keeps the first day and the first night', r2 && r2.again && !r2.firstDark && g.paths[c.id] === 4 && g.dark === 4, r2);
}
// lapse
{
  const c = CARVINGS[2], g = W.migrateWayfind(null);
  W.beginPath(g, c, 1.2); W.pathStep(g, { ...off(c.from, c.to, 600), hour: 9, now: 1.3 });
  const r = W.pathStep(g, { ...off(c.to, c.from, 10), hour: 9, now: 1.2 + T.pathDays + 0.01 });
  ok('a path left too long lapses and does not count', r && r.kind === 'lapsed' && g.voyage === null && !g.paths, r);
  ok('no path, no step', W.pathStep(g, { x: 0, z: 0, hour: 9, now: 5 }) === null && W.pathStep(null, { x: 0, z: 0, hour: 9, now: 5 }) === null);
  ok('a stone with an unknown island starts nothing', W.beginPath(g, { id: 'x', from: 'nowhere', to: 'home' }, 1) === null && g.voyage === null);
}
// all six
{
  const g = W.migrateWayfind(null); let last = null;
  CARVINGS.forEach((c, k) => { W.beginPath(g, c, 20 + k); W.pathStep(g, { ...off(c.from, c.to, 600), hour: 12, now: 20 + k + 0.1 }); last = W.pathStep(g, { ...off(c.to, c.from, 10), hour: 13, now: 20 + k + 0.2 }); });
  ok('the sixth path sailed says all six are sailed', last && last.all && Object.keys(g.paths).length === 6, last);
}
// saves
ok('an empty save stays as it was', JSON.stringify(W.migrateWayfind(null)) === '{"land":{}}' && JSON.stringify(W.migrateWayfind({})) === '{"land":{}}');
{
  const g = W.migrateWayfind({ land: { atoll: 3 }, paths: { pointers: 4, '<x>': 2, twins: 'a' }, dark: 4.9, voyage: { id: 'cross', name: 'The Cross stone', from: 'atoll', to: 'mangrove', t0: 7.25, out: 1, dark: 0 } });
  ok('a saved path, night and voyage come back; damaged entries are dropped', JSON.stringify(g) === JSON.stringify({ land: { atoll: 3 }, paths: { pointers: 4 }, voyage: { id: 'cross', name: 'The Cross stone', from: 'atoll', to: 'mangrove', t0: 7.25, out: 1, dark: 0 }, dark: 4 }), g);
  ok('a voyage to an island that is not on the map is dropped', !W.migrateWayfind({ voyage: { id: 'cross', from: 'atoll', to: 'moon', t0: 1 } }).voyage);
}
// wiring (the browser checks run the live path; here the hooks are where they should be)
const cv = readFileSync(new URL('../../carvings.js', import.meta.url), 'utf8'), wf = readFileSync(new URL('../../wayfinder.js', import.meta.url), 'utf8');
ok('reading a stone tells the game which stone', /state\.emit\('carving', \{ id: c\.id, name: c\.name, from: c\.from, to: c\.to, star: c\.star \}\)/.test(cv));
ok('Wayfinder mode starts the path and steps it on its timer', /state\.on\('carving'[^\n]*beginPath\(W\(\), c, nowDays\(\)\)/.test(wf) && /pathStep\(g, \{ x: p\.x, z: p\.z/.test(wf));
ok('the journal page counts star paths sailed', /Star paths sailed: \$\{Object\.keys\(g\.paths \|\| \{\}\)\.length\} of 6/.test(wf));

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
