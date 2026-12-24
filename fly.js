// Tidewright fly fishing in the game (Phase 6, agent fly). The rules and every number are in fly-rules.js (FLY, FLIES).
// createFly({ scene, ocean, world, camera, state, log, player, get }) -> api
//   api.update(dt, t, ctx)  every frame after fishing.update. ctx: { origin (Vector3, the hand), facing, aim, aimRay, press, held, release,
//                           cancel, pressed (Set of key codes this frame), speed (m/s the player moves) }
//   api.on                  the fly rod is in hand (the page then turns rod fishing off and hands the arms, camera and hints to this module)
//   api.active, api.state, api.lookAt, api.rodState, api.debug, api.hint(K)   the same public face as fishing.js, so camera.js, player.js
//                           (the arms), remote-players.js and the page read either one
//   api.shopHtml(), api.shopAct(a, d)   the Gullhaven chandlery sells the kit (town.js shows the section and passes the clicks back)
// Controls: the fishing controls only. E (when nothing else is near) takes up the fly rod; while it is up and the line is in, E ties on
// the next fly. Hold the left button to false cast (each stroke carries more line), let go on the forward stroke to shoot it. Click to
// strip; when a fish eats, hold to strip-strike. In the fight: hold to reel, let go when it runs, the mouse wheel sets the drag. A landed
// fish that may be kept: click to keep it, E to let it go. 1 or 2 puts the fly rod away.
// Save: state.g.fly (fly-rules.js normalizeFly).
import { catchShow } from './catchshow.js';   // the catch in the angler's hand
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { sfx } from './sfx.js';
import { makeToonMaterial } from './shared.js';
import { speciesById, buildSpeciesMesh, weightOf } from './sealife.js';
import { zoneAt } from './region.js';   // Phase 11 (2.5): the current region's layout (region.js; the atlas itself at home)
import { here } from './regiongate.js';   // Phase 11 (2.2): only this region's interactables count as "something else near"
import { newFight, stepFight, startJump, profileOf, FIGHT, TUNE, castSolve, ruleOf, hazardOf, HAZARD } from './fight.js';
import { createRodHand } from './rodhand.js';   // the rod's angle in a fight
import { held as heldKey, kbd } from './controls-settings.js';   // the player's chosen keys
import { FLY, FLIES, FLY_BY, FLY_SPECIES, normalizeFly, kitReady, nextFly, flyMatch, strokePhase, rodElevation, loopProgress,
  carriedAfter, castReach, presentCast, judgeCast, falseCastSpook, wadeSpook, interestOnStrip, interestSitting, strikeHold, flyRule,
  pickShow, standCheck } from './fly-rules.js';
import { touch } from './watertouch.js';   // rings on the water
import { onShift } from './origin.js';   // the moving origin (PHASE11.md)
import { chandRow } from './chandlery-ui.js';   // the chandlery's one table row (Buy button, price, what is missing)

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const rand = (a, b) => a + Math.random() * (b - a);
const fmtKg = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(kg < 10 ? 1 : 0)} kg`);
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ROD_N = 12, LINE_N = 72, HAND_N = 16, SLOTS = FLY.spawn.max + 1;
const ARM_STATE = { off: 'idle', idle: 'idle', false: 'charge', shoot: 'whip', lay: 'flight', fishing: 'wait', take: 'bite', fight: 'fight', landed: 'landed', retract: 'retract' };

const CSS = `
.fly-panel { position: fixed; right: calc(16px + env(safe-area-inset-right, 0px)); bottom: calc(172px + env(safe-area-inset-bottom, 0px)); padding: 9px 12px 10px; background: rgba(8, 30, 46, 0.78); color: #eaf7ff;
  border-radius: 10px; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; width: 232px; pointer-events: none; display: none; box-shadow: 0 3px 14px rgba(0,0,0,0.25); }
.fly-status { font-size: 14px; font-weight: 600; } .fly-status.warn { color: #ff9d8f; } .fly-status.good { color: #8ff0b8; } .fly-status.gold { color: #ffd27a; }
.fly-sub { color: #a9cbe0; font-size: 12px; margin-top: 2px; } .fly-sub:empty { display: none; }
.fly-row { display: none; align-items: center; gap: 8px; margin-top: 7px; } .fly-row span { width: 34px; color: #a9cbe0; font-size: 11.5px; }
.fly-bar { flex: 1; height: 12px; border-radius: 6px; background: rgba(255,255,255,0.14); overflow: hidden; position: relative; }
.fly-bar i { position: absolute; inset: 0; transform-origin: 0 50%; transform: scaleX(0); background: #ffd27a; border-radius: 6px; }
.fly-bar b { position: absolute; top: -1px; bottom: -1px; width: 2px; background: rgba(255,255,255,0.75); }
.fly-tension .fly-bar { background: linear-gradient(90deg, rgba(127,182,214,0.35) 0 20%, rgba(123,224,168,0.28) 20% 85%, rgba(255,123,107,0.45) 85% 100%); }
.fly-tension .fly-bar i { background: #7be0a8; } .fly-tension.warn .fly-bar i { background: #ff7b6b; } .fly-tension.slack .fly-bar i { background: #7fb6d6; }
.fly-tension .dr { top: -4px; bottom: -4px; width: 3px; background: #ffd27a; border-radius: 2px; }
.fly-energy .fly-bar { height: 7px; } .fly-energy .fly-bar i { background: #ffb25e; }
.fly-out .fly-bar { height: 7px; background: linear-gradient(90deg, rgba(216,200,112,0.35) 0 var(--fl, 23%), rgba(255,255,255,0.22) var(--fl, 23%) 100%); } .fly-out .fly-bar i { background: #d8c870; }
.fly-out.backing .fly-bar i { background: #f4f4ee; }
.fly-stroke .fly-bar { height: 10px; background: linear-gradient(90deg, rgba(255,255,255,0.10) 0 50%, rgba(255,255,255,0.16) 50% 60%, rgba(123,224,168,0.45) 60% 86%, rgba(255,123,107,0.35) 86% 100%); }
.fly-stroke .fly-bar i { background: none; } .fly-stroke .fly-bar b { width: 3px; background: #ffd27a; }
.fly-chip { position: fixed; right: calc(16px + env(safe-area-inset-right, 0px)); bottom: calc(132px + env(safe-area-inset-bottom, 0px)); padding: 5px 10px; background: rgba(8, 30, 46, 0.72); color: #eaf7ff;
  border-radius: 8px; font: 12.5px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: none; display: none; }
.fly-chip b { color: #ffd27a; font-weight: 600; } .fly-chip kbd { font: 600 11px/1 system-ui, sans-serif; background: rgba(255,255,255,0.16); border-radius: 4px; padding: 2px 5px; margin-right: 6px; }
.fly-card { position: fixed; left: 50%; top: 22%; transform: translateX(-50%); width: 300px; max-width: calc(100vw - 32px); padding: 12px 14px; background: #f4ecd8; color: #2a2620; border-radius: 4px;
  font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; box-shadow: 0 6px 22px rgba(0,0,0,0.4); pointer-events: none; display: none; z-index: 22; }
.fly-card b { display: block; font-size: 15px; } .fly-card span { display: block; color: #5a5040; font-size: 12px; }
.fly-card .rule { position: relative; height: 16px; margin: 8px 0 4px; background: repeating-linear-gradient(90deg, #2a2620 0 1px, transparent 1px 10%); border-bottom: 2px solid #2a2620; }
.fly-card .rule i { position: absolute; left: 0; top: 3px; height: 8px; background: #c8743a; border-radius: 2px; }
.fly-card kbd { font: 600 11px/1 system-ui, sans-serif; background: #2a2620; color: #f4ecd8; border-radius: 4px; padding: 2px 5px; margin-right: 4px; }
`;

export function createFly({ scene, ocean, world, camera, state, log = null, player = null, get = (k) => (globalThis.__tw ? globalThis.__tw[k] ?? null : null) }) {
  const G = () => {
    if (!state.g.fly || state.g.fly.v !== 1) state.g.fly = normalizeFly(state.g.fly);
    const tk = state.g.tackle;   // an old save's "Flats fly" lures (tackle.js retired them, normalizeTackle leaves the count in flyCarry) join the fly box as shrimp flies
    if (tk && tk.flyCarry > 0) { const g = state.g.fly; g.n['fly-shrimp'] = (g.n['fly-shrimp'] | 0) + tk.flyCarry; tk.flyCarry = 0; normalizeFly(g); state.emit?.('message', 'Your old flats flies went into the fly box.'); }
    return state.g.fly;
  };
  const depthAt = (x, z) => TIDE.y - world.groundAt(x, z);
  let lastT = 0;
  const surf = (x, z, t) => (ocean && ocean.heightAt ? ocean.heightAt(x, z, t) : 0);
  const hourNow = () => { try { return state.hour(); } catch (e) { return 12; } };

  // ------------------------------------------------------------------ DOM
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const panel = document.createElement('div'); panel.className = 'fly-panel';
  panel.innerHTML = '<div class="fly-status"></div><div class="fly-sub"></div>'
    + '<div class="fly-row fly-stroke"><span>Stroke</span><div class="fly-bar"><i></i><b></b></div></div>'
    + '<div class="fly-row fly-tension"><span>Line</span><div class="fly-bar"><i></i><b style="left:20%"></b><b style="left:85%"></b><b class="dr"></b></div></div>'
    + '<div class="fly-row fly-energy"><span>Fish</span><div class="fly-bar"><i></i></div></div>'
    + '<div class="fly-row fly-out"><span>Out</span><div class="fly-bar"><i></i></div></div>';
  const chip = document.createElement('div'); chip.className = 'fly-chip';
  const card = document.createElement('div'); card.className = 'fly-card'; card.setAttribute('role', 'status');
  document.body.append(panel, chip, card);
  const el = {
    status: panel.querySelector('.fly-status'), sub: panel.querySelector('.fly-sub'),
    stroke: panel.querySelector('.fly-stroke'), strokeMark: panel.querySelector('.fly-stroke b'),
    tension: panel.querySelector('.fly-tension'), tFill: panel.querySelector('.fly-tension i'), drag: panel.querySelector('.fly-tension .dr'),
    energy: panel.querySelector('.fly-energy'), eFill: panel.querySelector('.fly-energy i'),
    out: panel.querySelector('.fly-out'), oFill: panel.querySelector('.fly-out i'),
  };
  el.out.style.setProperty('--fl', `${(FLY.line.len / (FLY.line.len + FLY.line.backing) * 100).toFixed(1)}%`);
  const cache = { text: null, sub: null, tone: null, rows: '', chip: '', panel: false, chipOn: false, tcls: '' };

  // ------------------------------------------------------------------ the rod, line and fly: one ribbon mesh (rod then line), a grip and reel, the fly
  const RIB_N = ROD_N + LINE_N + HAND_N;   // (the last of it: the line between the reel, his free hand and the first guide)
  const ribPos = new Float32Array(RIB_N * 6), ribCol = new Float32Array(RIB_N * 6), ribGeo = new THREE.BufferGeometry();
  ribGeo.setAttribute('position', new THREE.BufferAttribute(ribPos, 3).setUsage(THREE.DynamicDrawUsage));
  ribGeo.setAttribute('color', new THREE.BufferAttribute(ribCol, 3).setUsage(THREE.DynamicDrawUsage));
  { const idx = []; for (let i = 0; i < RIB_N - 1; i++) { if (i === ROD_N - 1 || i === ROD_N + LINE_N - 1) continue; const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } ribGeo.setIndex(idx); }
  const ribbon = new THREE.Mesh(ribGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  ribbon.frustumCulled = false; ribbon.visible = false; ribbon.name = 'fly-rod-line'; scene.add(ribbon);
  const P = new Float32Array(RIB_N * 3), W = new Float32Array(RIB_N), C = new Float32Array(RIB_N * 3);   // centre line, half widths, colours
  const reelGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14).rotateZ(Math.PI / 2).translate(0, -0.05, 0.05);
  const gripGeo = new THREE.CylinderGeometry(0.016, 0.014, 0.26, 8).rotateX(Math.PI / 2).translate(0, 0, 0.08);
  const kitMesh = new THREE.Group(); kitMesh.name = 'fly-reel';
  kitMesh.add(new THREE.Mesh(gripGeo, makeToonMaterial({ color: 0xc9a46a, key: 'fly-grip' })), new THREE.Mesh(reelGeo, makeToonMaterial({ color: 0xb08a3a, key: 'fly-reel' })));
  // the handle: on his left, for the hand that is not casting; it goes round with the spool
  const crank = new THREE.Group(); crank.position.set(0.016, -0.05, 0.05); { const met = makeToonMaterial({ color: 0xd9c58a, key: 'fly-crank' }); crank.add(new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.05, 0.01).translate(0.003, -0.014, 0), met), new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.026, 8).rotateZ(Math.PI / 2).translate(0.018, -0.033, 0), makeToonMaterial({ color: 0x2a2018, key: 'fly-knob' }))); } kitMesh.add(crank);
  kitMesh.visible = false; scene.add(kitMesh);
  const flyMat = makeToonMaterial({ color: 0xe8d8b0, key: 'fly-fly' });
  const flyMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), flyMat); flyMesh.visible = false; flyMesh.name = 'fly-fly'; scene.add(flyMesh);
  const COL = { cane: new THREE.Color(0x8a5a2b), wrap: new THREE.Color(0x3a2216), line: new THREE.Color(0xd8c870), backing: new THREE.Color(0xf2f0e6), leader: new THREE.Color(0xb4c2c2), wet: new THREE.Color(0x9a9258) };

  // ------------------------------------------------------------------ rings on the water (watertouch.js)
  const ring = (x, z, size, k = 0.5, life = 1.2) => touch.ring(x, z, size, life * 1.2, k * 1.3);

  // the line and the water: it picks water up where it lies, throws it off in the first false casts, cuts the sea where a fish takes it down
  const cutE = {}, cutF = {}, cutL = {}; let wetLine = 0, flyAir = false;
  function lineWater(dt, t) {
    if (raw === 'fishing' || raw === 'take' || raw === 'fight' || raw === 'lay') wetLine = 1;
    else if (wetLine > 0) {
      wetLine = Math.max(0, wetLine - dt / 3.2);
      if (raw === 'false' || raw === 'shoot') { let n = dt * 46 * wetLine * wetLine; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); for (; n > 0; n--) { const k = (ROD_N + 2 + Math.floor(Math.random() * (LINE_N - 3))) * 3; touch.drip(P[k], P[k + 1], P[k + 2], null, Math.sin(castYaw) * 1.2 * (Math.random() - 0.5), Math.cos(castYaw) * 1.2 * (Math.random() - 0.5), 0.12); } }
    }
    if (raw === 'fight') { for (let j = 2; j < LINE_N; j++) { const k = (ROD_N + j) * 3; if (P[k + 1] <= surf(P[k], P[k + 2], t) + 0.01) { touch.cut(cutE, P[k], P[k + 2], dt, 0.02); break; } } } else cutE.on = false;
    if (raw === 'fishing') touch.cut(cutL, fl.x, fl.z, dt, 0.015); else if (raw === 'retract' && lineLen > 0.5) { const k = clamp(stT() / 0.6, 0, 1); touch.cut(cutL, lerp(fl.x, tip.x, k), lerp(fl.z, tip.z, k), dt, 0.02); } else cutL.on = false;
  }

  // ------------------------------------------------------------------ fish meshes: one instanced mesh per species, a slot per fish
  const meshes = new Map();
  function meshOf(id) {
    let m = meshes.get(id); if (m) return m;
    const sp = speciesById(id); if (!sp) return null;
    const mesh = buildSpeciesMesh(sp, SLOTS); mesh.visible = false; mesh.name = 'fly-' + id; scene.add(mesh);
    m = { sp, mesh, swim: mesh.geometry.getAttribute('aSwim'), used: new Array(SLOTS).fill(null), dirty: true };
    for (let i = 0; i < SLOTS; i++) mesh.setMatrixAt(i, ZERO);
    meshes.set(id, m); return m;
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function drawFish(m, slot, x, y, z, yaw, pitch, roll, len, amp, ph) {
    _e.set(-pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.setScalar((len / m.sp.length) * (m.sp.show ?? 1)));
    m.mesh.setMatrixAt(slot, _m); m.swim.array[slot * 2] = ph; m.swim.array[slot * 2 + 1] = amp; m.dirty = true;
  }

  // ------------------------------------------------------------------ state
  const api = { on: false, active: false, state: 'idle', lookAt: null, castBack: false, cam: FLY.cam, tool: FLY.tool };   // castBack: false casting, so the camera backs off (camera.js eases it in and out, and home once the rod is put away)
  let raw = 'off', st = 0, msg = '', msgSub = '', msgTone = '', msgT = 0;
  const say = (s, secs = 2.6, tone = '', sub = '') => { msg = s; msgT = secs; msgTone = tone; msgSub = sub; };
  const setRaw = (s) => { raw = s; st = 0; note('state:' + s); };
  const dbg = { events: [], lastEnd: '', aimAt: null, trueCast: false, noSpawn: false, fixedFish: false, safeHands: false };
  function note(e) { dbg.events.push(e); if (dbg.events.length > 60) dbg.events.shift(); }
  const hand = new THREE.Vector3(), tip = new THREE.Vector3(), butt = new THREE.Vector3(), look = new THREE.Vector3();
  const rodState = { bend: 0, tip, reel: 0, phase: 'idle', hand, butt, reelHandle: new THREE.Vector3(), reelAxis: new THREE.Vector3(1, 0, 0), fore: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), gaffAt: null, linePull: null, onLine: null, get shown() { return kitMesh.visible; }, get face() { return api.on && raw !== 'idle' && raw !== 'landed' ? wrap(castYaw + (raw === 'fight' ? (F.side || 0) * 1.05 : 0)) : null; }, pitch: 0.6, side: 0, lift: 0, tension: 0, lineOut: 0 };
  api.rodState = rodState;
  let yaw = 0, castYaw = 0, elev = FLY.rod.rest, elevV = 0, bendAmt = 0;
  // casting
  const cast = { t: 0, u: 0, lastU: 0, n: 0, carried: FLY.line.start, tx: 0, tz: 0, dist: 0, kind: '', splash: 0, sx: 0, sz: 0, dur: 1, from: 0 };
  // the fly on the water
  const fl = { x: 0, z: 0, y: 0, depth: 0, sinceStrip: 9, strips: 0, len: 0, landT: 0, fast: 0 };
  // sight fish
  const fishes = []; let spawnT = 3, tracked = null;
  // the hooked fish
  const F = {}, hook = { sp: null, len: 0, wt: 0, q: 0, fish: null, y: 0, backing: false, pressT: -1, held: 0 };
  const env = { ox: 0, oz: 0, rnd: Math.random, lineStrength: FLY.fight.strength, reelSpeed: FLY.fight.reel, depthAt, landR: FLY.fight.landR, drag: FLY.fight.drag,
    jumper: false, awayV: 0, maxLine: FLY.line.len + FLY.line.backing, cover: '', coverDist: TUNE.coverDist, landStam: FIGHT.tired, side: 0, lift: 0 };
  const rodHand = createRodHand(); let wayT = 0, lastFace = 0;
  let dragSet = FLY.fight.drag, dragShow = 0, lastEv = '';
  const landed = { sp: null, len: 0, wt: 0, rule: 'choice', decided: false, kept: false, t: 0 };
  let lastCtx = null, heldT = 0, wadeSpeed = 0;

  // the drag: the mouse wheel in a fight, as fishing.js does it
  window.addEventListener('wheel', (e) => {
    if (raw !== 'fight') return;
    e.preventDefault(); e.stopImmediatePropagation();
    const was = dragSet; dragSet = clamp(Math.round((dragSet + (e.deltaY < 0 ? 1 : -1) * TUNE.dragStep) * 100) / 100, TUNE.dragMin, TUNE.dragMax); dragShow = 3;
    if (dragSet !== was) { try { sfx.drag(dragSet > was); } catch (err) { /* sound is a nicety */ } note('drag:' + dragSet.toFixed(2)); }
  }, { capture: true, passive: false });

  // ------------------------------------------------------------------ where the angler stands
  const _st = { depth: 0, toWater: 0, zone: 'open', mouth: false, err: '' };
  function standing(x, z) {
    _st.depth = depthAt(x, z);
    let tw = _st.depth > 0.05 ? 0 : 99;
    if (tw) for (let i = 0; i < 12 && tw > 1; i++) { const a = i * Math.PI / 6; for (let ri = 0; ri < 2; ri++) { const r = ri ? 3 : 1.5; if (depthAt(x + Math.sin(a) * r, z + Math.cos(a) * r) > 0.05) tw = Math.min(tw, r); } }
    _st.toWater = tw; _st.zone = zoneAt(x, z).kind;
    _st.err = standCheck(_st.depth, tw);
    return _st;
  }
  /** Near the mouth of a Tangle Isles channel (mangroves.js canalAt), where snook and tarpon come out onto the flat. */
  function mouthNear(x, z) {
    const M = get('mangroves'); if (!M || !M.canalAt) return false;
    const R = FLY.spawn.mouthR;
    for (let i = 0; i < 9; i++) { const a = i * 0.7, r = i === 0 ? 0 : R * (0.4 + 0.6 * ((i * 0.37) % 1)); const c = M.canalAt(x + Math.sin(a) * r, z + Math.cos(a) * r); if (c && c.along < R) return true; }
    return false;
  }
  const fishable = (x, z) => zoneAt(x, z).kind === 'flats';

  // ------------------------------------------------------------------ entering and leaving
  function enter() {
    const g = G(), why = kitReady(g);
    if (why) { say(why, 3.5, 'warn'); showPanelNow(); return false; }
    const s = standing(player.position.x, player.position.z);
    if (s.err && s.depth <= 0) { say(s.err, 3, 'warn'); showPanelNow(); return false; }
    api.on = true; setRaw('idle'); yaw = player.facing; elev = FLY.rod.rest; elevV = 0;
    spawnT = 1.5; flyMat.color.set(FLY_BY[g.cur].color);
    say('Fly rod up', 2.2, 'good', `${FLY_BY[g.cur].name} on the leader.${fishable(player.position.x, player.position.z) ? ' Watch the water for tails and wakes.' : ' Bonefish, permit and tarpon come onto the seagrass flats of the Tangle Isles.'}`);
    note('enter'); return true;
  }
  function leave(why = '') {
    if (!api.on) return;
    if (raw === 'landed' && !landed.decided) decide(true);
    clearFight(); for (const f of fishes) dropFish(f); fishes.length = 0;
    api.on = false; api.active = false; setRaw('off');
    ribbon.visible = false; kitMesh.visible = false; flyMesh.visible = false; card.style.display = 'none';
    setShow(panel, 'panel', false); setShow(chip, 'chipOn', false);
    rodState.phase = 'idle'; rodState.tension = 0; rodState.lineOut = 0; rodState.reel = 0; rodState.linePull = null;
    note('leave' + (why ? ':' + why : ''));
  }
  function showPanelNow() { panelHold = 3.5; }
  let panelHold = 0;
  api.enter = enter; api.leave = leave;

  // E: take up the fly rod (when nothing else is near), tie on the next fly while the line is in, let a landed fish go
  const inter = {
    id: 'fly-rod', r: 1.2, region: '*',   // it follows you: it answers in every region (regiongate.js)
    get x() { return player ? player.position.x : 0; }, get z() { return player ? player.position.z : 0; },
    get label() {
      if (!api.on) return 'E take up the fly rod';
      if (raw === 'landed') return 'E let it go';
      const n = nextFly(G()); return n ? `E tie on the ${lower(FLY_BY[n].name)}` : 'E fly rod';
    },
    enabled() {
      if (!player || player.mode !== 'walk' || player.indoors || player.tool !== 'rod') return false;
      if (api.on) {
        if (raw === 'landed') return landed.rule === 'choice' && !landed.decided;
        if (raw !== 'idle' || !nextFly(G())) return false;
      } else {
        const g = G(); if (!g.rod) return false;
        const fz = get('fishing'); if (fz && fz.active) return false;
        const x = player.position.x, z = player.position.z;
        if (depthAt(x, z) <= 0.05 && standing(x, z).toWater > FLY.wade.beach) return false;
      }
      return !othersNear();
    },
    use() {
      if (!api.on) return enter();
      if (raw === 'landed') return decide(false);
      const n = nextFly(G()); if (n) { G().cur = n; flyMat.color.set(FLY_BY[n].color); say(`Tied on the ${lower(FLY_BY[n].name)}`, 2.4, '', FLY_BY[n].desc); note('tie:' + n); }
      return true;
    },
  };
  function othersNear() {
    if (!state.interactables) return false;
    const x = inter.x, z = inter.z;
    for (const it of state.interactables) { if (it === inter || !here(it)) continue; if (it.enabled && !it.enabled()) continue; if (Math.hypot(x - it.x, z - it.z) <= it.r) return true; }
    return false;
  }
  if (state.addInteractable) state.addInteractable(inter);

  // ------------------------------------------------------------------ sight fish: tailing, cruising, rolling
  function spawnFish(id, opts = {}) {
    const S = FLY.species[id], m = meshOf(id); if (!S || !m) return null;
    const slot = m.used.indexOf(null); if (slot < 0) return null;
    const sp = m.sp, L = (sp.length ?? 0.6) * rand(0.82, 1.15);
    const a = opts.heading ?? rand(0, Math.PI * 2);
    const f = { id, sp, m, slot, S, x: opts.x, z: opts.z, hx: Math.sin(a), hz: Math.cos(a), show: opts.show ?? S.show, wary: S.wary, lead: S.lead, len: L,
      mode: 'show', t: 0, life: opts.life ?? rand(FLY.spawn.life[0], FLY.spawn.life[1]), interest: 0, ph: Math.random() * 6, tailUp: 0, cycle: rand(0, 4), ringT: 0, yaw: a,
      turn: 0, speed: S.speed, gone: 0, y: 0, pitch: 0, roll: 0, seenAt: 0 };
    m.used[slot] = f; fishes.push(f); note('show:' + id + ':' + f.show);
    return f;
  }
  function dropFish(f) { if (f.m.used[f.slot] === f) { f.m.used[f.slot] = null; f.m.mesh.setMatrixAt(f.slot, ZERO); f.m.dirty = true; } }
  function trySpawn(t) {
    if (dbg.noSpawn || fishes.length >= FLY.spawn.max) return;
    const px = player.position.x, pz = player.position.z;
    if (!fishable(px, pz)) return;
    const mouth = mouthNear(px, pz), id = pickShow(hourNow(), mouth, Math.random()); if (!id) return;
    const S = FLY.species[id];
    for (let k = 0; k < 14; k++) {
      const a = (raw === 'idle' ? player.facing : castYaw) + rand(-1.3, 1.3), r = rand(FLY.spawn.near, FLY.spawn.far), x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r;
      const d = depthAt(x, z); if (d < S.depth[0] || d > S.depth[1]) continue;
      // tailers work along the flat across your front; cruisers and rollers come past it
      const head = a + (Math.random() < 0.5 ? 1 : -1) * rand(1.1, 2.0);
      spawnFish(id, { x, z, heading: head }); return;
    }
  }
  // A fish bears so much and no more: every false cast over it and every hurried step adds to its fright, and stillness wears it off
  // (in the update). Half way there it stops feeding and its tail goes down, which is the warning to stop.
  const SCARE = 0.45, CALM = 0.03;   // fright it bears, and what it loses a second
  function scare(f, by) { f.scare = (f.scare ?? 0) + by; if (f.scare > SCARE * 0.5) f.tailUp = 0; return f.scare >= SCARE; }
  function spook(f, why) {
    if (f.mode === 'spooked' || f.mode === 'hooked') return;
    f.mode = 'spooked'; f.t = 0; f.speed = 3.4;
    const dx = f.x - player.position.x, dz = f.z - player.position.z, d = Math.hypot(dx, dz) || 1;
    const away = Math.atan2(dx / d, dz / d) + rand(-0.6, 0.6); f.hx = Math.sin(away); f.hz = Math.cos(away);
    for (let i = 0; i < 3; i++) ring(f.x + f.hx * i * 0.6, f.z + f.hz * i * 0.6, 0.6 + 0.3 * i, 0.7, 1.0);
    try { sfx.splash(0.35); } catch (e) { /* sound is a nicety */ }
    G().spooked++; note('spook:' + f.id + ':' + why);
  }
  const _o = { res: 'unseen', q: 0 };
  function updateFish(dt, t) {
    const px = player.position.x, pz = player.position.z;
    const speed = wadeSpeed;
    for (let i = fishes.length - 1; i >= 0; i--) {
      const f = fishes[i], S = f.S;
      if (f.scare) f.scare = Math.max(0, f.scare - CALM * dt);
      f.t += dt; f.ph += dt * 6.2832 * 1.2 * (f.mode === 'spooked' ? 3 : 1);
      if (f.mode === 'hooked') continue;
      const d = Math.hypot(f.x - px, f.z - pz);
      // wading hard at a fish pushes a bow wave that spooks it
      if (f.mode !== 'spooked' && scare(f, wadeSpook(f, d, speed) * dt)) spook(f, 'wading');
      if (f.mode === 'show' && f.t > f.life) { f.mode = 'leave'; f.t = 0; }
      let v = f.speed;
      if (f.mode === 'show') {
        // tailers drift slowly and turn as they feed, cruisers hold a course with gentle bends, rollers keep coming
        if (f.show === 'tail') { f.cycle -= dt; if (f.cycle <= 0) { f.tailUp = f.tailUp > 0 || (f.scare ?? 0) > SCARE * 0.5 ? 0 : 1; f.cycle = f.tailUp ? rand(2.2, 4.2) : rand(1, 2.4); } v = f.tailUp ? 0.12 : S.speed; f.turn += rand(-0.6, 0.6) * dt; }
        else f.turn += rand(-0.25, 0.25) * dt;
        f.turn = clamp(f.turn, -0.4, 0.4);
        const a = Math.atan2(f.hx, f.hz) + f.turn * dt; f.hx = Math.sin(a); f.hz = Math.cos(a);
      } else if (f.mode === 'follow' || f.mode === 'take') {
        const dx = fl.x - f.x, dz = fl.z - f.z, dd = Math.hypot(dx, dz) || 1, a0 = Math.atan2(f.hx, f.hz), a1 = Math.atan2(dx / dd, dz / dd);
        const a = a0 + clamp(wrap(a1 - a0), -2.5 * dt, 2.5 * dt); f.hx = Math.sin(a); f.hz = Math.cos(a);
        v = f.mode === 'take' ? 0 : clamp((dd - 0.45) * 1.4, 0, 1.3);
        if (f.mode === 'follow') {
          f.interest = interestSitting(f.interest, fl.sinceStrip, dt, f.match, FLY_BY[G().cur]?.still ?? 0.3);
          if (f.interest < FLY.strip.give && f.t > 1.2) { f.mode = 'leave'; f.t = 0; tracked = tracked === f ? null : tracked; say(`The ${lower(f.sp.name)} turned away from the fly`, 2.4, 'warn', FLY_BY[G().cur]?.still >= 0.9 ? 'Let the crab fly sit after each strip.' : 'Keep it moving with steady strips.'); note('refuse:' + f.id); }
          else if (f.interest >= FLY.strip.eatAt && dd < 0.7 && raw === 'fishing') beginTake(f);
        }
      } else if (f.mode === 'leave' || f.mode === 'spooked') {
        f.gone += dt * (f.mode === 'spooked' ? 0.9 : 0.25);
        if (f.mode === 'spooked' && Math.random() < dt * 4) ring(f.x, f.z, 0.5, 0.45, 0.8);
        if (f.gone > 1) { dropFish(f); fishes.splice(i, 1); if (tracked === f) tracked = null; continue; }
      }
      // stay in water of a fair depth: turn back from the beach and from deep water
      const nx = f.x + f.hx * v * dt, nz = f.z + f.hz * v * dt, nd = depthAt(nx, nz);
      if (nd < 0.28 || (f.mode === 'show' && nd > S.depth[1] + 0.6)) { const a = Math.atan2(f.hx, f.hz) + Math.PI * 0.6; f.hx = Math.sin(a); f.hz = Math.cos(a); }
      else { f.x = nx; f.z = nz; }
      f.yaw += wrap(Math.atan2(f.hx, f.hz) - f.yaw) * Math.min(1, dt * 4);
      // how it shows
      const sy = surf(f.x, f.z, t), wd = depthAt(f.x, f.z), fade = f.mode === 'spooked' || f.mode === 'leave' ? 1 + f.gone * 1.2 : 1;
      let y = sy - Math.min(0.32, wd * 0.5), pitch = 0, roll = 0;
      if (f.show === 'tail' && f.mode === 'show') {
        const up = f.tailUp ? 1 : 0; f.pitch += ((up ? -0.95 : -0.15) - f.pitch) * Math.min(1, dt * 3); pitch = f.pitch;
        y = Math.max(sy - wd + 0.12, sy - (up ? 0.5 * f.len * Math.sin(-pitch) - 0.03 : 0.3));   // nose down, the tail just out of the water
        f.ringT -= dt; if (up && f.ringT <= 0) { f.ringT = rand(0.5, 0.9); ring(f.x - f.hx * f.len * 0.4, f.z - f.hz * f.len * 0.4, 0.35, 0.5, 1.1); }
      } else if (f.show === 'roll' && f.mode === 'show') {
        const rp = (f.t % 7.5) / 7.5, rollUp = rp > 0.82 ? Math.sin((rp - 0.82) / 0.18 * Math.PI) : 0;
        y = sy - 0.75 + 0.85 * rollUp; pitch = 0.5 * Math.cos((rp - 0.82) / 0.18 * Math.PI) * (rollUp > 0 ? 1 : 0); roll = 0.2 * rollUp;
        if (rollUp > 0.6 && f.ringT <= 0) { f.ringT = 2; ring(f.x, f.z, 1.2, 0.8, 1.6); } f.ringT -= dt;
      } else if (f.mode === 'take') {
        pitch = f.show === 'tail' ? -0.8 : -0.35; y = Math.max(sy - wd + 0.1, sy - 0.35);
      } else {
        y = sy - (f.id === 'needlefish' ? 0.08 : Math.min(0.3, wd * 0.45)) - (fade - 1) * 0.5;
        f.ringT -= dt; if (f.ringT <= 0 && v > 0.3) { f.ringT = rand(0.35, 0.6); ring(f.x + f.hx * 0.4, f.z + f.hz * 0.4, 0.3, 0.32, 0.9); }   // nervous water ahead of a cruising fish
      }
      f.y = y;
      drawFish(f.m, f.slot, f.x, y, f.z, f.yaw, pitch, roll, f.len, f.mode === 'spooked' ? 1.6 : f.tailUp && f.mode === 'show' ? 0.4 : 1, f.ph);
    }
  }

  // ------------------------------------------------------------------ the rod and the line, built every frame
  const U = new THREE.Vector3(), D = new THREE.Vector3(), B = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  function placeRod(dt, elevT, w = 9) {
    { const n = Math.max(1, Math.ceil(dt * 120)), hs = dt / n; for (let i = 0; i < n; i++) { elevV += (w * w * (elevT - elev) - 2 * w * elevV) * hs; elev += elevV * hs; } }
    D.set(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev));
    // the blank flexes against the stroke (casting) or toward the fish (fighting)
    B.set(0, 0, 0);
    if (raw === 'fight' || raw === 'take') { if (raw === 'fight') _a.set(F.x, hook.y, F.z); else _a.set(fl.x, fl.y, fl.z); _a.sub(hand); B.copy(_a).addScaledVector(D, -_a.dot(D)); if (B.lengthSq() > 1e-6) B.normalize(); bendAmt += ((raw === 'fight' ? 0.28 + 0.5 * F.T : 0.2) - bendAmt) * Math.min(1, dt * 8); }
    else { B.set(-Math.sin(yaw) * Math.sin(elev), Math.cos(elev), -Math.cos(yaw) * Math.sin(elev)).multiplyScalar(Math.sign(-elevV) || 1); bendAmt += (clamp(Math.abs(elevV) * 0.07, 0, 0.35) - bendAmt) * Math.min(1, dt * 10); }
    const L = FLY.rod.len, vis = clamp(camera.position.distanceTo(hand) / 8, 1, 2.4);
    for (let i = 0; i < ROD_N; i++) {
      const s = i / (ROD_N - 1), along = -0.3 + (L + 0.3) * s, flex = Math.max(0, along / L);
      _a.copy(hand).addScaledVector(D, along).addScaledVector(B, bendAmt * flex * flex * L * 0.35);
      P[i * 3] = _a.x; P[i * 3 + 1] = _a.y; P[i * 3 + 2] = _a.z;
      W[i] = lerp(0.011, 0.0035, s) * vis;
      const c = s < 0.1 || (i % 3 === 0 && s < 0.9) ? COL.wrap : COL.cane;
      C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
    }
    butt.set(P[0], P[1], P[2]); tip.set(P[(ROD_N - 1) * 3], P[(ROD_N - 1) * 3 + 1], P[(ROD_N - 1) * 3 + 2]);
    kitMesh.position.copy(hand); kitMesh.quaternion.setFromEuler(_e.set(-elev, yaw, 0, 'YXZ')); kitMesh.scale.set(Math.min(vis, 1.6), Math.min(vis, 1.6), 1); kitMesh.visible = true;   // (the reel always hangs under the rod, whichever way he looks)
    crank.rotation.x += rodState.reel * Math.PI * 2 * dt; crank.updateWorldMatrix(true, false); rodState.reelHandle.set(0.022, -0.033, 0).applyMatrix4(crank.matrixWorld); rodState.reelAxis.set(1, 0, 0).applyQuaternion(kitMesh.quaternion); rodState.fore.copy(hand).addScaledVector(D, 0.19); rodState.dir.copy(D); rodState.pitch = elev; rodState.side = raw === 'fight' ? F.side || 0 : 0; rodState.lift = raw === 'fight' ? F.lift || 0 : 0;
    rodState.bend = bendAmt;
    return vis;
  }
  /** Write line point j (0 at the tip .. LINE_N - 1 at the fly). */
  function lp(j, x, y, z) { const k = (ROD_N + j) * 3; P[k] = x; P[k + 1] = y; P[k + 2] = z; }
  function lineColours(vis, wetFrom = 2, backing = 0) {
    const lead = FLY.line.len > 0 ? 2.7 / Math.max(3, lineLen) : 0;
    for (let j = 0; j < LINE_N; j++) {
      const u = j / (LINE_N - 1), k = (ROD_N + j) * 3;
      const c = u < backing ? COL.backing : u > 1 - lead ? COL.leader : u > wetFrom ? COL.wet : COL.line;
      C[k] = c.r; C[k + 1] = c.g; C[k + 2] = c.b; W[ROD_N + j] = (u > 1 - lead ? 0.0035 : 0.0065) * vis;
    }
  }
  let lineLen = 0;
  /** The false cast and the shoot: an unrolling loop. dir: +1 the forward cast, -1 the back cast; p: how far it has unrolled. */
  function loopLine(Lc, dir, p, rise, t) {
    const sx = Math.sin(castYaw) * dir, sz = Math.cos(castYaw) * dir;
    const r = 0.28 + 0.015 * Lc, a = p * Lc, low = Math.max(0, Lc - a - Math.PI * r);
    const total = a + Math.PI * r + low;
    const tx = tip.x, ty = tip.y, tz = tip.z;
    for (let j = 0; j < LINE_N; j++) {
      const s = (j / (LINE_N - 1)) * total;
      let x, y, z;
      if (s <= a) { x = tx + sx * s; z = tz + sz * s; y = ty + rise * s; }
      else if (s <= a + Math.PI * r) {
        const th = (s - a) / r;   // round the loop, bottom to top: the rod leg is underneath, the fly leg rolls over it
        x = tx + sx * (a + Math.sin(th) * r); z = tz + sz * (a + Math.sin(th) * r); y = ty + rise * a + r - Math.cos(th) * r;
      } else {
        const b = s - a - Math.PI * r;   // the upper (fly) leg, still travelling, back toward the fly
        x = tx + sx * (a - b); z = tz + sz * (a - b);
        const q = b / Math.max(1, low), sag = 0.02 * q * q * low;
        y = ty + rise * (a - b) + 2 * r - sag;
      }
      const g = surf(x, z, t) + 0.05; if (y < g) y = g;
      lp(j, x, y, z);
    }
    lineLen = Lc;
  }
  /** The line on the water: from the tip down to the water a short way out, then along the top to the fly (a little slack bow). */
  function waterLine(ex, ey, ez, slack, t) {
    const tx = tip.x, ty = tip.y, tz = tip.z, dx = ex - tx, dz = ez - tz, d = Math.hypot(dx, dz) || 1;
    const qx = tx + dx / d * Math.min(2.2, d * 0.4), qz = tz + dz / d * Math.min(2.2, d * 0.4), qy = surf(qx, qz, t);
    const nx = -dz / d, nz = dx / d, AIR = 10;
    for (let j = 0; j < LINE_N; j++) {
      let x, y, z;
      if (j < AIR) { const u = j / AIR; x = lerp(tx, qx, u); z = lerp(tz, qz, u); y = lerp(ty, qy, u) - 0.25 * 4 * u * (1 - u); }
      else { const u = (j - AIR) / (LINE_N - 1 - AIR), b = 4 * u * (1 - u) * slack; x = lerp(qx, ex, u) + nx * b; z = lerp(qz, ez, u) + nz * b; y = u < 1 ? surf(x, z, t) + 0.012 : ey; }
      lp(j, x, y, z);
    }
    lineLen = d;
  }
  /** A tight line to a fish: tip to where it enters the water, then down to the fish. */
  function tightLine(ex, ey, ez, T, t) {
    const tx = tip.x, ty = tip.y, tz = tip.z, d = Math.hypot(ex - tx, ez - tz);
    const sag = clamp((1 - T) * (1 - T) * d * 0.1, 0, 2.5);
    for (let j = 0; j < LINE_N; j++) {
      const u = j / (LINE_N - 1), b = 4 * u * (1 - u);
      const x = lerp(tx, ex, u), z = lerp(tz, ez, u); let y = lerp(ty, ey, u) - sag * b;
      const s = surf(x, z, t); if (y < s && u < 0.9) y = Math.max(y, s - 0.04 - (u - 0.6) * 2 * Math.max(0, s - ey));
      lp(j, x, y, z);
    }
  }
  function hangLine(t) {   // line in: the fly hooked in the keeper by the grip, a loop of line hanging from the tip
    for (let j = 0; j < LINE_N; j++) {
      const u = j / (LINE_N - 1), b = Math.sin(u * Math.PI);
      lp(j, lerp(tip.x, hand.x, u), lerp(tip.y, hand.y + 0.25, u) - 0.5 * b, lerp(tip.z, hand.z, u));
    }
    lineLen = 0;
  }
  const camP = new THREE.Vector3();
  function writeRibbon() {
    camP.copy(camera.position); writeStrip(0, ROD_N); writeStrip(ROD_N, LINE_N); ribbon.visible = true;
  }
  function writeStrip(lo, n) {
    const hi = lo + n - 1;
    for (let i = lo; i <= hi; i++) {
      const a = Math.max(lo, i - 1) * 3, b = Math.min(hi, i + 1) * 3, k = i * 3;
      _a.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]);
      _b.set(P[k] - camP.x, P[k + 1] - camP.y, P[k + 2] - camP.z);
      _c.crossVectors(_a, _b); const l = _c.length(); if (l > 1e-9) _c.multiplyScalar(W[i] / l); else _c.set(W[i], 0, 0);
      const o = i * 6;
      ribPos[o] = P[k] + _c.x; ribPos[o + 1] = P[k + 1] + _c.y; ribPos[o + 2] = P[k + 2] + _c.z;
      ribPos[o + 3] = P[k] - _c.x; ribPos[o + 4] = P[k + 1] - _c.y; ribPos[o + 5] = P[k + 2] - _c.z;
      ribCol[o] = ribCol[o + 3] = C[k]; ribCol[o + 1] = ribCol[o + 4] = C[k + 1]; ribCol[o + 2] = ribCol[o + 5] = C[k + 2];
    }
    ribGeo.attributes.position.needsUpdate = true; ribGeo.attributes.color.needsUpdate = true;
  }

  // ------------------------------------------------------------------ the free hand has the line (rodhold.js): it hauls on the power strokes, pulls at each strip and holds on when a fish eats
  let pull = 0, coil = 0;
  const _g = new THREE.Vector3(), _r = new THREE.Vector3();
  function lineHand(dt, held) {
    const has = raw === 'false' || raw === 'shoot' || raw === 'lay' || raw === 'fishing' || raw === 'take';
    const want = raw === 'false' ? clamp(Math.abs(elevV) * 0.22 - 0.1, 0, 0.8) : raw === 'fishing' ? (held && heldT > 0.45 ? ((heldT * 2.4) % 1 < 0.45 ? 1 : 0) : fl.sinceStrip < 0.2 ? 1 : 0) : raw === 'take' ? (held ? 1 : 0.15) : 0;
    pull += clamp(want - pull, -dt / 0.24, dt / 0.13); if (!has) pull = 0;
    coil += clamp((raw === 'fishing' || raw === 'take' ? Math.min(0.5, 0.12 + fl.strips * 0.06 + fl.fast * 0.2) : has ? 0.1 : 0) - coil, -dt * 1.2, dt * 0.8);   // what he has stripped in hangs in a loop under his hand
    rodState.linePull = has ? pull : null; handLine(null, 0);
  }
  /** The line from the reel to the first guide, through the hand that has it (at: world; k: how far it has it, 0..1). */
  function handLine(at, k) {
    const o = ROD_N + LINE_N, c = COL.line, vis = W[ROD_N], N = 10; _g.copy(hand).addScaledVector(D, 0.62).addScaledVector(kitUp, -0.03); _r.set(0, -0.012, 0.062).applyMatrix4(kitMesh.matrixWorld);
    for (let j = 0; j < HAND_N; j++) {
      const q = (o + j) * 3, s = j < N ? j / (N - 1) : (j - N + 1) / (HAND_N - N); _a.lerpVectors(_r, _g, j / (HAND_N - 1));
      if (at && k > 0) { if (j < N) { _b.lerpVectors(_r, at, s); _b.y -= coil * 4 * s * (1 - s); } else _b.lerpVectors(at, _g, s); _a.lerp(_b, k); }
      P[q] = _a.x; P[q + 1] = _a.y; P[q + 2] = _a.z; C[q] = c.r; C[q + 1] = c.g; C[q + 2] = c.b; W[o + j] = Math.min(vis, 0.0065 * 1.6) * 0.7;
    }
    writeStrip(o, HAND_N);
  }
  const kitUp = new THREE.Vector3(); rodState.onLine = handLine;

  // ------------------------------------------------------------------ the cast
  const _hit = new THREE.Vector3();
  /** Where the angler is aiming on the water: the crosshair ray, the cursor, or straight ahead as far as the line reaches. */
  function aimPoint(ctx, out) {
    if (dbg.aimAt) return out.set(dbg.aimAt.x, 0, dbg.aimAt.z);
    const R = ctx.aimRay;
    if (R && R.direction && R.direction.y < -0.02) { const k = (0 - R.origin.y) / R.direction.y; return out.set(R.origin.x + R.direction.x * k, 0, R.origin.z + R.direction.z * k); }
    if (ctx.aim) return out.set(ctx.aim.x, 0, ctx.aim.z);
    const r = castReach(cast.carried); return out.set(hand.x + Math.sin(ctx.facing) * r, 0, hand.z + Math.cos(ctx.facing) * r);
  }
  function startFalse(ctx) {
    cast.t = 0; cast.u = 0; cast.lastU = 0; cast.n = 0; cast.carried = FLY.line.start;
    aimPoint(ctx, _hit); castYaw = Math.atan2(_hit.x - hand.x, _hit.z - hand.z);
    setRaw('false'); G().casts++; say('', 0);
  }
  function shoot(ctx) {
    aimPoint(ctx, _hit);
    const dx = _hit.x - hand.x, dz = _hit.z - hand.z, d = Math.hypot(dx, dz);
    castYaw = d > 0.5 ? Math.atan2(dx, dz) : castYaw;
    const pc = presentCast(d, cast.carried, cast.u);
    cast.kind = pc.kind; cast.dist = pc.dist; cast.splash = pc.splash;
    let ox = 0, oz = 0;
    if (!dbg.trueCast) {
      const w = ocean?.wind, cs = castSolve(pc.kind === 'clean' ? 1 : 0.6, 0, pc.dist, castYaw, w ? { speed: w.speed, dir: w.dir } : null, 1, () => 0);
      ox = cs.wx * 0.6; oz = cs.wz * 0.6;
      const side = pc.kind === 'early' ? 1 : pc.kind === 'late' ? -1 : 0;   // let go in time it lands on the mark, wind apart; too soon it swings off to the right, too late to the left
      ox -= Math.cos(castYaw) * side * pc.scatter; oz += Math.sin(castYaw) * side * pc.scatter;
    }
    cast.tx = hand.x + Math.sin(castYaw) * pc.dist + ox; cast.tz = hand.z + Math.cos(castYaw) * pc.dist + oz;
    if (depthAt(cast.tx, cast.tz) < 0.05) { // short of dry land: it lands at the water's edge
      for (let k = 1; k <= 20; k++) { const r = pc.dist * (1 - k / 20); const x = hand.x + Math.sin(castYaw) * r, z = hand.z + Math.cos(castYaw) * r; if (depthAt(x, z) >= 0.05 || k === 20) { cast.tx = x; cast.tz = z; break; } }
    }
    cast.from = cast.carried; cast.dur = 0.32 + cast.dist * 0.014; cast.flyId = G().cur;
    setRaw('shoot');
    try { sfx.cast(0.35 + 0.4 * (pc.kind === 'clean' ? 1 : 0.5)); } catch (e) { /* sound is a nicety */ }
    note(`cast:${pc.kind}:${pc.dist.toFixed(1)}:${pc.splash.toFixed(2)}`);
  }
  function present(t) {
    fl.x = cast.tx; fl.z = cast.tz; fl.depth = 0; fl.sinceStrip = 0; fl.strips = 0; fl.landT = 0; fl.fast = 0;
    const sy = surf(fl.x, fl.z, t); fl.y = sy;
    ring(fl.x, fl.z, 0.35 + 1.1 * cast.splash, 0.35 + 0.6 * cast.splash, 1.1);
    if (cast.splash > 0.5) ring(fl.x, fl.z, 0.9 + cast.splash, 0.5, 1.4);
    try { sfx.plop(0.25 + 0.7 * cast.splash); } catch (e) { /* sound is a nicety */ }
    // what the fish make of it
    const res = { spooked: [], lined: [], seen: [] };
    for (const f of fishes) {
      if (f.mode !== 'show' && f.mode !== 'follow') continue;
      judgeCast(f, fl.x, fl.z, cast.splash, hand.x, hand.z, _o);
      if (_o.res === 'spooked' || _o.res === 'lined') { spook(f, _o.res); res[_o.res].push(f); }
      else if (_o.res === 'seen') { f.mode = 'follow'; f.t = 0; f.match = flyMatch(f.id, G().cur); f.interest = Math.max(f.interest, FLY.strip.seen * _o.q + 0.2 * f.match); f.seenAt = _o.q; res.seen.push(f); note(`seen:${f.id}:${_o.q.toFixed(2)}`); }
    }
    dbg.lastCast = { kind: cast.kind, dist: cast.dist, splash: cast.splash, x: fl.x, z: fl.z, spooked: res.spooked.length, lined: res.lined.length, seen: res.seen.length };
    const R = cast.kind;
    if (res.lined.length) say(`You lined the ${lower(res.lined[0].sp.name)}`, 2.8, 'warn', 'The line fell across it. Cast so only the leader lands near the fish.');
    else if (res.spooked.length) say(cast.splash > 0.45 ? 'The splash spooked it' : 'Right on its head. It bolted', 2.8, 'warn', cast.splash > 0.45 ? (R === 'late' ? 'You let go late and the line slapped down. Let go as the rod comes forward.' : R === 'pile' ? 'You let go on the back cast. Let go on the forward stroke.' : 'Lead the fish by a rod length or two.') : 'Lead the fish by a rod length or two.');
    else if (res.seen.length) { tracked = res.seen[0]; say(`The ${lower(res.seen[0].sp.name)} has seen it`, 2.4, 'gold', 'Click to strip. Short pulls, then a pause.'); }
    else say(R === 'clean' ? 'A neat cast' : R === 'pile' ? 'The line piled up' : R === 'early' ? 'A wide, weak loop' : 'The line slapped down', 2, R === 'clean' ? 'good' : 'warn',
      R === 'clean' ? 'Click to strip the fly.' : R === 'pile' ? 'You let go on the back cast. Wait for the forward stroke.' : R === 'early' ? 'You let go too soon on the forward stroke.' : 'You let go too late: the rod had already dropped.');
    setRaw('fishing');
  }

  // ------------------------------------------------------------------ the take, the strike and the fight
  function beginTake(f) {
    tracked = f; f.mode = 'take'; f.t = 0; hook.pressT = -1; hook.held = 0;
    setRaw('take'); ring(fl.x, fl.z, 0.5, 0.5, 0.9);
    try { sfx.bite(); } catch (e) { /* sound is a nicety */ }
    note('take:' + f.id);
  }
  function missTake(why) {
    const f = tracked;
    if (f) { if (why === 'pulled') spook(f, 'pulled'); else { f.mode = 'leave'; f.t = 0; } }
    say(why === 'pulled' ? 'You pulled the fly out of its mouth' : 'It spat the fly out', 2.8, 'warn',
      why === 'pulled' ? 'Hold the button down to strip-strike: a long, firm pull.' : 'Hold the button down as soon as it eats.');
    dbg.lastEnd = 'missed:' + why; note(dbg.lastEnd);
    tracked = null; setRaw('fishing');
  }
  function beginFight(q) {
    const f = tracked, sp = f.sp;
    hook.sp = sp; hook.fish = f; hook.len = f.len; hook.wt = weightOf(sp, f.len); hook.q = q; hook.backing = false; hook.y = f.y;
    f.mode = 'hooked';
    newFight(F, hook.wt, fl.x, fl.z, hand.x, hand.z, Math.random, profileOf(sp), { hook: q, dep: 0.4 });
    env.jumper = (profileOf(sp).jump ?? 0) >= 0.4; env.drag = dragSet; dragShow = 4;
    for (const g of fishes) if (g !== f && g.mode !== 'spooked') spook(g, 'commotion');   // the others go when one is hooked
    setRaw('fight'); lastEv = '';
    ring(fl.x, fl.z, 1.4, 0.8, 1.2);
    try { sfx.hook(q); sfx.splash(0.5); } catch (e) { /* sound is a nicety */ }
    say(q >= 1 ? 'Fish on! A solid strip strike' : 'Fish on! Lightly hooked', 2, 'good', 'Let it run. Hold to reel when it stops.');
    note(`hooked:${sp.id}:${q.toFixed(2)}`);
  }
  function clearFight() { if (hook.fish) { const f = hook.fish; dropFish(f); const i = fishes.indexOf(f); if (i >= 0) fishes.splice(i, 1); } hook.fish = null; hook.sp = null; tracked = null; }
  function useFly() {
    const g = G(), id = g.cur; if (!id) return;
    g.n[id] = Math.max(0, (g.n[id] | 0) - 1);
    if (!g.n[id]) { delete g.n[id]; g.cur = FLIES.find((f) => g.n[f.id] > 0)?.id ?? null; }
    if (g.cur) flyMat.color.set(FLY_BY[g.cur].color);
    state.emit && state.emit('change');
  }
  function endFight(ev) {
    const sp = hook.sp;
    if (ev === 'land') return landFish();
    if (ev === 'snap' || ev === 'cut') {
      useFly();
      say('The leader parted', 3, 'warn', (F.slip > 0 || dragSet > 0.9 ? 'The drag was set too hard. Ease it with the mouse wheel.' : 'Let go of the button while the fish runs.') + ` The ${lower(FLY_BY[cast.flyId]?.name ?? 'fly')} went with it.`);
      try { sfx.lineSnap(); } catch (e) { /* sound is a nicety */ }
    } else say('The hook pulled out', 2.8, 'warn', ev === 'thrown' ? (F.jump >= 0 || lastEv === 'jump' ? 'Let go while it jumps.' : 'Keep the line tight between runs.') : 'Too much pressure on a light hook hold.');
    dbg.lastEnd = ev + ':' + (sp?.id ?? ''); note(dbg.lastEnd);
    const f = hook.fish; if (f) { f.mode = 'spooked'; f.speed = 3.4; f.gone = 0.3; f.t = 0; } hook.fish = null; hook.sp = null; tracked = null;
    setRaw('retract');
  }
  function landFish() {
    const sp = hook.sp, rule = flyRule(sp), g = G();
    landed.sp = sp; landed.len = hook.len; landed.wt = hook.wt; landed.rule = rule; landed.decided = false; landed.kept = false; landed.t = 0;
    g.landed++; setRaw('landed');
    { const f = hook.fish; catchShow.from(F.x, surf(F.x, F.z, lastT) - 0.1, F.z); catchShow.fish({ speciesId: sp.id, length: hook.len, weight: hook.wt }, 60, 'bag'); catchShow.photo(60); if (f) dropFish(f); }
    try { sfx.splash(0.3); } catch (e) { /* sound is a nicety */ }
    const cm = Math.round(hook.len * 100), hz = HAZARD[hazardOf(sp)];
    const ruleBar = `<div class="rule"><i style="width:${clamp(hook.len / Math.max(0.3, sp.length * 1.7), 0.06, 1) * 100}%"></i></div>`;
    if (rule === 'release') {
      decide(false, true);
      card.innerHTML = `<b>${esc(sp.name)}</b><span>${cm} cm · ${fmtKg(hook.wt)}${hz ? ' · ' + hz.card : ''}</span>${ruleBar}<span>${ruleOf(sp) === 'keep' ? 'Not one to eat. Measured, photographed and let go for the catch register.' : 'Not one to keep. Measured, photographed and let go.'}</span>`;
    } else card.innerHTML = `<b>${esc(sp.name)}</b><span>${cm} cm · ${fmtKg(hook.wt)}${hz ? ' · ' + hz.card : ''}</span>${ruleBar}<span>${kbd('Left mouse')} keep it · ${kbd('E')} let it go</span>`;
    card.style.display = 'block';
    try { sfx.shutter(); } catch (e) { /* sound is a nicety */ }
    dbg.lastEnd = 'landed:' + sp.id; note(dbg.lastEnd);
  }
  /** Keep (release = false) or let go. auto: the rules decided. */
  function decide(keep, auto = false) {
    if (landed.decided || !landed.sp) return false;
    landed.decided = true; landed.t = 0; catchShow.done(landed.rule === 'release' ? 3.2 : 1.6, keep && landed.rule === 'choice' ? 'bag' : 'free'); catchShow.photo(keep ? 0 : 3.2);
    const sp = landed.sp, g = G();
    const entry = { speciesId: sp.id, name: sp.name, length: landed.len, weight: landed.wt, method: 'rod', gear: 'fly' };
    if (keep && landed.rule === 'choice') {
      let where = null; try { where = log ? log.add(entry) : null; } catch (e) { console.error(e); }
      landed.kept = !!where; if (where) g.kept++;
      dbg.lastEnd = (where ? 'kept:' : 'nospace:') + sp.id; note(dbg.lastEnd);
      card.style.display = 'none';
      if (!where) swimOff();   // no room: the catch log says so, and it goes back
    } else {
      const rule = ruleOf(sp) === 'keep' ? 'release' : ruleOf(sp);
      try { log && log.addReleased && log.addReleased({ ...entry, rule, how: 'hand', photo: true, voluntary: !auto }); } catch (e) { console.error(e); }
      g.released++;
      dbg.lastEnd = 'released:' + sp.id + (auto ? ':rule' : ':chosen'); note(dbg.lastEnd);
      if (!auto) { card.innerHTML = `<b>${esc(sp.name)}</b><span>${Math.round(landed.len * 100)} cm · ${fmtKg(landed.wt)}</span><span>Let go. It swam off across the flat.</span>`; }
      swimOff();
    }
    state.save && state.save();
    return true;
  }

  function swimOff() {   // a fish let go swims off from your feet
    const f = hook.fish; if (!f) return; const i = fishes.indexOf(f);   // (catchshow.js lets it go from his hand when its size has been read)
    dropFish(f); if (i >= 0) fishes.splice(i, 1); hook.fish = null;
  }
  function flushMeshes() {
    for (const m of meshes.values()) if (m.dirty) {
      m.dirty = false; m.mesh.instanceMatrix.needsUpdate = true; m.swim.needsUpdate = true; m.mesh.visible = m.used.some((x) => x);
    }
  }

  // ------------------------------------------------------------------ per frame
  const _aim = new THREE.Vector3();
  api.update = function update(dt, t, ctx) {
    dt = clamp(dt, 0, 0.05); lastCtx = ctx; lastT = t; st += dt; if (raw !== 'fight' && api.on) rodHand.update(dt, false, ctx, 0); heldT = ctx.held ? heldT + dt : 0;
    wadeSpeed = player ? Math.hypot(player.velocity.x, player.velocity.z) : 0;
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) { msg = ''; msgSub = ''; msgTone = ''; } }
    if (panelHold > 0) panelHold -= dt;
   
    api.castBack = api.on && FLY.cam.raw.includes(raw);
    if (!api.on) { if (panelHold > 0) updateUI(dt, ctx); else { setShow(panel, 'panel', false); } return; }
    // put away: another tool chosen, out of the water, off your feet
    const pk = ctx.pressed;
    if ((pk && (heldKey(pk, 'spear') || heldKey(pk, 'rod'))) || !player || player.mode !== 'walk' || player.indoors || player.tool !== 'rod') { leave('tool'); return; }
    hand.copy(ctx.origin);
    const s = standing(player.position.x, player.position.z);
    if (raw === 'idle' && s.depth <= 0 && s.toWater > FLY.wade.beach + 4) { leave('ashore'); say('You put the fly rod away', 2); panelHold = 2; return; }
    // fish
    spawnT -= dt; if (spawnT <= 0) { spawnT = rand(FLY.spawn.every[0], FLY.spawn.every[1]); trySpawn(t); }
    updateFish(dt, t);
    lineWater(dt, t);
    if (ctx.cancel && raw !== 'idle' && raw !== 'landed' && raw !== 'retract') {
      if (raw === 'fight') { const f = hook.fish; if (f) { f.mode = 'spooked'; f.speed = 3; f.gone = 0.3; } hook.fish = null; hook.sp = null; say('You let the fish go', 2); dbg.lastEnd = 'cancel'; }
      setRaw('retract');
    }
    const press = ctx.press, held = ctx.held, rel = ctx.release || (!held && raw === 'false');
    let elevT = FLY.rod.rest, w = 8, vis = 1, armPower = 0;
    yaw += wrap((raw === 'idle' ? ctx.facing : castYaw) - yaw) * Math.min(1, dt * (raw === 'false' ? 6 : 9));
    switch (raw) {
      case 'idle': {
        if (press) { if (s.err) { say(s.err, 2.6, 'warn'); note('blocked:' + (s.depth > 0 ? 'deep' : 'dry')); } else startFalse(ctx); }
        elevT = FLY.rod.rest + 0.02 * Math.sin(t * 1.6);
        vis = placeRod(dt, elevT); hangLine(t); lineColours(vis, 2);
        flyMesh.visible = false; api.active = false; break;
      }
      case 'false': {
        cast.t += dt; const u = strokePhase(cast.t);
        if (u < cast.lastU) {   // a forward stroke ended: the loop turned over in front, more line goes out
          cast.n++; cast.carried = carriedAfter(cast.n);
          try { sfx.cast(0.18); } catch (e) { /* sound is a nicety */ }
          for (const f of fishes) if ((f.mode === 'show' || f.mode === 'follow') && scare(f, falseCastSpook(f, hand.x, hand.z, Math.sin(castYaw), Math.cos(castYaw)))) spook(f, 'false-cast');
          note('false:' + cast.n);
        }
        cast.lastU = u; cast.u = u;
        aimPoint(ctx, _aim); { const a = Math.atan2(_aim.x - hand.x, _aim.z - hand.z); castYaw += wrap(a - castYaw) * Math.min(1, dt * 4); }
        elevT = rodElevation(u); w = 16; armPower = clamp((elev - FLY.rod.fwd) / (FLY.rod.back - FLY.rod.fwd), 0, 1);
        vis = placeRod(dt, elevT, w);
        const dir = u < 0.5 ? -1 : 1, p = loopProgress(u);
        loopLine(cast.carried, dir, p, dir < 0 ? 0.12 : -0.03, t); lineColours(vis, 2);
        if (rel) shoot(ctx);
        api.active = true; break;
      }
      case 'shoot': {
        const p = clamp(stT() / cast.dur, 0, 1);
        elevT = cast.kind === 'late' ? 0.15 : FLY.rod.fwd - 0.25 * p; w = 14;
        vis = placeRod(dt, elevT, w);
        const Lc = lerp(cast.from, cast.dist, ease(p));
        if (cast.kind === 'pile') loopLine(Lc * (0.6 + 0.4 * p), 1, p * 0.6, -0.1, t);
        else loopLine(Lc, 1, p, -0.06 - (cast.kind === 'late' ? 0.05 : 0), t);
        lineColours(vis, 2);
        if (p >= 1) { setRaw('lay'); for (let j = 0; j < LINE_N; j++) { const k = (ROD_N + j) * 3; layFrom[j * 3] = P[k]; layFrom[j * 3 + 1] = P[k + 1]; layFrom[j * 3 + 2] = P[k + 2]; } }
        api.active = true; break;
      }
      case 'lay': {
        const k = ease(stT() / FLY.line.lay);
        vis = placeRod(dt, 0.35, 8);
        waterLine(cast.tx, surf(cast.tx, cast.tz, t), cast.tz, 0.6 * (cast.kind === 'clean' ? 0.3 : 1), t);
        for (let j = 0; j < LINE_N; j++) { const q = (ROD_N + j) * 3; P[q] = lerp(layFrom[j * 3], P[q], k); P[q + 1] = lerp(layFrom[j * 3 + 1], P[q + 1], k); P[q + 2] = lerp(layFrom[j * 3 + 2], P[q + 2], k); }
        lineColours(vis, 2);
        if (k >= 1) { for (let j = 12; j < LINE_N; j += 3) { const q = (ROD_N + j) * 3; touch.ring(P[q], P[q + 2], 0.14 + 0.1 * cast.splash, 0.9, 0.6); } if (cast.splash > 0.5) touch.splash(cast.tx, surf(cast.tx, cast.tz, t), cast.tz, 5, 0.8, 0.5, 0.05); present(t); }
        api.active = true; break;
      }
      case 'fishing': {
        fl.sinceStrip += dt;
        const item = FLY_BY[G().cur] ?? FLIES[0], wd = depthAt(fl.x, fl.z);
        fl.depth = Math.min(fl.depth + item.sink * dt, Math.max(0.02, wd - 0.04));
        if (press) {   // a strip: the fly darts toward you
          const gap = fl.sinceStrip; fl.sinceStrip = 0; fl.strips++;
          stripFly(FLY.strip.len);
          for (const f of fishes) {
            if (f.mode === 'follow') { f.interest = interestOnStrip(f.interest, gap, f.match); note(`strip:${gap.toFixed(2)}:${f.interest.toFixed(2)}`); }
            else if (f.mode === 'show') { judgeCast(f, fl.x, fl.z, 0, hand.x, hand.z, _o); if (_o.res === 'seen' && _o.q > 0.25) { f.mode = 'follow'; f.t = 0; f.match = flyMatch(f.id, G().cur); f.interest = FLY.strip.seen * _o.q; tracked = tracked ?? f; note('notice:' + f.id); } }
          }
          ring(fl.x, fl.z, 0.18, 0.25, 0.6);
          try { sfx.plop(0.08); } catch (e) { /* sound is a nicety */ }
        }
        if (held && heldT > 0.45) { fl.fast += dt; stripFly(1.6 * dt); for (const f of fishes) if (f.mode === 'follow') f.interest -= 0.5 * dt; }   // held: strip it in fast
        const sy = surf(fl.x, fl.z, t); fl.y = sy - fl.depth;
        elevT = 0.22; vis = placeRod(dt, elevT, 8);
        waterLine(fl.x, fl.y, fl.z, clamp(0.5 - fl.strips * 0.06, 0.05, 0.5), t); lineColours(vis, 2);
        flyMesh.position.set(fl.x, fl.y, fl.z); flyMesh.visible = true; flyMesh.scale.setScalar(vis);
        if (Math.hypot(fl.x - hand.x, fl.z - hand.z) < FLY.rod.len + 1.2) { say('Fly in. Cast again', 1.6); setRaw('retract'); for (const f of fishes) if (f.mode === 'follow') { f.mode = 'leave'; f.t = 0; } }
        api.active = true; break;
      }
      case 'take': {
        const tk = stT();
        if (press && hook.pressT < 0) { hook.pressT = tk; hook.held = 0; }
        if (hook.pressT >= 0) {
          if (held) hook.held += dt;
          const q = hook.held >= FLY.take.hold ? strikeHold(hook.pressT, hook.held) : 0;
          if (q > 0) { stripFly(0.4); beginFight(q); break; }
          if (!held) { missTake('pulled'); break; }
        } else if (tk > FLY.take.window) { missTake('spat'); break; }
        elevT = 0.22; vis = placeRod(dt, elevT, 10);
        waterLine(fl.x, fl.y, fl.z, 0.05, t); lineColours(vis, 2);
        flyMesh.visible = false; api.active = true; break;
      }
      case 'fight': {
        env.ox = hand.x; env.oz = hand.z; env.drag = dragSet;
        rodHand.update(dt, true, ctx, Math.atan2(F.x - hand.x, F.z - hand.z)); env.side = rodHand.side; env.lift = rodHand.lift; if (stT() < dt) flyAir = false;
        const ev = stepFight(F, held, dt, env);
        if (ev) { lastEv = ev; note('ev:' + ev); }
        if (ev === 'jump') { ring(F.x, F.z, 1.6, 0.9, 1.3); try { sfx.splash(0.7); } catch (e) { /* sound is a nicety */ } say('It jumps! Let go', 1.4, 'warn'); }
        else if (ev === 'run' && F.L > 10) try { sfx.drag(true); } catch (e) { /* sound is a nicety */ }
        if (!hook.backing && F.L > FLY.line.len) { hook.backing = true; say('Into the backing!', 2.2, 'gold', 'All the fly line is out. Let it run; the drag does the work.'); note('backing'); }
        if (ev === 'land' || ev === 'snap' || ev === 'cut' || ev === 'thrown' || ev === 'pulled') { endFight(ev); break; }
        // draw the fish
        const f = hook.fish, sy = surf(F.x, F.z, t), wd = depthAt(F.x, F.z);
        let y = sy - Math.min(F.dep, Math.max(0.15, wd - 0.12)), pitch = 0, roll = 0;
        if (F.jump >= 0) { const u = F.jump / F.jumpDur; y = sy + 4 * u * (1 - u) * F.jumpH; pitch = 0.9 * (1 - 2 * u); roll = 0.6 * Math.sin(u * 7); }
        hook.y = y;
        { const air = F.jump >= 0; if (air !== flyAir) { flyAir = air; touch.splash(F.x, sy, F.z, 14 + Math.round(24 * F.k), 1.6 + 1.4 * F.k, 0.8, 0.12 + 0.2 * F.k); if (!air) ring(F.x, F.z, 1.2 + F.k, 0.8, 1.2); }
          if (!air && F.dep < 0.8) { touch.cut(cutF, F.x, F.z, dt, 0.06 + 0.12 * F.k); if (F.phase === 'run' && Math.random() < dt * (4 + 5 * F.k)) touch.splash(F.x, sy, F.z, 3 + Math.round(4 * F.k), 1.2 + F.k, 0.5, 0.06); } else cutF.on = false; }
        if (f) { const a = F.phase === 'run' ? Math.atan2(F.rdx, F.rdz) : Math.atan2(hand.x - F.x, hand.z - F.z) + (F.face || 0) * (1.15 - 0.5 * Math.max(0, F.opp)) * clamp(F.stam * 1.6, 0, 1); f.yaw += wrap(a - f.yaw) * Math.min(1, dt * 5); f.x = F.x; f.z = F.z; drawFish(f.m, f.slot, F.x, y, F.z, f.yaw, pitch, roll, f.len, F.phase === 'run' ? 1.5 : 0.8, f.ph += dt * 9); }
        if (Math.random() < dt * (F.phase === 'run' ? 6 : 1.5)) ring(F.x, F.z, 0.5 + F.k, 0.35, 0.9);
        elevT = F.phase === 'run' || F.jump >= 0 ? 0.75 : 1.15 - 0.3 * F.T;
        elevT = Math.max(0.12, (elevT + (F.lift > 0 ? 0.35 * F.lift : (elevT - 0.12) * F.lift)) * (1 - 0.45 * Math.abs(F.side))); castYaw = Math.atan2(F.x - hand.x, F.z - hand.z) - F.side * 1.05;   // the rod goes where it is leaned
        { const w = F.P.way, was = wayT; wayT += dt * w.beat * (F.phase === 'run' ? 1.35 : 1); if (Math.floor(wayT) !== Math.floor(was) && F.jump < 0) bendAmt += 0.12 * w.knock * F.T; if (F.face !== lastFace) { if (lastFace) ring(F.x, F.z, 0.9 + F.k, 0.5, 0.9); lastFace = F.face; } }
        vis = placeRod(dt, elevT, 6);
        tightLine(F.x, y, F.z, F.T, t);
        lineColours(vis, 0.15, F.L > FLY.line.len ? (F.L - FLY.line.len) / F.L : 0);
        flyMesh.visible = false; api.active = true;
        rodState.tension = F.T; rodState.lineOut = F.L; rodState.reel = held && F.phase !== 'run' ? 1.2 : F.phase === 'run' ? -2.5 : 0;
        break;
      }
      case 'landed': {
        landed.t += dt;
        if (!landed.decided && press) decide(true);
        else if (!landed.decided && landed.t > 12) decide(true);   // nothing chosen: it goes in the bag
        vis = placeRod(dt, 1.25, 6); hangLine(t); lineColours(vis, 2);
        if (landed.decided && landed.t > (landed.rule === 'release' ? 3.2 : 1.6)) { card.style.display = 'none'; hook.sp = null; clearFightFish(); hook.fish = null; setRaw('idle'); }
        flyMesh.visible = false; api.active = true; break;
      }
      case 'retract': {
        const k = clamp(stT() / 0.6, 0, 1);
        vis = placeRod(dt, 0.9, 8);
        if (lineLen > 0.5 && k < 1) { const ex = lerp(fl.x, tip.x, k), ez = lerp(fl.z, tip.z, k); waterLine(ex, surf(ex, ez, t), ez, 0.2, t); } else hangLine(t);
        lineColours(vis, 2); flyMesh.visible = false;
        if (k >= 1) { setRaw('idle'); clearFightFish(); }
        api.active = true; break;
      }
    }
    writeRibbon(); kitUp.set(0, 1, 0).applyQuaternion(kitMesh.quaternion); lineHand(dt, held); flushMeshes();
    // the public face (fishing.js names)
    api.state = ARM_STATE[raw] ?? 'idle';
    rodState.phase = raw === 'false' ? 'windup' : raw === 'shoot' ? 'cast' : raw === 'fight' ? 'fight' : raw === 'fishing' ? 'wait' : 'idle';
    if (raw !== 'fight') { rodState.tension = raw === 'take' ? 0.4 : 0.1; rodState.lineOut = lineLen; rodState.reel = raw === 'retract' ? 9 : 0; }
    dbg.power = armPower; dbg.tension = raw === 'fight' ? F.T : 0; dbg.phase = raw === 'fight' ? F.phase : '';
    api.lookAt = raw === 'fight' ? look.set(F.x, 0, F.z) : raw === 'fishing' || raw === 'take' ? look.set(fl.x, 0, fl.z) : tracked ? look.set(tracked.x, 0, tracked.z) : null;
    updateUI(dt, ctx);
  };
  const layFrom = new Float32Array(LINE_N * 3);
  const stT = () => st;   // seconds in the current state
  function clearFightFish() { if (hook.fish && hook.fish.mode === 'hooked') { const f = hook.fish; dropFish(f); const i = fishes.indexOf(f); if (i >= 0) fishes.splice(i, 1); hook.fish = null; } }
  function stripFly(len) {
    const dx = hand.x - fl.x, dz = hand.z - fl.z, d = Math.hypot(dx, dz) || 1;
    fl.x += dx / d * Math.min(len, d); fl.z += dz / d * Math.min(len, d); fl.depth = Math.max(0, fl.depth - 0.08);
  }
  const _col = new THREE.Color();

  // ------------------------------------------------------------------ the panel, the fly chip and the hints
  function setShow(e, key, on, disp = 'block') { if (cache[key] !== on) { cache[key] = on; e.style.display = on ? disp : 'none'; } }
  function firstFish(mode) { for (let i = 0; i < fishes.length; i++) if (fishes[i].mode === mode) return fishes[i]; return null; }
  function updateUI(dt, ctx) {
    let text = '', sub = '', tone = '';
    if (msgT > 0 && msg) { text = msg; sub = msgSub; tone = msgTone; }
    else if (!api.on) { text = ''; }
    else if (raw === 'idle') {
      const s = _st;
      if (s.err) { text = s.depth > 0 ? 'Too deep to cast' : 'On the sand'; tone = s.depth > 0 ? 'warn' : ''; sub = s.err; }
      else { const f = firstFish('show'); text = f ? (f.show === 'tail' ? `A ${lower(f.sp.name)} tailing, ${Math.round(Math.hypot(f.x - hand.x, f.z - hand.z))} m off` : f.show === 'roll' ? `A ${lower(f.sp.name)} rolled, ${Math.round(Math.hypot(f.x - hand.x, f.z - hand.z))} m off` : `A ${lower(f.sp.name)} cruising, ${Math.round(Math.hypot(f.x - hand.x, f.z - hand.z))} m off`) : 'Watching the flat'; tone = f ? 'gold' : ''; sub = f ? 'Hold to false cast. Let go on the forward stroke, a little ahead of the fish.' : fishable(hand.x, hand.z) ? 'Look for tails, wakes and rolling fish. Wade slowly.' : 'Few fish come here. The flats of the Tangle Isles are the place.'; }
    } else if (raw === 'false') {
      text = `False casting, ${Math.round(cast.carried)} m of line`; sub = `It reaches about ${Math.round(castReach(cast.carried))} m. Let go as the rod comes forward.`;
      tone = cast.u >= FLY.timing.good[0] && cast.u <= FLY.timing.good[1] ? 'good' : '';
    } else if (raw === 'shoot' || raw === 'lay') { text = ' '; }
    else if (raw === 'fishing') {
      const f = firstFish('follow');
      text = f ? `The ${lower(f.sp.name)} is following` : `${FLY_BY[G().cur]?.name ?? 'Fly'} out, ${Math.round(Math.hypot(fl.x - hand.x, fl.z - hand.z))} m`; tone = f ? 'gold' : '';
      sub = f ? (FLY_BY[G().cur]?.still >= 0.9 ? 'Strip once, then let it sit.' : 'Click to strip, short pulls with a pause.') : 'Click to strip. Hold to strip it in fast.';
    } else if (raw === 'take') { text = 'It has eaten! Hold to strip-strike'; tone = 'gold'; sub = 'A long firm pull on the line, not a lift of the rod.'; }
    else if (raw === 'fight') {
      if (F.jump >= 0) { text = ctx.held ? 'Let go! It is jumping' : 'It jumps'; tone = 'warn'; sub = 'Hold again when it is back in the water.'; }
      else if (F.spool) { text = 'Nearly out of backing!'; tone = 'warn'; sub = 'Let it tire. Ease the drag.'; }
      else if (F.phase === 'run') { text = ctx.held ? (F.slip > 0 ? 'The reel is screaming. Let go' : 'Let go! It is running') : hook.backing ? 'Running into the backing' : 'It is running. Let it go'; tone = ctx.held ? 'warn' : ''; sub = `${Math.round(F.L)} m out.`; }
      else if (F.phase === 'tell') { text = 'It is about to run'; tone = 'warn'; sub = 'Let go of the button.'; }
      else if (F.slack > 0.5) { text = 'Slack line. Reel!'; tone = 'warn'; sub = 'Hold the button or it throws the hook.'; }
      else if (F.stam < FIGHT.tired) { text = 'It is tired. Bring it to hand'; tone = 'good'; sub = `${Math.round(F.d)} m out.`; }
      else { text = ctx.held ? 'Reeling in' : 'Hold to reel'; sub = `${Math.round(F.d)} m out.${hook.backing && F.L > FLY.line.len ? ' Still in the backing.' : ''}`; }
    } else if (raw === 'landed') {
      text = `${landed.sp.name}, ${Math.round(landed.len * 100)} cm, ${fmtKg(landed.wt)}`; tone = 'gold';
      sub = !landed.decided ? 'Click to keep it, E to let it go.' : landed.kept ? 'Into your bag.' : landed.rule === 'release' ? 'Measured, photographed and let go.' : 'Let go.';
    }
    if (text !== cache.text) { cache.text = text; el.status.textContent = text; }
    if (sub !== cache.sub) { cache.sub = sub; el.sub.textContent = sub; }
    if (tone !== cache.tone) { cache.tone = tone; el.status.className = 'fly-status' + (tone ? ' ' + tone : ''); }
    const rows = raw === 'false' ? 's' : raw === 'fight' ? 'tef' : '';
    if (rows !== cache.rows) { cache.rows = rows; el.stroke.style.display = rows.includes('s') ? 'flex' : 'none'; el.tension.style.display = rows.includes('t') ? 'flex' : 'none'; el.energy.style.display = rows.includes('e') ? 'flex' : 'none'; el.out.style.display = rows.includes('f') ? 'flex' : 'none'; }
    if (raw === 'false') el.strokeMark.style.left = `${(cast.u * 100).toFixed(1)}%`;
    if (raw === 'fight') {
      el.tFill.style.transform = `scaleX(${clamp(F.T, 0.02, 1).toFixed(3)})`;
      const cls = F.T > FIGHT.warnT ? 'warn' : F.T < FIGHT.slackT ? 'slack' : 'good';
      if (cls !== cache.tcls) { cache.tcls = cls; el.tension.className = 'fly-row fly-tension ' + cls; }
      el.drag.style.left = `${Math.round(clamp(dragSet, 0, 1) * 100)}%`;
      el.eFill.style.transform = `scaleX(${Math.max(0.02, F.stam).toFixed(3)})`;
      el.oFill.style.transform = `scaleX(${clamp(F.L / (FLY.line.len + FLY.line.backing), 0.01, 1).toFixed(3)})`;
      el.out.classList.toggle('backing', F.L > FLY.line.len);
      if (dragShow > 0) dragShow -= dt;
    }
    setShow(panel, 'panel', (api.on || panelHold > 0) && text.trim() !== '');
    const g = G(), cur = api.on ? FLY_BY[g.cur] : null, cn = cur ? g.n[cur.id] | 0 : 0, nx = !!cur && raw === 'idle' && !!nextFly(g);
    if (cur !== cache.cCur || cn !== cache.cN || nx !== cache.cNx) {   // rebuilt only when it changes
      cache.cCur = cur; cache.cN = cn; cache.cNx = nx;
      chip.innerHTML = cur ? `${cur.name} <b>${cn}</b>${nx ? ' · ' + kbd('E') + 'next fly' : ''}` : '';
    }
    setShow(chip, 'chipOn', !!cur);
  }
  api.hint = function hint(K) {
    if (raw === 'idle') return `${K('Left mouse')} hold to false cast, let go on the forward stroke${nextFly(G()) ? ` · ${K('E')} next fly` : ''} · ${K('2')} put the fly rod away`;
    if (raw === 'false') return `Let go of ${K('Left mouse')} as the rod comes forward`;
    if (raw === 'fishing') return `${K('Left mouse')} click to strip, hold to strip in fast · ${K('Esc')} reel in`;
    if (raw === 'take') return `${K('Left mouse')} hold to strip-strike`;
    if (raw === 'fight') return `${K('Left mouse')} hold to reel, let go when it runs or jumps · ${K('Mouse wheel')} drag · ${K('Esc')} let it go`;
    if (raw === 'landed') return landed.decided ? '' : `${K('Left mouse')} keep it · ${K('E')} let it go`;
    return '';
  };

  // ------------------------------------------------------------------ the Gullhaven chandlery
  const KIT_ROWS = () => [
    { id: 'fly-rod', name: 'Split-cane fly rod and brass reel', price: FLY.kit.rod, have: G().rod, text: `With ${FLY.line.backing} m of backing on the reel.` },
    { id: 'fly-line', name: 'Dressed silk fly line', price: FLY.kit.line, have: G().line, text: `${FLY.line.len} m, oiled so it floats.` },
  ];
  const plural = (n) => lower(n).replace(/fly$/, 'flies');
  api.shopHtml = function shopHtml(ui) {
    const g = G(), m = Math.floor(state.g.money);
    const kit = KIT_ROWS().map((r) => chandRow({ name: r.name, text: r.text, owned: !!r.have, price: r.price, money: m, key: `fy-${r.id}`, data: { act: 'fly-buy', item: r.id } }, ui)).join('');
    const flies = FLIES.map((f) => chandRow({ name: f.name, text: f.desc, have: `${g.n[f.id] | 0} in the box`, price: FLY.kit.flyPrice, unit: `coins for ${FLY.kit.flyPack}`, money: m, key: `fy-${f.id}`, data: { act: 'fly-buy', item: f.id } }, ui)).join('');
    return `<section><h3>Fly fishing</h3><p class="q">Elowen keeps a rod for the flats. "Wade out slowly, watch for tails, and put the fly a little ahead of them. Bonefish and permit are worth more alive in the water than in the pan."</p><table>${kit}${flies}</table></section>`;
  };
  api.shopAct = function shopAct(a, d) {
    if (a !== 'fly-buy') return null;
    const g = G(), id = d && d.item, m = Math.floor(state.g.money);
    const row = KIT_ROWS().find((r) => r.id === id);
    if (row) {
      if (row.have) return { note: `You already have the ${lower(row.name)}.`, bad: true };
      if (m < row.price) return { note: `The ${lower(row.name)} costs ${row.price} coins and you have ${m}.`, bad: true };
      state.addMoney(-row.price); if (id === 'fly-rod') g.rod = true; else g.line = true;
      state.save && state.save(); note('buy:' + id);
      const why = kitReady(g);
      return { note: `Bought the ${lower(row.name)}.${why ? ' ' + why : ' With the rod in hand, press E at the water\'s edge to fish with it.'}`, bad: false };
    }
    const f = FLY_BY[id]; if (!f) return { note: 'That is not sold here.', bad: true };
    if (m < FLY.kit.flyPrice) return { note: `${FLY.kit.flyPack} ${plural(f.name)} cost ${FLY.kit.flyPrice} coins and you have ${m}.`, bad: true };
    state.addMoney(-FLY.kit.flyPrice); g.n[id] = (g.n[id] | 0) + FLY.kit.flyPack; if (!g.cur) g.cur = id;
    state.save && state.save(); note('buy:' + id);
    return { note: `Bought ${FLY.kit.flyPack} ${plural(f.name)}. You have ${g.n[id]}.`, bad: false };
  };

  // ------------------------------------------------------------------ tests
  Object.defineProperties(dbg, Object.getOwnPropertyDescriptors({
    get rawState() { return raw; }, get state() { return api.state; }, get fight() { return F; }, get carried() { return cast.carried; }, get u() { return cast.u; },
    get nFalse() { return cast.n; }, get fish() { return fishes; }, get fly() { return fl; }, get drag() { return dragSet; }, set drag(v) { dragSet = v; },
    get landed() { return landed; }, get kit() { return G(); }, get hook() { return hook; }, get standing() { return standing(player.position.x, player.position.z); },
    spawn: (id, o) => spawnFish(id, o), clearFish: () => { for (const f of fishes) dropFish(f); fishes.length = 0; tracked = null; },
    keep: () => decide(true), release: () => decide(false), meshes,
    forceFight(id, o = {}) { const f = spawnFish(id, { x: hand.x + Math.sin(yaw) * 9, z: hand.z + Math.cos(yaw) * 9, heading: yaw + 1.6, show: 'tail', life: 999, ...o }); if (!f) return false; tracked = f; castYaw = yaw; fl.x = f.x; fl.z = f.z; beginFight(1); return true; },   // for pictures
  }));
  api.debug = dbg;
  // The origin moved (origin.js): the rod, the line, the fly, the rings, the fight and the sight fish move by (-dx, -dz).
  api.offShift = onShift((dx, dz) => {
    for (const v of [hand, tip, butt, look, fl, kitMesh.position, flyMesh.position, ...fishes]) { v.x -= dx; v.z -= dz; }
    cast.tx -= dx; cast.tz -= dz; cast.sx -= dx; cast.sz -= dz;
    if (F.P) { F.x -= dx; F.z -= dz; }
    for (const A of [P, layFrom]) for (let i = 0; i + 2 < A.length; i += 3) { A[i] -= dx; A[i + 2] -= dz; }
    for (let i = 0; i + 5 < ribPos.length; i += 3) { ribPos[i] -= dx; ribPos[i + 2] -= dz; } ribGeo.attributes.position.needsUpdate = true;
  }, 'fly');
  return api;
}
