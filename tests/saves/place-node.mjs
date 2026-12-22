// Where a save puts the player back (Phase 14, save-place.js). Node only, about a minute:
//   node --import ./tests/zone/on-index.mjs tests/saves/place-node.mjs
// 1. The record: writePlace for each place (the helm, on foot, on a pier, on deck, below, swimming, diving), kept by a real state.js
//    save and load; cleanPlace reads every older record (mode 'walk' or 'helm', no y) as before, and rubbish as nothing.
// 2. On her deck: the real crew.js on a real boat. A save on the sloop's foredeck, and on the barque's poop and in her waist,
//    resumes standing at the same spot of her deck (boat space within 1 mm) facing the same way from her bow, wherever the save put
//    her and however she heads, never at the helm.
// 3. Below: the real cabins.js on the barque. A save in her saloon, her hold and her half deck resumes below in the same room at
//    the same spot (cabins.restoreBelow: no ladder, no fade), and walking on from there stays in that room; a save below aboard a
//    boat with no cabin now stands on her deck; the sloop's cuddy sits on the berth.
// 4. In the water, on the game's own ground: a swimmer resumes swimming at the same place, a diver at the same place and depth
//    with the breath as saved; a dive record deeper than the bottom now is lifted off it; water gone (land now) is the walk rule.
//    In the north a dive on the Kenwyn resumes under water over her, and an older save there (written as 'walk', no depth) still
//    resumes at the helm of the boat anchored above, as docs/PLAYER-GUIDE.md said before.
// 5. Piers, jetties and quays on a fresh world, before anything there is built: Palm Ring's jetty at home, Gullhaven's quay (the
//    town not built, no layout yet), Ravenhithe's quay in the north and the village jetty in the far coral chain. Before the load
//    there is nothing to stand on over the water there; a save made on it resumes standing on it at its height.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const t0 = performance.now();
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };

const THREE = await import('three');
const { rig } = await import('../voyage/make-polars.mjs');
const BR = await rig(0, 0.1, 90);   // a real boat (ocean.js createBoat), built before the DOM stand-ins
const boat = BR.boat;
const { W } = await import('../layout/world-node.mjs');
const SP = await import('../../save-place.js');
const { createGameState } = await import('../../state.js');
const { createCrew, setDeck, deckY } = await import('../../crew.js');
const { RIG } = await import('../../ship.js');
const { tierOf } = await import('../../shipyard.js');
const CAB = await import('../../cabins.js');
const O = await import('../../origin.js');
const Rg = await import('../../region.js');

const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
const round = (w) => JSON.parse(JSON.stringify(w));

// A stand-in for player.js with the parts save-place.js, crew.js and cabins.js use. setMode places the body as player.js does
// (the walk surface from above, the sea's surface for a swimmer, the depth given for a diver).
function makePlayer(world) {
  const position = new THREE.Vector3(), P = {
    mode: 'helm', position, velocity: new THREE.Vector3(), facing: 0, breath: 1, seat: { x: 0, z: -2.15 }, prompt: '', near: {}, indoors: false, model: null,
    debug: { st: { boardAt: { x: 0, z: 0 } } }, captain: null, say() {}, board() {},
    setMode(mode, o = {}) {
      P.mode = mode;
      if (mode === 'helm') { position.copy(boat.position); return; }
      if (o.x != null) position.set(o.x, o.y ?? position.y, o.z);
      if (mode === 'walk' && o.y == null) { const g = world.groundAt(position.x, position.z), s = world.walkHeight(position.x, position.z); position.y = s > g + 0.02 ? s : g; }
      if (mode === 'swim' && o.y == null) position.y = -0.1;
      if (o.facing != null) P.facing = o.facing;
    },
  };
  return P;
}
const anyWorld = { groundAt: () => -60, walkHeight: () => -60 };

// ---- 1. the record ----
{
  const pl = makePlayer(anyWorld), crewLocal = { x: 0.31, z: 2.2 }, cabLocal = { x: -0.4, z: 14.1 };
  boat.position.set(10, 0, 20); boat.heading = 0.7;
  const crew = { local: crewLocal }, cab = { below: false, local: cabLocal }, ctx = { player: pl, boat, crew, cabins: cab, world: anyWorld };
  pl.mode = 'helm'; ok('at the helm: { mode helm, x, z } as every build wrote it', JSON.stringify(Object.keys(SP.writePlace(ctx))) === '["mode","x","z"]' && SP.writePlace(ctx).mode === 'helm');
  pl.mode = 'crew'; pl.facing = 0.7 + 0.5; pl.position.set(10.2, 1.1, 22);
  const d = SP.writePlace(ctx);
  ok(`on her deck: mode deck, her spot in boat space and the facing from her bow (${JSON.stringify(d)})`, d.mode === 'deck' && d.lx === 0.31 && d.lz === 2.2 && near(d.lf, 0.5) && !d.below && d.x === 10.2);
  cab.below = true; const b = SP.writePlace(ctx);
  ok('below: mode deck, below 1, the spot on the cabin sole', b.mode === 'deck' && b.below === 1 && b.lx === -0.4 && b.lz === 14.1);
  pl.mode = 'dive'; pl.position.set(5, -12.34567, 6); pl.breath = 0.4321; pl.facing = 4;
  const v = SP.writePlace(ctx);
  ok(`diving: mode dive, the depth, the breath and the facing (${JSON.stringify(v)})`, v.mode === 'dive' && v.y === -12.346 && v.breath === 0.432 && near(v.facing, wrap(4)));
  pl.mode = 'swim'; ok('swimming: mode swim with the breath', SP.writePlace(ctx).mode === 'swim' && SP.writePlace(ctx).breath === 0.432);
  const pier = { groundAt: () => -3, walkHeight: () => 1.2 };
  pl.mode = 'walk'; pl.position.set(1, 1.2, 1);
  ok('on foot on a pier over water: mode walk, on 1', SP.writePlace({ ...ctx, world: pier }).on === 1 && SP.writePlace({ ...ctx, world: pier }).mode === 'walk');
  pl.position.set(1, -3, 1); ok('on foot on the sea bed beside it (wading): no on mark', !SP.writePlace({ ...ctx, world: pier }).on);
  // through a real save and load
  const S = createGameState(); S.writeWorld = () => ({ boat: { x: 1, z: 2, heading: 0, anchor: 0, reef: 0 }, player: SP.writePlace(ctx), region: 'home', origin: { ix: 0, iz: 0 } });
  pl.mode = 'dive'; pl.position.set(5, -12, 6); S.save({ now: true });
  const S2 = createGameState(); S2.load();
  ok('a real save and load keeps the record', JSON.stringify(S2.g.world.player) === JSON.stringify(SP.writePlace(ctx)), JSON.stringify(S2.g.world.player));
  // older records and rubbish
  ok('an older walk record reads as before (walk, x, z, no depth)', JSON.stringify(SP.cleanPlace({ mode: 'walk', x: 3, z: 4 })) === '{"mode":"walk","x":3,"z":4}');
  ok('an older helm record reads as before', SP.cleanPlace({ mode: 'helm', x: 3, z: 4 }).mode === 'helm');
  ok('a deck record without its spot reads as an on-foot record', SP.cleanPlace({ mode: 'deck', x: 3, z: 4 }).mode === 'walk');
  ok('rubbish is nothing (and resumes at the helm)', SP.cleanPlace(null) === null && SP.cleanPlace({ mode: 'walk', x: 'a', z: 1 }) === null && SP.resumePlace({ x: NaN }, { player: pl, world: anyWorld }) === 'helm');
  ok('a mode this build does not know reads as on foot', SP.cleanPlace({ mode: 'fly', x: 1, z: 1 }).mode === 'walk');
}

// ---- 1b. a co-op guest's save (audit C9): never the host's boat ----
{
  const mine = { boat: { x: 5, z: 6, heading: 1, anchor: 1, reef: 0 }, player: { mode: 'walk', x: 7, z: 8 }, region: 'home', origin: { ix: 0, iz: 0 } };
  const host = () => ({ boat: { x: 3044, z: 1426, heading: 0, anchor: 0, reef: 0 }, player: { mode: 'deck', x: 3044, z: 1426, lx: 0, lz: 1, lf: 0 }, region: 'home', origin: { ix: 0, iz: 0 } });
  ok('solo and the host write the world as it is now', SP.worldForSave({ guest: false, saved: mine, own: host }).boat.x === 3044);
  const g = SP.worldForSave({ guest: true, saved: mine, own: host });
  ok('a guest writes its own world from before it joined, not the host\'s boat', JSON.stringify(g) === JSON.stringify(mine) && g !== mine);
  ok('a guest with no world of its own yet writes none (it loads at the start)', SP.worldForSave({ guest: true, saved: null, own: host }) === null);
  const S = createGameState(); S.g.world = mine; S.writeWorld = () => SP.worldForSave({ guest: true, saved: S.g.world, own: host });
  for (let i = 0; i < 3; i++) S.save({ now: true });   // (three autosaves in the session)
  const S2 = createGameState(); S2.load();
  ok('three autosaves as a guest, then a load: the guest\'s own boat and place', JSON.stringify(S2.g.world) === JSON.stringify(mine), JSON.stringify(S2.g.world));
}

// ---- 2. on her deck (real crew.js, real boat) ----
const dpl = makePlayer(anyWorld);
const crew = createCrew({ boat, player: dpl });
const placeOf = (lx, lz) => new THREE.Vector3(lx, deckY(lz), lz).applyEuler(boat.group.rotation).add(boat.group.position);
function deckCase(name, lx, lz, lf) {
  boat.position.set(40, 0, -30); boat.heading = 1.1; boat.group.rotation.set(0, 1.1, 0);
  crew.standAt(lx, lz); const saved = { ...crew.local }; dpl.facing = boat.heading + lf;
  const rec = round(SP.writePlace({ player: dpl, boat, crew, world: anyWorld }));
  // load: the boat goes back where the save says, heading another way here to prove it is boat space
  dpl.setMode('helm'); boat.position.set(-500, 0, 800); boat.heading = -2.4; boat.group.rotation.set(0, -2.4, 0);
  const how = SP.resumePlace(rec, { player: dpl, boat, crew, world: anyWorld }), L = crew.local, w = placeOf(L.x, L.z);
  ok(`${name}: resumes standing on her deck at the same spot (${how}, ${Math.hypot(L.x - saved.x, L.z - saved.z).toFixed(4)} m off in boat space, deck ${deckY(L.z).toFixed(2)} m), facing the same way from her bow`,
    how === 'deck' && dpl.mode === 'crew' && near(L.x, saved.x) && near(L.z, saved.z) && dpl.position.distanceTo(w) < 1e-3 && near(wrap(dpl.facing - boat.heading), wrap(lf)), JSON.stringify({ how, rec, L, saved }));
  return rec;
}
setDeck(null);
deckCase('the sloop\'s foredeck', 0.3, 2.4, 0.4);
const BQ = tierOf('barque'), BD = RIG[BQ].deck;
setDeck(BD);
{ // the barque's poop is raised over her waist (ship.js raised decks), so the two spots stand at different heights
  const zp = BD.zmin + 1.2, zw = (BD.zmin + BD.zmax) / 2;
  ok(`the barque's poop stands over her waist (deck ${deckY(zp).toFixed(2)} m aft, ${deckY(zw).toFixed(2)} m amidships)`, deckY(zp) > deckY(zw) + 0.3);
  deckCase('the barque\'s poop', 1.4, zp, -0.6);
  deckCase('the barque\'s waist', -2.0, zw, Math.PI / 2);
}

// ---- 3. below (real cabins.js on the barque) ----
{
  const cam = { resets: 0, reset() { this.resets++; } }, yard = { shown: { tier: BQ, up: {} } };
  const cabins = CAB.createCabins({ scene: new THREE.Scene(), boat, player: dpl, crew, cam, yard, state: { g: { hold: [] } }, camera: new THREE.PerspectiveCamera() });
  const plan = CAB.buildInterior(BQ, {}).plan, Z = plan.walk.zones;
  const free = (x, z) => !plan.blocks.some((b) => x > b.x0 - 0.05 && x < b.x1 + 0.05 && z > b.z0 - 0.05 && z < b.z1 + 0.05);
  const mid = (q) => { let best = null; for (let x = q.x0; x <= q.x1; x += 0.1) for (let z = q.z0; z <= q.z1; z += 0.1) if (free(x, z)) { const d = Math.hypot(x - (q.x0 + q.x1) / 2 - 0.3, z - (q.z0 + q.z1) / 2); if (!best || d < best.d) best = { x, z, d }; } return best; };   // (a spot one can stand on: clear of the cargo, the chests and the mast)
  const rooms = [['her saloon', mid(Z[0]), 0], ['her hold', mid(Z[2]), 2], ['her half deck', mid(Z[4]), 4]];
  const inZone = (q, p) => p.x >= q.x0 - 1e-6 && p.x <= q.x1 + 1e-6 && p.z >= q.z0 - 1e-6 && p.z <= q.z1 + 1e-6;
  for (const [name, spot, zi] of rooms) {
    boat.position.set(40, 0, -30); boat.heading = 1.1; boat.group.rotation.set(0, 1.1, 0);
    cabins.restoreBelow(spot.x, spot.z, boat.heading + 0.3);   // (in her cabin, as the player is after the ladder)
    const rec = round(SP.writePlace({ player: dpl, boat, crew, cabins, world: anyWorld }));
    cabins.debug.my.below = false; dpl.indoors = false; dpl.setMode('helm');   // (a new page: at the helm)
    boat.position.set(300, 0, 90); boat.heading = 2.0; boat.group.rotation.set(0, 2.0, 0);
    const how = SP.resumePlace(rec, { player: dpl, boat, crew, cabins, world: anyWorld }), L = cabins.local;
    // a second of walking on forward from there, as the player's steps are kept (cabins.js crewMove)
    const want = new THREE.Vector3(Math.sin(boat.heading), 0, Math.cos(boat.heading));
    for (let i = 0; i < 6; i++) dpl.crewMove(1 / 30, 0, { locked: false }, want, dpl.position, dpl.velocity);
    const L2 = cabins.local;
    ok(`${name}: a save below resumes below in ${name.replace('her ', 'the ')} at the same spot (${how}, ${Math.hypot(L.x - spot.x, L.z - spot.z).toFixed(4)} m off), indoors, no ladder or fade running, and the steps after it stay in that room`,
      rec.below === 1 && how === 'below' && cabins.below && dpl.indoors && !cabins.busy && dpl.mode === 'crew' && near(L.x, spot.x) && near(L.z, spot.z) && inZone(Z[zi], L2) && L2.z > L.z && near(wrap(dpl.facing - boat.heading), 0.3),
      JSON.stringify({ how, rec, L, L2, below: cabins.below, busy: cabins.busy, zone: Z[zi] }));
  }
  ok('the camera is set once for each load below', cam.resets >= 3);
  // a boat with no cabin now (the save was made below the barque, she is a dinghy now): on her deck
  { const rec = round(SP.writePlace({ player: dpl, boat, crew, cabins, world: anyWorld })); cabins.debug.my.below = false; dpl.indoors = false; dpl.setMode('helm');
    yard.shown = { tier: tierOf('dinghy'), up: {} }; setDeck(RIG[tierOf('dinghy')].deck);
    const how = SP.resumePlace(rec, { player: dpl, boat, crew, cabins, world: anyWorld });
    ok(`a save below aboard a boat that has no cabin now resumes on her deck (${how})`, how === 'deck' && dpl.mode === 'crew' && !cabins.below); }
  // the sloop's cuddy: she has no standing room, but you can move about in it now (roam), so a save keeps its spot inside (it was: always on the berth)
  { yard.shown = { tier: 0, up: {} }; setDeck(null); dpl.setMode('helm');
    const got = cabins.restoreBelow(0, 0.4, boat.heading), P = cabins.plan, L = { ...cabins.local };
    ok(`the sloop's cuddy: a save below resumes inside it at its spot (${L.x.toFixed(2)}, ${L.z.toFixed(2)})`, got && P.sit && cabins.below && dpl.indoors && Math.hypot(L.x, L.z - 0.4) < 0.35 && L.z > -0.41 && L.z < 1.32);
    cabins.debug.my.below = false; dpl.indoors = false; }
  setDeck(null);
}

// ---- 4. in the water, at home on the game's own ground ----
const wpl = makePlayer(W);
const R = { x: W.reef.x, z: W.reef.z };
let deep = null; for (let r = 30; r < 400 && !deep; r += 10) for (let a = 0; a < 6.28 && !deep; a += 0.3) { const x = R.x + Math.sin(a) * r, z = R.z + Math.cos(a) * r; if (W.groundAt(x, z) < -9) deep = { x, z, g: W.groundAt(x, z) }; }
ok(`a place by the Key's reef in ${deep ? (-deep.g).toFixed(1) : '?'} m of water`, !!deep);
{
  const resume = (rec) => SP.resumePlace(round(rec), { player: wpl, boat, crew: null, world: W });
  const dv = { mode: 'dive', x: deep.x, z: deep.z, y: deep.g + 3, facing: 1.2, breath: 0.37 };
  wpl.setMode('helm'); wpl.breath = 1;
  const a = resume(dv);
  ok(`a diver resumes diving at the same place and depth (${a}, ${(-wpl.position.y).toFixed(2)} m, breath ${wpl.breath})`, a === 'dive' && wpl.mode === 'dive' && near(wpl.position.x, deep.x) && near(wpl.position.z, deep.z) && near(wpl.position.y, deep.g + 3) && wpl.breath === 0.37 && near(wpl.facing, 1.2));
  wpl.setMode('helm'); const b = resume({ ...dv, breath: 0 });
  ok('a diver saved out of breath comes back out of breath (player.js turns them for the surface; nothing hurts)', b === 'dive' && wpl.breath === 0);
  wpl.setMode('helm'); const c = resume({ ...dv, y: deep.g - 5 });
  ok(`a dive record deeper than the bottom is put 0.4 m off it (${(wpl.position.y - deep.g).toFixed(2)} m)`, c === 'dive' && near(wpl.position.y, deep.g + 0.4));
  wpl.setMode('helm'); const d = resume({ ...dv, y: -0.1 });
  ok('a dive record at the surface stays 0.5 m under it', d === 'dive' && near(wpl.position.y, -0.5));
  wpl.setMode('helm'); const e = resume({ mode: 'swim', x: deep.x, z: deep.z, y: -0.1, facing: 0, breath: 0.8 });
  ok(`a swimmer resumes swimming at the same place (${e})`, e === 'swim' && wpl.mode === 'swim' && near(wpl.position.x, deep.x) && wpl.breath === 0.8);
  const hut = W.hut; wpl.setMode('helm'); const f = resume({ mode: 'dive', x: hut.x + 3, z: hut.z, y: -4, breath: 1 });
  ok(`a dive record where there is land now resumes on foot (${f})`, f === 'walk' && wpl.mode === 'walk');
  wpl.setMode('helm'); const g = resume({ mode: 'walk', x: deep.x, z: deep.z });
  ok('an older save written in the water (walk, no depth) still resumes at the helm', g === 'helm' && wpl.mode === 'helm');
}

// ---- 5. piers, jetties and quays before they are built ----
const islandOf = (id) => W._islands.list.find((E) => E.I.id === id);
function overWater(strips, where) {   // the walk strip point with the deepest water under it
  let best = null;
  for (const s of strips) for (let x = s.x0 + 0.2; x < s.x1; x += 0.4) for (let z = s.z0 + 0.2; z < s.z1; z += 0.4) { const g = W.groundAt(x, z); if (!best || g < best.g) best = { x, z, g, y: s.y }; }
  return best;
}
function pierCase(name, p, mustBuild) {
  const before = { g: W.groundAt(p.x, p.z), wh: W.walkHeight(p.x, p.z) };
  const pl = makePlayer(W), rec = { mode: 'walk', x: p.x, z: p.z, y: p.y, facing: 0.5, on: 1 };
  const t = performance.now(), how = SP.resumePlace(round(rec), { player: pl, boat, world: W }), ms = performance.now() - t;
  ok(`${name}: before the load nothing stands over the water there (ground ${before.g.toFixed(2)} m, walk ${before.wh.toFixed(2)} m)`, before.g < SP.LAND && before.wh <= before.g + 0.02);
  ok(`${name}: a save on it resumes standing on it (${how} at ${pl.position.y.toFixed(2)} m, the surface ${p.y.toFixed(2)} m; built in ${ms.toFixed(0)} ms)`, how === 'walk' && pl.mode === 'walk' && near(pl.position.y, p.y, 0.02) && near(pl.position.x, p.x) && (!mustBuild || mustBuild()), JSON.stringify({ how, y: pl.position.y }));
  const older = SP.resumePlace({ mode: 'walk', x: p.x, z: p.z }, { player: makePlayer(W), boat, world: W });
  ok(`${name}: an older save there (no on mark) resumes on it too`, older === 'walk');
}
{ // Palm Ring's jetty (home): where it will be, from a build of the island made aside
  const E = islandOf('atoll'); ok('Palm Ring is not built in a fresh world', E && E.state === 'far');
  const gen = E.mod.build(E.I, W._islands.ctx(E.I)); let s; do { s = gen.next(); } while (!s.done); const strips = s.value.walk; s.value.dispose?.();
  const p = overWater(strips); ok(`Palm Ring's jetty has walk strips (${strips.length}), over ${(-p.g).toFixed(1)} m of water at its head`, strips.length > 0 && p.g < SP.LAND);
  pierCase('Palm Ring\'s jetty', p, () => E.state === 'loaded');
}
{ // Gullhaven's quay: the town installed, nothing built, no layout
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
  const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) });
  globalThis.document = stub(); globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1; globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });   // (the town's panels: tests/layout/collect-node.mjs's stand-ins)
  const { createTown } = await import('../../town.js');
  const mk = () => createTown({ scene: new THREE.Scene(), world: W, state, player: stub(), boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
  const aside = mk(), LQ = aside.computeLayout().quay;   // (a second town, not installed, to know where the quay will be)
  const town = mk(); town.install();
  const p = overWater([{ x0: LQ.x0, x1: LQ.x1, z0: LQ.z0, z1: LQ.z1, y: LQ.y + 0.01 }]);
  ok(`Gullhaven: the town is not built and has no layout yet (built ${town.built}, layout ${!!town.layout})`, !town.built && !town.layout);
  pierCase('Gullhaven\'s quay', p, () => !!town.layout && !town.built);
  ok('Gullhaven: the quay stands with no mesh built (the layout\'s walk surface)', !town.built && W.walkHeight(p.x, p.z) > p.g + 1);
}
{ // the north and the far coral chain, through the real loader
  const { createRegionLoader } = await import('../../regions/loader.js');
  const { createWarmer } = await import('../../prewarm.js');
  let scene = W._tiles.group; while (scene.parent) scene = scene.parent;
  const LD = createRegionLoader({ world: W, warmer: createWarmer({ renderer: { info: { programs: [] }, compile() {}, initTexture() {} }, scene, camera: new THREE.PerspectiveCamera() }) });
  await LD.prefetch('north'); await LD.prefetch('coral');
  { const { default: NP } = await import('../../regions/north/region.js'); const { TOWN } = await import('../../regions/north/town.js'); const LY = await import('../../regions/north/layout.js');
    const ONE = NP.at.x === 0, Q0 = TOWN.quay; if (ONE) await LD.prefetch('home', Q0.x, Q0.z); LD.enter(ONE ? 'home' : 'north', NP.at.x, NP.at.z, Q0.x, Q0.z); ok('the north entered as a load does (the origin on its `at`)', Rg.REGION.id === 'north' && O.ORIGIN.x === NP.at.x);
    const QY = TOWN.quay, f = 0.95, q = { x: QY.x + Math.sin(QY.heading) * QY.len * f, z: QY.z + Math.cos(QY.heading) * QY.len * f, y: QY.y };
    pierCase('Ravenhithe\'s quay head', { ...q, g: W.groundAt(q.x, q.z), y: QY.y + 0.0 }, null);
    // the Kenwyn: a new dive save resumes under water over her; an older one (walk, no depth) at the helm, as the guide said
    const WR = LY.WRECKS[0], g = W.groundAt(WR.x, WR.z), pl = makePlayer(W);
    const a = SP.resumePlace({ mode: 'dive', x: WR.x, z: WR.z, y: -22, facing: 0, breath: 0.6 }, { player: pl, boat, world: W });
    ok(`the Kenwyn: a dive save resumes diving over her at 22 m (${a}, ground ${g.toFixed(0)} m, breath ${pl.breath})`, a === 'dive' && near(pl.position.y, -22) && pl.breath === 0.6 && g < -25);
    const built0 = W.stats.islands.loaded, b = SP.resumePlace({ mode: 'walk', x: WR.x, z: WR.z }, { player: pl, boat, world: W });
    ok('the Kenwyn: an older save there (written as walk, no depth) resumes at the helm, and builds nothing', b === 'helm' && W.stats.islands.loaded === built0); }
  { const { default: CP } = await import('../../regions/coral/region.js'); const RA = await import('../../regions/coral/islands/ringatoll.js'); const V = await import('../../regions/coral/village.js');
    const R0 = CP.atlas.islands.find((I) => I.kind === 'ringatoll'); if (CP.at.x === 0) await LD.prefetch('home', R0.x, R0.z); LD.enter(CP.at.x === 0 ? 'home' : 'coral', CP.at.x, CP.at.z, R0.x, R0.z);
    const RW = CP.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height), je = plan.jetty.end;
    const E = W._islands.list.find((e) => e.I.id === RW.id); ok('the village\'s island is not built yet', E && E.state !== 'loaded');
    let p = null; for (let k = 0; k <= 10 && !p; k++) { const u = 1 - k * 0.05, x = plan.jetty.x0 + (je.x - plan.jetty.x0) * u, z = plan.jetty.z0 + (je.z - plan.jetty.z0) * u; if (W.groundAt(x, z) < SP.LAND) p = { x, z }; }
    ok('the village jetty reaches over water', !!p);
    if (p) { const pl = makePlayer(W), how = SP.resumePlace({ mode: 'walk', x: p.x, z: p.z, y: 1, on: 1 }, { player: pl, boat, world: W });
      ok(`the far coral village jetty: a save on it resumes standing on it (${how} at ${pl.position.y.toFixed(2)} m over ${W.groundAt(p.x, p.z).toFixed(2)} m of ground)`, how === 'walk' && pl.position.y > W.groundAt(p.x, p.z) + 1 && E.state === 'loaded'); } }
  LD.enter('home', 0, 0);
}

console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
