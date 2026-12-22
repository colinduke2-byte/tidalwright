// What a region's systems get, and the other Phase 12 task 1.3 plumbing. Node only, no browser, about a second:
//   node --import ./tests/zone/on-index.mjs tests/region/systems-ctx.mjs
// 1. ctx: the keys of index.html's regionCtx are the keys regions/loader.js's header lists, and the page hands regionCtx to the
//    loader. The real loader then installs a stand-in package's systems (the proving ground's package with a recording install)
//    through jump(): install() receives world, pkg and every ctx key, a getter key read at install time (not when the loader was made).
// 2. ?region=<id>: index.html reads it, skips the title and jumps the loader there.
// 3. dive.js waterVis: home, the open sea and the proving ground (no look.water) keep VIS (105 m); a package's look.water.vis wins;
//    a bad value falls back to VIS.
// 4. photocam.js: the home places are exactly photo-home.js's list (as before the split); a region's places are its atlas islands
//    and wrecks and its sights, with ids prefixed by the region's id; placesFor picks home's at home and none on the open sea;
//    photocam.js is no longer gated as home-bound and imports no home-content module but photo-home.js and wildlife.js.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES } from '../../regions/modules.js';
import { ROOT } from './graph.mjs';

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const html = read('index.html'), loaderSrc = read('regions/loader.js');

// ---- 1. the ctx keys --------------------------------------------------------------------------------------------------------------
const lit = (html.match(/const regionCtx = \{([\s\S]*?)\};\n/) || [])[1] || '';
const pageKeys = [];
for (const part of lit.replace(/get (\w+)\(\)\s*\{[^}]*\}/g, '$1').split(',')) { const k = part.trim(); if (/^\w+$/.test(k)) pageKeys.push(k); }
const docBlock = (loaderSrc.match(/with these keys:\n((?:\/\/ {32}.*\n)+)/) || [])[1] || '';
const docKeys = docBlock.split('\n').filter((l) => !/tests\/region\/systems-ctx|receives are the same/.test(l)).join(' ').replace(/\/\//g, ' ').replace(/\([^)]*\)/g, ' ')
  .split(/[,\s]+/).filter((w) => /^[a-z]\w*$/.test(w));
const WANT = ['scene', 'state', 'player', 'boat', 'camera', 'net', 'menu', 'journal', 'sfx'];   // the plan's list (PHASE12 section 4, task 1.3)
ok(`index.html's regionCtx has keys (${pageKeys.length}: ${pageKeys.join(' ')})`, pageKeys.length >= WANT.length);
ok('it has every key the plan names', WANT.every((k) => pageKeys.includes(k)), WANT.filter((k) => !pageKeys.includes(k)).join(' '));
ok('the loader header lists the same keys', docKeys.length === pageKeys.length && pageKeys.every((k) => docKeys.includes(k)), `header: ${docKeys.join(' ')}`);
ok('regionCtx and the loader header carry boatKit (task 2.7 near: the full boat models), made by createBoatKit({ ocean })', pageKeys.includes('boatKit') && docKeys.includes('boatKit') && /const boatKit = createBoatKit\(\{ ocean \}\)/.test(html));
ok('regionCtx and the loader header carry cold (Phase 13 task 1.6: coldwater.js), made by createCold once', pageKeys.includes('cold') && docKeys.includes('cold') && (html.match(/const cold = createCold\(\{ state, player, modes, /g) || []).length === 1 && /cold\.update\(dt, t\);/.test(html));
ok('index.html hands regionCtx to the loader', /createRegionLoader\(\{(?:(?!\n\S)[\s\S])*?ctx: regionCtx \}\)/.test(html));
ok('every regionCtx value is a name the page defines (or the clock getter)', pageKeys.every((k) => k === 'clock' || new RegExp(`(?:const|let) ${k}\\b|import \\{[^}]*\\b${k}\\b[^}]*\\}`).test(html)));

const THREE = await import('three');
const O = await import('../../origin.js');
const Rg = await import('../../region.js');
const { createRegionLoader, KNOWN } = await import('../../regions/loader.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: OPEN } = await import('../../regions/open/region.js');
const { default: TEST } = await import('../../regions/test/region.js');

let got = null, installs = 0, built = 0;
const probePkg = { ...TEST, id: 'probe', systems: async () => ({ install(ctx) { installs++; got = { ...ctx }; return { update() {}, hide() {}, dispose() {} }; } }) };
const known = [KNOWN.find((K) => K.id === 'home'), { id: 'probe', at: TEST.at, dev: true, load: async () => probePkg }];
const world = { disposer: { pending: 0, push() {}, run() {} }, setRegion(pkg) { Rg.setRegion(pkg); } };
const ctx = {};
for (const k of pageKeys) { if (k === 'clock') Object.defineProperty(ctx, k, { enumerable: true, get() { built++; return { t: 42 }; } }); else ctx[k] = { key: k }; }
const L = createRegionLoader({ world, known, ctx });
ok('the clock getter is not read when the loader is made', built === 0);
await L.jump('probe');
ok('jump installed the stand-in systems once', installs === 1 && Rg.REGION.id === 'probe', `installs ${installs}, region ${Rg.REGION.id}`);
ok('install() received world and pkg', got && got.world === world && got.pkg === probePkg);
ok('install() received every ctx key', got && pageKeys.every((k) => k in got && got[k] != null), got ? pageKeys.filter((k) => !(k in got)).join(' ') : 'no ctx');
ok('the clock getter was read at install, and gave the page clock', built === 1 && got && got.clock && got.clock.t === 42);
ok('the other keys are the very objects passed', got && pageKeys.filter((k) => k !== 'clock').every((k) => got[k] === ctx[k]));
L.enter('home');
ok('back home after the probe', Rg.REGION.id === 'home' && O.ORIGIN.x === 0 && O.ORIGIN.z === 0, `${Rg.REGION.id} ${O.ORIGIN.x},${O.ORIGIN.z}`);

// ---- 2. the ?region= dev start --------------------------------------------------------------------------------------------------
const dev = html.slice(html.indexOf("const devRegion = q.get('region');"), html.indexOf("const devRegion = q.get('region');") + 1400);
ok('index.html reads ?region=', dev.length > 0 && /if \(devRegion && devRegion !== 'home'\)/.test(dev));
ok('the dev start skips the title and jumps the loader', /menu\.skipTitle\(\)/.test(dev) && /regionLoader\.jump\(devRegion\)/.test(dev));
ok('the boat goes to the first approach, at anchor', /pkg\.approaches/.test(dev) && /anchor: 1/.test(dev));
ok('a region that cannot load says why in the console', /could not open the \$\{devRegion\} region \(\$\{e\.message\}\)/.test(dev));

// ---- 3. dive.js visibility -------------------------------------------------------------------------------------------------------
const { waterVis } = await import('../../dive.js');
const diveSrc = read('dive.js');
const VIS = Number((diveSrc.match(/const VIS = (\d+)/) || [])[1]);
ok('home keeps VIS (105 m)', VIS === 105 && waterVis(HOME.look) === VIS && waterVis(null) === VIS);
ok('the open sea and the proving ground keep VIS (no look.water)', waterVis(OPEN.look) === VIS && waterVis(TEST.look) === VIS);
ok('a package\'s look.water.vis wins', waterVis({ water: { vis: 60 } }) === 60 && waterVis({ water: { vis: 140 } }) === 140);
ok('a bad vis falls back to VIS', [0, -5, NaN, '80', null, undefined].every((v) => waterVis({ water: { vis: v } }) === VIS));
ok('the fog density reads the current region\'s vis', /const dens = 3 \/ \(waterVis\(regionLook\(\)\) \* clarity\)/.test(diveSrc));

// ---- 4. photocam.js ----------------------------------------------------------------------------------------------------------
const PC = await import('../../photocam.js');
const { homePlaces } = await import('../../photo-home.js');
const fakeWorld = { wreck: { x: 12, y: -6, z: -30 } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
ok('the home places are photo-home.js\'s list', same(PC.photoPlaces(), homePlaces()) && same(PC.photoPlaces(fakeWorld), homePlaces(fakeWorld)));
ok('placesFor(home) is the home list; the open sea has none', same(PC.placesFor(HOME, fakeWorld), homePlaces(fakeWorld)) && PC.placesFor(OPEN).length === 0);
const TP = PC.regionPlaces(TEST);
ok('the proving ground\'s places: its two islands and its wreck', TP.length === 3 && TP.filter((q) => q.id.startsWith('test.isle-')).length === 2 && TP.some((q) => q.id === 'test.wreck-test-schooner' && q.under && q.name === 'The wrecked proving schooner'), TP.map((q) => q.id).join(' '));
ok('an island place sits on the island, in the package\'s metres', TP.some((q) => q.name === 'Tern Cay' && q.x === -1500 && q.z === -1100 && !q.under));
const sights = PC.regionPlaces({ ...TEST, id: 'reef', sights: [{ id: 'manta-rock', name: 'Manta Rock', x: 10, z: 20, r: 15, under: true }, { id: 'edge', name: 'The Blue Edge', x: 5, z: 6 }, { id: 'bad', x: 1 }] });
ok('sights join the places, prefixed; one without a name or place is left out', sights.length === 5 && sights.some((q) => q.id === 'reef.manta-rock' && q.under && q.y === null && q.r === 15) && sights.some((q) => q.id === 'reef.edge' && !q.under && q.y === 8 && q.r === 20) && !sights.some((q) => q.id === 'reef.bad'));
ok('no region place id meets a home one', TP.every((q) => !homePlaces().some((h) => h.id === q.id)));
ok('photocam.js is generic and photo-home.js home-bound in the table', MODULES['photocam.js']?.[0] === 'generic' && MODULES['photo-home.js']?.[0] === 'home-bound');
ok('index.html no longer gates photocam.js as home-bound', !/homeBound\('photocam\.js'/.test(html));
ok('index.html runs the wildlife camera alone away from home', (html.match(/if \(!atHome\(\)\) wildlife\.camera\.tick\(dt\);/g) || []).length === 2 && /tick: updateCamera/.test(read('wildlife.js')));
const pcImports = [...read('photocam.js').matchAll(/from '\.\/([\w./-]+)'/g)].map((m) => m[1]);
ok('photocam.js imports no home content but photo-home.js and wildlife.js', pcImports.filter((f) => MODULES[f]?.[0] === 'home-bound').every((f) => f === 'photo-home.js' || f === 'wildlife.js'), pcImports.join(' '));

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
