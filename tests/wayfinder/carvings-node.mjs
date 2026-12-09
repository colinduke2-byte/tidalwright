// node tests/wayfinder/carvings-node.mjs : the six star-path carvings (carvings.js) against the real map and the real sky.
// Each leg's true bearing comes from the island positions (atlas.js); each star's rising or setting azimuth from the catalogue
// positions in stars-data.js at the game's latitude (stars.js LATITUDE_DEG). The carved star must stand on the course.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { CARVINGS, CARVINGS_TUNING, legBearing, bearingTo, readText, cardHtml, carvingBatch, migrateCarvings } = await import('../../carvings.js');
const { STARS, NAMED } = await import('../../stars-data.js');
const { LATITUDE_DEG } = await import('../../stars.js');
const { ISLANDS } = await import('../../atlas.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const D = Math.PI / 180, lat = LATITUDE_DEG * D, wrap = (d) => ((d + 540) % 360) - 180;
const dec = (n) => STARS[NAMED[n] * 4 + 1] * D;
/** Azimuth (degrees from north through east) of a star on the horizon, rising (east) or setting (west). */
const horizonAz = (n, rise) => { const A = Math.acos(Math.sin(dec(n)) / Math.cos(lat)) / D; return rise ? A : 360 - A; };
/** Azimuth of a star on the east side when it stands `alt` degrees up (east of the meridian, before it culminates). */
function azAtAlt(n, alt) {
  const d = dec(n), s = Math.sin(alt * D), cH = (s - Math.sin(lat) * Math.sin(d)) / (Math.cos(lat) * Math.cos(d)); if (Math.abs(cH) > 1) return null;
  const H = -Math.acos(cH), alt2 = alt * D;   // hour angle negative: east of the meridian
  const x = -Math.cos(d) * Math.sin(H), y = Math.sin(d) * Math.cos(lat) - Math.cos(d) * Math.cos(H) * Math.sin(lat);   // (east, north) components
  void alt2; return ((Math.atan2(x, y) / D) + 360) % 360;
}
const I = Object.fromEntries(ISLANDS.map((i) => [i.id, i]));
ok('there are six carvings and the game sits at 20 degrees north', CARVINGS.length === 6 && LATITUDE_DEG === 20, LATITUDE_DEG);
ok('ids and sites are distinct', new Set(CARVINGS.map((c) => c.id)).size === 6 && new Set(CARVINGS.map((c) => c.site.x + ',' + c.site.z)).size === 6);

const tol = CARVINGS_TUNING.tolerance;
for (const c of CARVINGS) {
  const star = NAMED[c.star] != null, bc = legBearing(c.from, c.to);
  ok(`${c.id}: ${c.star} is in the catalogue`, star);
  if (!star) continue;
  ok(`${c.id}: the stated course (${c.course}) is the true bearing ${c.from} to ${c.to} (${bc.toFixed(1)}) within 3 degrees`, Math.abs(wrap(c.course - bc)) <= 3, { diff: +wrap(c.course - bc).toFixed(1) });
  let az;
  if (c.at === 'upright') az = azAtAlt(c.star, 6);            // the Cross is only 7 degrees high at its best: take the foot at 6 degrees, just before it stands upright
  else az = horizonAz(c.star, c.at === 'rise');
  ok(`${c.id}: ${c.star} ${c.at === 'upright' ? 'at 6 degrees up' : c.at === 'rise' ? 'rises' : 'sets'} at ${az.toFixed(1)}, within ${c.at === 'upright' ? 5 : tol} of the course ${bc.toFixed(1)}`, Math.abs(wrap(az - bc)) <= (c.at === 'upright' ? 5 : tol), { diff: +wrap(az - bc).toFixed(1) });
  // from the stone itself the island still lies the same way
  const bs = bearingTo(c.site.x, c.site.z, c.to);
  ok(`${c.id}: from the stone, ${I[c.to].name} lies within 8 degrees of the course (${bs.toFixed(1)})`, Math.abs(wrap(bs - c.course)) <= 8);
  // the stone stands on the departure island, on its shore side
  const dsite = Math.hypot(c.site.x - I[c.from].x, c.site.z - I[c.from].z);
  ok(`${c.id}: the stone is on ${I[c.from].name} (${dsite.toFixed(0)} m from its centre, radius ${I[c.from].r})`, dsite < I[c.from].r * 1.1 + 5);
  // text: the star and the destination named, plain sentences, no compass point in the Wayfinder text, no degrees anywhere
  const w = readText(c, true), n = readText(c, false);
  ok(`${c.id}: Wayfinder text is plain, names the star and never a compass point or a number of degrees`, w.paras.every((p) => p.endsWith('.') && !/\b(north|south|east|west)\b|\d+\s*°|degrees/i.test(p)) && w.paras[1].includes(c.star), w.paras[1].slice(0, 60));
  ok(`${c.id}: Normal text is the lore, with no steering instruction`, n.paras[1] === c.lore && !/hold the bow/i.test(n.paras.join(' ')));
  ok(`${c.id}: the card html is escaped text`, !/<script/i.test(cardHtml(c, true)) && cardHtml(c, true).startsWith('<b>'));
  const b = carvingBatch(c);
  ok(`${c.id}: cheap geometry (${b.tris} triangles)`, b.tris > 100 && b.tris < 900);
  const ys = []; for (let i = 1; i < b.pos.length; i += 3) ys.push(b.pos[i]);
  ok(`${c.id}: the stone is about two metres tall and stands on the ground`, Math.max(...ys) > 1.5 && Math.max(...ys) < 2.3 && Math.min(...ys) < 0 && Math.min(...ys) > -0.4);
}
ok('the six courses use six different stars', new Set(CARVINGS.map((c) => c.star)).size === 6);
ok('the saved record keeps only known stones with whole days', JSON.stringify(migrateCarvings({ pointers: 4.7, junk: 3, cross: 'x' })) === '{"pointers":4}' && JSON.stringify(migrateCarvings(undefined)) === '{}' && JSON.stringify(migrateCarvings([1])) === '{}');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
