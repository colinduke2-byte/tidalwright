// Tidewright ship's pet (Phase 6, the player's pick): a ship's cat or a parrot that rides the boat, reacts to catches, birds, dolphins
// and storms, and can be fed and named. The models and their animation are in pet-model.js; this file is the behaviour and the hooks.
//
//   const pet = createPet({ scene, boat, player, crew, yard, state, camera, weather, birds, encounters, net, sharedW, market, sky });
//   pet.update(dt, t)       once per frame, after the player and the crew have moved (solo, host and guest)
//   pet.has, pet.rec        whether you have one; its saved record { type, coat, name, mood, fed, day }
//   pet.buy(type, name, coat), pet.rename(name), pet.petIt(), pet.feedIt()      what the market tab and E do (tests call them too)
//   pet.view()              what is drawn now: { shown, type, name, x, z, y, yaw, act, mood } in boat space (a guest sees the host's)
//   pet.debug               tests: layout, force(act), place(x, z), env overrides
//
// How it lives aboard:
//  - it walks on a grid of free deck cells made from the same deck the player walks (crew.constrain / crew.deckY), kept clear of the
//    house, the masts, the smoker and the cockpit, so it is never in the water, the hull or the rig. It is a child of the boat, so it
//    rides heel, pitch and heave; it leans a little against the heel.
//  - by day it sleeps in a sunny spot on the foredeck, at night beside the hatch, in rain and storm it crouches against the cabin side.
//  - a catch brings it to you to beg; a bird near makes it sit and watch (and chatter); a parrot squawks at dolphins and whales.
//  - it shows each reaction in words too (pet-data.js PET_LINES, from docs/drafts/phase6-people.md): catch, seabirds, storm, fed, named.
//  - E beside it pets it, or feeds it when it is hungry (the cat a small fish from the bag, the parrot fruit and seed from the stores). A petted and fed pet is happier (mood 0..1): it
//    comes to meet you, purrs, and carries its tail high. A neglected one is only quieter: nothing is ever taken away.
//  - saved in state.g.pet (old saves have none). Co-op: the host's pet is drawn on the host's boat for everyone (sharedW.pet).
//    A guest can pet it, and feed it when it is hungry (the cat a small fish from the guest's own bag): the host's pet is
//    petted or fed (request 'pet', agent coophome); naming and buying stay the host's.
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import * as THREE from 'three';
import { RIG } from './ship.js';
import { sfx } from './sfx.js';
import { buildPet, COAT_NAMES } from './pet-model.js';
import { coopHub } from './coophome.js';
import { PET, PET_PRICE, NAME_MAX, COAT_COUNT, cleanName, cleanRec, ageRec, moodWord, hungerWord, petLine } from './pet-data.js';
import { toolPic } from './shop-pics.js';   // a small picture for each thing on sale

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const rnd = (a, b) => a + Math.random() * (b - a);

export { PET_PRICE, NAME_MAX, cleanName, moodWord };
const DAY_SECONDS = PET.daySeconds;
const CELL = 0.15, RADIUS = 14;                  // the deck grid: 15 cm cells, 2.1 m either side of the centreline
const REACH = 1.15;                              // how close you must stand to pet it, m
const FEED_KG = PET.feedKg;                      // the biggest fish it takes from the bag, kg
const HIDE_DIST = 70;                            // beyond this from the camera it is not drawn, m
const SCALE = { cat: 1.1, parrot: 1.0 };

// ownership.js: the pet's bed, set out at the night spot (layout.spots.night): bedLift(tier) -> how high the cat lies in it, 0 for no bed.
export const PET_HOOKS = { bedLift: null };
const ACT = { idle: 0, walk: 1, sit: 2, sleep: 3, stretch: 4, beg: 5, watch: 6, hide: 7, eat: 8, purr: 9, trot: 10, fly: 11, squawk: 12, ruffle: 13, perch: 14, below: 15 };
const ACT_NAME = Object.keys(ACT);
for (const k of ['cat', 'parrot']) if (COAT_NAMES[k].length !== COAT_COUNT[k]) console.error(`pet-data.js COAT_COUNT.${k} does not match pet-model.js`);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createPet({ scene, boat, player, crew, yard = null, state, camera = null, weather = null, birds = null, encounters = null, net = null, sharedW = null, market = null, sky = null } = {}) {
  const tierNow = () => (yard && yard.shown ? yard.shown.tier | 0 : 0);
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const say = (text, t) => { if (player && player.say) player.say(text, t); else state.emit('message', text); };
  const hourNow = () => (state.hour ? state.hour() : 12);
  const isNight = () => { const h = hourNow(); return h >= 20 || h < 5.5; };
  const my = crew && crew.debug ? crew.debug.my : null;

  // ------------------------------------------------------------------------------------------
  // The record (saved) and the model
  // ------------------------------------------------------------------------------------------
  let rec = cleanRec(state.g.pet);
  if (state.g.pet && !rec) delete state.g.pet;
  state.g.pet = rec || undefined; if (!rec) delete state.g.pet;
  state.on('load', () => { rec = cleanRec(state.g.pet); if (!rec) delete state.g.pet; else state.g.pet = rec; sync(true); });
  const save = () => { if (rec) state.g.pet = rec; else delete state.g.pet; state.save(); };

  const group = new THREE.Group(); group.name = 'ships-pet-group'; boat.group.add(group);   // a child of the boat: it rides her heel, pitch and heave
  let rig = null, rigKey = '';
  function sync(force = false) {
    const want = rec ? rec.type + ':' + rec.coat : '';
    if (!force && want === rigKey) return;
    if (rig) { group.remove(rig.root); rig.mesh.geometry.dispose(); rig.mesh.skeleton.dispose(); rig = null; }
    rigKey = want;
    if (rec) { rig = buildPet(rec.type, rec.coat); rig.root.scale.setScalar(SCALE[rec.type]); rig.root.visible = false; group.add(rig.root); B.fresh = true; }
  }

  // ------------------------------------------------------------------------------------------
  // The deck: a grid of free cells, built from the deck the player walks (crew.constrain), for the boat that is drawn
  // ------------------------------------------------------------------------------------------
  let L = null;
  const _p = { x: 0, z: 0 };
  const inside = (x, z) => { _p.x = x; _p.z = z; crew.constrain(_p); return Math.abs(_p.x - x) < 1e-4 && Math.abs(_p.z - z) < 1e-4; };
  function buildLayout(tier) {
    const G = RIG[tier], small = !!G.small;
    const zLo0 = crew.constrain({ x: 0, z: -99 }).z, zHi0 = crew.constrain({ x: 0, z: 99 }).z;
    // the cockpit (helm, tiller, winches, the livewell and the ice chest) and the bow (samson post, windlass, anchor roller) are left to the crew
    const zLo = small ? zLo0 : Math.max(zLo0, -0.95), zHi = small ? zHi0 : zHi0 - (tier === 0 ? 0.55 : 1.4);
    const nx = 2 * RADIUS + 1, nz = Math.max(1, Math.round((zHi - zLo) / CELL) + 1), x0 = -RADIUS * CELL;
    const free = new Uint8Array(nx * nz), m = 0.14;
    const smoker = tier === 2 || tier === 3;   // galley.js: the smoker stands on the port side deck aft of the house
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const x = x0 + ix * CELL, z = zLo + iz * CELL;
      if (smoker && x > 0.22 && z > -1.45 && z < -0.2) continue;
      if (inside(x, z) && inside(x + m, z) && inside(x - m, z) && inside(x, z + m) && inside(x, z - m)
        && inside(x + m * 0.72, z + m * 0.72) && inside(x - m * 0.72, z + m * 0.72) && inside(x + m * 0.72, z - m * 0.72) && inside(x - m * 0.72, z - m * 0.72)) free[iz * nx + ix] = 1;
    }
    const lay = { tier, small, nx, nz, x0, z0: zLo, free, zLo, zHi, G, spots: {}, perches: [], comp: null };
    lay.cell = (x, z) => { const ix = Math.round((x - x0) / CELL), iz = Math.round((z - zLo) / CELL); return ix < 0 || iz < 0 || ix >= nx || iz >= nz ? -1 : iz * nx + ix; };
    lay.at = (i) => ({ x: x0 + (i % nx) * CELL, z: zLo + Math.floor(i / nx) * CELL });
    lay.isFree = (x, z) => { const i = lay.cell(x, z); return i >= 0 && lay.comp[i] === 1; };
    lay.nearest = (x, z) => {   // the free cell nearest to (x, z)
      let best = -1, bd = 1e9;
      for (let i = 0; i < free.length; i++) { if (lay.comp[i] !== 1) continue; const c = lay.at(i), d = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z); if (d < bd) { bd = d; best = i; } }
      return best < 0 ? null : lay.at(best);
    };
    // keep only the largest connected region of free cells (a pocket cut off by the house is not somewhere to go)
    const comp = new Uint8Array(free.length), seen = new Uint8Array(free.length); let bestN = 0, bestList = null;
    for (let s = 0; s < free.length; s++) {
      if (!free[s] || seen[s]) continue;
      const stack = [s], list = []; seen[s] = 1;
      while (stack.length) {
        const i = stack.pop(); list.push(i); const ix = i % nx, iz = (i / nx) | 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue; const j = jz * nx + jx; if (free[j] && !seen[j]) { seen[j] = 1; stack.push(j); } }
      }
      if (list.length > bestN) { bestN = list.length; bestList = list; }
    }
    if (bestList) for (const i of bestList) comp[i] = 1;
    lay.comp = comp; lay.n = bestN;
    // places to be
    const houses = G.houses || [], cab = houses[G.cabin || 0] || houses.find((h) => !h.low) || null;
    lay.below = !small && !!cab && !cab.low;   // a boat with a cabin: the cat goes below when it storms
    const ideal = (x, z) => lay.nearest(x, z) || { x: 0, z: (zLo + zHi) / 2 };
    const mid = (zLo + zHi) / 2;
    lay.spots.sun = ideal(0.2, small ? mid : zHi - 0.3);
    lay.spots.night = ideal(cab ? 0.62 : 0, cab ? cab.z0 - 0.45 : mid);
    // the storm spots keep a margin from the rail on the big boats: in a squall the sea runs a hand's breadth under the deck edge
    // there (schooner and three-master, whose house is wide), and the cat must not hide where the waves reach its feet
    const dry = (x, z) => { const g = ideal(x, z); if (small) return g; const sg = x >= 0 ? 1 : -1; let best = null, bd = 1e9;
      for (let i = 0; i < free.length; i++) { if (comp[i] !== 1) continue; const c = lay.at(i); if (!inside(c.x + sg * 1.0, c.z)) continue; const d = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z); if (d < bd) { bd = d; best = c; } }
      return best || g; };
    lay.spots.stormL = dry(cab ? cab.w + 0.4 : 0.5, cab ? (cab.z0 + cab.z1) / 2 : mid);
    lay.spots.stormR = dry(cab ? -(cab.w + 0.4) : -0.5, cab ? (cab.z0 + cab.z1) / 2 : mid);
    // perches for the parrot: the roofs of the deck houses (the crown of the roof, as ship.js draws it), or deck spots on the open boats
    if (!small) for (const h of houses) {
      if (h.low) continue;
      const zm = (h.z0 + h.z1) / 2, len = h.z1 - h.z0, y = crew.deckY(zm, 0) + h.h + 0.065;
      for (const f of len > 1.3 ? [0.28, 0.72] : [0.5]) lay.perches.push({ x: 0, z: h.z0 + len * f, y });
    }
    if (!lay.perches.length) for (const c of [lay.spots.sun, lay.spots.night, lay.spots.stormL]) lay.perches.push({ x: c.x, z: c.z, y: crew.deckY(c.z, c.x) });
    lay.perchStorm = lay.perches.reduce((b, p) => (!b || Math.hypot(p.z - lay.spots.stormL.z, p.x) < Math.hypot(b.z - lay.spots.stormL.z, b.x) ? p : b), null);
    return lay;
  }
  function ensureLayout() {
    const tier = tierNow(), deck = boat.deck || null;
    if (L && L.tier === tier && L.deck === deck) return false;
    L = buildLayout(tier); L.deck = deck; B.path = null; B.goal = null; B.fresh = true;
    return true;
  }

  // ---- paths over the grid: A* on free cells, 8 ways, then the corners cut where the line of sight is clear
  function lineFree(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / (CELL * 0.5)));
    for (let k = 1; k <= n; k++) { if (!L.isFree(lerp(x0, x1, k / n), lerp(z0, z1, k / n))) return false; }
    return true;
  }
  function findPath(x0, z0, x1, z1) {
    const a = L.cell(x0, z0), b0 = L.cell(x1, z1);
    let b = b0; if (b < 0 || L.comp[b] !== 1) { const c = L.nearest(x1, z1); if (!c) return null; b = L.cell(c.x, c.z); }
    let s = a; if (s < 0 || L.comp[s] !== 1) { const c = L.nearest(x0, z0); if (!c) return null; s = L.cell(c.x, c.z); }
    const n = L.free.length, g = new Float32Array(n).fill(1e9), from = new Int32Array(n).fill(-1), closed = new Uint8Array(n), open = [s];
    const bx = b % L.nx, bz = (b / L.nx) | 0; g[s] = 0;
    while (open.length) {
      let bi = 0, bf = 1e9;
      for (let k = 0; k < open.length; k++) { const i = open[k], f = g[i] + Math.hypot((i % L.nx) - bx, ((i / L.nx) | 0) - bz); if (f < bf) { bf = f; bi = k; } }
      const cur = open.splice(bi, 1)[0]; if (cur === b) break; closed[cur] = 1;
      const cx = cur % L.nx, cz = (cur / L.nx) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue; const jx = cx + dx, jz = cz + dz; if (jx < 0 || jz < 0 || jx >= L.nx || jz >= L.nz) continue;
        const j = jz * L.nx + jx; if (L.comp[j] !== 1 || closed[j]) continue;
        if (dx && dz && (L.comp[cz * L.nx + jx] !== 1 || L.comp[jz * L.nx + cx] !== 1)) continue;   // no cutting a corner
        const ng = g[cur] + (dx && dz ? 1.414 : 1); if (ng < g[j]) { g[j] = ng; from[j] = cur; if (!open.includes(j)) open.push(j); }
      }
    }
    if (from[b] < 0 && b !== s) return null;
    const cells = []; for (let i = b; i >= 0; i = from[i]) { cells.push(L.at(i)); if (i === s) break; }
    cells.reverse();
    cells[0] = { x: x0, z: z0 };   // start where we are
    // string pulling: from each point, jump to the furthest one in clear sight
    const out = []; let i = 0;
    while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !lineFree(cells[i].x, cells[i].z, cells[j].x, cells[j].z)) j--; out.push(cells[j]); i = j; }
    return out;
  }

  // ------------------------------------------------------------------------------------------
  // The world around it: player place, weather, birds, dolphins, catches
  // ------------------------------------------------------------------------------------------
  const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
  const E = { aboard: false, px: 0, pz: 0, seated: false, night: false, wet: false, storm: false, heel: 0, pitch: 0, bird: null, birdYaw: 0, marine: false, flash: 0, near: false, camD: 0 };
  let overrides = {};
  function sense(dt) {
    // where the player is on deck, in boat space (by the boat's whole transform, as cabins.js does it: no render needed)
    const m = player.mode, gp = boat.group;
    if (m === 'crew' && !player.indoors && my) { E.aboard = true; E.px = my.lx; E.pz = my.lz; E.seated = false; }
    else if (m === 'helm') { E.aboard = true; E.px = 0; E.pz = -2.0; E.seated = true; }
    else if (m === 'crew') { E.aboard = true; E.px = 0; E.pz = L ? L.spots.night.z : 0; E.seated = true; }   // below: at the hatch, for the pet's purposes
    else E.aboard = false;
    E.heel = gp.rotation.z; E.pitch = -gp.rotation.x;
    E.night = isNight();
    const ws = weather && weather.state ? weather.state : null;
    const rain = ws ? ws.rain : 0, storm = ws ? ws.storm : 0;
    E.wet = rain > 0.35 || storm > 0.4;
    E.flash = ws ? ws.lightning || 0 : 0;
    if (overrides.wet !== undefined) E.wet = overrides.wet;
    if (overrides.flash !== undefined) E.flash = overrides.flash;
    if (overrides.night !== undefined) E.night = overrides.night;
    if (camera) E.camD = camera.position.distanceTo(gp.position);
    // a bird near the boat
    E.bird = null;
    if (birds && birds.nearest && !overrides.noBirds) {
      const b = birds.nearest(gp.position.x, gp.position.z, 34);
      if (b) {   // its place in boat space
        _v.set(b.x - gp.position.x, b.y - gp.position.y, b.z - gp.position.z).applyQuaternion(_q.setFromEuler(gp.rotation).invert());
        E.bird = { x: _v.x, z: _v.z, y: _v.y, d: b.d, air: b.air, id: b.id };
      }
    }
    if (overrides.bird !== undefined) E.bird = overrides.bird;
    // dolphins and whales are in the encounters (their pods swim at the bow and pass the boat)
    let marine = false;
    if (encounters && encounters.active) { const a = encounters.active; marine = a.includes('dolphins') || a.includes('whale'); }
    E.marine = overrides.marine !== undefined ? overrides.marine : marine;
  }
  let catchAt = -1e9, catchFresh = false;
  state.on('catch', () => { if (rec && mode() !== 'guest') { catchFresh = true; catchAt = -1; } });

  // ------------------------------------------------------------------------------------------
  // The brain
  // ------------------------------------------------------------------------------------------
  const B = {
    act: 'idle', t: 0, dur: 3, x: 0, z: 0, yaw: 0, path: null, pi: 0, goal: null, speed: 0, fresh: true,
    lookY: 0, lookX: 0, lookT: 0, gaze: 0, begT: 0, mewT: 0, hideT: 0, watchT: 0, birdGone: 0, lastBird: null, eatT: 0, purrT: 0, soundT: 0,
    perch: 0, hopT: 0, hop: null, ruffleT: 0, squawkT: 0, squawkAt: -1e9, flashed: false, sleepy: 0, petAt: -1e9, mewN: 0, cd: 0, sndN: 0, sndK: '',
    y: 0, greeted: false, wasAboard: false, awayT: 0, nextAct: null, tail: 0.5, dodgeT: 0,
  };
  let gT = 0;   // time, s
  const setAct = (a, dur = 4) => { B.act = a; B.t = 0; B.dur = dur; };
  // A reaction you can read (docs/drafts/phase6-people.md, pet reactions): only when you are aboard and near enough to see it,
  // and each kind at most once in PET.lineCooldown seconds. force: always (naming and feeding are things you just did).
  const lastLine = {};
  let lastSaid = '';
  function speak(kind, force = false) {
    if (!rec || mode() === 'guest') return false;
    if (!force && (!E.aboard || !shown || Math.hypot(B.x - E.px, B.z - E.pz) > 9)) return false;
    if (!force && gT - (lastLine[kind] ?? -1e9) < PET.lineCooldown) return false;
    const s = petLine(rec, kind); if (!s) return false;
    lastLine[kind] = gT; lastSaid = s; say(s, gT);
    return true;
  }
  const sound = (kind, k = 1) => {
    B.sndN++; B.sndK = kind;
    if (!E.near && E.camD > 0) { /* too far to hear: still counted for friends */ }
    const vol = clamp(1 - E.camD / 22, 0, 1) * k; if (vol > 0.04) sfx.pet(kind, vol);
  };
  function goTo(x, z, then, speed = 0.7, dur = 4) {
    B.speed = speed; B.goal = { x, z }; B.nextAct = { a: then, dur };
    const p = findPath(B.x, B.z, x, z);
    if (p && p.length) { B.path = p; B.pi = 0; setAct(speed > 1 ? 'trot' : 'walk', 99); } else { B.path = null; B.goal = null; setAct(then, dur); }
  }
  const spotFor = (name) => L.spots[name];
  const atSpot = (s, r = 0.3) => Math.hypot(B.x - s.x, B.z - s.z) < r;

  function startCatType() { return rec.type === 'parrot'; }

  // ---- cat routine
  function chooseCat() {
    const night = E.night, r = Math.random(), mood = rec.mood;
    if (E.wet && L.below) { const s = L.spots.night; if (atSpot(s, 0.35)) setAct('below', 12); else goTo(s.x, s.z, 'below', 1.3, 12); return; }   // down the hatch until it passes
    if (E.wet) { const s = Math.abs(B.x - L.spots.stormL.x) + Math.abs(B.z - L.spots.stormL.z) < Math.abs(B.x - L.spots.stormR.x) + Math.abs(B.z - L.spots.stormR.z) ? L.spots.stormL : L.spots.stormR; if (atSpot(s, 0.35)) setAct('hide', 12); else goTo(s.x, s.z, 'hide', 1.3, 12); return; }
    if (night) {
      const s = spotFor('night');
      if (!atSpot(s, 0.3)) { goTo(s.x, s.z, 'sleep', 0.6, rnd(70, 150)); return; }
      if (r < 0.8) { setAct('sleep', rnd(60, 150)); return; }
      setAct(r < 0.9 ? 'stretch' : 'sit', 3 + r * 4); return;
    }
    // by day: sleep in the sun, wander, sit and look, stretch
    const ppl = E.aboard && !E.seated;
    if (ppl && mood > 0.45 && r < 0.2 && Math.hypot(B.x - E.px, B.z - E.pz) > 2.2) { const t = nearPlayer(0.9); goTo(t.x, t.z, 'sit', 0.8, rnd(8, 16)); return; }
    if (r < 0.2 + (mood < 0.35 ? 0.15 : 0)) { const s = spotFor('sun'); if (atSpot(s, 0.3)) setAct('sleep', rnd(40, 100)); else goTo(s.x, s.z, 'sleep', 0.6, rnd(40, 100)); return; }
    if (r < 0.5) { const c = randomCell(); goTo(c.x, c.z, Math.random() < 0.5 ? 'sit' : 'idle', 0.7, rnd(4, 10)); return; }
    if (r < 0.7) { setAct('sit', rnd(8, 18)); return; }
    if (r < 0.8) { setAct('stretch', 2.6); return; }
    setAct('idle', rnd(3, 7));
  }
  function randomCell() {
    for (let k = 0; k < 30; k++) { const i = (Math.random() * L.free.length) | 0; if (L.comp[i] === 1) return L.at(i); }
    return { x: B.x, z: B.z };
  }
  function nearPlayer(dist) {   // a free spot about `dist` from the player, on the side the pet is on
    const a = Math.atan2(B.x - E.px, B.z - E.pz);
    for (const da of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) { const x = E.px + Math.sin(a + da) * dist, z = E.pz + Math.cos(a + da) * dist; if (L.isFree(x, z)) return { x, z }; }
    return L.nearest(E.px, E.pz) || { x: B.x, z: B.z };
  }

  // ---- parrot routine
  function chooseParrot() {
    const r = Math.random();
    const perches = L.perches; if (!perches.length) return;
    const here = perches[B.perch] || perches[0];
    if (E.wet) { const p = L.perchStorm || here; const i = perches.indexOf(p); if (i !== B.perch) { hopTo(i); return; } setAct('perch', 14); B.puff = 1; return; }
    if (E.night) { setAct('sleep', rnd(60, 150)); return; }
    if (r < 0.14 && perches.length > 1) { let i = B.perch; while (i === B.perch) i = (Math.random() * perches.length) | 0; hopTo(i); return; }
    if (r < 0.3) { setAct('ruffle', 1.4); return; }
    setAct('perch', rnd(5, 12));
  }
  function hopTo(i, startle = false) {
    const p = L.perches[i]; if (!p) return;
    const from = L.perches[B.perch] || p;
    B.hop = { fx: B.x, fz: B.z, fy: B.y, tx: p.x, tz: p.z, ty: p.y, t: 0, d: Math.max(0.5, 0.5 + Math.hypot(p.x - B.x, p.z - B.z) * 0.15), to: i };
    void from; setAct('fly', B.hop.d + 0.1); if (startle) sound('squawk', 0.8); else sound('chirp', 0.5);
  }

  // ---- the part of the brain that reacts
  function react(dt) {
    const parrot = startCatType();
    const mood = rec.mood;
    const dPlayer = E.aboard ? Math.hypot(B.x - E.px, B.z - E.pz) : 99;
    // a catch: the cat comes to beg, the parrot cries out
    if (catchFresh) {
      catchFresh = false; rec.mood = clamp(rec.mood + PET.catchMood, 0, 1);
      if (E.aboard && !(E.wet && !parrot)) {
        speak('catch');
        if (parrot) { setAct('squawk', 1.6); sound('squawk', 0.7); }
        else {
          B.begT = 16; B.mewN = 0; B.mewT = 0.8;
          if (E.seated) { const t = nearPlayer(1.1); const c = L.nearest(Math.min(Math.max(t.x, -0.9), 0.9), Math.max(t.z, L.zLo)) || t; goTo(c.x, c.z, 'beg', 1.4, 16); }
          else { const t = nearPlayer(0.75); goTo(t.x, t.z, 'beg', 1.4, 16); }
        }
      }
    }
    if (B.act === 'beg') { B.begT -= dt; if (B.begT <= 0) setAct('idle', 2); }
    // seabirds near: watch and chatter
    const b = E.bird;
    if (b && !E.wet) {
      B.birdGone = 0; B.lastBird = b;
      const watchers = ['idle', 'sit', 'walk', 'sleep', 'stretch', 'perch', 'ruffle'];
      if (parrot) {
        if (watchers.includes(B.act) && B.act !== 'sleep') { B.watchT = 4; if (b.d < 20) speak('birds'); }
        if (b.d < 12 && b.air === false && B.squawkAt < gT - 25) { B.squawkAt = gT; B.ruffleT = 1; setAct('ruffle', 1.4); sound('chirp', 0.6); }
      } else if (watchers.includes(B.act) && !(B.act === 'sleep' && b.d > 12)) {
        if (B.act !== 'watch') { B.path = null; B.goal = null; setAct('watch', 9); B.watchT = 0; if (b.d < 20) speak('birds'); }
      }
    } else B.birdGone += dt;
    if (B.act === 'watch' && B.birdGone > 3) setAct('idle', 1.5);
    // dolphins and whales: the parrot squawks and bobs, the cat looks
    if (E.marine && gT - B.squawkAt > 6) {
      B.squawkAt = gT;
      if (parrot) { B.squawkT = 2.2; sound('squawk', 1); if (B.act !== 'fly') setAct('squawk', 2.4); } else if (B.act === 'idle' || B.act === 'sit') { setAct('watch', 6); B.birdGone = 0; }
    }
    // lightning startles the parrot to another perch
    if (parrot && E.flash > 0.5 && !B.flashed && B.act !== 'fly' && L.perches.length > 1) { B.flashed = true; let i = B.perch; while (i === B.perch) i = (Math.random() * L.perches.length) | 0; hopTo(i, true); }
    if (E.flash < 0.2) B.flashed = false;
    // rain: hide (the cat), huddle on the sheltered perch (the parrot)
    if (E.wet && !B.wasWet) speak('storm');
    B.wasWet = E.wet;
    if (E.wet && B.act !== 'hide' && B.act !== 'below' && B.act !== 'fly' && !(B.nextAct && (B.nextAct.a === 'hide' || B.nextAct.a === 'below')) && !(parrot && B.act === 'perch' && B.perch === L.perches.indexOf(L.perchStorm))) {
      B.nextAct = null; B.path = null; B.goal = null; B.act = 'idle'; B.t = B.dur;   // drop what it was doing: choose again (and it will hide)
    }
    if (!E.wet && B.act === 'below') { B.hideT = 0; setAct('stretch', 2.6); }   // the squall has passed: it comes up the hatch
    if (!E.wet && B.act === 'hide') { B.hideT += dt; if (B.hideT > 14) { B.hideT = 0; setAct('stretch', 2.6); } } else if (B.act !== 'hide') B.hideT = 0;
    // you step on deck after a while away: it comes to say hello
    if (E.aboard && !B.wasAboard && B.awayT > 25 && mood > 0.4 && !E.wet && !E.night && !parrot && ['idle', 'sit', 'sleep', 'walk', 'stretch'].includes(B.act)) {
      const t = nearPlayer(0.8); goTo(t.x, t.z, 'sit', 1.3, 8); sound('mew', 0.8);
    }
    B.awayT = E.aboard ? 0 : B.awayT + dt; B.wasAboard = E.aboard;
    // you walk into it: it moves aside
    if (!parrot && E.aboard && !E.seated && dPlayer < 0.42 && B.act !== 'hide' && B.act !== 'beg' && B.act !== 'purr' && B.act !== 'eat' && B.act !== 'trot' && B.dodgeT <= 0) {
      B.dodgeT = 1.2; const a = Math.atan2(B.x - E.px, B.z - E.pz) || 0;
      for (const da of [0, 0.8, -0.8, 1.6, -1.6]) { const x = B.x + Math.sin(a + da) * 1.0, z = B.z + Math.cos(a + da) * 1.0; if (L.isFree(x, z)) { goTo(x, z, 'idle', 1.3, 2); break; } }
    }
    B.dodgeT = Math.max(0, B.dodgeT - dt);
  }

  // ---- movement
  function walk(dt) {
    if (!B.path) return;
    const p = B.path[B.pi]; if (!p) { B.path = null; return; }
    const dx = p.x - B.x, dz = p.z - B.z, d = Math.hypot(dx, dz);
    const slow = 1 - 0.35 * clamp(Math.abs(E.heel) / 0.3, 0, 1);   // careful in a heel
    const v = B.speed * slow, step = v * dt;
    if (d <= Math.max(step, 0.03)) { B.x = p.x; B.z = p.z; B.pi++; if (B.pi >= B.path.length) { B.path = null; B.goal = null; const n = B.nextAct || { a: 'idle', dur: 3 }; B.nextAct = null; setAct(n.a, n.dur); } return; }
    B.x += dx / d * step; B.z += dz / d * step;
    const want = Math.atan2(dx, dz); B.yaw += clamp(wrapPi(want - B.yaw), -7 * dt, 7 * dt);
  }
  function turnToward(wx, wz, rate, dt) { const want = Math.atan2(wx - B.x, wz - B.z); B.yaw += clamp(wrapPi(want - B.yaw), -rate * dt, rate * dt); }

  // ---- one step of the cat or parrot
  function brain(dt, t) {
    const parrot = startCatType();
    if (B.fresh) {   // first placement: where it would be now
      B.fresh = false; B.path = null; B.goal = null; B.hop = null;
      if (parrot) { const pi = E.night ? 0 : Math.min(L.perches.length - 1, 1); B.perch = Math.max(0, pi); const p = L.perches[B.perch]; B.x = p.x; B.z = p.z; B.y = p.y; B.yaw = Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1); setAct('perch', 3); }
      else { const s = E.night ? L.spots.night : L.spots.sun; B.x = s.x; B.z = s.z; B.y = crew.deckY(s.z, s.x); B.yaw = rnd(-3, 3); setAct(E.night ? 'sleep' : 'idle', 3); B.t = 99; }
    }
    // the cat stays on free cells; if the deck changed under it, it is put on the nearest one
    if (!parrot && !L.isFree(B.x, B.z)) { const c = L.nearest(B.x, B.z); if (c) { B.x = c.x; B.z = c.z; B.path = null; B.goal = null; setAct('idle', 1); } }
    B.t += dt;
    if ((B.act === 'walk' || B.act === 'trot') && !B.path) setAct('idle', 1);
    react(dt);
    if (B.act === 'trot' || B.act === 'walk') walk(dt);
    else if (B.act === 'fly' && B.hop) {
      const h = B.hop; h.t += dt; const u = clamp(h.t / h.d, 0, 1), e = u * u * (3 - 2 * u);
      B.x = lerp(h.fx, h.tx, e); B.z = lerp(h.fz, h.tz, e); B.y = lerp(h.fy, h.ty, e) + Math.sin(u * Math.PI) * 0.45;
      B.yaw += clamp(wrapPi(Math.atan2(h.tx - h.fx, h.tz - h.fz) - B.yaw), -9 * dt, 9 * dt);
      if (u >= 1) { B.perch = h.to; B.hop = null; B.x = h.tx; B.z = h.tz; B.y = h.ty; setAct('perch', rnd(4, 9)); B.puff = 0.6; }
    }
    // activity timers: act ends -> choose again
    if (B.act !== 'walk' && B.act !== 'trot' && B.act !== 'fly' && B.t >= B.dur) {
      if (B.act === 'stretch' && !parrot) { const n = Math.random(); if (n < 0.5) setAct('sit', rnd(6, 12)); else setAct('idle', rnd(2, 4)); }
      else if (B.act === 'eat') { setAct('sit', rnd(6, 10)); }
      else if (B.act === 'purr') { setAct('sit', rnd(8, 14)); }
      else if (parrot) chooseParrot();
      else chooseCat();
    }
    if (!parrot) {
      B.y = crew.deckY(B.z, B.x) + (PET_HOOKS.bedLift && Math.abs(B.x - L.spots.night.x) < 0.16 && Math.abs(B.z - L.spots.night.z) < 0.16 ? PET_HOOKS.bedLift(L.tier) : 0);   // (curled up in its bed)
      // face what it watches or whom it begs from
      if (B.act === 'watch' && E.bird) turnToward(E.bird.x, E.bird.z, 3, dt);
      else if (B.act === 'watch' && E.marine) { B.yaw += clamp(wrapPi((E.heel >= 0 ? 1 : -1) * Math.PI / 2 - B.yaw), -2 * dt, 2 * dt); }
      else if ((B.act === 'beg' || B.act === 'purr' || B.act === 'eat') && E.aboard) turnToward(E.px, E.pz, B.act === 'beg' ? 4 : 2.5, dt);
      else if ((B.act === 'sit' || B.act === 'idle') && E.aboard && rec.mood > 0.5 && dPlayerNow() < 2.6) turnToward(E.px, E.pz, 1.2, dt);
    } else {
      if (B.act !== 'fly') { const p = L.perches[B.perch]; if (p) { B.x = p.x; B.z = p.z; B.y = p.y; } }
      if (E.aboard && B.act !== 'fly' && B.act !== 'sleep') { const dd = Math.hypot(E.px - B.x, E.pz - B.z); if (dd < 4.5 && !E.seated) { const want = Math.atan2(E.px - B.x, E.pz - B.z); B.yaw += clamp(wrapPi(want - B.yaw), -1.6 * dt, 1.6 * dt); } else if (B.act === 'watch' && E.bird) turnToward(E.bird.x, E.bird.z, 2, dt); }
    }
    // mood and hunger move on with the days
    ageBy(dt / DAY_SECONDS);
    // it makes small noises: a mew now and then when it begs, a purr in your lap
    B.soundT -= dt;
    if (B.act === 'beg' && !B.path) { B.mewT -= dt; if (B.mewT <= 0 && B.mewN < 4) { B.mewT = rnd(2.2, 3.6); B.mewN++; sound(B.mewN === 1 ? 'meow' : 'mew', 0.9); } }
    if (B.act === 'watch' && !parrot) { B.mewT -= dt; if (B.mewT <= 0 && E.bird && E.bird.d < 22) { B.mewT = rnd(5, 9); sound('chatter', 0.8); } }
    if (B.act === 'purr') { B.purrT -= dt; if (B.purrT <= 0 && rec.mood > 0.45) { B.purrT = 1.5; sound('purr', 0.7); } }
    if (B.act === 'squawk') { /* the cry itself is made where it starts */ }
  }
  const dPlayerNow = () => (E.aboard ? Math.hypot(B.x - E.px, B.z - E.pz) : 99);

  // ------------------------------------------------------------------------------------------
  // Posing and placing
  // ------------------------------------------------------------------------------------------
  const want = {};
  function wantFor(actName) {
    const parrot = rec ? rec.type === 'parrot' : false, mood = rec ? rec.mood : 0.6;
    for (const k in want) delete want[k];
    // where it looks: at what it watches, at you when it is fond of you, otherwise about
    let ly = 0, lx = 0;
    const toYaw = (px, pz) => clamp(wrapPi(Math.atan2(px - B.x, pz - B.z) - B.yaw), -1.3, 1.3);
    if (actName === 'watch' && E.bird) { ly = toYaw(E.bird.x, E.bird.z); lx = clamp(-Math.atan2(E.bird.y - 0.3, Math.max(1, E.bird.d)) * 0.8, -0.5, 0.2); }
    else if (E.aboard && (actName === 'beg' || actName === 'purr' || actName === 'eat' || ((actName === 'sit' || actName === 'idle') && mood > 0.5 && dPlayerNow() < 3))) { ly = toYaw(E.px, E.pz); lx = actName === 'beg' ? -0.5 : -0.1; }
    else if (actName !== 'sleep' && actName !== 'hide') { B.lookT -= B.dtLast || 0.016; if (B.lookT <= 0) { B.lookT = rnd(1.5, 4.5); B.gaze = rnd(-0.9, 0.9); B.gazeX = rnd(-0.2, 0.2); } ly = B.gaze; lx = B.gazeX || 0; }
    want.lookY = ly; want.lookX = lx;
    want.wag = clamp(0.08 + mood * 0.55, 0, 1); want.tailUp = clamp(0.15 + mood * 0.8, 0, 1);
    want.brace = clamp(Math.abs(E.heel) / 0.3, 0, 1);
    if (!parrot) {
      switch (actName) {
        case 'walk': want.walk = 0.7; break;
        case 'trot': want.walk = 1.2; break;
        case 'sit': want.post = 'sit'; break;
        case 'sleep': want.post = 'sleep'; want.wag = 0; break;
        case 'stretch': want.post = 'stretch'; break;
        case 'beg': want.post = 'sit'; want.beg = 1; want.wag = 0.8; break;
        case 'watch': want.post = 'sit'; want.wag = 0.95; want.tailUp = 0.15; break;
        case 'hide': want.post = 'crouch'; want.ears = 1; want.wag = 0; want.tailUp = 0; break;
        case 'eat': want.post = 'eat'; break;
        case 'purr': want.post = 'sit'; want.purr = 1; want.wag = 0.2; break;
        default: break;
      }
    } else {
      switch (actName) {
        case 'sleep': want.post = 'sleep'; break;
        case 'fly': want.post = 'fly'; want.flap = 1; break;
        case 'squawk': want.squawk = 1; want.bob = 1; break;
        case 'ruffle': want.ruffle = 1; break;
        case 'eat': want.bob = 1; want.lookX = 0.4; break;
        case 'purr': want.bob = 0.4; want.lookY = ly * 0.3; break;
        case 'watch': want.bob = 0.4; break;
        case 'beg': want.bob = 0.6; break;
        default: if (B.puff > 0.01) want.puff = B.puff; break;
      }
      if (E.wet && actName === 'perch') want.puff = 1;
    }
    return want;
  }

  const _e = new THREE.Euler();
  function place(dt) {
    if (!rig) return;
    const parrot = rec.type === 'parrot', r = rig.root;
    const y = parrot ? B.y : crew.deckY(B.z, B.x);
    r.position.set(B.x, y + 0.001, B.z);
    // follow the slope of the deck (it rises toward the bow), lean a little against the heel
    let rx = 0, rz = 0;
    if (!parrot) {
      const s = (crew.deckY(B.z + 0.15, B.x) - crew.deckY(B.z - 0.15, B.x)) / 0.3, cy = Math.cos(B.yaw), sy = Math.sin(B.yaw);
      rx = -Math.atan(s * cy); rz = Math.atan(s * sy) * 0.0;
    }
    const heel = E.heel * (parrot ? 0.0 : 0.4);
    _e.set(rx + heel * Math.sin(B.yaw), B.yaw, rz - heel * Math.cos(B.yaw), 'YXZ');
    r.rotation.copy(_e);
    // the treat on the deck in front of the eating cat
    rig.treat.visible = B.act === 'eat' && B.eatT > 0.3;
    if (rig.treat.visible) rig.treat.position.set(0, 0.03, 0.2 / SCALE.cat * 1.0);
  }

  // ------------------------------------------------------------------------------------------
  // The guest: draws the host's pet (sharedW.pet in the host's presence) on the host's boat
  // ------------------------------------------------------------------------------------------
  const G = { has: false, type: '', coat: 0, name: '', x: 0, z: 0, yaw: 0, y: 0, act: 'idle', mood: 0.6, tx: 0, tz: 0, ty: 0, tyaw: 0, sndN: -1, fresh: true, perch: false };
  function readHost() {
    const hp = net && net.hostPresence ? net.hostPresence() : null, p = hp && hp.w && typeof hp.w === 'object' ? hp.w.pet : null;
    if (!p || (p.k !== 'c' && p.k !== 'p')) { G.has = false; return; }
    const type = p.k === 'c' ? 'cat' : 'parrot', coat = clamp(Math.round(+p.c || 0), 0, COAT_NAMES[type].length - 1);
    if (!G.has || G.type !== type || G.coat !== coat) { G.fresh = true; }
    G.has = true; G.type = type; G.coat = coat; G.name = cleanName(p.n);
    G.tx = clamp(+p.x || 0, -3, 3); G.tz = clamp(+p.z || 0, -6, 16); G.ty = clamp((+p.h || 0) / 100, 0, 3); G.tyaw = clamp(+p.f || 0, -7, 7);
    G.act = ACT_NAME[clamp(p.a | 0, 0, ACT_NAME.length - 1)] || 'idle'; G.mood = clamp((+p.m || 0) / 100, 0, 1); G.perch = type === 'parrot'; G.hungry = p.u === 1;
    if (Number.isFinite(p.e) && p.e !== G.sndN) { if (G.sndN >= 0) { const kinds = ['meow', 'mew', 'purr', 'chatter', 'squawk', 'whistle', 'chirp']; const kk = kinds[p.s | 0]; if (kk) { const vol = clamp(1 - (E.camD || 0) / 22, 0, 1); if (vol > 0.04) sfx.pet(kk, vol * 0.9); } } G.sndN = p.e; }
  }
  const KINDS = ['meow', 'mew', 'purr', 'chatter', 'squawk', 'whistle', 'chirp'];
  function updateGuest(dt) {
    readHost();
    const gs = G;
    if (!gs.has) { if (rig) { rig.root.visible = false; } shown = false; return; }
    // build the model for the host's pet (not our own record)
    const key = gs.type + ':' + gs.coat;
    if (rigKey !== 'guest:' + key) { if (rig) { group.remove(rig.root); rig.mesh.geometry.dispose(); rig.mesh.skeleton.dispose(); } rig = buildPet(gs.type, gs.coat); rig.root.scale.setScalar(SCALE[gs.type]); group.add(rig.root); rigKey = 'guest:' + key; G.fresh = true; }
    if (G.fresh) { G.x = G.tx; G.z = G.tz; G.y = G.ty; G.yaw = G.tyaw; G.fresh = false; }
    const k = Math.min(1, dt * 9);
    G.x += (G.tx - G.x) * k; G.z += (G.tz - G.z) * k; G.y += (G.ty - G.y) * k; G.yaw += wrapPi(G.tyaw - G.yaw) * k;
    B.x = G.x; B.z = G.z; B.y = G.type === 'parrot' ? G.y : crew.deckY(G.z, G.x); B.yaw = G.yaw;
    const moving = Math.hypot(G.tx - G.x, G.tz - G.z) > 0.02;
    const act = (G.act === 'walk' || G.act === 'trot') && !moving ? 'idle' : G.act;
    B.act = act; if (act === 'eat') B.eatT += dt; else B.eatT = 0;
    const saveRec = rec; rec = { type: gs.type, coat: gs.coat, name: gs.name, mood: gs.mood, fed: 0.7, day: 1 };
    sense(dt);
    const w = wantFor(act);
    rig.root.visible = (camera ? E.camD < HIDE_DIST : true) && act !== 'below'; shown = rig.root.visible;
    if (shown) { place(dt); rig.anim.update(dt, w); }
    rec = saveRec;
  }
  let shown = false;

  // ------------------------------------------------------------------------------------------
  // Per frame
  // ------------------------------------------------------------------------------------------
  let pubT = 0, saveT = 0;
  function ageBy(dd) { ageRec(rec, dd); }
  function update(dt, t) {
    gT = t ?? gT + dt;
    dt = clamp(dt, 0, 0.1); B.dtLast = dt;
    if (mode() === 'guest') { if (rec && rigKey && !rigKey.startsWith('guest:')) { /* our own model waits */ } updateGuest(dt); return; }
    if (rigKey.startsWith('guest:')) { if (rig) { group.remove(rig.root); rig = null; } rigKey = ''; }   // back to our own (solo or host)
    sync();
    if (!rec || !rig) { shown = false; if (sharedW && mode() === 'host' && sharedW.pet) delete sharedW.pet; return; }
    ensureLayout();
    sense(dt);
    const near = !camera || E.camD < HIDE_DIST;
    brain(dt, gT);
    const up = near && B.act !== 'below';   // below decks it is not drawn (view() says shown false, act below)
    rig.root.visible = up; shown = up;
    if (B.act === 'eat') B.eatT += dt; else B.eatT = 0;
    if (B.puff > 0) B.puff = Math.max(0, B.puff - dt * 0.4);
    if (near) { place(dt); rig.anim.update(dt, wantFor(B.act)); }
    // tell the friends (host only), keep the record, and the prompt
    if (mode() === 'host' && sharedW) {
      const p = sharedW.pet || (sharedW.pet = {});
      p.k = rec.type === 'cat' ? 'c' : 'p'; p.c = rec.coat; p.n = rec.name; p.x = Math.round(B.x * 100) / 100; p.z = Math.round(B.z * 100) / 100; p.f = Math.round(B.yaw * 100) / 100;
      p.h = Math.round((rec.type === 'parrot' ? B.y : 0) * 100); p.a = ACT[B.act] ?? 0; p.m = Math.round(rec.mood * 100); p.e = B.sndN; p.s = Math.max(0, KINDS.indexOf(B.sndK)); p.u = rec.fed < PET.hungryBelow ? 1 : 0;
    } else if (sharedW && sharedW.pet) delete sharedW.pet;
    saveT += dt; if (saveT > 20) { saveT = 0; if (rec) state.g.pet = rec; }
  }

  // ------------------------------------------------------------------------------------------
  // What you do: buy, name, pet, feed
  // ------------------------------------------------------------------------------------------
  function buy(type, name = '', coat = null) {
    if (mode() === 'guest') return { ok: false, reason: 'Only the host can bring a pet aboard.' };
    if (rec) return { ok: false, reason: `${rec.name || (rec.type === 'cat' ? 'Your cat' : 'Your parrot')} is aboard already. A boat has room for one pet.` };
    if (!PET_PRICE[type]) return { ok: false, reason: 'Nothing like that is for sale.' };
    const price = PET_PRICE[type];
    if (state.g.money < price) return { ok: false, reason: `Not enough money: it costs ${price} coins and you have ${state.g.money}.` };
    const n = COAT_NAMES[type].length, c = coat == null ? (Math.random() * n) | 0 : clamp(coat | 0, 0, n - 1);
    state.g.money -= price; state.emit('money', state.g.money);
    rec = { type, coat: c, name: cleanName(name), mood: 0.55, fed: 0.7, day: state.g.day | 0 };
    state.g.pet = rec; state.emit('change'); state.save();
    sync(true); B.fresh = true;
    return { ok: true };
  }
  function rename(name) {
    if (!rec) return { ok: false, reason: 'You have no pet to name.' };
    const n = cleanName(name); if (!n) return { ok: false, reason: 'A name needs at least one letter.' };
    rec.name = n; state.g.pet = rec; state.emit('change'); state.save();
    return { ok: true, name: n };
  }
  const label = () => (rec ? (rec.name || (rec.type === 'cat' ? 'the ship\'s cat' : 'the ship\'s parrot')) : '');
  const smallFish = () => {
    let best = null;
    for (const f of state.g.bag) if (!f.loot && f.weight <= FEED_KG && (!best || f.weight < best.weight)) best = f;
    return best;
  };
  function petIt() {
    if (!rec) return false;
    const parrot = rec.type === 'parrot', hungry = rec.fed < PET.hungryBelow;
    rec.mood = clamp(rec.mood + (gT - B.petAt > 20 ? PET.petMood : PET.petMoodSoon), 0, 1);
    B.petAt = gT; B.path = null; B.goal = null; B.purrT = 0;
    if (parrot) { setAct('purr', 3); sound('whistle', 0.8); say(`${label()} bobs and whistles back.`, gT); }
    else { setAct('purr', 4); say(hungry && !smallFish() ? `${label()} purrs, then sniffs your hands. A small fish from the bag would go down well.` : `${label()} purrs.`, gT); }
    state.g.pet = rec;
    return true;
  }
  function feedIt(given = null) {
    if (!rec) return false;
    const parrot = rec.type === 'parrot', f = parrot || given ? null : smallFish();   // the parrot eats fruit and seed from the ship's stores
    if (given && !parrot) { rec.fed = 1; rec.mood = clamp(rec.mood + PET.feedMood, 0, 1); B.petAt = gT; B.path = null; B.goal = null; state.g.pet = rec; setAct('eat', 3.2); B.eatT = 0; lastSaid = petLine(rec, 'fed', given); say(lastSaid, gT); sound('mew', 0.8); return true; }
    if (!parrot && !f) { say(`You have no small fish to spare. ${label()} would take one under ${FEED_KG} kg.`, gT); return false; }
    if (f) state.removeFish([f.id]);
    rec.fed = 1; rec.mood = clamp(rec.mood + PET.feedMood, 0, 1); B.petAt = gT; B.path = null; B.goal = null; state.g.pet = rec;
    setAct('eat', 3.2); B.eatT = 0;
    speak('fed', true); if (f) { lastSaid = petLine(rec, 'fed', f.name); say(lastSaid, gT); }
    sound(rec.type === 'parrot' ? 'chirp' : 'mew', 0.8);
    state.save();
    return true;
  }

  // ---- E beside it (hooks wrap whatever is set, cabins.js goes outside this one)
  let nameDialog = null, promptKind = '';
  const reachOf = () => (((rec && mode() !== 'guest') || (mode() === 'guest' && G.has)) && rig && shown && E.aboard && !E.seated ? Math.hypot(B.x - E.px, B.z - E.pz) : 99);
  // a guest: pet or feed the host's pet (the host's record changes; the cat's fish comes from the guest's own bag)
  const gLabel = () => G.name || (G.type === 'cat' ? 'the ship\'s cat' : 'the ship\'s parrot');
  function guestPetAct(kind) {
    const C = coopHub.inst; if (!C) return;
    if (kind === 'feed') {
      const f = G.type === 'parrot' ? null : smallFish();
      if (G.type !== 'parrot' && !f) { say(`You have no small fish to spare. ${gLabel()} would take one under ${FEED_KG} kg.`, gT); return; }
      if (f) state.removeFish([f.id]);
      C.send('pet', { a: 'feed', n: f ? String(f.name).slice(0, 40) : '' });
      say(f ? `You give ${gLabel()} the ${String(f.name).toLowerCase()}.` : `You give ${gLabel()} some fruit and seed.`, gT);
    } else { C.send('pet', { a: 'pet' }); say(G.type === 'parrot' ? `${gLabel()} bobs and whistles at you.` : `${gLabel()} purrs.`, gT); }
  }
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (!req || req.k !== 'pet' || mode() !== 'host' || !rec) return;
    if (req.a === 'feed') feedIt(typeof req.n === 'string' && req.n ? req.n : null) || petIt(); else petIt();
  });
  let otherI = player.onInteract || null, otherN = player.onNear || null;
  const mineI = (t) => {
    if (promptKind && player.prompt && player.prompt === promptText()) {
      if (mode() === 'guest') guestPetAct(promptKind); else if (promptKind === 'name') openNameDialog(); else if (promptKind === 'feed') feedIt(); else petIt();
      return true;
    }
    return otherI ? otherI(t) : false;
  };
  const promptText = () => { const L = mode() === 'guest' ? gLabel() : label(); return promptKind === 'name' ? `E name ${L}` : promptKind === 'feed' ? `E feed ${L}` : `E pet ${L}`; };
  const mineN = () => {
    if (otherN) otherN();
    promptKind = '';
    const gst = mode() === 'guest';
    if ((!rec && !gst) || player.mode !== 'crew' || player.indoors || reachOf() > REACH) return;
    const p = player.prompt || '';
    // a seat, the hatch or a deck fitting comes first; the pot prompt (activities.js, a general "over the side") yields to the pet
    // once you stand within reach of it (REACH is under 1.2 m, so you are next to it; the pot prompt works everywhere else on deck)
    if (player.near?.shore || player.near?.ladderDown) return;
    if (!isPlainPrompt(p, 'E set a pot over the side')) return;
    promptKind = gst ? (G.hungry && (G.type === 'parrot' || smallFish()) ? 'feed' : 'pet') : !rec.name ? 'name' : rec.fed < PET.hungryBelow && (rec.type === 'parrot' || smallFish()) ? 'feed' : 'pet';
    player.prompt = promptText();
    if (crew) crew.prompt = player.prompt;
  };
  Object.defineProperty(player, 'onInteract', { configurable: true, get: () => mineI, set: (f) => { otherI = f; } });
  Object.defineProperty(player, 'onNear', { configurable: true, get: () => mineN, set: (f) => { otherN = f; } });

  // ---- the naming dialog (the pet's own prompt): a short text field
  function openNameDialog() {
    if (nameDialog || !rec) return;
    injectCss();
    const root = document.createElement('div'); root.className = 'twp-dlg';
    root.innerHTML = `<div class="twp-card" role="dialog" aria-label="Name your ${rec.type === 'cat' ? 'cat' : 'parrot'}"><b>What will you call the ship's ${rec.type === 'cat' ? 'cat' : 'parrot'}?</b>
      <input type="text" maxlength="${NAME_MAX}" placeholder="A short name" autocomplete="off" spellcheck="false" aria-label="Name"><span class="twp-help">Up to ${NAME_MAX} letters. Enter to keep it, Esc to leave it for now.</span>
      <div class="twp-row"><button data-go>Keep this name</button><button data-no>Not yet</button></div></div>`;
    const input = root.querySelector('input'), close = () => { root.remove(); nameDialog = null; };
    const done = () => { const r = rename(input.value); if (r.ok) { lastSaid = `${r.name} it is. ${petLine(rec, 'named')}`; say(lastSaid, gT); close(); } else { input.classList.add('bad'); root.querySelector('.twp-help').textContent = r.reason; } };
    root.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Enter') { e.preventDefault(); done(); } else if (e.code === 'Escape') { e.preventDefault(); close(); } });
    for (const ev of ['pointerdown', 'mousedown', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => e.stopPropagation());
    root.querySelector('[data-go]').addEventListener('click', done); root.querySelector('[data-no]').addEventListener('click', close);
    root.addEventListener('click', (e) => { if (e.target === root) close(); });
    document.body.appendChild(root); nameDialog = root;
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* no pointer lock */ }
    setTimeout(() => input.focus(), 0);
  }

  // ------------------------------------------------------------------------------------------
  // The market tab: buy a pet, name it, rename it
  // ------------------------------------------------------------------------------------------
  let draft = '', pickCoat = { cat: 0, parrot: 0 };
  const INFO = {
    cat: { title: 'Ship\'s cat', text: 'Keeps the deck warm. Sleeps in the sun by day and by the hatch at night, hides from storms, and comes to see what you have caught.' },
    parrot: { title: 'Parrot', text: 'Came off a trader\'s boat. Sits on the cabin roof, squawks at dolphins and whales, and does not care for thunder.' },
  };
  function renderTab() {
    const me = mode() === 'guest';
    if (rec) {
      const kind = rec.type === 'cat' ? 'cat' : 'parrot';
      return `<div class="twp-tab"><div class="twp-own"><b>${rec.name ? esc(rec.name) : `Your ${kind}`}</b><span>${esc(COAT_NAMES[rec.type][rec.coat])} ${kind} · aboard since day ${rec.day}</span>
        <span>Mood: ${moodWord(rec.mood)} · ${hungerWord(rec.fed)}</span></div>
        <p class="twp-p">Press E beside ${rec.name ? esc(rec.name) : 'it'} on deck to pet it. When it is hungry, E ${rec.type === 'cat' ? 'gives it a small fish from your bag' : 'gives it fruit and seed from the ship\'s stores'}. A boat has room for one pet.</p>
        <label class="twp-l">${rec.name ? 'A new name' : 'Give it a name'}<input type="text" class="twp-in" data-key="pet-name" maxlength="${NAME_MAX}" value="${esc(draft)}" placeholder="Up to ${NAME_MAX} letters" autocomplete="off" spellcheck="false"></label>
        <button class="go" data-act="pet-rename" data-key="pet-rename">${rec.name ? 'Change the name' : 'Keep this name'}</button></div>`;
    }
    const card = (type) => {
      const price = PET_PRICE[type], can = state.g.money >= price && !me, I = INFO[type];
      const coats = COAT_NAMES[type].map((n, i) => `<button class="twp-coat${pickCoat[type] === i ? ' on' : ''}" data-act="pet-coat" data-type="${type}" data-coat="${i}" data-key="pc-${type}${i}" aria-pressed="${pickCoat[type] === i}">${esc(n)}</button>`).join('');
      return `<div class="twm-row">${toolPic(type)}<div class="twm-name"><b>${I.title}</b><span>${I.text}</span><span class="twp-coats">${coats}</span></div>
        <div class="twm-val${can ? '' : ' dim'}">${price}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="pet-buy" data-type="${type}" data-key="pb-${type}">Bring aboard</button></div>`;
    };
    return `<div class="twp-tab"><p class="twp-p">A pet is good company on a long passage. A boat has room for one, and it wants a small fish now and then.</p>
      <label class="twp-l">Name (you can leave it for later)<input type="text" class="twp-in" data-key="pet-name" maxlength="${NAME_MAX}" value="${esc(draft)}" placeholder="Up to ${NAME_MAX} letters" autocomplete="off" spellcheck="false"></label>
      <div class="twm-rows">${card('cat')}${card('parrot')}</div>${me ? '<p class="twp-p">Only the host can bring a pet aboard. You can enjoy theirs.</p>' : ''}</div>`;
  }
  function actTab(a, d) {
    if (a === 'pet-coat') { pickCoat[d.type] = d.coat | 0; return undefined; }
    if (a === 'pet-buy') {
      const r = buy(d.type, draft, pickCoat[d.type]);
      if (r.ok) { const n = rec.name; draft = ''; return { note: n ? `${n} is aboard. Look for a ${rec.type === 'cat' ? 'cat' : 'parrot'} on deck.` : `Your ${rec.type} is aboard. Press E beside it on deck to give it a name.` }; }
      return { note: r.reason, bad: true };
    }
    if (a === 'pet-rename') { const r = rename(draft); if (r.ok) { draft = ''; return { note: `${r.name} it is.` }; } return { note: r.reason, bad: true }; }
    return undefined;
  }
  if (market && market.addTab) market.addTab({ id: 'pet', label: 'Ship\'s pet', render: renderTab, act: actTab });
  document.addEventListener('input', (e) => { const t = e.target; if (t && t.dataset && t.dataset.key === 'pet-name') draft = t.value.slice(0, NAME_MAX * 2); });
  function injectCss() {
    if (document.getElementById('twp-css')) return;
    const s = document.createElement('style'); s.id = 'twp-css';
    s.textContent = `.twp-tab{display:flex;flex-direction:column;gap:10px}.twp-p{margin:0;color:#a9cbe0;font-size:12.5px}
.twp-l{display:flex;flex-direction:column;gap:4px;color:#a9cbe0;font-size:12.5px}
.twp-in{font:inherit;color:#eaf7ff;background:rgba(190,230,255,.1);border:1px solid rgba(190,230,255,.28);border-radius:8px;padding:7px 10px;max-width:260px}
.twp-in:focus-visible{outline:2px solid #ffd27a;outline-offset:1px}.twp-in.bad{border-color:#ffb3a3}
.twp-own{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:8px;background:rgba(255,210,122,.1)}.twp-own b{font-size:15px;color:#ffd27a}.twp-own span{color:#a9cbe0;font-size:12.5px}
.twp-coats{display:flex!important;gap:6px;margin-top:6px!important;flex-wrap:wrap}.twp-tab button.twp-coat{padding:3px 9px;font-size:12px;border-radius:12px}
.twp-tab button.twp-coat.on{background:rgba(255,210,122,.22);border-color:rgba(255,210,122,.6);color:#ffd27a}
.twp-dlg{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(3,14,22,.35);font:13.5px/1.35 system-ui,sans-serif;color:#eaf7ff}
.twp-card{display:flex;flex-direction:column;gap:10px;width:min(380px,calc(100vw - 32px));box-sizing:border-box;padding:16px;background:rgba(8,30,46,.92);border:1px solid rgba(190,230,255,.18);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.45)}
.twp-card b{font-size:15px}.twp-card input{font:inherit;color:#eaf7ff;background:rgba(190,230,255,.1);border:1px solid rgba(190,230,255,.28);border-radius:8px;padding:8px 10px}
.twp-card input:focus-visible,.twp-card button:focus-visible{outline:2px solid #ffd27a;outline-offset:1px}.twp-card input.bad{border-color:#ffb3a3}
.twp-help{color:#a9cbe0;font-size:12.5px}.twp-row{display:flex;gap:8px;justify-content:flex-end}
.twp-card button{font:inherit;color:#eaf7ff;background:rgba(190,230,255,.12);border:1px solid rgba(190,230,255,.2);border-radius:8px;padding:6px 11px;cursor:pointer}
.twp-card button[data-go]{background:#ffd27a;border-color:#ffd27a;color:#2a1c00;font-weight:600}`;
    document.head.appendChild(s);
  }
  injectCss();

  // ------------------------------------------------------------------------------------------
  const api = {
    update, buy, rename, petIt, feedIt, group,
    get has() { return !!rec; }, get rec() { return rec; },
    get act() { return B.act; },
    /** The last reaction it showed in words (tests), and a way for other modules to make it react: react('birds'). */
    get lastLine() { return lastSaid; }, react: (kind, force = false) => speak(kind, force),
    get naming() { return !!nameDialog; },
    openNameDialog,
    /** What is drawn now, in boat space (a guest sees the host's pet). */
    view() {
      const gst = mode() === 'guest';
      if (gst) return { shown: !!(G.has && rig && shown), type: G.type, coat: G.coat, name: G.name, x: B.x, z: B.z, y: B.y, yaw: B.yaw, act: G.act, mood: G.mood };
      return { shown: !!(rec && rig && shown), type: rec ? rec.type : '', coat: rec ? rec.coat : 0, name: rec ? rec.name : '', x: B.x, z: B.z, y: B.y, yaw: B.yaw, act: B.act, mood: rec ? rec.mood : 0 };
    },
    debug: {
      get layout() { return L; }, get brain() { return B; }, get env() { return E; }, get rig() { return rig; }, ACT,
      ageBy(days) { if (rec) for (let k = 0; k < 60; k++) ageBy(days / 60); },
      overrides, setOverride(k, v) { if (v === undefined) delete overrides[k]; else overrides[k] = v; },
      force(act, dur = 8) { if (!rec) return; if (!L) ensureLayout(); B.path = null; B.goal = null; B.nextAct = null; B.hop = null; setAct(act, dur); },
      place(x, z) { if (!L) ensureLayout(); const c = L.nearest(x, z); if (c) { B.x = c.x; B.z = c.z; B.y = crew.deckY(c.z, c.x); B.path = null; B.goal = null; } return c; },
      spot(name) { if (!L) ensureLayout(); return L.spots[name]; },
      perch(i) { if (!L) ensureLayout(); const p = L.perches[i]; if (p) { B.perch = i; B.x = p.x; B.z = p.z; B.y = p.y; } return p; },
      hop(i) { if (!L) ensureLayout(); hopTo(i); },
      sense, ensureLayout, buildLayout, findPath, catchNow() { catchFresh = true; },
      goto(x, z, then = 'sit', speed = 0.9) { if (!L) ensureLayout(); goTo(x, z, then, speed, 6); },
      get rigRoot() { return rig && rig.root; },
    },
  };
  sync();
  return api;
}
