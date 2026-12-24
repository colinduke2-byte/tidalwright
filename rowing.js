// Tidewright rowing (Phase 4, agent U). At slow speed the helm can ship a pair of oars (sweeps on the bigger hulls): the
// sails come down, W/S row ahead or astern, A/D turn (the two oars pull against each other, so she turns in place), at a
// believable 1 to 1.5 m/s with a stroke rhythm, oar splashes and the helm sailor rowing. O ships or stows the oars.
//
//   const rowing = createRowing({ scene, boat, player, net, state })
//   rowing.toggle(t)        ship or stow the oars (the O key at the helm); returns { ok, text }
//   rowing.update(dt, t)    once per frame AFTER player.update (it poses the helm sailor over the animator's pose)
//   rowing.out              true while the oars are out (or being shipped)
//   rowing.reset()          oars in at once, nothing said (a new or loaded game does it itself, on state 'load')
//   rowing.hint(K)          the helm hint fragment: 'O oars' or the rowing keys
//   rowing.status           'Rowing' while the oars are out, '' otherwise (for the HUD line under the compass)
//
// How it reaches the boat: it sets boat.oars = { out, step(dt, input, st, boat, TU) }. ocean.js calls step() in place of
// the sailing force model while boat.oars.out is true (input is the helm's { rudder, trim }, null when nobody steers);
// with boat.oars absent or out = false ocean.js runs exactly as before (tests/ship/trace.mjs checks it bit for bit).
// The sheet, reef and anchor are left as they were, so stowing the oars gives back the same sail trim.
import { cutFlat } from './hullcut.js';   // nothing of the sea inside a hull
import * as THREE from 'three';
import { sfx } from './sfx.js';
import { touch } from './watertouch.js';   // the blade's splash, foam and drips
import { makeToonMaterial } from './shared.js';
import { JUNK_ROW, onJunkTier } from './junk.js';
import { BRIG, onBrigTier } from './brig.js';   // the brigantine: no sweeps (pairs 0), her own word for it
import { BARQUE, onBarqueTier } from './barque.js';   // the four-masted barque: no sweeps either
import { KETCH } from './ketch.js';
import { FJORDBOAT, onFjordTier } from './fjordboat.js';   // the fjord boat's three pairs of oars (Phase 13 task 1.5)
import { OUTRIGGER, onOutriggerTier } from './outrigger.js';   // the reef outrigger's paddles (Phase 12 task 1.6)   // the expedition ketch's sweeps (appended to ROW_TIERS)

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const damp = (k, dt) => 1 - Math.exp(-k * dt);

// Stroke model (sloop). Thrust comes only while a blade is in the water (the first DRIVE of each stroke), so she surges
// a little with every stroke. Mean thrust A * 0.29 against drag c1 v + c2 v|v| gives about 1.3 m/s ahead.
export const ROW = {
  period: 2.3,            // s per stroke at full effort
  drive: 0.5,             // fraction of the stroke with the blades in the water
  thrust: 2.9,            // m/s² at the peak of a drive, both oars pulling
  astern: 0.62,           // backing water is weaker
  c1: 0.35, c2: 0.25,     // hull drag ahead (astern x1.6)
  yaw: 1.5,               // rad/s² at the peak of a drive, the oars pulling against each other
  yawDamp: 1.25,          // 1/s
  maxShip: 2.2,           // fastest the oars can be shipped, m/s
  deploy: 1.1,            // s to ship or stow the oars
  inertia: 1.6,           // 1/s: how fast a stroke's pull reaches the hull
};

// The bigger hulls (shipyard.js TIERS 1 to 3) ship more oars, then long sweeps, and row like the heavy boats they are: a slower
// stroke, a weaker pull for the weight, little drag so she carries her way between strokes (momentum), and a slow turn.
// Tier 0 is exactly ROW above (the sloop's rowing is unchanged, bit for bit). Per tier:
//   pairs   oars a side            Lo       oar length (m)       inb  how far the handle is inboard of the lock (m)
//   blade   blade and loom size    z        oarlock stations along the hull (m from the boat's origin; the helm is at -2.15; the helm pair's is -1.43 on most)
//   period  s per stroke           reach    fore-and-aft travel of the handle (m)      eff  1/s: how fast an oar answers the helm
//   hull, acc, turn   the TU numbers of the tier (shipyard.js TIERS tune): the rudder and copper upgrades are applied as a ratio
//   helm    (optional) how far aft of its station the helm pair's oarlock sits (m); the handles keep the station's stroke path,
//           so the loom runs out more nearly square to the side and passes aft of the fender hung abreast of the station
export const ROW_TIERS = [
  { name: 'oars',   pairs: 1, Lo: 3.3, inb: 0.68, blade: 1,    z: [-1.43],                   period: 2.3, reach: 0.42, eff: 6,   thrust: 2.9,  c1: 0.35, c2: 0.25, inertia: 1.6, yaw: 1.5,  yawDamp: 1.25, hull: 1,    acc: 1,    turn: 1, helm: 0.15 },
  // the cutter's and the schooner's forward stations put each loom forward of the cabin top (tests/row/clear.mjs): the cutter's
  // ahead of her mast and shrouds (house -0.45..2.15, mast 2.6), the schooner's between her masts' shrouds (2.0 and 6.3), aft of
  // the foremast's shroud feet (on her raised cap rail they stand from about 5.6 aft; hulls.js SHAPES) and clear of her low house
  { name: 'oars',   pairs: 2, Lo: 4.6, inb: 0.86, blade: 1.25, z: [-1.43, 3.9],             period: 2.9, reach: 0.55, eff: 5,   thrust: 1.5,  c1: 0.22, c2: 0.16, inertia: 1.2, yaw: 0.3,  yawDamp: 0.45, hull: 1.16, acc: 0.78, turn: 0.84 },
  { name: 'sweeps', pairs: 3, Lo: 6.2, inb: 1.15, blade: 1.6,  z: [-1.43, 3.3, 5.35],       period: 3.5, reach: 0.7,  eff: 4,   thrust: 0.85,  c1: 0.16, c2: 0.12, inertia: 0.9, yaw: 0.174, yawDamp: 0.45,  hull: 1.36, acc: 0.6,  turn: 0.68, helm: 0.15 },
  // the classic three-master's own stations (tests/row/clear.mjs): each loom swings in the clear between her houses, aft of
  // the mizzen and main shrouds and clear of the fore shrouds (doghouse -0.45..1.0, deckhouse 2.3..4.6, masts and their shrouds at 1.35, 5.0, 8.5);
  // the third pair just forward of the fender hung at bow * 0.28, so its loom runs out forward, away from it
  { name: 'sweeps', pairs: 4, Lo: 7.8, inb: 1.45, blade: 2,    z: [-1.43, 2.45, 6.9, 9.3], period: 4.2, reach: 0.85, eff: 3.2, thrust: 0.5, c1: 0.12, c2: 0.1,  inertia: 0.7, yaw: 0.087,  yawDamp: 0.35, hull: 1.47, acc: 0.42, turn: 0.58, helm: 0.25 },
  // the small open boats (tiers 4 and 5) row like the sloop from their own rowlocks (boat.rowGeom), with her stroke scaled by
  // their tune as before: period x sqrt(hull), thrust x acc, yaw x acc x turn
  { name: 'oars',   pairs: 1, Lo: 2.3, inb: 0.68, blade: 1,    z: [-1.43],                   period: 1.626, reach: 0.42, eff: 6, thrust: 4.35, c1: 0.35, c2: 0.25, inertia: 1.6, yaw: 3.825,  yawDamp: 1.25, hull: 0.5,  acc: 1.5,  turn: 1.7 },
  { name: 'oars',   pairs: 1, Lo: 2.9, inb: 0.68, blade: 1,    z: [-1.43],                   period: 2.158, reach: 0.42, eff: 6, thrust: 3.77, c1: 0.35, c2: 0.25, inertia: 1.6, yaw: 2.4375, yawDamp: 1.25, hull: 0.88, acc: 1.3,  turn: 1.25 },
  // the fishing smack: two pairs of long sweeps, one abreast of the helm and one abreast of the forward hatch, forward of her mast, shrouds, davit and pots
  // (tests/row/clear.mjs); she rows like a heavy boat: slow, with a weak pull for her weight and a slow turn
  { name: 'sweeps', pairs: 2, Lo: 6.2, inb: 1.15, blade: 1.6,  z: [-1.43, 6.4],              period: 3.6, reach: 0.7,  eff: 4,   thrust: 1.0,  c1: 0.14, c2: 0.11, inertia: 0.85, yaw: 0.16, yawDamp: 0.45, hull: 1.3,  acc: 0.52, turn: 0.62 },
  // the pearl lugger: the cutter's two pairs of oars, the forward pair between her house and her mainmast (tests/row/clear.mjs)
  { name: 'oars',   pairs: 2, Lo: 4.6, inb: 0.86, blade: 1.25, z: [-1.43, 3.68],            period: 2.8, reach: 0.55, eff: 5,   thrust: 1.5,  c1: 0.22, c2: 0.16, inertia: 1.2, yaw: 0.3,  yawDamp: 0.45, hull: 0.93, acc: 0.74, turn: 0.86 },
  // the catamaran: two pairs of sweeps worked from her hulls' decks over her outer rails (tests/row/clear.mjs), abreast of the helm and
  // just aft of the cabin trunk on each hull's deck (fleet.js cat.trunk, z -0.2 to 4.4: the forward pair's looms would sweep over
  // it and its cleats); she is light to pull and slow to turn
  { name: 'sweeps', pairs: 2, Lo: 6.2, inb: 1.15, blade: 1.6,  z: [-1.43, -0.35],            period: 3.6, reach: 0.7,  eff: 4,   thrust: 1.0,  c1: 0.14, c2: 0.11, inertia: 0.85, yaw: 0.16, yawDamp: 0.45, hull: 1.75, acc: 0.62, turn: 0.5 },
  KETCH.row,   // the expedition ketch (ketch.js): three pairs of sweeps
  // the racing yacht (yacht.js): two pairs of sweeps over her low rail, abreast of the helm and of her skylight, aft of her shrouds
  // (tests/row/clear.mjs). Her helm pair stands 0.33 forward of the others' (-1.43): from her low rail its handles come back low
  // on the recovery, and from -1.43 they swept the front of the helm seat (helmseats.js, z -2.30 to -2.09) whenever she rolled
  // toward them. A light, easy hull to pull, quick to answer.
  { name: 'sweeps', pairs: 2, Lo: 5.2, inb: 1.0,  blade: 1.5,  z: [-1.1, 1.9],             period: 3.3, reach: 0.65, eff: 4.5, thrust: 1.15, c1: 0.16, c2: 0.12, inertia: 0.95, yaw: 0.2,  yawDamp: 0.5,  hull: 1.54, acc: 1.25, turn: 1.12 },
];
onJunkTier((t) => { ROW_TIERS[t] = JUNK_ROW; });   // the junk-rigged trader's three pairs of sweeps (junk.js)
onBrigTier((t) => { ROW_TIERS[t] = BRIG.row; });   // the brigantine: too big to row (brig.js)
onBarqueTier((t) => { ROW_TIERS[t] = BARQUE.row; });   // the barque: too big to row (barque.js)
onOutriggerTier((t) => { ROW_TIERS[t] = OUTRIGGER.row; });   // the reef outrigger: a pair of paddles over her gunwales (outrigger.js)
onFjordTier((t) => { ROW_TIERS[t] = FJORDBOAT.row; });   // the fjord boat: three pairs of oars from tholes on her gunwale (fjordboat.js)
/** Which hull she is: the tier shipyard.js applyTune wrote on boat.tune; without one (no shipyard), the nearest tier by boat.tune.hull. */
export function rowTier(boat) {
  const tt = boat && boat.tune ? boat.tune.tier : undefined; if (Number.isInteger(tt) && tt >= 0 && tt < ROW_TIERS.length) return tt;
  const h = (boat && boat.tune && boat.tune.hull) || 1; let best = 0, bd = 1e9;
  for (let i = 0; i < ROW_TIERS.length; i++) { const d = Math.abs(h - ROW_TIERS[i].hull); if (d < bd) { bd = d; best = i; } }
  return best;
}
const MAXO = 8;   // most oars (four pairs on the classic three-master)

export function createRowing({ scene, boat, player, ocean = null, net = null, state = null }) {
  const S = { out: false, k: 0, ph: 0, effort: 0, eP: 0, eS: 0, lastIn: new Array(MAXO).fill(false), drive: 0, thrust: 0, tier: 0 };
  const wood = makeToonMaterial({ color: '#a07a4c', key: 'boat' }), blade = makeToonMaterial({ color: '#c9a36e', key: 'boat' });
  // The oars: one instanced mesh each for the looms, the grips and the blades (three draw calls for up to eight oars, out or
  // stowed). oars[i] keeps what each one is doing: visible, and its fitted size (fitOar).
  const shaftG = new THREE.CylinderGeometry(0.028, 0.034, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const gripG = new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6).rotateX(Math.PI / 2).translate(0, 0, 0.11);
  // the blade: a flat board with a rounded tip and a short tapered neck where it joins the loom (0.62 m long at size 1)
  const bladeG = (() => {
    const sh = new THREE.Shape(), w = 0.08;
    sh.moveTo(-0.022, 0); sh.lineTo(-w, -0.16); sh.lineTo(-w, -0.52); sh.quadraticCurveTo(-w, -0.62, 0, -0.62); sh.quadraticCurveTo(w, -0.62, w, -0.52); sh.lineTo(w, -0.16); sh.lineTo(0.022, 0); sh.lineTo(-0.022, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false, curveSegments: 3 });
    g.translate(0, 0, -0.011); g.rotateX(Math.PI / 2);   // the board lies in x-z (flat, feathered), its length along -z from the neck
    return g;
  })();
  const mkI = (g, m, n) => { const im = new THREE.InstancedMesh(g, m, n); im.frustumCulled = false; im.castShadow = true; im.count = 0; im.visible = false; boat.group.add(im); return im; };   // hidden while empty: an empty instanced mesh still costs a draw call
  const shaftI = mkI(shaftG, wood, MAXO), gripI = mkI(gripG, blade, MAXO), bladeI = mkI(bladeG, blade, MAXO);
  // thole pins: a pair on the rail at each oarlock that is in use (the open boats have their own rowlocks)
  const pinI = mkI(new THREE.CylinderGeometry(0.018, 0.022, 0.17, 6).translate(0, 0.085, 0), wood, MAXO * 2); pinI.castShadow = false;
  const oars = Array.from({ length: MAXO }, () => ({ visible: false, userData: { bladeLen: 0.62, th: 1, bw: 1, tier: -1 } }));   // [pair 0 port, pair 0 starboard, pair 1 port, ...]; pair 0 is the helm's
  // puddles: where a blade leaves the water it leaves a pair of swirls that stay put in the sea while she draws ahead
  const PUD = 24, pud = Array.from({ length: PUD }, () => ({ t: -1e9, x: 0, z: 0, s: 1, r: 0.3 }));
  let pudNext = 0;
  const pudAge = new THREE.InstancedBufferAttribute(new Float32Array(PUD * 2), 2);   // age 0..1, spin sign
  const pudG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); pudG.setAttribute('aPud', pudAge);
  const pudM = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: ocean?.look?.spray || new THREE.Color('#e8f4f6') } },
    vertexShader: 'attribute vec2 aPud; varying vec2 vUv; varying vec2 vPud; void main() { vUv = uv * 2.0 - 1.0; vPud = aPud; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uCol; varying vec2 vUv; varying vec2 vPud;
      void main() {
        float r = length(vUv); if (r > 1.0) discard;
        float a = atan(vUv.y, vUv.x), age = vPud.x;
        // a dimple turning on the spot: its hollow is shaded, one lip of it catches the light, and a torn arm of foam winds into it
        float tu = a - vPud.y * (5.0 * age + 2.2 * r), wob = 0.05 * sin(3.0 * a + vPud.y * 4.0), q = r + wob;
        float hollow = exp(-q * q * 9.0) * 0.30, lip = exp(-pow(abs((q - 0.52) / 0.14), 2.0)) * (0.5 + 0.5 * sin(a + 0.8)) * 0.28;
        float foam = exp(-pow(abs((fract(tu / 6.2832 + 0.5) - 0.5) * 7.0), 2.0)) * smoothstep(0.12, 0.3, r) * smoothstep(0.95, 0.6, r) * smoothstep(-0.3, 0.5, sin(r * 21.0 + tu * 5.0)) * 0.6 * (1.0 - age);
        float lit = max(lip, foam), alpha = max(lit, hollow) * (1.0 - age) * smoothstep(1.0, 0.7, r);
        gl_FragColor = vec4(uCol * mix(vec3(0.08, 0.20, 0.28), vec3(1.0), lit / max(lit + hollow, 1e-3)), alpha);
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
  cutFlat(pudM, '(modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz');
  const pudI = new THREE.InstancedMesh(pudG, pudM, PUD); pudI.frustumCulled = false; pudI.count = 0; pudI.visible = false; pudI.renderOrder = 3;
  if (scene) scene.add(pudI);
  const mk = () => Array.from({ length: MAXO }, () => new THREE.Vector3());
  const locks = mk(), handles = mk(), tips = mk();
  const fit = new Float32Array(MAXO), tuck = new Float32Array(MAXO), dripT = new Float32Array(MAXO), dripN = new Float32Array(MAXO);   // per oar: swept fore-and-aft / lying along the rail, to clear the roots
  const dir = new THREE.Vector3(), tmp = new THREE.Vector3(), wp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4();

  // ── physics: called by ocean.js in place of the sail force model while the oars are out ──
  function step(dt, input, st, b, TU) {
    const P = ROW_TIERS[S.tier = rowTier(b)], k = sstep(S.k);   // oars half out pull half as hard
    const fwd = input ? clamp(input.trim || 0, -1, 1) : 0, turn = input ? clamp(input.rudder || 0, -1, 1) : 0;
    // port and starboard effort: ahead together, and against each other to turn (A: heading increases, as at the tiller)
    let eP = fwd + turn, eS = fwd - turn;
    const m = Math.max(1, Math.abs(eP), Math.abs(eS)); eP /= m; eS /= m;
    S.eP += (eP * k - S.eP) * damp(P.eff, dt); S.eS += (eS * k - S.eS) * damp(P.eff, dt);
    const work = Math.max(Math.abs(S.eP), Math.abs(S.eS));
    S.effort = work;
    const per = P.period * Math.sqrt((TU.hull || 1) / P.hull); // the big sweeps swing slower (the copper bottom's hull number as a ratio)
    if (work > 0.05) S.ph = (S.ph + dt / per) % 1;
    else if (S.ph > 0 && S.ph < ROW.drive) S.ph = Math.min(ROW.drive, S.ph + dt / per);   // finish the stroke, then rest
    const u = S.ph, pulse = u < ROW.drive && work > 0.05 ? Math.sin(Math.PI * u / ROW.drive) : 0;
    S.drive = pulse;
    const v = b.speed, acc = (TU.acc || 1) / P.acc;           // the copper bottom, as a ratio to the tier's own number
    // together they drive her (backing water is weaker); against each other they only turn her
    const common = 0.5 * (S.eP + S.eS), diff = 0.5 * (S.eP - S.eS);
    const want = P.thrust * pulse * (common >= 0 ? common : common * ROW.astern) * acc;
    S.thrust += (want - S.thrust) * damp(P.inertia, dt);   // the hull and the water smooth each stroke into a surge
    const drag = v * (P.c1 + P.c2 * Math.abs(v)) * (v < 0 ? 1.6 : 1);
    b.speed += (S.thrust - drag) * dt;
    const yawAcc = P.yaw * pulse * diff * acc * ((TU.turn || 1) / P.turn);   // (the rudder upgrade, as a ratio)
    st.yawRate += (yawAcc - P.yawDamp * st.yawRate) * dt;
    b.heading += st.yawRate * dt;
    st.lee *= Math.exp(-2 * dt);                             // the keel holds her; the wind barely moves bare poles
  }
  const hook = { out: false, step };
  boat.oars = hook;
  // A new game or a loaded one (state.js emits 'load' for both) starts with the oars in (Phase 14: they stayed out across Quit to title).
  function reset() { S.out = false; hook.out = false; S.k = 0; S.ph = 0; S.drive = 0; S.thrust = 0; S.effort = S.eP = S.eS = 0; }
  if (state && state.on) state.on('load', reset);

  const cap1 = (w) => w[0].toUpperCase() + w.slice(1);
  const say = (text, t) => { if (text && player && player.say) player.say(text, t ?? player._t ?? 0); };
  function toggle(t) {
    if (net && net.mode === 'guest') { const r = { ok: false, text: 'The skipper ships the oars on this boat.' }; say(r.text, t); return r; }
    let r;
    if (S.out) { S.out = false; hook.out = false; r = { ok: true, text: `${cap1(ROW_TIERS[rowTier(boat)].name)} in. Sails up.` }; }
    else if (boat.moor && boat.moor.on) r = { ok: false, text: 'She is made fast. Cast off first.' };
    else if (!ROW_TIERS[rowTier(boat)].pairs) r = { ok: false, text: ROW_TIERS[rowTier(boat)].noRow || 'She carries no oars: her hulls are too far apart to row.' };
    else if (boat.anchored) r = { ok: false, text: 'The anchor is down. Raise it first (X).' };
    else if (Math.abs(boat.speed) > ROW.maxShip) r = { ok: false, text: 'Too fast to ship the oars. Ease the sail and slow down first.' };
    else { S.out = true; hook.out = true; S.ph = 0; r = { ok: true, text: `${cap1(ROW_TIERS[rowTier(boat)].name)} out. W and S to row, A and D to turn.` }; }
    say(r.text, t);
    return r;
  }

  // ── helm sailor: lean into each stroke, both hands on the looms (two-bone reach like character.js) ──
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), vx = new THREE.Vector3();
  const mB = new THREE.Matrix4(), qIK = new THREE.Quaternion();
  function reach(rig, ar, T) {
    const D = rig.dims; if (!D) return;
    const s = ar.side, l1 = D.upper, l2 = D.fore + 0.07;
    v0.set(T.x - s * D.shX, T.y - D.shY, T.z);
    let d = v0.length(); if (d < 1e-4) return;
    v0.divideScalar(d); d = clamp(d, 0.1, l1 + l2 - 0.004);
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const bend = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    v1.set(s * 0.7, -0.6, -0.2);                             // elbows out and down, as on a pair of oars
    v1.addScaledVector(v0, -v1.dot(v0)); if (v1.lengthSq() < 1e-6) v1.set(s, 0, 0); v1.normalize();
    v2.copy(v0).multiplyScalar(cosA).addScaledVector(v1, sinA);
    v3.copy(v1).multiplyScalar(-cosA).addScaledVector(v0, sinA);
    vx.crossVectors(v2, v3).negate();
    mB.makeBasis(vx, v2.negate(), v3); qIK.setFromRotationMatrix(mB);
    ar.sh.quaternion.copy(qIK); ar.el.rotation.x = -bend;
  }
  function poseSailor(w, travel) {
    const cap = boat.debug?.model?.captain, rig = cap?.children?.[0]?.userData?.rig;
    if (!rig || !cap.visible || !rig.root || !rig.root.visible || w < 0.01) return;
    // a push stroke: the body goes with the handles, upright at the catch and leaning well into them at the finish (the
    // hips first, then the back), coming back up on the recovery
    const lean = travel - 0.5;
    rig.pelvis.rotation.x += (lean * 0.38 - rig.pelvis.rotation.x * 0.3) * w;
    rig.chest.rotation.x += (0.16 + lean * 0.6 - rig.chest.rotation.x) * w;
    rig.chest.rotation.z *= 1 - w; rig.chest.rotation.y *= 1 - w;
    rig.chest.updateWorldMatrix(true, false);
    const arms = [rig.L, rig.R];
    for (let i = 0; i < 2; i++) {
      const ar = arms[i], sideIsPort = ar.side > 0 ? 0 : 1;   // side +1 = the character's left = the boat's port (+x)
      wp.copy(handles[sideIsPort]); boat.group.localToWorld(wp);
      rig.chest.worldToLocal(wp);
      const e0 = ar.el.rotation.x;
      _q0.copy(ar.sh.quaternion);                            // the animator's pose, blended toward the reach by w
      reach(rig, ar, wp);
      ar.sh.quaternion.copy(_q0.slerp(ar.sh.quaternion, w));
      ar.el.rotation.x = e0 + (ar.el.rotation.x - e0) * w;
      if (rig.setGrip) rig.setGrip(ar.side > 0 ? 'L' : 'R', 1);
    }
  }
  const _q0 = new THREE.Quaternion();

  // ── per frame: oars in, out and stroking; splashes; the sailor ──
  // Where the oarlocks go: on the rail at each station (the deck's half width and height at z, boat.deck from shipyard.js; the
  // sloop has no deck table and keeps her own numbers).
  const interp = (D, arr, z) => {
    const Z = D.Z; if (z <= Z[0]) return arr[0]; const n = Z.length - 1; if (z >= Z[n]) return arr[n];
    let i = 0; while (i < n - 1 && Z[i + 1] < z) i++;
    return arr[i] + (arr[i + 1] - arr[i]) * (z - Z[i]) / Math.max(1e-6, Z[i + 1] - Z[i]);
  };
  // ship.js deck.cap rows [z, y] (k 1) and deck.rail rows [z, x, y] (k 2): the height at z
  const capAt = (rows, z, k = 1) => { let i = 1; while (i < rows.length - 1 && z > rows[i][0]) i++; const a = rows[i - 1], b = rows[i]; return a[k] + (b[k] - a[k]) * clamp((z - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1); };
  // How far a shipped oar is lifted out of its thole pins to lie along her side: 0.3 m, or more where the top of her rail (the
  // cutter's lifelines, raised with her sheer: ship.js deck.rail) stands higher over the first 1.5 m forward of the lock, where
  // the loom crosses the rail's line on its way outboard of it (further forward it is already outside the rail: alongX)
  // `raised`: how far the lock stands up on a grown bulwark's cap; the shipped oar then lies where it lay before (0.3 m over the
  // lock's old place), but at least 0.15 m over the lock, clear of its thole pins
  const shipLift = (D, lz, ly, rise, rad, raised) => {
    if (!D || !D.rail) return 0.3;
    let m = 0; for (let q = 0; q <= 6; q++) { const dz = 1.5 * q / 6; m = Math.max(m, capAt(D.rail, lz + dz, 2) - (ly + rise * dz)); }
    return Math.max(0.3 - raised, 0.15, m + rad + 0.07);
  };
  const rootNear = () => boat.rootNear || null;   // (x, z, pad) -> true where the tip is among mangrove roots (mangroves.js)
  let guestPh = 0;
  // Where a small open boat's oars lie when shipped, in her frame: fore and aft along her seats, blades forward (ship.js
  // SMALL[..].locks.stow). The decked boats' sweeps come in alongside and are struck below once shipped.
  // how far out the shipped oar points, so it lies outboard of the rail (and its stanchions and lifelines) all along its length:
  // the rail's own outward slope over the stretch the oar reaches forward, and a little more
  const alongX = (lz, out) => {
    const D = boat.deck && boat.deck.Z && !boat.rowGeom ? boat.deck : null;
    if (!D || !S.tier) return boat.rowGeom ? 0.12 : 0.3;   // the sloop's sheer widens quickly forward of her helm
    let m = 0; const w0 = interp(D, D.W, lz);
    for (let q = 1; q <= 8; q++) { const dz = out * q / 8; m = Math.max(m, (interp(D, D.W, lz + dz) - w0) / dz); }
    return m + 0.06;
  };
  function stowPose(s, Lo, rad, RG, out, outDir, pr = 0) {
    const st = RG.stow, sx = st.at ? st.at[pr].x : st.x;   // (st.at: each pair's own place, the fjord boat's)
    out.set(s * sx, st.y + rad, st.z); outDir.set(0, -(st.dip || 0), 1).normalize();   // dip: sloping down forward
  }
  const sH = new THREE.Vector3(), sD = new THREE.Vector3(), aD = new THREE.Vector3(), q4 = new THREE.Quaternion(), q0 = new THREE.Quaternion(), sc = new THREE.Vector3(), mI = new THREE.Matrix4(), mR = new THREE.Matrix4();
  let pinN = 0;
  function update(dt, t) {
    const atHelm = player && player.mode === 'helm';
    const pup = boat.puppet;
    const fast = !!(boat.moor && boat.moor.on);
    if (fast && S.out) { S.out = false; hook.out = false; }   // made fast alongside (docking.js): the oars come in
    // a guest sees the host's oars when her sails are down, she is under way and not at anchor
    const want = pup ? (boat.hoist < 0.15 && !boat.anchored && !fast && boat.crewed) : S.out;
    if (!pup && S.out && !boat.crewed && !atHelm) { /* nobody at the helm: the oars stay out, she drifts */ }
    S.k = clamp(S.k + (want ? dt : -dt) / ROW.deploy, 0, 1);
    const k = sstep(S.k);
    const tier = S.tier = rowTier(boat), P = ROW_TIERS[tier], nO = P.pairs * 2;
    // Every pair pulls together, in time with the helm's (her pull is the tier's own number, worked out for all her sweeps).
    // A small open boat's oars stay aboard, lying on her seats, when shipped; a decked boat's sweeps are struck below.
    const RG = boat.rowGeom || null;   // a small boat's own rowlocks and oars (shipyard.js): { x, y, z, len, stow }
    for (let i = 0; i < MAXO; i++) { oars[i].visible = i < nO && (k > 0.001 || !!(RG && RG.stow)); oars[i].out = i < nO && k > 0.001; }
    if (!oars[0].visible) { for (const im of [shaftI, gripI, bladeI, pinI]) { im.count = 0; im.visible = false; } updatePuddles(t); return; }
    for (let i = 0; i < nO; i++) { const u = oars[i].userData; if (u.tier !== tier) fitOar(oars[i], P, tier); }
    if (pup) { guestPh = (guestPh + dt / P.period * clamp(Math.abs(boat.speed) / 1.2, 0, 1)) % 1; }
    const ph = pup ? guestPh : S.ph;
    // the hull she is: oarlocks just ahead of the helm, at the gunwale
    const cap = boat.debug?.model?.captain, hb = boat.hullShape ? boat.hullShape.b : 1.0;
    const cz = cap ? cap.position.z : -2.15, cy = cap ? cap.position.y : 0.78;
    const Lo = RG ? RG.len : P.Lo, D = !RG && boat.deck && boat.deck.Z && boat.deck.W && boat.deck.Y ? boat.deck : null, near = rootNear();
    const wide = tier && !RG;   // a decked hull's rail; the small open boats row from their own rowlocks like the sloop
    const effP = pup ? 1 : S.eP, effS = pup ? 1 : S.eS;
    boat.group.updateWorldMatrix(true, false);
    pinN = 0;
    for (let i = 0; i < nO; i++) {
      const s = (i & 1) === 0 ? 1 : -1, e = (i & 1) === 0 ? effP : effS, back = e < -0.05, pr = i >> 1;
      const o = oars[i], rad = 0.034 * o.userData.th;
      let lz = cz + 0.72 + (P.z[pr] + 1.43);                // this oarlock's station (z is from the boat's origin with the helm at -2.15)
      let sz = lz;                                           // the handles' station (the stroke path is laid out from it)
      if (pr === 0 && P.helm) lz -= P.helm;                  // the helm pair's lock sits aft of it (ROW_TIERS helm)
      let lx = s * (hb - 0.02), ly = cy + 0.27, raised = 0;
      if (RG) { const Q = RG.at ? RG.at[pr] : RG; lx = s * Q.x; ly = Q.y; lz = Q.z; if (RG.at) sz = lz; }   // (RG.at: a lock for each pair, the fjord boat's; each pair's stroke is laid out from its own)
      if (tier && D) {
        lx = s * (interp(D, D.W, lz) - 0.02); ly = cy + 0.27 + interp(D, D.Y, lz) - interp(D, D.Y, cz + 0.72);
        // never below the cap rail: where a shaped hull's bulwark has grown up past that height (hulls.js SHAPES, ship.js
        // deck.cap) the loom rests on the cap between its thole pins, clear of what stands inboard and hangs outboard of it
        if (D.cap) { const up = capAt(D.cap, lz) + rad + 0.005 - ly; if (up > 0) { ly += up; raised = up; } }
      }
      locks[i].set(lx, ly, lz);
      if (RG && RG.stow) stowPose(s, Lo, rad, RG, sH, sD, pr);
      if (!o.out) {   // stowed
        handles[i].copy(sH); tips[i].copy(sH).addScaledVector(sD, Lo); o.feather = 0; S.lastIn[i] = false;
        continue;
      }
      // the stroke: travel 0 = catch (handle back by the hip), 1 = finish (handle pushed forward); backing water runs it the other way
      const u = ph, Dr = ROW.drive, pulling = Math.abs(e) > 0.05;
      let tr = u < Dr ? u / Dr : 1 - (u - Dr) / (1 - Dr);
      if (back) tr = 1 - tr;
      tr = sstep(tr);
      const inWater = u < Dr && pulling;
      const sweep = pulling ? 1 : 0.25;            // a light hand keeps them just moving
      // fore-and-aft swing (fit) in a tight canal: the handle goes forward of the lock, so the blade lies further aft and reaches
      // less far out to the side; a blade that still touches roots is lifted and the oar lies along the rail (tuck)
      const swing = fit[i] * 1.7 * P.inb;
      const hx = wide ? s * Math.max(0.3, Math.abs(lx) - P.inb) : s * 0.3;
      const hz = sz - (wide ? 0.62 * P.inb : 0.42) + P.reach * (tr - 0.5) * sweep - swing;
      // the blade's height over the water through the stroke: it drops in at the catch, stays buried through the drive, comes
      // out cleanly at the finish and is carried clear on the recovery, lowering again just before the next catch
      const LIFT = 0.41;
      let bh;
      if (!pulling) bh = LIFT;
      else if (u < 0.06) bh = 0.05 + (-0.22 - 0.05) * sstep(u / 0.06);
      else if (u < Dr - 0.04) bh = -0.22;
      else if (u < Dr + 0.05) bh = -0.22 + (LIFT + 0.22) * sstep((u - (Dr - 0.04)) / 0.09);
      else if (u < 0.9) bh = LIFT;
      else bh = LIFT + (0.05 - LIFT) * sstep((u - 0.9) / 0.1);
      // and its angle: squared (on edge) from just before the catch to the finish, feathered (flat) on the recovery
      o.feather = !pulling ? 0 : u < Dr ? 1 : u < Dr + 0.08 ? 1 - sstep((u - Dr) / 0.08) : u > 0.86 ? sstep((u - 0.86) / 0.12) : 0;
      // the sea surface under the blade, in the boat's frame (she heaves and rolls on the swell; the blades follow the water)
      wp.copy(tips[i]); boat.group.localToWorld(wp);
      const sea = ocean && ocean.heightAt ? ocean.heightAt(wp.x, wp.z, t) : boat.position.y;
      wp.y = sea; boat.group.worldToLocal(wp);
      const by = wp.y + bh;
      // handle height that puts the blade tip at by: tip.y = hy + (lock.y - hy) * Lo / |lock - handle| (a few fixed-point steps)
      // The tip is lowest with the loom at angle a below the lock, cos(a)^3 = hd / Lo (the handle then hd tan(a) above it); with the handle
      // swung far forward in a canal (fit) it may not reach the water at all, and the steps would run away (the handle tens of metres up),
      // so the handle stays within that height of the lock: the blade as low as it can go.
      const hd = Math.hypot(locks[i].x - hx, locks[i].z - hz), ca = Math.cbrt(clamp(hd / Lo, 1e-3, 1)), eMax = hd * Math.sqrt(1 - ca * ca) / ca;
      let hy = locks[i].y + 0.4;
      for (let it = 0; it < 4; it++) { const dy = locks[i].y - hy, kk = Lo / Math.max(0.3, Math.hypot(hd, dy)); hy = clamp((by - locks[i].y * kk) / (1 - kk), locks[i].y - eMax, locks[i].y + eMax); }
      if (RG) hy = Math.max(hy, locks[i].y - 0.06);   // a small boat: the handle stays over the rower's knees, clear of the stern sheets (the blade lifts higher)
      handles[i].set(hx, hy, hz);
      dir.subVectors(locks[i], handles[i]).normalize();
      // shipping (k) and a canal's roots (tuck): the oar swings about its lock to lie fore and aft along her side, blade forward
      // and a little raised; a small boat's oars are then drawn in through the rowlocks and laid on her seats
      const ki = k * (1 - sstep(tuck[i]));
      if (ki < 1) {
        const lay = RG && RG.stow ? 0.45 : 0, a = sstep((1 - ki) / (1 - lay)), b = lay ? sstep((lay - Math.min(ki, k)) / lay) : 0;
        aD.set(s * alongX(lz, Lo - locks[i].distanceTo(handles[i])), RG ? (RG.stow && RG.stow.rise != null ? RG.stow.rise : -0.03) : 0.02, 1).normalize();   // alongside, pivoted on the lock (stow.rise: the fjord boat's blades come in high, over her thwarts' ends)
        q4.setFromUnitVectors(dir, aD); q4.slerp(q0, 1 - a);
        handles[i].sub(locks[i]).applyQuaternion(q4).add(locks[i]); dir.applyQuaternion(q4);
        if (!RG) handles[i].y += shipLift(D, lz, ly, aD.y / Math.max(0.2, aD.z), rad, raised) * a;   // lifted out of the thole pins to lie over the rail and its stanchions
        if (b > 0) {   // drawn in: slid inboard along its own line, then down onto the seats
          const sl = sstep(Math.min(1, b * 2)) * Math.max(0, Lo * 0.25);
          handles[i].addScaledVector(dir, -sl).lerp(sH, sstep(b)); handles[i].y += 0.16 * Math.sin(Math.PI * b); dir.lerp(sD, sstep(b)).normalize();   // (lifted 16 cm on the way: the blade passes over the gunwale)
        }
        o.feather *= 1 - a;
      }
      tips[i].copy(handles[i]).addScaledVector(dir, Lo);
      // thole pins at the lock while the oar is in it (the open boats have their own rowlocks)
      if (!RG && ki > 0.3) for (const dz of [-1, 1]) { mI.makeTranslation(lx, ly - 0.07, lz + dz * (rad + 0.03)); pinI.setMatrixAt(pinN++, mI); }
      // roots: a blade that reaches among them swings further fore and aft, then is lifted clear (not in the sloop's open water)
      if (near && !pup && k > 0.5) {
        let hit = false;   // the blade and two points along the shaft (it passes low over the roots at the bank)
        for (let q = 0; q < 3 && !hit; q++) { wp.copy(locks[i]).lerp(tips[i], 0.5 + 0.25 * q); boat.group.localToWorld(wp); hit = near(wp.x, wp.z, 1.5); }
        if (hit) { { fit[i] = Math.min(1, fit[i] + dt * 3); if (fit[i] > 0.6) tuck[i] = Math.min(1, tuck[i] + dt * 3); } }
        else { tuck[i] = Math.max(0, tuck[i] - dt * 0.5); if (tuck[i] <= 0) fit[i] = Math.max(0, fit[i] - dt * 0.15); }
      } else if (!near || pup) { fit[i] = Math.max(0, fit[i] - dt * 0.5); tuck[i] = Math.max(0, tuck[i] - dt * 0.5); }
      // splash when a blade goes in; drips and a pair of swirling puddles when it comes out
      const wasIn = S.lastIn[i], wet = inWater && tuck[i] < 0.5;
      if (wet !== wasIn && ki > 0.9) {
        wp.copy(tips[i]).addScaledVector(dir, -0.4 * o.userData.bladeLen); boat.group.localToWorld(wp);   // the middle of the blade
        const sp = boat.debug?.spray, fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
        if (sp && ocean) {
          const b2 = back ? -1 : 1; 
          if (wet) { touch.drops(7, wp.x, ocean.heightAt(wp.x, wp.z, t), wp.z, 0.12 * o.userData.bw, 1.0, 0.4, 0.012, -fx * 0.6 * b2, -fz * 0.6 * b2); touch.ring(wp.x, wp.z, 0.5 * Math.sqrt(o.userData.bw), 1, 0.7); if (S.effort > 0.6) touch.foam(1, wp.x, wp.z, 0.08, 0.16 * o.userData.bw, 1.5, 0.5); }
          else touch.drops(4, wp.x, ocean.heightAt(wp.x, wp.z, t), wp.z, 0.06, 0.7, 0.2, 0.01);
        }
        if (!wet) for (const side of [-1, 1]) {   // the two eddies off the blade's edges, turning opposite ways
          const P2 = pud[pudNext]; pudNext = (pudNext + 1) % PUD;
          const off = 0.16 * o.userData.bw * side;
          P2.t = t; P2.x = wp.x + fx * off; P2.z = wp.z + fz * off; P2.s = side * s; P2.r = 0.32 * Math.sqrt(o.userData.bw);
        }
        if (atHelm && i < 2) sfx.oar(wet, back);   // (was the anchor chain's splash on ship.js's own context; now on the master bus)
      }
      if (wet) dripT[i] = 1.6;
      else if (dripT[i] > 0 && ki > 0.5) {   // coming forward, the blade strings its drops along the water: the line of small rings beside every rowed boat
        dripT[i] -= dt; dripN[i] += dt * 13 * dripT[i];
        for (; dripN[i] > 1; dripN[i]--) { wp.copy(tips[i]).addScaledVector(dir, -Math.random() * o.userData.bladeLen); boat.group.localToWorld(wp); touch.drip(wp.x, wp.y, wp.z, null, 0, 0, 0.12); }
      }
      S.lastIn[i] = wet;
    }
    // the instances: loom, grip and blade (turned on edge by its feather) for each oar aboard
    for (let i = 0; i < nO; i++) {
      const o = oars[i], U = o.userData, bl = U.bladeLen;
      m4.lookAt(tips[i], handles[i], up); q4.setFromRotationMatrix(m4);   // +z from the handle to the blade
      mI.compose(handles[i], q4, sc.set(U.th, U.th, Lo - bl)); shaftI.setMatrixAt(i, mI);
      mI.compose(handles[i], q4, sc.set(U.th, U.th, 1)); gripI.setMatrixAt(i, mI);
      mI.compose(handles[i], q4, sc.set(1, 1, 1)); mR.makeTranslation(0, 0, Lo).multiply(m4.makeRotationZ((o.feather || 0) * Math.PI / 2)).multiply(m4.makeScale(U.bw, 1, bl / 0.62));
      bladeI.setMatrixAt(i, mI.multiply(mR));
    }
    for (const im of [shaftI, gripI, bladeI]) { im.count = nO; im.visible = true; im.instanceMatrix.needsUpdate = true; }
    pinI.count = pinN; pinI.visible = pinN > 0; pinI.instanceMatrix.needsUpdate = true;
    updatePuddles(t);
    boat.group.updateWorldMatrix(true, false);
    if (atHelm && !pup && k > 0.001) {
      const travel = (handles[0].z + handles[1].z) * 0.5 - (cz + 0.3);
      poseSailor(k, clamp(travel / 0.42 + 0.5, 0, 1));
    }
  }
  function updatePuddles(t) {   // the puddles: they stay where they were left on the water, widen, turn and fade
    let pn = 0;
    for (let j = 0; j < PUD; j++) {
      const P2 = pud[j], age = (t - P2.t) / 3.5;
      if (age < 0 || age >= 1) continue;
      const y = ocean && ocean.heightAt ? ocean.heightAt(P2.x, P2.z, t) + 0.025 : boat.position.y;
      const r = P2.r * (0.7 + 0.9 * Math.sqrt(age)) * 2;
      mI.makeRotationY(P2.s * age * 2.5).premultiply(m4.makeTranslation(P2.x, y, P2.z)).multiply(mR.makeScale(r, 1, r));
      pudI.setMatrixAt(pn, mI); pudAge.setXY(pn, age, P2.s); pn++;
    }
    pudI.count = pn; pudI.visible = pn > 0; pudI.instanceMatrix.needsUpdate = true; pudAge.needsUpdate = true;
  }
  // one oar's size for this hull: the loom thickens and the blade grows with the length (a 7.8 m sweep's loom is about 8 cm through)
  function fitOar(o, P, tier) {
    const U = o.userData;
    U.th = Math.pow(P.Lo / 3.3, 0.2); U.bw = P.blade; U.bladeLen = 0.62 * Math.pow(P.blade, 0.8); U.tier = tier;
  }

  return {
    toggle, update, reset,
    get out() { return S.out; },
    get shown() { return S.k; },
    get tier() { return rowTier(boat); },
    get phase() { return S.ph; },
    get pulling() { return S.drive; },
    get strokeTime() { const P = ROW_TIERS[rowTier(boat)]; return P.period * Math.sqrt(((boat.tune && boat.tune.hull) || 1) / P.hull); },
    get status() { return S.out ? 'Rowing' : ''; },
    hint(K) { if (!S.out && !ROW_TIERS[rowTier(boat)].pairs) return '';   // a ship with no sweeps (the brigantine, the barque) has nothing for O to do here
      return S.out ? `${K('W')} ${K('S')} row · ${K('A')} ${K('D')} turn · ${K('O')} stow the ${ROW_TIERS[rowTier(boat)].name}` : `${K('O')} ${ROW_TIERS[rowTier(boat)].name}`; },
    debug: { S, oars, locks, handles, tips, fit, tuck, meshes: { shaftI, gripI, bladeI, pinI, pudI } },
  };
}
