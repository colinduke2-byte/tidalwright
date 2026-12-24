// Tidewright on-foot character: walking, swimming, diving and spear fishing.
// createPlayer(scene, ocean, world, boat, life, log, camera, domElement, state) -> player (see the object in createPlayer).
// Conventions: y up, mean sea level y = 0 (now: SEA.y), 1 unit = 1 m, forward = (sin a, 0, cos a).
// update(dt, t, input) with input = { keys: Set, pressed: Set (codes pressed this frame), camYaw, locked, faceAim }.
// The player reads the left mouse button and pointer position itself (from domElement) and exposes them as
// player.mouse = { held, pressed, released } for the frame, so the rod code can share them.
//
// The character model and every pose come from character.js: buildCharacter() makes the rig, createAnimator(rig) is the
// blended state machine. animate() below only describes what the player is doing (mode, speed, tool, transit, ...).
// Scripted moves (st.transit): 'hop' (step ashore, hop aboard), 'dive' (jump overboard), 'climb' (out of the water onto
// the boat or the dock: reach, pull up, knee over the edge), 'tumble' (knocked overboard by a wave).
import { catchShow } from './catchshow.js';   // the fish off the spear, held up in the free hand
import * as THREE from 'three';
import { sfx } from './sfx.js';
import { rumble } from './rumble.js';
export { PLAIN_PROMPTS, isPlainPrompt } from './prompts.js';   // the one list of plain prompts every layer shares (Phase 14)
import { handNetOnly } from './fight.js';
import { makeToonMaterial } from './shared.js';
import { buildSpeciesMesh } from './sealife.js';

import { buildCharacter, createAnimator, finRest, AIR } from './character.js';
import { snowUnder } from './cold-rock.js';   // snow underfoot: its own step and print
import { createBedSettle } from './seabed.js';
import { SEA } from './sealevel.js';   // the tide: SEA.y, what the sea stands at now over its mean (0 without it)
import { onMarkedWay } from './trails.js';   // p14 I-05: a marked path's cut steps climb like a stair (SLOPE_MAX_BUILT)
import { held, toggleOn } from './controls-settings.js';   // the player's chosen keys, and hold or toggle for aiming
import { helmLean, tillerHold, tillerLean, wheelGrips } from './helmseats.js';   // the helmsman's seat: the lean of his back
import { atHome } from './regiongate.js';   // Phase 11 (2.2): the Key's dock deck is there only in the home sea
import { createSpearKit, SHAFT_TAIL } from './spear.js';
import { ensureBoarding, boardRoute, quayStep, descendRoute, jumpRoute, onSwimDeck, nearestPoint, nearestHead, BOARD } from './ladders.js';   // boarding ladders: the way aboard each boat without passing through her
import { constrain, deckY as deckTop } from './crew.js';
import { helmSheet } from './crew-stations.js';
import { touch } from './watertouch.js';   // splashes, rings, foam, drips: what everything small does to the water
import { createFootmarks } from './footmarks.js';
import { onShift, shiftXZ, shiftObjects, shiftInstances } from './origin.js';   // Phase 11: the moving origin (places here are local metres)   // agent Y: gear, shot placement, big-fish fights, hunting craft, sounds
import { shaftBlocked } from './spearhold.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
// Wading out of your depth: the drawn body stays where it was and eases to the new mode's place over
// about `ease` s (the root carry in setMode left 9 cm: the swimmer's seabed lift and the walker's planted-feet drop). Only a
// leftover under `most` m is carried; a fall or a climb moves the body on purpose.
const WADE_CARRY = { ease: 0.16, most: 0.25 };
const smooth = (x) => x * x * (3 - 2 * x);

// ---- Tuning (speeds in m/s; swim numbers are multiplied by state.stat('swimSpeed')) ----
const WALK = 3.3, RUN = 6.0;
const WALK_ACC = 26, WALK_DEC = 34;          // m/s^2: full walk speed in ~0.13 s, dead stop from a walk in ~0.1 s
const WALK_TURN = 15;                        // 1/s: facing follows the stick
// Swimming (agent F, Phase 4): strokes push, water drags. The speeds below are the steady speeds the thrust is sized for.
const SWIM = 2.0, SWIM_FAST = 3.1, SWIM_SLOW = 1.1;   // at the surface: front crawl, sprint (Shift, costs breath), breaststroke
const DIVE = 2.3, DIVE_FAST = 3.6, VERT = 2.1;        // under water: fin kick, sprint kick, straight up or down (Space, C)
const DRAG1 = 0.25, DRAG2 = 0.5;             // surface drag, 1/s and 1/m: a = -(DRAG1 + DRAG2 * v) * v. From a cruise you glide about 3 m
const UDRAG1 = 0.35, UDRAG2 = 0.33;           // under water you are streamlined and finned: about 4 m of glide
const SIDE_DRAG = 5;                       // 1/s: sideways the body is a plank, so the motion follows the body round in an arc
const SWIM_TURN_REST = 5.5, SWIM_TURN = 3.0; // rad/s: the body turns on the spot while treading, in an arc at speed
const TURN_GAIN = 5, TURN_EASE = 9;          // 1/s: how hard the turn chases the stick, and how quickly the turn rate builds
const CRAWL_PULSE = 0.85, KICK_PULSE = 0.7;  // how much of the thrust comes in pulses (each pull, each fin beat)
const HELM_HOLD = 0.5;                       // s: hold E this long at the helm to leave it when another prompt has E (see helmPrompt)
const SPRINT_AIR = 16;                       // seconds of surface sprint on a full breath
const WINDED = 0.12, RECOVERED = 0.45;       // breath below which a sprint ends, and above which you can sprint again
const DUCK_TIME = 0.55, DUCK_V = 2.7;        // duck-dive: pike for half a second, then you are going down at 2.7 m/s
const WAVE_PUSH = 1.6;                       // m/s^2 per unit of wave slope: you slide a little down the face of a wave
const seaCur = { x: 0, z: 0 };               // scratch: how the water itself moves here (seaforce.js)
const FLOAT = 0.1;                           // m: a swimmer's root rides this far below the surface
const BUOY_DEPTH = 2.2, BUOY_RISE = 0.4;     // idle within 2.2 m of the surface: float up at 0.4 m/s
const BREATH_REFILL = 3.5;                   // seconds to refill at the surface
const WADE_TO_SWIM = -1.15, SWIM_TO_WADE = -0.95;   // ground height thresholds (hysteresis): chest deep
const SHALLOW_IN = -1.45, SHALLOW_OUT = -1.7;       // seabed heights: in water this shallow you breaststroke (the last strokes before you stand, the first after you push off)
const BEACH_R = 10;                          // m: shallow water counts as a beach approach only with dry land this close (not reef tops or sandbars)
const SWIM_SHALLOW = 1.35;                   // m/s: breaststroke in the shallows (close to wading speed, so standing up is no jolt)
const FIN_REST = 0.5;                        // how much of the push goes in the glide of a kick, kick, glide (finRest in character.js)
// Walking ground contact (agent G, Phase 4): see canStep() in createPlayer.
const STEP_UP = 0.45;                        // m: on dry land, a step you take without thinking
const STEP_UP_WADE = 0.7;                    // m: in the water you are buoyed up and can haul yourself onto a knee-high ledge
const STEP_UP_SWUM = 1.15;                    // m: waist deep and over, on to ground that is itself awash or under water: the sea carries you over the edge of a bank or a ledge
const SLOPE_MAX = 1.1;                       // rise per metre (about 48 degrees): steeper natural ground is a rock face or a cliff (p14: was 2.0, 63 degrees,
                                             // and you could walk up a fjord wall; tests/land/walk-slope-node.mjs proves every path, quay and summit route still walks)
const SLOPE_MAX_BUILT = 2.0;                 // on a built walk surface (a stair, a deck, the lighthouse spiral) or a marked path (trails.js) the old limit
const SLIDE_AT = 1.25, SLIDE_FULL = 1.7, SLIDE_V = 4.5;   // natural ground steeper than SLIDE_AT under your feet slides you back down, up to SLIDE_V m/s by SLIDE_FULL
const SLOPE_EASY = 0.3, SLOPE_SLOW = 1.05, SLOPE_CRAWL = 0.3;   // uphill: full speed to a rise of SLOPE_EASY, down to SLOPE_CRAWL of it by SLOPE_SLOW
const SLOPE_PROBE = 0.6;                     // m: the slope is judged over this far ahead, so a single step is a step, not a slope
const TOO_STEEP = 'Too steep to climb here. Find a way round.';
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
function ladder(len, wood) {   // one mesh: the rails and rungs are boxes baked into a single geometry (one draw call, not one per rung)
  const g = new THREE.Group(); g.name = 'tw-ladder';
  const M = makeToonMaterial({ color: wood, key: 'player' }), boxes = [];
  for (const sx of [-0.2, 0.2]) boxes.push(new THREE.BoxGeometry(0.06, len, 0.06).translate(sx, -len / 2, 0).toNonIndexed());
  for (let y = -0.22; y > -len + 0.1; y -= 0.3) boxes.push(new THREE.BoxGeometry(0.4, 0.05, 0.07).translate(0, y, 0).toNonIndexed());
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const n = boxes.reduce((t, bx) => t + bx.attributes[name].array.length, 0), arr = new Float32Array(n); let o = 0;
    for (const bx of boxes) { arr.set(bx.attributes[name].array, o); o += bx.attributes[name].array.length; }
    geo.setAttribute(name, new THREE.BufferAttribute(arr, name === 'uv' ? 2 : 3));
  }
  for (const bx of boxes) bx.dispose();
  const m = new THREE.Mesh(geo, M); g.add(m);   // no shadow: a ladder's is thin and costs a draw call in the shadow pass
  return g;
}

// ---------------------------------------------------------------------------------------------
export function createPlayer(scene, ocean, world, boat, life, log, camera, domElement, state = null, opts = {}) {
  const stat = (name, fallback) => (state ? state.stat(name) : fallback);
  const ch = buildCharacter({ palette: opts.palette }), anim = createAnimator(ch);   // opts.palette: the look chosen in the co-op lobby (default islander)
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
  const NO_DECK = [], decks = () => (atHome() ? deckRects : NO_DECK);   // the Key's dock: away from home there is none
  function onDeck(x, z) {
    const deckRects = decks();
    for (let i = 0; i < deckRects.length; i++) { const s = deckRects[i]; if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return true; }
    return false;
  }
  // Nearest point on the deck, kept `inset` in from the edge. Returns the xz distance to it.
  function nearestDeck(x, z, inset, out) {
    let best = 1e9; const deckRects = decks();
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
    const a = clamp(dx * fx + dz * fz, -3.1, boat.hullBow ?? 3.5);   // hullBow: a longer hull (shipyard.js)
    return Math.hypot(dx - fx * a, dz - fz * a);
  }

  // ---------------- state ----------------
  const position = new THREE.Vector3(), velocity = new THREE.Vector3();
  const st = {
    vy: 0, yaw: 0, ph: 0, moveBlend: 0, charge: 0, charging: false, wantCharge: false, throwT: 0, reloadT: 0,
    jabCool: 0, jabT: 0, forceUp: false, scareT: 0, nearT: 0, transit: null, lastMode: 'helm', blendT: 0,
    yawRate: 0, stepHalf: 0, strokeHalf: 0, standT: 0, knockT: 0, seated: false, bubbleT: 2, hitT: 0, lowAirSaid: false, wade: 0, slope: 0, slideV: 0,
    grounded: true, glide: 0, action: null, dockClimb: false,
    recoilT: 0, postT: 0,                  // a speargun: the kick of a shot (1..0), and how long the gun stays up after it (s)
    boardAt: { x: 0, y: 0.8, z: -2.15 },   // target of a transit to mode 'crew', in boat space
  };
  const cur = anim.cur;   // the blended pose (channel -> value)
  // what animate() tells the animator (see character.js createAnimator), and the same for the seated sailor
  const AS = { mode: 'walk', speed: 0, moveF: 1, moveS: 0, frame: null, vy: 0, yawRate: 0, wade: 0, slope: 0, grounded: true, tool: 'spear', holding: true, charge: 0, throwT: 0, reload: 0,
    rod: 0, rodPower: 0, rodT: 0, rodRun: 0, reel: 0, toolDir: null, transit: null, knocked: 0, strokePh: null,
    stroke: null, glide: 0, duck: 0, gasp: 0, plunge: 0, header: false, airDive: false, gun: null, bed: 0, bedSlope: 0 };
  // a speargun in the hand (AS.gun, see character.js actions): raised to the eye, loading a band, the kick of a shot
  const GS = { aim: false, dir: new THREE.Vector3(0, 0, 1), load: -1, recoil: 0, left: new THREE.Vector3(), leftOn: false };
  const GD = GS.dir, fireDir = new THREE.Vector3(0, 0, 1), _gw = new THREE.Vector3();   // where the gun points (smoothed), and the shot's line
  const AT = { kind: 'hop', u: 0, fromSeat: false, toSeat: false, edge: null, edgeR: null, down: false };
  const _deckN = new THREE.Vector3(0, 1, 0), groundUnder = (x, z) => surfaceAt(x, z, position.y + 0.45);   // for the foot planting
  const helmLine = {};
  const HS = { mode: 'helm', rudder: 0, trim: 0, tiller: null, tillerSide: -1, wheelL: new THREE.Vector3(), wheelR: new THREE.Vector3(), tillerDir: new THREE.Vector3(), wheelDL: new THREE.Vector3(), wheelDR: new THREE.Vector3() };
  const _edge = new THREE.Vector3(), _edgeR = new THREE.Vector3(), _hl = new THREE.Vector3(), _hr = new THREE.Vector3(), _tool = new THREE.Vector3(), _till = new THREE.Vector3();
  const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _bq = new THREE.Quaternion(), _yq = new THREE.Quaternion(), _ye = new THREE.Euler(0, 0, 0, 'YXZ');
  // for presence (remote-players.js) and tests: what the body is doing beyond `mode`
  const animState = { transit: null, toMode: null, u: 0, fromSeat: false, toSeat: false, rungPh: null, grounded: true, knocked: 0, vy: 0, get clip() { return anim.state; } };
  const spearSt = { state: 'hand', pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), start: new THREE.Vector3(),
    t: 0, d: 0, range: 8, v0: 15, hit: null, lock: null, lockIndex: -1, fishMesh: null, fishScale: 1, prev: new THREE.Vector3(), inWater: false };
  const fishMeshes = new Map();
  const rel = { mesh: null, t: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(), scale: 1 };   // a released fish swimming off

  // pointer
  // aim: the right button is held (a speargun is raised to the eye while it is). With aiming set to toggle (Settings, Keys,
  // Hold or toggle), one press raises it and the next lowers it. A controller presses the same buttons (gamepad.js: RT is the
  // left button, LT the right; its events carry twPad, so a real mouse moving with no button down does not let them go).
  const mouse = { held: false, pressed: false, released: false, aim: false, ndc: new THREE.Vector2(), has: false };
  let pPressed = false, pReleased = false, rDown = false, padL = false, padR = false;
  function aimEdge(down) { if (down === rDown) return; rDown = down; if (toggleOn('aim')) { if (down) mouse.aim = !mouse.aim; } else mouse.aim = down; }
  domElement.addEventListener('pointerdown', (e) => { if (e.button === 0) { mouse.held = true; pPressed = true; padL = !!e.twPad; } if (e.button === 2) { padR = !!e.twPad; aimEdge(true); } });
  window.addEventListener('pointerup', (e) => { if (e.button === 0) { padL = false; if (mouse.held) { mouse.held = false; pReleased = true; } } if (e.button === 2) { padR = false; aimEdge(false); } });
  window.addEventListener('blur', () => { if (mouse.held) { mouse.held = false; pReleased = true; } mouse.aim = false; rDown = false; padL = padR = false; });
  window.addEventListener('pointermove', (e) => {
    // a second button pressed or let go while another is down comes as a move (pointer events are chorded)
    if (e.pointerType === 'mouse') {
      const l = (e.buttons & 1) !== 0, r = (e.buttons & 2) !== 0;
      if (!e.twPad && !padR && rDown !== r && (r ? e.target === domElement : true)) aimEdge(r);
      if (l && !mouse.held && r && e.target === domElement) { mouse.held = true; pPressed = true; }
      else if (!l && mouse.held && !padL) { mouse.held = false; pReleased = true; }
    }
    const r = domElement.getBoundingClientRect();
    mouse.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); mouse.has = true;
  });
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), aimPt = new THREE.Vector3();

  // temps
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _hand = new THREE.Vector3(), _q = new THREE.Quaternion();
  const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _e = new THREE.Euler(), Z = new THREE.Vector3(0, 0, 1);
  const _land = { x: 0, z: 0, y: 0 }, _b = { x: 0, z: 0 }, _d = { x: 0, z: 0 }, _wantV = new THREE.Vector3();
  const NO_KEYS = new Set();

  // ---------------- small effects: the water round the swimmer (watertouch.js draws them), wet feet and prints ----------------
  const ring = (x, z, t, r0, r1, life, a = 0.6) => touch.ring(x, z, r1, life * 1.4, a * 1.5);
  const bubbles = (n, x, y, z, spread) => touch.bubbles(n, x, y, z, spread * 0.5);
  const soft = (x, z) => { const g = (a, b) => world.groundAt(x + a, z + b); return Math.abs(g(0.6, 0) - g(-0.6, 0)) + Math.abs(g(0, 0.6) - g(0, -0.6)) < 0.7; };   // sand lies here, not a rock's side
  const spray = (n, x, y, z, spread, up, out) => touch.drops(n, x, y, z, spread, up, out);
  const wetO = { soak: 0 }, legCut = {}, marks = createFootmarks({ scene, boat, ground: (x, z) => world.groundAt(x, z), sea: (x, z, t) => ocean.heightAt(x, z, t) }), seaAt = (x, z, t) => ocean.heightAt(x, z, t) + (ocean.feelAt && ocean.force ? clamp(0.75 * (ocean.feelAt(x, z, t) - ocean.heightAt(x, z, t)), -0.18, 0.18) : 0), surfS = { k: 0, x: 0, z: 0, u: 0, r: 0 };
  touch.marks = marks;   // (a friend's feet mark the same sand)
  /** The front of a breaking wave going by at (x, z): how big it is (0..1) in the frame it arrives, else 0. S: { u } the caller's. */
  function breakerAt(x, z, t, S) { if (!ocean.force) return 0; surfS.u = surfS.r = 0; ocean.force.surfAt(x, z, t, surfS); const was = S.surfU ?? 0; S.surfU = surfS.u; return surfS.r > 0.12 && was > 0.6 && surfS.u < 0.3 ? surfS.r : 0; }
  // A key cap that floats where E would take you out of the water (the boat's rail, the dock's edge): the prompt, in the world.
  const keyHint = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(12, 32, 48, 0.82)'; g.beginPath(); g.roundRect ? g.roundRect(6, 6, 52, 52, 12) : g.rect(6, 6, 52, 52); g.fill();
    g.strokeStyle = '#f4fbff'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#f4fbff'; g.font = '700 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('E', 32, 34);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    sp.name = 'tw-key-hint'; sp.visible = false; sp.renderOrder = 40; sp.scale.setScalar(0.5); scene.add(sp);
    return sp;
  })();
  function updateKeyHint(t) {
    const N = player.near, m = player.mode, on = (m === 'swim' || m === 'dive') && !st.transit && !!player.prompt && (N.boat || N.dock);
    keyHint.visible = on;
    if (!on) return;
    if (N.boat && N.ladderUp) {   // over the ladder's head (or the gunwale we roll in over)
      const L = N.ladderUp.line, q = L[L.length - 1];
      toWorld({ x: q[0], y: Math.max(q[1], N.ladderUp.over[0][1]) + 0.55, z: q[2] }, keyHint.position, t);
    } else if (N.boat) {   // above the rail on our side
      const h = boat.heading, fx = Math.sin(h), fz = Math.cos(h), dx = position.x - boat.position.x, dz = position.z - boat.position.z;
      const a = clamp(dx * fx + dz * fz, -2.7, 2.9), side = dx * fz - dz * fx >= 0 ? 1 : -1, b = side * 1.2 * Math.sqrt(Math.max(0.05, 1 - ((a - 0.2) / 3.9) ** 2));
      keyHint.position.set(boat.position.x + fx * a + fz * b, boat.position.y + 1.45, boat.position.z + fz * a - fx * b);
    } else { nearestDeck(position.x, position.z, 0, _d); keyHint.position.set(_d.x, deckY + 0.5, _d.z); }
    keyHint.position.y += Math.sin(t * 3) * 0.04;
  }
  function updateEffects(dt, t) {
    updateKeyHint(t); marks.update(t);
    // water runs off whoever has been in it: a stream at first, then a drop now and then; over the side it rings on the sea
    const m = player.mode; if (m === 'swim' || m === 'dive') wetO.soak = st.transit ? wetO.soak : 1;
    else { if (st.wade > 0.25) wetO.soak = Math.max(wetO.soak, Math.min(0.7, st.wade)); if (m === 'helm') wetO.soak = Math.max(0, wetO.soak - dt / 26); }
    if (wetO.soak > 0 && m !== 'helm' && ((m !== 'swim' && m !== 'dive') || (st.transit && !st.transit.down))) touch.runoff(wetO, position.x, position.y, position.z, dt, st.wade > 0.05 || !!st.transit);
    if (st.wade > 0.15 && m === 'walk') touch.cut(legCut, position.x, position.z, dt, 0.12); else legCut.on = false;   // legs through the water: a small V as they push it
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
  const aimLead = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), lockMat);
  for (const m of [aimMax, aimLine, aimEnd, aimDrop, aimFoot, lockRing, aimLead]) { m.renderOrder = 30; m.frustumCulled = false; aimG.add(m); }
  // aim solution, refreshed every frame while charging
  const A = { dir: new THREE.Vector3(0, 0, 1), target: new THREE.Vector3(), raw: new THREE.Vector3(), lock: null, lockPos: new THREE.Vector3(),
    lockOff: new THREE.Vector3(), lockDist: 0, searchT: 0, inReach: false, full: 8, reach: 4, locked: false };

  const player = {
    mode: 'helm', position, velocity, facing: 0, hand: ch.hand, handL: ch.handL, model: ch.root, tool: 'spear', breath: 1, aim: null,
    get charge() { return st.charging ? st.charge : 0; },
    get spearOut() { return spearSt.state !== 'hand'; },
    get underwater() { return player.mode === 'dive' && position.y < SEA.y - 0.45; },
    get depth() { return Math.max(0, SEA.y - position.y); },
    get hitStop() { return st.hitT; },                 // seconds since the last spear hit started (0.. HIT_STOP while frozen), else 0
    get reloading() { return st.reloadT > 0; },
    mouse, message: '', messageAt: -99, near: { boat: false, shore: false, shoreFast: false, deep: false, dock: false, dockAt: null, use: null },
    prompt: '',                                         // what E does right now ('' if nothing), for the HUD
    // Co-op hooks, all set by crew.js and unused in solo. Mode 'crew' = aboard and on your feet (not seated).
    seat: { x: 0, z: -2.15 },                           // where mode 'helm' sits, in boat space (the helm; crew.js moves it for the sails seat)
    onInteract: null,                                   // (t) => true if crew.js handled E
    onNear: null,                                       // () => called after `near` and `prompt` are refreshed, to adjust the prompt
    // E at the helm (Phase 14): leaving it is always possible. crew.js sets helmPrompt (its own "E leave ..." line at the helm)
    // and leaveHelm(t). When another layer has put its own prompt over that one (a trader to hail, a rescue, an animal), a tap of
    // E does what the prompt says and holding E HELM_HOLD seconds leaves the helm, as docking.js's "hold E cast off" does.
    helmPrompt: '', leaveHelm: null,
    get helmShared() { return helmShared(); },          // true while E at the helm is shared: index.html adds "hold E leave the helm"
    get helmHold() { return eHold ? Math.min(1, eHold.t / HELM_HOLD) : 0; },   // the hold's fill (0..1) for the prompt
    stopMoves,                                          // a new or loaded game: no scripted move (st.transit), tumble or held E carries over
    crewMove: null,                                     // (dt, t, input, want, position, velocity) => yaw change; moves us on the deck in mode 'crew'
    board,                                              // (toMode, lx, lz, ly): hop or climb aboard to a spot given in boat space
    aimTarget: A.target, aimLocked: false, aimInReach: false,   // where a throw would go; valid while charge > 0
    aimRay: null,                                       // camera.js: { origin, direction } to aim along instead of the cursor (mouse captured), else null
    breathWarn: false, captain,
    reefTargets: null,                                  // reef-life.js reefSpearNear (index.html)
    spearTargets: null,                                 // critters.js (set by index.html): more animals the spear can hit, see targetsNear
    say(text, t) { player.message = text; player.messageAt = t ?? player._t ?? 0; },
    _t: 0,
    wetBody: {}, debug: { st, spear: spearSt, aim: A, cur, anim, helmAnim, get bed() { return BED; } },   // for scripted tests
    animState,                                          // { transit: kind or null, u, fromSeat, toSeat, grounded, knocked, vy, clip }
    fishing: null,                                      // index.html may set this to the fishing module so the arms follow the rod (else window.__tw.fishing)
    knockOverboard,                                     // (dx, dz) => true if a wave threw us off the boat (only from 'helm' or 'crew')
    chill: null,                                        // coldwater.js: { meter, breath, swim, full } while cold, else null (breath and swim multipliers)
    indoors: false,                                     // cabins.js: below deck in a cabin (mode 'crew'): no spear, no jumping over the side, no waves
    puppet: null,                                       // cliffdive.js: { move(dt, t, st) -> true while it flies the body itself, pose(root) after the pose }
    setMode, update,
  };

  // E at the helm shared with another layer (see helmPrompt above): a press starts eHold; update() times it with the held keys.
  let eHold = null;
  function helmShared() {
    const p = player.prompt;
    return player.mode === 'helm' && !!player.leaveHelm && !!player.helmPrompt && !!p && p !== player.helmPrompt && !/ hold E /.test(p);   // (docking.js's moored prompt times its own hold)
  }
  function stopMoves() { st.transit = null; st.knockT = 0; animState.transit = null; animState.toMode = null; animState.knocked = 0; eHold = null; }

  // A scripted move ended early: a mode set from outside or a teleport (audit C7), or the player swimming off (see update).
  function endMove() { st.transit = null; animState.transit = null; animState.toMode = null; st.nearT = 0; }
  function setMode(mode, opts = {}) {
    if (st.transit && !opts.keepMove) endMove();   // (C7: a climb no longer finishes later from wherever the player was put)
    const prev = player.mode, oldY = position.y;
    // wading out of your depth: where the body was drawn, so animate() can take up what the root's own carry (below) misses,
    // the seabed lift and the feet's drop (WADE_CARRY). (Finding your feet again eases already: tests/move/probe.mjs beachOut.)
    WC.pend = prev === 'walk' && mode === 'swim' && opts.x == null && !st.transit && st.grounded && st.wade > 0.3;   // (wading, not a jump or a fall in)
    if (WC.pend) WC.y = ch.pelvis.getWorldPosition(_wc).y; else if (prev !== mode) WC.off = 0;
    player.mode = mode;
    st.nearT = 0;   // refresh the action immediately after a station or deck change
    if (mode === 'helm') {
      ch.root.visible = false; if (captain) captain.visible = true;
      if (prev !== 'helm' && helmAnim) helmAnim.snap();
      position.copy(boat.position); velocity.set(0, 0, 0);
    } else {
      ch.root.visible = true; if (captain) captain.visible = false;
      if (opts.x != null) position.set(opts.x, opts.y ?? position.y, opts.z);
      else if (opts.y != null) position.y = opts.y;   // (a new height where we are: falling in, the root moves up to the hips; surfacing)
      // (on foot from the water where you stand (opts.x not given): on the ground under you, never up on a dock or jetty
      // overhead, which surfaceAt would give from above)
      if (mode === 'walk') { const s = surfaceAt(position.x, position.z, opts.y ?? (opts.x == null && (prev === 'swim' || prev === 'dive') ? oldY : 9)); if (opts.y == null) position.y = s; }
      if (mode === 'swim' && opts.y == null) position.y = ocean.heightAt(position.x, position.z, player._t) - 0.1;
      if (mode === 'dive' && opts.y == null) position.y = Math.max(SEA.y - 2, world.groundAt(position.x, position.z) + 1);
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

  // Find the nearest spot to step ashore from the boat (dock deck, a pier, jetty or quay, or beach), within 6 m. A pier's top
  // (world.walkHeight, Phase 14 S-08: the town quays) counts with room to stand on it; the higher it stands over her deck the
  // further it counts, so a quay's landing stairs win over its top.
  const _lastLand = { x: 1e9, z: 0, t: -1e9, ok: false };   // a boat lying still asks again only every 0.25 s (a quay's walk is many strips)
  function findLanding(out) {
    const L = _lastLand;
    if (Math.hypot(boat.position.x - L.x, boat.position.z - L.z) < 0.15 && Math.abs(player._t - L.t) < 0.25) return L.ok;
    L.x = boat.position.x; L.z = boat.position.z; L.t = player._t;
    return (L.ok = landingScan(out));
  }
  function landingScan(out) {
    let best = 1e9;
    for (let r = 1.8; r <= 6.01 && r < best; r += 0.6) for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU, x = boat.position.x + Math.sin(a) * r, z = boat.position.z + Math.cos(a) * r;
      if (boatDist(x, z) < 1.4) continue;
      const deck = onDeck(x, z) && onDeck(x + 0.5, z) && onDeck(x - 0.5, z) && onDeck(x, z + 0.5) && onDeck(x, z - 0.5), g = world.groundAt(x, z);
      // any other pier, jetty or quay (world.walkHeight: island docks, outposts, Gullhaven's and the regions' quays), with room to stand;
      // of several, the top nearest the deck's height wins (Ravenhithe's landing stairs before the high quay)
      const w = deck ? null : landWalkTop(x, z, g);
      if (!deck && w == null && g - SEA.y < -0.45) continue;
      const d = r + (deck || w != null ? 0 : 0.5) + (w != null ? Math.max(0, w - boat.position.y - 1.0) * 1.5 : 0);
      if (d < best) { best = d; out.x = x; out.z = z; out.y = deck ? Math.max(deckY, g) : w ?? g; }
    }
    return best < 1e9;
  }
  // a walk surface at (x, z) standing above the ground and the sea (as isWalkTop below), with 0.5 m of it all round: its height, or null
  function landWalkTop(x, z, g) {
    if (!world.walkHeight) return null;
    const sea = ocean.heightAt(x, z, player._t), w = world.walkHeight(x, z);
    if (!(w > g + 0.3 && w > sea + WALK_EDGE.lo && w < sea + WALK_EDGE.hi - Math.min(0, SEA.y))) return null;
    for (const [ox, oz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) if (Math.abs(world.walkHeight(x + ox, z + oz) - w) > 0.25) return null;
    return w;
  }

  // Piers, jetties and quays away from the Key's dock (world.walkHeight: island docks, Gullhaven's quay, the regions' towns): from
  // the water within WALK_EDGE.reach of one whose top stands WALK_EDGE.lo..hi above the sea, E climbs onto it. out = { x, z, y } a
  // spot WALK_EDGE.inset in from its edge, and { ex, ez } the edge itself, nearest the swimmer.
  const WALK_EDGE = { reach: 1.9, inset: 0.5, lo: 0.25, hi: 2.2, dirs: 16 }, _wEdge = { x: 0, z: 0, y: 0, ex: 0, ez: 0 };
  // (hi goes by the mean sea when the tide is out: what could be climbed can be climbed at any state of it)
  const isWalkTop = (x, z, sea) => { const w = world.walkHeight(x, z); return w > world.groundAt(x, z) + 0.3 && w > sea + WALK_EDGE.lo && w < sea + WALK_EDGE.hi - Math.min(0, SEA.y) ? w : null; };
  function findWalkEdge(out) {
    if (!world.walkHeight) return false;
    const x0 = position.x, z0 = position.z, sea = ocean.heightAt(x0, z0, player._t);
    if (isWalkTop(x0, z0, sea) != null) return false;   // under it: swim out from under first
    let best = 1e9;
    for (let k = 0; k < WALK_EDGE.dirs; k++) {
      const a = k * TAU / WALK_EDGE.dirs, dx = Math.sin(a), dz = Math.cos(a);
      for (let r = 0.3; r <= WALK_EDGE.reach + 1e-6 && r < best; r += 0.2) {
        if (isWalkTop(x0 + dx * r, z0 + dz * r, sea) == null) continue;
        const ix = x0 + dx * (r + WALK_EDGE.inset), iz = z0 + dz * (r + WALK_EDGE.inset), w = isWalkTop(ix, iz, sea);   // room to stand on it
        if (w != null) { best = r; out.x = ix; out.z = iz; out.y = w; out.ex = x0 + dx * r; out.ez = z0 + dz * r; }
        break;
      }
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
      if (toMode === 'walk' && player.near.dockAt) { const W = player.near.dockAt; ex = W.ex; ez = W.ez; ey = W.y + 0.02; }   // a pier, jetty or quay (findWalkEdge)
      else if (toMode === 'walk') { nearestDeck(position.x, position.z, 0, _d); ex = _d.x; ez = _d.z; ey = deckY + 0.02; }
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
      const dA = Math.hypot(x + T.ax - position.x, z + T.az - position.z), tA = 0.2 + dA / 4;   // hand over hand along the hull at about 4 m/s
      T.dur = tA + 0.95; T.u1 = tA / T.dur;
    }
    if (m === 'helm' || m === 'crew') { setMode('walk', { keepMove: true, y: T.fy }); position.set(T.fx, T.fy, T.fz); }   // (y: from this deck, or the hips are carried up by her height over the sea)
    st.charging = false; st.wantCharge = false;
  }

  // A scripted move along a path in boat space (ladders.js routes): up a boarding ladder (a swim, rope or pilot ladder) or over a small
  // boat's gunwale, down a ladder, or over her rail into the water. The path rides her heave, heel and pitch, so the body never
  // passes through her. Points in the water (w) sit at the swimmer's height there (wOff under the surface).
  const toBoat = (x, y, z, out) => out.set(x, y, z).sub(boat.group.position).applyQuaternion(_bq.copy(boat.group.quaternion).invert());
  const toWorld = (p, out, t, wOff = -0.1) => {
    out.set(p.x, p.y, p.z).applyQuaternion(boat.group.quaternion).add(boat.group.position);
    if (p.w) out.y = ocean.heightAt(out.x, out.z, t) + wOff;
    return out;
  };
  const boardKind = (P) => (P.kind === 'roll' ? 'climb' : 'ladder');
  // over a small boat's gunwale: the route's clock (BOARD.U) to the climb clip's, so the pull, the knee on the gunwale and the crouch fall where the body is
  const ROLL_U = [[0, 0], [0.2, 0.17], [0.8, 0.44], [0.86, 0.6], [0.92, 0.79], [1, 1]];
  const rollU = (u) => { let i = 1; while (i < ROLL_U.length - 1 && u > ROLL_U[i][0]) i++; const a = ROLL_U[i - 1], b = ROLL_U[i]; return lerp(a[1], b[1], clamp((u - a[0]) / (b[0] - a[0]), 0, 1)); };
  const HAND_V = 2.6, TURN_V = 6;   // m/s a hand moves to its next hold, rad/s the body turns on the way
  const BRISK = 2.6;   // m/s: on foot from a quay to the helm
  const ALONG = 3;   // m/s: hand over hand along her side to the ladder (the plain climb's swim in is 4)
  function startPath(toMode, R, kind, opts = {}) {
    const pts = R.pts, U = BOARD.U, ts = [0], ladderSpeed = 0.55;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), lo = Math.min(a.u, b.u), hi = Math.max(a.u, b.u);
      let dt;
      if (kind === 'dive' && b.k !== undefined) dt = b.walk ? d / 2.1 : b.w ? Math.max(0.7, 0.35 + Math.sqrt(Math.max(0, a.y - b.y) / 4.9)) : Math.max(0.16, d / 2.2);   // over the side: along the deck, up on the rail, out
      else if (R.P?.quay && lo >= U.top - 1e-6 && !b.arc && hi <= U.top + 1e-6) dt = 0.1 + d / Math.min(4.4, BRISK + 0.2 * d);   // (a jog when it is far) along the quay to where he steps over
      else if (a.w && b.w) dt = Math.max(0.12, d / ALONG);                            // swimming to the ladder (hand over hand along her)
      else if (a.w !== b.w) dt = kind === 'dive' ? 0.75 : 0.6;                    // onto the ladder (or off it, or into the water)
      else if (i === 1 && b.arc && !a.w) dt = Math.max(0.6, 0.35 + d / Math.min(4.4, BRISK + 0.2 * d));      // from a quay or a beach onto her ladder: a walk and a hop, not at the pace of a climb
      else if (hi <= U.top + 1e-6) dt = Math.max(kind === 'climb' ? 0.6 : 0.2, d / ladderSpeed);           // up (or down) the ladder
      else if (lo < U.over - 1e-6) dt = Math.max(0.3, d / 0.8) + (b.arc || a.arc ? 0.2 : 0);   // over her rail
      else dt = 0.1 + d / (R.P?.quay ? BRISK : 1.4);                                                    // along the deck
      ts.push(ts[i - 1] + dt);
    }
    const m = player.mode;
    const T = st.transit = { toMode, fx: position.x, fy: position.y, fz: position.z, x: position.x, y: position.y, z: position.z, t: 0, dur: Math.max(0.3, ts[ts.length - 1]), arc: 0, kind,
      fromSeat: m === 'helm', toSeat: toMode === 'helm', ax: 0, az: 0, ex: 0, ey: 0, ez: 0, u1: 0.16, ua: pts[0].u,
      path: pts, ts, P: R.P, down: !!opts.down, wOff: opts.wOff ?? -0.1, seg: 1, tilt: 0, walk: pts[1].walk ? 2.1 : 0, pu: kind === 'dive' && pts[1].k !== undefined ? 0 : undefined, tw: pts.reduce((w, q, i) => (q.walk ? ts[i] : w), 0) };
    if (m === 'helm' || m === 'crew') { setMode('walk', { keepMove: true, y: T.fy }); position.set(T.fx, T.fy, T.fz); }   // (y: from this deck, or the hips are carried up by her height over the sea)
    st.charging = false; st.wantCharge = false;
    return T;
  }
  // where along the path the body is at T.t: position (feet), the clip's u, the way it faces, the hands on the ladder
  function followPath(T, dt, t) {
    const pts = T.path, ts = T.ts; let tt = Math.min(T.t, T.dur), pace = 1;
    if (T.tw > 0 && tt < T.tw) {   // walking to her rail: into his stride and out of it again, not at full pace from the first frame to the last
      const a = Math.min(0.4, 0.16 / T.tw), f = tt / T.tw, e = f < a ? f : f > 1 - a ? 1 - f : a;
      pace = e / a / (1 - a); tt = T.tw * (f < a ? f * f / (2 * a) : f > 1 - a ? 1 - a - (1 - f) ** 2 / (2 * a) : f - a / 2) / (1 - a);
    }
    let i = T.seg; while (i < pts.length - 1 && tt > ts[i]) i++; T.seg = i;
    const a = pts[i - 1], b = pts[i], span = ts[i] - ts[i - 1], f = span > 0 ? clamp((tt - ts[i - 1]) / span, 0, 1) : 1;
    const over = b.k !== undefined && T.kind === 'dive', g = clamp((a.y - b.y - 1) * 0.3, 0.12, 0.45), ef = (a.w && b.w) || (over && b.walk) ? f : over && b.w ? f * f * g + f * (1 - g) : smooth(f), arc = b.arc || 0;
    if (over) { T.pu = lerp(a.k || 0, b.k, f); T.walk = b.walk && T.t < T.dur ? Math.hypot(b.x - a.x, b.z - a.z) / Math.max(span, 1e-3) * Math.max(0.05, pace) : 0; }   // (how far through the jump's poses; how fast he walks to the rail)
    if (T.P?.quay && T.kind === 'hop') {   // from a quay: on his feet along it and along her deck, and one hop over her rail
      const flat = (q) => q.u <= BOARD.U.top + 1e-6 || q.u > BOARD.U.over + 1e-6, d = Math.hypot(b.x - a.x, b.z - a.z);
      if (T.hop0 === undefined) { T.hop0 = 0; T.hop1 = T.dur; pts.forEach((q, k) => { if (q.u <= BOARD.U.top + 1e-6) T.hop0 = ts[k]; else if (q.u <= BOARD.U.over + 1e-6) T.hop1 = ts[k]; }); }
      T.pu = clamp((T.t - T.hop0) / Math.max(0.1, T.hop1 - T.hop0), 0, 1); T.walk = flat(b) && T.t < T.dur && d > 0.3 ? d / Math.max(span, 1e-3) : 0;
    }
    if (i === 1) _pa.set(T.fx, T.fy, T.fz); else toWorld(a, _pa, t);   // (the first leg from exactly where we were)
    toWorld(b, _pb, t, i === pts.length - 1 ? T.wOff : -0.1);
    position.lerpVectors(_pa, _pb, ef); position.y += 4 * ef * (1 - ef) * arc;
    T.ua = lerp(a.u, b.u, ef);
    T.x = _pb.x; T.y = _pb.y; T.z = _pb.z;
    // facing: on the ladder, into her; in the water and on deck, the way we go
    const P = T.P, onLadder = T.kind !== 'dive' && T.kind !== 'hop' && T.ua > BOARD.U.swim * 0.75 && T.ua < BOARD.U.over - 0.02;
    let want = null;
    if (onLadder && P) want = boat.heading + Math.atan2(-P.out[0], -P.out[1]);
    else { const dx = _pb.x - _pa.x, dz = _pb.z - _pa.z; if (dx * dx + dz * dz > (a.w || b.w ? 0.0025 : 0.09)) want = Math.atan2(dx, dz) + (T.down && !b.w && !a.w && T.ua < BOARD.U.over ? Math.PI : 0); }
    if (T.down && onLadder && P) want = boat.heading + Math.atan2(-P.out[0], -P.out[1]);   // (down a ladder: still facing it)
    if (want != null) st.yaw += clamp(wrap(want - st.yaw) * damp(onLadder ? 14 : 10, dt), -TURN_V * dt, TURN_V * dt);
    // lean with her while on the ladder
    T.tilt += ((onLadder ? 1 : 0) - T.tilt) * damp(8, dt);
    // the hands: on the ladder's rungs (a ladder), on the gunwale (a roll-in)
    T.rungPh = null;
    if (P && T.kind === 'ladder' && P.ladder && P.ladder.rungs && P.ladder.rungs.length) {
      // Hand over hand: the hands hold rungs a reach above the feet, the left on every other rung and the right on the ones
      // between, so they go up (or down) one at a time; past the top rung, the grab handles (her stanchions, her rail).
      toBoat(position.x, position.y, position.z, _pa);
      const LD = P.ladder, R = LD.rungs, ac = LD.across, lx = -P.out[1], lz = P.out[0];   // (lx, lz: our left as we face her)
      const sL = ac[0] * lx + ac[1] * lz >= 0 ? 1 : -1, ph = (_pa.y - R[0][1]) / BOARD.RUNG, n = ph + 4;
      T.rungPh = ph;
      const gL = LD.grips[(LD.grips[1][0] - LD.grips[0][0]) * lx + (LD.grips[1][2] - LD.grips[0][2]) * lz >= 0 ? 1 : 0], gR = LD.grips[gL === LD.grips[1] ? 0 : 1];
      const hand = (k, side, grip, out) => {   // rung k (the grip past the top one), at the rung's end on that side, just in front of it
        if (k > R.length - 1) return out.set(grip[0], grip[1], grip[2]);
        const r = R[Math.max(0, k)], w = 0.17 * side;
        return out.set(r[0] + ac[0] * w * sL + P.out[0] * 0.035, r[1] + 0.02, r[2] + ac[1] * w * sL + P.out[1] * 0.035);
      };
      hand(2 * Math.floor((n + 1) / 2), 1, gL, _hl); hand(2 * Math.floor(n / 2) + 1, -1, gR, _hr);
      const kf = T.hands ? damp(9, dt) : 1; T.hands = T.hands || { l: _hl.clone(), r: _hr.clone() };
      for (const [h, to] of [[T.hands.l, _hl], [T.hands.r, _hr]]) { const d = h.distanceTo(to); if (d > 1e-5) h.lerp(to, Math.min(kf, dt * HAND_V / d)); }   // (never flung to the next hold)
      { const up = gL[1] - R[R.length - 1][1] > 0.35, near = (h, g) => (up ? clamp(1.25 - Math.hypot(h.x - g[0], h.y - g[1], h.z - g[2]) * 5, 0, 1) : 0); T.upL = near(T.hands.l, gL); T.upR = near(T.hands.r, gR); }   // (her upright hand-holds are held like a post, not like a rung)
      toWorld(T.hands.l, _edge, t); toWorld(T.hands.r, _edgeR, t);
    } else if (P && T.kind === 'climb') {
      const L = P.line, top = L[L.length - 1];
      toWorld({ x: top[0] - P.side * BOARD.OFF, y: top[1] + 0.5, z: top[2] }, _edge, t);
    }
  }
  // lean the body with the boat (her heel and pitch) by T.tilt, about its own yaw
  function tiltWithBoat(T) {
    _yq.setFromAxisAngle(_pa.set(0, 1, 0), st.yaw);
    if (!(T.tilt > 0.01)) { ch.root.quaternion.copy(_yq); return; }
    _ye.set(0, st.yaw - boat.heading, 0); _bq.setFromEuler(_ye).premultiply(boat.group.quaternion);
    ch.root.quaternion.copy(_yq).slerp(_bq, T.tilt);
  }
  // The climb aboard from where we are (swimming, or on foot beside her) to (lx, ly, lz) in boat space; null when her plan has
  // no way from here (the old climb then does it).
  function boardPath(toMode, lx, ly, lz) {
    const plan = ensureBoarding(boat); if (!plan) return null;
    const wet = player.mode === 'swim' || player.mode === 'dive';
    toBoat(position.x, position.y, position.z, _pa);
    const R = boardRoute(plan, { x: _pa.x, y: wet ? 0 : _pa.y, z: _pa.z }, wet, { x: lx, y: ly, z: lz });
    if (!R || (wet && R.pts.length < 2)) return null;
    if (wet) { const n = nearestPoint(plan, _pa.x, _pa.z); if (!n || n.len > BOARD.REACH) return null; }
    const onLadder = R.pts.some((p, i) => i > 0 && p.u < BOARD.U.top - 1e-6);
    const T = startPath(toMode, R, onLadder || wet ? boardKind(R.P) : 'hop');
    if (wet) ring(position.x, position.z, player._t, 0.3, 1.3, 0.8);
    return T;
  }

  // A breaking wave (weather.js): thrown off the boat into the water with a short tumble. Only from the helm, a seat or
  // the deck; never on land, and never onto land (it tries the other side, then gives up). (dx, dz) is the way the wave travels.
  function knockOverboard(dx, dz) {
    const m = player.mode, t = player._t;
    if (st.transit || (m !== 'helm' && m !== 'crew') || player.indoors) return false;
    const l = Math.hypot(dx, dz); if (!(l > 1e-4)) return false;
    dx /= l; dz /= l;
    if (m === 'helm') { seatWorld(_b); position.set(_b.x, boat.position.y + (boat.helmY ?? 0.8), _b.z); }
    const h = boat.heading, rx = Math.cos(h), rz = -Math.sin(h);     // the boat's port side (local +x) in the world
    let side = dx * rx + dz * rz >= 0 ? 1 : -1, ok = false, tx = 0, tz = 0;
    for (let i = 0; i < 2 && !ok; i++, side = -side) {
      const off = (position.x - boat.position.x) * rx + (position.z - boat.position.z) * rz;
      const out = 1.45 + 1.6 - side * off;                            // clear of the hull on that side
      tx = position.x + rx * side * out + dx * 0.5; tz = position.z + rz * side * out + dz * 0.5;
      ok = world.groundAt(tx, tz) - SEA.y < WADE_TO_SWIM - 0.2 && boatDist(tx, tz) > 1.5;
    }
    if (!ok) return false;
    st.yaw = player.facing = Math.atan2(tx - position.x, tz - position.z) + Math.PI; ch.root.rotation.y = st.yaw;   // over backwards
    startTransit('swim', tx, ocean.heightAt(tx, tz, t) - 0.6, tz, 0.85, 0.9, 'tumble');   // (the feet end 0.6 m down: the hips arrive at the surface)
    player.say('Washed overboard. Swim back to the boat and press E to climb aboard.', t);
    return true;
  }
  // where mode 'helm' sits, in the world (the helm seat slides up to windward with the sailor)
  function seatLocalX() {
    const atTiller = Math.abs(player.seat.z + 2.15) < 0.01 && Math.abs(player.seat.x) < 0.01;
    return player.seat.x + (atTiller && captain ? captain.position.x : 0);
  }
  function seatWorld(out) { return boatLocal(seatLocalX(), player.seat.z, out); }

  // ---------------- interaction (E) ----------------
  // Boat actions first (step ashore, jump overboard, board), then the dock climb, then anything registered with state.
  function interact(t) {
    const m = player.mode, N = player.near; let qs = null;
    if (player.onInteract && player.onInteract(t)) return;
    if (m === 'helm' || m === 'crew') {
      if (m === 'helm') { seatWorld(_b); position.set(_b.x, boat.position.y + (boat.helmY ?? 0.8), _b.z); }
      else { _b.x = position.x; _b.z = position.z; }
      if (N.shore) {
        st.yaw = player.facing = Math.atan2(_land.x - _b.x, _land.z - _b.z); ch.root.rotation.y = st.yaw;
        startTransit('walk', _land.x, _land.y, _land.z, m === 'helm' ? 0.75 : 0.6, 0.8);
      } else if (N.ladderDown && climbDown(t)) { /* down her ladder into the water */ }
      else if (N.railJump !== false) overTheSide(t, m);
    } else if (N.boat && m === 'walk' && (qs = boat.boarding && quayStep(boat.boarding, toBoat(position.x, position.y, position.z, _pa), boat.boarding.helm)) && Math.hypot(qs.head[0] - seatLocalX(), qs.head[2] - player.seat.z) > BOARD.QUAY_FAR
      && boardPath('crew', st.boardAt.x = qs.head[0], st.boardAt.y = qs.head[1], st.boardAt.z = qs.head[2])) {
      // (from a quay far forward of the helm: aboard where he stood, and the deck is his to walk)
    } else if (N.boat && N.ladderUp && (N.ladderUp.landOnDeck || m === 'walk' || Math.hypot(N.ladderUp.head[0] - seatLocalX(), N.ladderUp.head[2] - player.seat.z) > BOARD.LONG_WALK)) {
      // Finish at the ladder on walkable landings or when the helm is far away. Crew reads st.boardAt.
      const q = N.ladderUp.head; st.boardAt.x = q[0]; st.boardAt.y = q[1]; st.boardAt.z = q[2];
      if (!boardPath('crew', q[0], q[1], q[2])) { st.boardAt.x = 0; st.boardAt.y = 0.8; st.boardAt.z = -2.15; }
    } else if (N.boat && boardPath('helm', seatLocalX(), boat.helmY ?? 0.8, player.seat.z)) {
      // (up her ladder, or over a small boat's gunwale, to the helm: boardPath started it)
    } else if (N.boat) {
      seatWorld(_b);
      const d = Math.hypot(_b.x - position.x, _b.z - position.z), wet = m !== 'walk';
      startTransit('helm', _b.x, boat.position.y + (boat.helmY ?? 0.8), _b.z, wet ? 1.05 + d * 0.08 : 0.65, wet ? 0 : 0.7, wet ? 'climb' : 'hop');
      if (wet) ring(position.x, position.z, t, 0.3, 1.3, 0.8);
    } else if (N.dock && N.dockAt) {   // a pier, jetty or quay on any island
      startTransit('walk', N.dockAt.x, N.dockAt.y, N.dockAt.z, 1.15, 0, 'climb');
      ring(position.x, position.z, t, 0.3, 1.3, 0.8);
    } else if (N.dock) {
      nearestDeck(position.x, position.z, 0.5, _d);
      startTransit('walk', _d.x, deckY, _d.z, 1.15, 0, 'climb');
      ring(position.x, position.z, t, 0.3, 1.3, 0.8);
    } else if (N.use) {
      N.use.use();
    }
  }
  // Down the ladder whose head we stand by, into the water off its foot.
  function climbDown(t) {
    const plan = ensureBoarding(boat), H = player.near.ladderDown; if (!plan || !H) return false;
    toBoat(position.x, position.y, position.z, _pa);
    const R = descendRoute(plan, { x: _pa.x, y: _pa.y, z: _pa.z }, H.P); if (!R) return false;
    startPath('swim', R, boardKind(H.P), { down: true });
    player.say('Down the ladder.', t);
    return true;
  }
  // From (from) in boat space along her deck to a place at her rail, round what stands on it: [{ x, y, z }] (the first is from) and
  // the way over the side there (jumpRoute; null: the plain jump), or null when no rail can be walked to.
  function wayToRail(plan, from) {
    let best = null;
    for (const side of [1, -1]) for (let k = 0; k <= 16; k++) {
      const z1 = from.z + (k & 1 ? 1 : -1) * ((k + 1) >> 1) * 0.5, to = constrain({ x: side * 20, z: z1 }), p = { x: from.x, z: from.z }, pts = [];
      if (Math.abs(to.z - z1) > 0.05 || to.x * side < 0.04) continue;
      let len = 0, run = 0, ok = false;
      for (let i = 0; i < 90; i++) {
        const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz); if (d < 0.06) { ok = true; break; }
        const st1 = Math.min(0.12, d), q = constrain({ x: p.x + dx / d * st1, z: p.z + dz / d * st1 }), m = Math.hypot(q.x - p.x, q.z - p.z);
        if (m < 0.01 || m > 0.3) break;   // (stuck against a cabin, or put out on its far side)
        len += m; run += m; p.x = q.x; p.z = q.z;
        if (run > 0.2) { run = 0; pts.push({ x: p.x, y: deckTop(p.z, p.x), z: p.z }); }
      }
      if (!ok || (best && len >= best.cost)) continue;
      pts.push({ x: to.x, y: deckTop(to.z, to.x), z: to.z });
      const at = pts[pts.length - 1], J = jumpRoute(plan, at, side), up = J ? Math.max(0, J[1].y - at.y - 0.6) : 0, cost = len + up * 4;   // (not up over a boat or a deckhouse when the rail is clear a step along)
      if (!best || cost < best.cost) best = { cost, len, pts, J, side };
    }
    return best;
  }
  // Jump over the side into the water: from the helm over the port side; from the deck over the nearer side (E, or Space on deck).
  // Where her rail or her gear stands in the way of the plain jump, up onto the rail first and out from there (ladders.js).
  function overTheSide(t, m) {
    if (m === 'crew') { _b.x = position.x; _b.z = position.z; }
    const h = boat.heading;
    const side = m === 'crew' && (position.x - boat.position.x) * Math.cos(h) - (position.z - boat.position.z) * Math.sin(h) < 0 ? -1 : 1;
    const plan = ensureBoarding(boat);
    if (plan) {
      const fy = m === 'helm' ? boat.position.y + (boat.helmY ?? 0.8) : position.y;
      toBoat(_b.x, fy, _b.z, _pa);
      const at = { x: _pa.x, y: _pa.y, z: _pa.z }, W = onSwimDeck(plan, at.z) || (m === 'crew' && !jumpRoute(plan, at, side)) ? null : wayToRail(plan, at);
      let J = null;
      if (W) {   // to her rail on foot, up on it, and out
        const end = W.pts[W.pts.length - 1], walk = W.len > 0.2 ? W.pts.map((q) => ({ ...q, w: false, u: 0, k: 0, walk: true })) : [], s0 = walk.length ? end : at, R = W.J ? (walk.length ? W.J : jumpRoute(plan, at, W.side)) : null;
        J = [{ ...at, w: false, u: 0, k: 0 }, ...walk];
        if (R) J.push({ ...R[1], k: 0.16 }, { ...R[2], k: 0.26 }, { ...R[3], k: 1 });
        else J.push({ ...s0, w: false, u: 0.25, k: 0.16 }, { x: s0.x + W.side * 2.2, y: -0.95, z: s0.z, w: true, u: 1, k: 1, arc: 1 });
      } else { J = jumpRoute(plan, at, side); if (J) for (let i = 0; i < J.length; i++) J[i].k = J.length === 4 ? [0, 0.16, 0.26, 1][i] : i / (J.length - 1); }   // (an open boat's thwarts: from where he stands)
      if (J) {
        if (m === 'helm') position.set(_b.x, fy, _b.z);
        startPath('swim', { pts: J, P: null }, 'dive', { wOff: -0.95 });
        player.say('Over the side. Swim back to the boat and press E to climb aboard.', t);
        return;
      }
    }
    const tx = _b.x + Math.cos(h) * 2.2 * side, tz = _b.z - Math.sin(h) * 2.2 * side;
    st.yaw = player.facing = h + Math.PI / 2 * side; ch.root.rotation.y = st.yaw;
    startTransit('swim', tx, ocean.heightAt(tx, tz, t) - 0.95, tz, m === 'helm' ? 0.85 : 0.7, 1.0, 'dive');   // (the feet end 0.95 m down: the hips arrive at the surface)
    player.say('Over the side. Swim back to the boat and press E to climb aboard.', t);
  }
  // crew.js: hop (from land) or climb (from the water) aboard, to the spot (lx, lz) in boat space, ly above the boat's origin.
  function board(toMode, lx, lz, ly = boat.helmY ?? 0.8) {
    if (st.transit) return;
    st.boardAt.x = lx; st.boardAt.y = ly; st.boardAt.z = lz;
    if (boardPath(toMode, lx, ly, lz)) return;   // up her ladder (ladders.js)
    boatLocal(lx, lz, _b);
    const d = Math.hypot(_b.x - position.x, _b.z - position.z), wet = player.mode !== 'walk';
    startTransit(toMode, _b.x, boat.position.y + ly, _b.z, wet ? 1.05 + d * 0.08 : 0.6, wet ? 0 : 0.7, wet ? 'climb' : 'hop');
    if (wet) ring(position.x, position.z, player._t, 0.3, 1.3, 0.8);
  }

  // shipsboat.js: the boat under you has just become another one. From where the body stood (from) into her boat alongside:
  // a jump over the ship's rail, down to its thwart. It was a cut from one to the other.
  // ...and back: sitting in the small boat while the ship hoists it (ride(out) puts where he sits in out, false when she is up), then a step
  // out on to her deck beside it (to: { x, y, z } in boat space).
  player.rideUp = (ride, to) => {
    const r = { x: 0, y: 0, z: 0, yaw: 0 }; ride(r); setMode('walk', { keepMove: true, y: r.y }); position.set(r.x, r.y, r.z); st.yaw = player.facing = r.yaw;
    st.boardAt.x = to.x; st.boardAt.y = to.y; st.boardAt.z = to.z; boatLocal(to.x, to.z, _b);
    startTransit('crew', _b.x, boat.position.y + to.y, _b.z, 1, 0.45, 'hop'); Object.assign(st.transit, { ride, rideAt: r, fromSeat: true, pu: 0 });
  };
  player.changeBoat = (from, yaw) => {
    const f = { x: from.x, y: from.y, z: from.z }; setMode('walk', { keepMove: true, y: f.y }); position.set(f.x, f.y, f.z); st.yaw = player.facing = yaw;
    seatWorld(_b); return startTransit('helm', _b.x, boat.position.y + (boat.helmY ?? 0.8), _b.z, 1.2, 1.6, 'hop');
  };

  function refreshNear() {
    const N = player.near, m = player.mode, plan = ensureBoarding(boat);
    N.dock = false; N.use = null; N.ladderDown = null; N.ladderUp = null;
    if (m === 'helm' || m === 'crew') {
      N.boat = false;
      const land = findLanding(_land);
      N.shore = land && Math.abs(boat.speed) < 1.5; N.shoreFast = land && !N.shore;
      if (plan && m === 'crew' && !N.shore && !player.indoors) {   // by a ladder's head on deck: down it
        toBoat(position.x, position.y, position.z, _pa);
        const H = nearestHead(plan, _pa.x, _pa.z); if (H && H.d < 1.1 && Math.abs(_pa.y - H.P.head[1]) < 0.6) N.ladderDown = H;
      }
      // On wide decks E is a contextual action. Space remains an explicit dive.
      N.railJump = true;
      if (m === 'crew' && plan?.points[0]?.landOnDeck && !N.shore) {
        N.railJump = !N.ladderDown && !player.indoors && (Math.abs(_pa.x) >= plan.deck.w(_pa.z) - 0.65 || onSwimDeck(plan, _pa.z));   // (from her boarding platform too)
      }
      player.prompt = N.shore ? 'E step ashore' : N.ladderDown ? 'E climb down the ladder' : N.railJump ? 'E jump overboard' : '';
      if (player.onNear) player.onNear();
      return;
    }
    N.shore = N.shoreFast = false;
    N.boat = boatDist(position.x, position.z) < (boat.boardReach ?? 3.5) && position.y > SEA.y - 1.6 && m !== 'dive' && !(m === 'walk' && position.y > SEA.y + 2.6);
    if (plan && m === 'walk' && (!N.boat || plan.kind === 'pilot') && position.y > SEA.y - 1.6 && position.y < SEA.y + 2.6) {   // on foot beside a beamy ship: how far off her side he stands, not off her middle
      toBoat(position.x, position.y, position.z, _pa); const PR = plan.prof;
      if (_pa.z > PR.zAft && _pa.z < PR.zFwd && Math.abs(_pa.x) - PR.at(PR.side, _pa.z, 0.4) < 1.6) {
        const q = quayStep(plan, _pa, plan.helm); if (q) N.boat = true;
        else for (const P of plan.points) if (P.kind === 'pilot' && P.side * _pa.x > 0 && Math.abs(P.line[0][2] - _pa.z) < 1.5 * BOARD.REACH) { N.boat = true; N.ladderUp = P; }   // (a ship's high side: up her ladder, onto her deck)
      }
    }
    if (plan && m === 'swim') {   // her ladder (or her low gunwale) within a short swim: the prompt, and the hint over the ladder
      toBoat(position.x, position.y, position.z, _pa);
      const n = nearestPoint(plan, _pa.x, _pa.z);
      // (a short swim to it: along a big ship's side only near her ladders, so you swim to them; no way aboard planned: as before)
      if (n) { N.boat = n.len <= BOARD.REACH && position.y > SEA.y - 1.6; N.ladderUp = N.boat ? n.P : null; }
    }
    if (m === 'swim' && decks().length) N.dock = nearestDeck(position.x, position.z, 0.5, _d) < 2.4;   // within about 1.9 m of any deck edge
    N.dockAt = null;
    if (m === 'swim' && !N.dock && !N.boat && findWalkEdge(_wEdge)) { N.dock = true; N.dockAt = _wEdge; }   // a pier, jetty or quay on any island (world.walkHeight)
    if (!N.boat && !N.dock && m !== 'dive' && state?.nearestInteractable) N.use = state.nearestInteractable(position.x, position.z) ?? null;
    player.prompt = N.boat ? 'E board the boat' : N.dock ? 'E climb onto the dock' : N.use ? (N.use.label ?? 'E use') : '';
    if (player.onNear) player.onNear();
  }

  // ---------------- spear ----------------
  // The kit (spear.js, agent Y) holds the gear numbers and everything around the throw; this section is the state machine.
  const kit = createSpearKit({ scene, state, life, world, ocean, camera, player, bubbles, spear });
  player.spearKit = kit;
  // The origin moved (origin.js, Phase 11): the body and everything it keeps at a place (a scripted move's ends, the spear in
  // flight, a released fish, the aim, the rings, bubbles and drops in the water), and what is drawn of them now.
  player.shift = (dx, dz) => {
    shiftXZ(dx, dz, position, spearSt.pos, spearSt.start, spearSt.prev, rel.pos, A.target, A.raw, A.lockPos, aimPt, _jab, GS.left);
    const T = st.transit; if (T) { T.fx -= dx; T.fz -= dz; T.x -= dx; T.z -= dz; if (T.px != null) { T.px -= dx; T.pz -= dz; } }
    for (const m of fishMeshes.values()) shiftInstances(m, dx, dz, 1);
    shiftObjects(dx, dz, ch.root, spear, tether, keyHint, hitFlash, aimG.children);
    ch.root.updateMatrixWorld(true);
    kit.shift?.(dx, dz);
  };
  player.offShift = onShift(player.shift, 'player');
  // The spear's public face for other modules (sharks.js): read these instead of player.debug.
  const jabFns = [], _lastHit = { speciesId: null, name: '', weight: 0, place: null, t: -99, x: 0, y: 0, z: 0 };
  const strung = { count: 0, kg: 0 };
  player.spearApi = {
    spear: spearSt,                                     // { state: 'hand'|'fly'|'hitstop'|'stop'|'fight'|'return'|'lost', pos, dir, hit, fishMesh, shot }
    get state() { return spearSt.state; },
    get isCharging() { return st.charging; }, get charge() { return st.charging ? st.charge : 0; },
    get gear() { return kit.gear.id; },                 // 'pole' | 'sling' | 'gun' | 'pneu'
    get fishOn() { return !!(spearSt.hit && spearSt.fishMesh); },
    get fighting() { return spearSt.state === 'fight'; },
    lastHit: _lastHit,                                  // the last fish hit: { speciesId, name, weight, place, t, x, y, z }
    /** The spear point in the world (in the hand, flying or stuck). */
    tipPosition(out) { return spearSt.state === 'hand' ? (isGun() ? kit.seatFor(_hand, GD, out).addScaledVector(GD, TIP) : out.copy(_hand).addScaledVector(spearDir(_v), TIP)) : out.copy(spearSt.pos).addScaledVector(spearSt.dir, TIP); },
    jabbed: false,                                      // true for the one frame a jab is made (left click, spear in hand, in the water)
    jabReach: 3.5,
    /** fn({ x, y, z, dx, dy, dz, t }) on every jab; return true if it struck something. Returns an unsubscribe function. */
    onJab(fn) { jabFns.push(fn); return () => { const i = jabFns.indexOf(fn); if (i >= 0) jabFns.splice(i, 1); }; },
    /** The jab struck something at (x, y, z): the thud, bubbles, and the draw is dropped. */
    jabHit(x, y, z) { kit.snd.thunk(30); bubbles(6, x, y, z, 0.4); hitFlash.position.set(x, y, z); hitFlash.visible = true; st.hitT = 1e-4; st.charging = false; st.wantCharge = false; st.jabT = 0.22; },
    /** Speared fish carried in the bag: they hang on the stringer at the hip and bleed. { count, kg } */
    get stringer() { strung.count = 0; strung.kg = 0; if (state) { const b = state.g.bag; for (let i = 0; i < b.length; i++) if (b[i].method === 'spear') { strung.count++; strung.kg += b[i].weight; } } return strung; },
  };
  const _jab = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, t: 0 };
  function jab(t) {   // a short thrust with the spear in the hand: every left click in the water, at most every 0.6 s
    const J = player.spearApi; J.jabbed = false;
    if (st.jabCool > 0 || !mouse.pressed || player.tool !== 'spear' || !inWaterMode() || spearSt.state !== 'hand' || kit.lost) return;
    st.jabCool = 0.6; J.jabbed = true;
    spearDir(_v); _jab.x = _hand.x + _v.x * TIP; _jab.y = _hand.y + _v.y * TIP; _jab.z = _hand.z + _v.z * TIP; _jab.dx = _v.x; _jab.dy = _v.y; _jab.dz = _v.z; _jab.t = t;
    for (let i = 0; i < jabFns.length; i++) if (jabFns[i](_jab) === true) J.jabHit(_jab.x, _jab.y, _jab.z);
  }
  function isProtected(sp) { return sp.protect ?? (sp.id === 'whaleshark' ? PROTECTED.whaleshark : PROTECTED[sp.family] ?? null); }
  function fishMeshFor(sp) {
    let m = fishMeshes.get(sp.id);
    if (!m) { m = buildSpeciesMesh(sp, 1); m.castShadow = false; m.visible = false; m.frustumCulled = false; m.userData.noAvoid = true; scene.add(m); fishMeshes.set(sp.id, m); }   // (it is on the shaft or in the hand: avoid.js must not push it off the diver or the hull)
    if (rel.mesh === m) rel.mesh = null;
    return m;
  }
  // Everything a spear can hit: sealife's fish, and the bottom animals of critters.js when index.html sets
  // player.spearTargets = critters (lobsters, flounders, octopus ...: whatever the data flags catch.spear, or protects).
  const _crit = [];
  function targetsNear(x, y, z, r) {
    const hits = life.fishNear(x, y, z, r).filter((h) => !handNetOnly(h.species)), C = player.spearTargets;   // hand-net-only aquarium fish are not spear targets
    if (C && C.spearNear) { C.spearNear(x, y, z, r, _crit); for (let i = 0; i < _crit.length; i++) hits.push(_crit[i]); }
    if (player.reefTargets) player.reefTargets(x, y, z, r, hits);   // the grunts, yellowtail and parrotfish of the reef (reef-life.js)
    return hits;
  }
  const inWaterMode = () => player.mode === 'swim' || player.mode === 'dive';
  // How far the tip reaches at full charge: the upgrade stat underwater, a little less thrown from the surface or the shore.
  function fullRange() { return stat('spearRange', 8) * (player.mode === 'dive' ? 1 : player.mode === 'swim' ? 0.85 : 0.9); }
  const reachAt = (charge) => A.full * (0.5 + 0.5 * kit.power(charge));       // kit.power: the draw, or the bands loaded on a gun
  const speedAt = (charge) => SPEAR_V * stat('spearSpeed', 1) * kit.shaftSpeed * (0.65 + 0.35 * kit.power(charge));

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
        plane.constant = -SEA.y;
        if (ray.ray.intersectPlane(plane, A.raw)) {
          const g = world.groundAt(A.raw.x, A.raw.z);
          plane.constant = -clamp(g + 0.3, -3.5, SEA.y - 0.4);
          ray.ray.intersectPlane(plane, A.raw);
        } else haveRay = false;
      }
    }
    if (!haveRay) A.raw.set(position.x + Math.sin(st.yaw) * 6, dive ? position.y : SEA.y - 1, position.z + Math.cos(st.yaw) * 6);
    _u.copy(A.raw).sub(_hand); const rawLen = _u.length(); if (rawLen > 1e-3) _u.divideScalar(rawLen); else _u.set(Math.sin(st.yaw), 0, Math.cos(st.yaw));

    // aim assist: look for a fish a few times a second, and keep following the one we have
    const AA = player.aimAssist, aRay = AA ? AA.ray : ASSIST_RAY, aCone = AA ? AA.cone : ASSIST_CONE;   // assist.js: the aim assist helper widens the lock
    A.searchT -= dt;
    if (A.searchT <= 0) {
      A.searchT = 0.08;
      const hits = targetsNear(_hand.x, _hand.y, _hand.z, A.full + 0.5);
      let best = null, bs = 1e9;
      const n = hits.length;   // (all of them: they are not in order, and a lobster or a snapper came after 80 small fry)
      for (let i = 0; i < n; i++) {
        const h = hits[i];
        if (h.y > SEA.y - 0.1 || isProtected(h.species)) continue;
        _v.set(h.x - _hand.x, h.y - _hand.y, h.z - _hand.z);
        const dist = _v.length(); if (dist < 0.6) continue;
        const ang = Math.acos(clamp(_v.dot(_u) / dist, -1, 1));
        const dRay = haveRay ? Math.sqrt(ray.ray.distanceSqToPoint(_w.set(h.x, h.y, h.z))) : 1e9;
        if (!(dRay < aRay + h.radius || ang < aCone)) continue;
        if (!dive && _v.y / dist > -0.08) continue;                      // from above the water you can only throw downward
        let score = Math.min(dRay, ang * dist) + dist * 0.02;
        if (A.lock && h.pop === A.lock.pop && h.index === A.lock.index) score *= 0.7;   // sticky: no flicker between neighbours
        if (score < bs) { bs = score; best = h; }
      }
      A.lock = best;
      // where the fish is drawn against its script's pose (avoid.js moves it off rocks and hulls): the lock follows the drawn fish
      if (best) { const k = best.index * 3, P = best.pop.p; A.lockOff.set(best.x - P[k], best.y - P[k + 1], best.z - P[k + 2]); if (A.lockOff.lengthSq() > 9) A.lockOff.set(0, 0, 0); }
    }
    let locked = false;
    if (A.lock) {
      const L = A.lock, k = L.index * 3, P = L.pop.p, V = L.pop.v;
      if (L.pop.gone[L.index] > 0) A.lock = null;
      else {
        A.lockPos.set(P[k], P[k + 1], P[k + 2]).add(A.lockOff);
        A.lockDist = A.lockPos.distanceTo(_hand);
        const tof = Math.max(0, A.lockDist - TIP) / (speedAt(st.charge) * 0.9);
        A.target.set(A.lockPos.x + V[k] * tof, A.lockPos.y + V[k + 1] * tof, A.lockPos.z + V[k + 2] * tof);
        locked = true;
        // the lock finds the fish and the lead; where along it the point goes is where the crosshair is held. A hand that is only near
        // the fish gets the middle of the body.
        const dl = haveRay ? ray.ray.direction : _u, ox = haveRay ? ray.ray.origin : _hand;
        A.at = aimAlong(L, ox, dl, AA ? 0.5 : 1); A.target.add(_aimOff);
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

  // Where along a locked fish the crosshair is held: fills _aimOff (m, from its middle) and returns it as -1 tail .. 1 head.
  const _aimOff = new THREE.Vector3(), _aimP = new THREE.Vector3();
  function aimAlong(L, o, d, share) {
    const sp = L.pop.sp ?? L.species, k = L.index, yaw = L.pop.yaw ? L.pop.yaw[k] : Math.atan2(L.vx || 0, L.vz || 0), hx = Math.sin(yaw), hz = Math.cos(yaw), half = 0.5 * Math.max(0.1, L.length * (sp.show ?? 1));
    _aimOff.set(0, 0, 0);
    const wx = A.lockPos.x - o.x, wy = A.lockPos.y - o.y, wz = A.lockPos.z - o.z, b = hx * d.x + hz * d.z, den = 1 - b * b, wd = wx * d.x + wy * d.y + wz * d.z, wh = wx * hx + wz * hz;
    if (den < 0.02) return 0;   // looking along it: there is no along
    const s = (b * wd - wh) / den, sc = clamp(s, -half, half), u = Math.max(0, wd + b * sc);   // metres along its axis nearest the crosshair's line
    const mx = o.x + d.x * u - (A.lockPos.x + hx * sc), my = o.y + d.y * u - A.lockPos.y, mz = o.z + d.z * u - (A.lockPos.z + hz * sc), miss = Math.hypot(mx, my, mz), hh = sp.body && sp.body.depth ? Math.max(...sp.body.depth) * half * kit.outline(sp, sc / half) : L.radius * 0.7;
    const w = share * (1 - clamp((miss - 0.8 * hh) / (0.2 * hh + 0.04), 0, 1)); if (w <= 0) return 0;   // (hh: the body's half depth just there. Off the drawn fish, the shot goes to the middle)
    _aimOff.set(hx * sc * w, clamp(my, -0.6 * hh, 0.6 * hh) * w, hz * sc * w);
    return sc * w / half;
  }
  // Length of the straight path before it meets the seabed or the beach.
  const _aimO = new THREE.Vector3();   // where the aim helpers start: the hand, or a gun's shaft in its track
  function clipToGround(maxLen) {
    for (let i = 1; i <= 10; i++) {
      const d = maxLen * i / 10; _w.copy(_aimO).addScaledVector(A.dir, d);
      if (_w.y < world.groundAt(_w.x, _w.z) + 0.05) return Math.max(TIP, d - maxLen / 20);
    }
    return maxLen;
  }
  function updateAimVisual(t) {
    const show = st.charging && player.tool === 'spear';
    aimG.visible = show;
    if (!show) return;
    const c = st.charge, full = c >= 1;
    if (isGun()) kit.seatFor(_hand, A.dir, _aimO); else _aimO.copy(_hand);
    const reach = clipToGround(A.reach), maxReach = clipToGround(A.full);
    _q.setFromUnitVectors(Z, A.dir);
    const pulse = full ? 1 + 0.25 * Math.sin(t * 16) : 1, w = lerp(0.03, 0.06, c) * pulse;
    _w.copy(_aimO).addScaledVector(A.dir, TIP);
    aimLine.position.copy(_w); aimLine.quaternion.copy(_q); aimLine.scale.set(w, w, Math.max(0.01, reach - TIP));
    aimMax.position.copy(_w); aimMax.quaternion.copy(_q); aimMax.scale.set(0.018, 0.018, Math.max(0.01, maxReach - TIP));
    aimMat.opacity = lerp(0.45, 0.9, c); aimMat.color.set(full ? '#fff3c4' : '#ffd27a');
    _w.copy(_aimO).addScaledVector(A.dir, reach);
    aimEnd.position.copy(_w); aimEnd.quaternion.copy(camera.quaternion); aimEnd.scale.setScalar(lerp(1.5, 1, c) * pulse);
    const g = world.groundAt(_w.x, _w.z), drop = _w.y - g;
    aimDrop.visible = aimFoot.visible = drop > 0.4 && _w.y < SEA.y + 0.2;
    if (aimDrop.visible) { aimDrop.position.copy(_w); aimDrop.scale.set(1, drop, 1); aimFoot.position.set(_w.x, g + 0.06, _w.z); }
    lockRing.visible = A.locked;
    if (A.locked) {
      lockRing.position.copy(A.lockPos).add(_aimOff); lockRing.quaternion.copy(camera.quaternion);
      const r = Math.max(0.42, A.lock.radius + 0.25);
      lockRing.scale.setScalar(A.inReach ? r * (1 + 0.06 * Math.sin(t * 12)) : r * 1.25);
      // the ring tells the shot: green for a clean one (side on behind the gills, the head, or from above), orange for a tail shot
      const pl = A.inReach ? kit.preview(A.lock, A.dir, _aimP.set(A.lock.x, A.lock.y, A.lock.z).add(_aimOff)) : null;
      lockMat.color.set(!A.inReach ? '#ffffff' : pl === 'tail' ? '#ff9a5a' : pl === 'body' ? '#ffd27a' : '#b9ffb0'); lockMat.opacity = A.inReach ? 0.95 : 0.5;
      aimLead.visible = A.inReach;   // a dot where the point will arrive (the fish swims into it)
      if (A.inReach) { aimLead.position.copy(A.target); aimLead.scale.setScalar(0.06 + 0.012 * A.lockDist); }
    } else aimLead.visible = false;
  }

  function throwSpear(t) {
    const S = spearSt;
    S.state = 'fly'; S.t = 0; S.d = 0; S.hit = null;
    S.dir.copy(A.dir); S.start.copy(_hand); S.pos.copy(_hand);
    if (isGun()) kit.seatFor(_hand, A.dir, S.pos);   // a gun: the shaft leaves the track along the barrel
    S.range = Math.max(0.5, A.reach - TIP); S.v0 = speedAt(st.charge);
    S.lock = A.locked ? A.lock.pop : null; S.lockIndex = A.locked ? A.lock.index : -1;
    S.inWater = S.pos.y < SEA.y; S.charge = st.charge; S.shot = null; S.trail = 0;
    kit.onThrow(S, A.locked ? A.lock : null, A.lockDist, t);
    st.throwT = 0.3; st.charging = false; st.charge = 0; A.lock = null; A.searchT = 0;
    if (isGun()) { st.throwT = 0; st.recoilT = 1; st.postT = 0.45; fireDir.copy(S.dir); GD.copy(S.dir); }   // a trigger pull: no throw, a kick
  }
  const isGun = () => kit.gear.mode === 'gun';
  // How the spear or the gun is carried is drawn by spearhold.js. Every shot, jab and haul is still worked out from the hand as
  // character.js poses it for the aim (shotHand), so nothing about the look moves a shot. What is drawn on its way out of the hand
  // or back into it is eased over to the hand that is seen (drawnOff).
  const HO = anim.hold, HL = AS.hold = { on: false, gear: 0, aim: false, dir: new THREE.Vector3(0, 0, 1), snap: false, recoil: 0, load: -1, work: null, out: null, haul: false, tight: 0, deck: false, away: false, slide: 0, back: 0, floor: null, sea: null };
  const _grip = new THREE.Vector3(), _gdir = new THREE.Vector3(0, 0, 1), _gq = new THREE.Quaternion(), _off = new THREE.Vector3(), _so = new THREE.Vector3();
  function shotHand(out) { ch.root.updateWorldMatrix(true, false); anim.rig.chest.updateWorldMatrix(true, false); return anim.rig.chest.localToWorld(out.copy(HO.shot)); }
  const holdFloor = (x, z) => (player.mode === 'crew' ? position.y : player.mode === 'walk' ? Math.max(world.groundAt(x, z), Math.min(position.y, groundUnder(x, z))) : world.groundAt(x, z));
  function setHold() {   // before the pose, once a frame
    const S = spearSt, gun = isGun(), up = st.charging || (gun ? st.postT > 0 && S.state !== 'hand' && S.state !== 'return' : st.throwT > 0);
    HL.on = player.tool === 'spear' && player.mode !== 'helm' && !player.indoors && !satDown() && !kit.lost;
    HL.gear = kit.gear.id === 'pneu' ? 3 : gun ? 2 : kit.gear.id === 'sling' ? 1 : 0;
    HL.aim = up; if (up) HL.dir.copy(gun ? GD : st.charging ? A.dir : S.dir); HL.snap = st.postT > 0; HL.recoil = st.recoilT;
    HL.load = up || S.state !== 'hand' ? -1 : kit.loadPhase; HL.work = HL.load >= 0 && kit.loadHandOn ? kit.work : null;
    const out = S.state !== 'hand' && S.state !== 'lost'; HL.out = out && !up ? _so.copy(S.pos).addScaledVector(S.dir, -0.6) : null; HL.show = catchShow.on; HL.haul = out && !up && (S.state === 'return' || S.state === 'fight');
    HL.slide = gun ? (S.state === 'hand' ? 0.45 * Math.min(1, st.reloadT / Math.max(0.05, kit.gear.reload)) : 0.45) + (HL.gear === 3 && kit.bands < 1 ? 0.5 : 0) : 0;
    HL.back = !gun && S.state === 'hand' ? 0.25 * Math.min(1, st.reloadT / RELOAD) : 0;
    HL.tight = player.mode === 'crew' ? player.tight || 0 : st.close || 0; HL.room = player.mode === 'walk'; HL.deck = player.mode === 'crew'; HL.away = back.w > 0 && !!st.transit;
    HL.floor = holdFloor; HL.sea = SEA.y;
  }
  /** What is seen in the hand: _grip, _gq, _gdir. While the hold is easing in or out (a throw on land, the back) it lies between the two hands. */
  function seenHand() {
    const k = smooth(HO.w); spearDir(_gdir);
    if (k <= 0.001) { _grip.copy(_hand); _gq.setFromUnitVectors(Z, _gdir); return false; }
    anim.rig.chest.localToWorld(_grip.copy(HO.gripC)); _gdir.lerp(HO.dir, k).normalize(); if (k > 0.999) { _gdir.copy(HO.dir); _gq.copy(HO.quat); } else _gq.setFromUnitVectors(Z, _gdir).slerp(HO.quat, k);
    return true;
  }
  const _back = new THREE.Vector3(), _s1 = new THREE.Vector3(), _s2 = new THREE.Vector3();
  function drawnOff(S) {   // how far what is on its way is drawn from where it is reckoned to be: all of it at the hand, nothing 1.6 m out
    if (isGun()) { kit.seatFor(_hand, GD, _s1, 0.45); kit.seatIn(_grip, _gq, _s2, 0.45); } else { _s1.copy(_hand); _s2.copy(_grip); }
    return _off.copy(_s2).sub(_s1).multiplyScalar(1 - smooth(clamp((S.pos.distanceTo(_s1) - 0.05) / 1.6, 0, 1)));
  }
  // where the gun points, once a frame before the pose: along the aim while it is up, at the shaft while it is out
  // (the line runs to it), along the body in the water, and forward and a little down in one hand on land
  function updateGunDir(dt) {
    const S = spearSt, water = inWaterMode(); player.gunCarried = isGun();
    if (st.recoilT > 0) st.recoilT = Math.max(0, st.recoilT - dt / 0.22);
    if (st.postT > 0) st.postT = Math.max(0, st.postT - dt);
    if (st.charging) { GD.copy(A.dir); return; }
    if (st.postT > 0) { GD.copy(fireDir); return; }
    if (S.state !== 'hand' && S.state !== 'lost') {
      _gw.copy(S.pos).sub(_hand); const d = _gw.length();
      if (d > 0.3) { _gw.divideScalar(d); if (!water) _gw.y = clamp(_gw.y, -0.6, 0.15); } else carryDir(_gw, -0.3);
    } else if (kit.loadPhase >= 0 && player.tool === 'spear') carryDir(_gw, water ? 0 : -0.22);   // butt to the belly, muzzle out
    else carryDir(_gw, -0.36 + (player.mode === 'crew' ? 2.6 * (player.tight || 0) : 0));   // (muzzle up beside a cabin or a fitting: crew.js)
    _gw.normalize();
    GD.lerp(_gw, damp(10, dt)); if (GD.lengthSq() < 1e-6) GD.copy(_gw); GD.normalize();
  }
  // carried: in the water along the body (pitched with it under water), on land forward with a slope of landDy
  function carryDir(out, landDy) {
    const water = inWaterMode();
    const dy = water ? (player.mode === 'dive' ? -Math.sin(cur.pitch - Math.PI / 2) : 0) : landDy;
    return out.set(Math.sin(st.yaw), dy, Math.cos(st.yaw)).normalize();
  }

  // distance from point p to segment a-b
  function segDist(px, py, pz, a, b) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, l2 = abx * abx + aby * aby + abz * abz;
    let u = l2 > 1e-9 ? ((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / l2 : 0; u = clamp(u, 0, 1);
    return Math.hypot(px - a.x - abx * u, py - a.y - aby * u, pz - a.z - abz * u);
  }

  function landCatch(t) {
    const S = spearSt, h = S.hit, fm = S.fishMesh;
    const wasBest = state ? (state.g.stats.best[h.species.id] ?? 0) : null;
    _w.copy(S.pos).addScaledVector(S.dir, TIP - 0.3); catchShow.from(_w.x, _w.y, _w.z, { by: 'spear' });   // (off the point and into the free hand: catchshow.js holds it up, and lets it go or bags it, when its size has been read)
    const where = log.add({ speciesId: h.species.id, name: h.species.name, length: h.length, weight: h.weight, method: 'spear' });
    if (where === null) {   // no room: the fish is let go and swims off
      if (_hand.y < SEA.y - 0.2) bubbles(5, _hand.x, _hand.y, _hand.z, 0.3);
      player.say(`No room for it, so the ${String(h.species.name).toLowerCase()} swims free.`, t);
    }
    fm.visible = false;
    kit.onLand(h, where, t, wasBest);
    S.hit = null; S.fishMesh = null;
  }
  // the fish comes off the point and swims away (a bad hold, or it tore free in a fight)
  function tearFree(t, inFight) {
    const S = spearSt, h = S.hit, fm = S.fishMesh;
    if (!h || !fm) return;
    _w.copy(S.pos).addScaledVector(S.dir, TIP - 0.3);
    rel.mesh = fm; rel.t = 0; rel.scale = S.fishScale; rel.pos.copy(_w);
    rel.dir.set(-S.dir.z + S.dir.x * 0.5, -0.2, S.dir.x + S.dir.z * 0.5).normalize();
    if (_w.y < SEA.y - 0.2) bubbles(8, _w.x, _w.y, _w.z, 0.3);
    kit.onTear(S, h, t, inFight);
    S.hit = null; S.fishMesh = null;
  }

  // where the spear in the hand points: along the aim while drawing, else carried (see below)
  const satDown = () => (player.lie || (player.mode === 'crew' && player.benchSeat > 0)) && !st.charging && !st.transit && spearSt.state === 'hand';   // on the catamaran's bench, or lying down: the spear is laid by
  function spearDir(out) {
    if (isGun()) return out.copy(GD);
    if (st.charging) return out.copy(A.dir);
    // carried: in water it points along the body; on land it is held at the hip, point up and forward
    const water = inWaterMode();
    let dy;
    if (st.throwT > 0) dy = water ? 0 : -0.05;
    else dy = water ? (player.mode === 'dive' ? -Math.sin(cur.pitch - Math.PI / 2) : 0) : 0.9 + 7 * (player.mode === 'crew' ? player.tight || 0 : 0) ** 2;   // (tight: close to a cabin side, a mast or a fitting the shaft is held upright, clear of it: crew.js)
    return out.set(Math.sin(st.yaw), dy, Math.cos(st.yaw)).normalize();
  }
  // Up or down a ladder, or in over a gunwale, both hands are busy: what was in the hand goes on the back, aslant, and comes
  // back to it at the end (it used to vanish and reappear). back.w: 0 in the hand, 1 on the back; the rod too (fishing.js).
  const back = player.back = { w: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 1, 0) };
  function sling(dt) {
    const T = st.transit, on = T && (T.kind === 'ladder' || T.kind === 'climb') && player.mode !== 'helm';
    back.w = clamp(back.w + (on ? dt : -dt) / 0.45, 0, 1); if (!back.w) return;
    const c = anim.rig.chest; c.updateWorldMatrix(true, false);
    back.pos.set(-0.06, 0.02, -0.2).applyMatrix4(c.matrixWorld); back.dir.set(0.34, 0.94, -0.06).transformDirection(c.matrixWorld);
  }
  function updateSpear(dt, t) {
    const S = spearSt;
    sling(dt);
    shotHand(_hand); seenHand();
    if (st.hitT > 0) { st.hitT += dt; if (st.hitT > 0.5) st.hitT = 0; }
    if (hitFlash.visible) {   // a quick white ring where the spear struck
      const u = st.hitT > 0 ? st.hitT / 0.28 : 1;
      if (u >= 1) hitFlash.visible = false;
      else { hitFlash.scale.setScalar(lerp(0.25, 1.3, 1 - (1 - u) * (1 - u))); hitMat.opacity = 0.95 * (1 - u); hitFlash.quaternion.copy(camera.quaternion); }
    }
    if (S.state === 'lost') {   // ripped away by a big fish: it lies on the seabed until you swim to it (spear.js)
      tether.visible = false; spear.visible = true; kit.placeGun(_grip, _gdir, player.tool === 'spear' && player.mode !== 'helm' && !player.indoors, 0, 0, false, _gq);
      if (kit.lostUpdate(S, _hand, t) && inWaterMode()) { S.state = 'hand'; kit.onRecover(t, false); return updateSpear(0, t); }
      spear.position.copy(S.pos); _v.set(S.dir.x, 0, S.dir.z); if (_v.lengthSq() < 1e-4) _v.set(0, 0, 1); spear.quaternion.setFromUnitVectors(Z, _v.normalize());
      return;
    }
    if (S.state === 'hand') {
      player.aiming = st.charging; spear.visible = !satDown() && player.tool === 'spear' && player.mode !== 'helm' && !player.indoors && !(st.transit && st.transit.kind !== 'hop' && !back.w);   // not in a dive or a tumble
      tether.visible = false;
      if (back.w > 0 && spear.visible) {
        const k = smooth(back.w), c = anim.rig.chest, gun = isGun(), o = 0.46 * Math.sin(Math.PI * k);   // (round the shoulder, not through it)
        _back.set(gun ? -0.2 : -0.14, gun ? -0.34 : -0.12, -0.25 - 0.2 * (anim.rig.hatHang || 0)); c.localToWorld(_back); _grip.lerp(_back, k); _back.set(-1, 0.2, -1).transformDirection(c.matrixWorld); _grip.addScaledVector(_back, o); back.dir.set(0.52, 0.85, -0.03).transformDirection(c.matrixWorld); _v.copy(_gdir).lerp(back.dir, k).normalize();
        kit.placeGun(_grip, _v, true, 0, 0, true); if (!isGun()) { spear.position.copy(_grip); spear.quaternion.setFromUnitVectors(Z, _v); }
        return;
      }
      if (isGun()) {   // the shaft lies home in the gun (sliding the last bit in after the reel-in)
        kit.placeGun(_grip, _gdir, spear.visible, st.recoilT, 0.45 * Math.min(1, st.reloadT / Math.max(0.05, kit.gear.reload)), true, _gq);
        return;
      }
      kit.placeGun(_grip, _gdir, spear.visible, 0, 0, false, _gq);
      if (!spear.visible) return;
      _v.copy(_gdir);
      spear.position.copy(_grip);
      if (st.charging) spear.position.addScaledVector(_v, -0.4 * st.charge + (st.charge >= 1 ? Math.sin(t * 40) * 0.012 : 0));   // drawn back, trembling at full
      if (st.reloadT > 0) spear.position.addScaledVector(_v, -0.25 * Math.min(1, st.reloadT / RELOAD));
      if (st.jabT > 0) spear.position.addScaledVector(_v, 0.45 * Math.sin(Math.PI * st.jabT / 0.22));   // the thrust of a jab that struck
      spear.quaternion.setFromUnitVectors(Z, _v);
      return;
    }
    spear.visible = true; tether.visible = true;
    kit.placeGun(_grip, _gdir, player.tool === 'spear' && !player.indoors, st.recoilT, 0, false, _gq);
    if (S.state === 'fly') {
      S.t += dt; S.prev.copy(S.pos);
      const u = clamp(S.d / S.range, 0, 1);
      const v = Math.max(2.5, S.v0 * (1 - 0.8 * u * u));           // straight and fast, easing off at the end of its reach
      const stepLen = Math.min(v * dt, S.range - S.d);
      S.pos.addScaledVector(S.dir, stepLen); S.d += stepLen;
      const inWater = S.pos.y + S.dir.y * TIP < ocean.heightAt(S.pos.x, S.pos.z, t) - 0.05;
      if (inWater && !S.inWater) { S.inWater = true; _w.copy(S.pos).addScaledVector(S.dir, TIP); ring(_w.x, _w.z, t, 0.15, 0.9, 0.6); bubbles(4, _w.x, -0.2, _w.z, 0.2); }
      if (inWater && S.d - S.trail > 0.9) { S.trail = S.d; _w.copy(S.pos).addScaledVector(S.dir, 0.2); bubbles(1, _w.x, _w.y, _w.z, 0.06, 0.5); }   // a thread of bubbles behind the shaft
      // rock in the way (a coral head, the reef's ledges): the shaft stops at its face, and nothing behind it can be hit
      let rockU = -1;
      if (inWater) {
        _w.copy(S.prev).addScaledVector(S.dir, TIP); _v.copy(S.pos).addScaledVector(S.dir, TIP);
        rockU = kit.rockEntry(_w.x, _w.y, _w.z, _v.x, _v.y, _v.z);
        if (rockU >= 0) S.pos.lerpVectors(S.prev, S.pos, Math.max(0, rockU - 0.02));   // the tip sits at the rock
      }
      if (inWater) {   // hits along this frame's path of the tip
        _w.copy(S.pos).addScaledVector(S.dir, TIP); _v.copy(S.prev).addScaledVector(S.dir, TIP - 0.5);
        const seg = _w.distanceTo(_v);
        const mx = (_w.x + _v.x) * 0.5, my = (_w.y + _v.y) * 0.5, mz = (_w.z + _v.z) * 0.5;
        const hits = targetsNear(mx, my, mz, seg * 0.5 + 2.5);
        for (let i = 0; i < hits.length; i++) {
          const h = hits[i], aimed = h.pop === S.lock && h.index === S.lockIndex;
          if (!kit.touches(h, _v, _w, kit.grace(h, aimed) + (aimed && player.aimAssist ? player.aimAssist.pad : 0))) continue;   // the fish as it is drawn (spear.js); a little more with the helper (assist.js)
          S.off = kit.offCentre; S.way = v / S.v0;
          const msg = isProtected(h.species);
          if (msg) { life.scare(h.x, h.y, h.z, 8, 4); player.say(msg, t); S.state = 'stop'; S.t = 0; break; }
          S.shot = kit.onHit(S, h, t);   // where the point went in, and whether it holds (spear.js)
          _lastHit.speciesId = h.species.id; _lastHit.name = h.species.name; _lastHit.weight = h.weight; _lastHit.place = S.shot.place; _lastHit.t = t; _lastHit.x = h.x; _lastHit.y = h.y; _lastHit.z = h.z;
          S.hit = h; if (h.take) h.take(); else life.take(h, 60);   // (a critters.js animal removes itself)
          const fm = fishMeshFor(h.species); fm.visible = true;
          S.fishMesh = fm; S.fishScale = h.pop.scale[h.index];
          S.pos.set(h.x, h.y, h.z).addScaledVector(S.dir, -TIP + 0.25);   // the fish sits on the point
          S.shove = 0.32 * v * (S.power ?? 1) / (1.2 + 0.5 * h.weight);   // the shaft's weight carries it back: a small fish a long way, a big one hardly
          S.state = 'hitstop'; S.t = 0; st.hitT = 1e-4; rumble('hit', 0.6 + 0.4 * clamp(h.weight / 10, 0, 1));
          bubbles(16, h.x, h.y, h.z, 0.35 + h.radius);
          hitFlash.position.set(h.x, h.y, h.z); hitFlash.visible = true;
          life.scare(h.x, h.y, h.z, 7, 4);
          break;
        }
      }
      if (S.state === 'fly') {
        _w.copy(S.pos).addScaledVector(S.dir, TIP);
        const stuck = rockU >= 0 || _w.y < world.groundAt(_w.x, _w.z) + 0.03;
        if (stuck || S.d >= S.range - 1e-4 || S.t > 3) {
          S.state = 'stop'; S.t = 0; S.stuck = stuck;
          // a miss: a puff at the point, and every fish nearby darts away
          if (_w.y < SEA.y - 0.1) bubbles(stuck ? 6 : 3, _w.x, _w.y, _w.z, 0.2);
          life.scare(_w.x, _w.y, _w.z, 6.5, 4.5); kit.onMiss(S, stuck, _w.x, _w.y, _w.z, t);
          _v.copy(S.start).lerp(_w, 0.5); life.scare(_v.x, _v.y, _v.z, 4, 2.5);
        }
      }
    } else if (S.state === 'hitstop') {
      S.t += dt;
      if (S.t >= HIT_STOP * (S.hit && S.hit.weight > 6 ? 1.5 : 1)) { S.state = S.hit && S.shot && S.shot.fight ? 'fight' : 'stop'; S.t = 0; S.stuck = false; }
    } else if (S.state === 'fight') {   // a big fish runs with the line (spear.js moves it, tows us, runs the float)
      S.t += dt;
      const r = S.hit ? kit.fight(dt, t, S, _hand, velocity) : 'land';   // (a shark may have taken it: sharks.js clears S.hit)
      if (r === 'tear') tearFree(t, true);
      if (r === 'lost') { tearFree(t, true); S.state = 'lost'; kit.onLost(S, t); return updateSpear(0, t); }
      if (r !== 'fight') { S.state = 'return'; S.t = 0; }
    } else if (S.state === 'stop') {
      S.t += dt;
      if (S.hit && S.shove > 0.05) { S.pos.addScaledVector(S.dir, S.shove * dt); S.shove *= Math.exp(-7 * dt); }
      if (S.hit && S.shot && !S.shot.hold && S.t > 0.3) tearFree(t, false);   // a bad hold: it thrashes off the point
      if (S.t > (S.hit ? 0.42 : S.stuck ? 0.4 : 0.22)) { S.state = 'return'; S.t = 0; }
    } else if (S.state === 'return') {
      S.t += dt;
      const gunOn = isGun();   // a gun reels the shaft back to the muzzle, where it slides into the track (see the hand state)
      if (gunOn) kit.seatFor(_hand, GD, _w, 0.45); else _w.copy(_hand);
      _v.copy(_w).sub(S.pos); const d = _v.length();
      const step = Math.min(d, (5 + S.t * 26) * kit.haul(S) * (S.hit ? 1 + 0.8 * clamp((S.hit.weight - 1) / 7, 0, 1) * Math.sin(S.t * 8.5) : 1) * dt);   // (a heavy one comes in pull by pull)
       // hauled in hand over hand: 8 m in about 0.7 s (a gun reels; a heavy fish is slow)
      if (d > 1e-4) S.pos.addScaledVector(_v, step / d);
      if (gunOn && d < 1.6) S.dir.lerp(_gdir, Math.min(1, dt * 10)).normalize();   // lined up with the barrel for the last bit
      else if (d > 0.6) { _u.copy(_v).divideScalar(-d); S.dir.lerp(_u, Math.min(1, dt * 6)).normalize(); }   // tail first toward the hand
      if (d < (gunOn ? 0.1 : 0.35) || S.t > (S.hit ? 9 : 3)) {
        S.state = 'hand'; st.reloadT = kit.gear.reload; kit.onReturned();
        if (S.hit) landCatch(t);
        tether.visible = false;
        return updateSpear(0, t);
      }
    }
    // place spear mesh: S.pos is the grip point, spear points along dir
    drawnOff(S); spear.position.copy(S.pos).add(_off);
    if (S.state === 'stop' && S.stuck) { _v.copy(S.dir); _v.x += Math.sin(t * 38) * 0.05 * Math.exp(-S.t * 9); _v.normalize(); spear.quaternion.setFromUnitVectors(Z, _v); }   // quivers in the sand
    else spear.quaternion.setFromUnitVectors(Z, S.dir);
    // tether from hand to spear tail (a gun: the shooting line, from the muzzle)
    const gunLine = isGun() && player.tool === 'spear' && kit.debug.gun.visible, from = gunLine ? kit.muzzle : _grip;
    _w.copy(S.pos).add(_off).addScaledVector(S.dir, gunLine ? -SHAFT_TAIL : -0.7);
    _v.copy(_w).sub(from); const len = _v.length();
    tether.position.copy(from); tether.scale.set(1, 1, Math.max(0.01, len));
    if (len > 1e-3) tether.quaternion.setFromUnitVectors(Z, _v.divideScalar(len));
    if (S.hit && S.fishMesh) {   // the speared fish, crosswise on the point, thrashing hard at first then tiring
      const frozen = S.state === 'hitstop', age = frozen ? 0 : (S.state === 'stop' ? S.t : 0.42 + S.t);
      const thrash = frozen ? 0 : S.state === 'fight' ? 0.9 : S.shot && S.shot.stoned ? 0.05 : 0.2 + 0.8 * Math.exp(-age * 2.2);   // a stone shot hangs limp
      _w.copy(S.pos).add(_off).addScaledVector(S.dir, TIP - 0.3);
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
    const f = (held(k, 'forward') ? 1 : 0) - (held(k, 'back') ? 1 : 0);
    const r = (held(k, 'right') ? 1 : 0) - (held(k, 'left') ? 1 : 0);
    const a = input.camYaw ?? 0, fx = Math.sin(a), fz = Math.cos(a), rx = -fz, rz = fx;
    out.set(fx * f + rx * r, 0, fz * f + rz * r);
    const l = out.length(); if (l > 1) out.divideScalar(l);
    return out;
  }

  // Solid props from world.js: circles (palms, rocks, fire, posts) and rotated boxes (hut, crates, rowboat).
  // Both push you straight out, so you slide along them instead of sticking.
  const PR = 0.35, PROP_SLIDE = 0.6, homeObstacles = world.obstacles ?? [], homeBoxes = world.boxes ?? [];
  // The long end of a spear or gun comes upright under a roof, and where a wall, a door post or a piece of furniture is in front of it (spearhold.js).
  let closeT = 0, closeOn = false;
  function shaftClear(dt) {
    if (player.tool !== 'spear' || player.mode !== 'walk') { st.close = 0; closeT = 0; return; }
    if ((closeT -= dt) <= 0) {
      closeT = 0.1; const x = position.x, z = position.z, s = Math.sin(st.yaw), c = Math.cos(st.yaw);
      closeOn = shaftBlocked(x, position.y, z, s, c, 1.75 + (closeOn ? 0.25 : 0) + 0.45 * Math.max(0, velocity.x * s + velocity.z * c), world.boxesNear ? world.boxesNear(x, z, 2) : homeBoxes, world.obstaclesNear ? world.obstaclesNear(x, z, 2) : homeObstacles, player.solidAt);
    }
    st.close = clamp((st.close || 0) + (closeOn ? dt / 0.2 : -dt / 0.35), 0, 1);
  }
  function collideProps(p, dt = 0) {
    // every loaded island where the world can tell us (shared arrays, valid until the next call), else the home island's lists
    const obstacles = world.obstaclesNear ? world.obstaclesNear(p.x, p.z, 1.5) : homeObstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i], dx = p.x - o.x, dz = p.z - o.z, rr = o.r + PR, d2 = dx * dx + dz * dz;
      if (o.bush) {   // bushes are soft: you push through, a little slower (up to 40% at the middle), and the leaves part
        if (d2 < rr * rr) { const k = 1 - Math.sqrt(d2) / rr; p.x -= velocity.x * dt * 0.4 * k; p.z -= velocity.z * dt * 0.4 * k; world.brushBush?.(o, p.x, p.z, k); }
        continue;
      }
      if (d2 < rr * rr && d2 > 1e-8) {
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d; p.x = o.x + nx * rr; p.z = o.z + nz * rr;
        // the part of the walk into it stops (the legs show it), and a walk straight at it turns into a slide round it, to the
        // side you were already leaning to (PROP_SLIDE of the speed into it), so a small rock in the shallows is no wall
        const vn = velocity.x * nx + velocity.z * nz;
        if (vn < 0) {
          let vt = velocity.z * nx - velocity.x * nz; const want = -vn * PROP_SLIDE;
          if (Math.abs(vt) < want) vt = vt < 0 ? -want : want;
          velocity.x = -nz * vt; velocity.z = nx * vt;
        }
      }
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
    if (p.y < SEA.y - 1.4) return;
    const h = boat.heading, fx = Math.sin(h), fz = Math.cos(h), dx = p.x - boat.position.x, dz = p.z - boat.position.z;
    const H = boat.hullShape, hc = H ? H.c : 0.2;   // hullShape: a bigger hull's ellipse (shipyard.js)
    const a = dx * fx + dz * fz - hc, b = dx * fz - dz * fx, e = (a / (H ? H.a : 3.9)) ** 2 + (b / (H ? H.b : 1.45)) ** 2;
    if (e < 1 && e > 1e-6) { const s = 1 / Math.sqrt(e); const na = a * s + hc, nb = b * s; p.x = boat.position.x + fx * na + fz * nb; p.z = boat.position.z + fz * na - fx * nb; }
  }

  // ---- walking ground contact (agent G): may the walker move from where they are to (x, z)? ----
  // Going down or along is always fine. Going up: a step of up to STEP_UP (STEP_UP_WADE while standing in the water, so you
  // can wade out onto a ledge), and the ground there must not be steeper than SLOPE_MAX. The steepness is the ground's own
  // gradient SLOPE_PROBE ahead, taken over +-SLOPE_PROBE (so a single step is a step, not a slope, and walking slantwise
  // does not get you up a rock face either); it is measured on the ground, not from the body, so jumping does not walk you
  // up a cliff. GC keeps the refused gradient (updateWalk slides you along the face) and the time for the message.
  const GC = { steep: false, gx: 0, gz: 0, blockT: 0, saidAt: -1e9 };
  // A deck, pier or quay over (x, z) too low to stand under there (its underside within HEAD_ROOM of the ground) for a walker
  // below it: wading in under a jetty you stop where it gets low, instead of walking on with your head through the planks.
  const HEAD_ROOM = 1.95;
  function lowOverhead(x, z, y) {
    const g = world.groundAt(x, z);
    let top = onDeck(x, z) ? deckY : -1e9;
    if (world.walkHeight) { const w = world.walkHeight(x, z); if (w > g + 0.3 && w > top) top = w; }
    return top > y + 0.75 && top - g < HEAD_ROOM;
  }
  function canStep(x, z) {
    const y = position.y, s = surfaceAt(x, z, y), here = surfaceAt(position.x, position.z, y);
    if (lowOverhead(x, z, y) && !lowOverhead(position.x, position.z, y)) return false;
    const dx = x - position.x, dz = z - position.z, d = Math.hypot(dx, dz);
    if (s <= here + Math.min(0.02, 0.1 * d) + 0.05 * d && s <= y + 0.02 + 0.05 * d) return true;   // level, down, or already above it (the slack scales with the
    // step, so many small steps slantwise up a rock face are each judged as a climb: a fixed 2 cm a frame let you creep up one)
    if (y < SEA.y - 0.5 && s < SEA.y + 0.3 && s - y < STEP_UP_SWUM) return true;   // (however steep: a bar's edge is no cliff to somebody afloat to the waist)
    if (s - y >= (y < SEA.y + 0.15 ? STEP_UP_WADE : STEP_UP)) return false;
    if (d < 1e-6) return true;
    const px = position.x + dx / d * SLOPE_PROBE, pz = position.z + dz / d * SLOPE_PROBE, B = SLOPE_PROBE;
    const gx = (surfaceAt(px + B, pz, y) - surfaceAt(px - B, pz, y)) / (2 * B), gz = (surfaceAt(px, pz + B, y) - surfaceAt(px, pz - B, y)) / (2 * B);
    const g2 = gx * gx + gz * gz;
    if (g2 > SLOPE_MAX * SLOPE_MAX) {   // steep: refused, unless it is a built surface (a stair, a deck) or a marked path's cut steps
      const built = surfaceAt(px, pz, y) > world.groundAt(px, pz) + 0.02 || onMarkedWay(px, pz);
      if (!built || g2 > SLOPE_MAX_BUILT * SLOPE_MAX_BUILT) { GC.steep = true; GC.gx = gx; GC.gz = gz; return false; }
    }
    return true;
  }
  // standing on natural ground steeper than SLIDE_AT (jumped onto it, or loaded there): slide back down the fall line, so a rock face
  // is never a place to stand. Not on a deck or a built walk surface, and not in the water.
  function slideBack(dt) {
    const x = position.x, z = position.z, B = SLOPE_PROBE, G = world.groundAt;
    if (surfaceAt(x, z, position.y) > G(x, z) + 0.02) { st.slideV = 0; return false; }
    const gx = (G(x + B, z) - G(x - B, z)) / (2 * B), gz = (G(x, z + B) - G(x, z - B)) / (2 * B), g = Math.hypot(gx, gz);
    if (g < SLIDE_AT || onMarkedWay(x, z)) { st.slideV = Math.max(0, (st.slideV || 0) - 12 * dt); return false; }
    const want = SLIDE_V * smooth(clamp((g - SLIDE_AT) / (SLIDE_FULL - SLIDE_AT), 0, 1)) + 0.6;
    st.slideV = Math.min(want, (st.slideV || 0) + 9 * dt);
    position.x -= gx / g * st.slideV * dt; position.z -= gz / g * st.slideV * dt;
    velocity.x *= 0.5; velocity.z *= 0.5;   // pushing up the face does not hold you there
    return true;
  }
  // blocked by a rock face: keep the part of the move that runs along it (level), so you slide along the foot of a cliff
  function slideAlongFace(dt) {
    const g = Math.hypot(GC.gx, GC.gz); if (!GC.steep || g < 1e-6) return false;
    const cx = -GC.gz / g, cz = GC.gx / g, along = velocity.x * cx + velocity.z * cz;
    if (Math.abs(along) < 0.05) return false;
    const nx = position.x + cx * along * dt, nz = position.z + cz * along * dt;
    if (!canStep(nx, nz)) return false;
    position.x = nx; position.z = nz; velocity.x = cx * along; velocity.z = cz * along; return true;
  }
  // after the move: say why you stopped, if a slope stopped you for a moment while you kept pushing (once in a while)
  function groundContactNote(dt, t, pushing, moved) {
    GC.blockT = GC.steep && pushing && !moved ? GC.blockT + dt : 0;
    GC.steep = false;
    if (GC.blockT > 0.6 && t - GC.saidAt > 8) { GC.saidAt = t; player.say(TOO_STEEP, t); }
  }
  const isFast = (input) => { const k = input.keys ?? NO_KEYS; return held(k, 'sprint'); };

  const sea0 = (t) => ocean.heightAt(position.x, position.z, t);
  function updateWalk(dt, t, input, want) {
    const run = isFast(input);
    const g0 = world.groundAt(position.x, position.z);
    const deck = onDeck(position.x, position.z) && position.y > deckY - 0.3;
    // the water that is there, not the chart's: a slow swell in the shallows deepens it and drains it (a hand's breadth, eased, so no flicker)
    const lap = g0 < SEA.y + 0.1 && ocean.force ? clamp(sea0(t) - SEA.y, -0.15, 0.15) : 0; st.lapW = (st.lapW || 0) + (lap - (st.lapW || 0)) * damp(1.5, dt); st.lap = SEA.y + st.lapW;
    st.wade = deck ? 0 : clamp((st.lap - (SEA.live && position.y > g0 + 0.3 && st.grounded ? position.y : g0)) / 1.1, 0, 1);   // (on a jetty or a floor: what stands over the planks)
    const has = want.lengthSq() > 0.01 && !input.locked;
    // slope: slower uphill, a touch quicker downhill (never on the deck)
    let slopeK = 1;
    if (has && !deck) {
      const rise = (surfaceAt(position.x + want.x * 1.5, position.z + want.z * 1.5, position.y) - position.y) / 1.5;   // over 1.5 m, so sand ripples do not count
      st.slope += (clamp(rise, -1, 1) - st.slope) * damp(4, dt);
      slopeK = st.slope > 0 ? 1 - (1 - SLOPE_CRAWL) * smooth(clamp((st.slope - SLOPE_EASY) / (SLOPE_SLOW - SLOPE_EASY), 0, 1)) : Math.min(1.05, 1 - st.slope * 0.1);
    } else st.slope += (0 - st.slope) * damp(8, dt);
    const sp = (run ? RUN : WALK) * (1 - 0.5 * st.wade) * slopeK * (st.charging ? 0.4 : 1);
    const tx = has ? want.x * sp : 0, tz = has ? want.z * sp : 0;
    // constant acceleration toward the wanted velocity: crisp starts, crisp stops, no long exponential tail
    const dvx = tx - velocity.x, dvz = tz - velocity.z, dv = Math.hypot(dvx, dvz);
    const braking = !has || (dvx * velocity.x + dvz * velocity.z) < -0.5 * dv * Math.hypot(velocity.x, velocity.z);
    if (st.standT > 0) st.standT -= dt;                                   // just stood up out of a swim (updateSwim)
    const acc = (braking ? WALK_DEC : WALK_ACC) * (1 - 0.45 * st.wade) * (st.standT > 0 && !braking ? 0.25 : 1) * dt;
    if (dv <= acc) { velocity.x = tx; velocity.z = tz; } else { velocity.x += dvx / dv * acc; velocity.z += dvz / dv * acc; }
    // horizontal move with step-up limit; slide along an axis if blocked
    const nx = position.x + velocity.x * dt, nz = position.z + velocity.z * dt, ox = position.x, oz = position.z;
    if (canStep(nx, nz)) { position.x = nx; position.z = nz; }
    else if (slideAlongFace(dt)) { /* along the foot of a rock face */ }
    else if (canStep(nx, position.z)) { position.x = nx; velocity.z = 0; }
    else if (canStep(position.x, nz)) { position.z = nz; velocity.x = 0; }
    else { velocity.x = velocity.z = 0; }
    // the waves reach a wader's legs: the rush of a breaker shoves (the feet hold against a slack stream), and it breaks white on them
    if (st.wade > 0.12 && st.grounded && ocean.force) {
      const c = ocean.force.currentAt(position.x, position.z, t, seaCur), v = Math.hypot(c.x, c.z), q = v > 0.45 ? (v - 0.45) / v * 0.8 * smooth(st.wade) * dt : 0;
      if (q > 0 && canStep(position.x + c.x * q, position.z + c.z * q)) { position.x += c.x * q; position.z += c.z * q; }
      const b = breakerAt(position.x, position.z, t, SW); if (b > 0) { touch.drops(6 + 20 * b * st.wade, position.x - surfS.x * 0.15, sea0(t), position.z - surfS.z * 0.15, 0.16, 1.2 + 1.8 * b, 0.6, 0.014, surfS.x, surfS.z); touch.foam(2 + Math.round(3 * b), position.x, position.z, 0.4, 0.3, 2.2, 0.7); sfx.splash(0.12 + 0.3 * b); }
    }
    groundContactNote(dt, t, has, Math.hypot(position.x - ox, position.z - oz) > 0.5 * Math.hypot(tx, tz) * dt);
    if (!deck && st.grounded && st.wade < 0.3) slideBack(dt); else st.slideV = 0;
    collideProps(position, dt); shaftClear(dt);
    // vertical: follow the ground (eased, so steps and ripples do not pop), or fall
    const s = surfaceAt(position.x, position.z, position.y);
    const sea = ocean.heightAt(position.x, position.z, t);
    // Space: a small jump (not while aiming, typing, or more than knee deep)
    if (st.grounded && input.pressed && held(input.pressed, 'jump') && !input.locked && !st.charging && st.wade < 0.45 && position.y - s < 0.06) {
      st.vy = JUMP_V; st.grounded = false; position.y = Math.max(position.y, s) + 0.05;
    }
    if (st.vy > 0 || (position.y > s + 0.04 && !(st.grounded && position.y - s < 0.4))) {   // jumping; or falling (small drops are steps down, not falls)
      st.grounded = false;
      if (position.y < sea - 0.3) { st.vy = 0; position.y += (s - position.y) * damp(5, dt); }   // settling through water
      else { st.vy -= 9.8 * dt; position.y = Math.max(s, position.y + st.vy * dt); if (position.y <= s) { st.grounded = true; st.vy = Math.min(st.vy, 0); } }
    } else {
      st.grounded = true;
      position.y = Math.abs(s - position.y) < 0.01 ? s : position.y + (s - position.y) * damp(s - position.y > 0.3 && s < SEA.y + 0.02 ? 9 : 22, dt);   // (up on to a bank under water: half a second's push, not a pop)
      if (position.y >= s - 0.01) st.vy = 0;
    }
    // deep water: start swimming
    if (s - st.lap < WADE_TO_SWIM && position.y < sea - 0.2) enterWater(t);   // (agent F: splash, plunge and the first stroke are in enterWater)
  }

  // ---------------- swimming and diving (agent F, Phase 4) ----------------
  // Strokes push and water drags, so speed builds over a second and you glide when you stop. The push comes in pulses
  // that follow the stroke clock (st.ph), which is the same clock the animation plays from: each pull and each fin beat
  // is a small surge. The body turns at a limited rate and the motion follows it round, so turns are arcs.
  // SW.stroke: 0 none (treading, hovering, gliding), 1 breaststroke (winded, or drifting while aiming), 2 crawl or fin kick, 3 sprint.
  const ENTRY_T = 0.15, ENTRY_DRAG = Math.LN2 / ENTRY_T;   // a fall into the water loses half its speed over ENTRY_T s (it used to in one frame)
  const SW = { entryT: 0, stroke: 0, effort: 0, turnV: 0, winded: false, duckT: 0, duckSplash: false, sinkT: 0, plungeT: 0, plunge: 0, header: false, gaspT: 0, glide: 0,
    seaPrev: 0, seaV: 0, sprayT: 0, slF: 0, slS: 0, g: -9, shallow: false, beach: false, beachT: 0 };
  // resting on the bottom: how far the diver is lying on it (0..1, AS.bed), the slope of the seabed along the body (AS.bedSlope), and the
  // visual lift of the whole body (metres, up is positive) that keeps every joint a few cm off the ground or lays the torso on it
  const BED = createBedSettle(ch, world);
  const WC = { pend: false, y: 0, off: 0 }, _wc = new THREE.Vector3();   // the wade carry (setMode, animate)
  // dry land (above the sea) within BEACH_R: the swimmer is coming in to a beach, not crossing a reef top or sandbar
  function nearDryLand(x, z) {
    if (world.groundAt(x, z) > SEA.y) return true;
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; for (const r of [BEACH_R * 0.5, BEACH_R]) if (world.groundAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > SEA.y) return true; }
    return false;
  }
  const thrustFor = (v, d1, d2) => (d1 + d2 * v) * v;           // the mean push that holds speed v against the drag
  const bump = (u, c, w) => { const x = (u - c) / w; return x > -1 && x < 1 ? (1 - x * x) * (1 - x * x) : 0; };
  // how hard the stroke pushes at this point of its cycle (1 on average): crawl, one pull per arm; breaststroke, the arm
  // pull and then the big frog kick; fins, a beat as each leg comes through
  function strokePulse(stroke, dive, ph) {
    if (dive) return (1 + KICK_PULSE * Math.cos(2 * ph)) * (stroke === 2 ? (1 - FIN_REST * finRest(ph)) / (1 - FIN_REST * 0.192) : 1);   // (0.192: the mean of finRest)
    if (stroke === 1) { const u = ph / TAU - Math.floor(ph / TAU); return 0.25 + 1.2 * bump(u, 0.18, 0.13) + 4.2 * bump(u, 0.42, 0.13); }   // (the kick is a surge, not a jolt: at most a quarter of a metre a second gained in a tenth of a second)
    return 1 - CRAWL_PULSE * Math.cos(2 * ph);
  }
  // stroke cycles per second: it follows the speed, and starts at a working rate from rest
  function strokeHz(stroke, dive, hs) {
    if (dive) return stroke ? 0.5 + 0.2 * Math.max(hs, stroke === 3 ? 3 : 1.8) : 0.2;
    return stroke === 1 ? 0.72 : stroke ? 0.45 + 0.25 * Math.max(hs, stroke === 3 ? 2.6 : 1.6) : 0.42;
  }
  // The body turns toward the stick at a limited rate that eases in and out (quicker on the spot than at speed).
  function swimTurn(dt, want, has) {
    const lim = lerp(SWIM_TURN_REST, SWIM_TURN, clamp(Math.hypot(velocity.x, velocity.z) / 1.5, 0, 1));
    const goal = has ? clamp(wrap(Math.atan2(want.x, want.z) - st.yaw) * TURN_GAIN, -lim, lim) : 0;
    SW.turnV += (goal - SW.turnV) * damp(TURN_EASE, dt);
    st.yaw += SW.turnV * dt;
  }
  // a splash: rings, drops thrown up, bubbles under. s = 0 (a hand slap) .. 1 (a jump from the dock)
  // V: how fast (m/s) they go in; clean: 1 a header in one line .. 0 flat on the water
  function splash(x, z, t, s, V = 3 + 4 * s, clean = 0.5) {
    touch.entry(x, z, V, clean, velocity.x, velocity.z);
    bubbles(Math.round(5 + 9 * s), x, SEA.y - 0.5, z, 0.6);
    sfx.splash(s * (1 - 0.35 * clean));
  }
  // Duck-dive (C at the surface): the head goes down, the legs come up out of the water and their weight drives you under.
  // A tap takes you about 2.5 m down and leaves you hanging there; holding C keeps going.
  function startDuck(t) {
    setMode('dive', { y: position.y, keepVy: true });
    SW.duckT = DUCK_TIME; SW.duckSplash = false; SW.sinkT = 2.6; SW.plungeT = 0; SW.plunge = 0; st.vy = Math.min(st.vy, -0.3);
    ring(position.x, position.z, t, 0.3, 1.6, 0.9); touch.foam(2, position.x, position.z, 0.3, 0.2, 1.8, 0.55);
  }
  // Up through the surface: a ring, and coming up fast you breach a little, blow spray and take a big breath.
  function surfaced(t, vy) {
    ring(position.x, position.z, t, 0.3, 1.8, 0.9);
    if (vy > 1) {
      const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
      ring(position.x, position.z, t, 0.15, 1.0, 0.6); sfx.splash(0.35);
      spray(16, position.x + fx * 0.3, position.y + 0.15, position.z + fz * 0.3, 0.22, 2.1, 0.8); touch.foam(3, position.x, position.z, 0.35, 0.25, 2.4, 0.65);
      SW.gaspT = 1; player.breath = Math.min(1, player.breath + 0.12); st.vy = Math.min(vy * 1.5, 3.4);   // head and shoulders clear the water
    }
    if (player.breath < 0.6) player.say('Air. Breath refilling.', t);
  }
  // Into deep water on foot: wading in, or falling, jumping or diving in with a splash and a plunge. Called by updateWalk.
  function enterWater(t) {
    const vy = st.vy, fell = vy < -3;
    // falling in, the swimmer's root (the body, where a walker's is the feet) takes over at hip height: nothing jumps
    setMode('swim', { y: fell ? position.y + 0.86 : undefined, keepVy: true });
    if (!fell) { st.vy = 0; return; }
    SW.header = AS.airDive;
    const hard = clamp((-vy - 3) / 5, 0, 1), hs = Math.hypot(velocity.x, velocity.z);
    st.vy = Math.max(vy, -7); SW.entryT = ENTRY_T; SW.plungeT = 0.9;   // (the water takes the fall out over ENTRY_T s, see updateSwim)
    if (hs > 3.4) { velocity.x *= 3.4 / hs; velocity.z *= 3.4 / hs; }       // the water takes the run out of you
    splash(position.x, position.z, t, 0.45 + 0.55 * hard, -vy, SW.header ? 0.95 : 0.35);
  }

  function updateSwim(dt, t, input, want) {
    const k = input.keys ?? NO_KEYS, mult = stat('swimSpeed', 1) * (player.chill ? player.chill.swim : 1), has = want.lengthSq() > 0.01;   // (chill: cold water, coldwater.js; null where the water does not chill)
    let dive = player.mode === 'dive';
    const sea = seaAt(position.x, position.z, t);   // (with the wakes of passing boats: they lift a swimmer too)
    // how fast the surface under us is rising or falling (reset after a teleport)
    const dSea = sea - SW.seaPrev; SW.seaPrev = sea;
    SW.seaV = dt > 0 && Math.abs(dSea) < 0.4 ? SW.seaV + (dSea / dt - SW.seaV) * damp(12, dt) : 0;
    // which stroke: a sprint needs breath at the surface; winded, it is a slow breaststroke until the breath is back
    if (SW.winded && player.breath > RECOVERED) SW.winded = false;
    const shallowNow = !dive && (SW.shallow ? SW.g > SHALLOW_OUT : SW.g > SHALLOW_IN);
    SW.beachT -= dt;
    if (shallowNow && SW.beachT <= 0) { SW.beachT = 0.25; SW.beach = nearDryLand(position.x, position.z); }   // checked four times a second
    SW.shallow = shallowNow && SW.beach;
    const stroke = !has ? 0 : st.charging || ((SW.winded || SW.shallow) && !dive) ? 1 : isFast(input) ? 3 : 2;
    if (stroke && !SW.stroke) st.ph = dive ? -0.5 : stroke === 1 ? 0.2 : Math.PI / 2 - 0.9;   // the first pull or kick starts at once
    SW.stroke = stroke; SW.effort = stroke === 3 ? 2 : stroke ? 1 : 0;
    const hs0 = Math.hypot(velocity.x, velocity.z);
    st.ph += dt * TAU * strokeHz(stroke, dive, hs0);
    const down = held(k, 'dive'), up = held(k, 'jump');
    // dive camera (agent I): looking more than about 12 degrees up or down and swimming forward (or back) takes you that way
    const fwdKey = (held(k, 'forward') ? 1 : 0) - (held(k, 'back') ? 1 : 0), ly = input.lookY ?? 0;
    const look = dive && fwdKey !== 0 && Math.abs(ly) > 0.2 && !st.charging ? fwdKey * Math.sign(ly) * (Math.abs(ly) - 0.2) / 0.8 : 0;
    const d1 = dive ? UDRAG1 : DRAG1, d2 = dive ? UDRAG2 : DRAG2;
    const top = (dive ? (stroke === 3 ? DIVE_FAST : DIVE) : stroke === 3 ? SWIM_FAST : stroke === 1 ? (SW.shallow && !SW.winded && !st.charging ? SWIM_SHALLOW : SWIM_SLOW) : SWIM) * mult;
    const sp3 = dive ? Math.hypot(hs0, st.vy) : hs0;
    let push = 0;                                                              // this frame's thrust, m/s^2
    if (st.charging) {   // aiming: drift slowly, any direction; the body faces the aim
      const sp = (dive ? DIVE : SWIM) * mult * 0.35, kk = damp(has ? 3.4 : 1.5, dt);
      velocity.x += (want.x * sp - velocity.x) * kk; velocity.z += (want.z * sp - velocity.z) * kk; SW.turnV = 0;
    } else {
      // push along the body (less while it is still turning toward the stick), drag along it, much more drag sideways
      const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
      let vf = velocity.x * fx + velocity.z * fz, vs = velocity.x * fz - velocity.z * fx;
      // (the push is stronger from rest and eases to the cruise value: the first pulls and kicks bite)
      if (stroke) push = thrustFor(top, d1, d2) * strokePulse(stroke, dive, st.ph) * clamp(0.3 + 0.7 * (fx * want.x + fz * want.z), 0.15, 1) * (1 + (dive ? 0.9 : 0.5) * clamp(1 - vf / top, 0, 1));
      vf = (vf + push * Math.sqrt(1 - look * look) * dt) / (1 + (d1 + d2 * sp3) * dt);
      vs = vs / (1 + (SIDE_DRAG + d2 * Math.abs(vs)) * dt);
      velocity.x = fx * vf + fz * vs; velocity.z = fz * vf - fx * vs;
    }
    if (!dive) {
      if (down && player.breath > 0.25 && !(player.chill && player.chill.full)) { startDuck(t); dive = true; }   // (too cold: no going under again, coldwater.js)
      else {
        if (down && player.message !== CATCH_BREATH) player.say(CATCH_BREATH, t);
        // waves: you slide a little down the face of each one, so a swell carries you to and fro
        const sx = seaAt(position.x + 0.7, position.z, t) - seaAt(position.x - 0.7, position.z, t);
        const sz = seaAt(position.x, position.z + 0.7, t) - seaAt(position.x, position.z - 0.7, t);
        velocity.x -= sx / 1.4 * WAVE_PUSH * dt; velocity.z -= sz / 1.4 * WAVE_PUSH * dt;
        { const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw); SW.slF = (sx * fx + sz * fz) / 1.4; SW.slS = (sx * fz - sz * fx) / 1.4; }   // the wave face along and across the body (the pose rides it)
        // a breaking wave goes over a swimmer: a shove the way it runs, a moment under, and white water all round. Diving under it is dry peace.
        { const b = breakerAt(position.x, position.z, t, SW); if (b > 0) {
          velocity.x += surfS.x * 1.3 * b; velocity.z += surfS.z * 1.3 * b; SW.plungeT = Math.max(SW.plungeT, 0.25 + 0.4 * b); st.vy -= 0.8 * b;
          touch.drops(10 + 26 * b, position.x - surfS.x * 0.4, sea, position.z - surfS.z * 0.4, 0.5, 1.6 + 2 * b, 0.6, 0.016 + 0.008 * b, surfS.x * 1.6, surfS.z * 1.6); touch.foam(3 + Math.round(4 * b), position.x, position.z, 0.7, 0.35 + 0.3 * b, 3, 0.75); sfx.splash(0.25 + 0.5 * b); } }
        // ride the surface on a spring that knows how fast the water is rising: up the face, over the crest, down the back.
        // After a jump in, the spring is slack for a moment: you go under and come back up.
        if (SW.plungeT > 0) SW.plungeT = Math.max(0, SW.plungeT - dt);
        if (SW.entryT > 0) { SW.entryT -= dt; st.vy *= Math.exp(-ENTRY_DRAG * dt); }   // just in from a fall: the water slows it over a moment, not in a frame
        const pl = SW.plunge = smooth(Math.min(1, SW.plungeT / 0.6));
        const u = st.ph / TAU - Math.floor(st.ph / TAU);
        const bob = stroke === 1 ? 0.06 * bump(u, 0.2, 0.2) - 0.02 : stroke ? -0.02 * Math.cos(2 * st.ph) : 0.035 * Math.sin(st.ph);
        st.vy += ((sea - FLOAT + bob - position.y) * 34 * (1 - 0.85 * pl) - (st.vy - SW.seaV * (1 - pl)) * (7 - 4 * pl)) * dt;
        position.y += st.vy * dt;
        const lo = world.groundAt(position.x, position.z) + 0.4;      // a wave trough in the shallows: rest on the sand, not under it
        if (position.y < lo) { position.y = lo; st.vy = Math.max(0, st.vy); }
        velocity.y = st.vy;
        // a sprint kicks up spray behind
        SW.sprayT -= dt;
        if (stroke === 3 && SW.sprayT <= 0 && pl < 0.1) {
          SW.sprayT = 0.1; const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
          spray(3, position.x - fx * 1.25, sea + 0.05, position.z - fz * 1.25, 0.16, 1.5, 0.45); if (Math.random() < 0.45) touch.foam(1, position.x - fx * 1.35, position.z - fz * 1.35, 0.16, 0.2, 1.7, 0.6);   // the feet beat a little white
        }
      }
    }
    const g = world.groundAt(position.x + velocity.x * dt, position.z + velocity.z * dt);
    SW.g = g - SEA.y;
    if (dive) {
      SW.slF = SW.slS = 0;
      if (player.breath <= 0 || (player.chill && player.chill.full)) st.forceUp = true;   // (chill.full: too cold to stay in, coldwater.js turns you for the surface)
      const depth = sea - position.y, vk = Math.sqrt(mult);
      if (SW.sinkT > 0) SW.sinkT -= dt;
      if (SW.duckT > 0) {
        // the pike: slow at first while the legs come up, then their weight drives you down
        SW.duckT -= dt;
        const u = 1 - Math.max(0, SW.duckT) / DUCK_TIME;
        st.vy += (-DUCK_V * vk * smooth(clamp(u * 1.5 - 0.15, 0, 1)) - st.vy) * damp(10, dt);
        if (!SW.duckSplash && u > 0.62) {   // the fins flick under
          SW.duckSplash = true;
          const bx = position.x - Math.sin(st.yaw) * 0.5, bz = position.z - Math.cos(st.yaw) * 0.5;
          ring(bx, bz, t, 0.2, 1.1, 0.7); spray(10, bx, sea, bz, 0.15, 1.9, 0.5); touch.foam(2, bx, bz, 0.15, 0.2, 1.8, 0.6);
        }
      }
      else if (st.forceUp) st.vy += (VERT * 1.3 - st.vy) * damp(3.5, dt);
      else if (down || up) st.vy += (((down ? -(player.sinkK ? player.sinkK() : 1) : 0) + (up ? (player.riseK ? player.riseK() : 1) : 0)) * VERT * vk - st.vy) * damp(3.5, dt);   // (sinkK, riseK: deep gear, dive.js)
      else if (look !== 0 && stroke) st.vy = (st.vy + push * look * dt) / (1 + (d1 + d2 * sp3) * dt);   // dive camera (agent I): W swims where you look, up or down
      else {
        // nothing asked: glide to a stop and hang there, weightless, rising and sinking a hand's width with each breath;
        // still and near the surface you float up gently (not straight after a duck-dive)
        const still = !has && depth < BUOY_DEPTH && SW.sinkT <= 0 && !st.charging && spearSt.state === 'hand';
        st.vy += ((still ? BUOY_RISE : 0.045 * Math.cos(t * 1.1)) - st.vy) * damp(1.6, dt);
      }
      // reef ahead: rise over it instead of grinding into it
      const gA = Math.max(g, world.groundAt(position.x + velocity.x * 0.5, position.z + velocity.z * 0.5));
      const need = gA + 0.6 - position.y;
      if (need > 0) st.vy = Math.max(st.vy, Math.min(3, need * 5));
      position.y += st.vy * dt;
      velocity.y = st.vy;
    }
    position.x += velocity.x * dt; position.z += velocity.z * dt;
    if (ocean.force) { const c = ocean.force.currentAt(position.x, position.z, t, seaCur), d = dive ? Math.min(0, position.y - sea) : 0, ks = Math.exp(d * 0.18), kw = Math.exp(d * 0.9), sx = c.sx || 0, sz = c.sz || 0; position.x += (sx * ks + (c.x - sx) * kw) * dt; position.z += (sz * ks + (c.z - sz) * kw) * dt; }   // (the stream reaches deep, the waves' to and fro does not)
    const half = Math.pow(0.5, dt * 60);   // (rubbing along rock: the same at any frame rate)
      // seaforce.js: surf and the coastal stream carry a swimmer
    collideBoat(position);
    if (player.collideIce) player.collideIce(position, 0.4);   // bergs and floes (ice.js; only in the cold north)
    // reef rock the height field cannot hold (arch, cave, ledges, overhangs): push the diver out and let them slide
    if (dive && world.reefCollide && world.reefCollide(position, 0.45)) st.vy *= half;
    if (dive && world.coralPush && world.coralPush(position, 0.35)) st.vy *= half;   // the massive corals (reef.js), slid along like the rock
    // caves, tunnels and sea stacks (discoveries.js sets player.collide); also at the surface inside a sea cave
    if (player.collide && player.collide(position, 0.45) && dive) st.vy *= half;
    if (dive) {
      const floor = g + 0.45;
      if (position.y < floor) { position.y = floor; st.vy = Math.max(0, st.vy); }
      const top = sea - 0.35, held = down || SW.duckT > 0;
      if ((position.y > top && !held) || st.forceUp && position.y > top || floor > sea - 0.55) {
        const vy = Math.min(st.vy, 2.6);
        setMode('swim', { y: Math.min(position.y, sea - FLOAT), keepVy: true }); st.vy = vy; SW.duckT = 0;
        surfaced(t, vy);
      } else if (position.y > top && SW.duckT <= 0) { position.y = top; st.vy = Math.min(st.vy, 0); }
    }
    // shallow enough to stand: wade out
    if (g - SEA.y - (st.lapW || 0) > SWIM_TO_WADE && player.mode === 'swim') { setMode('walk'); st.standT = 0.6; }   // (finding your feet: the first steps build up gently, see updateWalk)
    // gliding: moving with no stroke (the animation streamlines)
    SW.glide += ((!stroke && !st.charging && Math.hypot(velocity.x, velocity.z, dive ? st.vy : 0) > 0.6 ? 1 : 0) - SW.glide) * damp(6, dt);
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
  const _uv = new THREE.Vector3();
  function animate(dt, t) {
    const T0 = st.transit, afoot = T0 && T0.walk > 0, T = afoot ? null : T0, m = afoot ? 'crew' : player.mode, hs = afoot ? T0.walk : Math.hypot(velocity.x, velocity.z);   // (afoot: walking to her rail before a jump)
    const water = m === 'swim' || m === 'dive', tool = satDown() && !(player.tool === 'rod' && !player.lie && player.fishing && player.fishing.active) ? 'none' : player.tool;   // (sat on the bench he may still fish)
    if (st.knockT > 0) st.knockT = Math.max(0, st.knockT - dt / 1.8);
    AS.mode = m; AS.speed = hs; AS.vy = st.vy; AS.yawRate = st.yawRate; AS.wade = st.wade; AS.slope = st.slope; AS.grounded = st.grounded;
    // feet on what is under them (character.js / footplant.js): the ground, docks and steps on foot; the heeled deck aboard
    AS.ground = m === 'walk' && !(T0 && T0.path) ? groundUnder : null; AS.groundN = m === 'crew' || (T0 && T0.path) ? _deckN.setFromMatrixColumn(boat.group.matrixWorld, 1) : null; AS.frame = m === 'crew' || (T0 && T0.path) ? boat.group.matrixWorld : null;
    // which way over the ground against the way the body faces: aiming, he steps sideways and back (character.js legPath)
    { const go = hs > 0.3 && !water && st.charging, sy = Math.sin(st.yaw), cy = Math.cos(st.yaw), f = go ? (velocity.x * sy + velocity.z * cy) / hs : 1, s = go ? (velocity.x * cy - velocity.z * sy) / hs : 0; AS.moveF += (f - AS.moveF) * damp(14, dt); AS.moveS += (s - AS.moveS) * damp(14, dt); }
    AS.indoors = !!player.indoors; AS.tight = m === 'crew' ? player.tight || 0 : 0;   // (tight: the spear is held upright)
    { const w = ocean.wind, v = boat.speed || 0; if (w) { AIR.x = Math.sin(w.dir) * w.speed; AIR.z = Math.cos(w.dir) * w.speed; AIR.ax = AIR.x - Math.sin(boat.heading) * v; AIR.az = AIR.z - Math.cos(boat.heading) * v; } }   // what hair and ribbons hang in
    AS.tool = tool; AS.holding = spearSt.state === 'hand'; AS.charge = st.charging ? st.charge : 0; AS.throwT = st.throwT / 0.3;
    AS.reload = tool === 'spear' ? Math.min(1, st.reloadT / RELOAD) : 0; AS.knocked = st.knockT; AS.strokePh = water ? st.ph : null;
    // swimming (agent F): which stroke, gliding, the duck-dive pike, the breath after surfacing, the plunge after a jump in
    if (SW.gaspT > 0) SW.gaspT = Math.max(0, SW.gaspT - dt / 0.9);
    if (!water) { SW.stroke = 0; SW.glide = 0; SW.plungeT = 0; SW.plunge = 0; SW.duckT = 0; SW.turnV = 0; }
    AS.stroke = water ? SW.stroke : null; AS.glide = SW.glide; AS.duck = m === 'dive' && SW.duckT > 0 ? 1 - SW.duckT / DUCK_TIME : 0;
    AS.slopeF = m === 'swim' ? SW.slF : 0; AS.slopeS = m === 'swim' ? SW.slS : 0;
    AS.gasp = m === 'swim' ? SW.gaspT : 0; AS.plunge = m === 'swim' ? SW.plunge : 0; AS.header = SW.header;
    // running or jumping off an edge over deep water: a header, not a pencil drop
    AS.airDive = m === 'walk' && !st.grounded && !T && (AS.airDive || (hs > 2.4 && position.y > SEA.y + 0.25 && world.groundAt(position.x + velocity.x * 0.25, position.z + velocity.z * 0.25) < SEA.y - 1.5));   // (once it is a header it stays one down to the water)
    AS.rod = 0; AS.toolDir = null; AS.gun = null;
    AS.chill = player.chill ? player.chill.meter : 0;   // the cold (coldwater.js): he hunches, hugs himself and shivers
    // lying down (a net, a bunk): whoever puts him there sets player.lie = { h: height of it above his feet (m), prop: 0..1, yaw? }; he gets up when he moves off, aims or is put somewhere else
    { const L = player.lie; if (L) L.at ??= player.placed | 0; if (L && (L.at !== (player.placed | 0) || (m !== 'crew' && m !== 'walk') || T || hs > 0.35 || st.charging || !st.grounded)) player.lie = null; AS.lie = player.lie ? player.lie.h : null; AS.lieProp = player.lie ? player.lie.prop ?? 0 : 0; if (player.lie && player.lie.yaw != null) st.yaw += wrap(player.lie.yaw - st.yaw) * damp(5, dt); }
    AS.seat = satDown() ? player.benchSeat || 0 : 0;   // sat on the catamaran's stern bench (crew.js)
    // using a fitting aboard (cabins.js sets player.using = { x, z in the boat's frame, act, t s }): turn to it and lean in, until the time is up or you walk off
    { const U = player.using; AS.act = null;
      if (U) {
        U.t -= dt; const want = !T && m === 'crew' && U.t > 0 && hs < 0.35 && !st.charging && spearSt.state === 'hand';
        if (want) { _uv.set(U.x, 0, U.z).applyMatrix4(boat.group.matrixWorld); const dy = wrap(Math.atan2(_uv.x - position.x, _uv.z - position.z) - st.yaw); st.yaw += dy * damp(9, dt); player.facing = st.yaw; if (Math.abs(dy) < 0.7) AS.act = U.act; }
        else player.using = null;
      } }
    if (T) {
      AT.kind = T.kind; AT.u = T.kind === 'climb' ? (T.path ? rollU(T.ua) : T.ua) : (T.path && T.kind !== 'hop' && T.kind !== 'dive') ? T.ua : T.pu ?? clamp(T.t / T.dur, 0, 1); AT.fromSeat = T.fromSeat; AT.toSeat = T.toSeat;
      AT.edge = T.path ? (T.kind === 'climb' || T.kind === 'ladder' ? _edge : null) : T.kind === 'climb' ? _edge.set(T.x + T.ex, T.y + T.ey, T.z + T.ez) : null;
      AT.edgeR = T.path && T.kind === 'ladder' ? _edgeR : null; AT.upL = T.upL || 0; AT.upR = T.upR || 0; AT.down = !!T.down; AT.rungPh = T.path && T.kind === 'ladder' ? T.rungPh ?? null : null;
      AS.transit = AT;
    } else {
      AS.transit = null;
      if (tool === 'spear' && isGun() && !kit.lost) {   // a speargun stays in the hand: raised, loading, carried
        GS.aim = st.charging || st.postT > 0; GS.recoil = st.recoilT; GS.load = GS.aim ? -1 : kit.loadPhase;
        AS.gun = GS; AS.toolDir = GD;
      }
      else if (tool === 'spear') { if (AS.holding) AS.toolDir = spearDir(_tool); else if (st.throwT > 0) AS.toolDir = _tool.copy(spearSt.dir); }
      else if (tool === 'rod' && !water) {
        // the rod: fishing.js owns it; the arms follow its state and where it really points
        const fz = player.fishing ?? globalThis.__tw?.fishing ?? null, d = fz?.debug, rs = fz?.rodState;
        if (d) { AS.rod = ROD_IX[d.state] ?? 0; AS.rodPower = d.power ?? 0; AS.rodT = d.tension ?? 0; AS.rodRun = AS.rod === 6 ? (d.phase === 'run' ? 2 : d.phase === 'tell' ? 1 : 0) : 0; }
        AS.rodPitch = rs?.pitch ?? null; AS.rodSide = rs?.side ?? 0;
        AS.reel = rs ? rs.reel * TAU : (AS.rod === 6 || AS.rod === 8 ? 9 : 0);
        if (rs?.tip && rs.butt && _tool.subVectors(rs.tip, rs.butt).lengthSq() > 0.01) AS.toolDir = _tool.normalize();
      }
    }
    animState.transit = T ? T.kind : null; animState.toMode = T ? T.toMode : null; animState.u = T ? AT.u : 0; animState.fromSeat = !!T && T.fromSeat; animState.toSeat = !!T && T.toSeat;
    animState.rungPh = T && T.kind === 'ladder' ? AT.rungPh : null;   // (remote-players.js sends it: a friend's copy climbs rung by rung)
    animState.grounded = st.grounded; animState.knocked = st.knockT; animState.vy = st.vy;
    // lying on the bottom: how much, and the slope of the seabed along the body (seabed.js)
    BED.update(dt, st.yaw, position.x, position.y, position.z, m === 'dive', !T && hs < 0.8 && Math.abs(st.vy) < 0.6);
    AS.bed = BED.w; AS.bedSlope = BED.slope;
    ch.root.position.copy(position); ch.root.position.y += BED.lift;
    ch.root.rotation.y = st.yaw;
    if (T && T.path) tiltWithBoat(T);   // (on a ladder: leaning with her)
    const ph0 = anim.st.ph;
    setHold(); anim.update(dt, t, AS);
    ch.root.updateMatrixWorld(true);
    BED.settle((m === 'swim' || m === 'dive') && !st.transit, dt);
    if (WC.pend) { WC.pend = false; BED.soft = 0.8; const d = WC.y - ch.pelvis.getWorldPosition(_wc).y; if (Math.abs(d) < WADE_CARRY.most) WC.off += d; }
    if (WC.off) { ch.root.position.y += WC.off; ch.root.updateMatrixWorld(true); WC.off *= 1 - damp(1 / WADE_CARRY.ease, dt); if (Math.abs(WC.off) < 1e-4) WC.off = 0; }
    st.moveBlend = anim.st.mb;
    if (T) return;
    // splashes: a ring per wading step, one where each crawl stroke enters, slow ones while treading water
    const off = water ? 0 : 0.5, half = Math.floor(anim.st.ph / Math.PI - off);   // (on foot: as each foot comes down)
    if (!water) {
      if (half !== Math.floor(ph0 / Math.PI - off) && hs > 0.5 && st.grounded) {   // a footstep: wood on a deck or the dock, wet in the shallows, sand on the beach, otherwise ground
        const gy = world.groundAt(position.x, position.z);
        sfx.step(st.wade > 0.12 ? 'water' : (m === 'crew' || onDeck(position.x, position.z) || position.y - gy > 0.25) ? 'wood' : snowUnder(gy) ? 'snow' : gy < 1.6 ? 'sand' : 'ground', clamp(0.35 + hs / 8, 0.3, 1) * (st.wade > 0.12 ? 0.5 + 0.5 * st.wade : 1));
      }
      if (half !== Math.floor(ph0 / Math.PI - off) && hs > 0.4 && st.grounded) {
        const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), side = half % 2 ? 1 : -1, x = position.x + fx * 0.22, z = position.z + fz * 0.22, gy = world.groundAt(x, z), run = clamp((hs - 1.6) / 2.5, 0, 1);
        if (st.wade > 0.03 && position.y - gy < 0.3) {   // through the water: the foot throws it forward and to its own side, higher at a run and less the deeper it is
          touch.ring(x + fz * 0.1 * side, z - fx * 0.1 * side, 0.55 + 0.7 * st.wade, 1.1, 0.8);
          touch.drops((2 + 12 * run) * (1 - 0.6 * st.wade), x + fz * 0.1 * side, sea0(t), z - fx * 0.1 * side, 0.08, 0.9 + 1.7 * run, 0.35 + 0.5 * run, 0.012, fx * hs * 0.5 + fz * side * 0.4, fz * hs * 0.5 - fx * side * 0.4);
          if (run > 0.2) touch.foam(1, x, z, 0.12, 0.2 + 0.12 * run, 1.5, 0.6);
        } else if (m === 'crew') marks.step(x, position.y, z, st.yaw, side, 'deck', wetO.soak);
        else if (position.y - gy < 0.12 && snowUnder(gy) && !onDeck(x, z)) marks.step(x, gy, z, st.yaw, side, 'snow');
        else if (position.y - gy < 0.12 && gy < 1.6 && !onDeck(x, z)) marks.step(x, gy, z, st.yaw, side, 'sand');
        else marks.step(x, position.y, z, st.yaw, side, 'floor', wetO.soak);
      }
    } else if (m === 'dive' && half !== st.strokeHalf) {
      st.strokeHalf = half;   // a fin beat close over the bottom lifts the sand behind it; the closer and harder, the more
      const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), x = position.x - fx * 1.1, z = position.z - fz * 1.1, gy = world.groundAt(x, z), k = 1 - (position.y - gy - 0.25) / 1.3;
      if (hs > 0.5 && k > 0 && soft(x, z)) touch.silt(2 + Math.round(4 * Math.min(k, 1) * clamp(hs / 2.4, 0.4, 1.3)), x, gy, z, 0.25 + 0.35 * k, 0.35 + 0.4 * k);
    } else if (m === 'swim' && half !== st.strokeHalf) {
      st.strokeHalf = half;
      const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
      if (SW.plunge > 0.2) { /* under for a moment after a jump in */ }
      else if (SW.stroke >= 2) {   // crawl: a ring (and in a sprint a few drops) where each hand goes in
        const side = half % 2 ? 0.3 : -0.3, hx = position.x + fx * 0.9 + fz * side, hz = position.z + fz * 0.9 - fx * side;
        sfx.stroke('crawl');
        touch.stroke(hx, hz, fx, fz, SW.stroke === 3);
      }
      else if (SW.stroke === 1) { if (half % 2 === 0) { ring(position.x + fx * 0.7, position.z + fz * 0.7, t, 0.3, 1.0, 0.9, 0.4); sfx.stroke('breast'); } }   // breaststroke: one as the arms sweep
      else if (half % 2 === 0) { ring(position.x, position.z, t, 0.35, 1.0, 1.3, 0.3); sfx.stroke('tread'); }
    }
  }
  // The seated sailor (the boat's own, shown in mode 'helm'): a hand on the tiller, the other trims; looks around.
  function animateHelm(dt, t, input) {
    if (!helmAnim || !captain || !captain.visible || !helmRig.root.visible) return;
    const k = input.locked ? NO_KEYS : (input.keys ?? NO_KEYS);
    const kr = (held(k, 'left') ? 1 : 0) - (held(k, 'right') ? 1 : 0);
    const kt = (held(k, 'forward') ? 1 : 0) - (held(k, 'back') ? 1 : 0);
    HS.rudder += (kr - HS.rudder) * damp(6, dt); HS.trim += (kt - HS.trim) * damp(8, dt);
    const wheel = boat.debug?.model?.helmWheel;
    HS.mode = wheel && wheel.obj ? 'wheel' : 'helm';   // a ship: standing at her wheel, both hands on it (helmseats.js)
    if (HS.mode === 'wheel') { wheelGrips(boat.debug.model, HS.wheelL, HS.wheelR, HS.wheelDL, HS.wheelDR); HS.tiller = null; }
    else if (tillerObj) {
      { const dx = boat.debug.model.tiller.position.x - captain.position.x; HS.tillerSide = dx > 0.06 ? 1 : dx < -0.06 ? -1 : HS.tillerSide; }    // the tiller to port of him: the left hand steers (the fjord boat's is on her starboard quarter: always the right)
      HS.tiller = tillerHold(boat.debug.model, _till, HS.tillerDir);     // on top of the tiller, beside the hip, ahead of the seat (helmseats.js)
    }
    HS.barR = boat.debug?.model?.helmR;
    HS.duck = boat.duck ?? 0;   // ocean.js: he ducks while the boom comes across in a tack or a gybe
    HS.heel = helmLean(boat); HS.tillerLean = tillerLean(boat.debug?.model);   // he sits on the seat as she heels, leans his back against it and over to the tiller
    helmAnim.update(dt, t, HS);
    helmSheet(helmLine, helmRig, HS.tillerSide < 0, HS.mode === 'helm' && Math.abs(HS.trim) > 0.4);   // the sheet itself, while he hauls on it or pays it out
  }

  // ---------------- per frame ----------------
  // A scripted move ends early (C7, and the swim to her ladder): the body was put somewhere else since the last frame (a teleport,
  // a move by another module), or the player swims off while still in the water on the way to her ladder or her side.
  function moveEnds(T, dt, input) {
    if (T.px != null && Math.hypot(position.x - T.px, position.z - T.pz) > 3 + Math.abs(boat.speed || 0) * dt * 2) return true;
    const m = player.mode; if ((m !== 'swim' && m !== 'dive') || input.locked || T.down) return false;
    const wet = T.path ? T.kind !== 'dive' && !!(T.path[T.seg - 1] && T.path[T.seg - 1].w && T.path[T.seg] && T.path[T.seg].w) : T.kind === 'climb' && T.t < T.dur * T.u1 * 0.8;
    return wet && moveInput(input, _mv).lengthSq() > 0;
  }
  const _mv = new THREE.Vector3();
  function update(dt, t, input) {
    player._t = t;
    mouse.pressed = pPressed; mouse.released = pReleased; pPressed = pReleased = false;
    const pressed = input.pressed ?? NO_KEYS;
    player.spearApi.jabbed = false;
    kit.update(dt, t, input);   // spear.js: fish wariness and the stillness bonus, gun bands, the stringer, sounds
    if (held(pressed, 'spear')) { if (player.tool !== 'spear') player.say(isGun() ? 'Speargun ready. Hold the right mouse button to aim, click to shoot.' : 'Spear ready. Hold the left mouse button to aim, release to throw.', t); player.tool = 'spear'; }
    if (held(pressed, 'rod')) { if (player.tool !== 'rod') player.say('Rod ready.', t); player.tool = 'rod'; st.charging = false; st.wantCharge = false; }
    if (held(pressed, 'camera')) { if (player.tool !== 'camera') player.say('Camera in hand. Click to raise it to your eye.', t); player.tool = 'camera'; st.charging = false; st.wantCharge = false; }   // photocam.js

    // aim (shared with the rod): the point under the cursor on the plane at the diver's depth, or the sea surface
    if (aimFromRay()) {   // camera.js: the crosshair ray while the mouse is captured, else the cursor ray
      if (player.mode === 'dive') player.aim = aimAlongRay(aimPt, 6);   // dive camera (agent I)
      else { plane.constant = -SEA.y; player.aim = ray.ray.intersectPlane(plane, aimPt) ? aimPt : null; }
    }

    // what is near (for E, the prompt and the hints), a few times a second
    st.nearT -= dt;
    if (st.nearT <= 0 || held(pressed, 'interact')) { st.nearT = player.mode === 'crew' && boat.boarding?.points?.[0]?.landOnDeck ? 0.05 : 0.15; refreshNear(); }

    if (player.puppet && player.puppet.move(dt, t, st)) {   // cliffdive.js: in the air off a dive mark
      velocity.set(0, 0, 0); player.prompt = ''; animate(dt, t); if (player.puppet && player.puppet.pose) player.puppet.pose(ch.root);
      ch.root.updateMatrixWorld(true); updateEffects(dt, t); player.facing = st.yaw; return;
    }
    if (st.transit && moveEnds(st.transit, dt, input)) endMove();
    if (st.transit) {
      const T = st.transit; T.t += dt; T.y0 = position.y; T.x0 = position.x; T.z0 = position.z;   // (T.y0: where this frame started, for the speed into the water)
      const u = clamp(T.t / T.dur, 0, 1);
      if (T.ride) { const r = T.rideAt; if (T.ride(r)) { T.t = 0; T.fx = r.x; T.fy = r.y; T.fz = r.z; st.yaw = r.yaw; } else T.ride = T.pu = null; }
      if (T.path) followPath(T, dt, t);
      else if (T.toMode === 'helm') { seatWorld(_b); T.x = _b.x; T.z = _b.z; T.y = boat.position.y + (boat.helmY ?? 0.8); }
      else if (T.toMode === 'crew') { toWorld(st.boardAt, _pa, t); T.x = _pa.x; T.z = _pa.z; T.y = _pa.y; }   // (with her pitch and heel: at the ketch's boat that is 0.4 m)
      if (T.path) { /* followPath placed the body */ }
      else if (T.kind === 'climb') {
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
        if (T.kind !== 'tumble' && !T.ride) st.yaw += wrap(Math.atan2(T.x - T.fx, T.z - T.fz) - st.yaw) * damp(10, dt);
      }
      player.prompt = '';
      T.px = position.x; T.pz = position.z; if (u < 1 && dt > 0) { T.fall = (position.y - T.y0) / dt; T.vx = (position.x - T.x0) / dt; T.vz = (position.z - T.z0) / dt; }
      if (u >= 1) {
        st.transit = null;
        if (T.path) { const c = T.kind === 'dive' ? clamp(T.t - T.dur, 0, dt) : 0; T.x = position.x + (T.vx || 0) * c; T.y = position.y + (T.fall || 0) * c; T.z = position.z + (T.vz || 0) * c; ch.root.rotation.set(0, st.yaw, 0); }
        // into the water: through the move the root is the feet, a swimmer's is the body. Hand over at the hips, where
        // the body is, so nothing is left standing above the surface to drop in the next frames.
        if (T.toMode === 'swim') { const py = clamp(cur.pelvisY, 0, 1); setMode('swim', { x: T.x, y: T.y + py, z: T.z }); cur.pelvisY -= py; }
        else setMode(T.toMode, { x: T.x, y: T.y, z: T.z });
        if (T.toMode === 'helm') player.say('Back at the helm.', t);
        if (T.toMode === 'swim' && T.down) ring(T.x, T.z, t, 0.3, 1.3, 0.8);   // (off the foot of a ladder: in, without a plunge)
        else if (T.toMode === 'swim') {
          // under, and back up (updateSwim). Over the side from a high deck the arc ends falling fast: the body carries that
          // speed in and the water takes it out over ENTRY_T s (it went from 11 to 3.2 m/s in one frame off the sloop's rail)
          const fallV = dt > 0 && Number.isFinite(T.y0) ? Math.min((T.y - T.y0) / dt, T.fall ?? 0) : 0;   // (T.fall: over the last whole frame; the one it lands in is cut short)
          splash(T.x, T.z, t, 0.7, clamp(-fallV, 3, 11), T.kind === 'dive' ? 0.95 : T.kind === 'tumble' ? 0.1 : 0.4); st.vy = clamp(Math.min(-3.2, fallV), -7, -3.2); if (st.vy < -3.2) SW.entryT = ENTRY_T; SW.plungeT = 0.9; SW.header = T.kind === 'dive';
          if (T.kind === 'tumble') { st.knockT = 1; ring(T.x, T.z, t, 0.2, 1.5, 0.7); bubbles(10, T.x, -0.4, T.z, 0.6); }
        }
        st.grounded = true;
        st.nearT = 0;
      }
      velocity.set(0, 0, 0);
      if (u >= 1 && T.toMode === 'swim' && T.down && T.P) {   // off a ladder: a push away from her
        _pa.set(T.P.out[0], 0, T.P.out[1]).applyQuaternion(boat.group.quaternion); _pa.y = 0; _pa.normalize(); velocity.set(_pa.x * 0.8, 0, _pa.z * 0.8);
      } else if (u >= 1 && T.toMode === 'swim' && T.kind === 'dive') {   // a jump from the boat carries you clear of the hull
        const P0 = T.path && T.path[T.path.length - 2]; if (P0) toWorld(P0, _pa, t); const dx = T.x - (P0 ? _pa.x : T.fx), dz = T.z - (P0 ? _pa.z : T.fz), d = Math.hypot(dx, dz) || 1; velocity.set(dx / d * 2.2, 0, dz / d * 2.2);
      }
      updateGunDir(dt); animate(dt, t); ch.root.updateMatrixWorld(true); updateSpear(dt, t); updateAimVisual(t); updateEffects(dt, t);
      player.facing = st.yaw;
      return;
    }

    if (eHold) {   // E pressed at a shared helm: let go early, the prompt's own thing; held HELM_HOLD, up from the helm
      if (player.mode !== 'helm' || input.locked) eHold = null;
      else if (held(input.keys ?? NO_KEYS, 'interact')) { eHold.t += dt; if (eHold.t >= HELM_HOLD) { eHold = null; player.leaveHelm(t); } }
      else { eHold = null; interact(t); if (st.transit) { animate(0, t); return; } }
    }
    if (held(pressed, 'interact')) { if (helmShared() && !input.locked) eHold = { t: 0 }; else interact(t); if (st.transit) { animate(0, t); return; } }
    // on deck, Space jumps over the rail into the water (agent HC)
    if (player.mode === 'crew' && !player.indoors && held(pressed, 'jump') && !input.locked && !st.charging) { overTheSide(t, 'crew'); animate(0, t); return; }

    if (player.mode === 'helm') {
      boatLocal(player.seat.x, player.seat.z, _b); position.set(_b.x, boat.position.y + (boat.helmY ?? 0.8), _b.z);
      player.facing = st.yaw = boat.heading;
      animState.transit = null; animState.toMode = null; animState.grounded = true; animState.knocked = 0; st.knockT = 0;
      animateHelm(dt, t, input);
      st.charging = false; st.wantCharge = false; spear.visible = false; tether.visible = false; aimG.visible = false;  back.w = 0;
      if (spearSt.state !== 'hand') { if (spearSt.state === 'lost') kit.onRecover(t, true); spearSt.state = 'hand'; if (spearSt.fishMesh) spearSt.fishMesh.visible = false; spearSt.hit = null; kit.onReturned(); }
      kit.placeGun(_hand, Z, false);
      player.breath = Math.min(1, player.breath + dt / BREATH_REFILL);
      updateEffects(dt, t);
      return;
    }

    // spear charge / throw (left mouse). A press during retrieval or reload is remembered while the button stays down.
    if (st.reloadT > 0) st.reloadT = Math.max(0, st.reloadT - dt);
    if (st.jabCool > 0) st.jabCool -= dt; if (st.jabT > 0) st.jabT = Math.max(0, st.jabT - dt);
    jab(t);   // spearApi.jabbed and onJab listeners (sharks.js)
    const spearMode = player.tool === 'spear' && !input.locked && !player.indoors;
    const canSpear = spearMode && spearSt.state === 'hand' && st.reloadT <= 0 && kit.ready(t, mouse.pressed);   // kit: a gun needs a band on; a lost spear must be fetched
    if (spearMode && spearSt.state === 'lost' && mouse.pressed) kit.ready(t, true);
    if (isGun()) {
      // a speargun: the right button raises it to the eye (no draw: it is at full aim at once, the bands set the power),
      // a left click pulls the trigger at once, raised or not
      st.wantCharge = false;
      if (canSpear && mouse.aim && !st.charging) { st.charging = true; A.searchT = 0; A.lock = null; }
      if (st.charging && (!canSpear || !mouse.aim)) st.charging = false;
      if (canSpear && mouse.pressed && st.jabT <= 0) { st.charging = true; st.charge = 1; shotHand(_hand); solveAim(dt, t); throwSpear(t); }
      else if (st.charging) { st.charge = 1; shotHand(_hand); solveAim(dt, t); }
    } else {
    if (spearMode && mouse.pressed) st.wantCharge = true;
    if (!mouse.held && !mouse.released) st.wantCharge = false;
    if (canSpear && st.wantCharge && mouse.held && !st.charging) { st.charging = true; st.charge = 0; st.wantCharge = false; A.searchT = 0; A.lock = null; }
    if (st.charging) {
      if (!canSpear) st.charging = false;
      else {
        st.charge = Math.min(1, st.charge + dt / kit.chargeTime);
        shotHand(_hand);
        solveAim(dt, t);
        if (mouse.released || !mouse.held) throwSpear(t);
      }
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
    if (st.charging || (st.postT > 0 && isGun())) st.yaw += wrap(Math.atan2(A.dir.x, A.dir.z) - st.yaw) * damp(16, dt);   // (a gun: and just after the shot)
    else if (input.faceAim && player.tool === 'rod' && player.fishing?.rodState?.face != null) st.yaw += wrap(player.fishing.rodState.face - st.yaw) * damp(9, dt);   // with a line out he faces his float, his lure or the fish, wherever the view is turned (the rod went through him)
    else if (input.faceAim && player.tool === 'rod' && player.aim) st.yaw += wrap(Math.atan2(player.aim.x - position.x, player.aim.z - position.z) - st.yaw) * damp(14, dt);
    else if (mode === 'swim' || mode === 'dive') swimTurn(dt, want, want.lengthSq() > 0.01);   // in the water the body turns in an arc
    else if (want.lengthSq() > 0.01 && !input.locked) {
      st.yaw += wrap(Math.atan2(want.x, want.z) - st.yaw) * damp(WALK_TURN * (1 - 0.4 * st.wade), dt);
    }
    st.yaw = wrap(st.yaw);
    if (dt > 0) st.yawRate += (wrap(st.yaw - yaw0) / dt - st.yawRate) * damp(10, dt);
    player.facing = st.yaw;

    // breath: lasts state.stat('breathSeconds'); sprinting underwater burns it half again as fast
    if (mode === 'dive' && position.y < SEA.y - 0.45 && !(player.airAt && player.airAt(position))) {   // airAt: an air pocket (the diving bell)
      const burn = (isFast(input) && want.lengthSq() > 0.01 ? 1.5 : 1) * (player.burnK ? player.burnK() : 1);   // (burnK: deep gear, dive.js)
      player.breath = Math.max(0, player.breath - dt * burn / ((player.breathSeconds ? player.breathSeconds() : stat('breathSeconds', 45)) * (player.chill ? player.chill.breath : 1)));   // (chill: cold water shortens it)
      if (player.breath <= 0 && !st.forceUp) { st.forceUp = true; player.say('Out of breath. Kicking for the surface.', t); }
      if (player.breath < 0.3 && !st.lowAirSaid) { st.lowAirSaid = true; player.say('Low on air. Head up for a breath.', t); }
      // a few bubbles from the mouth now and then; more often when the air runs low
      st.bubbleT -= dt * (anim.st.asc > 0.3 ? 3.5 : 1);     // on the way up: a stream of them, breathing out as the air expands
      if (st.bubbleT <= 0) { st.bubbleT = player.breath < 0.3 ? 0.7 : 2.6; if (player.breathBubbles !== false) bubbles(player.breath < 0.3 ? 4 : 3, position.x + Math.sin(st.yaw) * 0.7, position.y + 0.15, position.z + Math.cos(st.yaw) * 0.7, 0.12); }
    } else {
      // in the air: a surface sprint burns breath, a steady crawl gets it back slowly, resting gets it back fast
      const eff = mode === 'swim' ? SW.effort : 0;
      if (eff === 2) {
        player.breath = Math.max(0, player.breath - dt / SPRINT_AIR);
        if (player.breath < WINDED && !SW.winded) { SW.winded = true; player.say('Winded. Ease off and get your breath back.', t); }
      } else player.breath = Math.min(1, player.breath + dt * (SW.winded && mode === 'swim' ? 0.4 : eff === 1 ? 0.6 : 1) / BREATH_REFILL);
      if (player.breath > 0.2) st.forceUp = false;
      if (player.breath > 0.5) st.lowAirSaid = false;
    }
    player.breathWarn = mode === 'dive' && player.breath < 0.3;

    updateGunDir(dt);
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
