// Sea colour (showcase wave A): the water seen from inside is Caribbean blue, not pool green, at every hour.
//   node tests/water/seacolour.mjs        (node only, no browser)
// Reads the palettes as text and checks:
//  - every sky.js palette's uwShallow and uwDeep is blue-led: blue above green and red (no emerald at any hour);
//  - the clear zones' underwater targets in zones.js (open, deep) are blue-led too, and zones.js DAY equals sky.js DAY for
//    the underwater entries (else the home reef, which takes no tint of its own, would be tinted by the difference);
//  - the refraction in ocean.js loses red fastest and blue slowest (sigma r > g > b), so sand under shallow water turns turquoise;
//  - the dive light falloff in shared.js (uwAbs) also takes red first, then green, then blue.
import { readFileSync } from 'node:fs';
const ROOT = new URL('../../', import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, 'utf8');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'pass ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const blueLed = (h) => { const [r, g, b] = rgb(h); return b > g && b > r; };

const sky = read('sky.js');
const pal = [...sky.matchAll(/^const (\w+) = \{[^}]*?uwShallow: '(#[0-9a-f]{6})', uwDeep: '(#[0-9a-f]{6})'/gm)];
ok('sky.js: found the palettes with underwater colours', pal.length >= 7, String(pal.length));
for (const [, name, sh, dp] of pal) {
  ok(`sky.js ${name}: uwShallow is blue-led`, blueLed(sh), sh);
  ok(`sky.js ${name}: uwDeep is blue-led`, blueLed(dp), dp);
}
const day = pal.find((p) => p[1] === 'DAY');
const zones = read('zones.js');
const zday = zones.match(/^const DAY = \{.*uwShallow: C\('(#[0-9a-f]{6})'\), uwDeep: C\('(#[0-9a-f]{6})'\)/m);
ok('zones.js DAY underwater colours equal sky.js DAY', !!(day && zday && zday[1] === day[2] && zday[2] === day[3]), zday ? zday.slice(1).join(' ') : 'not found');
for (const z of ['open', 'deep']) {
  const m = zones.match(new RegExp(`^\\s*${z}:\\s*\\{.*uwShallow: '(#[0-9a-f]{6})', uwDeep: '(#[0-9a-f]{6})'`, 'm'));
  ok(`zones.js ${z}: underwater target is blue-led`, !!(m && blueLed(m[1]) && blueLed(m[2])), m ? m.slice(1).join(' ') : 'not found');
}
const sig = read('ocean.js').match(/vec3 sigma = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)/);
ok('ocean.js refraction loses red first, blue last', !!(sig && +sig[1] > +sig[2] && +sig[2] > +sig[3]), sig ? sig.slice(1).join(' ') : 'not found');
const ab = read('shared.js').match(/uwAbs: \{ value: new THREE\.Vector3\(([\d.]+), ([\d.]+), ([\d.]+)\)/);
ok('shared.js uwAbs loses red first, blue last', !!(ab && +ab[1] > +ab[2] && +ab[2] > +ab[3]), ab ? ab.slice(1).join(' ') : 'not found');
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
