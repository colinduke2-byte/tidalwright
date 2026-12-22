// Node test: a big fish gaffed beside any of the sixteen boats lies outside her hull, goes over the rail and not through it, and ends on her deck clear of the angler.
//   node --import ./tests/zone/on-index.mjs tests/fishing/landing-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { RIG } = await import('../../ship.js'), C = await import('../../crew.js'), L = await import('../../landing.js'), P = await import('../../pothaul.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const bad = { hull: [], rail: [], deck: [], feet: [], box: [], body: [] };
RIG.forEach((G, tier) => {
  const D = tier ? G.deck : C.SLOOP_DECK, rows = G.deck.rail; C.setDeck(tier ? D : null);
  for (const len of [1.1, 2, 3.2]) for (const side of [1, -1]) for (const at of [{ x: 0, z: -2.15 }, C.constrain({ x: 9 * side, z: 0 }), C.constrain({ x: 9 * side, z: D.zmax * 0.6 })]) {
    const o = L.layFish(D, rows, side, at, len, C.deckY, null, {}), tag = `${tier}/${len}/${side}/${at.z.toFixed(1)}`, q = {}, r = {};
    P.railAt(rows, o.sz, r);
    if (Math.abs(o.sx) - o.r < r.x + 0.1) bad.hull.push(tag);
    for (let u = 0; u <= 1.0001; u += 0.01) { L.liftAt(o, 0, u, q); if (Math.abs(q.x) - o.r < r.x + 0.03 && Math.abs(q.x) + o.r > r.x - 0.03 && q.y - o.r < r.y - 0.001 && u < 0.7) { bad.rail.push(tag + '@' + u.toFixed(2) + ' y ' + q.y.toFixed(2) + ' rail ' + r.y.toFixed(2)); break; } }
    for (let u = 0; u <= 1.0001; u += 0.01) { L.liftAt(o, 0, u, q); const dz = Math.max(0, Math.abs(q.z - at.z) - len / 2), dx = Math.max(0, Math.abs(q.x - at.x) - o.r); if (Math.hypot(dx, dz) < 0.12 && !(len > (D.zmax - D.zmin) * 0.42)) { bad.body.push(tag + '@' + u.toFixed(2)); break; } }
    L.liftAt(o, 0, 1, q); if (Math.abs(q.y - o.ey) > 0.01 || Math.abs(q.x) > r.x) bad.deck.push(tag);
    const dz = Math.max(0, Math.abs(q.z - at.z) - len / 2), dx = Math.max(0, Math.abs(q.x - at.x) - o.r);
    if (Math.hypot(dx, dz) < 0.2 && !(len > (D.zmax - D.zmin) * 0.42)) bad.feet.push(tag);   // (a fish near half as long as the boat has nowhere else to go)
    if (D.boxes.some((B) => Math.abs(q.x - (B.cx || 0)) < (B.hx ?? B.x) - 0.05 && q.z > B.z0 && q.z < B.z1)) bad.box.push(tag);
  }
});
C.setDeck(null);
ok('on all 16 boats it lies outside her side to be gaffed', !bad.hull.length, bad.hull.join(' '));
ok('it goes over the rail, never through it', !bad.rail.length, bad.rail.slice(0, 8).join(' | '));
ok('it ends on her deck, inside the rail', !bad.deck.length, bad.deck.join(' '));
ok('its way in passes the angler, not through them', !bad.body.length, bad.body.join(' '));
ok('not on the angler', bad.feet.length === 0, bad.feet.join(' '));
ok('not in the cabin or a hatch', !bad.box.length, bad.box.join(' '));
// pots
for (const [d, lo, hi] of [[2, 2.5, 5], [10, 4, 7], [40, 7, 11]]) { const h = P.newHaul(d); let t = 0, ev = []; while (!h.done && t < 60) { const e = P.stepHaul(h, true, 1 / 60); t += 1 / 60; if (e && e !== 'heave') ev.push(e); } ok(`a pot in ${d} m comes up in a fair time, held`, t > lo && t < hi && ev.join() === 'off,surface,in', t.toFixed(1) + ' s ' + ev.join()); }
{ const h = P.newHaul(10); for (let i = 0; i < 90; i++) P.stepHaul(h, true, 1 / 60); const u = h.u; for (let i = 0; i < 600; i++) P.stepHaul(h, false, 1 / 60); ok('let go, it slides back a little and hangs there', h.u < u && h.u > u - 0.09 && !h.done, `${u.toFixed(2)} to ${h.u.toFixed(2)}`); }
{ const t = (r) => P.haulSecs(20, r); ok('a pot hauler makes short work of it', t(20) < t(7) * 0.6, `${t(7).toFixed(1)} s, ${t(20).toFixed(1)} s`); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
