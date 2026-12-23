// The pearl lugger and the catamaran against their character in docs/BOATS.md, headless in node:
//   node tests/fleet/check.mjs
// Physics (ocean.js with shipyard.js applyTune, as tests/yard/polars.mjs drives it):
//   - speed against the true wind angle at 7 m/s (14 kn) of wind, steady heel close-hauled, the time to turn through 180
//     degrees from a beam reach, and the depth of water she grounds in, for both boats, beside the boats that existed before
//   - pearl lugger: fastest on a reach, heels less than the cutter, grounds in half a metre, lets go and weighs her anchor
//     in half the sloop's time, takes a swimmer aboard from further off than any boat without a platform, carries no engine
//   - catamaran: the fastest boat on a reach, almost no heel, the slowest to turn, points worst, loses more of her speed
//     beating into a big head sea than the fishing smack, grounds in half a metre, and grounds when only one hull touches
// Model (ship.js refit, fleet.js): her tables are whole (slots, parts, the bird's deck.rail), two hulls and two rudders on the
// catamaran, lug sails and dive platforms on the lugger that go down at rest and come up under way.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { RIG } = await import('../../ship.js');
const { TIERS, SLOTS, applyTune, createSailPlan, partFits, UP_KEYS } = await import('../../shipyard.js');
const { FLEET, stepFlaps, catProfile } = await import('../../fleet.js');

const LUG = TIERS.findIndex((t) => t.id === 'lugger'), CAT = TIERS.findIndex((t) => t.id === 'catamaran');
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), h = 1 / 30, KN = 1.943844;
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };

const scene = new THREE.Scene(), ocean = createOcean(scene);   // one sea for every run, as in the game (a sea is some 15 MB of wave field, and there are over a hundred runs)
function make(tier, wind, wave = 0.3, groundAt = () => -60) {
  ocean.setWeather({ windSpeed: wind, wave });
  const boat = createBoat(scene, ocean, { groundAt, spawn: { x: 0, z: 0, heading: 0 } });
  applyTune(boat, tier, {});
  const plan = createSailPlan(boat, tier);
  boat.autoTrim = true;
  let t = 0;
  const step = (rudder, crewed = true) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder, trim: 0, crewed }); };
  const hold = (twa, secs, rec) => { for (let n = 0; n < secs / h; n++) { const e = wrapPi(boat.twa - twa); step(Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate))); if (rec) rec(t); } };
  return { boat, ocean, plan, step, hold, get t() { return t; } };
}
const ANG = [45, 60, 90, 120, 150, 175];
function speedAt(tier, deg, wind = 7, wave = 0.3) {
  const S = make(tier, wind, wave), a = deg * Math.PI / 180; S.boat.heading = S.ocean.windAt(0).dir + Math.PI - a;
  S.hold(a, 80); let sum = 0, n = 0; S.hold(a, 40, () => { sum += S.boat.speed; n++; });
  return sum / n * KN;
}
function heelAt(tier, wind = 7) { const S = make(tier, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 0.9; S.hold(0.9, 60); let m = 0, n = 0; S.hold(0.9, 30, () => { m += Math.abs(S.boat.heel); n++; }); return m / n * 180 / Math.PI; }
function turn180(tier) {
  const S = make(tier, 7); S.boat.heading = S.ocean.windAt(0).dir + Math.PI / 2; S.hold(Math.PI / 2, 90);
  const h0 = S.boat.heading, t0 = S.t;
  for (let n = 0; n < 90 / h; n++) { S.step(1); if (Math.abs(S.boat.heading - h0) >= Math.PI) return S.t - t0; }
  return Infinity;
}
// Driven at 2 m/s up a beach that shoals 1 m in 4 m (tests/ship/ground-node.mjs): the depth under her forefoot when she stops
// (since grounding.js her keel runs on into soft ground before it holds her, so she stops a third of a metre further up than she used to).
function groundDepth(tier, shore = (x, z) => Math.min(3, -6 + (z - 30) / 4)) {
  const S = make(tier, 4, 0.1, shore), b = S.boat; b.position.set(0, 0, 0);
  for (let n = 0; n < 30 * 60; n++) { const z0 = b.position.z; b.heading = 0; b.speed = 2; S.step(0);
    if (b.position.z < z0 + 0.5 * 2 * h) return { z: z0, depth: -shore(0, z0 + RIG[tier].bow - 0.2), x: b.position.x }; }
  return null;
}
// The seconds her anchor takes from letting go until it holds, and from weighing until it is home, in 8 m of water.
function anchorTimes(tier) {
  const S = make(tier, 4, 0.1, () => -8), b = S.boat; b.speed = 0;
  for (let n = 0; n < 60; n++) S.step(0, false);
  b.setAnchor(true); const t0 = S.t; let n = 0; while (b.anchorState !== 'set' && n++ < 30 * 120) S.step(0, false);
  const down = S.t - t0; for (let k = 0; k < 30 * 20; k++) S.step(0, false);
  b.setAnchor(false); const t1 = S.t; n = 0; while (b.anchorState !== 'up' && n++ < 30 * 240) S.step(0, false);
  return { down, up: S.t - t1 };
}

const SHIP = TIERS.findIndex((T) => T.id === 'brig');   // (the brigantine is a ship, not one of the boats the catamaran is measured against: tests/fleet/brig.mjs)
const SHIP2 = TIERS.findIndex((T) => T.id === 'barque');   // (so is the four-masted barque: tests/fleet/barque.mjs)
const old = []; for (let t = 0; t < TIERS.length; t++) if (t !== LUG && t !== CAT && t !== SHIP && t !== SHIP2) old.push(t);
const P = {}, heel = {}, turn = {}, ground = {};
for (let t = 0; t < TIERS.length; t++) { P[t] = ANG.map((a) => speedAt(t, a)); heel[t] = heelAt(t); turn[t] = turn180(t); ground[t] = groundDepth(t); }
console.log('wind 7 m/s (14 kn): boat knots at TWA ' + ANG.join('/') + ', heel close-hauled, 180 degree turn, water she grounds in');
for (let t = 0; t < TIERS.length; t++) console.log(`  ${TIERS[t].name.padEnd(15)} ${P[t].map((v) => v.toFixed(1).padStart(5)).join(' ')}   heel ${heel[t].toFixed(1).padStart(5)} deg   turn ${turn[t].toFixed(1).padStart(5)} s   grounds in ${ground[t] ? ground[t].depth.toFixed(2) : '?'} m`);
const best = (t) => Math.max(...P[t]), bestAt = (t) => ANG[P[t].indexOf(best(t))];

// ── the tables ──
check(LUG === 7 && CAT === 8, `the pearl lugger is tier ${LUG} and the catamaran tier ${CAT}`);
check(TIERS[LUG].price === 5500 && TIERS[LUG].crew === 2 && TIERS[LUG].lengthM === 10 && String(SLOTS[LUG]) === '2,2,3,2,3', `pearl lugger: 10 m, ${TIERS[LUG].price} coins, crew ${TIERS[LUG].crew}, slots ${SLOTS[LUG].join('/')}`);
check(TIERS[CAT].price === 20000 && TIERS[CAT].crew === 4 && TIERS[CAT].lengthM === 12 && String(SLOTS[CAT]) === '3,2,5,3,2', `catamaran: 12 m, ${TIERS[CAT].price} coins, crew ${TIERS[CAT].crew}, slots ${SLOTS[CAT].join('/')}`);
check(Math.abs(RIG[LUG].L - 10) < 1e-9 && Math.abs(RIG[CAT].L - 12) < 1e-9, `their hulls are ${RIG[LUG].L} m and ${RIG[CAT].L} m on deck`);
for (const t of [LUG, CAT]) { const fits = UP_KEYS.filter((u) => partFits(t, u)); check(fits.length >= 10 && !fits.includes('engine'), `${TIERS[t].name}: ${fits.length} kinds of part fit her, and no engine`); }
{ const { ROW_TIERS } = await import('../../rowing.js'), { BOATS } = await import('../../mangroves.js');
  check(ROW_TIERS[LUG].pairs === 2 && ROW_TIERS[CAT].pairs === 2 && ROW_TIERS[LUG].hull === TIERS[LUG].tune.hull && ROW_TIERS[CAT].hull === TIERS[CAT].tune.hull, 'both carry two pairs of oars or sweeps, with their own hull numbers (rowing.js)');
  check(BOATS.length === TIERS.length && BOATS[LUG].name === 'pearl lugger' && BOATS[CAT].name === 'catamaran' && BOATS[CAT].room > 12.1, `mangrove canals: the pearl lugger needs ${BOATS[LUG].room} m between the roots, the catamaran ${BOATS[CAT].room} m (wider than every canal)`); }
{ // save, load and co-op: the yard record of each boat survives cleaning and the string a guest is sent (shipyard.js encodeYard)
  const Y = await import('../../shipyard.js');
  for (const t of [LUG, CAT]) { const up = {}; for (const u of UP_KEYS) if (partFits(t, u)) up[u] = 1;
    const y = Y.cleanYard({ tier: t, owned: [0, t], up: { rudder: 1, rods: 1, lights: 1 }, look: { hull: 2, sail: 3 }, paid: {}, name: 'Sea Otter' }), back = Y.decodeYard(Y.encodeYard(y, 2));
    check(y.tier === t && y.owned.includes(t) && back && back.tier === t && back.up.rudder === 1 && back.up.rods === 1 && back.look.hull === 2 && back.name === 'Sea Otter' && back.cloth === 2,
      `${TIERS[t].name}: her record comes back from a save and from the string sent to a guest ("${Y.encodeYard(y, 2)}")`); } }
check(!partFits(LUG, 'nest'), 'pearl lugger: no crow\'s nest (her pole masts carry a lug yard where it would stand)');

// ── pearl lugger ──
check(bestAt(LUG) >= 90 && bestAt(LUG) <= 120, `pearl lugger: fastest at TWA ${bestAt(LUG)} (${best(LUG).toFixed(1)} kn), on a reach`);
check(best(LUG) > best(4) && best(LUG) < best(2), `pearl lugger: ${best(LUG).toFixed(1)} kn at best, between the ${TIERS[4].name.toLowerCase()} (${best(4).toFixed(1)}) and the ${TIERS[2].name.toLowerCase()} (${best(2).toFixed(1)})`);
check(P[LUG][0] / best(LUG) < P[1][0] / best(1), `pearl lugger: at TWA 45 she makes ${(100 * P[LUG][0] / best(LUG)).toFixed(0)} % of her best speed (the ${TIERS[1].name.toLowerCase()} ${(100 * P[1][0] / best(1)).toFixed(0)} %): a lug rig points lower`);
check(heel[LUG] < heel[1] && heel[LUG] > 6, `pearl lugger: heels ${heel[LUG].toFixed(1)} deg close-hauled (the ${TIERS[1].name.toLowerCase()} ${heel[1].toFixed(1)}): low and wide`);
check(turn[LUG] < turn[2], `pearl lugger: 180 degrees in ${turn[LUG].toFixed(1)} s (the ${TIERS[2].name.toLowerCase()} ${turn[2].toFixed(1)} s)`);
check(ground[LUG] && Math.abs(ground[LUG].depth - 0.15) < 0.05 && [1, 2, 3, 6].every((t) => ground[t].depth > ground[LUG].depth + 0.2), `pearl lugger: grounds in ${ground[LUG].depth.toFixed(2)} m, shallower than every keelboat (${[1, 2, 3, 6].map((t) => ground[t].depth.toFixed(2)).join(', ')} m)`);
{ const a0 = anchorTimes(0), a7 = anchorTimes(LUG);
  check(a7.down < 0.62 * a0.down && a7.up < 0.62 * a0.up, `pearl lugger: anchor down in ${a7.down.toFixed(1)} s and home in ${a7.up.toFixed(1)} s (the sloop ${a0.down.toFixed(1)} s and ${a0.up.toFixed(1)} s): a quick anchor`); }
check(TIERS[LUG].boardReach > 3.5 && old.every((t) => !TIERS[t].boardReach), `pearl lugger: a swimmer climbs aboard from ${TIERS[LUG].boardReach} m without fitting a platform (3.5 m on the other boats)`);
{ const G = RIG[LUG]; check(G.masts.length === 2 && G.masts.every((m) => m.lug && m.pole) && !G.cabin, 'pearl lugger: two unstayed pole masts, a lug sail on each');
  const flaps = [1, -1].map(() => ({ up: 1.2, pivot: { rotation: { z: 1.2 } } }));
  let k = 0; for (let n = 0; n < 200; n++) k = stepFlaps(flaps, 1 / 30, true);
  const down = flaps.every((f) => Math.abs(f.pivot.rotation.z) < 1e-6) && Math.abs(k - 1) < 1e-6;
  for (let n = 0; n < 200; n++) k = stepFlaps(flaps, 1 / 30, false);
  check(down && flaps.every((f) => Math.abs(f.pivot.rotation.z - 1.2) < 1e-6) && Math.abs(k) < 1e-6, `pearl lugger: her dive platforms go down flat at rest and fold up under way (${(1.2 / FLEET.flap.rate).toFixed(1)} s each way)`); }

// ── catamaran ──
// Her two rules on heel and pointing are against single hulls with fore-and-aft sails. The outrigger also stands on two hulls, and the
// fjord boat has a square sail, which points worse than any of them and heels little.
const single = old.concat(LUG).filter((t) => !['outrigger', 'fjordboat'].includes(TIERS[t].id));
check(single.length === old.length - 1, 'the outrigger and the fjord boat are in the fleet');
check(bestAt(CAT) >= 90 && bestAt(CAT) <= 120, `catamaran: fastest at TWA ${bestAt(CAT)} (${best(CAT).toFixed(1)} kn), on a reach`);
check(old.concat(LUG).every((t) => best(CAT) > best(t) + 1), `catamaran: the fastest boat on a reach (${best(CAT).toFixed(1)} kn; the others at best ${Math.max(...old.concat(LUG).map(best)).toFixed(1)} kn)`);
check(heel[CAT] < 5 && single.every((t) => heel[CAT] < 0.5 * heel[t]), `catamaran: heels ${heel[CAT].toFixed(1)} deg close-hauled (the least of the others ${Math.min(...single.map((t) => heel[t])).toFixed(1)} deg): almost none`);
const her = old.concat(LUG).filter((t) => TIERS[t].lengthM < 12.1);   // (up to her own length: since the boats turn at the pace of their size, heel.js HELM_TABLE, the long keels of 13 m and more are slower)
check(her.length > 3 && her.every((t) => turn[CAT] > turn[t]), `catamaran: 180 degrees in ${turn[CAT].toFixed(1)} s, the slowest to turn of the boats up to her length (the others at most ${Math.max(...her.map((t) => turn[t])).toFixed(1)} s)`);
check(single.every((t) => P[CAT][0] / best(CAT) < P[t][0] / best(t)), `catamaran: at TWA 45 she makes ${(100 * P[CAT][0] / best(CAT)).toFixed(0)} % of her best speed, the lowest (the others at least ${(100 * Math.min(...single.map((t) => P[t][0] / best(t)))).toFixed(0)} %)`);
check(P[CAT][5] < 0.7 * best(CAT), `catamaran: ${P[CAT][5].toFixed(1)} kn dead before the wind, ${(100 * P[CAT][5] / best(CAT)).toFixed(0)} % of her reaching speed`);
{ // beating at TWA 55 in 11 m/s of wind: a calm sea against a big one
  const loss = (t) => { const a = speedAt(t, 55, 11, 0.15), b = speedAt(t, 55, 11, 1.6); return { a, b, k: 1 - b / a }; };
  const c = loss(CAT), s = loss(6), r = { a: speedAt(CAT, 100, 11, 0.15), b: speedAt(CAT, 100, 11, 1.6) };
  check(c.k > s.k + 0.05 && c.k > 0.08, `catamaran: beating into a big sea she loses ${(100 * c.k).toFixed(0)} % of her speed (${c.a.toFixed(1)} to ${c.b.toFixed(1)} kn); the fishing smack loses ${(100 * s.k).toFixed(0)} % (${s.a.toFixed(1)} to ${s.b.toFixed(1)} kn)`);
  check(1 - r.b / r.a < c.k, `catamaran: on a reach in the same sea she loses ${(100 * (1 - r.b / r.a)).toFixed(0)} % (${r.a.toFixed(1)} to ${r.b.toFixed(1)} kn), less than beating`); }
check(ground[CAT] && Math.abs(ground[CAT].depth - 0.15) < 0.06, `catamaran: grounds in ${ground[CAT].depth.toFixed(2)} m of water`);
{ // a bar that only her starboard hull (or only her port hull) passes over: deep under her centreline
  const off = FLEET.cat.off;
  for (const sd of [1, -1]) { const bar = (x, z) => (z > 30 && Math.abs(x - sd * off) < 0.6 ? -0.2 : -6), r = groundDepth(CAT, bar), s = groundDepth(6, bar);
    check(r && r.z + RIG[CAT].bow - 0.2 < 30.2 && !s, `catamaran: a bar under her ${sd > 0 ? 'one' : 'other'} hull alone stops her (her stem at z ${r ? (r.z + RIG[CAT].bow - 0.2).toFixed(2) : '?'}, the bar from 30); the smack, on the same line, passes it`); } }
{ const S = make(CAT, 7), T = S.boat.tune, G = RIG[CAT], pr = catProfile(G, 16);
  check(T.twin === FLEET.cat.off && T.twinProfile && T.twinProfile.data.length > 0, `catamaran: the sea is cut away under two hulls ${(2 * T.twin).toFixed(1)} m apart, each with its own wake`);
  let hb = 0; for (let i = 0; i < 16; i++) hb = Math.max(hb, pr.data[i * 4]);   // (four numbers a station: half breadth, sheer, keel, turn of the bilge)
  check(pr.z1 - pr.z0 > 11 && hb < 0.75 && hb < FLEET.cat.off / 3, `catamaran: each hull ${(pr.z1 - pr.z0).toFixed(1)} m long and at most ${(2 * hb).toFixed(2)} m wide, ${(2 * (FLEET.cat.off - hb)).toFixed(2)} m of open water between them`);
  applyTune(S.boat, 2, {}); check(T.twin === 0 && T.punch === 1 && T.anchorK === 1, 'changing to another boat puts the sea back to one hull, the plain head sea and the plain anchor');
  check(G.cat && G.masts.length === 1 && !G.gaff && 2 * (FLEET.cat.off + Math.max(...FLEET.cat.hullB)) > 5.5, `catamaran: one Bermudan mast, ${(2 * (FLEET.cat.off + Math.max(...FLEET.cat.hullB))).toFixed(2)} m across her two hulls`); }
{ // her smoker stands in the lee of her house, against its side, not out on her open side deck (galley.js deckPlan)
  const { deckPlan } = await import('../../galley.js'), G = RIG[CAT], h = G.houses[0];
  const geo = { sheer: () => FLEET.cat.deck + G.bul, beam: () => FLEET.cat.off + 0.6, half: () => FLEET.cat.off + 0.6, bul: G.bul };   // (her deck is flat, side to side)
  const sm = deckPlan(CAT, geo).smoker, inX = sm.x - sm.w / 2;
  check(inX > h.w && inX < h.w + 0.12 && sm.z - sm.d / 2 - 0.15 > h.z0 && sm.z + sm.d / 2 < h.z1 && h.ports.every((z) => Math.abs(z - sm.z) > sm.d / 2 + 0.12),
    `catamaran: her smoker stands against her house's side (its inner face ${(inX - h.w).toFixed(2)} m off it), between ${h.ports[0]} and ${h.ports[1]} m, clear of the ports, with its firebox inside the house's length`); }

console.log(fails ? `${fails} check(s) failed` : 'all fleet checks pass');
process.exit(fails ? 1 : 0);
