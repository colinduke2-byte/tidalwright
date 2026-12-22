// Region 0 is the home sea, unchanged (Phase 11, task 1.2). Node only:
//   node --import ./tests/zone/on-index.mjs tests/region/home-same.mjs
// The home package holds the very same atlas objects as atlas.js, its kinds are the generators index.html loads, region.js
// answers like atlas.js, and the height field over a 64 x 64 grid hashes to the value pinned below (taken on main before
// this task; the field is built the way the game builds it, minus the Key's exact mesh, as tests/geo/field.mjs does).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

const A = await import('../../atlas.js');
const Z = await import('../../zones.js');
const R = await import('../../region.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { pageKinds } = await import('./graph.mjs');
const { loadField } = await import('../geo/field.mjs');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };

// the package
ok('the package is region 0 at the origin', HOME.id === 'home' && HOME.at.x === 0 && HOME.at.z === 0 && HOME.at.x % 4096 === 0 && HOME.half === A.WORLD_HALF);
// in the one connected sea (oneworld.js oneAtlas) the far shores follow home's own records, which are the same objects in the same order
const first = (all, own) => all === own || own.every((q, i) => all[i] === q) && all.slice(own.length).every((q) => /^(coral|north)-/.test(q.id));
ok('atlas.islands is the ISLANDS array itself, then the far islands', first(HOME.atlas.islands, A.ISLANDS));
ok('atlas.zones is the ZONES array itself, then the far zones', first(HOME.atlas.zones, A.ZONES));
ok('atlas.climate is home\'s climate: the same wind, the same stormy places first', HOME.atlas.climate.prevailingDir === A.CLIMATE.prevailingDir && Object.keys(A.CLIMATE).every((k) => k === 'storminess' ? A.CLIMATE.storminess.every((q, i) => HOME.atlas.climate.storminess[i] === q) : HOME.atlas.climate[k] === A.CLIMATE[k]));
ok('atlas.wrecks is the WRECKS array itself, then the far wrecks', first(HOME.atlas.wrecks, Z.WRECKS));
for (const k of ['id', 'name', 'version', 'at', 'half', 'atlas', 'kinds', 'approaches', 'systems', 'warm', 'look', 'life']) ok(`the package has "${k}"`, k in HOME);

// kinds: the generators index.html loads, and the same module instances
const wanted = pageKinds();
ok('kinds are the island kinds index.html loads', JSON.stringify(Object.keys(HOME.kinds)) === JSON.stringify(wanted), `${Object.keys(HOME.kinds)} vs ${wanted}`);
let same = true;
for (const k of wanted) { const m = await HOME.kinds[k](), d = await import(`../../islands/${k}.js`); if (m !== d) same = false; }
ok('each kind resolves to the same module instance as islands/<kind>.js', same);
ok('every atlas island has a kind', A.ISLANDS.every((I) => HOME.kinds[I.kind]));
ok('approaches name real islands', HOME.approaches.every((p) => A.ISLANDS.some((I) => I.x === p.x && I.z === p.z)));
const sys = await HOME.systems();
const inst = sys.install({});
ok('systems installs an object with update, hide and dispose', ['update', 'hide', 'dispose'].every((f) => typeof inst[f] === 'function'));
const w = HOME.warm();
ok('warm() returns an array (empty at home)', Array.isArray(w) && w.length === 0);

// region.js
ok('REGION.id is home and isHome() is true', R.REGION.id === 'home' && R.isHome());
ok('islands(), zones(), climate() are the atlas objects', R.islands() === HOME.atlas.islands && R.zones() === HOME.atlas.zones && R.climate() === HOME.atlas.climate && R.worldHalf() === A.WORLD_HALF);
let zdiff = 0, n = 0, far = 0;
for (let x = -9000; x <= 9000; x += 125) for (let z = -9000; z <= 9000; z += 125) { n++; const a = A.zoneAt(x, z), b = R.zoneAt(x, z); if (/^(coral|north)-/.test(b.id || '')) { far++; continue; } if (a.kind !== b.kind || a.id !== b.id) zdiff++; }
ok(`region.zoneAt equals atlas.zoneAt on ${n - far} points (${far} more lie in a far shore's zone)`, zdiff === 0, `${zdiff} differ`);
let heard = null;
const off = R.onRegionChange((p, prev) => { heard = [p.id, prev.id]; });
const other = { ...HOME, id: 'test-probe' };
R.setRegion(other);
ok('setRegion switches, notifies and isHome() turns false', R.REGION.id === 'test-probe' && !R.isHome() && heard && heard[0] === 'test-probe' && heard[1] === 'home');
heard = null; off(); R.setRegion(HOME);
ok('setRegion back to home; an unsubscribed listener is not called', R.isHome() && heard === null);
let threw = false; try { R.setRegion({ id: 'x' }); } catch { threw = true; }
ok('setRegion refuses a package with no atlas', threw && R.isHome());

// the height field: same hash from the game's kinds and from the package's kinds
// (in the one connected sea the old square's outer water has other shores in it: the hash is over the home waters, oneworld-land.js homeOut,
// north of z -3600 the foot of the Skerries' slope lifts the floor under 40 m and more of water,
// and its pin was read off the separate home sea over the same points)
const { ONE } = await import('../../places.js'), { homeOut } = await import('../../oneworld-land.js');
const hash = (groundAt, all = !ONE) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) {
    if (!all && homeOut(-8000 + i * 250 + 0.5, -8000 + j * 250 + 0.5) > 0 || !all && j * 250 < 4400) continue;
    const v = Math.round(groundAt(-8000 + i * 250 + 0.5, -8000 + j * 250 + 0.5) * 1e6);
    h = Math.imul(h ^ (v & 0xffff), 16777619) >>> 0; h = Math.imul(h ^ ((v >> 16) & 0xffff), 16777619) >>> 0;
  }
  return h.toString(16);
};
const { T, field } = await loadField();
const PINNED = ONE ? '947a33a7' : '139e4ff6';   // (the first was 68fbfc02: gullies, ledges and jointed rock on Gullhaven, Whalebone, Emberpeak and Stillwater, on purpose, December 2026; the second was b76ed86c, then b8a7fe9a: the ground of the home islands was improved on purpose in December 2026)
const hGame = hash(field.groundAt);
const kinds = {}; for (const k of wanted.filter((q) => q !== 'home')) kinds[k] = await HOME.kinds[k]();
const D = await import('../../discoveries.js');
const fieldPkg = T.createField({ kinds: D.withDiscoveries(kinds) });
const hPkg = hash(fieldPkg.groundAt);
console.log(`field hash (64 x 64): game ${hGame}, package ${hPkg}`);
ok('the field built from the package kinds hashes like the game field', hGame === hPkg);
ok(`the field hash is the pinned one (${PINNED})`, hGame === PINNED, `now ${hGame}`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
