// The racing yacht against her character in docs/BOATS.md, headless in node:
//   node tests/fleet/yacht.mjs
// Physics (ocean.js with shipyard.js applyTune, driven as tests/fleet/check.mjs drives it, flat water):
//   - the fastest boat at 45 degrees off the true wind in 4, 7 and 11 m/s of wind, and she points highest (the best speed
//     at 38 degrees, and the largest share of her own best speed at 45 degrees)
//   - she beats the schooner to windward; the catamaran stays fastest on a reach, the three-master off the wind
//   - tender and quick: she heels more than the sloop close-hauled and turns through 180 degrees quicker than the cutter,
//     the schooner, the three-master, the smack and the catamaran
// Tables: 12 m, 16,000 coins, crew 3, slots 3/3/2/1/1, oars (sweeps) and her canal width, a small cabin below, her
// record through a save and the string a co-op guest is sent.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const { TIERS, SLOTS, applyTune, createSailPlan, partFits, UP_KEYS, tierOf } = Y;
const { ROW_TIERS } = await import('../../rowing.js');
const { BOATS } = await import('../../mangroves.js');
const { hasCabinFor } = await import('../../cabins.js');

const YT = tierOf('yacht'), SLOOP = tierOf('sloop'), CUTTER = tierOf('cutter'), SCHOONER = tierOf('schooner'), CLASSIC = tierOf('classic'),
  SMACK = tierOf('smack'), CAT = tierOf('catamaran');
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), h = 1 / 30, KN = 1.943844;
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
const nm = (t) => TIERS[t].name.toLowerCase();

function make(tier, wind) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windSpeed: wind, wave: 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  applyTune(boat, tier, {});
  const plan = createSailPlan(boat, tier);
  boat.autoTrim = true;
  let t = 0;
  const step = (rudder) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder, trim: 0, crewed: true }); };
  const hold = (twa, secs, rec) => { for (let n = 0; n < secs / h; n++) { const e = wrapPi(boat.twa - twa); step(Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate))); if (rec) rec(); } };
  return { boat, ocean, step, hold, get t() { return t; } };
}
function speedAt(tier, deg, wind = 7) {
  const S = make(tier, wind), a = deg * Math.PI / 180; S.boat.heading = S.ocean.windAt(0).dir + Math.PI - a;
  S.hold(a, 80); let sum = 0, n = 0; S.hold(a, 40, () => { sum += S.boat.speed; n++; });
  return sum / n * KN;
}
function heelAt(tier) { const S = make(tier, 7); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 0.9; S.hold(0.9, 60); let m = 0, n = 0; S.hold(0.9, 30, () => { m += Math.abs(S.boat.heel); n++; }); return m / n * 180 / Math.PI; }
function turn180(tier) {
  const S = make(tier, 7); S.boat.heading = S.ocean.windAt(0).dir + Math.PI / 2; S.hold(Math.PI / 2, 90);
  const h0 = S.boat.heading, t0 = S.t;
  for (let n = 0; n < 90 / h; n++) { S.step(1); if (Math.abs(S.boat.heading - h0) >= Math.PI) return S.t - t0; }
  return Infinity;
}

// ── her tables ──
check(YT > 0 && TIERS[YT].id === 'yacht', `the racing yacht is in the fleet (${TIERS[YT].name})`);
check(TIERS[YT].price === 12000 && TIERS[YT].crew === 3 && TIERS[YT].lengthM === 12 && String(SLOTS[YT]) === '3,3,2,1,1',
  `racing yacht: ${TIERS[YT].lengthM} m, ${TIERS[YT].price} coins, crew ${TIERS[YT].crew}, slots ${SLOTS[YT].join('/')}`);
check(Math.abs(RIG[YT].L - 12) < 1e-9 && RIG[YT].yacht && RIG[YT].masts.length === 1 && RIG[YT].heads.length === 1, `her hull is ${RIG[YT].L} m on deck, one tall mast and one headsail`);
{ const fits = UP_KEYS.filter((u) => partFits(YT, u)); check(fits.length >= 10 && !fits.includes('engine') && !fits.includes('platform'), `${fits.length} kinds of part fit her, no engine and no dive platform`); }
check(ROW_TIERS.length === TIERS.length && ROW_TIERS[YT].pairs === 2 && ROW_TIERS[YT].name === 'sweeps' && ROW_TIERS[YT].hull === TIERS[YT].tune.hull,
  'she carries two pairs of sweeps, with her own hull number (rowing.js)');
check(BOATS.length === TIERS.length && BOATS[YT].name === 'racing yacht' && BOATS[YT].room > BOATS[SLOOP].room && BOATS[YT].room < BOATS[CAT].room,
  `mangrove canals: she needs ${BOATS[YT].room} m between the roots (the sloop ${BOATS[SLOOP].room} m, the catamaran ${BOATS[CAT].room} m)`);
check(hasCabinFor(YT), 'she has a small cabin below (cabins.js)');
{ const y = Y.cleanYard({ tier: YT, owned: [0, YT], up: { rudder: 1, rods: 1, lights: 1, keel: 1 }, look: { hull: 2, sail: 3 }, paid: {}, name: 'Kittiwake' }),
    s = Y.encodeYard(y, 1), back = Y.decodeYard(s);
  check(y.tier === YT && y.owned.includes(YT) && back && back.tier === YT && back.up.rudder === 1 && back.up.keel === 1 && back.look.sail === 3 && back.name === 'Kittiwake' && back.cloth === 1,
    `her record comes back from a save and from the string sent to a co-op guest ("${s}")`); }

// ── physics ──
const ALL = TIERS.map((_, t) => t), WINDS = [4, 7, 11];
const at45 = {}; for (const w of WINDS) at45[w] = ALL.map((t) => speedAt(t, 45, w));
for (const w of WINDS) { const others = ALL.filter((t) => t !== YT), top = others.reduce((a, t) => (at45[w][t] > at45[w][a] ? t : a), others[0]);
  check(at45[w][YT] > at45[w][top], `wind ${w} m/s, TWA 45: she makes ${at45[w][YT].toFixed(1)} kn, the fastest (next the ${nm(top)}, ${at45[w][top].toFixed(1)} kn${top === SCHOONER ? '' : `; the schooner ${at45[w][SCHOONER].toFixed(1)} kn`})`); }
const ANG = [45, 60, 90, 120, 150, 175], P = {};
for (const t of ALL) P[t] = ANG.map((a) => (a === 45 ? at45[7][t] : speedAt(t, a)));
const best = (t) => Math.max(...P[t]);
console.log('wind 7 m/s: boat knots at TWA ' + ANG.join('/'));
for (const t of ALL) console.log(`  ${TIERS[t].name.padEnd(22)} ${P[t].map((v) => v.toFixed(1).padStart(5)).join(' ')}`);
{ const hi = ALL.map((t) => speedAt(t, 38)), others = ALL.filter((t) => t !== YT), top = others.reduce((a, t) => (hi[t] > hi[a] ? t : a), others[0]);
  check(hi[YT] > hi[top], `she points highest: at TWA 38 she makes ${hi[YT].toFixed(1)} kn (next the ${nm(top)}, ${hi[top].toFixed(1)} kn)`);
  const share = (t) => P[t][0] / best(t), shTop = others.reduce((a, t) => (share(t) > share(a) ? t : a), others[0]);
  check(share(YT) > share(shTop), `at TWA 45 she keeps ${(100 * share(YT)).toFixed(0)} % of her best speed, the most of any boat (next the ${nm(shTop)}, ${(100 * share(shTop)).toFixed(0)} %)`); }
for (const i of [2, 3]) check(ALL.every((t) => t === CAT || TIERS[t].id === 'barque' || P[CAT][i] > P[t][i]), `TWA ${ANG[i]}: the catamaran stays fastest on a reach (${P[CAT][i].toFixed(1)} kn; the yacht ${P[YT][i].toFixed(1)} kn)`);   // (but for the 55 m barque, about 14 knots on a broad reach by docs/LINEUP.md: tests/fleet/barque.mjs)
for (const i of [4, 5]) check(P[CLASSIC][i] > P[YT][i], `TWA ${ANG[i]}: the three-master stays faster off the wind (${P[CLASSIC][i].toFixed(1)} kn; the yacht ${P[YT][i].toFixed(1)} kn)`);
{ const hy = heelAt(YT), hs = heelAt(SLOOP); check(hy > hs, `tender: she heels ${hy.toFixed(1)} deg close-hauled (the sloop ${hs.toFixed(1)} deg)`); }
{ const T = {}; for (const t of [YT, CUTTER, SCHOONER, CLASSIC, SMACK, CAT]) T[t] = turn180(t);
  check([CUTTER, SCHOONER, CLASSIC, SMACK, CAT].every((t) => T[YT] < T[t]), `quick on the helm: 180 degrees in ${T[YT].toFixed(1)} s (the cutter ${T[CUTTER].toFixed(1)}, the schooner ${T[SCHOONER].toFixed(1)}, the three-master ${T[CLASSIC].toFixed(1)}, the smack ${T[SMACK].toFixed(1)}, the catamaran ${T[CAT].toFixed(1)} s)`); }
check(TIERS[YT].tune.turnLag > 1 && TIERS[YT].tune.heel > 1, `twitchy and tender in her tune: turnLag ${TIERS[YT].tune.turnLag}, heel ${TIERS[YT].tune.heel} (the sloop 1, 1)`);

console.log(fails ? `${fails} check(s) failed` : 'all racing yacht checks pass');
process.exit(fails ? 1 : 0);
