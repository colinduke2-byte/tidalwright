// The expedition ketch (ketch.js) against docs/BOATS.md and her brief, headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/ketch.mjs
// Numbers: 15 m, 32,000 coins, crew 4, slots 5/3/4/4/5, appended to every tier table (her tier is
// tierOf('ketch'), never a number). Handling (ocean.js with shipyard.js applyTune, as tests/yard/polars.mjs drives it): the
// best in a gale (the latest into heavy weather, the least heel in a blow), good all round and not the fastest at anything.
// The lab: near her, the scientist's requests need one star fewer and research pays half as much again; away from her, as
// before. The stores: the biggest survival cask, a cheaper hired skipper, half the weather delay, sleep through more.
// The model: two gaff masts, the mizzen shorter and aft of the main, forward of the rudder post; staysail and jib; her own
// gear (dorades, casks, stem band; her tender is the ship's boat); her saloon with the lab bench; every deck look built; saves and the co-op string.
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { RIG, refitBoatModel, STERN_Z } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const { TIERS, SLOTS, tierOf, applyTune, createSailPlan, partFits, UP_KEYS } = Y;
const { KETCH, KETCH_NOW, labNow, labStars, labFee, storesOf, labText } = await import('../../ketch.js');
const { ROW_TIERS } = await import('../../rowing.js');
const { BOATS } = await import('../../mangroves.js');
const { LIVE_SLOTS } = await import('../../galley.js');
const { SURVIVAL, litresFor } = await import('../../modes.js');
const { skipperQuote, skipperRateText, TRAVEL, routeKey, PLACES } = await import('../../travel.js');
const CAB = await import('../../cabins.js');
const DL = await import('../../boatlooks.js');

let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
const K = tierOf('ketch'), T = TIERS[K], G = RIG[K], CLASSIC = tierOf('classic');
// the square-rigged ships that came after her (brig.js, barque.js) are bigger, dearer, stiffer and carry more water by design: her claims are among the rest
const SHIP = new Set(['brig', 'barque']), yachtIx = (i) => !SHIP.has(TIERS[i].id);

// ── her numbers, appended to every table ──
check(K > 0 && T.name === 'Expedition ketch' && T.lengthM === 15 && T.price === 32000 && T.crew === 4, `she is in the fleet: ${T.name}, ${T.lengthM} m, ${T.price} coins, crew ${T.crew}`);
check(TIERS.every((t, i) => i === K || !yachtIx(i) || t.id === 'classic' || t.price < T.price) && TIERS.find((t) => t.id === 'classic').price > T.price, `the second most expensive boat after the three-master, the square-riggers aside (the next: ${Math.max(...TIERS.filter((t, i) => i !== K && yachtIx(i) && t.id !== 'classic').map((t) => t.price))})`);
check(SLOTS[K].join('/') === '5/3/4/4/5', `slots ${SLOTS[K].join('/')} as docs/BOATS.md`);
check(G && G.ketch && G.tier === K && G.L === 15, 'her lines and rig are RIG[tierOf(\'ketch\')]');
check(ROW_TIERS[K] && ROW_TIERS[K].name === 'sweeps' && ROW_TIERS[K].hull === T.tune.hull && ROW_TIERS[K].acc === T.tune.acc && ROW_TIERS[K].turn === T.tune.turn, `sweeps for the canals: ${ROW_TIERS[K].pairs} pairs at z ${ROW_TIERS[K].z.join(', ')}`);
check(BOATS.length === TIERS.length && BOATS[K].name === 'expedition ketch' && Math.abs(BOATS[K].beam - T.beam) < 0.02, `mangrove canals: beam ${BOATS[K].beam} m (the shipyard's ${T.beam}), needs ${BOATS[K].room} m between the roots`);
check(TIERS.every((t, i) => !partFits(i, 'livewell') || LIVE_SLOTS[i] > 0) && LIVE_SLOTS[K] > 0,   // (the outrigger and the fjord boat take no livewell)
   `her livewell holds ${LIVE_SLOTS[K]} live fish`);
check(T.mastH > 15 && T.draught >= 2 && T.loa > T.lengthM, `size: mast ${T.mastH} m, draught ${T.draught} m, ${T.loa} m overall`);
check(/lab/.test(T.text) && /one star/.test(T.text) && /50%/.test(T.text) && /200 litre/.test(T.text) && /25% cheaper/.test(T.text) && /tender/.test(T.text) && /gale/.test(T.text),
  'her shipyard text says what the lab, the stores, the tender and her gale handling do');

// ── handling ──
const { SHARED } = await import('../../shared.js');
const h = 1 / 30, wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
function make(tier, wind, wave = 0.3) {   // as tests/fleet/check.mjs drives a boat
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windSpeed: wind, wave });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  applyTune(boat, tier, {});
  const plan = createSailPlan(boat, tier);
  boat.autoTrim = true;
  let t = 0;
  const step = (rudder) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder, trim: 0, crewed: true }); };
  const hold = (twa, secs, rec) => { for (let n = 0; n < secs / h; n++) { const e = wrapPi(boat.twa - twa); step(Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate))); if (rec) rec(t); } };
  return { boat, ocean, hold };
}
function closeHauled(tier, wind) {   // steady heel (deg) and how far into heavy weather she is (boat.gale), close-hauled
  const S = make(tier, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 0.9; S.hold(0.9, 60);
  let m = 0, n = 0; S.hold(0.9, 30, () => { m += Math.abs(S.boat.heel); n++; });
  return { heel: m / n * 180 / Math.PI, gale: S.boat.gale };
}
const gales = TIERS.map((t) => t.tune.gale ?? 0);
check(gales.every((g, i) => i === K || !yachtIx(i) || g < gales[K]), `the best in a gale, the square-riggers aside: heavy weather starts ${gales[K]} m/s later for her than for the sloop (the three-master ${gales[CLASSIC]})`);
{ const k = closeHauled(K, 17), c = closeHauled(CLASSIC, 17);
  check(k.gale < c.gale && k.heel < c.heel, `close-hauled in 17 m/s she is less far into heavy weather than the three-master (${k.gale.toFixed(2)} against ${c.gale.toFixed(2)}) and heels less (${k.heel.toFixed(1)} against ${c.heel.toFixed(1)} deg)`); }
const S = TIERS.map((t) => t.stats);
check(S.some((s, i) => i !== K && s.speed > S[K].speed), `not the fastest: ${S[K].speed} kn at best (the catamaran ${S[tierOf('catamaran')].speed}, the three-master ${S[CLASSIC].speed})`);
check(S.some((s, i) => i !== K && s.turn < S[K].turn) && S[K].turn < S[CLASSIC].turn, `handy for her size: 180 degrees in ${S[K].turn} s (the three-master ${S[CLASSIC].turn} s)`);
check(S[K].speed >= S[tierOf('schooner')].speed, `good all round: as fast as the schooner (${S[tierOf('schooner')].speed} kn) or faster`);
check(!T.boardReach && !T.tune.ground, 'a deep keelboat: no shallow-water or swimmer tricks');

// ── the rig ──
{ const [miz, main] = G.masts;
  check(G.gaff && G.masts.length === 2 && miz.name === 'Mizzen' && main.name === 'Mainsail', 'two gaff masts: the mizzen and the main');
  check(miz.z < main.z && miz.h < main.h * 0.75 && miz.area < main.area * 0.6, `the mizzen is aft of the main and smaller (truck ${miz.top.toFixed(1)} m against ${main.top.toFixed(1)} m)`);
  check(miz.z > STERN_Z + 3 && miz.z > G.houses[0].z1, 'the mizzen stands forward of the rudder post and the wheelhouse (a ketch, not a yawl)');
  check(G.heads.join(',') === 'Staysail,Jib' && G.sprit > 0, `staysail and jib on a ${G.sprit} m bowsprit`);
  const C = RIG[CLASSIC].lines, lift = (L) => L.K[1] - Math.min(...L.K);   // how far her run aft rises above her deepest keel
  check(G.lines.K[0] > -0.15 && lift(G.lines) > lift(C) + 0.2, `a counter stern: her keel line rises aft to the water at her transom (${G.lines.K[0].toFixed(2)} m), her run ${lift(G.lines).toFixed(2)} m above her deepest keel (the three-master's ${lift(C).toFixed(2)} m)`); }

// ── the lab ──
KETCH_NOW.near = () => false;
check(labNow() === null && labStars(3, labNow()) === 3 && labFee(80, labNow()) === 80, 'away from her: the requests and the fees are as before');
KETCH_NOW.near = (m) => m === KETCH.lab.near;
const lab = labNow();
check(lab && labStars(3, lab) === 2 && labStars(2, lab) === 1 && labStars(1, lab) === 1, 'near her: a request needs one star fewer (never fewer than one)');
check(lab && labFee(80, lab) === 120 && labFee(14, lab) === 21, 'near her: research pays half as much again');
check(/one star fewer/.test(labText()) && labText().includes(`${KETCH.lab.near} metres`), 'E at the bench says what it does');
KETCH_NOW.near = () => false;

// ── the stores ──
check(litresFor('ketch') === 200 && Object.entries(SURVIVAL.caskLitres).every(([id, l]) => id === 'ketch' || SHIP.has(id) || l < 200), `the biggest water cask in survival, the square-riggers aside (${litresFor('ketch')} litres; the three-master ${litresFor('classic')})`);
check(storesOf(T) === KETCH.stores && storesOf(TIERS[CLASSIC]) === null, 'her stores are hers alone');
{ const [a, b] = [PLACES[0], PLACES[1]], routes = { [routeKey(a.id, b.id)]: { km: 6, sec: 1800, n: 2 } }, storm = () => TRAVEL.skipper.storm + 0.1;
  const plain = skipperQuote({ routes, from: a.id, to: b.id, money: 1e6, weatherAt: (x, z, t) => (t > 0 ? storm() : 0), now: 0 });
  const hers = skipperQuote({ routes, from: a.id, to: b.id, money: 1e6, weatherAt: (x, z, t) => (t > 0 ? storm() : 0), now: 0, stores: storesOf(T) });
  check(/20 coins a kilometre\./.test(skipperRateText(null)) && /15 coins a kilometre, instead of the usual 20/.test(skipperRateText(storesOf(T))), `the skipper text names her own rate: "${skipperRateText(storesOf(T))}"`);
  check(plain.ok && hers.ok && hers.fee === Math.round(plain.fee * 0.75), `a hired skipper costs a quarter less on her (${hers.fee} coins against ${plain.fee})`);
  check(hers.delay > 0 && Math.abs(hers.delay - plain.delay / 2) < 1e-6, `bad weather on the way holds her up half as long (${Math.round(hers.delay)} s against ${Math.round(plain.delay)} s)`); }
check(KETCH.stores.sleepStorm > TRAVEL.sleep.storm, `asleep aboard, a blow wakes you only above ${KETCH.stores.sleepStorm} (the other boats ${TRAVEL.sleep.storm})`);

// ── the model ──
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model, full = {}; for (const k of UP_KEYS) if (partFits(K, k)) full[k] = Y.UPGRADES[k].levels.length;
refitBoatModel(model, ocean.look, { tier: K, up: full, look: { figure: 1 } });
const names = new Set(); model.root.traverse((o) => { if (o.isMesh && o.userData.parts) for (const [n] of o.userData.parts) names.add(n); });
const finite = (m) => { const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
let meshes = 0, bad = 0; model.root.traverse((o) => { if (o.isMesh) { meshes++; if (!finite(o)) bad++; } });
check(['ketchdorades', 'ketchcasks', 'ketchstemband'].every((n) => names.has(n)), 'her own gear is built: dorades, water casks, the stem band');
check(!!model.root.getObjectByName('ship-boat') && !names.has('ketchtender'), 'her tender is the ship\'s boat on its chocks (tests/fleet/ketch-tender.mjs), not a drawn shape of her own');
check(meshes > 10 && !bad, `built with every part (${meshes} meshes, none with a bad number)`);
check(UP_KEYS.every((k) => partFits(K, k)), 'every part fits her');
{ const sb = new THREE.Box3().setFromObject(model.root.getObjectByName('ship-boat'));
  check(G.boxes.some((b) => b.z0 <= sb.min.z) && G.boxes.some((b) => b.z1 >= sb.max.z), `the crew's boxes reach from end to end of her tender (z ${sb.min.z.toFixed(2)} to ${sb.max.z.toFixed(2)}; tests/fleet/ketch-tender.mjs walks round it)`); }

// ── below ──
{ const plain = CAB.buildInterior(K, {}), bunk = CAB.buildInterior(K, { bunk: 1, livewell: 1, icebox: 1 });
  const ids = bunk.plan.spots.map((s) => s.id), labSp = bunk.plan.spots.find((s) => s.id === 'lab');
  check(CAB.hasCabinFor(K) && !plain.plan.sit && plain.plan.room !== undefined, 'a standing saloon under her deckhouse');
  check(['up', 'bunk', 'chart', 'journal', 'stove', 'sink', 'tank', 'ice', 'lab'].every((k) => ids.includes(k)), `saloon, galley, berth and lab: ${ids.join(', ')}`);
  check(labSp && labSp.say() === labText() && labSp.z <= bunk.plan.walk.z1 + 1e-6 && bunk.group.children.some((m) => m.name === 'cabin-lab'), 'the lab bench is built and E there says what it does');
  const LAMPS = +(readFileSync(new URL('../../cabins.js', import.meta.url), 'utf8').match(/^const LAMPS = (\d+)/m) || [])[1];
  check(bunk.plan.lamps.length <= LAMPS, `lamps below: ${bunk.plan.lamps.length} (the cabin's limit is ${LAMPS})`); }

// ── deck looks and lights ──
{ const listeners = {}, state = { g: { money: 1e6, deck: null }, on(ev, f) { (listeners[ev] ||= []).push(f); }, emit() {}, save() {} };
  let rec = Y.cleanYard({ tier: K, owned: [0, K] });
  const yard = { get record() { return rec; }, get shown() { return rec; }, update() {} };
  refitBoatModel(model, ocean.look, Y.specOf(rec, 0));
  const looks = DL.createBoatLooks({ state, boat, yard });
  check(DL.DECK_KEYS.every((k) => DL.fits(K, k)) && DL.boatFactor(K) === 3, 'every deck look fits her, at the big boats\' price');
  state.g.deck = DL.cleanDeck({}); yard.update(0, 0);
  for (const variant of [{ deck: 1, rail: 1, fittings: 1, hatch: 1, awning: 1, covers: 1, lantern: 3, string: 1, glow: 1 }, { deck: 2, rail: 3, fittings: 2, hatch: 3, awning: 2, covers: 2, lantern: 1, string: 1, glow: 1 }]) {
    looks.giveAll(variant); yard.update(0, 0);
    const kids = looks.group.children, tri = looks.triangles();
    check(kids.every(finite) && tri < 12000 && JSON.stringify(looks.shown) === JSON.stringify(DL.fittedLook(variant, K)), `deck looks ${DL.encodeDeck(variant)}: built (${kids.map((m) => m.name).join(', ')}; ${tri} triangles)`);
  }
  looks.giveAll({}); yard.update(0, 0); }

// ── saves and co-op ──
{ const y = Y.cleanYard({ tier: K, owned: [0, K], up: { rudder: 1, rods: 1, lights: 1, bunk: 1 }, look: { hull: 2, sail: 3 }, paid: {}, name: 'Petrel' }), back = Y.decodeYard(Y.encodeYard(y, 2));
  check(y.tier === K && back && back.tier === K && back.up.bunk === 1 && back.name === 'Petrel' && back.cloth === 2, `her record comes back from a save and from the string sent to a guest ("${Y.encodeYard(y, 2)}")`); }

console.log(fails ? `${fails} check(s) FAILED` : 'all ketch checks pass');
process.exit(fails ? 1 : 0);
