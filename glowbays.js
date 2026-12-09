// Tidewright glowing bays (Phase 8, agent glow): two sheltered bays where the dinoflagellate Pyrodinium bahamense flashes blue-green
// wherever the water moves, at night, brightest on dark moonless nights (docs/drafts/phase8-caves-bays-storms.md section 3).
//   Oar bay (Tangle Isles): a round pool behind the mangroves, its mouth on the eastern channel.
//   Sand bowl (Palm Ring): the sandy corner of the lagoon in the lee of the south-east islets.
//
//   const glow = createGlowBays({ scene, state, player, boat, ocean, world, weather, rowing, remote, journal, camera, renderer, getFishing })
//   glow.update(dt, t)        once per frame after the player and the oars (index.html)
//   glow.level                0..1.3 how bright the glow is in the bay you are in now (0 by day or away from the bays)
//   glow.bay                  the bay you are in or near (GLOW.bays entry) or null
//   glow.live                 particles alive now (tests)
//   glow.outlook(id)          { k, text } tonight's glow in a bay, for the journal page
//   glow.data()               the saved record (state.g.glow)
// What glows (each a short-lived flash that stays where it was made in the water, with a little drift):
//   the hull: points gather at the bow and slip away down both sides in two thin lines, and a faint wake astern
//   the oars: each blade leaves a blue curl that fades before the next stroke
//   swimmers (you and friends in co-op): points around the fingers, and the water behind the heels at each kick; under water, all round
//   fish: the bay's small fish draw bright trails as they swim and scatter in separate flashes from a lure or a boat
//   fishing: a moving float leaves a short trail, a lure draws a dotted line, a hooked fish lights the water where it turns
//   rain: every drop that lands on the bay sparks
// The rules (lead's note: the bio-bays enforce mooring rings and no landing on the fringe):
//   anchoring is blocked in both bays except at a mooring ring (X within GLOW.ringReach of one makes the boat fast to it);
//   the bays' edges are closed to wading and landing; Sand bowl has marked sand steps where you may come ashore.
//   (Sand bowl's fringe in the draft is mangrove; the player asked for mangroves only in the Tangle Isles, so it is the bay's sandy edge.)
// Co-op: everything here is drawn from shared state (clock, weather, the boat, friends' swimmers), so each player sees the same
// kind of glow; the anchor rule runs on the host (the host's boat.setAnchor) and each player keeps to the fringe rule.
// Nothing allocates per frame: one ring buffer of points (one draw call), reused vectors, typed arrays for the fish.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { ISLANDS } from './atlas.js';
import { nightAt } from './sky.js';
import { moonPhaseAt } from './stars.js';

// =============================================================================================
// Every number in one table (the economy agent and the lead tune these)
// =============================================================================================
export const GLOW = {
  bays: [
    { id: 'oar', name: 'Oar bay', island: 'mangrove', where: 'Tangle Isles', x: 42, z: -92, r: 24, edge: 20, season: 'dry', steps: null,
      // mooring rings (local metres from the island centre), each in at least 1.8 m of water clear of the roots
      rings: [[34, -100], [50, -101], [40, -84], [74, -82]],
      fringe: 'The mangrove fringe of Oar bay is closed to landing, to protect the roots.',
      what: 'The dinoflagellate Pyrodinium bahamense gives a brief blue flash when moving water disturbs it; the flash is thought to deter grazers.',
      best: 'A calm evening in the dry months after several settled days, with no moon or the moon hidden by cloud. Real blooms vary by bay and season.',
      signs: ['Rowing: each oar blade leaves a blue curl that fades before the next stroke.', 'Swimming: small points flash around your fingers as you draw a hand through the water.',
        'Fishing: the float leaves a short blue trail when it moves, and a hooked fish lights the water where it turns.'],
      rule: 'Use the fixed mooring rings. Anchoring inside the bay is not allowed.' },
    { id: 'sand', name: 'Sand bowl', island: 'atoll', where: 'Palm Ring', x: 150, z: 172, r: 28, edge: 22, season: 'firstRains',
      steps: { a: [188, 150], b: [202, 153], w: 2.4 },   // the marked sand steps: from the water (a) up to dry sand (b), w m wide each side
      rings: [[140, 160], [158, 162], [134, 176]],
      fringe: 'The edge of Sand bowl is closed to wading and landing. Use the marked sand steps.',
      what: 'Pyrodinium bahamense again: fish leave bright trails as they swim.',
      best: 'A settled spell in the first rains, light wind, the moon dark or clouded. A bright moon hides the flashes, and the glow varies even on successive visits.',
      signs: ['Rowing: blue points gather briefly at the bow and slip away in two thin lines.', 'Swimming: a kick lights the water behind your heels, then the sand below goes dark again.',
        'Fishing: a lure draws a dotted line just under the surface, and small fish scatter from it in separate flashes.'],
      rule: 'The edge is closed to wading and landing. Use the marked sand steps. Anchoring is not allowed: use the mooring rings.' },
  ],
  // how bright: k = dark * moon * calm * season * settled * night-to-night variety (each 0..1 or about 1)
  light: {
    moonDim: 0.72,          // a full moon in a clear sky takes this share of the glow away
    cloudHides: 0.85,       // cloud hides this share of the moon
    calmWind: [5, 12],      // m/s: full glow below the first, dimmed by windDim at the second (a ruffled surface breaks the flashes up)
    windDim: 0.65,
    stormDim: 0.8,          // a storm (weather.state.storm 1) takes this share away
    seasonOff: 0.7,         // outside a bay's best months
    settleMin: 0.6,         // a bay just stirred by a blow glows at this share; after several settled days at 1
    vary: [0.8, 1.2],       // night to night (the same for everyone on a given night)
    minDark: 0.35,          // below this darkness (dusk) nothing shows
  },
  months: { dry: [12, 1, 2, 3, 4], firstRains: [5, 6] },   // game day 1 is 4 December (stars.js calendar)
  settle: { calm: 7, rough: 10, riseHours: 60, fallHours: 10 },   // wind m/s; game hours to settle fully, and to be stirred up again
  emit: {                   // points per second (rates) or per event; life in s; size in metres; bright 0..2
    hull: { perMs: 120, still: 6, life: 2.2, size: 0.16, bright: 1.2 },        // per side, per m/s of way
    wake: { perMs: 45, life: 2.8, size: 0.22, bright: 0.7 },
    oar: { perM: 34, max: 18, life: 1.6, size: 0.15, bright: 1.3, out: 22 },   // per metre of blade travel in the water; a burst as it leaves
    swim: { perMs: 70, still: 12, life: 1.1, size: 0.12, bright: 1.2, kick: 16 },
    dive: { perMs: 60, life: 1.2, size: 0.12, bright: 1.0 },
    fish: { n: 12, perM: 22, life: 1.3, size: 0.12, bright: 1.15, speed: [0.5, 1.3], dart: 3.4, fear: 4.5 },
    float: { perM: 30, life: 1.0, size: 0.11, bright: 1.1 },
    lure: { dotEvery: 0.18, life: 1.2, size: 0.13, bright: 1.3, scatter: 3 },
    fight: { rate: 180, life: 0.9, size: 0.17, bright: 1.5 },
    rain: { rate: 1100, radius: 26, life: 0.45, size: 0.1, bright: 0.9 },
  },
  max: 8192,                // points alive at once (one draw call)
  ringReach: 5,             // m from the bow to a ring to make fast to it
  near: 140,                // m beyond a bay's edge at which its glow and fish run
  look: { core: '#c9fff4', edge: '#1fb6ff', gain: 1.8, far: [150, 260] },
};

// =============================================================================================
// Rules (pure; tests/glow/rules.mjs)
// =============================================================================================
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** The calendar month (1..12) of a game day (day 1 is 4 December 2026, one game day is one real day). */
export function monthOf(day) { return new Date(Date.UTC(2026, 11, 4 + Math.max(0, (day | 0) - 1))).getUTCMonth() + 1; }
/** A bay's place in the world (x, z) from its island. */
export function bayWorld(bay) { const I = ISLANDS.find((i) => i.id === bay.island); return { x: I.x + bay.x, z: I.z + bay.z }; }
/** How bright a bay glows: env { hour, day, cloud 0..1, wind m/s, storm 0..1, settle 0..1 }. Fills and returns out { dark, moon, frac, calm, season, settled, vary, k }. */
export function glowParts(bay, env, out = {}) {
  const L = GLOW.light, h = env.hour ?? 22, day = env.day ?? 1;
  out.dark = nightAt(h);
  const ph = moonPhaseAt(h, day); out.frac = ph.fraction;
  // the game's moon crosses the night sky every night (sky.js); its light is its lit fraction, less what the cloud hides
  out.moon = 1 - L.moonDim * ph.fraction * (1 - L.cloudHides * clamp(env.cloud ?? 0, 0, 1));
  out.calm = 1 - L.windDim * sstep(L.calmWind[0], L.calmWind[1], env.wind ?? 0);
  out.calm *= 1 - L.stormDim * clamp(env.storm ?? 0, 0, 1);
  out.season = (GLOW.months[bay.season] || []).includes(env.month ?? monthOf(day)) ? 1 : L.seasonOff;
  out.settled = L.settleMin + (1 - L.settleMin) * clamp(env.settle ?? 0.5, 0, 1);
  out.vary = L.vary[0] + (L.vary[1] - L.vary[0]) * hash(day * 7 + (bay.id === 'oar' ? 1 : 2));
  out.k = out.dark < L.minDark ? 0 : sstep(L.minDark, 0.9, out.dark) * out.moon * out.calm * out.season * out.settled * out.vary;
  return out;
}
export function glowLevel(bay, env) { return glowParts(bay, env, {}).k; }
/** One line on tonight's glow for the journal. */
export function outlookText(bay, P) {
  const moon = P.frac < 0.08 ? 'there is no moon' : P.frac < 0.4 ? 'the moon is a thin crescent' : P.frac < 0.8 ? 'the moon is about half lit' : 'the moon is bright and hides much of the glow';
  const how = P.k > 0.8 ? 'bright' : P.k > 0.45 ? 'fair' : P.k > 0.2 ? 'faint' : 'very faint';
  const wind = P.calm < 0.75 ? ' The wind ruffles the water and breaks the flashes up.' : '';
  const season = P.season < 1 ? ` It is not the best season here.` : '';
  return `Tonight the glow should be ${how}: ${moon}.${wind}${season}`;
}
/** Is (x, z) inside the marked sand steps of a bay? (wx, wz: the bay's world offset). */
export function onSteps(bay, x, z, ox, oz) {
  const S = bay.steps; if (!S) return false;
  const ax = ox + S.a[0], az = oz + S.a[1], bx = ox + S.b[0], bz = oz + S.b[1];
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, u = clamp(((x - ax) * dx + (z - az) * dz) / L2, -0.15, 1.15);
  const px = ax + dx * u - x, pz = az + dz * u - z;
  return px * px + pz * pz <= S.w * S.w;
}
/** The fringe band: ground from chest-deep water up to dry land (m). */
export const FRINGE = { lo: -1.0, hi: 1.4 };

// =============================================================================================
// The module
// =============================================================================================
export function createGlowBays({ scene, state, player, boat, ocean, world, weather, rowing = null, remote = null, journal = null, camera = null, renderer = null, getFishing = () => null }) {
  const E = GLOW.emit;
  const bays = GLOW.bays.map((b) => { const w = bayWorld(b); return { ...b, wx: w.x, wz: w.z, I: ISLANDS.find((i) => i.id === b.island),
    ringsW: b.rings.map(([x, z]) => { const I = ISLANDS.find((i) => i.id === b.island); return { x: I.x + x, z: I.z + z }; }) }; });
  const G = () => { const g = state.g; if (!g.glow || typeof g.glow !== 'object') g.glow = { found: {}, settle: 0.5 }; if (!g.glow.found || typeof g.glow.found !== 'object') g.glow.found = {};
    if (!Number.isFinite(g.glow.settle)) g.glow.settle = 0.5; return g.glow; };

  // ---- points: a ring buffer, one draw call
  const N = GLOW.max;
  const pos = new Float32Array(N * 3), aA = new Float32Array(N * 4), aV = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) aA[i * 4] = -1e6;   // all dead
  const geo = new THREE.BufferGeometry();
  const pAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), aAttr = new THREE.BufferAttribute(aA, 4).setUsage(THREE.DynamicDrawUsage), vAttr = new THREE.BufferAttribute(aV, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pAttr); geo.setAttribute('aA', aAttr); geo.setAttribute('aV', vAttr);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const U = {
    uTime: { value: 0 }, uScale: { value: 400 }, uK: { value: 1 }, uSea: { value: 0 },
    uHull: { value: new THREE.Vector4(0, 0, 0.001, 0.001) }, uHullF: { value: new THREE.Vector2(0, 1) },
    uCore: { value: new THREE.Color(GLOW.look.core) }, uEdge: { value: new THREE.Color(GLOW.look.edge) }, uGain: { value: GLOW.look.gain },
    uFar: { value: new THREE.Vector2(GLOW.look.far[0], GLOW.look.far[1]) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `attribute vec4 aA; attribute vec3 aV;
      uniform float uTime, uScale, uK, uSea; uniform vec4 uHull; uniform vec2 uHullF, uFar;
      varying float vA; varying float vT;
      void main() {
        float age = uTime - aA.x, life = aA.y;
        if (age < 0.0 || age > life || uK <= 0.0) { vA = 0.0; vT = 0.0; gl_PointSize = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float u = age / life;
        vec3 p = position + aV * (1.0 - exp(-2.2 * age)) / 2.2;
        // never inside the hull (the boat sails over points she left at her bow)
        vec2 d = p.xz - uHull.xy; float lu = dot(d, uHullF), lv = dot(d, vec2(uHullF.y, -uHullF.x));
        float inHull = step(lu * lu / (uHull.z * uHull.z) + lv * lv / (uHull.w * uHull.w), 1.0) * step(uSea - 0.9, p.y);
        float fl = smoothstep(0.0, 0.05, age) * exp(-2.6 * u) * (1.0 - u);   // a quick flash that dies away
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float px = aA.z * uScale / max(0.1, -mv.z);
        float a = aA.w * fl * uK * (1.0 - inHull) * smoothstep(uFar.y, uFar.x, -mv.z);
        if (px < 2.0) { a *= (px / 2.0) * (px / 2.0); px = 2.0; }   // too small to draw: keep its light, spread over a pixel or two
        vA = a; vT = u;
        gl_PointSize = min(px * 2.6, 64.0);   // the soft halo round the point
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uCore, uEdge; uniform float uGain; varying float vA; varying float vT;
      void main() {
        if (vA <= 0.002) discard;
        vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = dot(c, c); if (r2 > 1.0) discard;
        float core = exp(-r2 * 12.0), halo = exp(-r2 * 3.0) * 0.45;
        vec3 col = mix(uEdge, uCore, core * (1.0 - 0.6 * vT));
        gl_FragColor = vec4(col * uGain, (core + halo) * vA);
      }`,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 2; points.name = 'glow-bays'; points.visible = false;
  scene.add(points);
  const ATTRS = [pAttr, aAttr, vAttr];
  let head = 0, dirtyLo = N, dirtyHi = -1, emitted = 0, tNow = 0;
  function emit(x, y, z, vx, vy, vz, life, size, bright) {
    if (emitted >= 900) return;   // a frame's ceiling
    const i = head; head = (head + 1) % N; emitted++;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    aV[i * 3] = vx; aV[i * 3 + 1] = vy; aV[i * 3 + 2] = vz;
    aA[i * 4] = tNow; aA[i * 4 + 1] = life * (0.75 + 0.5 * Math.random()); aA[i * 4 + 2] = size * (0.7 + 0.6 * Math.random()); aA[i * 4 + 3] = bright * curK;
    if (i < dirtyLo) dirtyLo = i; if (i > dirtyHi) dirtyHi = i;
  }
  function flush() {
    if (dirtyHi < dirtyLo) return;
    for (const a of ATTRS) { a.clearUpdateRanges(); a.addUpdateRange(dirtyLo * a.itemSize, (dirtyHi - dirtyLo + 1) * a.itemSize); a.needsUpdate = true; }
    dirtyLo = N; dirtyHi = -1;
  }

  // ---- mooring rings and the sand steps: one merged mesh (vertex colours), shown near a bay
  const props = new THREE.Mesh(buildProps(), makeToonMaterial({ vertexColors: true, key: 'glow-props' }));
  props.name = 'glow-props'; props.visible = false; props.castShadow = false; scene.add(props);
  function buildProps() {
    const parts = [];
    const add = (g, hex, x, y, z, ry = 0) => { g.rotateY(ry); g.translate(x, y, z); parts.push({ g: g.index ? g.toNonIndexed() : g, c: new THREE.Color(hex) }); };
    for (const B of bays) {
      for (const R of B.ringsW) {
        const gy = Math.min(world.groundAt(R.x, R.z), -1.2), top = 1.05;
        add(new THREE.CylinderGeometry(0.17, 0.2, top - gy, 9), '#5a4632', R.x, (top + gy) / 2, R.z);            // the pile
        add(new THREE.CylinderGeometry(0.18, 0.18, 0.22, 9), '#f2efe6', R.x, top - 0.16, R.z);                   // a white band to find it at night
        add(new THREE.TorusGeometry(0.16, 0.025, 6, 14), '#3b3d40', R.x + 0.21, 0.55, R.z, 0);                    // the iron ring
      }
      if (B.steps) {   // posts with a white band at both sides of the steps, and flat stepping stones between
        const S = B.steps, ax = B.I.x + S.a[0], az = B.I.z + S.a[1], bx = B.I.x + S.b[0], bz = B.I.z + S.b[1];
        const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, ry = Math.atan2(ux, uz);
        for (let k = 0; k <= 3; k++) for (const s of [-1, 1]) {
          const f = k / 3, x = ax + (bx - ax) * f + uz * s * (S.w + 0.2), z = az + (bz - az) * f - ux * s * (S.w + 0.2), gy = world.groundAt(x, z);
          add(new THREE.CylinderGeometry(0.07, 0.08, 1.3, 7), '#6b543a', x, gy + 0.4, z);
          add(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 7), '#f2efe6', x, gy + 0.95, z);
        }
        for (let k = 0; k < 7; k++) {
          const f = (k + 0.5) / 7, x = ax + (bx - ax) * f, z = az + (bz - az) * f, gy = world.groundAt(x, z);
          add(new THREE.BoxGeometry(1.5, 0.12, 0.7), k % 2 ? '#d9d2c0' : '#cfc6b0', x, gy + 0.02, z, ry);
        }
      }
    }
    let n = 0; for (const p of parts) n += p.g.attributes.position.count;
    const P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
    for (const p of parts) { const a = p.g.attributes; P.set(a.position.array, o * 3); Nn.set(a.normal.array, o * 3);
      for (let i = 0; i < a.position.count; i++) { C[(o + i) * 3] = p.c.r; C[(o + i) * 3 + 1] = p.c.g; C[(o + i) * 3 + 2] = p.c.b; } o += a.position.count; p.g.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.computeBoundingSphere(); return g;
  }

  // ---- the bays' small fish (trail makers), per bay in typed arrays
  const NF = E.fish.n;
  const fish = bays.map(() => ({ x: new Float32Array(NF), z: new Float32Array(NF), y: new Float32Array(NF), h: new Float32Array(NF), s: new Float32Array(NF), turn: new Float32Array(NF), dart: new Float32Array(NF), acc: new Float32Array(NF), init: false }));
  function seedFish(bi) {
    const B = bays[bi], F = fish[bi];
    for (let i = 0; i < NF; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * B.r * 0.8;
      F.x[i] = B.wx + Math.sin(a) * r; F.z[i] = B.wz + Math.cos(a) * r; F.y[i] = -0.25 - Math.random() * 0.9; F.h[i] = Math.random() * 6.283;
      F.s[i] = E.fish.speed[0] + Math.random() * (E.fish.speed[1] - E.fish.speed[0]); F.turn[i] = Math.random() * 3; F.dart[i] = 0; F.acc[i] = 0;
    }
    F.init = true;
  }

  // ---- state
  const P = {}, envO = { hour: 0, day: 1, cloud: 0, wind: 0, storm: 0, settle: 0.5 };
  let cur = null, curK = 0, curW = 0, levelT = 0, msgT = -99, fringeMsgT = -99, rainAcc = 0, lastHour = null;
  const prevTip = Array.from({ length: 16 }, () => new THREE.Vector3()), wasIn = new Uint8Array(16), hadTip = new Uint8Array(16);
  const wp = new THREE.Vector3(), prevBoat = new THREE.Vector3(), prevBob = new THREE.Vector3(), prevSwim = new THREE.Vector3();
  let hadBoat = false, hadBob = false, hadSwim = false, lureAcc = 0, floatAcc = 0, kickT = 0;
  const ok = { x: 0, z: 0, g: 0, band: false, has: false };
  const seaAt = (x, z) => (ocean && ocean.heightAt ? ocean.heightAt(x, z, tNow) : 0);
  const distB = (B, x, z) => Math.hypot(x - B.wx, z - B.wz);
  /** 0..1 how much of the bay's glow is at (x, z): full inside the bay, fading out through its mouth and edge. */
  const weightAt = (B, x, z) => { const d = distB(B, x, z); return d < B.r ? 1 : d > B.r + B.edge ? 0 : 1 - sstep(B.r, B.r + B.edge, d); };
  const waterOk = (x, z) => world.groundAt(x, z) < -0.25;

  // ---- the anchor rule (the host's boat): only at a mooring ring inside a bay
  const bowAt = (out) => { const b = boat.hullBow ?? 3.5; out.x = boat.position.x + Math.sin(boat.heading) * b; out.z = boat.position.z + Math.cos(boat.heading) * b; return out; };
  const _bow = { x: 0, z: 0 };
  if (boat && typeof boat.setAnchor === 'function') {
    const setAnchor0 = boat.setAnchor.bind(boat);
    boat.setAnchor = (on) => {
      if (!on) return setAnchor0(on);
      const bw = bowAt(_bow), B = bays.find((b) => distB(b, bw.x, bw.z) < b.r + b.edge * 0.6);
      if (!B) return setAnchor0(on);
      let best = Infinity; for (const R of B.ringsW) best = Math.min(best, Math.hypot(R.x - bw.x, R.z - bw.z));
      if (best > GLOW.ringReach) return { ok: false, text: `No anchoring in ${B.name}: the chain tears up the bottom. Use a mooring ring.` };
      const r = setAnchor0(on);
      return r && r.ok && r.text ? { ok: true, text: `Made fast to a mooring ring in ${B.name}.` } : r;
    };
  }

  // ---- the fringe rule (the local player on foot): no wading or landing at a bay's edge, except on the sand steps
  function fringe(t) {
    const m = player.mode, x = player.position.x, z = player.position.z;
    if (m !== 'walk') { ok.has = false; return; }
    let B = null; for (const b of bays) if (distB(b, x, z) < b.r + b.edge + 14) { B = b; break; }
    if (!B) { ok.has = false; return; }
    const g = world.groundAt(x, z), band = g > FRINGE.lo && g < FRINGE.hi && !onSteps(B, x, z, B.I.x, B.I.z);
    let bad = false;
    if (band && ok.has) bad = !ok.band || g > ok.g + 0.002;   // into the band from outside, or further up it: back. Deeper (away) is always fine.
    if (bad) {
      player.position.x = ok.x; player.position.z = ok.z; if (player.velocity) { player.velocity.x = 0; player.velocity.z = 0; }
      if (t - fringeMsgT > 6) { fringeMsgT = t; player.say(B.fringe, t); }
      return;
    }
    ok.x = x; ok.z = z; ok.g = g; ok.band = band; ok.has = true;
  }

  // ---- emitters
  function hullEmit(B, dt) {
    const bx = boat.position.x, bz = boat.position.z;
    const w = weightAt(B, bx, bz); if (w <= 0.01) { hadBoat = false; return; }
    let vx = 0, vz = 0; if (hadBoat && dt > 0) { vx = (bx - prevBoat.x) / dt; vz = (bz - prevBoat.z) / dt; }
    prevBoat.set(bx, 0, bz); hadBoat = true;
    const sp = Math.min(4, Math.hypot(vx, vz)), fx = Math.sin(boat.heading), fz = Math.cos(boat.heading), sx = fz, sz = -fx;
    const H = boat.hullShape, bow = boat.hullBow ?? 3.5, a = H ? H.a : 3.55, b = (H ? H.b : 1.25) * 0.92, c = H ? H.c : 0.1;
    const sea = boat.position.y;
    // bow: along the forward third of each side, the points slip outward and aft
    let n = (E.hull.perMs * sp + E.hull.still) * dt * w;
    while (n > 0) {
      if (n < 1 && Math.random() > n) break; n -= 1;
      for (let s = -1; s <= 1; s += 2) {
        const th = Math.random() * 1.2, lu = c + a * Math.cos(th) * 0.98, lv = s * b * Math.sin(th) * 1.04 + s * 0.04;
        const x = bx + fx * lu + sx * lv, z = bz + fz * lu + sz * lv;
        if (lu > bow + 0.4) continue;
        const ov = 0.12 + 0.15 * sp;
        emit(x, sea - 0.04, z, sx * s * ov - fx * 0.05, 0, sz * s * ov - fz * 0.05, E.hull.life, E.hull.size, E.hull.bright * w * (0.5 + 0.5 * Math.min(1, sp)));
      }
    }
    // the wake: a faint spread of points under her stern
    n = E.wake.perMs * sp * dt * w;
    while (n > 0) {
      if (n < 1 && Math.random() > n) break; n -= 1;
      const lv = (Math.random() * 2 - 1) * b * 0.8, lu = c - a * 0.92;
      emit(bx + fx * lu + sx * lv, sea - 0.08, bz + fz * lu + sz * lv, (Math.random() - 0.5) * 0.2, -0.02, (Math.random() - 0.5) * 0.2, E.wake.life, E.wake.size, E.wake.bright * w);
    }
  }
  function oarEmit(B, dt) {
    if (!rowing || !rowing.debug || !rowing.shown) { hadTip.fill(0); return; }
    const D = rowing.debug, tips = D.tips, oars = D.oars, nO = Math.min(tips.length, 16);
    boat.group.updateWorldMatrix(true, false);
    for (let i = 0; i < nO; i++) {
      if (!oars[i] || !oars[i].visible) { hadTip[i] = 0; wasIn[i] = 0; continue; }
      wp.copy(tips[i]); boat.group.localToWorld(wp);
      const w = weightAt(B, wp.x, wp.z), sea = seaAt(wp.x, wp.z), inW = wp.y < sea + 0.03 && w > 0.01;
      if (inW && hadTip[i] && wasIn[i]) {
        const dx = wp.x - prevTip[i].x, dz = wp.z - prevTip[i].z, L = Math.hypot(dx, dz);
        const n = Math.min(E.oar.max, Math.round(L * E.oar.perM + (Math.random() < (L * E.oar.perM) % 1 ? 1 : 0)));
        for (let k = 0; k < n; k++) {   // along the blade's path, each point turning off the stroke (the curl)
          const f = Math.random(), px = prevTip[i].x + dx * f, pz = prevTip[i].z + dz * f, sgn = (i & 1) ? 1 : -1, rr = 0.15 + Math.random() * 0.35;
          const tx = L > 1e-4 ? dx / L : 0, tz = L > 1e-4 ? dz / L : 0;
          emit(px + (Math.random() - 0.5) * 0.25, sea - 0.05 - Math.random() * 0.15, pz + (Math.random() - 0.5) * 0.25,
            (-tz * sgn * rr - tx * 0.25), 0, (tx * sgn * rr - tz * 0.25), E.oar.life, E.oar.size, E.oar.bright * w);
        }
      }
      if (!inW && wasIn[i] && hadTip[i]) {   // the blade comes out: a swirl of points where it left
        for (let k = 0; k < E.oar.out; k++) { const a = Math.random() * 6.283, r = Math.random() * 0.35;
          emit(wp.x + Math.sin(a) * r, sea - 0.04, wp.z + Math.cos(a) * r, Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35, E.oar.life * 0.8, E.oar.size, E.oar.bright * 0.8 * w); }
      }
      prevTip[i].copy(wp); hadTip[i] = 1; wasIn[i] = inW ? 1 : 0;
    }
  }
  function swimmerEmit(B, dt, x, y, z, facing, mode, speed, kick) {
    const w = weightAt(B, x, z); if (w <= 0.01) return;
    const fx = Math.sin(facing), fz = Math.cos(facing), sx = fz, sz = -fx;
    if (mode === 'dive') {   // all round the body, in the water
      let n = E.dive.perMs * speed * dt * w;
      while (n > 0) { if (n < 1 && Math.random() > n) break; n -= 1;
        const u = (Math.random() - 0.6) * 1.8, v = (Math.random() - 0.5) * 0.9, h = (Math.random() - 0.5) * 0.5;
        emit(x + fx * u + sx * v, y + h, z + fz * u + sz * v, -fx * 0.2 + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.1, -fz * 0.2 + (Math.random() - 0.5) * 0.2, E.dive.life, E.dive.size, E.dive.bright * w); }
      return;
    }
    const sea = seaAt(x, z);
    // the hands: small points round the fingers
    let n = (E.swim.perMs * speed + E.swim.still) * dt * w;
    while (n > 0) { if (n < 1 && Math.random() > n) break; n -= 1;
      const s = Math.random() < 0.5 ? -1 : 1, u = 0.35 + Math.random() * 0.4, v = s * (0.25 + Math.random() * 0.25);
      emit(x + fx * u + sx * v + (Math.random() - 0.5) * 0.12, sea - 0.06 - Math.random() * 0.12, z + fz * u + sz * v + (Math.random() - 0.5) * 0.12, -fx * 0.15, 0, -fz * 0.15, E.swim.life, E.swim.size, E.swim.bright * w); }
    // a kick lights the water behind the heels
    if (kick) for (let k = 0; k < E.swim.kick; k++) {
      const u = -0.9 - Math.random() * 0.5, v = (Math.random() - 0.5) * 0.5;
      emit(x + fx * u + sx * v, sea - 0.12 - Math.random() * 0.3, z + fz * u + sz * v, -fx * 0.35, -0.03, -fz * 0.35, E.swim.life * 1.2, E.swim.size * 1.2, E.swim.bright * w);
    }
  }
  const count = { rain: 0 };   // tests: rain sparks made so far
  const SC = { fear: 0, ax: 0, az: 0, x: 0, z: 0 };   // what scares a fish most (reused)
  function scare(sx, sz, r) { const dx = SC.x - sx, dz = SC.z - sz, d = Math.hypot(dx, dz); if (d < r && d > 1e-3) { const k = 1 - d / r; if (k > SC.fear) { SC.fear = k; SC.ax = dx / d; SC.az = dz / d; } } }
  function fishEmit(bi, B, dt, fishing) {
    const F = fish[bi]; if (!F.init) seedFish(bi);
    const FE = E.fish, bob = fishing && fishing.lookAt, fst = fishing ? fishing.state : 'idle', lureOn = !!bob && fst !== 'idle' && fst !== 'aim' && fst !== 'flight';
    for (let i = 0; i < NF; i++) {
      let x = F.x[i], z = F.z[i];
      // what scares it: the boat, the swimmer, the lure
      SC.fear = 0; SC.x = x; SC.z = z;
      scare(boat.position.x, boat.position.z, FE.fear + 2);
      if (player.mode === 'swim' || player.mode === 'dive') scare(player.position.x, player.position.z, FE.fear);
      if (lureOn) scare(bob.x, bob.z, E.lure.scatter);
      if (SC.fear > 0 && F.dart[i] <= 0) { F.dart[i] = 0.5 + Math.random() * 0.4; F.h[i] = Math.atan2(SC.ax, SC.az) + (Math.random() - 0.5) * 0.8; }
      if ((F.turn[i] -= dt) <= 0) { F.turn[i] = 1 + Math.random() * 3; F.h[i] += (Math.random() - 0.5) * 1.6; }
      // stay in the bay: turn home near the edge or in shallow water
      const dHome = distB(B, x, z); if (dHome > B.r * 0.9) { const want = Math.atan2(B.wx - x, B.wz - z); F.h[i] += Math.atan2(Math.sin(want - F.h[i]), Math.cos(want - F.h[i])) * Math.min(1, dt * 3); }
      const darting = F.dart[i] > 0; if (darting) F.dart[i] -= dt;
      const v = darting ? FE.dart : F.s[i], step = v * dt;
      const nx = x + Math.sin(F.h[i]) * step, nz = z + Math.cos(F.h[i]) * step;
      if (world.groundAt(nx, nz) > F.y[i] - 0.3) { F.h[i] += 2.2; continue; }
      F.x[i] = nx; F.z[i] = nz;
      // the trail: dense and bright when it darts, a dotted line when it cruises
      F.acc[i] += step * FE.perM * (darting ? 1.6 : 1);
      const w = weightAt(B, nx, nz), sea = seaAt(nx, nz);
      while (F.acc[i] >= 1) { F.acc[i] -= 1;
        emit(nx + (Math.random() - 0.5) * 0.1, Math.min(sea - 0.05, sea + F.y[i] + (Math.random() - 0.5) * 0.08), nz + (Math.random() - 0.5) * 0.1, 0, 0, 0, FE.life, FE.size, FE.bright * w * (darting ? 1.3 : 1)); }
    }
  }
  function fishingEmit(B, dt, fishing) {
    const bob = fishing && fishing.lookAt, st = fishing ? fishing.state : 'idle';
    if (!bob || st === 'idle' || st === 'aim' || st === 'flight') { hadBob = false; return; }
    const w = weightAt(B, bob.x, bob.z); if (w <= 0.01) { hadBob = false; return; }
    const sea = seaAt(bob.x, bob.z);
    if (bob.y > sea + 0.5) { hadBob = false; return; }   // in the air
    const dx = hadBob ? bob.x - prevBob.x : 0, dz = hadBob ? bob.z - prevBob.z : 0, L = Math.hypot(dx, dz);
    prevBob.copy(bob); hadBob = true;
    if (st === 'fight' || st === 'gaff') {   // a hooked fish lights the water where it turns
      let n = E.fight.rate * dt * w * (0.4 + Math.min(1.6, L / Math.max(dt, 1e-3) * 0.6));
      while (n > 0) { if (n < 1 && Math.random() > n) break; n -= 1;
        const a = Math.random() * 6.283, r = 0.2 + Math.random() * 0.9;
        emit(bob.x + Math.sin(a) * r, sea - 0.08 - Math.random() * 0.4, bob.z + Math.cos(a) * r, Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5, E.fight.life, E.fight.size, E.fight.bright * w); }
      return;
    }
    const item = fishing.debug && fishing.debug.item, isFloat = !item || item.mode === 'float' || item.mode === 'bottom';
    if (L < 1e-4) return;
    if (isFloat) {   // a short trail behind a moving float
      floatAcc += L * E.float.perM;
      while (floatAcc >= 1) { floatAcc -= 1; const f = Math.random();
        emit(bob.x - dx * f + (Math.random() - 0.5) * 0.06, sea - 0.04, bob.z - dz * f + (Math.random() - 0.5) * 0.06, 0, 0, 0, E.float.life, E.float.size, E.float.bright * w); }
    } else {         // a lure: a dotted line just under the surface
      lureAcc += L;
      while (lureAcc >= E.lure.dotEvery) { lureAcc -= E.lure.dotEvery;
        emit(bob.x, Math.min(sea - 0.1, bob.y), bob.z, 0, 0, 0, E.lure.life, E.lure.size, E.lure.bright * w); }
    }
  }
  function rainEmit(B, dt, cx, cz) {
    const rain = weather && weather.state ? weather.state.rain : 0; if (rain <= 0.02) { rainAcc = 0; return; }
    rainAcc += E.rain.rate * rain * dt;
    let guard = 0;
    while (rainAcc >= 1 && guard++ < 120) { rainAcc -= 1;
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * E.rain.radius, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      const w = weightAt(B, x, z); if (w <= 0.01) continue;
      emit(x, seaAt(x, z) - 0.03, z, 0, 0, 0, E.rain.life, E.rain.size, E.rain.bright * w); count.rain++; }
    if (rainAcc > 200) rainAcc = 0;
  }

  // ---- the journal page and the map
  function mapPlaces() {
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const L = world.mapPlaces; for (let i = L.length - 1; i >= 0; i--) if (L[i].glowBay) L.splice(i, 1);
    for (const B of bays) if (G().found[B.id]) L.push({ id: 'glow-' + B.id, kind: 'landmark', name: B.name, x: B.wx, z: B.wz, glowBay: true });
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function outlook(id) {
    const B = bays.find((b) => b.id === id) || bays[0];
    const ws = weather && weather.state ? weather.state : null;
    const day = state.g.day, hour = state.hour(), h = hour < 12 && hour > 6 ? 22 : hour;   // by day: tonight at ten
    glowParts(B, { hour: h, day, cloud: ws ? ws.cloud : 0, wind: ws ? ws.wind.speed : 0, storm: ws ? ws.storm : 0, settle: G().settle }, P);
    return { k: P.k, text: outlookText(B, P) };
  }
  if (journal && journal.addPage) journal.addPage({ id: 'glowbays', label: 'Glowing bays', count: () => [bays.filter((b) => G().found[b.id]).length, bays.length],
    html: () => {
      let h = '<div class="twj-page"><h3>Glowing bays</h3><p>In a few sheltered bays the water flashes blue wherever it moves at night. Rowing, swimming or a fish on the line all light it. The glow is brightest on dark moonless nights, in calm weather after several settled days.</p>';
      for (const B of bays) {
        const f = G().found[B.id];
        if (!f) { h += `<section><h4>A bay you have not found</h4><p>Somewhere in the ${esc(B.where)}.</p></section>`; continue; }
        h += `<section><h4>${esc(B.name)} <small>${esc(B.where)}, found on day ${f}</small></h4><p>${esc(B.what)}</p><p><b>Best:</b> ${esc(B.best)}</p><ul>${B.signs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul><p><b>Rule:</b> ${esc(B.rule)}</p><p>${esc(outlook(B.id).text)}</p></section>`;
      }
      return h + '</div>';
    } });
  state.on && state.on('load', () => { ok.has = false; lastHour = null; mapPlaces(); });
  mapPlaces();

  // ---- per frame
  function update(dt, t) {
    tNow = t; U.uTime.value = t; emitted = 0;
    const fx = player.mode === 'helm' ? boat.position.x : player.position.x, fz = player.mode === 'helm' ? boat.position.z : player.position.z;
    // the bay you are near (they are kilometres apart)
    let B = null; for (const b of bays) if (distB(b, fx, fz) < b.r + b.edge + GLOW.near) { B = b; break; }
    fringe(t);
    // settled weather, in game hours (saved)
    const hour = state.hour(), ws = weather && weather.state ? weather.state : null;
    if (lastHour != null) { let dh = hour - lastHour; if (dh < 0) dh += 24; if (dh < 3 && ws) {
      const g = G(), S = GLOW.settle, wind = ws.wind ? ws.wind.speed : 0;
      if (wind > S.rough || ws.storm > 0.3) g.settle = Math.max(0, g.settle - dh / S.fallHours);
      else if (wind < S.calm) g.settle = Math.min(1, g.settle + dh / S.riseHours); } }
    lastHour = hour;
    props.visible = !!B;
    if (B !== cur) { cur = B; levelT = 0; hadBoat = false; hadBob = false; hadSwim = false; hadTip.fill(0); }
    if (!B) { curK = 0; points.visible = aliveUntil > t; if (points.visible) flush(); return; }
    if ((levelT -= dt) <= 0) {
      levelT = 0.5;
      envO.hour = hour; envO.day = state.g.day; envO.cloud = ws ? ws.cloud : 0; envO.wind = ws && ws.wind ? ws.wind.speed : 0; envO.storm = ws ? ws.storm : 0; envO.settle = G().settle; envO.month = undefined;
      curK = glowParts(B, envO, P).k;
      // first sight of the glow: the journal and the map (a bay seen by day only gets a hint)
      const inside = distB(B, fx, fz) < B.r + 4;
      if (inside && curK > 0.12 && !G().found[B.id]) {
        G().found[B.id] = state.g.day; mapPlaces(); player.say(`${B.name}: the water flashes blue wherever it moves. It is in your journal (J).`, t); msgT = t;
      } else if (inside && curK <= 0.12 && t - msgT > 120 && !G().found[B.id] && P.dark < GLOW.light.minDark) {
        msgT = t; player.say(`This is ${B.name}. Its water glows at night, best when the moon is dark.`, t);
      }
    }
    U.uK.value = 1;
    if (curK > 0.005) {
      // the camera's scale: pixels per metre at 1 m
      if (camera && renderer) U.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
      const H = boat.hullShape, a = H ? H.a : 3.55, b = H ? H.b : 1.25, c = H ? H.c : 0.1, hx = Math.sin(boat.heading), hz = Math.cos(boat.heading);
      U.uHull.value.set(boat.position.x + hx * c, boat.position.z + hz * c, a * 1.02, b * 0.98); U.uHullF.value.set(hx, hz); U.uSea.value = boat.position.y;
      const fishing = getFishing();
      hullEmit(B, dt);
      oarEmit(B, dt);
      // you, in the water
      const m = player.mode;
      if (m === 'swim' || m === 'dive') {
        const p = player.position; let sp = 0;
        if (hadSwim && dt > 0) sp = Math.min(3, Math.hypot(p.x - prevSwim.x, p.z - prevSwim.z, m === 'dive' ? p.y - prevSwim.y : 0) / dt);
        prevSwim.copy(p); hadSwim = true;
        kickT -= dt; const kick = m === 'swim' && sp > 0.25 && kickT <= 0; if (kick) kickT = 0.55;
        swimmerEmit(B, dt, p.x, p.y, p.z, player.facing ?? 0, m, sp, kick);
      } else hadSwim = false;
      // friends in the water (co-op)
      if (remote && remote.entries) for (const e of remote.entries) {
        const md = e && e.cur ? e.cur[14] : 0; if (!e || e.leaving || (md !== 1 && md !== 2)) continue;
        swimmerEmit(B, dt, e.dx, e.dy, e.dz, e.fAng || 0, md === 2 ? 'dive' : 'swim', Math.min(3, e.speed || 0), false);
      }
      fishEmit(bays.indexOf(B), B, dt, fishing);
      fishingEmit(B, dt, fishing);
      rainEmit(B, dt, fx, fz);
      if (emitted) aliveUntil = t + 3.5;
    }
    points.visible = aliveUntil > t;
    flush();
  }
  let aliveUntil = -1;

  return {
    update, outlook, bays, GLOW, data: G,
    get level() { return cur ? curK : 0; },
    get bay() { return cur; },
    get live() { let n = 0; for (let i = 0; i < N; i++) { const age = tNow - aA[i * 4]; if (age >= 0 && age <= aA[i * 4 + 1]) n++; } return n; },
    debug: { points, props, fish, parts: P, count, emit, onSteps: (B, x, z) => onSteps(B, x, z, B.I.x, B.I.z), weightAt },
  };
}
