// A region's underwater colour and absorption (Phase 13, task 1.3). Node only, no browser, about a second:
//   node --import ./tests/zone/on-index.mjs tests/region/water-look.mjs
// 1. shared.js waterAbsorb: home, the open sea, the proving ground (no look.water.absorb) get home's numbers
//    exactly (UW_ABS_HOME, which is SHARED.uwAbs's starting value); a package's absorb wins; a bad one falls back to home's.
// 2. shared.js waterTint: no colour (home, open, test) gives null, so dive.js scales nothing; a colour gives colour /
//    PALETTE.mid per channel (PALETTE.mid itself gives 1, 1, 1); a bad colour gives null; the ratio is capped.
// 4. the north package (task 1.1) sets all four keys and they are read as given.
// 3. dive.js reads both through the current region's look each frame under water; the coral package sets a clear ocean blue (vis, colour, absorb).
// For the pixels (home dive frames and the coral wall unchanged) see tests/dive/water-hash.mjs.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './graph.mjs';

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const THREE = await import('three');
const { SHARED, PALETTE, UW_ABS_HOME, waterAbsorb, waterTint } = await import('../../shared.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: OPEN } = await import('../../regions/open/region.js');
const { default: TEST } = await import('../../regions/test/region.js');
const { default: CORAL } = await import('../../regions/coral/region.js');
const v = new THREE.Vector3(), c = new THREE.Color();
const arr = (x) => [x.x, x.y, x.z];
const same = (a, b) => a.length === b.length && a.every((q, i) => Object.is(q, b[i]));

// ---- 1. absorption --------------------------------------------------------------------------------------------------------------
ok('UW_ABS_HOME is SHARED.uwAbs\'s starting value', same([...UW_ABS_HOME], arr(SHARED.uwAbs.value)), arr(SHARED.uwAbs.value).join(' '));
ok('home\'s numbers are 0.14, 0.05, 0.016', same([...UW_ABS_HOME], [0.14, 0.05, 0.016]));
for (const [name, P] of [['home', HOME], ['the open sea', OPEN], ['the proving ground', TEST]])
  ok(`${name} (no absorb) gets home's absorption exactly`, same(arr(waterAbsorb(P.look, v)), [...UW_ABS_HOME]), arr(v).join(' '));
ok('no look, or a look without water, gets home\'s', same(arr(waterAbsorb(null, v)), [...UW_ABS_HOME]) && same(arr(waterAbsorb({}, v)), [...UW_ABS_HOME]));
ok('a package without colour or absorb (vis and temp only) gets home\'s', same(arr(waterAbsorb({ water: { vis: 25, temp: 4 } }, v)), [...UW_ABS_HOME]));
ok('a package\'s absorb wins', same(arr(waterAbsorb({ water: { absorb: [0.2, 0.06, 0.09] } }, v)), [0.2, 0.06, 0.09]));
const bad = [[0.1, 0.1], [0.1, NaN, 0.1], [-0.1, 0.1, 0.1], [0.1, '0.1', 0.1], [0.1, 0.1, 9], '0.1,0.1,0.1', null, 7];
ok('a bad absorb falls back to home\'s', bad.every((a) => same(arr(waterAbsorb({ water: { absorb: a } }, v)), [...UW_ABS_HOME])));

// ---- 2. colour ------------------------------------------------------------------------------------------------------------------
for (const [name, P] of [['home', HOME], ['the open sea', OPEN], ['the proving ground', TEST]])
  ok(`${name} (no colour) gets no tint`, waterTint(P.look, c) === null);
ok('no look gets no tint', waterTint(null, c) === null && waterTint({ water: { vis: 25, temp: 4 } }, c) === null);
ok('PALETTE.mid as the colour is no change', (() => { const t = waterTint({ water: { colour: PALETTE.mid } }, c); return t && [t.r, t.g, t.b].every((q) => Math.abs(q - 1) < 1e-9); })());
const m = new THREE.Color(PALETTE.mid), g = new THREE.Color('#2f6f5a'), t = waterTint({ water: { colour: '#2f6f5a' } }, c);
ok('a colour gives colour / PALETTE.mid per channel', !!t && Math.abs(t.r - g.r / m.r) < 1e-9 && Math.abs(t.g - g.g / m.g) < 1e-9 && Math.abs(t.b - g.b / m.b) < 1e-9, t && [t.r, t.g, t.b].join(' '));
ok('a green-grey colour is greener than home\'s and darker in blue', !!t && t.g / t.b > 1.5 && t.b < 1);
ok('bad colours give no tint', ['2f6f5a', '#2f6f5', '#gggggg', 'green', 0x2f6f5a, null].every((k) => waterTint({ water: { colour: k } }, c) === null));
ok('home after a region still gets no tint (no state left behind)', waterTint({ water: { colour: '#2f6f5a' } }, c) && waterTint(HOME.look, c) === null);
const hot = waterTint({ water: { colour: '#ff0000' } }, c);
ok('the ratio is capped at 8 per channel', !!hot && hot.r <= 8 && hot.r === 8);

// ---- 3. dive.js and the packages ------------------------------------------------------------------------------------------------
const dive = readFileSync(join(ROOT, 'dive.js'), 'utf8');
ok('dive.js takes the absorption from the region each frame', /const a0 = waterAbsorb\(wl, _abs0\);/.test(dive) && /wl = S\.water \? regionLook\(\) : null/.test(dive));
ok('dive.js scales the three water colours by the tint', /const tint = waterTint\(wl, _tint\);\n(?:.*\n)?\s*if \(tint\) \{ fogUp\.multiply\(tint\); fogMid\.multiply\(tint\); fogDn\.multiply\(tint\); \}/.test(dive));
ok('the coral chain: clearer than home, light goes deeper in every colour, and it is never cold', (() => { const w = CORAL.look.water; return Object.keys(w).sort().join() === 'absorb,colour,eye,glow,vis' && w.absorb.every((v, i) => v > 0 && v < UW_ABS_HOME[i]) && w.absorb[0] > w.absorb[1] && w.absorb[1] > w.absorb[2]; })());
ok('home, the open sea and the proving ground set no look.water', !HOME.look?.water && !OPEN.look?.water && !TEST.look?.water);

// ---- 4. the north (task 1.1's look.water: the first package with colour and absorb) ---------------------------------------------
const { default: NORTH } = await import('../../regions/north/region.js');
const NW = NORTH.look && NORTH.look.water;
ok('the north sets vis, colour, absorb and temp', !!NW && Number.isFinite(NW.vis) && typeof NW.colour === 'string' && Array.isArray(NW.absorb) && Number.isFinite(NW.temp), JSON.stringify(NW));
ok('the north\'s absorb is read as given', !!NW && same(arr(waterAbsorb(NORTH.look, v)), NW.absorb));
const nt = waterTint(NORTH.look, c);
ok('the north\'s colour is read: greener than home\'s, less blue', !!nt && nt.g / nt.b > 1.5 && nt.b < 1, nt ? [nt.r, nt.g, nt.b].map((q) => q.toFixed(3)).join(' ') : 'null');

console.log(fails ? `FAIL: ${fails}` : 'ALL PASS');
process.exit(fails ? 1 : 0);
