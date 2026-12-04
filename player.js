// Tidewright on-foot character: walking, swimming, diving and spear fishing.
// createPlayer(scene, ocean, world, boat, life, log, camera, domElement, state) -> player (see the object in createPlayer).
// Conventions: y up, sea level y = 0, 1 unit = 1 m, forward = (sin a, 0, cos a).
// update(dt, t, input) with input = { keys: Set, pressed: Set (codes pressed this frame), camYaw, locked, faceAim }.
// The player reads the left mouse button and pointer position itself (from domElement) and exposes them as
// player.mouse = { held, pressed, released } for the frame, so the rod code can share them.
//
// The character model and every pose come from character.js: buildCharacter() makes the rig, createAnimator(rig) is the
// blended state machine. animate() below only describes what the player is doing (mode, speed, tool, transit, ...).
// Scripted moves (st.transit): 'hop' (step ashore, hop aboard), 'dive' (jump overboard), 'climb' (out of the water onto
// the boat or the dock: reach, pull up, knee over the edge), 'tumble' (knocked overboard by a wave).
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { buildSpeciesMesh } from './sealife.js';

import { buildCharacter, createAnimator } from './character.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const smooth = (x) => x * x * (3 - 2 * x);

// ---- Tuning (speeds in m/s; swim numbers are multiplied by state.stat('swimSpeed')) ----
const WALK = 3.3, RUN = 6.0;
const WALK_ACC = 26, WALK_DEC = 34;          // m/s^2: full walk speed in ~0.13 s, dead stop from a walk in ~0.1 s
const WALK_TURN = 15;                        // 1/s: facing follows the stick
const SWIM = 1.9, SWIM_FAST = 3.0;           // at the surface
const DIVE = 2.3, DIVE_FAST = 3.6, VERT = 2.1;
const SWIM_ACC = 3.4, SWIM_GLIDE = 1.5;      // 1/s: pick-up while stroking, glide when you stop
const SWIM_TURN = 5.5, DIVE_TURN = 5;        // 1/s: the body turns, the motion follows the body
const BUOY_DEPTH = 2.2, BUOY_RISE = 0.4;     // idle within 2.2 m of the surface: float up at 0.4 m/s
const BREATH_REFILL = 3.5;                   // seconds to refill at the surface
const WADE_TO_SWIM = -1.15, SWIM_TO_WADE = -0.95;   // ground height thresholds (hysteresis): chest deep
const STEP_UP = 0.45;
const JUMP_V = 3.6;                            // m/s: Space on land, a hop of about 0.65 m
const ROD_IX = { idle: 0, charge: 1, whip: 2, flight: 3, wait: 4, bite: 5, fight: 6, landed: 7, retract: 8 };
const SPEAR_LEN = 1.9, TIP = 1.2;            // tip leads the grip by 1.2 m
const CHARGE_TIME = 0.55, RELOAD = 0.28, HIT_STOP = 0.09;
const SPEAR_V = 17;                          // m/s at full charge, times state.stat('spearSpeed')
const ASSIST_RAY = 0.9, ASSIST_CONE = 0.13;  // lock a fish within 0.9 m of the cursor ray or 7.5 degrees of the aim line
const CATCH_BREATH = 'Catch your breath first.';
const PROTECTED = {
  cetacean: 'Leave the dolphins alone. They are not for spearing.',
  turtle: 'Sea turtles are protected. Let it swim on.',
  ray: 'Manta rays are protected. Let it glide.',
  whaleshark: 'Whale sharks are protected. Admire it, do not spear it.',
};
const COL = { shirt: '#2f5d8a', skin: '#f2c79c', hat: '#ffd27a', band: '#e8553d', shorts: '#e0a04a', shoe: '#5b4033',
  fin: '#ffb347', snorkel: '#ff6a3d', shaft: '#c99a62', metal: '#d9e2e8', line: '#f4fbff' };

function buildSpear() {
  const g = new THREE.Group(); g.name = 'spear';
  const M = (c) => makeToonMaterial({ color: c, key: 'player' });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, SPEAR_LEN, 6).rotateX(Math.PI / 2), M(COL.shaft));
  shaft.position.z = SPEAR_LEN * 0.5 - 0.75; g.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.26, 6).rotateX(Math.PI / 2), M(COL.metal));
  tip.position.z = SPEAR_LEN - 0.75 + 0.12; g.add(tip);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 6).rotateX(Math.PI / 2), M(COL.band));
  band.position.z = -0.65; g.add(band);   // rubber sling loop at the tail
  for (const m of g.children) { m.castShadow = true; }
  return g;
}

// Overlay material for aim helpers: always readable, drawn over the water.
function overlayMat(color, opacity) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  return m;
}
function ladder(len, wood) {
  const g = new THREE.Group(); g.name = 'tw-ladder';
  const M = makeToonMaterial({ color: wood, key: 'player' });
  for (const sx of [-0.2, 0.2]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.06), M); r.position.set(sx, -len / 2, 0); r.castShadow = true; g.add(r); }
  for (let y = -0.22; y > -len + 0.1; y -= 0.3) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.07), M); r.position.set(0, y, 0); g.add(r); }
  return g;
}

// ---------------------------------------------------------------------------------------------
export function createPlayer(scene, ocean, world, boat, life, log, camera, domElement, state = null) {
  const stat = (name, fallback) => (state ? state.stat(name) : fallback);
  const ch = buildCharacter(), anim = createAnimator(ch);
  scene.add(ch.root);
  const spear = buildSpear(); scene.add(spear);
  const tether = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4).translate(0, 0.5, 0).rotateX(Math.PI / 2),
    makeToonMaterial({ color: COL.line, key: 'player' }));
  tether.visible = false; scene.add(tether);

  // The boat's own sailor stands in for us at the helm. Find it without touching ocean.js:
  // the captain group sits at local z = -2.15 in the boat model.
  let captain = null;
  boat.group.traverse((o) => { if (!captain && o.isGroup && Math.abs(o.position.z + 2.15) < 1e-3 && Math.abs(o.position.y - 0.78) < 1e-3) captain = o; });
  if (!captain) captain = boat.debug?.model?.captain ?? null;
  // The seated sailor is a character.js rig too: it gets its own animator (hand on the tiller, trimming, looking around).
  const helmRig = captain?.children[0]?.userData?.rig ?? null, helmAnim = helmRig ? createAnimator(helmRig) : null;
  const tillerObj = boat.debug?.model?.tiller ?? null;

  const dock = world.dock, deckY = world.dockDeck?.y ?? (dock?.y ?? 1.15) + 0.06;
  const hut = world.hut, fire = world.fire;
  // Deck rectangles: the walkway and the wider head at the seaward end.
  const deckRects = world.dockDeck?.segments ?? (dock ? [
    { x0: dock.x - 1.15, x1: dock.x + 1.15, z0: dock.zend - 0.2, z1: dock.zroot + 0.25 },
    { x0: dock.x - 1.15, x1: dock.x + 2.75, z0: dock.zend - 0.2, z1: dock.zend + 3.6 }] : []);
  function onDeck(x, z) {
    for (let i = 0; i < deckRects.length; i++) { const s = deckRects[i]; if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return true; }
    return false;
  }
  // Nearest point on the deck, kept `inset` in from the edge. Returns the xz distance to it.
  function nearestDeck(x, z, inset, out) {
    let best = 1e9;
    for (let i = 0; i < deckRects.length; i++) {
      const s = deckRects[i];
      const cx = clamp(x, Math.min(s.x0 + inset, s.x1 - inset), Math.max(s.x0 + inset, s.x1 - inset));
      const cz = clamp(z, Math.min(s.z0 + inset, s.z1 - inset), Math.max(s.z0 + inset, s.z1 - inset));
      const d = Math.hypot(x - cx, z - cz);
      if (d < best) { best = d; out.x = cx; out.z = cz; }
    }
    return best;
  }
  // Height you would stand at, given the height you are at now (decks only count from above).
  function surfaceAt(x, z, curY) {
    const g = world.groundAt(x, z);
    if (curY > deckY - 0.75 && onDeck(x, z)) return Math.max(g, deckY);
    if (world.walkHeight) { const w = world.walkHeight(x, z); if (w > g + 0.02 && curY > w - 0.75) return w; }   // docks and decks on every loaded island
    return g;
  }

  // Ladders: small visual cues for where you climb out (dock end, boat stern). Named 'tw-ladder'.
  if (dock) { const l = ladder(1.9, '#7a5233'); l.position.set(dock.x + 0.8, deckY + 0.05, (deckRects[1]?.z0 ?? dock.zend) - 0.06); scene.add(l); }
  { const l = ladder(1.25, '#9a6a43'); l.position.set(0.5, 0.78, -3.37); boat.group.add(l); }

  // Boat-local -> world (x, z) without matrices (safe outside render).
  const boatLocal = (lx, lz, out) => {
    const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
    out.x = p.x + lx * c + lz * s; out.z = p.z - lx * s + lz * c; return out;
  };
  // distance (xz) from a point to the boat's keel line (stern -3.1 .. bow 3.5)
  function boatDist(x, z) {
    const h = boat.heading, fx = Math.sin(h), fz = Math.cos(h), dx = x - boat.position.x, dz = z - boat.position.z;
    const a = clamp(dx * fx + dz * fz, -3.1, 3.5);
    return Math.hypot(dx - fx * a, dz - fz * a);
  }

  // ---------------- state ----------------
  const position = new THREE.Vector3(), velocity = new THREE.Vector3();
  const st = {
    vy: 0, yaw: 0, ph: 0, moveBlend: 0, charge: 0, charging: false, wantCharge: false, throwT: 0, reloadT: 0,
    forceUp: false, scareT: 0, nearT: 0, transit: null, lastMode: 'helm', blendT: 0,
    yawRate: 0, stepHalf: 0, strokeHalf: 0, knockT: 0, seated: false, bubbleT: 2, hitT: 0, lowAirSaid: false, wade: 0, slope: 0,
    grounded: true, glide: 0, action: null, dockClimb: false,
    boardAt: { x: 0, y: 0.8, z: -2.15 },   // target of a transit to mode 'crew', in boat space
  };
  const cur = anim.cur;   // the blended pose (channel -> value)
  // what animate() tells the animator (see character.js createAnimator), and the same for the seated sailor
  const AS = { mode: 'walk', speed: 0, vy: 0, yawRate: 0, wade: 0, slope: 0, grounded: true, tool: 'spear', holding: true, charge: 0, throwT: 0, reload: 0,
    rod: 0, rodPower: 0, rodT: 0, rodRun: 0, reel: 0, toolDir: null, transit: null, knocked: 0, strokePh: null };
  const AT = { kind: 'hop', u: 0, fromSeat: false, toSeat: false, edge: null };
  const HS = { mode: 'helm', rudder: 0, trim: 0, tiller: null, tillerSide: -1 };
  const _edge = new THREE.Vector3(), _tool = new THREE.Vector3(), _till = new THREE.Vector3();
  // for presence (remote-players.js) and tests: what the body is doing beyond `mode`
  const animState = { transit: null, u: 0, fromSeat: false, toSeat: false, grounded: true, knocked: 0, vy: 0, get clip() { return anim.state; } };
  const spearSt = { state: 'hand', pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), start: new THREE.Vector3(),
    t: 0, d: 0, range: 8, v0: 15, hit: null, lock: null, lockIndex: -1, fishMesh: null, fishScale: 1, prev: new THREE.Vector3(), inWater: false };
  const fishMeshes = new Map();
  const rel = { mesh: null, t: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(), scale: 1 };   // a released fish swimming off

  // pointer
  const mouse = { held: false, pressed: false, released: false, ndc: new THREE.Vector2(), has: false };
  let pPressed = false, pReleased = false;
  domElement.addEventListener('pointerdown', (e) => { if (e.button === 0) { mouse.held = true; pPressed = true; } });
  window.addEventListener('pointerup', (e) => { if (e.button === 0 && mouse.held) { mouse.held = false; pReleased = true; } });
  window.addEventListener('blur', () => { if (mouse.held) { mouse.held = false; pReleased = true; } });
  window.addEventListener('pointermove', (e) => {
    const r = domElement.getBoundingClientRect();
    mouse.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); mouse.has = true;
  });
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), aimPt = new THREE.Vector3();

  // temps
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _hand = new THREE.Vector3(), _q = new THREE.Quaternion();
  const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _e = new THREE.Euler(), Z = new THREE.Vector3(0, 0, 1);
  const _land = { x: 0, z: 0, y: 0 }, _b = { x: 0, z: 0 }, _d = { x: 0, z: 0 }, _wantV = new THREE.Vector3();
  const NO_KEYS = new Set();

  // ---------------- small effects: surface rings and bubbles ----------------
  const RINGS = 10, rings = [];
  {
    const geo = new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2);
    for (let i = 0; i < RINGS; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: 0, depthWrite: false, fog: false }));
      m.visible = false; m.renderOrder = 6; m.frustumCulled = false; scene.add(m);
      rings.push({ m, t: 0, life: 1, r0: 0.2, r1: 1, a: 0.6 });
    }
  }
  let ringI = 0;
  function ring(x, z, t, r0, r1, life, a = 0.6) {
    const R = rings[ringI]; ringI = (ringI + 1) % RINGS;
    R.t = 0; R.life = life; R.r0 = r0; R.r1 = r1; R.a = a;
    R.m.position.set(x, ocean.heightAt(x, z, t) + 0.05, z); R.m.visible = true; R.m.scale.setScalar(r0); R.m.material.opacity = a;
  }
  const BUB = 36, bub = { p: new Float32Array(BUB * 3), v: new Float32Array(BUB * 3), life: new Float32Array(BUB), size: new Float32Array(BUB), n: 0, i: 0 };
  const bubMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4),
    new THREE.MeshBasicMaterial({ color: '#eaffff', transparent: true, opacity: 0.8, depthWrite: false, fog: false }), BUB);
  bubMesh.frustumCulled = false; bubMesh.visible = false; bubMesh.renderOrder = 5; scene.add(bubMesh);
  for (let i = 0; i < BUB; i++) { _m.makeScale(0, 0, 0); bubMesh.setMatrixAt(i, _m); }
  function bubbles(n, x, y, z, spread, up = 1) {
    for (let j = 0; j < n; j++) {
      const i = bub.i; bub.i = (bub.i + 1) % BUB; const k = i * 3;
      bub.p[k] = x + (Math.random() - 0.5) * spread; bub.p[k + 1] = y + (Math.random() - 0.5) * spread; bub.p[k + 2] = z + (Math.random() - 0.5) * spread;
      bub.v[k] = (Math.random() - 0.5) * spread * 3; bub.v[k + 1] = (0.5 + Math.random() * 0.9) * up; bub.v[k + 2] = (Math.random() - 0.5) * spread * 3;
      bub.life[i] = 0.7 + Math.random() * 0.8; bub.size[i] = 0.045 + Math.random() * 0.065;
    }
    bub.n = BUB; bubMesh.visible = true;
  }
  function updateEffects(dt, t) {
    for (let i = 0; i < RINGS; i++) {
      const R = rings[i]; if (!R.m.visible) continue;
      R.t += dt; const u = R.t / R.life;
      if (u >= 1) { R.m.visible = false; continue; }
      R.m.scale.setScalar(lerp(R.r0, R.r1, 1 - (1 - u) * (1 - u)));
      R.m.material.opacity = R.a * (1 - u) * (1 - u);
      R.m.position.y = ocean.heightAt(R.m.position.x, R.m.position.z, t) + 0.05;
    }
    if (bub.n > 0) {
      let alive = 0;
      for (let i = 0; i < BUB; i++) {
        if (bub.life[i] <= 0) continue;
        const k = i * 3; bub.life[i] -= dt;
        bub.v[k] *= 1 - Math.min(1, dt * 3); bub.v[k + 2] *= 1 - Math.min(1, dt * 3); bub.v[k + 1] += (1.3 - bub.v[k + 1]) * Math.min(1, dt * 2);
        bub.p[k] += bub.v[k] * dt; bub.p[k + 1] += bub.v[k + 1] * dt; bub.p[k + 2] += bub.v[k + 2] * dt;
        const dead = bub.life[i] <= 0 || bub.p[k + 1] > -0.05;
        if (dead) bub.life[i] = 0; else alive++;
        const s = dead ? 0 : bub.size[i] * Math.min(1, bub.life[i] * 4);
        _m.makeScale(s, s, s); _m.setPosition(bub.p[k], bub.p[k + 1], bub.p[k + 2]); bubMesh.setMatrixAt(i, _m);
      }
      bubMesh.instanceMatrix.needsUpdate = true;
      if (!alive) { bub.n = 0; bubMesh.visible = false; }
    }
    if (rel.mesh) {   // a released fish darts away
      rel.t += dt;
      const sp = 1 + rel.t * 5;
      rel.pos.addScaledVector(rel.dir, sp * dt);
      const u = rel.t / 1.3, sc = rel.scale * (u > 0.7 ? Math.max(0, 1 - (u - 0.7) / 0.3) : 1);
      _e.set(-Math.asin(clamp(rel.dir.y, -1, 1)), Math.atan2(rel.dir.x, rel.dir.z) + Math.sin(t * 22) * 0.2, 0, 'YXZ');
      _m.compose(rel.pos, _q.setFromEuler(_e), _s.setScalar(sc));
      rel.mesh.setMatrixAt(0, _m); rel.mesh.instanceMatrix.needsUpdate = true;
      const sw = rel.mesh.geometry.getAttribute('aSwim'); if (sw) { sw.array[0] = t * 9; sw.array[1] = 1.6; sw.needsUpdate = true; }
      if (u >= 1) { rel.mesh.visible = false; rel.mesh = null; }
    }
  }

  // ---------------- aim helpers (shown while charging) ----------------
  const aimG = new THREE.Group(); aimG.name = 'spear-aim'; aimG.visible = false; scene.add(aimG);
  const aimMat = overlayMat('#ffd27a', 0.7), aimSoft = overlayMat('#ffd27a', 0.28), lockMat = overlayMat('#ffffff', 0.9);
  const aimLine = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0).rotateX(Math.PI / 2), aimMat);
  const aimMax = new THREE.Mesh(aimLine.geometry, aimSoft);                 // faint: how far a full charge reaches
  const aimEnd = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 5, 16), aimMat);
  const aimDrop = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1, 4).translate(0, -0.5, 0), aimSoft);   // depth cue: down to the seabed
  const aimFoot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 14).rotateX(-Math.PI / 2), aimSoft);
  const lockRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 5, 24), lockMat);
  const hitMat = overlayMat('#ffffff', 0), hitFlash = new THREE.Mesh(new THREE.TorusGeometry(1, 0.14, 5, 20), hitMat);
  hitFlash.visible = false; hitFlash.renderOrder = 31; hitFlash.frustumCulled = false; scene.add(hitFlash);
  for (const m of [aimMax, aimLine, aimEnd, aimDrop, aimFoot, lockRing]) { m.renderOrder = 30; m.frustumCulled = false; aimG.add(m); }
  // aim solution, refreshed every frame while charging
  const A = { dir: new THREE.Vector3(0, 0, 1), target: new THREE.Vector3(), raw: new THREE.Vector3(), lock: null, lockPos: new THREE.Vector3(),
    lockDist: 0, searchT: 0, inReach: false, full: 8, reach: 4, locked: false };

  const player = {
    mode: 'helm', position, velocity, facing: 0, hand: ch.hand, model: ch.root, tool: 'spear', breath: 1, aim: null,
    get charge() { return st.charging ? st.charge : 0; },
    get spearOut() { return spearSt.state !== 'hand'; },
    get underwater() { return player.mode === 'dive' && position.y < -0.45; },
    get depth() { return Math.max(0, -position.y); },
    get hitStop() { return st.hitT; },                 // seconds since the last spear hit started (0.. HIT_STOP while frozen), else 0
    get reloading() { return st.reloadT > 0; },
    mouse, message: '', messageAt: -99, near: { boat: false, shore: false, shoreFast: false, deep: false, dock: false, use: null },
    prompt: '',                                         // what E does right now ('' if nothing), for the HUD
    // Co-op hooks, all set by crew.js and unused in solo. Mode 'crew' = aboard and on your feet (not seated).
    seat: { x: 0, z: -2.15 },                           // where mode 'helm' sits, in boat space (the helm; crew.js moves it for the sails seat)
    onInteract: null,                                   // (t) => true if crew.js handled E
    onNear: null,                                       // () => called after `near` and `prompt` are refreshed, to adjust the prompt
    crewMove: null,                                     // (dt, t, input, want, position, velocity) => yaw change; moves us on the deck in mode 'crew'
    board,                                              // (toMode, lx, lz, ly): hop or climb aboard to a spot given in boat space
    aimTarget: A.target, aimLocked: false, aimInReach: false,   // where a throw would go; valid while charge > 0
    aimRay: null,                                       // camera.js: { origin, direction } to aim along instead of the cursor (mouse captured), else null
    breathWarn: false, captain,
    say(text, t) { player.message = text; player.messageAt = t ?? player._t ?? 0; },
    _t: 0,
    debug: { st, spear: spearSt, aim: A, cur, anim, helmAnim },   // for scripted tests
    animState,                                          // { transit: kind or null, u, fromSeat, toSeat, grounded, knocked, vy, clip }
    fishing: null,                                      // index.html may set this to the fishing module so the arms follow the rod (else window.__tw.fishing)
    knockOverboard,                                     // (dx, dz) => true if a wave threw us off the boat (only from 'helm' or 'crew')
    setMode, update,
  };

  function setMode(mode, opts = {}) {
    const prev = player.mode, oldY = position.y;
    player.mode = mode;
    if (mode === 'helm') {
      ch.root.visible = false; if (captain) captain.visible = true;
      if (prev !== 'helm' && helmAnim) helmAnim.snap();
      position.copy(boat.position); velocity.set(0, 0, 0);
    } else {
      ch.root.visible = true; if (captain) captain.visible = false;
      if (opts.x != null) position.set(opts.x, opts.y ?? position.y, opts.z);
      if (mode === 'walk') { const s = surfaceAt(position.x, position.z, opts.y ?? 9); if (opts.y == null) position.y = s; }
      if (mode === 'swim' && opts.y == null) position.y = ocean.heightAt(position.x, position.z, player._t) - 0.1;
      if (mode === 'dive' && opts.y == null) position.y = Math.max(-2, world.groundAt(position.x, position.z) + 1);
      if (opts.facing != null) { player.facing = st.yaw = opts.facing; ch.root.rotation.y = st.yaw; }
      // keep the body where it was on screen: the pose blends over ~0.4 s instead of popping
      if (prev !== 'helm' && prev !== mode && opts.x == null) cur.pelvisY += clamp(oldY - position.y, -1.6, 1.6);
      if (prev === 'helm') anim.snap();
    }
    if (!opts.keepVy) st.vy = 0;
    st.forceUp = false;
    if (prev !== mode) st.lastMode = prev;
    if (st.charging) st.charging = false;
  }

  // Find the nearest spot to step ashore from the boat (dock deck or beach), within 6 m.
  function findLanding(out) {
    let best = 1e9;
    for (let r = 1.8; r <= 6.01; r += 0.6) for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU, x = boat.position.x + Math.sin(a) * r, z = boat.position.z + Math.cos(a) * r;
      if (boatDist(x, z) < 1.4) continue;
      const deck = onDeck(x, z) && onDeck(x + 0.5, z) && onDeck(x - 0.5, z) && onDeck(x, z + 0.5) && onDeck(x, z - 0.5), g = world.groundAt(x, z);
      if (!deck && g < -0.45) continue;
      const d = r + (deck ? 0 : 0.5);
      if (d < best) { best = d; out.x = x; out.z = z; out.y = deck ? Math.max(deckY, g) : g; }
    }
    return best < 1e9;
  }

  // A scripted move (step ashore, climb aboard, climb the dock, jump in). kind: 'hop' | 'dive' | 'climb' | 'tumble'.
  function startTransit(toMode, x, y, z, dur, arc, kind = 'hop') {
    const m = player.mode, seated = m === 'helm';
    const T = st.transit = { toMode, fx: position.x, fy: position.y, fz: position.z, x, y, z, t: 0, dur, arc, kind,
      fromSeat: seated, toSeat: toMode === 'helm', ax: 0, az: 0, ex: 0, ey: 0, ez: 0, u1: 0.16, ua: 0 };
    if (kind === 'climb') {
      // the edge we climb over (E, kept relative to the target so it rides with the boat) and where we hang below it (A)
      let ex, ez, ey;
      if (toMode === 'walk') { nearestDeck(position.x, position.z, 0, _d); ex = _d.x; ez = _d.z; ey = deckY + 0.02; }
      else {
        const h = boat.heading, fx = Math.sin(h), fz = Math.cos(h), dx = position.x - boat.position.x, dz = position.z - boat.position.z;
        // over the rail abeam of the spot we are going to, on the side we are swimming on
        const side = dx * fz - dz * fx >= 0 ? 1 : -1, a = clamp((x - boat.position.x) * fx + (z - boat.position.z) * fz, -2.7, 2.9);
        const b = side * 1.45 * 0.8 * Math.sqrt(Math.max(0.05, 1 - ((a - 0.2) / 3.9) ** 2));
        ex = boat.position.x + fx * a + fz * b; ez = boat.position.z + fz * a - fx * b; ey = boat.position.y + 0.92;
        T.ax = fz * side * 0.5; T.az = -fx * side * 0.5;
      }
      T.ex = ex - x; T.ez = ez - z; T.ey = ey - y;
      if (toMode === 'walk') { const ox = position.x - ex, oz = position.z - ez, ol = Math.hypot(ox, oz) || 1; T.ax = ox / ol * 0.42; T.az = oz / ol * 0.42; }
      T.ax += T.ex; T.az += T.ez;
      // swim in first (longer from further away), then the climb itself takes about a second
      const dA = Math.hypot(x + T.ax - position.x, z + T.az - position.z), tA = 0.16 + dA * 0.22;
      T.dur = tA + 0.95; T.u1 = tA / T.dur;
    }
    if (m === 'helm' || m === 'crew') { setMode('walk'); position.set(T.fx, T.fy, T.fz); }
    st.charging = false; st.wantCharge = false;
  }

  // A breaking wave (weather.js): thrown off the boat into the water with a short tumble. Only from the helm, a seat or
  // the deck; never on land, and never onto land (it tries the other side, then gives up). (dx, dz) is the way the wave travels.
  function knockOverboard(dx, dz) {
    const m = player.mode, t = player._t;
    if (st.transit || (m !== 'helm' && m !== 'crew')) return false;
    const l = Math.hypot(dx, dz); if (!(l > 1e-4)) return false;
    dx /= l; dz /= l;
    if (m === 'helm') { seatWorld(_b); position.set(_b.x, boat.position.y + 0.8, _b.z); }
    const h = boat.heading, rx = Math.cos(h), rz = -Math.sin(h);     // the boat's port side (local +x) in the world
    let side = dx * rx + dz * rz >= 0 ? 1 : -1, ok = false, tx = 0, tz = 0;
    for (let i = 0; i < 2 && !ok; i++, side = -side) {
      const off = (position.x - boat.position.x) * rx + (position.z - boat.position.z) * rz;
      const out = 1.45 + 1.6 - side * off;                            // clear of the hull on that side
      tx = position.x + rx * side * out + dx * 0.5; tz = position.z + rz * side * out + dz * 0.5;
      ok = world.groundAt(tx, tz) < WADE_TO_SWIM - 0.2 && boatDist(tx, tz) > 1.5;
    }
    if (!ok) return false;
    st.yaw = player.facing = Math.atan2(tx - position.x, tz - position.z) + Math.PI; ch.root.rotation.y = st.yaw;   // over backwards
    startTransit('swim', tx, ocean.heightAt(tx, tz, t) - 0.1, tz, 0.85, 0.9, 'tumble');
    player.say('Washed overboard. Swim back to the boat and press E to climb aboard.', t);
    return true;
  }
  // where mode 'helm' sits, in the world (the helm seat slides up to windward with the sailor)
  function seatWorld(out) {
    const atTiller = Math.abs(player.seat.z + 2.15) < 0.01 && Math.abs(player.seat.x) < 0.01;
    return boatLocal(player.seat.x + (atTiller && captain ? captain.position.x : 0), player.seat.z, out);
  }

  // ---------------- interaction (E) ----------------
  // Boat actions first (step ashore, jump overboard, board), then the dock climb, then anything registered with state.
  function interact(t) {
    const m = player.mode, N = player.near;
    if (player.onInteract && player.onInteract(t)) return;
    if (m === 'helm' || m === 'crew') {
      if (m === 'helm') { seatWorld(_b); position.set(_b.x, boat.position.y + 0.8, _b.z); }
      else { _b.x = position.x; _b.z = position.z; }
      if (N.shore) {
        st.yaw = player.facing = Math.atan2(_land.x - _b.x, _land.z - _b.z); ch.root.rotation.y = st.yaw;
        startTransit('walk', _land.x, _land.y, _land.z, m === 'helm' ? 0.75 : 0.6, 0.8);
      } else {
        const h = boat.heading;   // from the helm over the port side; from the deck over the nearer side
        const side = m === 'crew' && (position.x - boat.position.x) * Math.cos(h) - (position.z - boat.position.z) * Math.sin(h) < 0 ? -1 : 1;
        const tx = _b.x + Math.cos(h) * 2.2 * side, tz = _b.z - Math.sin(h) * 2.2 * side;
        st.yaw = player.facing = h + Math.PI / 2; ch.root.rotation.y = st.yaw;
        startTransit('swim', tx, ocean.heightAt(tx, tz, t) - 0.1, tz, m === 'helm' ? 0.85 : 0.7, 1.0, 'dive');
        player.say('Over the side. Swim back to the boat and press E to climb aboard.', t);
      }
    } else if (N.boat) {
      seatWorld(_b);
      const d = Math.hypot(_b.x - position.x, _b.z - position.z), wet = m !== 'walk';
      startTransit('helm', _b.x, boat.position.y + 0.8, _b.z, wet ? 1.05 + d * 0.08 : 0.65, wet ? 0 : 0.7, wet ? 'climb' : 'hop');
      if (wet) ring(position.x, position.z, t, 0.3, 1.3, 0.8);
    } else if (N.dock) {
      nearestDeck(position.x, position.z, 0.5, _d);
      startTransit('walk', _d.x, deckY, _d.z, 1.15, 0, 'climb');
      ring(position.x, position.z, t, 0.3, 1.3, 0.8);
    } else if (N.use) {
      N.use.use();
    }
  }
  // crew.js: hop (from land) or climb (from the water) aboard, to the spot (lx, lz) in boat space, ly above the boat's origin.
  function board(toMode, lx, lz, ly = 0.8) {
    if (st.transit) return;
    st.boardAt.x = lx; st.boardAt.y = ly; st.boardAt.z = lz;
    boatLocal(lx, lz, _b);
    const d = Math.hypot(_b.x - position.x, _b.z - position.z), wet = player.mode !== 'walk';
    startTransit(toMode, _b.x, boat.position.y + ly, _b.z, wet ? 1.05 + d * 0.08 : 0.6, wet ? 0 : 0.7, wet ? 'climb' : 'hop');
    if (wet) ring(position.x, position.z, player._t, 0.3, 1.3, 0.8);
  }

  function refreshNear() {
    const N = player.near, m = player.mode;
    N.dock = false; N.use = null;
    if (m === 'helm' || m === 'crew') {
      N.boat = false;
      const land = findLanding(_land);
      N.shore = land && Math.abs(boat.speed) < 1.5; N.shoreFast = land && !N.shore;
      player.prompt = N.shore ? 'E step ashore' : 'E jump overboard';
      if (player.onNear) player.onNear();
      return;
    }
    N.shore = N.shoreFast = false;
    N.boat = boatDist(position.x, position.z) < 3.5 && position.y > -1.6 && m !== 'dive' && !(m === 'walk' && position.y > 2.6);
    if (m === 'swim' && deckRects.length) N.dock = nearestDeck(position.x, position.z, 0.5, _d) < 2.4;   // within about 1.9 m of any deck edge
    if (!N.boat && !N.dock && m !== 'dive' && state?.nearestInteractable) N.use = state.nearestInteractable(position.x, position.z) ?? null;
    player.prompt = N.boat ? 'E board the boat' : N.dock ? 'E climb onto the dock' : N.use ? (N.use.label ?? 'E use') : '';
    if (player.onNear) player.onNear();
  }

  // ---------------- spear ----------------
  function isProtected(sp) { return sp.protect ?? (sp.id === 'whaleshark' ? PROTECTED.whaleshark : PROTECTED[sp.family] ?? null); }
  function fishMeshFor(sp) {
    let m = fishMeshes.get(sp.id);
    if (!m) { m = buildSpeciesMesh(sp, 1); m.castShadow = false; m.visible = false; m.frustumCulled = false; scene.add(m); fishMeshes.set(sp.id, m); }
    if (rel.mesh === m) rel.mesh = null;
    return m;
  }
  const inWaterMode = () => player.mode === 'swim' || player.mode === 'dive';
  // How far the tip reaches at full charge: the upgrade stat underwater, a little less thrown from the surface or the shore.
  function fullRange() { return stat('spearRange', 8) * (player.mode === 'dive' ? 1 : player.mode === 'swim' ? 0.85 : 0.9); }
  const reachAt = (charge) => A.full * (0.5 + 0.5 * charge);
  const speedAt = (charge) => SPEAR_V * stat('spearSpeed', 1) * (0.65 + 0.35 * charge);

  // camera.js: point `ray` along player.aimRay (the screen-centre ray, set while the mouse is captured) or, without one,
  // through the cursor. False when there is neither.
  function aimFromRay() {
    const r = player.aimRay;
    if (r) { ray.ray.origin.copy(r.origin); ray.ray.direction.copy(r.direction); return true; }
    if (!mouse.has) return false;
    ray.setFromCamera(mouse.ndc, camera); return true;
  }

  // Dive camera (agent I): the point on the aim ray `reach` metres past the diver (the ray starts at the camera, behind them).
  function aimAlongRay(out, reach) {
    const r = ray.ray, along = Math.max(0, (position.x - r.origin.x) * r.direction.x + (position.y - r.origin.y) * r.direction.y + (position.z - r.origin.z) * r.direction.z);
    return out.copy(r.origin).addScaledVector(r.direction, along + reach);
  }

  // Work out where a throw would go. The cursor gives a ray from the camera. We aim at the fish nearest that ray
  // (or within a narrow cone of the plain aim line); with no fish there, at the cursor's point at the diver's depth
  // (diving) or on the shallow seabed (from the surface or the shore).
  function solveAim(dt, t) {
    const m = player.mode, dive = m === 'dive';
    A.full = fullRange(); A.reach = reachAt(st.charge);
    let haveRay = false;
    if (aimFromRay()) {   // camera.js: the crosshair ray while the mouse is captured, else the cursor ray
      haveRay = true;
      if (dive) aimAlongRay(A.raw, A.full);   // dive camera (agent I): the point the view ray reaches at spear range, at any tilt
      else {
        plane.constant = 0;
        if (ray.ray.intersectPlane(plane, A.raw)) {
          const g = world.groundAt(A.raw.x, A.raw.z);
          plane.constant = -clamp(g + 0.3, -3.5, -0.4);
          ray.ray.intersectPlane(plane, A.raw);
        } else haveRay = false;
      }
    }
    if (!haveRay) A.raw.set(position.x + Math.sin(st.yaw) * 6, dive ? position.y : -1, position.z + Math.cos(st.yaw) * 6);
    _u.copy(A.raw).sub(_hand); const rawLen = _u.length(); if (rawLen > 1e-3) _u.divideScalar(rawLen); else _u.set(Math.sin(st.yaw), 0, Math.cos(st.yaw));

    // aim assist: look for a fish a few times a second, and keep following the one we have
    A.searchT -= dt;
    if (A.searchT <= 0) {
      A.searchT = 0.08;
      const hits = life.fishNear(_hand.x, _hand.y, _hand.z, A.full + 0.5);
      let best = null, bs = 1e9;
      const n = Math.min(hits.length, 80);
      for (let i = 0; i < n; i++) {
        const h = hits[i];
        if (h.y > -0.1 || isProtected(h.species)) continue;
        _v.set(h.x - _hand.x, h.y - _hand.y, h.z - _hand.z);
        const dist = _v.length(); if (dist < 0.6) continue;
        const ang = Math.acos(clamp(_v.dot(_u) / dist, -1, 1));
        const dRay = haveRay ? Math.sqrt(ray.ray.distanceSqToPoint(_w.set(h.x, h.y, h.z))) : 1e9;
        if (!(dRay < ASSIST_RAY + h.radius || ang < ASSIST_CONE)) continue;
        if (!dive && _v.y / dist > -0.08) continue;                      // from above the water you can only throw downward
        let score = Math.min(dRay, ang * dist) + dist * 0.02;
        if (A.lock && h.pop === A.lock.pop && h.index === A.lock.index) score *= 0.7;   // sticky: no flicker between neighbours
        if (score < bs) { bs = score; best = h; }
      }
      A.lock = best;
    }
    let locked = false;
    if (A.lock) {
      const L = A.lock, k = L.index * 3, P = L.pop.p, V = L.pop.v;
      if (L.pop.gone[L.index] > 0) A.lock = null;
      else {
        A.lockPos.set(P[k], P[k + 1], P[k + 2]);
        A.lockDist = A.lockPos.distanceTo(_hand);
        const tof = Math.max(0, A.lockDist - TIP) / (speedAt(st.charge) * 0.9);
        A.target.set(P[k] + V[k] * tof, P[k + 1] + V[k + 1] * tof, P[k + 2] + V[k + 2] * tof);
        locked = true;
      }
    }
    if (!locked) A.target.copy(A.raw);
    A.dir.copy(A.target).sub(_hand);
    if (A.dir.lengthSq() < 0.01) A.dir.set(Math.sin(st.yaw), 0, Math.cos(st.yaw));
    A.dir.normalize();
    if (dive) { if (!locked) A.dir.y = clamp(A.dir.y, -0.92, 0.92); }   // dive camera (agent I): throw up or down the way you look
    else A.dir.y = Math.min(A.dir.y, -0.1);
    A.dir.normalize();
    A.locked = locked; A.inReach = locked && A.lockDist <= A.reach + 0.3;
    player.aimLocked = locked; player.aimInReach = A.inReach;
  }

  // Length of the straight path before it meets the seabed or the beach.
  function clipToGround(maxLen) {
    for (let i = 1; i <= 10; i++) {
      const d = maxLen * i / 10; _w.copy(_hand).addScaledVector(A.dir, d);
      if (_w.y < world.groundAt(_w.x, _w.z) + 0.05) return Math.max(TIP, d - maxLen / 20);
    }
    return maxLen;
  }
  function updateAimVisual(t) {
    const show = st.charging && player.tool === 'spear';
    aimG.visible = show;
    if (!show) return;
    const c = st.charge, full = c >= 1;
    const reach = clipToGround(A.reach), maxReach = clipToGround(A.full);
    _q.setFromUnitVectors(Z, A.dir);
    const pulse = full ? 1 + 0.25 * Math.sin(t * 16) : 1, w = lerp(0.03, 0.06, c) * pulse;
    _w.copy(_hand).addScaledVector(A.dir, TIP);
    aimLine.position.copy(_w); aimLine.quaternion.copy(_q); aimLine.scale.set(w, w, Math.max(0.01, reach - TIP));
    aimMax.position.copy(_w); aimMax.quaternion.copy(_q); aimMax.scale.set(0.018, 0.018, Math.max(0.01, maxReach - TIP));
    aimMat.opacity = lerp(0.45, 0.9, c); aimMat.color.set(full ? '#fff3c4' : '#ffd27a');
    _w.copy(_hand).addScaledVector(A.dir, reach);
    aimEnd.position.copy(_w); aimEnd.quaternion.copy(camera.quaternion); aimEnd.scale.setScalar(lerp(1.5, 1, c) * pulse);
    const g = world.groundAt(_w.x, _w.z), drop = _w.y - g;
    aimDrop.visible = aimFoot.visible = drop > 0.4 && _w.y < 0.2;
    if (aimDrop.visible) { aimDrop.position.copy(_w); aimDrop.scale.set(1, drop, 1); aimFoot.position.set(_w.x, g + 0.06, _w.z); }
    lockRing.visible = A.locked;
    if (A.locked) {
      lockRing.position.copy(A.lockPos); lockRing.quaternion.copy(camera.quaternion);
      const r = Math.max(0.42, A.lock.radius + 0.25);
      lockRing.scale.setScalar(A.inReach ? r * (1 + 0.06 * Math.sin(t * 12)) : r * 1.25);
      lockMat.color.set(A.inReach ? '#ffd27a' : '#ffffff'); lockMat.opacity = A.inReach ? 0.95 : 0.5;
    }
  }

  function throwSpear(t) {
    const S = spearSt;
    S.state = 'fly'; S.t = 0; S.d = 0; S.hit = null;
    S.dir.copy(A.dir); S.start.copy(_hand); S.pos.copy(_hand);
    S.range = Math.max(0.5, A.reach - TIP); S.v0 = speedAt(st.charge);
    S.lock = A.locked ? A.lock.pop : null; S.lockIndex = A.locked ? A.lock.index : -1;
    S.inWater = S.pos.y < 0;
    st.throwT = 0.3; st.charging = false; st.charge = 0; A.lock = null; A.searchT = 0;
  }

  // distance from point p to segment a-b
  function segDist(px, py, pz, a, b) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, l2 = abx * abx + aby * aby + abz * abz;
    let u = l2 > 1e-9 ? ((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / l2 : 0; u = clamp(u, 0, 1);
    return Math.hypot(px - a.x - abx * u, py - a.y - aby * u, pz - a.z - abz * u);
  }

  function landCatch(t) {
    const S = spearSt, h = S.hit, fm = S.fishMesh;
    const where = log.add({ speciesId: h.species.id, name: h.species.name, length: h.length, weight: h.weight, method: 'spear' });
    if (where === null) {   // no room: the fish is let go and swims off
      rel.mesh = fm; rel.t = 0; rel.scale = S.fishScale; rel.pos.copy(_hand);
      rel.dir.set(Math.sin(st.yaw + 0.9), -0.25, Math.cos(st.yaw + 0.9)).normalize();
      if (_hand.y < -0.2) bubbles(5, _hand.x, _hand.y, _hand.z, 0.3);
      player.say(`No room for it, so the ${String(h.species.name).toLowerCase()} swims free.`, t);
    } else fm.visible = false;
    S.hit = null; S.fishMesh = null;
  }

  // where the spear in the hand points: along the aim while drawing, else carried (see below)
  function spearDir(out) {
    if (st.charging) return out.copy(A.dir);
    // carried: in water it points along the body; on land it is held at the hip, point up and forward
    const water = inWaterMode();
    let dy;
    if (st.throwT > 0) dy = water ? 0 : -0.05;
    else dy = water ? (player.mode === 'dive' ? -Math.sin(cur.pitch - Math.PI / 2) : 0) : 0.9;
    return out.set(Math.sin(st.yaw), dy, Math.cos(st.yaw)).normalize();
  }
  function updateSpear(dt, t) {
    const S = spearSt;
    ch.hand.getWorldPosition(_hand);
    if (st.hitT > 0) { st.hitT += dt; if (st.hitT > 0.5) st.hitT = 0; }
    if (hitFlash.visible) {   // a quick white ring where the spear struck
      const u = st.hitT > 0 ? st.hitT / 0.28 : 1;
      if (u >= 1) hitFlash.visible = false;
      else { hitFlash.scale.setScalar(lerp(0.25, 1.3, 1 - (1 - u) * (1 - u))); hitMat.opacity = 0.95 * (1 - u); hitFlash.quaternion.copy(camera.quaternion); }
    }
    if (S.state === 'hand') {
      spear.visible = player.tool === 'spear' && player.mode !== 'helm' && !(st.transit && st.transit.kind !== 'hop');   // both hands are busy in a climb, a dive or a tumble
      tether.visible = false;
      if (!spear.visible) return;
      // carried: in water it points along the body; on land it is held upright, point up and forward
      spearDir(_v);
      spear.position.copy(_hand);
      if (st.charging) spear.position.addScaledVector(_v, -0.4 * st.charge + (st.charge >= 1 ? Math.sin(t * 40) * 0.012 : 0));   // drawn back, trembling at full
      if (st.reloadT > 0) spear.position.addScaledVector(_v, -0.25 * (st.reloadT / RELOAD));
      spear.quaternion.setFromUnitVectors(Z, _v);
      return;
    }
    spear.visible = true; tether.visible = true;
    if (S.state === 'fly') {
      S.t += dt; S.prev.copy(S.pos);
      const u = clamp(S.d / S.range, 0, 1);
      const v = Math.max(2.5, S.v0 * (1 - 0.8 * u * u));           // straight and fast, easing off at the end of its reach
      const stepLen = Math.min(v * dt, S.range - S.d);
      S.pos.addScaledVector(S.dir, stepLen); S.d += stepLen;
      const inWater = S.pos.y + S.dir.y * TIP < ocean.heightAt(S.pos.x, S.pos.z, t) - 0.05;
      if (inWater && !S.inWater) { S.inWater = true; _w.copy(S.pos).addScaledVector(S.dir, TIP); ring(_w.x, _w.z, t, 0.15, 0.9, 0.6); bubbles(4, _w.x, -0.2, _w.z, 0.2); }
      if (inWater) {   // hits along this frame's path of the tip
        _w.copy(S.pos).addScaledVector(S.dir, TIP); _v.copy(S.prev).addScaledVector(S.dir, TIP - 0.5);
        const seg = _w.distanceTo(_v);
        const mx = (_w.x + _v.x) * 0.5, my = (_w.y + _v.y) * 0.5, mz = (_w.z + _v.z) * 0.5;
        const hits = life.fishNear(mx, my, mz, seg * 0.5 + 2.5);
        for (let i = 0; i < hits.length; i++) {
          const h = hits[i], aimed = h.pop === S.lock && h.index === S.lockIndex;
          if (segDist(h.x, h.y, h.z, _v, _w) > h.radius + (aimed ? 0.3 : 0.12)) continue;
          const msg = isProtected(h.species);
          if (msg) { life.scare(h.x, h.y, h.z, 8, 4); player.say(msg, t); S.state = 'stop'; S.t = 0; break; }
          S.hit = h; life.take(h, 60);
          const fm = fishMeshFor(h.species); fm.visible = true;
          S.fishMesh = fm; S.fishScale = h.pop.scale[h.index];
          S.pos.set(h.x, h.y, h.z).addScaledVector(S.dir, -TIP + 0.25);   // the fish sits on the point
          S.state = 'hitstop'; S.t = 0; st.hitT = 1e-4;
          bubbles(16, h.x, h.y, h.z, 0.35 + h.radius);
          hitFlash.position.set(h.x, h.y, h.z); hitFlash.visible = true;
          life.scare(h.x, h.y, h.z, 7, 4);
          break;
        }
      }
      if (S.state === 'fly') {
        _w.copy(S.pos).addScaledVector(S.dir, TIP);
        const stuck = _w.y < world.groundAt(_w.x, _w.z) + 0.03;
        if (stuck || S.d >= S.range - 1e-4 || S.t > 3) {
          S.state = 'stop'; S.t = 0; S.stuck = stuck;
          // a miss: a puff at the point, and every fish nearby darts away
          if (_w.y < -0.1) bubbles(stuck ? 6 : 3, _w.x, _w.y, _w.z, 0.2);
          life.scare(_w.x, _w.y, _w.z, 6.5, 4.5);
          _v.copy(S.start).lerp(_w, 0.5); life.scare(_v.x, _v.y, _v.z, 4, 2.5);
        }
      }
    } else if (S.state === 'hitstop') {
      S.t += dt;
      if (S.t >= HIT_STOP) { S.state = 'stop'; S.t = 0; S.stuck = false; }
    } else if (S.state === 'stop') {
      S.t += dt;
      if (S.t > (S.hit ? 0.42 : S.stuck ? 0.4 : 0.22)) { S.state = 'return'; S.t = 0; }
    } else if (S.state === 'return') {
      S.t += dt;
      _v.copy(_hand).sub(S.pos); const d = _v.length();
      const step = Math.min(d, (5 + S.t * 26) * dt);                // hauled in hand over hand: 8 m in about 0.7 s
      if (d > 1e-4) S.pos.addScaledVector(_v, step / d);
      if (d > 0.6) { _u.copy(_v).divideScalar(-d); S.dir.lerp(_u, Math.min(1, dt * 6)).normalize(); }   // tail first toward the hand
      if (d < 0.35 || S.t > 3) {
        S.state = 'hand'; st.reloadT = RELOAD;
        if (S.hit) landCatch(t);
        tether.visible = false;
        return updateSpear(0, t);
      }
    }
    // place spear mesh: S.pos is the grip point, spear points along dir
    spear.position.copy(S.pos);
    if (S.state === 'stop' && S.stuck) { _v.copy(S.dir); _v.x += Math.sin(t * 38) * 0.05 * Math.exp(-S.t * 9); _v.normalize(); spear.quaternion.setFromUnitVectors(Z, _v); }   // quivers in the sand
    else spear.quaternion.setFromUnitVectors(Z, S.dir);
    // tether from hand to spear tail
    _w.copy(S.pos).addScaledVector(S.dir, -0.7);
    _v.copy(_w).sub(_hand); const len = _v.length();
    tether.position.copy(_hand); tether.scale.set(1, 1, Math.max(0.01, len));
    if (len > 1e-3) tether.quaternion.setFromUnitVectors(Z, _v.divideScalar(len));
    if (S.hit && S.fishMesh) {   // the speared fish, crosswise on the point, thrashing hard at first then tiring
      const frozen = S.state === 'hitstop', age = frozen ? 0 : (S.state === 'stop' ? S.t : 0.42 + S.t);
      const thrash = frozen ? 0 : 0.2 + 0.8 * Math.exp(-age * 2.2);
      _w.copy(S.pos).addScaledVector(S.dir, TIP - 0.3);
      _e.set(Math.sin(t * 23) * 0.25 * thrash, Math.atan2(S.dir.x, S.dir.z) + Math.PI / 2 + Math.sin(t * 31) * 0.5 * thrash, Math.sin(t * 19) * 0.45 * thrash, 'YXZ');
      _q.setFromEuler(_e);
      _m.compose(_w, _q, _s.setScalar(S.fishScale * (frozen ? 1.3 - 0.3 * (S.t / HIT_STOP) : 1)));
      S.fishMesh.setMatrixAt(0, _m); S.fishMesh.instanceMatrix.needsUpdate = true;
      const sw = S.fishMesh.geometry.getAttribute('aSwim'); if (sw) { sw.array[0] = t * (3 + 9 * thrash); sw.array[1] = 1.6; sw.needsUpdate = true; }
    }
  }

  // ---------------- movement ----------------
  function moveInput(input, out) {
    const k = input.keys ?? NO_KEYS;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const a = input.camYaw ?? 0, fx = Math.sin(a), fz = Math.cos(a), rx = -fz, rz = fx;
    out.set(fx * f + rx * r, 0, fz * f + rz * r);
    const l = out.length(); if (l > 1) out.divideScalar(l);
    return out;
  }

  // Solid props from world.js: circles (palms, rocks, fire, posts) and rotated boxes (hut, crates, rowboat).
  // Both push you straight out, so you slide along them instead of sticking.
  const PR = 0.35, homeObstacles = world.obstacles ?? [], homeBoxes = world.boxes ?? [];
  function collideProps(p) {
    // every loaded island where the world can tell us (shared arrays, valid until the next call), else the home island's lists
    const obstacles = world.obstaclesNear ? world.obstaclesNear(p.x, p.z, 1.5) : homeObstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i], dx = p.x - o.x, dz = p.z - o.z, rr = o.r + PR, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); p.x = o.x + dx / d * rr; p.z = o.z + dz / d * rr; }
    }
    const boxes = world.boxesNear ? world.boxesNear(p.x, p.z, 1.5) : homeBoxes;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i], c = Math.cos(b.rot), s = Math.sin(b.rot), dx = p.x - b.x, dz = p.z - b.z;
      let lx = dx * c - dz * s, lz = dx * s + dz * c;
      const ox = b.hw + PR - Math.abs(lx), oz = b.hd + PR - Math.abs(lz);
      if (ox <= 0 || oz <= 0) continue;
      if (ox < oz) lx += Math.sign(lx || 1) * ox; else lz += Math.sign(lz || 1) * oz;
      p.x = b.x + lx * c + lz * s; p.z = b.z - lx * s + lz * c;
    }
    if (!homeObstacles.length && !homeBoxes.length && !world.obstaclesNear) {
      if (hut) { const dx = p.x - hut.x, dz = p.z - hut.z, d = Math.hypot(dx, dz); if (d < 2.4 && d > 1e-4) { p.x = hut.x + dx / d * 2.4; p.z = hut.z + dz / d * 2.4; } }
      if (fire) { const dx = p.x - fire.x, dz = p.z - fire.z, d = Math.hypot(dx, dz); if (d < 1.0 && d > 1e-4) { p.x = fire.x + dx / d; p.z = fire.z + dz / d; } }
    }
  }
  function collideBoat(p) {   // keep swimmers outside the hull (ellipse in boat space)
    if (p.y < -1.4) return;
    const h = boat.heading, fx = Math.sin(h), fz = Math.cos(h), dx = p.x - boat.position.x, dz = p.z - boat.position.z;
    const a = dx * fx + dz * fz - 0.2, b = dx * fz - dz * fx, e = (a / 3.9) ** 2 + (b / 1.45) ** 2;
    if (e < 1 && e > 1e-6) { const s = 1 / Math.sqrt(e); const na = a * s + 0.2, nb = b * s; p.x = boat.position.x + fx * na + fz * nb; p.z = boat.position.z + fz * na - fx * nb; }
  }

  const canStep = (x, z) => surfaceAt(x, z, position.y) - position.y < STEP_UP;
  const isFast = (input) => { const k = input.keys ?? NO_KEYS; return k.has('ShiftLeft') || k.has('ShiftRight'); };

  function updateWalk(dt, t, input, want) {
    const run = isFast(input);
    const g0 = world.groundAt(position.x, position.z);
    const deck = onDeck(position.x, position.z) && position.y > deckY - 0.3;
    st.wade = deck ? 0 : clamp(-g0 / 1.1, 0, 1);
    const has = want.lengthSq() > 0.01 && !input.locked;
    // slope: slower uphill, a touch quicker downhill (never on the deck)
    let slopeK = 1;
    if (has && !deck) {
      const rise = (surfaceAt(position.x + want.x * 1.5, position.z + want.z * 1.5, position.y) - position.y) / 1.5;   // over 1.5 m, so sand ripples do not count
      st.slope += (clamp(rise, -1, 1) - st.slope) * damp(4, dt);
      slopeK = clamp(1 - st.slope * (st.slope > 0 ? 0.5 : 0.1), 0.6, 1.05);
    } else st.slope += (0 - st.slope) * damp(8, dt);
    const sp = (run ? RUN : WALK) * (1 - 0.5 * st.wade) * slopeK * (st.charging ? 0.4 : 1);
    const tx = has ? want.x * sp : 0, tz = has ? want.z * sp : 0;
    // constant acceleration toward the wanted velocity: crisp starts, crisp stops, no long exponential tail
    const dvx = tx - velocity.x, dvz = tz - velocity.z, dv = Math.hypot(dvx, dvz);
    const braking = !has || (dvx * velocity.x + dvz * velocity.z) < -0.5 * dv * Math.hypot(velocity.x, velocity.z);
    const acc = (braking ? WALK_DEC : WALK_ACC) * (1 - 0.45 * st.wade) * dt;
    if (dv <= acc) { velocity.x = tx; velocity.z = tz; } else { velocity.x += dvx / dv * acc; velocity.z += dvz / dv * acc; }
    // horizontal move with step-up limit; slide along an axis if blocked
    const nx = position.x + velocity.x * dt, nz = position.z + velocity.z * dt;
    if (canStep(nx, nz)) { position.x = nx; position.z = nz; }
    else if (canStep(nx, position.z)) { position.x = nx; velocity.z = 0; }
    else if (canStep(position.x, nz)) { position.z = nz; velocity.x = 0; }
    else { velocity.x = velocity.z = 0; }
    collideProps(position);
    // vertical: follow the ground (eased, so steps and ripples do not pop), or fall
    const s = surfaceAt(position.x, position.z, position.y);
    const sea = ocean.heightAt(position.x, position.z, t);
    // Space: a small jump (not while aiming, typing, or more than knee deep)
    if (st.grounded && input.pressed && input.pressed.has('Space') && !input.locked && !st.charging && st.wade < 0.45 && position.y - s < 0.06) {
      st.vy = JUMP_V; st.grounded = false; position.y = Math.max(position.y, s) + 0.05;
    }
    if (st.vy > 0 || (position.y > s + 0.04 && !(st.grounded && position.y - s < 0.4))) {   // jumping; or falling (small drops are steps down, not falls)
      st.grounded = false;
      if (position.y < sea - 0.3) { st.vy = 0; position.y += (s - position.y) * damp(5, dt); }   // settling through water
      else { st.vy -= 9.8 * dt; position.y = Math.max(s, position.y + st.vy * dt); if (position.y <= s) { st.grounded = true; st.vy = Math.min(st.vy, 0); } }
    } else {
      st.grounded = true;
      position.y = Math.abs(s - position.y) < 0.01 ? s : position.y + (s - position.y) * damp(22, dt);
      if (position.y >= s - 0.01) st.vy = 0;
    }
    // deep water: start swimming
    if (s < WADE_TO_SWIM && position.y < sea - 0.2) {
      const fell = st.vy < -3;
      if (fell) { ring(position.x, position.z, t, 0.4, 2.4, 1.0, 0.8); ring(position.x, position.z, t, 0.2, 1.4, 0.7); bubbles(8, position.x, -0.5, position.z, 0.5); }
      const vy = st.vy;
      setMode('swim', { y: fell ? sea - 0.5 : undefined, keepVy: true });
      st.vy = fell ? Math.max(vy * 0.35, -2.5) : 0;
    }
  }

  function updateSwim(dt, t, input, want) {
    const k = input.keys ?? NO_KEYS;
    const fast = isFast(input), dive = player.mode === 'dive', mult = stat('swimSpeed', 1);
    const sp = (dive ? (fast ? DIVE_FAST : DIVE) : (fast ? SWIM_FAST : SWIM)) * mult;
    const has = want.lengthSq() > 0.01;
    const hs0 = Math.hypot(velocity.x, velocity.z);
    // stroke clock: tied to how fast you are actually going; it idles while treading water or gliding
    const strokeHz = has ? 0.42 + 0.3 * hs0 : (dive ? 0.18 : 0.42);
    st.ph += dt * TAU * strokeHz;
    const pulse = has ? 1 + (dive ? 0.1 : 0.2) * Math.cos(2 * st.ph) : 1;     // each pull or kick surges you forward a little
    let tx, tz;
    if (st.charging) { tx = want.x * sp * 0.35; tz = want.z * sp * 0.35; }    // aiming: drift slowly, any direction
    else {
      // the body turns toward the stick, and you swim where the body points: turns are arcs, not slides
      const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), align = has ? Math.max(0, fx * want.x + fz * want.z) : 0;
      tx = (want.x * 0.25 + fx * 0.75 * align) * sp * pulse; tz = (want.z * 0.25 + fz * 0.75 * align) * sp * pulse;
    }
    const kk = damp(has ? SWIM_ACC : SWIM_GLIDE, dt);
    velocity.x += (tx - velocity.x) * kk; velocity.z += (tz - velocity.z) * kk;
    const sea = ocean.heightAt(position.x, position.z, t);
    const down = k.has('KeyC'), up = k.has('Space');
    // dive camera (agent I): looking more than about 15 degrees up or down and swimming forward (or back) takes you that way
    const fwdKey = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), ly = input.lookY ?? 0;
    const lookV = dive && fwdKey !== 0 && Math.abs(ly) > 0.26 && !st.charging ? fwdKey * Math.sign(ly) * (Math.abs(ly) - 0.26) / 0.74 * (fast ? 1.3 : 1) : 0;
    if (player.mode === 'swim') {
      if (down && player.breath > 0.25) {
        setMode('dive', { y: position.y, keepVy: true }); st.vy = Math.min(st.vy, -1.3);
        ring(position.x, position.z, t, 0.3, 1.6, 0.9);
      } else {
        if (down && player.message !== CATCH_BREATH) player.say(CATCH_BREATH, t);
        // ride the waves on a soft spring: you bob, and you bob back up after a splash or surfacing
        const target = sea - 0.1 - (has ? 0.03 * Math.cos(2 * st.ph) : 0.035 * Math.sin(st.ph));
        st.vy += ((target - position.y) * 34 - st.vy * 7) * dt;
        position.y += st.vy * dt;
        const lo = world.groundAt(position.x, position.z) + 0.4;      // a wave trough in the shallows: rest on the sand, not under it
        if (position.y < lo) { position.y = lo; st.vy = Math.max(0, st.vy); }
        velocity.y = st.vy;
      }
    }
    const g = world.groundAt(position.x + velocity.x * dt, position.z + velocity.z * dt);
    if (player.mode === 'dive') {
      if (player.breath <= 0) st.forceUp = true;
      const depth = sea - position.y;
      let ty, rate = 3.5;
      if (st.forceUp) ty = VERT * 1.3;
      else if (down || up) ty = ((down ? -1 : 0) + (up ? 1 : 0)) * VERT * Math.sqrt(mult);
      else if (lookV !== 0) { ty = lookV * VERT * Math.sqrt(mult); rate = 3; }   // dive camera (agent I): W swims where you look, up or down
      else { ty = !has && depth < BUOY_DEPTH && !st.charging && spearSt.state === 'hand' ? BUOY_RISE : 0; rate = 2; }      // idle near the surface: float up gently
      st.vy += (ty - st.vy) * damp(rate, dt);
      // reef ahead: rise over it instead of grinding into it
      const gA = Math.max(g, world.groundAt(position.x + velocity.x * 0.5, position.z + velocity.z * 0.5));
      const need = gA + 0.6 - position.y;
      if (need > 0) st.vy = Math.max(st.vy, Math.min(3, need * 5));
      position.y += st.vy * dt;
      velocity.y = st.vy;
    }
    position.x += velocity.x * dt; position.z += velocity.z * dt;
    collideBoat(position);
    // reef rock the height field cannot hold (arch, cave, ledges, overhangs): push the diver out and let them slide
    if (player.mode === 'dive' && world.reefCollide && world.reefCollide(position, 0.45)) st.vy *= 0.5;
    // caves, tunnels and sea stacks (discoveries.js sets player.collide); also at the surface inside a sea cave
    if (player.collide && player.collide(position, 0.45) && player.mode === 'dive') st.vy *= 0.5;
    if (player.mode === 'dive') {
      const floor = g + 0.45;
      if (position.y < floor) { position.y = floor; st.vy = Math.max(0, st.vy); }
      const top = sea - 0.35;
      if (position.y > top || floor > sea - 0.55) {
        if (!down || st.forceUp || floor > sea - 0.55) {
          const vy = Math.min(st.vy, 1.8);
          setMode('swim', { y: Math.min(position.y, sea - 0.1), keepVy: true }); st.vy = vy;
          ring(position.x, position.z, t, 0.3, 1.8, 0.9);
          if (player.breath < 0.6) player.say('Air. Breath refilling.', t);
        } else { position.y = top; st.vy = Math.min(st.vy, 0); }
      }
    }
    // shallow enough to stand: wade out
    if (g > SWIM_TO_WADE && player.mode === 'swim') setMode('walk');
    // stalking: fast swimmers spook nearby fish
    st.scareT -= dt;
    const hs = Math.hypot(velocity.x, velocity.z, player.mode === 'dive' ? st.vy : 0);
    if (st.scareT <= 0 && hs > 1.5) {
      st.scareT = 0.3;
      if (hs > DIVE * mult + 0.5) life.scare(position.x, position.y - 0.3, position.z, 7, 2.6);
      else life.scare(position.x, position.y - 0.3, position.z, 3.5, 1.0);
    }
  }

  // ---------------- pose / animation ----------------
  // All poses live in character.js (createAnimator). Here: say what the body is doing, then the splashes that follow the limbs.
  function animate(dt, t) {
    const m = player.mode, hs = Math.hypot(velocity.x, velocity.z);
    const water = m === 'swim' || m === 'dive', tool = player.tool, T = st.transit;
    if (st.knockT > 0) st.knockT = Math.max(0, st.knockT - dt / 1.8);
    AS.mode = m; AS.speed = hs; AS.vy = st.vy; AS.yawRate = st.yawRate; AS.wade = st.wade; AS.slope = st.slope; AS.grounded = st.grounded;
    AS.tool = tool; AS.holding = spearSt.state === 'hand'; AS.charge = st.charging ? st.charge : 0; AS.throwT = st.throwT / 0.3;
    AS.reload = tool === 'spear' ? st.reloadT / RELOAD : 0; AS.knocked = st.knockT; AS.strokePh = water ? st.ph : null;
    AS.rod = 0; AS.toolDir = null;
    if (T) {
      AT.kind = T.kind; AT.u = T.kind === 'climb' ? T.ua : clamp(T.t / T.dur, 0, 1); AT.fromSeat = T.fromSeat; AT.toSeat = T.toSeat;
      AT.edge = T.kind === 'climb' ? _edge.set(T.x + T.ex, T.y + T.ey, T.z + T.ez) : null;
      AS.transit = AT;
    } else {
      AS.transit = null;
      if (tool === 'spear') { if (AS.holding) AS.toolDir = spearDir(_tool); else if (st.throwT > 0) AS.toolDir = _tool.copy(spearSt.dir); }
      else if (tool === 'rod' && !water) {
        // the rod: fishing.js owns it; the arms follow its state and where it really points
        const fz = player.fishing ?? globalThis.__tw?.fishing ?? null, d = fz?.debug, rs = fz?.rodState;
        if (d) { AS.rod = ROD_IX[d.state] ?? 0; AS.rodPower = d.power ?? 0; AS.rodT = d.tension ?? 0; AS.rodRun = AS.rod === 6 ? (d.phase === 'run' ? 2 : d.phase === 'tell' ? 1 : 0) : 0; }
        AS.reel = rs ? rs.reel * TAU : (AS.rod === 6 || AS.rod === 8 ? 9 : 0);
        if (rs?.tip && rs.butt && _tool.subVectors(rs.tip, rs.butt).lengthSq() > 0.01) AS.toolDir = _tool.normalize();
      }
    }
    animState.transit = T ? T.kind : null; animState.u = T ? AT.u : 0; animState.fromSeat = !!T && T.fromSeat; animState.toSeat = !!T && T.toSeat;
    animState.grounded = st.grounded; animState.knocked = st.knockT; animState.vy = st.vy;
    ch.root.position.copy(position);
    ch.root.rotation.y = st.yaw;
    const ph0 = anim.st.ph;
    anim.update(dt, t, AS);
    st.moveBlend = anim.st.mb;
    if (T) return;
    // splashes: a ring per wading step, one where each crawl stroke enters, slow ones while treading water
    const half = Math.floor(anim.st.ph / Math.PI);
    if (!water) {
      if (half !== Math.floor(ph0 / Math.PI) && st.wade > 0.12 && hs > 0.5) ring(position.x + Math.sin(st.yaw) * 0.3, position.z + Math.cos(st.yaw) * 0.3, t, 0.15, 0.5 + 0.7 * st.wade, 0.7, 0.5);
    } else if (m === 'swim' && half !== st.strokeHalf) {
      st.strokeHalf = half;
      if (st.moveBlend > 0.5) { const side = half % 2 ? 0.3 : -0.3, fx = Math.sin(st.yaw), fz = Math.cos(st.yaw); ring(position.x + fx * 0.9 + fz * side, position.z + fz * 0.9 - fx * side, t, 0.12, 0.6, 0.6, 0.55); }
      else if (half % 2 === 0) ring(position.x, position.z, t, 0.35, 1.0, 1.3, 0.3);
    }
  }
  // The seated sailor (the boat's own, shown in mode 'helm'): a hand on the tiller, the other trims; looks around.
  function animateHelm(dt, t, input) {
    if (!helmAnim || !captain || !captain.visible || !helmRig.root.visible) return;
    const k = input.locked ? NO_KEYS : (input.keys ?? NO_KEYS);
    const kr = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
    const kt = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    HS.rudder += (kr - HS.rudder) * damp(6, dt); HS.trim += (kt - HS.trim) * damp(8, dt);
    if (tillerObj) {
      HS.tillerSide = captain.position.x < -0.06 ? 1 : captain.position.x > 0.06 ? -1 : HS.tillerSide;    // sitting to starboard: the left hand steers
      tillerObj.updateWorldMatrix(true, false);
      HS.tiller = tillerObj.localToWorld(_till.set(0, 0.12, 0.95));     // on top of the tiller, just behind the hip
    }
    helmAnim.update(dt, t, HS);
  }

  // ---------------- per frame ----------------
  function update(dt, t, input) {
    player._t = t;
    mouse.pressed = pPressed; mouse.released = pReleased; pPressed = pReleased = false;
    const pressed = input.pressed ?? NO_KEYS;
    if (pressed.has('Digit1')) { if (player.tool !== 'spear') player.say('Spear ready. Hold the left mouse button to aim, release to throw.', t); player.tool = 'spear'; }
    if (pressed.has('Digit2')) { if (player.tool !== 'rod') player.say('Rod ready.', t); player.tool = 'rod'; st.charging = false; st.wantCharge = false; }

    // aim (shared with the rod): the point under the cursor on the plane at the diver's depth, or the sea surface
    if (aimFromRay()) {   // camera.js: the crosshair ray while the mouse is captured, else the cursor ray
      if (player.mode === 'dive') player.aim = aimAlongRay(aimPt, 6);   // dive camera (agent I)
      else { plane.constant = 0; player.aim = ray.ray.intersectPlane(plane, aimPt) ? aimPt : null; }
    }

    // what is near (for E, the prompt and the hints), a few times a second
    st.nearT -= dt;
    if (st.nearT <= 0 || pressed.has('KeyE')) { st.nearT = 0.15; refreshNear(); }

    if (st.transit) {
      const T = st.transit; T.t += dt;
      const u = clamp(T.t / T.dur, 0, 1);
      if (T.toMode === 'helm') { seatWorld(_b); T.x = _b.x; T.z = _b.z; T.y = boat.position.y + 0.8; }
      else if (T.toMode === 'crew') { boatLocal(st.boardAt.x, st.boardAt.z, _b); T.x = _b.x; T.z = _b.z; T.y = boat.position.y + st.boardAt.y; }
      if (T.kind === 'climb') {
        // swim in under the edge, come up past the hands, then over the edge to the spot
        const ua = T.ua = u < T.u1 ? 0.16 * u / T.u1 : 0.16 + 0.84 * (u - T.u1) / (1 - T.u1);   // the clip's own time: 0.16 = hanging on the edge
        const ax = T.x + T.ax, az = T.z + T.az, e1 = smooth(clamp(u / T.u1, 0, 1)), e2 = smooth(clamp((ua - 0.5) / 0.42, 0, 1)), eu = smooth(clamp((ua - 0.18) / 0.42, 0, 1));
        const hx = lerp(T.fx, ax, e1), hz = lerp(T.fz, az, e1);
        position.set(lerp(hx, T.x, e2), lerp(T.fy, T.y, eu), lerp(hz, T.z, e2));
        st.yaw += wrap(Math.atan2(T.ex - T.ax, T.ez - T.az) - st.yaw) * damp(12, dt);   // face the edge
      } else {
        // hop and dive: the arc starts after the crouch and is over before the landing; a tumble flies at once
        const a0 = T.kind === 'tumble' ? 0 : 0.12, a1 = T.kind === 'hop' ? 0.88 : 1, f = clamp((u - a0) / (a1 - a0), 0, 1), ef = T.kind === 'hop' ? f : f * f * 0.4 + f * 0.6;
        position.set(lerp(T.fx, T.x, ef), lerp(T.fy, T.y, T.kind === 'hop' ? f : f * f) + 4 * f * (1 - f) * T.arc, lerp(T.fz, T.z, ef));
        if (T.kind !== 'tumble') st.yaw += wrap(Math.atan2(T.x - T.fx, T.z - T.fz) - st.yaw) * damp(10, dt);
      }
      player.prompt = '';
      if (u >= 1) {
        st.transit = null;
        setMode(T.toMode, { x: T.x, y: T.y, z: T.z });
        if (T.toMode === 'helm') player.say('Back at the helm.', t);
        if (T.toMode === 'swim') {
          ring(T.x, T.z, t, 0.4, 2.4, 1.0, 0.8); bubbles(8, T.x, -0.5, T.z, 0.5); st.vy = -2.2; position.y -= 0.3;
          if (T.kind === 'tumble') { st.knockT = 1; ring(T.x, T.z, t, 0.2, 1.5, 0.7); bubbles(10, T.x, -0.4, T.z, 0.6); }
        }
        st.grounded = true;
        st.nearT = 0;
      }
      velocity.set(0, 0, 0);
      animate(dt, t); ch.root.updateMatrixWorld(true); updateSpear(dt, t); updateAimVisual(t); updateEffects(dt, t);
      player.facing = st.yaw;
      return;
    }

    if (pressed.has('KeyE')) { interact(t); if (st.transit) { animate(0, t); return; } }

    if (player.mode === 'helm') {
      boatLocal(player.seat.x, player.seat.z, _b); position.set(_b.x, boat.position.y + 0.8, _b.z);
      player.facing = st.yaw = boat.heading;
      animState.transit = null; animState.grounded = true; animState.knocked = 0; st.knockT = 0;
      animateHelm(dt, t, input);
      st.charging = false; st.wantCharge = false; spear.visible = false; tether.visible = false; aimG.visible = false;
      if (spearSt.state !== 'hand') { spearSt.state = 'hand'; if (spearSt.fishMesh) spearSt.fishMesh.visible = false; spearSt.hit = null; }
      player.breath = Math.min(1, player.breath + dt / BREATH_REFILL);
      updateEffects(dt, t);
      return;
    }

    // spear charge / throw (left mouse). A press during retrieval or reload is remembered while the button stays down.
    if (st.reloadT > 0) st.reloadT = Math.max(0, st.reloadT - dt);
    const spearMode = player.tool === 'spear' && !input.locked;
    const canSpear = spearMode && spearSt.state === 'hand' && st.reloadT <= 0;
    if (spearMode && mouse.pressed) st.wantCharge = true;
    if (!mouse.held && !mouse.released) st.wantCharge = false;
    if (canSpear && st.wantCharge && mouse.held && !st.charging) { st.charging = true; st.charge = 0; st.wantCharge = false; A.searchT = 0; A.lock = null; }
    if (st.charging) {
      if (!canSpear) st.charging = false;
      else {
        st.charge = Math.min(1, st.charge + dt / CHARGE_TIME);
        ch.hand.getWorldPosition(_hand);
        solveAim(dt, t);
        if (mouse.released || !mouse.held) throwSpear(t);
      }
    }
    if (st.throwT > 0) st.throwT = Math.max(0, st.throwT - dt);

    const want = moveInput(input, _wantV);
    const yaw0 = st.yaw;
    if (player.mode === 'walk') updateWalk(dt, t, input, want);
    else if (player.mode === 'crew') {   // on deck: crew.js moves us with the boat
      st.yaw += (player.crewMove && player.crewMove(dt, t, input, want, position, velocity)) || 0;
      st.wade = 0; st.slope = 0; st.grounded = true; st.vy = 0;
    }
    else updateSwim(dt, t, input, want);

    // facing: toward the aim while charging (or fishing), otherwise toward the stick
    const mode = player.mode;
    if (st.charging) st.yaw += wrap(Math.atan2(A.dir.x, A.dir.z) - st.yaw) * damp(16, dt);
    else if (input.faceAim && player.tool === 'rod' && player.aim) st.yaw += wrap(Math.atan2(player.aim.x - position.x, player.aim.z - position.z) - st.yaw) * damp(14, dt);
    else if (want.lengthSq() > 0.01 && !((mode === 'walk' || mode === 'crew') && input.locked)) {
      st.yaw += wrap(Math.atan2(want.x, want.z) - st.yaw) * damp(mode === 'walk' || mode === 'crew' ? WALK_TURN * (1 - 0.4 * st.wade) : mode === 'swim' ? SWIM_TURN : DIVE_TURN, dt);
    }
    st.yaw = wrap(st.yaw);
    if (dt > 0) st.yawRate += (wrap(st.yaw - yaw0) / dt - st.yawRate) * damp(10, dt);
    player.facing = st.yaw;

    // breath: lasts state.stat('breathSeconds'); sprinting underwater burns it half again as fast
    if (mode === 'dive' && position.y < -0.45 && !(player.airAt && player.airAt(position))) {   // airAt: an air pocket (the diving bell)
      const burn = isFast(input) && want.lengthSq() > 0.01 ? 1.5 : 1;
      player.breath = Math.max(0, player.breath - dt * burn / (player.breathSeconds ? player.breathSeconds() : stat('breathSeconds', 45)));
      if (player.breath <= 0 && !st.forceUp) { st.forceUp = true; player.say('Out of breath. Kicking for the surface.', t); }
      if (player.breath < 0.3 && !st.lowAirSaid) { st.lowAirSaid = true; player.say('Low on air. Head up for a breath.', t); }
      // a few bubbles from the mouth now and then; more often when the air runs low
      st.bubbleT -= dt;
      if (st.bubbleT <= 0) { st.bubbleT = player.breath < 0.3 ? 0.7 : 2.6; if (player.breathBubbles !== false) bubbles(player.breath < 0.3 ? 4 : 3, position.x + Math.sin(st.yaw) * 0.7, position.y + 0.15, position.z + Math.cos(st.yaw) * 0.7, 0.12); }
    } else {
      player.breath = Math.min(1, player.breath + dt / BREATH_REFILL);
      if (player.breath > 0.2) st.forceUp = false;
      if (player.breath > 0.5) st.lowAirSaid = false;
    }
    player.breathWarn = mode === 'dive' && player.breath < 0.3;

    animate(dt, t);
    ch.root.updateMatrixWorld(true);
    updateSpear(dt, t);
    updateAimVisual(t);
    updateEffects(dt, t);
  }
  setMode('helm');
  refreshNear();
  return player;
}
