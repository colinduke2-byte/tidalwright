// The cold north, regions/north/ (Phase 13, task 1.1; docs/PHASE13.md section 3). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/north-region.mjs
// 1. The package answers the region contract (region.js header) as regions/coral/ does, sits where it says (every number is read
//    from the package), is a KNOWN region of the loader (not dev) and ships in the desktop build; its data files are there with
//    their exports and region.js reads them; nothing in regions/north/ imports a home-bound module (regions/modules.js).
// 2. The ground: the field built as world.setRegion builds it (terrain.js createField with the package's seabed, islands and kinds)
//    has no NaN out to past the ring and land only at the islands; the fjord's channel is water from the mouth to the Ice Wall,
//    its shallowest point between the sea and the basin is the Sill (22 to 28 m) and the basin is 200 to 260 m deep; every named
//    site (layout.js SITES) is at its depth, the trawler lies at 25 to 35 m, the approaches are in keel water, and the seabed is
//    within 50 m of the open floor at the ring with no step on the way out.
// 3. Both islands build headless through their kinds (build and buildFar, as world.js Islands drives them). Until task 1.2's
//    generators land, regions/north/islands/ holds placeholders (they export PLACEHOLDER): their ground is checked, and the
//    drawing checks print WAIT instead of running.
import './as-made.mjs';
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { MODULES } from '../../regions/modules.js';
import { ROOT, importsOf } from './graph.mjs';

const THREE = await import('three');
const shore = await import('../../shore.js');
const { twinBase } = await import('../../shared.js');   // perf review 2 (P2-09): a twin shares its material's program
const { makeToonMaterial } = await import('../../shared.js');
const { mulberry } = await import('../../islands/common.js');
const { createField } = await import('../../terrain.js');
const R = await import('../../region.js');
const { KNOWN, ringOf, FETCH_AT } = await import('../../regions/loader.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: TEST } = await import('../../regions/test/region.js');
const { default: OPEN } = await import('../../regions/open/region.js');
const { default: CORAL } = await import('../../regions/coral/region.js');
const { default: P } = await import('../../regions/north/region.js');
const SB = await import('../../regions/north/seabed.js');
const LY = await import('../../regions/north/layout.js');
const PL = await import('../../regions/north/islands/plan.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };
const f1 = (v) => v.toFixed(1);
const OTHERS = [HOME, TEST, CORAL];

// ---- 1. the package ----------------------------------------------------------------------------------------------------------
for (const k of ['id', 'name', 'version', 'at', 'half', 'atlas', 'kinds', 'approaches', 'systems', 'warm', 'look', 'life', 'seabed', 'people', 'story', 'discs', 'recipes', 'trade', 'town', 'ice', 'boats', 'sites', 'sights']) ok(`the package has "${k}"`, k in P);
ok('it is region "north", "The cold north", half 8000, at a whole number of 4096 m steps', P.id === 'north' && P.name === 'The cold north' && P.half === 8000 && P.at.x % 4096 === 0 && P.at.z % 4096 === 0);
const km = Math.hypot(P.at.x, P.at.z) / 1000;
ok(`about 132 km from home, to the north (-z) (${f1(km)} km)`, Math.abs(km - 132) < 3 && P.at.z < -Math.abs(P.at.x) * 4, `${f1(km)} km`);
const K = KNOWN.find((k) => k.id === 'north');
ok('the loader knows it: a KNOWN entry at the package\'s `at`, not dev', !!K && K.at.x === P.at.x && K.at.z === P.at.z && !K.dev);
ok('the KNOWN entry loads this very package', !!K && (await K.load()) === P);
const ring = ringOf(P);
ok(`its ring (${Math.round(ring)} m) keeps clear of home's, the proving ground's and the coral chain's (fetch reach and rings apart)`, OTHERS.every((Q) => Math.hypot(P.at.x - Q.at.x, P.at.z - Q.at.z) > ring + ringOf(Q) + FETCH_AT));
const { DIRS } = createRequire(import.meta.url)('../../desktop/game-files.js');
ok('the desktop build ships regions/north', DIRS.includes('regions/north'));

const { islands: IS, zones: ZS, climate: CL, wrecks: WR } = P.atlas;
ok('atlas islands, zones and wrecks are arrays; the climate has a prevailing wind', Array.isArray(IS) && Array.isArray(ZS) && Array.isArray(WR) && Number.isFinite(CL.prevailingDir) && Array.isArray(CL.storminess));
ok('the atlas shares nothing with the home sea, the proving ground or the coral chain', OTHERS.every((Q) => IS !== Q.atlas.islands && ZS !== Q.atlas.zones && CL !== Q.atlas.climate));
ok('stormier than the coral chain (base storminess)', CL.baseStorminess > CORAL.atlas.climate.baseStorminess);
ok('two islands: Longfjord (fjordland) and the Skerries (skerries), each with id, name, kind, x, z, r and seed',
  IS.length === 2 && IS.some((I) => I.name === 'Longfjord' && I.kind === 'fjordland') && IS.some((I) => I.name === 'The Skerries' && I.kind === 'skerries') &&
  IS.every((I) => typeof I.id === 'string' && I.note && [I.x, I.z, I.r, I.seed].every(Number.isFinite)));
const LF = IS.find((I) => I.kind === 'fjordland'), SK = IS.find((I) => I.kind === 'skerries'), FJ = PL.fjordPlan(LF);
ok(`Longfjord: about 9 by 6 km (${f1(LF.half * 2 / 1000)} by ${f1(LF.wide * 2 / 1000)}), all its land within r`, LF.half * 2 >= 8000 && LF.half * 2 <= 9500 && LF.wide * 2 >= 5500 && LF.wide * 2 <= 6500 && LF.half <= LF.r);
ok(`the fjord: about 7 km long, 1200 m across at the mouth and 600 m at the head (${FJ.len} m, ${FJ.halfW(0) * 2} and ${FJ.halfW(FJ.len) * 2} m)`, Math.abs(FJ.len - 7000) <= 500 && FJ.halfW(0) * 2 <= 1200 && FJ.halfW(FJ.len) * 2 >= 600);
ok('the plan layout.js exports is the generators\' own (islands/plan.js on the same records)', LY.FJORD.town.x === FJ.town.x && LY.FJORD.iceFront.z === FJ.iceFront.z && LY.SKERRIES.stack.x === PL.skerryPlan(SK).stack.x);
{ const w = { x: -Math.sin(CL.prevailingDir), z: -Math.cos(CL.prevailingDir) }, side = { x: FJ.n.x * FJ.town.side, z: FJ.n.z * FJ.town.side };
  ok('Ravenhithe is on the lee shore: the prevailing wind blows off it, across the fjord', w.x * side.x + w.z * side.z < 0); }
ok(`the Skerries lie off the mouth, toward home (${Math.round(Math.hypot(SK.x - FJ.M.x, SK.z - FJ.M.z))} m from it)`, Math.hypot(SK.x - FJ.M.x, SK.z - FJ.M.z) < 6000 && SK.z > FJ.M.z);
ok('island ids do not clash with home, proving-ground or coral ids', IS.every((I) => !OTHERS.some((Q) => Q.atlas.islands.some((H) => H.id === I.id))));
ok('every island has a kind in the package', IS.every((I) => typeof P.kinds[I.kind] === 'function'));
ok('islands lie inside the region, 1.6 r clear of its edge and of each other', IS.every((I) => Math.abs(I.x) + I.r * 1.6 < P.half && Math.abs(I.z) + I.r * 1.6 < P.half) &&
  Math.hypot(IS[0].x - IS[1].x, IS[0].z - IS[1].z) > (IS[0].r + IS[1].r) * 1.6);
const kindsOfZones = new Set(ZS.map((Z) => Z.kind));
ok('dive and fish sites: the basin (deep), Kelp Sound (kelp) and the trawler ground (wreck)', ['deep', 'kelp', 'wreck'].every((k) => kindsOfZones.has(k)) && ['north-basin', 'north-kelp', 'north-wreck'].every((id) => ZS.some((Z) => Z.id === id)));
ok('every zone lies inside the region and has a known kind', ZS.every((Z) => Math.abs(Z.x) + Math.max(Z.r ?? 0, Z.rx ?? 0) <= P.half && Math.abs(Z.z) + Math.max(Z.r ?? 0, Z.rx ?? 0) <= P.half && ['reef', 'wreck', 'deep', 'kelp', 'flats'].includes(Z.kind)));
ok('one wreck, a steamer hull (the trawler), in the wreck zone', WR.length === 1 && WR[0].type === 'steamer' && WR.every((W) => ZS.some((Z) => Z.kind === 'wreck' && Math.hypot(W.x - Z.x, W.z - Z.z) < Z.r)));
const L = P.look;
ok('look: a tint darker and greener than home\'s open water, haze per island, a snowy landfall cloud over Longfjord', (() => {
  const c = (h) => new THREE.Color(h), home = c('#1670b4'), o = c(L.tint.open), s = c(L.tint.shallow), d = c(L.tint.deep);
  return o.r + o.g + o.b < home.r + home.g + home.b && o.g / o.b > home.g / home.b && s.g > s.b && d.r + d.g + d.b < o.r + o.g + o.b &&
    IS.every((I) => L.haze[I.id]) && L.landfall.some((F) => F.id === LF.id && F.x === LF.x && F.z === LF.z && F.top > F.base && F.snow);
})());
const homeVis = +readFileSync(join(ROOT, 'dive.js'), 'utf8').match(/const VIS = (\d+)/)[1];
ok(`look.water: green and murky (${L.water.vis} m, home ${homeVis} m), 4 degrees, colour and absorption given for task 1.3`, Number.isFinite(L.water.vis) && L.water.vis < homeVis && L.water.temp === 4 &&
  /^#[0-9a-f]{6}$/i.test(L.water.colour) && Array.isArray(L.water.absorb) && L.water.absorb.length === 3 && L.water.absorb[0] > L.water.absorb[1]);
ok('look.sky: the odds of the northern lights on a clear night, between 0 and 1', L.sky && L.sky.aurora > 0 && L.sky.aurora < 1);
ok('the home package still has no look (dive.js keeps VIS at home)', HOME.look === null);
ok('approaches: three, each with an id, a name and a place inside the region', P.approaches.length === 3 && P.approaches.every((a) => a.id && a.name && Math.abs(a.x) < P.half && Math.abs(a.z) < P.half));
ok('sights: the Ice Wall and Puffin Stack, each with an id, a name and a place', ['ice-wall', 'puffin-stack'].every((id) => P.sights.some((s) => s.id === id && s.name && Number.isFinite(s.x) && Number.isFinite(s.z) && s.r > 0)));

// the data files: each one there with its export, and region.js reading them
const DATA = { 'life.js': 'LIFE', 'kelp.js': 'KELP', 'ice.js': 'ICE', 'people.js': 'PEOPLE', 'town.js': 'TOWN', 'trade.js': 'TRADE', 'recipes.js': 'RECIPES', 'discs.js': 'DISCS', 'story.js': 'STORY', 'wreck.js': 'WRECK', 'boats.js': 'BOATS', 'layout.js': 'ISLANDS', 'seabed.js': 'seabed', 'systems.js': 'install', 'islands/plan.js': 'fjordPlan' };
const dm = {};
for (const f of Object.keys(DATA)) dm[f] = existsSync(join(ROOT, 'regions/north', f)) ? await import(`../../regions/north/${f}`) : null;
ok(`the data files are there with their exports (${Object.keys(DATA).join(', ')})`, Object.entries(DATA).every(([f, k]) => dm[f] && k in dm[f]), Object.entries(DATA).filter(([f, k]) => !(dm[f] && k in dm[f])).map(([f]) => f).join(', '));
ok('region.js reads them: life, people, town, trade, recipes, discs, story, ice, boats and the islands are the files\' own values, kelp as life.kelp', P.life === dm['life.js'].LIFE && P.people === dm['people.js'].PEOPLE && P.town === dm['town.js'].TOWN &&
  P.trade === dm['trade.js'].TRADE && P.recipes === dm['recipes.js'].RECIPES && P.discs === dm['discs.js'].DISCS && P.story === dm['story.js'].STORY && P.ice === dm['ice.js'].ICE &&
  P.boats === dm['boats.js'].BOATS && P.atlas.islands === dm['layout.js'].ISLANDS && P.seabed === dm['seabed.js'].seabed && 'kelp' in P.life && P.life.kelp === dm['kelp.js'].KELP);
ok('life has the contract\'s keys (species, birds, pelagicSpots, schools)', ['species', 'birds', 'pelagicSpots', 'schools'].every((k) => k in P.life) && Array.isArray(P.life.pelagicSpots));
ok('the trawler\'s record keeps layout.js\'s id, type and place (wreck.js is merged over it, not under it)', WR[0].id === 'north-trawler' && WR[0].type === 'steamer' && Number.isFinite(WR[0].x));

// imports: the package's own files import no home-bound module (directly), and every module they import is in the table
const pkgFiles = [];
const walk = (d) => { for (const f of readdirSync(join(ROOT, d))) { const p = `${d}/${f}`; if (statSync(join(ROOT, p)).isDirectory()) walk(p); else if (p.endsWith('.js')) pkgFiles.push(p); } };
walk('regions/north');
const direct = new Map(pkgFiles.map((f) => [f, importsOf(f).filter((t) => !t.startsWith('regions/north/'))]));
const homeBound = [...direct].flatMap(([f, ts]) => ts.filter((t) => MODULES[t]?.[0] === 'home-bound').map((t) => `${f} -> ${t}`));
ok(`the package's ${pkgFiles.length} files import no home-bound module`, !homeBound.length, homeBound.join(', '));
const tabled = (t) => !!MODULES[t] || Object.keys(MODULES).some((k) => k.endsWith('/*') && t.startsWith(k.slice(0, -1)) && !t.slice(k.length - 1).includes('/'));   // a folder row ('species/*') covers its files
const unknown = [...new Set([...direct.values()].flat())].filter((t) => !tabled(t));
ok('every module the package imports is in the module table', !unknown.length, unknown.join(', '));
const untabled = pkgFiles.filter((f) => !MODULES[f]);
ok('every file of the package is in the module table', !untabled.length, untabled.join(', '));
ok('no package file names atlas.js, zones.js, islands-extra/, a home generator or another region\'s files', pkgFiles.every((f) => !/['"][^'"]*(?:\/atlas\.js|\/zones\.js|islands-extra\/|islands\/(?:home|atoll|volcano|mangrove|cliffs|cays|kelprock|whalebone)\.js|regions\/(?:coral|test|home)\/)['"]/.test(readFileSync(join(ROOT, f), 'utf8'))));

// ---- 2. the ground -----------------------------------------------------------------------------------------------------------
const mods = {};
for (const I of IS) mods[I.kind] = await P.kinds[I.kind]();
ok('every kind resolves to a module with shape, build and buildFar', IS.every((I) => ['shape', 'build', 'buildFar'].every((f) => typeof mods[I.kind][f] === 'function')));
const placeholder = (k) => mods[k].PLACEHOLDER === true;
for (const k of Object.keys(mods)) if (placeholder(k)) console.log(`NOTE  ${k}: the placeholder generator (task 1.2 replaces regions/north/islands/${k}.js)`);
ok('both islands are told the climate\'s wind', IS.every((I) => I.wind === CL.prevailingDir));
const F = createField({ kinds: mods, islands: IS, seabed: P.seabed, zones: ZS, mods: false });
const groundAt = F.groundAt;
ok('the field uses each island\'s own shape (no fallback shape)', F.shapes.length === IS.length && F.shapes.every((S) => S.own));
const isleOf = (x, z, k = 1) => IS.find((I) => Math.hypot(x - I.x, z - I.z) < I.r * k);
let nan = 0, landAway = [], shallowAway = [], pts = 0, minH = 1e9, maxH = -1e9;
for (let x = -P.half; x <= P.half; x += 50) for (let z = -P.half; z <= P.half; z += 50) {
  const h = groundAt(x, z); pts++;
  if (!Number.isFinite(h)) { nan++; continue; }
  minH = Math.min(minH, h); maxH = Math.max(maxH, h);
  if (h > 0 && !isleOf(x, z)) landAway.push(`${x},${z}`);
  if (!isleOf(x, z, 1.6) && h > -5) shallowAway.push(`${x},${z} ${f1(h)}`);
}
for (let a = 0; a < 720; a++) for (const d of [P.half * 1.2, ring * 0.8, ring, ring + 2000]) { const h = groundAt(Math.sin(a / 720 * 2 * Math.PI) * d, Math.cos(a / 720 * 2 * Math.PI) * d); pts++; if (!Number.isFinite(h)) nan++; }
console.log(`field: ${pts} points, ground from ${f1(minH)} to ${f1(maxH)} m inside the region; ring ${Math.round(ring)} m`);
ok('groundAt: no NaN or infinity in the region or out past the ring', nan === 0, `${nan}`);
ok('groundAt: land only within r of a declared island', !landAway.length, landAway.slice(0, 6).join(' '));
ok('groundAt: sea elsewhere (deeper than 5 m beyond 1.6 r of every island)', !shallowAway.length, `${shallowAway.length}: ${shallowAway.slice(0, 6).join(' ')}`);
ok('Longfjord stands tall: its tops are at least 400 m', maxH >= 400, `${f1(maxH)} m`);

// the fjord: water from the mouth to the Ice Wall, the Sill the shallowest point between the sea and the basin, the basin's depth
const depthAt = (x, z) => -groundAt(x, z);
const axis = (s, u = 0) => { const p = FJ.at(s, u); return depthAt(p.x, p.z); };
let dry = [];
for (let s = 0; s <= FJ.len - 20; s += 50) for (const t of [-0.85, -0.5, 0, 0.5, 0.85]) { const d = axis(s, t * FJ.halfW(s)); if (d < 3) dry.push(`s ${s} t ${t}: ${f1(d)}`); }
ok('the channel is water (3 m or more) from the mouth to the Ice Wall, across 85 % of its width', !dry.length, dry.slice(0, 6).join(', '));
let sill = Infinity, sillAt = 0; for (let s = -400; s <= 1300; s += 10) { const d = axis(s); if (d < sill) { sill = d; sillAt = s; } }
ok(`the Sill: the shallowest point on the axis between the sea and the basin is 22 to 28 m (${f1(sill)} m at s ${sillAt})`, sill >= 22 && sill <= 28);
const basin = []; for (let s = 1600; s <= 5600; s += 100) basin.push(axis(s));
ok(`the basin is 200 to 260 m deep from s 1600 to 5600 (${f1(Math.min(...basin))} to ${f1(Math.max(...basin))} m)`, Math.min(...basin) >= 200 && Math.max(...basin) <= 260);
ok(`the Ice Wall: the fjord ends in a front about ${FJ.iceFront.height} m high at its head`, (() => { const h = -axis(FJ.len + 30); return h >= FJ.iceFront.height * 0.8 && h <= FJ.iceFront.height * 1.5 && axis(FJ.len - 40) > 30; })(), `${f1(-axis(FJ.len + 30))} m`);
let walls = []; for (let s = 600; s <= FJ.len - 200; s += 200) for (const sd of [-1, 1]) { const h = -axis(s, sd * (FJ.halfW(s) + 450)); if (h < 100) walls.push(`s ${s} side ${sd}: ${f1(h)}`); }
ok('walls: land over 100 m high 450 m out from the channel\'s edge on both sides, from s 600 to the head', !walls.length, walls.slice(0, 6).join(', '));

// the sites, at their depths
for (const [id, S] of Object.entries(P.sites)) {
  const d = depthAt(S.x, S.z), by = S.island ? (placeholder(IS.find((I) => I.id === S.island).kind) ? ' (placeholder shape)' : ' (the generator)') : '';
  if (S.land) ok(`site ${id}, ${S.name}: land${by}`, d < 0, `${f1(-d)} m`);
  else ok(`site ${id}, ${S.name}: ${S.depth[0]} to ${S.depth[1]} m deep${by}`, d >= S.depth[0] && d <= S.depth[1], `${f1(d)} m`);
}
ok('the trawler lies on the Sill\'s inner slope: 25 to 35 m under her whole length', WR.every((W) => [-1, -0.5, 0, 0.5, 1].every((t) => { const d = depthAt(W.x + Math.sin(W.heading) * W.r * t, W.z + Math.cos(W.heading) * W.r * t); return d >= 25 && d <= 35; })));
ok('Ravenhithe\'s shelf is flat enough to build on (within 4 m over 60 m round the town)', (() => { const hs = []; for (let a = 0; a < 8; a++) hs.push(groundAt(FJ.town.x + Math.sin(a) * 60, FJ.town.z + Math.cos(a) * 60)); return Math.max(...hs) - Math.min(...hs) <= 4 && Math.min(...hs) > 1; })());
const inChannel = (a) => { const f = FJ.frame(a.x, a.z); return f.t < 1 && f.s > -900 && f.s < FJ.len; };
ok('every approach is in 4 to 40 m of water (keel water), outside every island\'s reach or in the fjord\'s channel (seabed.js\'s water)', P.approaches.every((a) => { const d = depthAt(a.x, a.z); return d >= 4 && d <= 40 && (!isleOf(a.x, a.z, 1.6) || inChannel(a)); }),
  P.approaches.map((a) => `${a.id} ${f1(depthAt(a.x, a.z))}`).join(', '));
console.log(`approaches: ${P.approaches.map((a) => `${a.id} ${f1(depthAt(a.x, a.z))} m`).join(', ')}`);
const zoneAtPkg = (x, z) => { R.setRegion(P); const r = R.zoneAt(x, z); R.setRegion(HOME); return r; };
ok('region.js zoneAt answers the package zones at their centres', ZS.every((Z) => zoneAtPkg(Z.x, Z.z).id === Z.id) && zoneAtPkg(-P.half + 10, -P.half + 10).kind === 'open');

// the blend to the open floor
const openAt = (x, z) => OPEN.seabed(x + P.at.x, z + P.at.z);
let ringGap = 0, step = 0, stepAt = '';
for (let a = 0; a < 360; a++) {
  const s = Math.sin(a / 180 * Math.PI), c = Math.cos(a / 180 * Math.PI);
  ringGap = Math.max(ringGap, Math.abs(P.seabed(s * ring, c * ring) - openAt(s * ring, c * ring)));
  let prev = P.seabed(s * 8000, c * 8000);
  for (let d = 8025; d <= ring + 1500; d += 25) {   // out across the blend and the ring: no jump between soundings 25 m apart
    const h = d > ring ? openAt(s * d, c * d) : P.seabed(s * d, c * d);
    if (Math.abs(h - prev) > step) { step = Math.abs(h - prev); stepAt = `${a} deg, ${d} m`; }
    prev = h;
  }
}
console.log(`the ring: the seabed is within ${f1(ringGap)} m of the open floor; the largest change between soundings 25 m apart from 8 km out to past the ring is ${f1(step)} m (${stepAt})`);
ok('the seabed is within 50 m of the open floor at the ring', ringGap <= 50, `${f1(ringGap)} m`);
ok('no step on the way out: at most 40 m between soundings 25 m apart from 8 km out, across the ring', step <= 40, `${f1(step)} m at ${stepAt}`);
ok('the seabed is the open floor itself from the end of the blend', [0, 1, 2, 3].every((i) => { const a = i * 1.7, d = SB.BLEND[1] + 10; return P.seabed(Math.sin(a) * d, Math.cos(a) * d) === openAt(Math.sin(a) * d, Math.cos(a) * d); }));
ok('the blend ends inside the ring', SB.BLEND[1] < ring);

// ---- 3. build both islands headless ------------------------------------------------------------------------------------------
const shared = new Set(Object.values(shore.mats()));
{ const KR = await import('../../islands/kelprock.js'), A = await import('../../atlas.js'), I = A.ISLANDS.find((q) => q.kind === 'kelprock');
  const f = KR.buildFar(I, {}); (f.group || f).traverse((o) => { if (o.material) for (const m of [].concat(o.material)) shared.add(m); }); }
const warmList = new Set(P.warm().map((m) => (typeof m === 'function' ? null : m.isMesh ? m.material : m)).flat());
ok('warm() returns an array of materials, meshes or makers', Array.isArray(P.warm()) && P.warm().every((m) => typeof m === 'function' || m.isMaterial || m.isMesh));
for (const I of IS) {
  const mod = mods[I.kind];
  const ctx = { groundAt, makeToonMaterial, THREE, rng: mulberry((I.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };   // world.js Islands.ctx
  const t0 = performance.now(); const it = mod.build(I, ctx); let r, steps = 0, worstStep = 0;
  for (;;) { const c0 = performance.now(), s = it.next(); worstStep = Math.max(worstStep, performance.now() - c0); steps++; if (s.done) { r = s.value; break; } if (steps > 50000) break; }
  ok(`${I.id}: build() runs to the end (${steps} steps, ${(performance.now() - t0).toFixed(0)} ms, worst step ${worstStep.toFixed(1)} ms)`, !!r && !!r.group && typeof r.update === 'function' && typeof r.dispose === 'function');
  if (!r) continue;
  if (placeholder(I.kind)) { console.log(`WAIT  ${I.id}: drawing checks (meshes, triangles, NaN, obstacles, buildFar, materials) run once task 1.2's ${I.kind} generator lands`); r.dispose(); continue; }
  // Longfjord carries Ravenhithe (task 2.4) on top of the island's 250 000: the town's own share, 25 000. The region's views stay
  // within REGION_BUDGET.north (task 3.6 measures them); world.js's nearTris is a guide no generator reads.
  const TOWN_SHARE = 25000;
  // What is drawn only close by (the houses' boards and stones within 330 m, one room at a time from inside it or its door) has a cap of its own.
  const CLOSE = /^(ravenhithe-(boards|door)|town-room)/, CLOSE_MAX = 60000; let close = 0;
  let meshes = 0, tris = 0, badPos = 0, far = 0; const mats = new Set();
  r.group.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints) return;
    meshes++; const g = o.geometry, p = g.attributes.position;
    const t = (g.index ? g.index.count : p.count) / 3 * (o.isInstancedMesh ? o.count : 1); if (CLOSE.test(o.name)) close += t; else tris += t;
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { badPos++; break; }
    if (o.isInstancedMesh) for (let i = 0; i < o.count * 16; i++) if (!Number.isFinite(o.instanceMatrix.array[i])) { badPos++; break; }
    for (const m of [].concat(o.material)) mats.add(m);
  });
  const box = new THREE.Box3().setFromObject(r.group), c = box.getCenter(new THREE.Vector3());
  console.log(`${I.id}: ${meshes} meshes, ${Math.round(tris)} triangles, ${r.obstacles.length} obstacles, landmarks ${r.landmarks.map((l) => l.name).join(', ')}`);
  ok(`${I.id}: the near group has meshes and triangles under the near budget`, meshes > 0 && tris > 0 && tris < ctx.budget.nearTris + (I.id === 'north-longfjord' ? TOWN_SHARE : 0), `${meshes} meshes, ${Math.round(tris)} triangles`);
  if (I.id === 'north-longfjord') ok('and what the town draws only close by under its own cap', close > 0 && close < CLOSE_MAX, `${Math.round(close)} of ${CLOSE_MAX}`);
  ok(`${I.id}: no NaN in any vertex or instance`, badPos === 0, `${badPos} buffers`);
  ok(`${I.id}: the build stands on its island (bounds centre within r)`, Math.hypot(c.x - I.x, c.z - I.z) < I.r, `${c.x.toFixed(0)}, ${c.z.toFixed(0)}`);
  ok(`${I.id}: obstacles lie on the island`, r.obstacles.every((o) => Math.hypot(o.x - I.x, o.z - I.z) < I.r * 1.2));
  const fr = mod.buildFar(I, ctx), fg = fr && (fr.group || fr);
  if (fg) fg.traverse((o) => { if (o.isMesh || o.isLine) { far++; for (const m of [].concat(o.material)) mats.add(m); } });
  ok(`${I.id}: buildFar() makes a far group (${far} meshes)`, !!fg && far > 0);
  // (the kit's plume makes a material a plume, all of one program that prewarm.js homeWarm links at the start: known by its text)
  const PL = shore.plume(0, 0, 0, { count: 1 }).obj.material, plumed = (m) => m.isShaderMaterial && m.vertexShader === PL.vertexShader && m.fragmentShader === PL.fragmentShader;
  const own = [...mats].filter((m) => !shared.has(twinBase(m) ?? m) && !warmList.has(m) && !plumed(m));
  ok(`${I.id}: every material is one the home islands already draw or one warm() lists`, !own.length, own.map((m) => m.name || m.type).join(', '));
  r.update(0.1, 1, { x: I.x, z: I.z }); r.dispose();
}
const sys = await P.systems(), inst = sys.install({});
ok('systems() installs an object with update, hide and dispose', ['update', 'hide', 'dispose'].every((f) => typeof inst[f] === 'function'));
inst.update(0.1); inst.hide(true); inst.dispose();
let heard = null; const off = R.onRegionChange((p, prev) => { heard = [p.id, prev.id]; });
R.setRegion(P);
ok('region.js takes the package: REGION.id is "north", isHome() false, islands(), zones(), wrecks() and look() are its own', R.REGION.id === 'north' && !R.isHome() && R.islands() === IS && R.zones() === ZS && R.wrecks() === WR && R.look() === L && R.worldHalf() === 8000 && heard && heard[0] === 'north');
R.setRegion(HOME); off();
ok('and back home', R.isHome() && R.islands() === HOME.atlas.islands && R.look() === null);

// ---- Phase 13 task 3.6: the two budget knobs the north sets are the north's alone (so home and the coral chain draw as before):
// landproxy.js reads an island's proxyCell, zones.js a deep zone's decorFloor; no home, test or coral chain island or zone sets them.
{ const A = await import('../../atlas.js'), others = [['home', A.ISLANDS, A.ZONES]];
  for (const id of ['coral', 'test']) { const Q = (await import(`../../regions/${id}/region.js`)).default; others.push([id, Q.atlas.islands, Q.atlas.zones]); }
  const set = others.flatMap(([id, il, zl]) => [...il.filter((I) => 'proxyCell' in I).map((I) => `${id} ${I.id}`), ...zl.filter((Z) => 'decorFloor' in Z).map((Z) => `${id} ${Z.id}`)]);
  ok('task 3.6: no home, test or coral chain island sets proxyCell and no zone sets decorFloor', !set.length, set.join(', '));
  const LF = IS.find((I) => I.kind === 'fjordland'), basin = ZS.find((Z) => Z.kind === 'deep');
  ok(`task 3.6: Longfjord's land proxy has ${LF.proxyCell} m cells and the fjord basin is dressed down to ${basin.decorFloor} m`, LF.proxyCell >= 14 && basin.decorFloor >= 40 && basin.decorFloor < 200); }

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
