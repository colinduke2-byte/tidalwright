// The cold north's big animals (Phase 13 task 2.3), node only:
//   node --import ./tests/zone/on-index.mjs tests/region/north-life.mjs
// The real encounters.js and birds.js on the north package's own ground (terrain.js createField with its seabed and island
// generators, as world.setRegion builds it) and plain stand-ins for the scene, camera, player and boat:
//   1. home and the far coral chain are unchanged: no north kind there, the home encounter table still hashes to its pin, a seeded
//      run of home's and the coral chain's encounters starts the same encounters at the same times as their tables alone would
//      (none of the north's), the home bird list is as it was, and neither region gets the north's sea birds or birds;
//   2. each sight only in the north: the bubble net, the orcas and the seals are the north's kinds (tagged north) and roll nowhere else;
//   3. the odds by place and hour: the bubble-net bouts are by day only, at the Herring Grounds only, and a humpback feeding is likely
//      in one morning there; the orcas only along the fjord, where the timetable puts the pod, on about the days its chance says;
//      the seals only near a ledge, by day;
//   4. the shows: the bubble net's ring, its lunge with the jaws open, the gulls' bait ball; the pod along the fjord; the seals on
//      their ledge slipping in when someone comes close;
//   5. co-op alike: the timetables run on sharedDay (a guest on day 3 under a host on day 40 sees the host's bout at the same
//      place), two far players each starting their own see the same whales; a guest near the host replays the host's bubble net;
//   6. the birds: Puffin Stack's colony from the package's bird list, the eagles over the walls, the eider and the eagle in
//      birds.js, the north's sea mix (no booby or frigatebird).
// Prints PASS / FAIL lines and ALL PASS; exit code 1 on a failure.
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// --seeded: the seeded home and coral runs alone, in a fresh process with Math.random seeded before any game module loads (home
// rolls its encounters with Math.random through encounters.js's RAND, which keeps the function it was given), printed as JSON.
const SEEDED = process.argv.includes('--seeded');
let reseed = () => {};   // --seeded: the sequence restarts just before the runs, so modules that draw at load (Ravenhithe's people) do not shift it
if (SEEDED) { let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; reseed = () => { s = 12345; }; }

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
const THREE = await import('three');
const { createField } = await import('../../terrain.js');
const R = await import('../../region.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: CORAL } = await import('../../regions/coral/region.js');
const { default: P } = await import('../../regions/north/region.js');
const LY = await import('../../regions/north/layout.js');
const EN = await import('../../encounters.js');
const BD = await import('../../birds.js');
const NET = await import('../../net.js');
const { createGameState, DAY_SECONDS } = await import('../../state.js');
globalThis.window = { __tw: { weather: { state: { storm: 0 } } } };

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const errors = []; const ce = console.error; console.error = (...a) => { errors.push(a.join(' ')); ce(...a); };
const t0 = performance.now();

const mods = { fjordland: await import('../../regions/north/islands/fjordland.js'), skerries: await import('../../regions/north/islands/skerries.js') };
const F = createField({ kinds: mods, islands: LY.ISLANDS, seabed: P.seabed, zones: LY.ZONES, mods: false });
const world = { groundAt: (x, z) => F.groundAt(x, z) };
const ocean = { heightAt: () => 0 };
const L = P.life, S = P.sites, B = L.bubbleNet, O = L.orcaPass, H = L.haulouts;
const HOUR = DAY_SECONDS / 24;
// Big animals: repinned (was 7:dolphins@46 7:whale@274 12:dolphins@26 17:dolphins@34): the odds, checks and conditions are the same, but the
// animals' spray no longer draws from Math.random (it has its own generator) and its mesh is made at the start (three.js draws an id for it), so the seeded stream is read at other places.
// (12:whale and the rest as then; 7:whale@374 is now @350: a dolphin visit lasts 28 to 85 s instead of always 55, so the rolls after it fall elsewhere. Odds unchanged.)
const HOME_PIN = '7:dolphins@30 7:whale@350 12:whale@62 17:dolphins@34', CORAL_PIN = '7:bottle@662 12:squall@790 17:squall@914 22:bottle@950';   // the seeded runs before this task (see seededRun)

/** An encounters rig: a player at (x, z) in `mode`, the game clock at `day` and `hour`; step() advances the clock too. */
function encRig({ day = 5, hour, x, z, seed = 4242, mode = 'helm', y = 0, net = null }) {
  const state = createGameState(); state.newGame(); state.g.day = day; state.g.time = HOUR * hour;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
  const player = { mode, position: new THREE.Vector3(x, y, z), prompt: '', say() {} };
  const boat = { position: new THREE.Vector3(x, 0, z), speed: 0, heading: 0 };
  camera.position.set(x, 3, z); camera.lookAt(x + 10, 0, z);
  const enc = EN.createEncounters({ scene, world, ocean, camera, player, boat, state });
  enc.seaSeed(seed);
  let t = 0; const met = new Set(), starts = [];
  const step = (secs, dt = 0.5) => {
    for (let i = 0; i < secs / dt; i++) {
      window.__tw.net = net; state.g.time += dt; if (state.g.time >= DAY_SECONDS) { state.g.time -= DAY_SECONDS; state.g.day++; }
      t += dt; const was = new Set(enc.active); enc.update(dt, t);
      for (const id of enc.active) { met.add(id); if (!was.has(id)) starts.push([id, +t.toFixed(1)]); }
    }
    window.__tw.net = null;
  };
  return { enc, scene, state, player, boat, camera, step, met, starts, get t() { return t; } };
}

// ---- 1. home and the coral chain ------------------------------------------------------------------------------------------------
ok('DAY_SECONDS agrees with encounters.js', DAY_SECONDS === 20 * 60);
for (const pkg of [HOME, CORAL]) {
  const K = EN.regionKindsOf(pkg);
  ok(`${pkg.id}: no north kind (bubble net, orcas, seals)`, !K.bubblenet && !K.orcas && !K.seals, Object.keys(K));
}
{
  R.setRegion(HOME);
  const r = encRig({ hour: 12, x: 0, z: 0 });
  const Kd = r.enc.kinds, desc = Object.keys(Kd).map((id) => [id, Kd[id].chance, Kd[id].cooldown, !!Kd[id].colony, Kd[id].region ?? null, String(Kd[id].cond)]);
  const hash = createHash('sha256').update(JSON.stringify(desc)).digest('hex').slice(0, 16);
  // e8f61da5 (was ee49b966): cfc19ce 'Warm-water life stays out of the cold north' put warmWater() && on mantas, nesting, whaleshark and barnacle
  // (always true at home). With those four guards taken out of the conditions' text the table hashes to ee49b966 again: nothing else changed.
  ok('home: the encounter table hashes to its pin', hash === 'e8f61da5a20f8999', hash);
  r.enc.dispose();
}
/** A seeded run of a region's encounters, from a boat under way over 60 m of water, 20 minutes at each of four hours: what starts
 *  when. Run in a child process (--seeded, Math.random seeded before the game's modules load). The pins are the same run on the
 *  code before this task (wip/p13-1.4-species, fbe270f, with this file copied in), which printed exactly these. */
function seededRun(pkg, x, z, hours) {
  R.setRegion(pkg); const out = [];
  for (const hour of hours) {
    const state = createGameState(); state.newGame(); state.g.day = 5; state.g.time = HOUR * hour;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
    const player = { mode: 'helm', position: new THREE.Vector3(x, 0, z), prompt: '', say() {} }, boat = { position: new THREE.Vector3(x, 0, z), speed: 3, heading: 0 };
    const enc = EN.createEncounters({ scene, world: { groundAt: () => -60 }, ocean, camera, player, boat, state }); enc.seaSeed(77);
    let t = 0;
    for (let i = 0; i < 1200; i++) { state.g.time += 1; t += 1; const was = new Set(enc.active); enc.update(1, t); for (const id of enc.active) if (!was.has(id)) out.push(`${hour}:${id}@${t}`); }
    enc.dispose();
  }
  return out.join(' ');
}
if (SEEDED) {
  const hours = [7, 12, 17, 22];
  reseed();
  console.log(JSON.stringify({ home: seededRun(HOME, 3000, 6000, hours), coral: seededRun(CORAL, CORAL.sites.gate.x, CORAL.sites.gate.z, hours) }));
  process.exit(0);
}
{
  const me = fileURLToPath(import.meta.url), root = fileURLToPath(new URL('../../', import.meta.url));
  const run = () => JSON.parse(execFileSync(process.execPath, ['--import', './tests/zone/on-index.mjs', me, '--seeded'], { cwd: root, encoding: 'utf8' }).trim().split('\n').pop());
  const A = run(), B2 = run();
  ok('home: a seeded run is the same twice and starts the same encounters at the same times as before this task', A.home === B2.home && A.home === HOME_PIN, A.home);
  ok('coral: a seeded run is the same twice and starts the same encounters at the same times as before this task', A.coral === B2.coral && A.coral === CORAL_PIN, A.coral);
  ok('coral: its region kinds are the whale shark alone, as before', Object.keys(EN.regionKindsOf(CORAL)).join() === 'whaleshark');
}
ok('home: the bird list is as before (64 species; the eider and the eagle are not listed)', BD.BIRD_LIST.length === 64 && !BD.BIRD_LIST.some((b) => b.id === 'eider' || b.id === 'seaeagle'));
ok('home: every other bird keeps its place in the kits (the new ones come after the chick)', BD.BIRDS.findIndex((b) => b.id === 'chick') === BD.BIRDS.length - 3);

// ---- 2. each sight only in the north ---------------------------------------------------------------------------------------------
R.setRegion(P);
{
  const K = EN.regionKindsOf(P);
  ok('north: the bubble net, the orcas and the seals are its kinds, tagged north', ['bubblenet', 'orcas', 'seals'].every((id) => K[id] && K[id].region === 'north'), Object.keys(K));
  ok('north: no whale shark there (a coral kind)', !K.whaleshark);
  ok('the first-time lines are the package\'s, plain sentences', ['bubblenet', 'orcas', 'seals'].every((id) => { const d = L.encounters.find((q) => q.id === id); return d && /^[A-Z].*\.$/.test(d.first) && !/!/.test(d.first); }));
}

// ---- 3. the odds by place and hour ----------------------------------------------------------------------------------------------
{
  // the timetable: by day only, at the Herring Grounds only
  let bouts = 0, outOfHours = 0, outside = 0, morningsWith = 0;
  for (let day = 1; day <= 400; day++) {
    let morning = false;
    for (let k = 0; k < 16; k++) {
      const b = EN.bubbleBout(B, day, k); if (!b) continue;
      bouts++;
      if (b.start < B.hours[0] || b.start >= B.hours[1]) outOfHours++;
      if (Math.hypot(b.x - S.herring.x, b.z - S.herring.z) > S.herring.r) outside++;
      if (b.start < 12) morning = true;
    }
    if (morning) morningsWith++;
  }
  ok('bubble-net bouts only in the day hours, only inside the Herring Grounds', bouts > 0 && outOfHours === 0 && outside === 0, { bouts, outOfHours, outside });
  ok('a morning with a bout on most days (timetable)', morningsWith / 400 >= 0.95, { share: morningsWith / 400 });
  const spots = []; for (let d = 1; d <= 50; d++) for (let k = 0; k < 8; k++) { const b = EN.bubbleBout(B, d, k); if (b) spots.push(-world.groundAt(b.x, b.z)); }
  ok('every bout is over water deep enough for the whales to wait below the shoal (over 25 m)', spots.every((d) => d > 25), { min: Math.min(...spots).toFixed(0) });
}
const met = (where, hour, mode, secs, id, day) => { const r = encRig({ day, hour, x: where.x, z: where.z, seed: day * 31, mode, y: mode === 'dive' ? -5 : 0 }); r.step(secs, 1); const m = r.met.has(id); r.enc.dispose(); return m; };
{
  // a player waiting at the grounds' centre from 06:30 to 12:00 (5.5 game hours: 275 s)
  let k = 0; const N = 30;
  for (let d = 1; d <= N; d++) if (met(S.herring, 6.5, 'helm', 5.5 * HOUR, 'bubblenet', d)) k++;
  ok('a humpback feeding is likely in one morning at the Herring Grounds', k / N >= 0.8, { share: k / N });
  let night = 0, away = 0, kelp = 0;
  for (let d = 1; d <= 10; d++) { if (met(S.herring, 19, 'helm', 9 * HOUR, 'bubblenet', d)) night++; if (met(S.basin, 6.5, 'helm', 5.5 * HOUR, 'bubblenet', d)) away++; if (met(S.kelpSound, 6.5, 'dive', 5.5 * HOUR, 'bubblenet', d)) kelp++; }
  ok('none at night at the grounds, none in the fjord or Kelp Sound by day', night === 0 && away === 0 && kelp === 0, { night, away, kelp });
  ok('walking ashore, no bubble net starts', !met(S.ravenhithe, 6.5, 'walk', 5.5 * HOUR, 'bubblenet', 3));
}
{
  // the orcas: a pass on about `chance` of days, always on the fjord's line
  let days = 0, offLine = 0, n = 0;
  for (let d = 1; d <= 300; d++) { const p = EN.orcaPassOn(O, d); if (p) days++; }
  for (let clk = 0; clk < 60 * DAY_SECONDS; clk += 97) { const p = EN.orcaPassAt(O, clk); if (!p) continue; n++; const fr = LY.FJORD.frame(p.x, p.z); if (Math.abs(fr.u) > 60 || fr.s < -1300 || fr.s > LY.FJORD.len - 2500) offLine++; }
  ok('an orca pass on about the days its chance says', Math.abs(days / 300 - O.chance) < 0.1, { share: +(days / 300).toFixed(2), chance: O.chance });
  ok('the pod is always on the fjord\'s line, from outside the mouth to short of the pack ice', n > 50 && offLine === 0, { samples: n, offLine });
  // somebody in the fjord where the pod is meets it; somebody on the Herring Grounds at the same time does not
  let found = null;
  for (let d = 2; d < 40 && !found; d++) { const p = EN.orcaPassOn(O, d); if (p) found = p; }
  const mid = found.start + 600, at = EN.orcaPassAt(O, mid), day = Math.floor(mid / DAY_SECONDS), hour = (mid - day * DAY_SECONDS) / HOUR;
  const r1 = encRig({ day, hour, x: at.x + 150, z: at.z, mode: 'helm' }); r1.step(20, 1);
  ok('a boat beside the pod\'s place meets the orcas', r1.met.has('orcas'), { at: [Math.round(at.x), Math.round(at.z)], active: r1.enc.active });
  const E1 = r1.enc.get('orcas'), pod = E1 && E1.debug, pAt = EN.orcaPassAt(O, r1.state.g.day * DAY_SECONDS + r1.state.g.time);
  ok('the pod is drawn where the timetable says (within 60 m)', !!pod && pod.animals.every((a) => Math.hypot(a.x - pAt.x, a.z - pAt.z) < 60), pod && pod.animals.map((a) => [a.x, a.z]));
  ok('the bull is bigger and the calf smaller', !!pod && pod.animals[0].s > 1.1 && pod.animals[pod.animals.length - 1].s < 0.7);
  r1.enc.dispose();
  const r2 = encRig({ day, hour, x: S.herring.x, z: S.herring.z, mode: 'helm' }); r2.step(20, 1);
  ok('none on the Herring Grounds at that time', !r2.met.has('orcas')); r2.enc.dispose();
  const noPass = (() => { for (let d = 2; d < 60; d++) if (!EN.orcaPassOn(O, d) && !EN.orcaPassOn(O, d - 1) && !EN.orcaPassOn(O, d - 2)) return d; return null; })();
  const r3 = encRig({ day: noPass, hour: 12, x: S.basin.x, z: S.basin.z, mode: 'helm' }); r3.step(120, 1);
  ok('none in the fjord on a day without a pass', noPass && !r3.met.has('orcas'), { day: noPass }); r3.enc.dispose();
}
{
  const q = H.ledges[0];
  ok('three seal ledges, each on a low skerry\'s lee side, harbour and grey seals between them', H.ledges.length >= 2 && H.ledges.every((l) => world.groundAt(l.x, l.z) > 0 && world.groundAt(l.x, l.z) < 4) && H.ledges.some((l) => l.grey > 0) && H.ledges.every((l) => l.harbour > 0), H.ledges.map((l) => [l.id, +world.groundAt(l.x, l.z).toFixed(1)]));
  const off = { x: q.x + Math.sin(q.heading) * 150, z: q.z + Math.cos(q.heading) * 150 };
  ok('seals by day near a ledge', met(off, 11, 'helm', 10, 'seals', 4));
  ok('none at night', !met(off, 23, 'helm', 10, 'seals', 4));
  ok('none far from the ledges (Kelp Sound\'s middle, the Herring Grounds)', !met(S.herring, 11, 'helm', 10, 'seals', 4));
}

// ---- 4. the shows ----------------------------------------------------------------------------------------------------------------
{
  // a bout, watched from a boat 60 m off its spot: the ring, the lunge (jaws open, heads out), the bait ball for the birds
  let b = null, day = 3; for (; day < 30 && !b; day++) for (let k = 0; k < 7 && !b; k++) b = EN.bubbleBout(B, day, k); day--;
  const r = encRig({ day: b.day, hour: b.start - 0.02, x: b.x + 60, z: b.z, mode: 'helm' });
  const balls = []; let maxY = -99, maxOpen = 0, maxParts = 0, ring = false, ball = false, said = [];
  const breach = [], slant = [];   // per whale: when its head first breaks the surface, and its pitch then
  const root = [], span = []; let foamMax = 0, lungeParts = 0, bodyLen = 0;   // per whale: how far each flipper's root is from the whale's own middle, and each flipper's length
  r.player.say = (t) => said.push(t);
  for (let i = 0; i < 140; i++) {
    r.step(0.5, 0.5);
    const E = r.enc.get('bubblenet'); if (!E) continue;
    const D = E.debug; maxParts = Math.max(maxParts, D.parts);
    if (D.T > 9 && D.T < 14) ring = ring || D.parts > 40;
    D.whales.forEach((w, k) => { maxY = Math.max(maxY, w.y); maxOpen = Math.max(maxOpen, w.open); if (breach[k] == null && w.lunging && w.y > -2.5 && w.open > 0.5) { breach[k] = D.T; slant[k] = w.pitch; } });
    bodyLen = D.L;
    if (D.T > 14.5 && D.T < 18.5) { foamMax = Math.max(foamMax, D.foam); lungeParts = Math.max(lungeParts, D.parts); }
    D.whales.forEach((w, k) => { if (!w.lunging || w.open < 0.5) return; for (let sd = 0; sd < 2; sd++) {
      root.push(Math.hypot(w.sh[sd][0] - w.x, w.sh[sd][1] - w.y, w.sh[sd][2] - w.z) / D.L);
      span.push(Math.hypot(w.tip[sd][0] - w.sh[sd][0], w.tip[sd][1] - w.sh[sd][1], w.tip[sd][2] - w.sh[sd][2]) / D.L); } });
    balls.length = 0; for (const f of BD.BALL_SOURCES) f(r.boat.position.x, r.boat.position.z, balls); if (balls.length) ball = true;
  }
  ok('the bubble net starts for a boat near the bout', r.starts.some(([id]) => id === 'bubblenet'), r.starts);
  ok('the ring of bubbles rises before the lunge (bubbles and foam drawn)', ring, { maxParts });
  ok('the whales lunge up through it with their jaws open', maxY > -1.5 && maxOpen > 0.9, { maxY, maxOpen });
  ok('each lunges at a slant (30 to 60 degrees, a lateral one lower), not upright', slant.length >= 3 && slant.every((p) => p > 0.44 && p < 1.06), slant);
  ok('they break the surface at different moments and angles, not as a row', breach.length >= 3 && Math.max(...breach) - Math.min(...breach) >= 0.9 && Math.max(...slant) - Math.min(...slant) > 0.08, { breach, slant });
  ok('they all break the surface within about two seconds of the first', Math.max(...breach) - Math.min(...breach) <= 2.6, breach);
  ok('each flipper is rooted on its whale\'s side behind the jaw (within the body\'s girth of its middle), never adrift', root.length >= 12 && Math.max(...root) < 0.2, { n: root.length, max: Math.max(...root) });
  ok('each flipper is long, about a third of the body', span.every((v) => v > 0.27 && v < 0.36), { min: Math.min(...span), max: Math.max(...span) });
  {
    const G = EN.lungeGeometry(bodyLen), bp = G.body.getAttribute('position'); let worst = 0;
    for (const sd of [-1, 1]) { const q = G.shoulder(sd); let near = 1e9; for (let i = 0; i < bp.count; i++) near = Math.min(near, Math.hypot(bp.getX(i) - q[0], bp.getY(i) - q[1], bp.getZ(i) - q[2])); worst = Math.max(worst, near / bodyLen); }
    ok('the model: the flipper\'s root sits at the body\'s skin, a third of the way back', worst < 0.03, { worst });
    const tris = (g) => (g.index ? g.index.count : g.getAttribute('position').count) / 3, t3 = tris(G.body) + tris(G.jaw) + 2 * tris(G.flipper);
    ok('the model: a lunging whale is under 7,000 triangles, each part vertex-coloured (one material)', t3 < 7000 && [G.body, G.jaw, G.flipper].every((g) => !!g.getAttribute('color')), { t3 });
  }
  ok('the white water is flat patches and thin spray, drawn as one mesh of quads within its pool', foamMax > 20 && lungeParts > 200 && lungeParts <= 2600, { foamMax, lungeParts });
  ok('the gulls get a bait ball over the net while it runs, and none after', ball && BD.BALL_SOURCES.size === 0 && !r.enc.active.includes('bubblenet'), { sources: BD.BALL_SOURCES.size, active: r.enc.active });
  ok('the player is told what it is the first time', said.some((s) => /ring of bubbles/.test(s)), said);
  r.enc.dispose();
}
{
  // the seals: lying on the ledge; a swimmer coming close sends them in; left alone they haul out again
  const q = H.ledges[0], off = { x: q.x + Math.sin(q.heading) * 120, z: q.z + Math.cos(q.heading) * 120 };
  const r = encRig({ day: 4, hour: 11, x: off.x, z: off.z, mode: 'swim' }); r.step(6, 0.5);
  const E = r.enc.get('seals'), D0 = E && E.debug;
  const out0 = D0 ? D0.seals.filter((s) => s.st === 'out') : [];
  ok('seals lie on the ledge (on dry rock)', out0.length >= 2 && out0.every((s) => world.groundAt(s.x, s.z) > 0.2), D0 && D0.seals.map((s) => s.st));
  ok('harbour and grey seals', !!D0 && D0.seals.some((s) => s.grey) && D0.seals.some((s) => !s.grey));
  r.player.position.set(q.x + Math.sin(q.heading) * 8, 0, q.z + Math.cos(q.heading) * 8); r.step(20, 0.25);
  const D1 = E.debug, inWater = D1.seals.filter((s) => s.st !== 'out' && s.st !== 'climb');
  ok('a swimmer coming close sends them into the water', inWater.length >= out0.length, D1.seals.map((s) => s.st));
  r.player.position.set(off.x + Math.sin(q.heading) * 120, 0, off.z + Math.cos(q.heading) * 120); r.boat.position.copy(r.player.position);
  r.step(140, 0.5);
  const D2 = E.debug;
  ok('left alone, they haul out again', D2.seals.filter((s) => s.st === 'out').length >= 2, D2.seals.map((s) => s.st));
  r.enc.dispose();
}

// ---- 5. co-op alike --------------------------------------------------------------------------------------------------------------
{
  // sharedDay: a guest on day 3 under a host on day 40 reads the host's timetable
  let b = null; for (let k = 0; k < 7 && !b; k++) b = EN.bubbleBout(B, 40, k);
  const hostNet = { mode: 'guest', hostPresence: () => ({ w: { clock: { day: 40, time: HOUR * (b.start + 0.01) } } }) };
  const g = encRig({ day: 3, hour: b.start - 0.02, x: b.x + 50, z: b.z, mode: 'helm', net: hostNet }); g.step(10, 0.5);
  const Eg = g.enc.get('bubblenet');
  ok('co-op: a guest on another save day sees the host\'s day\'s bout, at its place (sharedDay)', !!Eg && Math.hypot(Eg.debug.x - b.x, Eg.debug.z - b.z) < 0.01, Eg ? { at: [Eg.debug.x, Eg.debug.z] } : g.enc.active);
  // two players far apart (each starting their own) see the same whales: same seed, same ring
  const h = encRig({ day: 40, hour: b.start - 0.02, x: b.x - 300, z: b.z, mode: 'helm' });
  const f = encRig({ day: 40, hour: b.start - 0.02, x: b.x - 280, z: b.z, mode: 'helm', seed: 99 });   // its clock with the host's
  h.step(10, 0.5); f.step(10, 0.5);
  const Eh = h.enc.get('bubblenet');
  ok('co-op: two players each starting their own get the same bout and the same ring', !!Eh && !!Eg && Eh.seed === Eg.seed && Eh.debug.RR === Eg.debug.RR && Eh.debug.n === Eg.debug.n, { h: Eh && [Eh.seed, Eh.debug.RR], g: Eg && [Eg.seed, Eg.debug.RR] });
  // a guest near the host follows the host's (share / follow) and sees the whales in the same place
  for (let i = 0; i < 40; i++) { h.step(0.5, 0.5); f.enc.follow(h.enc.share()); f.step(0.5, 0.5); }
  const Ef = f.enc.get('bubblenet'), wh = h.enc.get('bubblenet')?.debug.whales, wf = Ef?.debug.whales;
  ok('co-op: a guest near the host replays the host\'s bubble net, the whales at the same heights', !!Ef && Ef.replay && wh && wf && wh.every((w, i) => Math.abs(w.y - wf[i].y) < 0.6), { h: wh && wh.map((w) => w.y), f: wf && wf.map((w) => w.y) });
  for (const r of [g, h, f]) r.enc.dispose();
  // the orcas: the pod's place is a function of the clock; a guest under the host's day gets the host's
  const p = (() => { for (let d = 2; d < 40; d++) { const q = EN.orcaPassOn(O, d); if (q) return q; } })();
  const clk = p.start + 300, d = Math.floor(clk / DAY_SECONDS), tm = clk - d * DAY_SECONDS;
  ok('co-op: the pod\'s place on the host\'s clock is the same for a guest on another day', NET.sharedDay({ mode: 'guest', hostPresence: () => ({ w: { clock: { day: d, time: tm } } }) }, 9, tm, DAY_SECONDS) === d && EN.orcaPassAt(O, clk).x === EN.orcaPassAt(O, d * DAY_SECONDS + tm).x);
}

// ---- 6. the birds ----------------------------------------------------------------------------------------------------------------
{
  ok('birds.js knows the eider and the white-tailed eagle (the north\'s birds, life.js BIRDS)', L.birds.every((id) => BD.BIRD_BY_ID[id]), L.birds.filter((id) => !BD.BIRD_BY_ID[id]));
  const C = L.colonies.find((c) => c.id === 'puffin-stack');
  ok('Puffin Stack\'s colony is made from the package\'s bird list', C.birds.length > 0 && C.birds.every((b) => L.birds.includes(b.id)) && ['puffin', 'guillemot', 'kittiwake'].every((id) => C.birds.some((b) => b.id === id)));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
  camera.position.set(C.x + 200, 20, C.z); camera.lookAt(C.x, 20, C.z); camera.updateMatrixWorld();
  const state = createGameState(); state.newGame(); state.g.time = DAY_SECONDS * 0.5;
  const birds = BD.createBirds({ scene, world, ocean, camera, state });
  birds.update(0.6, 1, { x: C.x + 300, y: 0, z: C.z }, 'helm');
  // (the visual pass: a colony with a crowd is placed over a few frames, in slices of a few milliseconds, not in the one it comes
  // near in; the slices are timed here so no frame carries the whole build)
  let frames = 1, slowest = 0;
  for (; frames < 400 && !(birds._test.regionCols.get(C.id)?.crowd); frames++) { const f0 = performance.now(); birds.update(0.016, 1 + frames * 0.016, { x: C.x + 300, y: 0, z: C.z }, 'helm'); slowest = Math.max(slowest, performance.now() - f0); }
  const Bc = birds._test.regionCols.get(C.id), nests = Bc ? Bc.nests : [];
  const SKs = LY.SKERRIES.stack;
  ok('the colony is placed when you come near Puffin Stack', !!Bc && Bc.agents.length > 40, { agents: Bc?.agents.length });
  ok('its nests are on the stack (land, within its radius)', nests.length >= 20 && nests.every((N) => world.groundAt(N.x, N.z) > 2 && Math.hypot(N.x - SKs.x, N.z - SKs.z) < SKs.rad + 10), { nests: nests.length });
  ok('puffins on the turf cap, guillemots and kittiwakes on the cliffs', !!Bc && ['puffin', 'guillemot', 'kittiwake'].every((id) => Bc.agents.some((a) => a.B.id === id)));
  // the crowd: the ledges are real rock shelves on the cliff, the birds stand on them, and they are in view from a boat
  const W = Bc && Bc.crowd, g = world.groundAt;
  ok('the colony\'s crowd is placed over several frames, none carrying the whole build (under 30 ms each)', !!W && frames > 3 && slowest < 30, { frames, slowestMs: +slowest.toFixed(1) });
  if (W) {
    const by = {}; for (const q of W.sites) by[q.id] = (by[q.id] || 0) + 1;
    ok('hundreds of birds on the stack: lines of guillemots, kittiwakes on nests, puffins on the turf', by.guillemot >= 400 && by.kittiwake >= 120 && by.puffin >= 50, by);
    const tiers = new Set(W.ledges.map((q) => Math.round(q.y / 5)));
    ok('the ledges are rock shelves on the cliff face at many heights, all round the stack', W.ledges.length >= 80 && tiers.size >= 6 && W.ledges.every((q) => q.y > 5 && q.y < SKs.top && q.pts.every(([a, r]) => Math.abs(g(C.x + Math.sin(a) * r, C.z + Math.cos(a) * r) - q.y) < 1.2)), { ledges: W.ledges.length, tiers: tiers.size });
    // every ledge bird stands on its shelf: within the shelf's depth of the cliff at its height, above the rock (never inside it)
    const onShelf = W.sites.filter((q) => q.ledge >= 0).map((q) => { const L = W.ledges[q.ledge], d = q.r - W.surfR(q.a, q.y, q.r - W.out); return { d, y: q.y - L.y, in: g(q.x, q.z) > q.y + 0.05, w: L.w }; });
    ok('every ledge bird stands on its shelf on solid cliff (on the shelf\'s top, within its depth of the rock, not inside it)', onShelf.length > 600 && onShelf.every((o) => o.y === 0 && !o.in && o.d > 0.2 && o.d < W.out + o.w + 0.35), { birds: onShelf.length, off: onShelf.filter((o) => !(o.y === 0 && !o.in && o.d > 0.2 && o.d < W.out + o.w + 0.35)).length, depth: [Math.min(...onShelf.map((o) => o.d)).toFixed(2), Math.max(...onShelf.map((o) => o.d)).toFixed(2)] });
    ok('the puffins stand on the turf at the cap\'s rim (on the ground, near the top)', W.sites.filter((q) => q.id === 'puffin').every((q) => Math.abs(g(q.x, q.z) - q.y) < 0.05 && q.y > SKs.top - 6));
    // in view from the sea: from a boat 80 m and 150 m off the rock on the bird's own side, nothing of the stack is in the way
    const foot = SKs.rad * 0.8, clear = (q, off) => { const bx = C.x + Math.sin(q.a) * (foot + off), bz = C.z + Math.cos(q.a) * (foot + off); for (let k = 1; k < 48; k++) { const f = k / 48; if (g(q.x + (bx - q.x) * f, q.z + (bz - q.z) * f) > q.y + 0.3 + (3 - q.y - 0.3) * f) return false; } return true; };
    const seen = [80, 150].map((off) => W.sites.filter((q) => clear(q, off)).length / W.sites.length);
    ok('the crowd is in view from a boat 80 m and 150 m off (over 95% of it, each bird from its own side)', seen.every((v) => v > 0.95), seen.map((v) => +v.toFixed(3)));
    // one bearing: a boat off the seaward side sees a good part of the colony at once
    const front = W.sites.filter((q) => Math.cos(q.a - C.th) > 0.3).length;
    ok('a boat off one side has hundreds of birds facing it', front > 200, { front });
    ok('the colony\'s own birds stand on the crowd\'s places (the ledges and the turf rim), not doubled by it', W.used.size >= 30 && Bc.nests.every((N) => [...W.used].some((q) => q.x === N.x && q.z === N.z)), { own: W.used.size });
    const tris = W.mesh.geometry.index.count / 3, air = W.airMesh ? W.airMesh.geometry.index.count / 3 : 0;
    ok('the crowd is two meshes (the cliff, the air), within its budget', W.mesh.isMesh && !!W.airMesh && tris < 60000 && air < 2000 && scene.getObjectByName('colony-crowd') === W.mesh, { cliffTris: tris, airTris: air });
    ok('birds in the air round the stack and out to sea and back', W.air().length >= 100 && W.air().some((q) => q[0] === 1) && W.air().some((q) => q[0] === 0));
  }
  for (let i = 0; i < 200; i++) birds.update(0.1, 1 + i * 0.1, { x: C.x + 300, y: 0, z: C.z }, 'helm');
  ok('the colony lives (stepped, no errors)', birds.stats.agents >= Bc.agents.length && errors.length === 0, { agents: birds.stats.agents });
  const Eg = L.colonies.find((c) => c.id === 'fjord-eagles-mouth');
  for (let i = 0; i < 300; i++) birds.update(0.1, 31 + i * 0.1, { x: Eg.x, y: 0, z: Eg.z }, 'helm');
  const Be = birds._test.regionCols.get(Eg.id), eagles = Be ? Be.agents.filter((a) => a.B.id === 'seaeagle') : [];
  ok('white-tailed eagles soar over the walls (above the wall\'s ground, near it)', eagles.length === 2 && eagles.every((a) => a.y > world.groundAt(a.x, a.z) + 10 && Math.hypot(a.x - Eg.x, a.z - Eg.z) < 600), eagles.map((a) => [Math.round(a.x - Eg.x), Math.round(a.y), Math.round(a.z - Eg.z)]));
  // the sea birds: a bait ball in the north draws kittiwakes, gulls and gannets, never a booby or a frigatebird
  birds._test.addBall(S.herring.x, S.herring.z);
  for (let i = 0; i < 20; i++) birds.update(0.5, 70 + i * 0.5, { x: S.herring.x + 100, y: 0, z: S.herring.z }, 'helm');
  const ids = new Set(birds._test.groups.flatMap((G) => G.members.map((a) => a.B.id)));
  ok('the north\'s sea birds work a bait ball (kittiwakes, gulls, gannets, a skua), no tropical ones', ids.size > 0 && [...ids].every((id) => !['booby', 'redfoot', 'masked', 'frigate', 'noddy', 'sooty', 'audubon', 'laughing', 'pelican'].includes(id)), [...ids]);
  birds._test.clearBalls();
  R.setRegion(CORAL);
  ok('the coral chain keeps the warm mix (no region sea birds there)', !CORAL.life.seaBirds && BD.workMixFor({ x: 0, z: 0 }) === 'warm');
  R.setRegion(HOME);
  ok('home: the home mixes as before', BD.workMixFor({ x: 0, z: 0, inshore: true }) === 'inshore' && BD.workMixFor({ x: 0, z: 9000 }) === 'cold');
  birds.dispose();
}

ok('no console errors', errors.length === 0, errors.slice(0, 3));
console.log(`(${((performance.now() - t0) / 1000).toFixed(1)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
