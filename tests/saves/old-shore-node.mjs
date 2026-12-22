// Boats saved off the far shores as they were, before their coasts grew new rock: on Continue each is afloat in clear water close by. No browser:
//   node --import ./tests/zone/on-index.mjs tests/saves/old-shore-node.mjs
// fixtures/old-shore.json holds places of the old Longfjord, Skerries, Ringwater and Shearwater, in their packages' own metres, with the old depth:
//   rock   every one of a 15 m grid within 150 m of the old waterline that was water and is now dry or too shallow to float a boat
//   off    a spread of all the water 40 to 145 m off the old waterline
// Each is made a version 3 save, brought to version 4 (save-migrate.js), and put back as index.html placeWorld does it: the boat first, in the one
// sea's metres and on the ground as it is now, then resumePlace. Under way and at anchor, at the helm, on deck and below.
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c || !w ? '' : '  ' + w}`); };
const THREE = await import('three'), { rig } = await import('../voyage/make-polars.mjs'); await rig(0, 0.1, 90);   // (the DOM stand-ins the boat needs)
const { W } = await import('../layout/world-node.mjs'), SP = await import('../../save-place.js'), { migrateSave } = await import('../../save-migrate.js'), { createGameState } = await import('../../state.js');
const { TIERS, tierOf, applyTune } = await import('../../shipyard.js'), { RIG } = await import('../../ship.js'), { createOcean, createBoat } = await import('../../ocean.js'), { SHARED } = await import('../../shared.js');
const { createCrew, setDeck } = await import('../../crew.js'), CAB = await import('../../cabins.js');
const old = JSON.parse(readFileSync(new URL('./fixtures/old-shore.json', import.meta.url), 'utf8')), base = createGameState().g, OLD = { coral: { ix: -22, iz: 19 }, north: { ix: 4, iz: -32 } };
const v3 = (region, x, z, o = {}) => ({ version: 3, world: { boat: { x, z, heading: o.h || 0, anchor: o.anchor ? 1 : 0, reef: 0 }, player: { mode: 'helm', x, z, ...o.player }, region, origin: OLD[region] } });
const hullOf = (t) => { const T = TIERS[t]; return { bow: T.bow, stern: T.stern, draught: T.draught, ground: T.tune?.ground ?? 0.8 }; };   // (as index.html placeWorld)
/** Least water under her along the keel, and the least within 12 m of her middle. */
const water = (b, H) => { let k = 99, r = 99; const fx = Math.sin(b.heading), fz = Math.cos(b.heading); for (let o = -H.stern; o <= H.bow; o += 0.5) k = Math.min(k, -W.groundAt(b.position.x + fx * o, b.position.z + fz * o)); for (let q = 0; q < 16; q++) r = Math.min(r, -W.groundAt(b.position.x + Math.sin(q * 0.3927) * 12, b.position.z + Math.cos(q * 0.3927) * 12)); return { k, r }; };
/** placeWorld's order on a boat: position, heading, rig, then resumePlace. */
function put(w, t, boat, who = {}) {
  boat.position.set(w.boat.x, 0, w.boat.z); boat.heading = w.boat.heading; boat.restoreRig({ reef: w.boat.reef, anchor: w.boat.anchor });
  const x = boat.position.x, z = boat.position.z, how = SP.resumePlace(w.player, { player: who.player || {}, boat, crew: who.crew, cabins: who.cabins, world: W, hull: w.boat.moved ? hullOf(t) : null });
  return { how, d: Math.hypot(boat.position.x - x, boat.position.z - z) };
}
const plain = () => ({ position: new THREE.Vector3(), heading: 0, anchored: false, restoreRig(r) { if (r.anchor != null) this.anchored = !!r.anchor; } });
const BQ = tierOf('barque'), tiers = [0, 3, BQ, tierOf('dinghy')];
for (const id of Object.keys(old)) {
  const rg = id.split('-')[0]; let n = 0, moved = 0, far = 0, stuck = [], shy = [], idle = 0, wrong = 0, which = '';
  for (const kind of ['rock', 'off']) for (const [i, [x, z]] of old[id][kind].entries()) for (const t of tiers) for (const anchor of [0, 1]) {
    const w = migrateSave(v3(rg, x, z, { anchor, h: i * 0.7 }), base).world, b = plain(), H = hullOf(t), r = put(w, t, b), q = water(b, H); n++;
    if (r.how !== 'helm') wrong++;
    if (q.k < H.ground) stuck.push([id, x, z, TIERS[t].id, anchor, +q.k.toFixed(1)].join(' '));
    if (r.d > 0) { moved++; if (r.d > far) { far = r.d; which = `(${TIERS[t].id} at ${x}, ${z})`; } if (q.k < H.draught + 0.4 || q.r < 3 || anchor && !b.anchored) shy.push([id, x, z, TIERS[t].id, anchor, +q.k.toFixed(1), +q.r.toFixed(1)].join(' ')); } else idle++;
  }
  ok(`${id}: ${n} loads (${old[id].rock.length} places now rock or shoal, ${old[id].off.length} others 40 to 145 m off): every boat floats`, !stuck.length && !wrong, `${stuck.length}: ${stuck.slice(0, 6).join('; ')}`);
  ok(`${id}: ${moved} were moved, ${far.toFixed(0)} m at most ${which}, each into clear water for her whole length; ${idle} stayed exactly where they were`, !shy.length && far <= 260, shy.slice(0, 6).join('; '));
}
// the game's own boats on the sea: a minute and a half at anchor and half a minute under way with no hand on the helm, never touching
{
  const L = old['north-longfjord'].rock, pick = [0, 1, 2, 3, 4, 5].map((i) => L[Math.floor(i * L.length / 6)]);
  for (const [i, [x, z, h]] of pick.entries()) { const t = i % 2 ? BQ : 0, anchor = i % 3 === 2 ? 0 : 1, scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, W); applyTune(boat, t, {});
    const w = migrateSave(v3('north', x, z, { anchor, h: i }), base).world, g0 = W.groundAt(w.boat.x, w.boat.z), r = put(w, t, boat), H = hullOf(t); let least = 99;
    for (let k = 0; k < 30 * (anchor ? 90 : 30); k++) { SHARED.time.value = k / 30; ocean.update(k / 30, boat.position); boat.update(1 / 30, k / 30, null); if (k % 15 === 0) least = Math.min(least, water(boat, H).k); }
    ok(`Longfjord, the ${TIERS[t].id} saved over ${-h} m (${g0.toFixed(1)} m now), ${anchor ? 'at anchor' : 'under way'}: moved ${r.d.toFixed(0)} m; never less than ${least.toFixed(1)} m under her afterwards`, least > H.ground && boat.anchored === !!anchor); }
}
// on her deck and below, the barque on the new rock: the boat is moved first, so the player is aboard her where she now lies
{
  const scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, W); applyTune(boat, BQ, {}); setDeck(RIG[BQ].deck);
  const P = { mode: 'helm', position: new THREE.Vector3(), velocity: new THREE.Vector3(), facing: 0, breath: 1, seat: { x: 0, z: -2.15 }, prompt: '', near: {}, indoors: false, model: null, debug: { st: { boardAt: { x: 0, z: 0 } } }, captain: null, say() {}, board() {},
    setMode(m, o = {}) { P.mode = m; if (m === 'helm') P.position.copy(boat.position); else if (o.x != null) P.position.set(o.x, o.y ?? 0, o.z); if (o.facing != null) P.facing = o.facing; } };
  const crew = createCrew({ boat, player: P }), cabins = CAB.createCabins({ scene, boat, player: P, crew, cam: { reset() {} }, yard: { shown: { tier: BQ, up: {} } }, state: { g: { hold: [] } }, camera: new THREE.PerspectiveCamera() });
  const room = CAB.buildInterior(BQ, {}).plan.walk.zones[2], hold = { lx: (room.x0 + room.x1) / 2, lz: (room.z0 + room.z1) / 2 }, L = old['north-longfjord'].rock;
  for (const f of [0, 0.35, 0.7]) for (const below of [0, 1]) for (const anchor of [0, 1]) {
    const [x, z] = L[Math.floor(f * L.length)], spot = below ? { ...hold, below: 1 } : { lx: 1.4, lz: RIG[BQ].deck.zmin + 1.2 }; cabins.debug.my.below = false; P.indoors = false; P.setMode('helm');
    const w = migrateSave(v3('north', x, z, { anchor, h: 1, player: { mode: 'deck', lf: 0.4, facing: 1.4, ...spot } }), base).world;
    boat.group.rotation.set(0, 1, 0); const r = put(w, BQ, boat, { player: P, crew, cabins }), q = water(boat, hullOf(BQ)), d = Math.hypot(P.position.x - boat.position.x, P.position.z - boat.position.z);
    ok(`${below ? 'below' : 'on her poop'}, ${anchor ? 'at anchor' : 'under way'}, at old (${x}, ${z}): ${r.how}, aboard her ${r.d.toFixed(0)} m off, ${q.k.toFixed(1)} m under her`, r.how === (below ? 'below' : 'deck') && P.mode === 'crew' && cabins.below === !!below && q.k > hullOf(BQ).draught && d < 40, `${JSON.stringify({ r, q, d, mode: P.mode })}`);
  }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
