// The far coral chain's big animals (Phase 12 task 2.2), node only:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-life.mjs
// The real reef-life.js, encounters.js, sharks.js and birds.js on the coral package's own ground (terrain.js createField with its
// seabed and island generators, as world.setRegion builds it) and plain stand-ins for the scene, camera, player and boat:
//   1. home is unchanged: no region life site in any home zone, no region encounter kind, no patrol, and the home encounter
//      table still hashes to its pin (e8f61da5a20f8999);
//   2. the Manta Rock cleaning station sits at Manta Rock (layout.js SITES) and is the only station; its mantas circle it, one
//      at a time hangs over the bommie, and they take turns;
//   3. the turtles of the lagoon off Brightwater stay in lagoon water through a day and a night;
//   4. the whale shark: its window is the Gate and the ground off it in the afternoon; likely in one afternoon dive there, never
//      in the morning or away from the grounds; a co-op guest replays the host's one in the same place;
//   5. the grey reef sharks patrol along the Blue Edge, every player sees each one at the same place on its beat, and none at home;
//   6. Shearwater Isle's seabird colony is placed on the island's windward cliffs.
// Prints PASS / FAIL lines and ALL PASS; exit code 1 on a failure.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { createHash } from 'node:crypto';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
const THREE = await import('three');
const { createField } = await import('../../terrain.js');
const R = await import('../../region.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: P } = await import('../../regions/coral/region.js');
const LY = await import('../../regions/coral/layout.js');
const RL = await import('../../reef-life.js');
const EN = await import('../../encounters.js');
const SH = await import('../../sharks.js');
const { createBirds } = await import('../../birds.js');
const { createGameState, DAY_SECONDS } = await import('../../state.js');
const { SHARED } = await import('../../shared.js');
globalThis.window = { __tw: { weather: { state: { storm: 0 } } } };   // (after the imports: audio.js wants a real window when one is defined)

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const errors = []; const ce = console.error; console.error = (...a) => { errors.push(a.join(' ')); ce(...a); };

// the coral ground, as world.setRegion builds it
const mods = { ringatoll: await import('../../regions/coral/islands/ringatoll.js'), highisle: await import('../../regions/coral/islands/highisle.js') };
const F = createField({ kinds: mods, islands: LY.ISLANDS, seabed: P.seabed, zones: LY.ZONES, mods: false });
const world = { groundAt: (x, z) => F.groundAt(x, z) };
const ocean = { heightAt: () => 0 };
const L = P.life, S = P.sites;

// ---- 1. home ------------------------------------------------------------------------------------------------------------------
R.setRegion(HOME);
ok('home: no region life site in any home zone', HOME.atlas.zones.every((Z) => RL.regionLifeSites(Z).length === 0));
ok('home: no region encounter kind and no shark patrol', Object.keys(EN.regionKindsOf(HOME)).length === 0 && SH.patrolsNear(0, 0, 1000, 1e9).length === 0);
{
  const state = createGameState(); state.newGame();
  const enc = EN.createEncounters({ scene: new THREE.Scene(), world, ocean, camera: new THREE.PerspectiveCamera(), player: { mode: 'helm', position: new THREE.Vector3(), say() {} }, boat: { position: new THREE.Vector3(), speed: 0, heading: 0 }, state });
  const K = enc.kinds, desc = Object.keys(K).map((id) => [id, K[id].chance, K[id].cooldown, !!K[id].colony, K[id].region ?? null, String(K[id].cond)]);
  const hash = createHash('sha256').update(JSON.stringify(desc)).digest('hex').slice(0, 16);
  // e8f61da5 (was ee49b966): cfc19ce 'Warm-water life stays out of the cold north' put warmWater() && on mantas, nesting, whaleshark and barnacle
  // (always true at home). With those four guards taken out of the conditions' text the table hashes to ee49b966 again: nothing else changed.
  ok('home: the encounter table hashes to its pin', hash === 'e8f61da5a20f8999', hash);
  ok('home: the encounters have no region kinds to roll', Object.keys(enc.regionKinds).length === 0);
  enc.dispose();
}
ok('the coral grey reef shark is placed only by patrols (the census never asks for one)', SH.KINDS.greyreefshark.patrolOnly === true && SH.census(0, 0, 0, () => -30, {}).greyreefshark === 0);

R.setRegion(P);
const zoneOf = (id) => P.atlas.zones.find((Z) => Z.id === id);

// ---- 2. Manta Rock --------------------------------------------------------------------------------------------------------------
const allSites = P.atlas.zones.flatMap((Z) => RL.regionLifeSites(Z).map((s) => ({ ...s, zone: Z.id })));
const stations = allSites.filter((s) => s.kind === 'station');
ok('one cleaning station, in the Ringwater reef zone', stations.length === 1 && stations[0].zone === 'coral-ringwater-reef', stations.map((s) => s.zone));
const st = stations[0];
ok('the station sits at Manta Rock (layout.js SITES.mantaRock)', Math.hypot(st.x - S.mantaRock.x, st.z - S.mantaRock.z) < 0.5, { at: [Math.round(st.x), Math.round(st.z)] });
const stY = world.groundAt(st.x, st.z);
ok('its bommie top is in Manta Rock\'s depth', -stY >= S.mantaRock.depth[0] && -stY <= S.mantaRock.depth[1], { depth: +(-stY).toFixed(1) });

/** Build a region site's life through the zones.js hook (createReefSites buildReefFor) and run it from a camera over the site. */
function siteRig(zoneId, siteId) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
  const sites = RL.createReefSites({ scene, world, ocean, camera });
  const h = sites.buildReefFor(zoneOf(zoneId));
  const site = h.sites.find((x) => x.P.id === siteId).P;
  camera.position.set(site.x, 6, site.z + 0.01); camera.lookAt(site.x, -20, site.z); camera.updateMatrixWorld();
  scene.add(h.object);
  let t = 0;
  const focus = { x: site.x, z: site.z };
  const run = (secs, dt = 0.1, each) => { for (let i = 0, n = Math.round(secs / dt); i < n; i++) { t += dt; h.update(dt, t, focus); if (each) each(t); } };
  run(2);   // built a step at a time within the frame budget
  const life = sites.regionSites().find((x) => x.id === siteId)?.life;
  return { scene, camera, sites, h, site, life, run };
}
{
  const W = siteRig('coral-ringwater-reef', 'manta-rock');
  ok('the station\'s life builds through the outer-reef hook', !!W.life && W.life.stats.counts.mantas === 3 && W.life.stats.counts.cleaners > 0, W.life?.stats.counts);
  ok('only the big animals there (no home reef schools, eels or crabs)', W.life && W.life.stats.counts.swarmFish === 0 && W.life.stats.counts.gardenEels === 0 && W.life.stats.counts.crabs === 0);
  const M = W.life.systems.mantas, Sx = M.station;
  let far = 0, both = 0; const turns = new Set(); let maxD = 0;
  W.run(600, 0.1, () => {
    let hov = 0;
    for (let i = 0; i < M.count; i++) { const m = M.state[i]; const d = Math.hypot(m.x - Sx.x, m.z - Sx.z); maxD = Math.max(maxD, d); if (d > 30) far++; if (m.mode === 'hover') { hov++; turns.add(i); } }
    if (hov > 1) both++;
  });
  ok('the mantas circle Manta Rock (within 30 m for ten minutes)', far === 0, { maxD: +maxD.toFixed(1) });
  ok('one at a time hangs over the bommie', both === 0, { both });
  ok('and they take turns (more than one manta was cleaned)', turns.size >= 2, { turns: [...turns] });
  W.h.dispose();
}

// ---- 3. the lagoon turtles -------------------------------------------------------------------------------------------------------
{
  const lag = allSites.find((s) => s.kind === 'lagoon');
  ok('a lagoon site, in lagoon water off Brightwater', !!lag && Math.hypot(lag.x - lag.lagoon.x, lag.z - lag.lagoon.z) < lag.lagoon.r && world.groundAt(lag.x, lag.z) < -10, lag ? { depth: +(-world.groundAt(lag.x, lag.z)).toFixed(1) } : '');
  const W = siteRig('coral-ringwater-reef', lag.id);
  const T = W.life.systems.turtles;
  ok('its turtles are there', !!T && T.state.length === lag.turtles, { n: T?.state.length });
  let out = 0, dry = 0, maxD = 0, slept = 0, breathed = 0;
  const check = () => { for (const t of T.state) {
    const d = Math.hypot(t.x - lag.lagoon.x, t.z - lag.lagoon.z); maxD = Math.max(maxD, Math.hypot(t.x - lag.x, t.z - lag.z));
    if (d > lag.lagoon.r) out++;
    if (!(world.groundAt(t.x, t.z) < -3) || !(t.y < 0)) dry++;
    if (t.mode === 'sleep') slept++; if (t.mode === 'breathe') breathed++;
  } };
  SHARED.night.value = 0; W.run(900, 0.1, check);
  SHARED.night.value = 1; W.run(300, 0.1, check);
  SHARED.night.value = 0;
  ok('the turtles stay in lagoon water through 15 minutes of day and 5 of night', out === 0 && dry === 0, { out, dry, maxFromSite: +maxD.toFixed(1) });
  ok('they go up to breathe by day and sleep by night', breathed > 0 && slept > 0, { breathed, slept });
  W.h.dispose();
}

// ---- 4. the whale shark ------------------------------------------------------------------------------------------------------------
const W8 = L.whaleSharks;
ok('the whale shark grounds are the Gate and the ground off it', W8.grounds.some((G) => Math.hypot(G.x - S.gate.x, G.z - S.gate.z) < 1) && W8.grounds.some((G) => Math.hypot(G.x - S.whaleSharks.x, G.z - S.whaleSharks.z) < 1));
ok('in the afternoon', W8.hours[0] >= 12 && W8.hours[1] <= 18.5, W8.hours);
function encRig({ hour, x, z, seed, mode = 'dive' }) {
  const state = createGameState(); state.newGame(); state.g.time = DAY_SECONDS * hour / 24;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
  const player = { mode, position: new THREE.Vector3(x, -6, z), prompt: '', say() {} };
  const boat = { position: new THREE.Vector3(x + 20, 0, z), speed: 0, heading: 0 };
  camera.position.set(x, -6, z); camera.lookAt(x + 10, -6, z);
  const enc = EN.createEncounters({ scene, world, ocean, camera, player, boat, state });
  enc.seaSeed(seed);
  let t = 0, met = false;
  const step = (secs, dt = 0.5) => { for (let i = 0; i < secs / dt; i++) { t += dt; enc.update(dt, t); if (enc.active.includes('whaleshark')) met = true; } };
  return { enc, scene, state, player, step, get met() { return met; }, get t() { return t; } };
}
const dives = (where, hour, n = 40, secs = 180) => { let k = 0; for (let s = 1; s <= n; s++) { const D = encRig({ hour, x: where.x, z: where.z, seed: s * 7919 }); D.step(secs); if (D.met) k++; D.enc.dispose(); } return k / n; };
{
  const D = encRig({ hour: 14, x: S.gate.x, z: S.gate.z, seed: 1 });
  ok('in coral the encounters roll the region\'s whale shark (tagged coral)', D.enc.regionKinds.whaleshark?.region === 'coral', Object.keys(D.enc.regionKinds));
  D.enc.dispose();
}
const pGate = dives(S.gate, 14.5), pOff = dives(S.whaleSharks, 15.5), pMorning = dives(S.gate, 9), pEvening = dives(S.gate, 19);
const lagoonSite = L.lagoons[0], pAway = dives(lagoonSite, 14.5);
ok('a whale shark is likely in one afternoon dive at the Gate (3 minutes)', pGate >= 0.7, { pGate });
ok('and off the Gate', pOff >= 0.7, { pOff });
ok('none in the morning or the evening there, none in the lagoon in the afternoon', pMorning === 0 && pEvening === 0 && pAway === 0, { pMorning, pEvening, pAway });
ok('on the boat (not in the water) no whale shark starts', (() => { const D = encRig({ hour: 14.5, x: S.gate.x, z: S.gate.z, seed: 3, mode: 'helm' }); D.step(600); const m = D.met; D.enc.dispose(); return !m; })());
{
  // co-op: the host's whale shark is shared (share / follow) and drawn in the same place on a guest
  const H = encRig({ hour: 14.5, x: S.gate.x, z: S.gate.z, seed: 11 }), G = encRig({ hour: 14.5, x: S.gate.x + 30, z: S.gate.z, seed: 99 });
  let n = 0; while (!H.enc.active.includes('whaleshark') && n++ < 200) H.step(4);
  for (let i = 0; i < 40; i++) { H.step(0.5, 0.5); G.enc.follow(H.enc.share()); G.step(0.5, 0.5); }
  const mesh = (sc) => { let m = null; sc.traverse((o) => { if (!m && o.isInstancedMesh && o.name.startsWith('encounter') && o.count === 1) m = o; }); return m; };
  const a = mesh(H.scene), b = mesh(G.scene);
  const pa = a && new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(a.instanceMatrix.array, 0)), pb = b && new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(b.instanceMatrix.array, 0));
  ok('co-op: a guest near the host sees the host\'s whale shark in the same place', H.enc.active.includes('whaleshark') && G.enc.active.includes('whaleshark') && pa && pb && pa.distanceTo(pb) < 1.5, pa && pb ? { apart: +pa.distanceTo(pb).toFixed(2) } : { host: H.enc.active, guest: G.enc.active });
  H.enc.dispose(); G.enc.dispose();
}

// ---- 5. the grey reef sharks of the Blue Edge ----------------------------------------------------------------------------------------
const PT = L.sharkPatrols.find((p) => p.id === 'blue-edge');
ok('the Blue Edge patrol is of the coral grey reef shark (far coral species data)', !!PT && SH.KINDS[PT.kind] === SH.KINDS.greyreefshark);
const badLine = PT.line.filter((p) => { const u = p.x - LY.crestX(p.z), Z = R.zoneAt(p.x, p.z); return !(u > 200 && u < 300 && (Z.id === 'coral-wall' || Z.id === 'coral-wreck') && world.groundAt(p.x, p.z) < -30); });
ok('its line runs along the lip of the wall, in the Blue Edge zone (or the steamer ground on it), over 30 m and more', badLine.length === 0, badLine.slice(0, 3).map((p) => [Math.round(p.x), Math.round(p.z), R.zoneAt(p.x, p.z).id]));
function sharkRig(seed, x, z) {
  const state = createGameState(); state.newGame(); state.g.time = DAY_SECONDS * 0.5;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000);
  const player = { position: new THREE.Vector3(x, 0, z), velocity: new THREE.Vector3(), mode: 'helm', animState: null, facing: 0, say() {} };
  camera.position.set(x, 2, z); camera.lookAt(x + 10, 0, z);
  const sharks = SH.createSharks({ scene, world, camera, player, state, seed });
  const step = (secs, dt = 1 / 10, each) => { for (let i = 0, n = Math.round(secs / dt); i < n; i++) { state.g.time += dt; sharks.update(dt, state.g.time); if (each) each(); } };
  return { sharks, state, player, step };
}
{
  const z0 = 800 + (await import('../../places.js')).shiftOf('coral-ringwater').z, x0 = LY.crestX(z0) + 240;
  const A = sharkRig(5, x0, z0), B = sharkRig(77, x0, z0);
  let off = 0, n = 0, kinds = new Set(), maxOff = 0, pairs = 0, worst = 0; const along = new Map();
  // B is a second player at the same place with other random seeds, stepped in lockstep: co-op
  A.step(600, 0.1, () => {
    B.step(0.1, 0.1);
    for (const s of A.sharks.list) {
      kinds.add(s.K.id); n++;
      const u = s.x - LY.crestX(s.z), o = Math.abs(u - 240); maxOff = Math.max(maxOff, o); if (o > PT.sway + 30) off++;
      if (s.patrol) { const a = along.get(s.pslot) || [1e9, -1e9]; a[0] = Math.min(a[0], s.z); a[1] = Math.max(a[1], s.z); along.set(s.pslot, a); }
      const b = s.patrol && s.state === 'patrol' && s.st > 20 ? B.sharks.list.find((q) => q.patrol === s.patrol && q.pslot === s.pslot && q.state === 'patrol' && q.st > 20) : null;
      if (b) { pairs++; worst = Math.max(worst, Math.hypot(s.x - b.x, s.z - b.z)); }
    }
  });
  ok('grey reef sharks come to a boat on the Blue Edge, and only they', n > 0 && kinds.size === 1 && kinds.has('greyreefshark'), [...kinds]);
  ok('the shark is drawn from its far coral species data (species/farcoral.js), not the stand-in model', A.sharks.meshes.greyreefshark?.userData.data === true && A.sharks.meshes.greyreefshark.userData.len > 1.4);
  ok('they patrol along the Edge (within the sway plus 30 m of the line for ten minutes)', off === 0, { maxOff: +maxOff.toFixed(1) });
  const span = Math.max(0, ...[...along.values()].map((a) => a[1] - a[0]));
  ok('up and down it (a shark covered more than 150 m of its beat)', span > 150, { span: Math.round(span) });
  // the beat runs on the game clock, so a shark that has settled on its beat is where the other player's is
  ok('co-op: each patrolling shark is in the same place for two players (within 8 m)', pairs > 100 && worst < 8, { pairs, worst: +worst.toFixed(2) });
  // a diver who leaves the Edge leaves them behind; at home there are none
  A.player.position.set(LY.SITES.lagoon.x, 0, LY.SITES.lagoon.z); A.step(10);
  ok('away from the Edge (in the lagoon) the patrol sharks leave', A.sharks.list.every((s) => s.K.id !== 'greyreefshark'), A.sharks.list.map((s) => s.K.id));
  R.setRegion(HOME);
  const Hm = sharkRig(5, 0, -84); Hm.step(120);
  ok('home: no coral grey reef shark ever', Hm.sharks.list.every((s) => s.K.id !== 'greyreefshark'));
  R.setRegion(P);
}

// ---- 6. Shearwater Isle's seabirds ------------------------------------------------------------------------------------------------------
{
  const C = L.colonies.find((c) => c.id === 'shearwater-colony'), SW = LY.ISLANDS.find((I) => I.id === C.island);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
  camera.position.set(C.x + 200, 20, C.z); camera.lookAt(C.x, 20, C.z); camera.updateMatrixWorld();
  const state = createGameState(); state.newGame(); state.g.time = DAY_SECONDS * 0.5;
  const birds = createBirds({ scene, world, ocean, camera, state });
  birds.update(0.6, 1, { x: C.x + 400, y: 0, z: C.z }, 'helm');
  const Bc = birds._test.regionCols.get(C.id);
  ok('the colony is placed when you come near Shearwater Isle', !!Bc && Bc.agents.length > 20, { agents: Bc?.agents.length });
  const nests = Bc ? Bc.nests : [];
  ok('its nests are on the island\'s windward cliffs (land, within 80 m of the colony, on the windward side)', nests.length >= 10 && nests.every((N) => world.groundAt(N.x, N.z) > 2 && Math.hypot(N.x - C.x, N.z - C.z) < 80 && ((N.x - SW.x) * Math.sin(C.th) + (N.z - SW.z) * Math.cos(C.th)) > 0), { nests: nests.length });
  for (let i = 0; i < 300; i++) birds.update(0.1, 1 + i * 0.1, { x: C.x + 400, y: 0, z: C.z }, 'helm');
  ok('the birds live there (stepped and drawn, no errors)', birds.stats.agents >= Bc.agents.length && errors.length === 0, { agents: birds.stats.agents });
  const again = createBirds({ scene: new THREE.Scene(), world, ocean, camera, state });
  again.update(0.6, 1, { x: C.x + 400, y: 0, z: C.z }, 'helm');
  const Bc2 = again._test.regionCols.get(C.id);
  ok('co-op: every player gets the same nests (seeded)', Bc2 && Bc2.nests.length === nests.length && Bc2.nests.every((N, i) => N.x === nests[i].x && N.z === nests[i].z));
  R.setRegion(HOME);
  ok('leaving the region drops the colony', birds._test.regionCols.size === 0);
  birds.update(0.6, 40, { x: 0, y: 0, z: 0 }, 'helm');
  ok('home: no region colony is placed', birds._test.regionCols.size === 0);
  birds.dispose(); again.dispose();
}

ok('no console errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
