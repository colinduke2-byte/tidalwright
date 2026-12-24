// Tidewright: rogue waves. In a storm the open sea throws two kinds of wave at whoever is out in it:
//   the big seas of every storm (kind 'sea', as since Phase 3): a short steep ridge every minute or so;
//   a rogue wave (kind 'wall', Phase 8): rare, more than twice the height of the seas around it, a wall of water with a
//   long crest and a deep trough running ahead of it. It is seen coming from 300 m off, about half a minute away.
// The rule for both: meet it bow-on and she climbs it; take it on the beam and she is knocked down.
//
// const rogue = createRogue({ scene, ocean, boat, player, net, rnd, sea });   (weather.js makes it and steps it)
//   sea: { sigma(), wave(), shelter(), windDir(), time() }   the weather where the boat is (weather.js)
//   rogue.update(dt, t)           once per frame, before the boat is stepped
//   rogue.spawn(t, opts)          throw one now: { kind: 'sea' | 'wall', amp, lead, offset, angle, force }
//   rogue.onWave(fn)              fn({ phase: 'warn' | 'brace' | 'hit', kind, x, z, dx, dz, strength, eta, how })
//   rogue.snapshot() / apply()    co-op: the host's wave goes out in the weather snapshot; guests draw and feel the same one
//   rogue.risk                    0..1: how likely the sea here is to throw a rogue wave (the barometer's note reads it)
//   rogue.glassNote()             what a barometer adds about it, or ''
// The wave's shape lives in ocean.js (ocean.setRogue: the surface every boat and swimmer rides); nothing here touches the
// sea while no wave is running.
import { cutAir } from './hullcut.js';   // nothing of the sea inside a hull
import { seamless } from './noise.js';
import * as THREE from 'three';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)
import { onShift, shiftXZ, shiftArray } from './origin.js';
import { audio as sharedAudio } from './audio.js';   // Phase 11: the moving origin (places here are local metres)

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ───────────────────────── Every number, in one table ─────────────────────────
export const ROGUE = {
  // The two kinds. front, back: length of the face and of the back (m); width: half length of the crest (m); trough: depth
  // of the hollow ahead, as a share of the height; speed m/s; life s; lead: seconds from its start to the boat; amp: height
  // in a storm that has just begun, ampAdd: more in a full storm (m); gap: mean seconds between them at storm 0.5 and 1.0;
  // sight: seconds ahead the first warning comes; brace: seconds ahead the second; lane: how far off its track still warns (m).
  sea: { front: 7, back: 14, width: 45, trough: 0, speed: 10, life: 21, lead: 9.5, amp: 2.4, ampAdd: 2.2, gap: [75, 38], sight: 5.5, brace: 0, lane: 60, aim: 32, spread: 0.9 },
  wall: { front: 11, back: 26, width: 170, trough: 0.32, speed: 11.5, life: 48, lead: 30, amp: 6.2, ampAdd: 2.2, gap: [900, 420], sight: 22, brace: 7, lane: 210, aim: 40, spread: 0.5 },
  keep: 5,               // a wall's warnings stay on screen this long, whatever else is said meanwhile (s)
  ref: 4.2,              // a wave this high at the boat is knock strength 1 (lays her on her beam ends under full sail), m
  // When they come: storm severity (weather sigma), sea height (weather wave) and open water (weather shelter) above these.
  when: { sigma: 0.5, wave: 2.2, shelter: 0.9, wallSigma: 0.55, wallWave: 2.4 },
  // Meeting one. Angles are between her bow and where the wave comes from (0 = bow-on, 90 = beam-on, 180 = from astern).
  meet: {
    bow: 35,             // inside this she is bow-on: she climbs it
    beamFrom: 70, beamTo: 115,   // between these she is beam-on: the full blow
    stern: 160,          // beyond this it is dead astern
    bowK: 0.3,           // share of the blow she takes bow-on
    sternK: 0.62,        // and dead astern (she is pooped, and may broach)
    wallBeamK: 1.25,     // a wall of water on the beam hits harder still
    noWay: 1.2,          // below this speed (m/s) she has no steerage: the bow falls off and she takes more
    noWayK: 0.45,        // the least share she takes without steerage
    overboard: 0.7,      // from this blow up, whoever is on deck goes over the side
    least: 0.12,         // a blow under this is not felt
    max: 1.5,            // the hardest blow (boat.knock's limit)
  },
  risk: { say: 0.5, quiet: 0.15, glass: 0.4 },   // when the rough-water sign is said, when it may be said again, when the glass notes it
  // A wall of water is heard: a low roar, loudest inside `near` m of its crest, silent beyond `far` m (seen from about 300 m).
  roar: { gain: 0.65, near: 25, far: 330 },
  spume: { n: 140, rate: 90, reach: 130, life: 1.3 },   // spray torn off a wall's crest: points, per second, how far along the crest from the viewer (m), seconds
};
export const ROGUE_KINDS = ['sea', 'wall'];

// ───────────────────────── The words ─────────────────────────
export const ROGUE_TEXT = {
  sea: 'Big wave coming. Hold on!',
  rough: 'Crests are steepening and breaking. Give rough water room.',
  crest: (where) => `A steep crest is rising ${where}.`,
  brace: 'Keep steerage and brace for the crest.',
  bow: 'She climbed the crest bow-on and came through.',
  beam: 'The crest caught her beam-on and knocked her down.',
  quarter: 'The crest caught her on the quarter and threw her round.',
  stern: 'The crest broke over her stern.',
  glass: 'The glass is very low. Watch for a steep crest.',
};

// ───────────────────────── The rules (pure: tests/wx/rogue-rules.mjs) ─────────────────────────
/** How she lies to a wave travelling along (dx, dz), from her heading (rad, as boat.heading):
 *  { along, beam, angle }: along = -1 with her bow into it, +1 running before it; beam > 0 when it comes over her
 *  starboard side (it travels toward port); angle 0..180 degrees between her bow and where it comes from. */
export function lieTo(heading, dx, dz, out = {}) {
  const fx = Math.sin(heading), fz = Math.cos(heading), n = Math.hypot(dx, dz) || 1;
  out.along = (dx * fx + dz * fz) / n; out.beam = (dx * fz - dz * fx) / n;
  out.angle = Math.acos(clamp(-out.along, -1, 1)) / RAD;
  return out;
}
/** Two modules keep a warning up (this one and waterspouts.js): the newest held warning owns the screen and the older one stands down,
 *  so they never take turns saying their own lines every frame. `owner` is a module's own hold object. */
export function holdsScreen(player, owner, t) { const h = player && player.heldWarn; return !h || h.owner === owner || t >= h.until; }
/** The share of a wave's blow she takes at that angle (degrees), and what to call it. speed: her speed through the water
 *  (m/s); held: she lies to her anchor or mooring (no steerage needed); wall: it is a wall of water. */
export function meetShare(angle, speed = 9, held = false, wall = false) {
  const M = ROGUE.meet, a = clamp(angle, 0, 180);
  let k, how;
  if (a <= M.beamFrom) { k = lerp(M.bowK, 1, sstep(M.bow, M.beamFrom, a)); how = k < 0.65 ? 'bow' : 'beam'; }
  else if (a <= M.beamTo) { k = 1; how = 'beam'; }
  else { k = lerp(1, M.sternK, sstep(M.beamTo, M.stern, a)); how = a >= M.stern - 12 ? 'stern' : a > M.beamTo + 12 ? 'quarter' : 'beam'; }
  if (wall && how === 'beam') k *= lerp(1, M.wallBeamK, sstep(M.beamFrom - 15, M.beamFrom, a) * (1 - sstep(M.beamTo, M.beamTo + 20, a)));
  // No steerage: she cannot hold her head up to it (a boat at anchor lies head to wind and needs none).
  if (!held && a < 90 && Math.abs(speed) < M.noWay) k = Math.max(k, lerp(M.noWayK, k, sstep(0.3, M.noWay, Math.abs(speed))));
  return { k, how };
}
/** What a wave does to her. height: the wave's height where she is (m); the rest as meetShare.
 *  { strength (for boat.knock, 0 = not felt), overboard, how: 'bow' | 'quarter' | 'beam' | 'stern', share } */
export function meetWave(height, angle, speed = 9, held = false, wall = false) {
  const M = ROGUE.meet, m = meetShare(angle, speed, held, wall);
  const raw = clamp(height / ROGUE.ref, 0, M.max), s = clamp(raw * m.k, 0, M.max);
  return { strength: s >= M.least ? s : 0, overboard: s >= M.overboard && m.how !== 'bow', how: m.how, share: m.k };   // nobody is washed off a boat that takes it on the bow
}
/** Where a wave comes from, as her crew would call it: 'ahead' | 'astern' | 'to port' | 'to starboard'. */
export function crestBearing(heading, dx, dz) {
  const L = lieTo(heading, dx, dz);
  return L.angle <= 50 ? 'ahead' : L.angle >= 130 ? 'astern' : L.beam > 0 ? 'to starboard' : 'to port';
}
/** How likely the sea is to throw a rogue wave, 0..1: a storm, a big sea and open water together. */
export function rogueRisk(sigma, wave, shelter) {
  const W = ROGUE.when;
  return sstep(W.sigma, 0.85, sigma) * sstep(W.wave, 3.1, wave) * sstep(0.7, W.shelter, shelter);
}
/** The height a new wave gets (m) in a storm of that severity. */
export const rogueHeight = (kind, sigma) => { const K = ROGUE[kind] || ROGUE.sea; return K.amp + K.ampAdd * sstep(0.5, 1, sigma); };
/** Mean seconds between waves of a kind in a storm of that severity. */
export const rogueGap = (kind, sigma) => { const K = ROGUE[kind] || ROGUE.sea; return lerp(K.gap[0], K.gap[1], sstep(0.5, 1, sigma)); };

// ───────────────────────── Spume: spray torn off the crest of a wall of water ─────────────────────────
function createSpume(scene, ocean) {
  const N = ROGUE.spume.n, pos = new Float32Array(N * 3).fill(-999), vel = new Float32Array(N * 3), life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  const uniforms = { uCol: { value: new THREE.Color('#f4fbff') }, uScale: { value: 800 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`attribute float aLife; uniform float uScale; varying float vL;
      void main() { vL = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aLife > 0.0 ? clamp((0.9 + 2.2 * (1.0 - aLife)) * uScale / -mv.z, 1.5, 64.0) : 0.0; }`,
    fragmentShader: /* glsl */`uniform vec3 uCol; varying float vL;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (vL <= 0.0 || d > 1.0) discard;
        gl_FragColor = vec4(uCol, (1.0 - d) * (1.0 - d) * min(1.0, vL * 2.5) * 0.55);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 6; points.visible = false; points.name = 'tw-rogue-spume'; cutAir(mat, '(modelMatrix * vec4(position, 1.0)).xyz');
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer, sc, camera) => { renderer.getDrawingBufferSize(size); uniforms.uScale.value = size.y * 0.5 * camera.projectionMatrix.elements[5]; };
  if (scene) scene.add(points);
  let next = 0, debt = 0, seed = 7331;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  return {
    points,
    /** The origin moved (origin.js): the spume in flight. */
    shift(dx, dz) { shiftArray(pos, dx, dz); geo.attributes.position.needsUpdate = true; },
    /** R: the running wave (null: none); (vx, vz): where the viewer is; k: 0..1 how much spray. */
    update(dt, t, R, vx, vz, k) {
      if (R && k > 0) {
        const S = ROGUE.spume, age = t - R.t0, cx = R.x + R.dx * R.speed * age, cz = R.z + R.dz * R.speed * age;
        const l0 = clamp((vx - cx) * R.dz - (vz - cz) * R.dx, -R.width, R.width);   // the part of the crest nearest the viewer
        debt = Math.min(8, debt + dt * S.rate * k);
        while (debt >= 1) {
          debt -= 1;
          const l = l0 + (rnd() * 2 - 1) * S.reach, x = cx + R.dz * l - R.dx * 1.5, z = cz - R.dx * l - R.dz * 1.5;
          const i = next; next = (next + 1) % N;
          pos[i * 3] = x; pos[i * 3 + 1] = ocean.heightAt(x, z, t) + 0.2; pos[i * 3 + 2] = z;
          const sp = R.speed * (1.05 + 0.35 * rnd());
          vel[i * 3] = R.dx * sp; vel[i * 3 + 1] = 1.5 + rnd() * 3.5; vel[i * 3 + 2] = R.dz * sp;
          life[i] = 1;
        }
      } else debt = 0;
      let alive = 0;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt / ROGUE.spume.life;
        if (life[i] <= 0) { life[i] = 0; pos[i * 3 + 1] = -999; continue; }
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 1] -= 6 * dt;
        alive++;
      }
      if (alive > 0 || points.visible) { geo.attributes.position.needsUpdate = true; geo.attributes.aLife.needsUpdate = true; }
      points.visible = alive > 0;
      if (ocean.look) uniforms.uCol.value.copy(ocean.look.foam.value);
    },
  };
}

/** How loud a wall's roar is (0..1) for an ear `ahead` m in front of its crest (negative: the crest has passed) and `aside` m
 *  from the middle of it, `age` s into a wave that lasts `life` s. Only walls of water roar. */
export function roarLevel(kind, ahead, aside, age, life) {
  if (kind !== 1) return 0;
  const R = ROGUE.roar, W = ROGUE.wall.width;
  const near = 1 - sstep(R.near, R.far, ahead < 0 ? -2.5 * ahead : ahead);   // once past, it drops away faster than it came
  return near * near * (1 - sstep(W, W * 2, Math.abs(aside))) * sstep(0, 6, age) * (1 - sstep(life - 6, life - 1, age));
}

// ───────────────────────── What is heard (the shared audio bus, as the waterspouts' roar) ─────────────────────────
function createRoar() {
  let ctx = null, gain = null, filter = null, failed = false, was = 0;
  sharedAudio.onReady(() => {
    if (ctx || failed) return;
    try {
      ctx = sharedAudio.ctx; if (!ctx) { failed = true; return; }
      const len = ctx.sampleRate * 3, data = new Float32Array(len), join = Math.min(2000, len >> 1);
      let b = 0, s = 90121;
      for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; b = (b + 0.035 * (s / 2147483648 - 1)) / 1.035; data[i] = b * 3.4; }
      const loop = seamless(data, join), buf = ctx.createBuffer(1, loop.length, ctx.sampleRate); buf.copyToChannel(loop, 0);
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 90; filter.Q.value = 0.8;
      gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(filter); filter.connect(gain); gain.connect(sharedAudio.outside || sharedAudio.out); src.start(0);
    } catch (e) { failed = true; ctx = null; gain = null; }
  });
  return {
    update(level, t) {
      if (!gain || (level <= 0 && was <= 0)) return;
      was = level;
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(ROGUE.roar.gain * level * (0.88 + 0.12 * Math.sin(t * 1.7)), now, 0.35);
      filter.frequency.setTargetAtTime(90 + 330 * level, now, 0.5);   // it opens up as it nears
    },
  };
}

// ───────────────────────── The waves ─────────────────────────
export function createRogue({ scene = null, ocean, boat = null, player = null, net = null, rnd = Math.random, sea }) {
  const R = { on: false, id: 0, kind: 0, x: 0, z: 0, dx: 0, dz: 1, amp: 0, t0: 0, T0: 0, lead: 0, speed: 10, width: 45,
    warned: false, braced: false, hit: false, lastS: 1e9 };
  const next = { sea: 30, wall: rogueGap('wall', 0.75) * (0.3 + 1.4 * rnd()) };
  const fns = [], snap = [0, 0, 0, 0, 0, 0, 0, 0], _lie = {};
  const spume = scene && typeof document !== 'undefined' ? createSpume(scene, ocean) : null;
  const roar = createRoar();
  let heard = 0;
  const hear = (level, t) => { heard = level; roar.update(level, t); };
  const way = { x: 0, z: 0, px: 0, pz: 0, ok: false };   // the boat's velocity over the ground, measured (leeway and drift included)
  const hold = { text: '', until: 0 };                    // a warning stays up for a few seconds, whatever else is said meanwhile
  let auto = true, simT = 0, risk = 0, roughSaid = false, last = null;
  // The origin moved (origin.js, Phase 11): the running wave, the boat's last place (her measured way must not see a jump)
  // and the spume. The sea's own copy of the wave (ocean.js ROGUE) moves with the ocean's subscriber.
  const offShift = onShift((dx, dz) => { shiftXZ(dx, dz, R); way.px -= dx; way.pz -= dz; spume?.shift(dx, dz); }, 'rogue');

  const isGuest = () => !!net && net.mode === 'guest';
  const aboard = () => !!player && (player.mode === 'helm' || player.mode === 'crew');
  const kindOf = () => ROGUE[ROGUE_KINDS[R.kind]] || ROGUE.sea;
  const say = (text, t, keep = 0) => { if (!player || !player.say) return; player.say(text, t); hold.text = keep > 0 ? text : ''; hold.until = t + keep; if (keep > 0) player.heldWarn = { owner: hold, until: t + keep }; };   // (the newest held warning owns the screen: see holdsScreen)

  function start(o, t) {
    const K = ROGUE[ROGUE_KINDS[o.kind]] || ROGUE.sea;
    R.on = true; R.id = o.id; R.kind = o.kind ? 1 : 0; R.x = o.x; R.z = o.z; R.dx = o.dx; R.dz = o.dz; R.amp = o.amp; R.t0 = o.t0; R.T0 = o.T0;
    R.lead = o.lead; R.speed = K.speed; R.width = K.width;
    R.warned = t - R.t0 > o.lead - K.sight + 1.5; R.braced = R.warned && t - R.t0 > o.lead - K.brace + 1.5; R.hit = false; R.lastS = 1e9;
    ocean.setRogue?.({ x: R.x, z: R.z, dx: R.dx, dz: R.dz, t0: R.t0, speed: K.speed, amp: R.amp, life: K.life, front: K.front, back: K.back, width: K.width, trough: K.trough });
  }
  /** Aim a wave at the boat (or the swimmer): it starts `lead` seconds away and builds as it comes. */
  function spawn(t, opts = {}) {
    const kind = opts.kind === 'wall' || opts.kind === 1 ? 1 : 0, K = ROGUE[ROGUE_KINDS[kind]];
    const onBoat = aboard() || (net && net.mode === 'host' && boat && boat.crewed !== false);
    const target = onBoat && boat ? boat.position : player && player.mode === 'swim' ? player.position : opts.force && boat ? boat.position : null;
    if (!target) return false;
    const lead = opts.lead ?? K.lead, a = sea.windDir() + (opts.angle ?? (rnd() - 0.5) * K.spread), dx = Math.sin(a), dz = Math.cos(a);
    const off = opts.offset ?? (rnd() + rnd() - 1) * K.aim;   // most are not dead on
    let tx = target.x, tz = target.z;
    if (boat && target === boat.position) {   // where she will be
      if (way.ok) { tx += way.x * lead; tz += way.z * lead; } else { tx += Math.sin(boat.heading) * boat.speed * lead; tz += Math.cos(boat.heading) * boat.speed * lead; }
    }
    start({ id: (R.id % 9999) + 1, kind, x: tx - dx * K.speed * lead + dz * off, z: tz - dz * K.speed * lead - dx * off, dx, dz,
      amp: opts.amp ?? rogueHeight(ROGUE_KINDS[kind], sea.sigma()), t0: t, T0: sea.time(), lead }, t);
    return true;
  }
  const _ev = { phase: '', kind: 'sea', x: 0, z: 0, dx: 0, dz: 0, strength: 0, eta: 0, how: '' };
  function emit(phase, strength, eta, how = '') {
    const K = kindOf();
    _ev.phase = phase; _ev.kind = ROGUE_KINDS[R.kind]; _ev.x = R.x + R.dx * K.speed * (simT - R.t0); _ev.z = R.z + R.dz * K.speed * (simT - R.t0);
    _ev.dx = R.dx; _ev.dz = R.dz; _ev.strength = strength; _ev.eta = eta; _ev.how = how;
    for (const fn of fns) fn(_ev);
  }

  function update(dt, t) {
    simT = t;
    if (boat && dt > 0) {
      const vx = (boat.position.x - way.px) / dt, vz = (boat.position.z - way.pz) / dt, k = Math.min(1, dt * 1.5);
      if (way.ok && Math.hypot(vx, vz) < 30) { way.x += (vx - way.x) * k; way.z += (vz - way.z) * k; } else { way.x = 0; way.z = 0; way.ok = true; }   // (a jump is not sailing)
      way.px = boat.position.x; way.pz = boat.position.z;
    }
    if (hold.text && t < hold.until && holdsScreen(player, hold, t)) { if (player.message !== hold.text) player.say(hold.text, t); } else hold.text = '';
    const W = ROGUE.when, s = sea.sigma(), w = sea.wave(), sh = sea.shelter();
    risk = rogueRisk(s, w, sh);
    // The first signs: rough, confused water. Said once each time the sea gets that way.
    if (risk < ROGUE.risk.quiet) roughSaid = false;
    else if (!roughSaid && risk >= ROGUE.risk.say && auto && !guided() && aboard() && !R.on) { roughSaid = true; say(ROGUE_TEXT.rough, t); }
    if (!isGuest()) {
      if (!R.on && auto && !(guided() && noteHeld('rogue')) && s > W.sigma && w > W.wave && sh > W.shelter) {
        next.sea -= dt; if (s > W.wallSigma && w > W.wallWave) next.wall -= dt;
        if (next.wall <= 0) { next.wall = rogueGap('wall', s) * (0.5 + rnd()); next.sea = Math.max(next.sea, 25); spawn(t, { kind: 'wall' }); }
        else if (next.sea <= 0) { next.sea = rogueGap('sea', s) * (0.7 + 0.6 * rnd()); spawn(t); }
      } else if (s <= W.sigma) next.sea = Math.min(next.sea, 25);
    }
    if (!R.on) { hear(0, t); if (spume) spume.update(dt, t, null, 0, 0, 0); return; }
    const K = kindOf(), age = t - R.t0;
    if (age >= K.life || age < -1) { R.on = false; hear(0, t); ocean.setRogue?.(null); if (spume) spume.update(dt, t, null, 0, 0, 0); return; }
    // Where is the crest relative to whoever is at risk here: the boat when aboard (or hosting), else a swimmer.
    const me = aboard() && boat ? boat.position : player && player.mode === 'swim' ? player.position : boat && !isGuest() ? boat.position : null;
    if (spume) {
      const v = me || (boat && boat.position);
      spume.update(dt, t, R.kind === 1 && v ? R : null, v ? v.x : 0, v ? v.z : 0, sstep(0, 6, age) * (1 - sstep(K.life - 6, K.life - 2, age)));
    }
    // The roar is for whoever listens: aboard, at the boat; else where the player stands or swims.
    const ear = aboard() && boat ? boat.position : (player && player.position) || me;
    if (ear) { const ex = ear.x - R.x, ez = ear.z - R.z; hear(roarLevel(R.kind, ex * R.dx + ez * R.dz - K.speed * age, ex * R.dz - ez * R.dx, age, K.life), t); }
    if (!me) return;
    const rx = me.x - R.x, rz = me.z - R.z, sAhead = rx * R.dx + rz * R.dz - K.speed * age, l = rx * R.dz - rz * R.dx;
    // Time until the crest arrives, from how fast the gap is closing (a boat running before it is caught slowly).
    const closing = R.lastS < 1e8 && dt > 0 ? clamp((R.lastS - sAhead) / dt, 1, 30) : K.speed, eta = sAhead / closing;
    const onBoat = !!boat && me === boat.position, felt = !!player && (aboard() || player.mode === 'swim');
    if (!R.warned && sAhead > 0 && eta < K.sight && Math.abs(l) < K.lane) {
      R.warned = true;
      if (felt) say(R.kind === 1 ? ROGUE_TEXT.crest(onBoat ? crestBearing(boat.heading, R.dx, R.dz) : 'nearby') : ROGUE_TEXT.sea, t, R.kind === 1 ? ROGUE.keep : 0);
      emit('warn', clamp(R.amp / ROGUE.ref, 0, 1), eta);
    }
    if (R.kind === 1 && R.warned && !R.braced && sAhead > 0 && eta < K.brace && Math.abs(l) < K.lane) {
      R.braced = true;
      if (felt) say(ROGUE_TEXT.brace, t, ROGUE.keep);
      emit('brace', clamp(R.amp / ROGUE.ref, 0, 1), eta);
    }
    if (!R.hit && R.lastS < 1e8 && R.lastS > 1.5 && sAhead <= 1.5) {
      R.hit = true;
      const local = ocean.rogueAt ? Math.max(0, ocean.rogueAt(me.x, me.z, t)) : R.amp * Math.exp(-(l * l) / (K.width * K.width));
      let m;
      if (onBoat) {
        const L = lieTo(boat.heading, R.dx, R.dz, _lie);
        m = meetWave(local, L.angle, boat.speed, !!boat.anchored || !!(boat.moor && boat.moor.on), R.kind === 1);
      } else { const raw = clamp(local / ROGUE.ref, 0, 1); m = { strength: raw >= ROGUE.meet.least ? raw : 0, overboard: false, how: '', share: 1 }; }
      last = { id: R.id, kind: ROGUE_KINDS[R.kind], height: local, strength: m.strength, how: m.how, overboard: m.overboard, share: m.share };
      if (m.strength > 0) {
        if (R.kind === 1 && onBoat && aboard()) say(ROGUE_TEXT[m.how] || ROGUE_TEXT.beam, t);   // (damage.js names the damage after it, if there is any)
        if (onBoat && !isGuest()) boat.knock?.(R.dx, R.dz, m.strength);
        if (aboard() && m.overboard) player.knockOverboard?.(R.dx, R.dz);
        emit('hit', m.strength, 0, m.how);
      } else if (R.kind === 1 && onBoat && aboard() && local > 1) say(ROGUE_TEXT.bow, t);
    }
    R.lastS = sAhead;
  }

  return {
    wave: R, next,
    get active() { return R.on; },
    get kind() { return R.on ? ROGUE_KINDS[R.kind] : ''; },
    get risk() { return risk; },
    get roar() { return heard; },   // the wall's roar as it is heard now, 0..1 (tests)
    get auto() { return auto; }, set auto(v) { auto = !!v; },
    /** What the last wave did to whoever was here: { id, kind, height, strength, how, overboard, share } (tests). */
    get lastHit() { return last; },
    onWave(fn) { fns.push(fn); return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); }; },
    spawn, update, offShift,
    glassNote() { return risk >= ROGUE.risk.glass ? ROGUE_TEXT.glass : ''; },
    /** Co-op, host: the running wave as numbers for the weather snapshot (a reused array), or 0. */
    snapshot() {
      if (!R.on) return 0;
      snap[0] = R.id; snap[1] = Math.round(R.x); snap[2] = Math.round(R.z); snap[3] = Math.round(Math.atan2(R.dx, R.dz) * 1000);
      snap[4] = Math.round(R.amp * 10); snap[5] = Math.round(R.T0 * 10) / 10; snap[6] = Math.round(R.lead * 10); snap[7] = R.kind;
      return snap;
    },
    /** Co-op, guest: the host's wave. est: the host's weather time now, as the guest reckons it. Bad data is ignored. */
    apply(r, est, t) {
      if (!Array.isArray(r) || r.length < 7 || !r.every(Number.isFinite)) return;
      if (r[0] === R.id && R.on) return;
      const kind = r[7] === 1 ? 1 : 0, life = ROGUE[ROGUE_KINDS[kind]].life, age = clamp(est - r[5], 0, life), a = r[3] / 1000;
      if (age < life - 0.5 && (r[0] !== R.id || age < 2)) start({ id: r[0], kind, x: r[1], z: r[2], dx: Math.sin(a), dz: Math.cos(a), amp: clamp(r[4] / 10, 0, 12), t0: t - age, T0: r[5], lead: r[6] / 10 }, t);
    },
  };
}
