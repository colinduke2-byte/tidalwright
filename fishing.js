// Tidewright rod-and-line fishing (Phase 3: bending rod, line through the guides, lures, trolling, jumps, gaff).
// createFishing({ scene, ocean, world, life, log, camera, state, market?, boat? })
//   -> { update(dt, t, ctx), active, state, lookAt, rodState, tackle, hint(K), debug }
// ctx (every frame): { enabled, hand, origin (Vector3, world pos of the hand), facing, aim (Vector3 on y=0 or null),
//                      press, held, release, cancel,
//                      aimRay ({ origin, direction } or null: with it, the cast lands where that ray meets the water),
//                      aboard (bool: at the helm or on deck), pressed (Set of key codes pressed this frame, optional:
//                      without it the module listens for T and F itself) }
// States (api.state, unchanged names for camera.js and remote-players.js): idle, charge, whip, flight, wait, bite, fight,
//   landed, retract. A big fish beside the boat is internal state 'gaff' and reads as 'fight' outside.
// Cast: hold and release left mouse. Aboard a moving boat (over about 2.5 knots) a click lets a line out astern instead:
//   trolling. T (tap) switches to the next bait or lure; hold T for the tackle box (tackle.js has every item, Phase 4).
//   F gaffs a big fish beside the boat.
// Float baits: wait for the float to go under, click to hook. Bottom baits: click when the rod tip knocks.
// Cast lures: hold to reel steadily, tap to twitch; fish strike a moving lure. Surface lures: tap to pop or walk them.
// Jigs: sink to the bottom; hold to hop, tap for a short lift; click when it is taken. Baits are used up; lures can be
// lost to snags, to toothy fish and when the line snaps. The chum bucket and the flasher teaser are in the tackle box.
// Fight: hold to reel, let go while the fish runs or jumps; keep the line in the green. The reel's drag slips (and
//   screams) before the line snaps. Small fish are lifted in; fish of 12 kg and more are brought beside the boat and
//   gaffed into the hold.
// rodState (for the character's arms): { bend, tip, reel, phase, hand, butt, reelHandle, tension, lineOut }.
// Upgrades are read live from state.stat: castRange, lineStrength, reelSpeed.
import * as THREE from 'three';
import { audio } from './audio.js';
import { sfx } from './sfx.js';
import { makeToonMaterial, SHARED } from './shared.js';
import { SPECIES, buildSpeciesMesh, weightOf } from './sealife.js';
import { zoneAt as atlasZoneAt } from './atlas.js';
import { TACKLE as TK_LIST, TACKLE_BY as TK_BY, LINE_ITEMS, familyAffinity, tackleAffinity, biteWeight, trollK as tkTrollK, trollSpeedFactor,
  waitFactor, sizeRange, retrieveK, RETRIEVE_TEXT, biteOffChance, snagChance, BAIT_STEAL, normalizeTackle, tackleOk, countOf, addItem, useItem,
  isConsumable, GROUPS as TK_GROUPS, knots } from './tackle.js';
import { createLureLooks, createChum, createTeaser, createTackleBox } from './tackle-look.js';

const ROD_L = 2.25, BUTT = 0.42, BLANK0 = 0.24, RAD = 7, FREE_N = 40, WATER_N = 8, GUIDE_N = 6, ARC_N = 16;
const LINE_N = 2 + GUIDE_N + FREE_N;           // spool, guides, tip top, free span
const GUIDE_S = [0.62, 0.95, 1.24, 1.5, 1.74, 1.97], GUIDE_R = [0.026, 0.019, 0.015, 0.012, 0.0105, 0.0095], GUIDE_H = [0.075, 0.055, 0.043, 0.035, 0.03, 0.026];
const MIN_RANGE = 5, MIN_LAND = 3, CHARGE_TIME = 1.1, HOOK_WINDOW = 0.95, APPROACH = 2.2, WATER_DEPTH = 0.6;
const BIG_KG = 12, GAFF_WINDOW = 7, TROLL_ON = 1.3, TROLL_OFF = 0.6, TROLL_DIST = 28;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ tackle and species (pure; exported for tests)
// Every bait and lure is data in tackle.js (Phase 4); these names stay exported for older test pages.
export const TACKLE = TK_LIST;
const TACKLE_BY = TK_BY;
export const ZONE_LABEL = { reef: 'Reef', kelp: 'Kelp forest', open: 'Open ocean', deep: 'Deep water', wreck: 'Wreck field', flats: 'Seagrass flats' };
// species that leap when hooked (a species can also set `jumps: true` in sealife.js)
export const JUMPERS = new Set(['marlin', 'sailfish', 'mahi', 'tarpon', 'swordfish']);
const DEFAULT_ZONES = { sardine: ['flats', 'reef', 'open', 'kelp'], clownfish: ['reef'], snapper: ['reef', 'wreck', 'kelp', 'open'], tuna: ['open', 'deep'] };
// depth bands, trolling factors and catch sizes per item: tackle.js (depthBand, trollK, sizeRange)

// Phase 4 bite hooks (schools.js and rarity.js, wired by the game): weight(sp, x, z, water) multiplies a species' bite
// weight (rarity tier, time of day, legends); speed(x, z) multiplies the mean wait (below 1 near a bait ball).
export const BITE_HOOKS = { weight: null, speed: null };
let _rodList = [], _rodN = -1;
/** Species that can be caught on a rod (bony fish, or any species with `rod: true`; never protected ones). Follows SPECIES as it grows. */
export function rodSpecies() {
  if (_rodN !== SPECIES.length) { _rodN = SPECIES.length; _rodList = SPECIES.filter((s) => s.rod !== false && !s.protect && (s.family === 'bony' || s.rod === true)); }
  return _rodList;
}
const byId = (id) => rodSpecies().find((s) => s.id === id) ?? null;
export function isJumper(sp) { return sp ? (sp.jumps ?? JUMPERS.has(sp.id)) : false; }
export function speciesZones(sp) {
  if (Array.isArray(sp.zones) && sp.zones.length) return sp.zones;
  if (DEFAULT_ZONES[sp.id]) return DEFAULT_ZONES[sp.id];
  const deepest = -(sp.depth?.[1] ?? -10), L = sp.length;
  if (deepest > 60) return ['deep', 'open'];
  if (L > 1.2) return ['open', 'deep'];
  if (L < 0.3) return ['reef', 'flats', 'kelp'];
  return ['reef', 'wreck', 'kelp', 'open'];
}
/** How much a species likes a bait or lure: a family name (bait, spoon, popper, jig, plug) or any tackle id (tackle.js). */
export function affinity(sp, lure) { return TACKLE_BY[lure] ? tackleAffinity(sp, lure) : familyAffinity(sp, lure); }
export function abundance(sp) {
  if (Number.isFinite(sp.rodWeight)) return sp.rodWeight;
  const L = sp.length; return L < 0.3 ? 1 : L < 0.9 ? 0.8 : L < 1.6 ? 0.5 : L < 2.6 ? 0.32 : 0.18;
}
/** Trolling works from about 3 to 9 knots. */
export function trollSpeedK(v) {
  v = Math.abs(v);
  if (v < 0.8) return 0; if (v < 1.5) return (v - 0.8) / 0.7; if (v <= 4.5) return 1; if (v < 7) return 1 - 0.8 * (v - 4.5) / 2.5; return 0.2;
}
/** What bites here on this bait or lure. kind: atlas zone kind; water: depth (m). Returns { ids, w, W, mean (s) }.
 *  opts: { trolling, speed (m/s), alsoOpen, x, z, hour (in-game, for time-of-day lures), storm 0..1, chum 0..1 } */
const _bctx = { kind: 'open', water: 10, hour: null, trolling: false, storm: 0, chum: 0 };
export function biteTable(kind, lure, water, opts = {}, out = { ids: [], w: [], W: 0, mean: Infinity }) {
  const trolling = !!opts.trolling, item = TACKLE_BY[lure] ?? TACKLE_BY.bait;
  _bctx.kind = kind; _bctx.water = water; _bctx.hour = opts.hour ?? null; _bctx.trolling = trolling; _bctx.storm = opts.storm ?? 0; _bctx.chum = opts.chum ?? 0;
  out.ids.length = 0; out.w.length = 0; out.W = 0;
  for (const sp of rodSpecies()) {
    const zs = speciesZones(sp);
    let z = zs.includes(kind) ? 1 : (kind === 'open' && zs.includes('deep')) || (kind === 'deep' && zs.includes('open')) ? 0.35 : 0;
    if (!z && opts.alsoOpen && zs.includes('open')) z = 0.3;
    if (!z) continue;
    let w = abundance(sp) * z * biteWeight(sp, item.id, _bctx);
    if (trolling) w *= familyAffinity(sp, 'plug') > 0.5 ? 1.2 : 0.25;
    if (BITE_HOOKS.weight && opts.x != null) w *= BITE_HOOKS.weight(sp, opts.x, opts.z, water);
    if (w > 0.002) { out.ids.push(sp.id); out.w.push(w); out.W += w; }
  }
  const k = trolling ? tkTrollK(item) * trollSpeedFactor(item, opts.speed ?? 0) : 1;
  const W = out.W * k;
  out.mean = W < 0.03 ? Infinity : clamp((trolling ? 16 : 9) / Math.pow(W, 0.6), 3.5, 45);
  return out;
}
export function pickFrom(table, rnd = Math.random) {
  let r = rnd() * table.W;
  for (let i = 0; i < table.ids.length; i++) { r -= table.w[i]; if (r <= 0) return table.ids[i]; }
  return table.ids[table.ids.length - 1] ?? null;
}

// ------------------------------------------------------------------ fight model (pure; no three.js)
// FIGHT-MODEL-BEGIN
// The fish alternates rest -> tell (a short warning) -> run. Holding reels it in while it rests; holding while it runs
// sends the tension past the snap line. Letting go while it rests lets the line go slack and it throws the hook.
// Every second of pressure tires it; a tired fish stops running and can be landed. Big fish cannot be landed fresh.
// Optional env fields (the game sets them; without them the model behaves as in Phase 1):
//   drag: tension where the reel's drag slips and gives line instead of the tension climbing to the snap line
//   jumper: the fish leaps at the start of some runs; holding hard through a jump can pull the hook ('thrown')
//   awayV: m/s the angler (a moving boat) moves away from the fish: tows the fish, and after a few seconds adds tension
//          that snaps the line on a big fish's run unless the boat slows
//   maxLine: line on the spool (m)
export const FIGHT = { slackT: 0.2, warnT: 0.85, snapT: 0.95, snapHold: 0.5, slackHold: 2.4, tell: 0.5, tired: 0.3, maxLine: 75 };
export function fightK(wt) { return Math.min(1, Math.max(0, Math.log10(1 + wt * 10) / Math.log10(1201))); }
export function newFight(f, wt, x, z, ox, oz, rnd) {
  const k = fightK(wt);
  f.k = k; f.stam = 1; f.phase = 'rest'; f.pt = 0.7 + 0.6 * rnd(); f.x = x; f.z = z; f.T = 0.35; f.over = 0; f.slack = 0;
  f.rdx = 0; f.rdz = 1; f.runPow = 0; f.notYet = 0; f.spool = false; f.outV = 0; f.inV = 0;
  f.tire = 3 + 90 * Math.pow(k, 1.8);                 // seconds of steady pressure to tire it out
  f.d = Math.hypot(x - ox, z - oz);
  f.jump = -1; f.jumpDur = 0; f.jumpH = 0; f.jumpHeld = false; f.jumps = 0; f.shake = 1 + rnd(); f.slip = 0;
  return f;
}
function runDir(f, ux, uz, env, outward) {
  const rnd = env.rnd;
  let a = Math.atan2(ux, uz);
  if (!outward) a += (rnd() < 0.5 ? -1 : 1) * (0.35 + 0.95 * rnd());
  // surf: a fish in shallow water runs along the beach, not up it
  const dep = env.depthAt(f.x, f.z);
  if (dep < 1.6 && !outward) {
    const gx = env.depthAt(f.x + 1, f.z) - env.depthAt(f.x - 1, f.z), gz = env.depthAt(f.x, f.z + 1) - env.depthAt(f.x, f.z - 1);
    if (gx * gx + gz * gz > 1e-6) { const s = rnd() < 0.5 ? -1 : 1; a = Math.atan2(-gz * s, gx * s); }
  }
  for (let i = 0; i < 4; i++) {                       // avoid running aground
    const tx = f.x + Math.sin(a) * 4, tz = f.z + Math.cos(a) * 4;
    if (env.depthAt(tx, tz) > 0.6) break;
    a = i === 0 ? a + Math.PI : i === 1 ? Math.atan2(ux, uz) + 0.6 : Math.atan2(ux, uz) - 0.6;
  }
  f.rdx = Math.sin(a); f.rdz = Math.cos(a);
}
function startJump(f, rnd) {
  f.jump = 0; f.jumpDur = 0.75 + 0.55 * f.k; f.jumpH = (0.9 + 2.1 * f.k) * (0.55 + 0.45 * f.stam) * (0.8 + 0.4 * rnd()); f.jumpHeld = false; f.jumps++;
}
/** One step. env: { ox, oz, rnd, lineStrength, reelSpeed, depthAt(x,z), landR, drag?, jumper?, awayV?, maxLine? }. Returns '' or an event name. */
export function stepFight(f, held, dt, env) {
  const k = f.k, rnd = env.rnd, maxLine = env.maxLine ?? FIGHT.maxLine, away = env.awayV > 0 ? env.awayV : 0;
  let ev = '';
  let dx = f.x - env.ox, dz = f.z - env.oz, d = Math.hypot(dx, dz);
  const ux = d > 1e-4 ? dx / d : 0, uz = d > 1e-4 ? dz / d : 1;
  f.pt -= dt; f.notYet -= dt;
  if (f.pt <= 0) {
    if (f.phase === 'rest') {
      if (f.stam > 0.08) {
        // big fish sometimes bolt with almost no warning
        f.phase = 'tell'; f.pt = k > 0.6 && rnd() < 0.25 ? 0.22 : FIGHT.tell * (1.1 - 0.4 * k); runDir(f, ux, uz, env, false); ev = 'tell';
      }
      else f.pt = 1;
    } else if (f.phase === 'tell') {
      f.phase = 'run'; f.pt = (0.8 + 0.6 * rnd()) * (0.7 + 1.5 * k) * (0.45 + 0.55 * f.stam);
      f.runPow = (0.4 + 0.6 * f.stam) * (0.85 + 0.15 * rnd()); ev = 'run';
      if (env.jumper && f.stam > 0.2 && rnd() < 0.35 + 0.3 * f.stam) { startJump(f, rnd); ev = 'jump'; }
    } else {
      f.phase = 'rest'; f.pt = (1.6 + 1.6 * rnd()) * (1.3 - 0.5 * k) * (1 + 0.8 * (1 - f.stam));
      ev = f.stam < FIGHT.tired ? 'tired' : 'rest';
    }
  }
  // a leap: holding hard while it is in the air can pull the hook out when it lands
  if (f.jump >= 0) {
    f.jump += dt; if (held && f.jump > 0.12) f.jumpHeld = true;
    if (f.jump >= f.jumpDur) { f.jump = -1; if (f.jumpHeld && rnd() < 0.45) return 'thrown'; if (!ev) ev = 'splash'; }
  }
  // head shakes while it holds deep (cosmetic, plus a small tug)
  if (f.phase !== 'run' && f.jump < 0 && f.stam > FIGHT.tired) {
    f.shake -= dt;
    if (f.shake <= 0) { f.shake = 1.1 + 2.4 * rnd(); f.T += held ? 0.07 : 0.03; if (!ev) ev = 'shake'; }
  }
  // movement: the run carries the fish along its run direction; reeling pulls it straight in
  const reelV = 2.6 * env.reelSpeed * (1 - 0.55 * k * f.stam);
  let outV = 0, inV = 0;
  if (f.phase === 'run') { const rs = (2.2 + 4.5 * k) * f.runPow; outV = held ? rs * (env.drag != null ? 0.55 : 0.3) : rs; }
  else if (held) inV = reelV * (f.phase === 'tell' ? 0.5 : 1);
  else outV = 0.25 * f.stam;
  f.outV = outV; f.inV = inV;
  if (outV > 0) {
    let mx = f.phase === 'rest' ? ux : f.rdx, mz = f.phase === 'rest' ? uz : f.rdz;
    const nx = f.x + mx * outV * dt, nz = f.z + mz * outV * dt;
    if (env.depthAt(nx, nz) > 0.25) { f.x = nx; f.z = nz; }
    else if (f.phase === 'run') runDir(f, ux, uz, env, true);
  }
  if (inV > 0) { const s = Math.min(inV * dt, Math.max(0, d - 0.3)); f.x -= ux * s; f.z -= uz * s; }
  if (away > 0) { const s = Math.min(away * Math.min(1, f.T * 1.4) * 0.8 * dt, Math.max(0, d - 0.3)); f.x -= ux * s; f.z -= uz * s; }   // towed by the boat
  dx = f.x - env.ox; dz = f.z - env.oz; d = Math.hypot(dx, dz);
  f.spool = d > maxLine;
  if (f.spool) { f.x = env.ox + dx / d * maxLine; f.z = env.oz + dz / d * maxLine; d = maxLine; }
  f.d = d;
  // tension
  const pull = (0.35 + 0.65 * k) * f.runPow / env.lineStrength;
  let tgt;
  if (f.jump >= 0) tgt = held ? 0.8 : 0.3;
  else if (f.phase === 'run') tgt = held ? 0.55 + 0.75 * pull : 0.32 + 0.38 * pull;
  else if (f.phase === 'tell') tgt = held ? 0.62 + 0.1 * k : 0.3;
  else tgt = held ? 0.4 + 0.18 * k * f.stam : 0.08 + 0.06 * f.stam;
  f.towT = away > 2 ? (f.towT || 0) + dt : Math.max(0, (f.towT || 0) - 2 * dt);   // grace after a strike at speed, while the boat slows
  if (away > 1.5) tgt += 0.45 * Math.min(1.5, (away - 1.5) / 2) * (0.4 + 0.6 * k) * Math.min(1, Math.max(0.15, (f.towT - 6) / 8));
  if (f.spool) tgt += 0.45;
  if (env.drag != null && tgt > env.drag && !f.spool) { f.slip = tgt - env.drag; tgt = env.drag + f.slip * 0.75; } else f.slip = 0;
  f.T += (tgt - f.T) * Math.min(1, dt * (tgt > f.T ? 7 : 5));
  // stamina: pressure tires it, runs tire it more
  const work = f.phase === 'run' ? 1.6 : f.phase === 'tell' || held ? 1 : 0.2;
  if (f.T >= FIGHT.slackT) f.stam = Math.max(0, f.stam - work * dt / f.tire);
  // snap and slack (no slack count while it is in the air)
  if (f.T > FIGHT.snapT) f.over += dt; else f.over = Math.max(0, f.over - dt * 2);
  if (f.T < FIGHT.slackT && f.jump < 0) f.slack += dt; else f.slack = Math.max(0, f.slack - dt * 2);
  if (f.over > FIGHT.snapHold * (1 - 0.4 * k)) return 'snap';   // big fish break a tight line sooner
  if (f.slack > FIGHT.slackHold) return 'thrown';
  // landing: close in (or slid into the shallows) and tired; small fish come in any time
  if (f.jump < 0 && (d < env.landR || (env.depthAt(f.x, f.z) < 0.2 && d < 8))) {   // close in, or slid up the beach near the angler
    if (f.stam <= FIGHT.tired || k < 0.3) return 'land';
    if (f.phase === 'rest' && f.notYet <= 0) { f.phase = 'tell'; f.pt = FIGHT.tell; runDir(f, ux, uz, env, true); f.notYet = 4; return 'notyet'; }
  }
  return ev;
}
// FIGHT-MODEL-END

const CSS = `
.fx-panel { position: fixed; right: calc(16px + env(safe-area-inset-right, 0px)); bottom: calc(172px + env(safe-area-inset-bottom, 0px)); padding: 9px 12px 10px; background: rgba(8, 30, 46, 0.78); color: #eaf7ff;
  border-radius: 10px; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: left; width: 226px;
  pointer-events: none; display: none; backdrop-filter: blur(4px); box-shadow: 0 3px 14px rgba(0,0,0,0.25); }
.fx-status { font-size: 14px; font-weight: 600; }
.fx-status.warn { color: #ff9d8f; } .fx-status.good { color: #8ff0b8; } .fx-status.gold { color: #ffd27a; }
.fx-sub { color: #a9cbe0; font-size: 12px; margin-top: 2px; }
.fx-sub:empty { display: none; }
.fx-row { display: none; align-items: center; gap: 8px; margin-top: 7px; }
.fx-row span { width: 30px; color: #a9cbe0; font-size: 11.5px; }
.fx-bar { flex: 1; height: 12px; border-radius: 6px; background: rgba(255,255,255,0.14); overflow: hidden; position: relative; }
.fx-bar i { position: absolute; inset: 0; transform-origin: 0 50%; transform: scaleX(0); background: #ffd27a; border-radius: 6px; }
.fx-tension .fx-bar { background: linear-gradient(90deg, rgba(127,182,214,0.35) 0 20%, rgba(123,224,168,0.28) 20% 85%, rgba(255,123,107,0.45) 85% 100%); }
.fx-tension .fx-bar i { background: #7be0a8; }
.fx-tension.warn .fx-bar i { background: #ff7b6b; } .fx-tension.slack .fx-bar i { background: #7fb6d6; }
.fx-tension b { position: absolute; top: -1px; bottom: -1px; width: 2px; background: rgba(255,255,255,0.7); }
.fx-tension .lo { left: 20%; } .fx-tension .hi { left: 85%; }
.fx-energy .fx-bar { height: 7px; } .fx-energy .fx-bar i { background: #ffb25e; }
.fx-energy.tired .fx-bar i { background: #8fd0ff; }
.fx-lure { position: fixed; right: calc(16px + env(safe-area-inset-right, 0px)); bottom: calc(132px + env(safe-area-inset-bottom, 0px)); padding: 5px 10px;
  background: rgba(8, 30, 46, 0.72); color: #eaf7ff; border-radius: 8px; font: 12.5px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  pointer-events: none; display: none; }
.fx-lure kbd { font: 600 11px/1 system-ui, sans-serif; background: rgba(255,255,255,0.16); border-radius: 4px; padding: 2px 5px; margin-right: 6px; }
.fx-lure b { color: #ffd27a; font-weight: 600; }
.twm-row.twm-sub { background: none; padding: 10px 4px 0; } .twm-row.twm-sub b { color: #ffd27a; font-weight: 600; }
.fx-bang { position: fixed; left: 0; top: 0; width: 38px; height: 38px; border-radius: 50%; background: #ffd27a; color: #08202f;
  font: 800 26px/38px system-ui, sans-serif; text-align: center; pointer-events: none; display: none; box-shadow: 0 2px 10px rgba(0,0,0,0.35); will-change: transform; }
`;

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _s = new THREE.Vector3(), _p = new THREE.Vector3();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const _c = new THREE.Color();

/** Merge simple parts into one vertex-coloured, non-indexed geometry. parts: [{ g, color, fn?(x, y, z, out Color) }] */
function mergeColored(parts) {
  const pieces = parts.map((p) => (p.g.index ? p.g.toNonIndexed() : p.g));
  let total = 0; for (const g of pieces) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  pieces.forEach((g, i) => {
    const p = g.attributes.position, n = g.attributes.normal, part = parts[i];
    _c.set(part.color ?? '#ffffff');
    for (let k = 0; k < p.count; k++, o++) {
      pos[o * 3] = p.getX(k); pos[o * 3 + 1] = p.getY(k); pos[o * 3 + 2] = p.getZ(k);
      nor[o * 3] = n.getX(k); nor[o * 3 + 1] = n.getY(k); nor[o * 3 + 2] = n.getZ(k);
      if (part.fn) part.fn(p.getX(k), p.getY(k), p.getZ(k), _c);
      col[o * 3] = _c.r; col[o * 3 + 1] = _c.g; col[o * 3 + 2] = _c.b;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
const alongZ = (g) => g.rotateX(Math.PI / 2);   // cylinders and cones built along y, turned to lie along +z
const hash = (x) => { const s = Math.sin(x * 127.1) * 43758.5453; return s - Math.floor(s); };

// ------------------------------------------------------------------ lure models: tackle-look.js (buildTackleGeo, createLureLooks)

export function createFishing({ scene, ocean, world, life, log, camera, state: game = null, market = null, boat = null }) {
  const stat = (name, def) => { try { const v = game && game.stat ? game.stat(name) : def; return Number.isFinite(v) ? v : def; } catch (e) { return def; } };
  const depthAt = (x, z) => -world.groundAt(x, z);
  const deckSegs = world.dockDeck?.segments ?? [];
  const onDeck = (x, z) => { for (const s of deckSegs) if (x >= s.x0 - 0.4 && x <= s.x1 + 0.4 && z >= s.z0 - 0.4 && z <= s.z1 + 0.4) return true; return false; };
  const isWater = (x, z) => depthAt(x, z) > WATER_DEPTH && !onDeck(x, z);
  const standY = (x, z) => (world.walkHeight ? world.walkHeight(x, z) : world.groundAt(x, z));

  // ------------------------------------------------------------------ DOM
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const panel = document.createElement('div'); panel.className = 'fx-panel';
  panel.innerHTML = '<div class="fx-status"></div><div class="fx-sub"></div>'
    + '<div class="fx-row fx-power"><span>Power</span><div class="fx-bar"><i></i></div></div>'
    + '<div class="fx-row fx-tension"><span>Line</span><div class="fx-bar"><i></i><b class="lo"></b><b class="hi"></b></div></div>'
    + '<div class="fx-row fx-energy"><span>Fish</span><div class="fx-bar"><i></i></div></div>';
  const bang = document.createElement('div'); bang.className = 'fx-bang'; bang.textContent = '!';
  const lureChip = document.createElement('div'); lureChip.className = 'fx-lure';
  document.body.append(panel, bang, lureChip);
  const elStatus = panel.querySelector('.fx-status'), elSub = panel.querySelector('.fx-sub');
  const rowPower = panel.querySelector('.fx-power'), rowTension = panel.querySelector('.fx-tension'), rowEnergy = panel.querySelector('.fx-energy');
  const fillPower = rowPower.querySelector('i'), fillTension = rowTension.querySelector('i'), fillEnergy = rowEnergy.querySelector('i');
  const cache = { status: '', sub: '', tone: '', power: false, tension: false, energy: false, cls: '', ecls: '', shown: false, bang: false, chip: false, chipText: '' };
  const setShow = (el, key, on, disp) => { if (cache[key] !== on) { cache[key] = on; el.style.display = on ? disp : 'none'; } };

  // keys T (bait or lure) and F (gaff): from ctx.pressed when the page passes it, else our own listener.
  // T is also watched for being held (the tackle box opens while it is held) and let go.
  const keyQ = { t: false, f: false, tDown: false, tUp: false };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyT' && !e.ctrlKey && !e.metaKey && !e.altKey) keyQ.tDown = true;
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
    if (e.code === 'KeyT') keyQ.t = true; else if (e.code === 'KeyF') keyQ.f = true;
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'KeyT') { keyQ.tDown = false; keyQ.tUp = true; } });
  window.addEventListener('blur', () => { if (keyQ.tDown) { keyQ.tDown = false; keyQ.tUp = true; } });

  // ------------------------------------------------------------------ the rod: cork grips, reel seat, carbon blank, guides
  const rod = new THREE.Group(); rod.name = 'fishing-rod'; rod.visible = false;
  const rodMat = makeToonMaterial({ vertexColors: true, key: 'fx-rod' });
  // rigid butt section: butt cap, rear cork grip, reel seat, fore grip, winding check (scaled in x and y for readability)
  const grip = new THREE.Mesh(mergeColored([
    { g: alongZ(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12)).translate(0, 0, -BUTT + 0.015), color: '#262a2e' },
    { g: alongZ(new THREE.CylinderGeometry(0.027, 0.029, 0.33, 12, 10)).translate(0, 0, -0.235), color: '#c9a173', fn: (x, y, z, c) => { c.set('#c9a173').offsetHSL(0, 0, (hash(Math.round(z * 90)) - 0.5) * 0.09 + (hash(x * 31 + y * 17 + z * 7) - 0.5) * 0.05); } },
    { g: alongZ(new THREE.CylinderGeometry(0.02, 0.02, 0.15, 12)).translate(0, 0, 0), color: '#5a6670', fn: (x, y, z, c) => { c.set(Math.abs(z) > 0.06 ? '#c3ccd2' : '#3c4650'); } },
    { g: alongZ(new THREE.CylinderGeometry(0.019, 0.023, 0.15, 12, 6)).translate(0, 0, 0.15), color: '#c9a173', fn: (x, y, z, c) => { c.set('#c9a173').offsetHSL(0, 0, (hash(Math.round(z * 90) + 7) - 0.5) * 0.09); } },
    { g: alongZ(new THREE.CylinderGeometry(0.0145, 0.019, 0.025, 12)).translate(0, 0, 0.235), color: '#1c1f23' },
  ]), rodMat);
  grip.castShadow = true;
  // the blank bends: a dynamic tube from BLANK0 to the tip, with thread wraps at each guide
  const SAMP = [];
  for (let i = 0; i <= 22; i++) SAMP.push(BLANK0 + (ROD_L - BLANK0) * i / 22);
  for (const g of GUIDE_S) SAMP.push(g - 0.022, g + 0.022);
  SAMP.push(ROD_L - 0.022); SAMP.sort((a, b) => a - b);
  const NR = SAMP.length;
  const ringR = new Float32Array(NR), CUM = new Float32Array(NR);
  {
    const r = (s) => lerp(0.0135, 0.0036, Math.pow((s - BLANK0) / (ROD_L - BLANK0), 0.85));
    for (let i = 0; i < NR; i++) ringR[i] = r(SAMP[i]);
    // curvature share along the blank: moment (distance to the tip) over stiffness (radius^4, softened): a fast-action rod
    let acc = 0; CUM[0] = 0;
    for (let i = 1; i < NR; i++) {
      const sm = (SAMP[i] + SAMP[i - 1]) / 2, u = (sm - BLANK0) / (ROD_L - BLANK0), rr = r(sm) / 0.0135;
      acc += (SAMP[i] - SAMP[i - 1]) * Math.pow(1 - u + 0.04, 0.9) / Math.pow(rr, 2.1); CUM[i] = acc;
    }
    for (let i = 0; i < NR; i++) CUM[i] /= acc;
  }
  const blankGeo = new THREE.BufferGeometry();
  const bPos = new Float32Array(NR * RAD * 3), bNor = new Float32Array(NR * RAD * 3), bCol = new Float32Array(NR * RAD * 3);
  { const idx = [];
    for (let i = 0; i < NR - 1; i++) for (let r = 0; r < RAD; r++) {
      const a = i * RAD + r, b = i * RAD + (r + 1) % RAD, c = (i + 1) * RAD + r, d = (i + 1) * RAD + (r + 1) % RAD;
      idx.push(a, c, b, b, c, d);
    }
    blankGeo.setIndex(idx);
    for (let i = 0; i < NR; i++) {
      const s = SAMP[i]; let wrapC = null;
      for (const g of GUIDE_S) if (Math.abs(s - g) < 0.03) wrapC = '#d6aa45';
      if (s > ROD_L - 0.03) wrapC = '#aab4ba';
      _c.set(wrapC ?? '#163848');
      if (!wrapC && (i & 1)) _c.offsetHSL(0, 0, 0.015);
      for (let r = 0; r < RAD; r++) { const k = (i * RAD + r) * 3; bCol[k] = _c.r; bCol[k + 1] = _c.g; bCol[k + 2] = _c.b; }
    }
  }
  blankGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3).setUsage(THREE.DynamicDrawUsage));
  blankGeo.setAttribute('normal', new THREE.BufferAttribute(bNor, 3).setUsage(THREE.DynamicDrawUsage));
  blankGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
  const blank = new THREE.Mesh(blankGeo, rodMat); blank.frustumCulled = false; blank.castShadow = true;
  // guides: a ring on a two-legged frame, hanging under the blank; one instanced draw call (6 guides + tip top)
  const guideGeo = mergeColored([
    { g: new THREE.TorusGeometry(1, 0.2, 6, 14), color: '#b7c1c8' },
    { g: new THREE.TorusGeometry(0.82, 0.12, 4, 14), color: '#2b2f33' },
    { g: new THREE.BoxGeometry(0.16, 1.9, 0.16).rotateZ(0.42).translate(0.55, 1.85, 0), color: '#9aa4ab' },
    { g: new THREE.BoxGeometry(0.16, 1.9, 0.16).rotateZ(-0.42).translate(-0.55, 1.85, 0), color: '#9aa4ab' },
  ]);
  const guides = new THREE.InstancedMesh(guideGeo, rodMat, GUIDE_N + 1); guides.frustumCulled = false; guides.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // spinning reel under the seat: body (static), rotor with bail (spins about the rod axis), handle (cranks about x)
  const reel = new THREE.Group(); reel.name = 'fishing-reel';
  const reelBody = new THREE.Mesh(mergeColored([
    { g: new THREE.BoxGeometry(0.012, 0.06, 0.05).translate(0, -0.03, 0), color: '#30363c' },
    { g: new THREE.BoxGeometry(0.03, 0.006, 0.09).translate(0, -0.003, 0), color: '#30363c' },
    { g: new THREE.SphereGeometry(1, 14, 10).scale(0.03, 0.036, 0.04).translate(0, -0.088, -0.012), color: '#2c3238', fn: (x, y, z, c) => { if (Math.abs(x) > 0.024) c.set('#c3ccd2'); } },
    { g: alongZ(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 8)).translate(0, -0.085, 0.035), color: '#9aa4ab' },
    { g: alongZ(new THREE.CylinderGeometry(0.03, 0.03, 0.032, 16)).translate(0, -0.085, 0.072), color: '#f3ecd2', fn: (x, y, z, c) => { const rr = Math.hypot(x, y + 0.085); c.set(rr > 0.027 && Math.abs(z - 0.072) < 0.014 ? '#f6efd0' : '#c8d0d6'); } },
    { g: alongZ(new THREE.CylinderGeometry(0.034, 0.034, 0.006, 16)).translate(0, -0.085, 0.09), color: '#c8d0d6' },
  ]), makeToonMaterial({ vertexColors: true, key: 'fx-reel' }));
  const rotor = new THREE.Mesh(mergeColored([
    { g: alongZ(new THREE.CylinderGeometry(0.036, 0.03, 0.03, 14, 1, true)), color: '#2c3238' },
    { g: new THREE.TorusGeometry(0.04, 0.0035, 4, 16, Math.PI).rotateZ(Math.PI / 2).translate(0, 0, 0.03), color: '#d8dde0' },
    { g: new THREE.BoxGeometry(0.008, 0.012, 0.04).translate(0.036, 0, 0.012), color: '#9aa4ab' },
    { g: new THREE.BoxGeometry(0.008, 0.012, 0.04).translate(-0.036, 0, 0.012), color: '#9aa4ab' },
  ]), reelBody.material);
  rotor.position.set(0, -0.085, 0.04);
  const handle = new THREE.Mesh(mergeColored([
    { g: new THREE.CylinderGeometry(0.004, 0.004, 0.035, 6).rotateZ(Math.PI / 2).translate(-0.0175, 0, 0), color: '#9aa4ab' },
    { g: new THREE.BoxGeometry(0.006, 0.065, 0.01).translate(-0.036, -0.03, 0), color: '#c3ccd2' },
    { g: new THREE.CylinderGeometry(0.009, 0.009, 0.03, 8).rotateZ(Math.PI / 2).translate(-0.05, -0.06, 0), color: '#1f2226' },
  ]), reelBody.material);
  handle.position.set(-0.03, -0.088, -0.012);
  reel.add(reelBody, rotor, handle);
  reel.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  rod.add(grip, blank, guides, reel);
  scene.add(rod);
  const knob = new THREE.Vector3(-0.065, -0.06, 0);   // handle knob, in handle space

  // ------------------------------------------------------------------ float (bait) and lures
  const bobber = new THREE.Group(); bobber.visible = false;
  {
    const g = new THREE.SphereGeometry(0.36, 14, 10), col = new Float32Array(g.attributes.position.count * 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); const c = y > 0.12 ? [1.0, 0.24, 0.16] : y > -0.02 ? [1, 0.86, 0.3] : [0.97, 0.97, 0.97]; col.set(c, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const ball = new THREE.Mesh(g, makeToonMaterial({ vertexColors: true, key: 'fx-bobber' })); ball.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6).translate(0, 0.6, 0), makeToonMaterial({ color: 0xffd27a, key: 'fx-stem' }));
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
    halo.position.y = -0.02; halo.renderOrder = 3; halo.name = 'halo';
    bobber.add(ball, stem, halo);
  }
  const halo = bobber.getObjectByName('halo');
  scene.add(bobber);
  // every bait and lure model (tackle-look.js), the chum slick, the stern teaser and the tackle box picker
  const looks = createLureLooks(scene), chum = createChum({ scene, ocean }), teaser = createTeaser({ scene, ocean }), box = createTackleBox();
  const lureMeshes = looks.meshes;
  for (const id of ['spoon', 'popper', 'jig', 'plug']) looks.get(id);   // the Phase 3 four, ready at once
  // the gaff: a pole with a hook, used beside the boat
  const gaff = new THREE.Mesh(mergeColored([
    { g: alongZ(new THREE.CylinderGeometry(0.022, 0.026, 1.9, 8)).translate(0, 0, 0.95), color: '#7a5a3a', fn: (x, y, z, c) => { if (z < 0.35) c.set('#2c3238'); } },
    { g: new THREE.TorusGeometry(0.09, 0.012, 5, 14, Math.PI * 1.2).rotateY(Math.PI / 2).rotateX(-0.5).translate(0, -0.08, 1.92), color: '#c8d0d6' },
  ]), makeToonMaterial({ vertexColors: true, key: 'fx-gaff' }));
  gaff.visible = false; gaff.castShadow = true; scene.add(gaff);

  // ------------------------------------------------------------------ line: spool, through the guides, out to the lure.
  // A camera-facing ribbon with vertex colours: tension tint and a moving glint where the line catches the sun.
  const linePos = new Float32Array(LINE_N * 2 * 3), lineCol = new Float32Array(LINE_N * 2 * 3), lineGeo = new THREE.BufferGeometry();
  const pts = new Float32Array(LINE_N * 3), ptsWet = new Uint8Array(LINE_N);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3).setUsage(THREE.DynamicDrawUsage));
  { const idx = []; for (let i = 0; i < LINE_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } lineGeo.setIndex(idx); }
  const lineMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.frustumCulled = false; lineMesh.visible = false;
  scene.add(lineMesh);
  const LINE_CALM = new THREE.Color(0xf3ead0), LINE_TIGHT = new THREE.Color(0xffb54d), LINE_DANGER = new THREE.Color(0xff4f3f), LINE_WET = new THREE.Color(0x8fc4cf);
  const lineC = new THREE.Color();

  // ------------------------------------------------------------------ rings, droplets, landing marker, arc preview, run arrow
  const RINGS = 12, ringGeo = new THREE.RingGeometry(0.82, 1, 36).rotateX(-Math.PI / 2), rings = [];
  for (let i = 0; i < RINGS; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xf4fbff, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; m.renderOrder = 3; m.frustumCulled = false; scene.add(m); rings.push({ m, age: 0, life: 1, size: 1, x: 0, z: 0 });
  }
  let ringNext = 0;
  function spawnRing(x, z, size, life = 1.1) { const r = rings[ringNext++ % RINGS]; r.age = 0; r.life = life; r.size = size; r.x = x; r.z = z; r.m.visible = true; }
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.62, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthWrite: false }));
  marker.visible = false; marker.renderOrder = 3; marker.frustumCulled = false; scene.add(marker);
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7b6b, transparent: true, opacity: 0.9, depthWrite: false }));
  { const c2 = new THREE.Mesh(cross.geometry, cross.material); c2.rotation.y = Math.PI / 2; cross.add(c2); }
  cross.visible = false; cross.renderOrder = 3; scene.add(cross);

  const dropTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 2, 16, 16, 15); gr.addColorStop(0, '#fff'); gr.addColorStop(0.6, '#f4fbff'); gr.addColorStop(1, 'rgba(244,251,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const arcPos = new Float32Array(ARC_N * 3), arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPos, 3).setUsage(THREE.DynamicDrawUsage));
  const arc = new THREE.Points(arcGeo, new THREE.PointsMaterial({ size: 0.75, map: dropTex, color: 0xffd27a, transparent: true, opacity: 0.85, depthWrite: false }));
  arc.frustumCulled = false; arc.visible = false; arc.renderOrder = 3; scene.add(arc);

  const arrow = (() => {
    const s = new THREE.Shape();
    s.moveTo(0, 1.6); s.lineTo(0.95, 0.35); s.lineTo(0.38, 0.35); s.lineTo(0.38, -1.0); s.lineTo(-0.38, -1.0); s.lineTo(-0.38, 0.35); s.lineTo(-0.95, 0.35); s.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a55, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 4; m.frustumCulled = false; scene.add(m); return m;
  })();

  const DROPS = 140, dropPos = new Float32Array(DROPS * 3), dropVel = new Float32Array(DROPS * 3), dropLife = new Float32Array(DROPS);
  for (let i = 0; i < DROPS; i++) dropPos[i * 3 + 1] = -1000;
  const dropGeo = new THREE.BufferGeometry(); dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3).setUsage(THREE.DynamicDrawUsage));
  const drops = new THREE.Points(dropGeo, new THREE.PointsMaterial({ size: 0.3, map: dropTex, transparent: true, depthWrite: false, sizeAttenuation: true }));
  drops.frustumCulled = false; drops.renderOrder = 3; scene.add(drops);
  let dropNext = 0;
  function splash(x, y, z, n, speed, spread = 0.5, r0 = 0.1) {
    try { soundSplash(x, z, n, speed); } catch (e) { /* the reel sound is not set up yet */ }
    for (let i = 0; i < n; i++) {
      const k = (dropNext++ % DROPS) * 3, a = Math.random() * 6.283, h = rand(0.35, 1) * speed, rr = r0 * Math.random();
      dropPos[k] = x + Math.sin(a) * rr; dropPos[k + 1] = y + 0.1; dropPos[k + 2] = z + Math.cos(a) * rr;
      dropVel[k] = Math.sin(a) * rand(0.2, 0.9) * speed * spread; dropVel[k + 1] = h * (spread > 0.6 ? 1.6 : 2.4); dropVel[k + 2] = Math.cos(a) * rand(0.2, 0.9) * speed * spread;
      dropLife[k / 3] = rand(0.5, 0.9);
    }
  }
  function updateDrops(dt, t) {
    for (let i = 0; i < DROPS; i++) {
      if (dropLife[i] <= 0) continue;
      const k = i * 3; dropLife[i] -= dt; dropVel[k + 1] -= 9.8 * dt;
      dropPos[k] += dropVel[k] * dt; dropPos[k + 1] += dropVel[k + 1] * dt; dropPos[k + 2] += dropVel[k + 2] * dt;
      if (dropLife[i] <= 0 || dropPos[k + 1] < Math.max(ocean.heightAt(dropPos[k], dropPos[k + 2], t), world.groundAt(dropPos[k], dropPos[k + 2])) - 0.05) { dropLife[i] = 0; dropPos[k + 1] = -1000; }
    }
    dropGeo.attributes.position.needsUpdate = true;
  }
  function updateRings(dt, t) {
    for (const r of rings) {
      if (!r.m.visible) continue;
      r.age += dt; const u = r.age / r.life;
      if (u >= 1) { r.m.visible = false; continue; }
      const s = r.size * (0.25 + 0.75 * (1 - (1 - u) * (1 - u)));
      r.m.scale.set(s, 1, s); r.m.position.set(r.x, ocean.heightAt(r.x, r.z, t) + 0.05, r.z); r.m.material.opacity = (1 - u) * 0.9;
    }
  }

  // ------------------------------------------------------------------ fish meshes (real species meshes, one instance each)
  const fishMeshes = new Map(); let fishMesh = null;
  let warmQueue = rodSpecies().slice(), warmN = SPECIES.length;
  function meshFor(sp) {
    let f = fishMeshes.get(sp.id);
    if (!f) { const mesh = buildSpeciesMesh(sp, 1); mesh.visible = false; scene.add(mesh); f = { mesh, swim: mesh.geometry.getAttribute('aSwim') }; fishMeshes.set(sp.id, f); }
    return f;
  }
  let fishPhase = 0;
  function placeFish(f, sp, len, x, y, z, yaw, pitch, roll, amp, dt, freqMul, show = 1) {
    fishPhase += dt * 6.2832 * (sp.swim?.freq ?? 3) * freqMul;
    _e.set(-pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.setScalar((len / sp.length) * (sp.show ?? 1) * show));
    f.mesh.setMatrixAt(0, _m); f.mesh.instanceMatrix.needsUpdate = true;
    f.swim.array[0] = fishPhase; f.swim.array[1] = amp; f.swim.needsUpdate = true;
    f.mesh.visible = true;
  }
  function hideFish() { if (fishMesh) { fishMesh.mesh.visible = false; fishMesh = null; } }

  // ------------------------------------------------------------------ reel sound: a ratchet click, faster as line goes out (the scream)
  // A soft tonal click (a damped 2.6 kHz ping, not raw noise), capped at 34 clicks a second; above that the clicks blur
  // into a smooth drag buzz (looped noise through a moving band-pass) that fades in and out with ramps, never jumps.
  const sound = { ac: null, gain: null, clickGain: null, buf: null, buzz: null, band: null, buzzGain: null, next: 0, nextSplash: 0, sfx: null, on: true, live: false };
  function initSound() {
    if (sound.ac) return;
    try {
      if (!audio.ctx) return;   // the shared context (audio.js), made on the first click or key
      const ac = sound.ac = audio.ctx, sr = ac.sampleRate;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.5; lp.connect(audio.out);
      // (0.09: the softer click is a few dB quieter than the old ping at the same gain)
      sound.gain = ac.createGain(); sound.gain.gain.value = 0.09; sound.gain.connect(lp);
      sound.clickGain = ac.createGain(); sound.clickGain.gain.value = 0.55; sound.clickGain.connect(sound.gain);
      // a pawl on a toothed wheel: a low wooden knock (330 Hz, the body) under a softer ping (1.9 kHz), a slow 1.5 ms start so it ticks and does not snap
      const n = Math.round(sr * 0.018), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) { const t = i / sr, a = Math.min(1, i / (sr * 0.0015)), body = Math.exp(-t * 300) * Math.sin(2 * Math.PI * 330 * t), ping = Math.exp(-t * 480) * (0.55 * Math.sin(2 * Math.PI * 1900 * t) + 0.15 * Math.sin(2 * Math.PI * 3900 * t)); d[i] = a * (0.7 * body + ping + 0.1 * Math.exp(-t * 700) * (Math.random() * 2 - 1)); }
      sound.buf = b;
      const nb = ac.createBuffer(1, sr, sr), nd = nb.getChannelData(0);
      let last = 0; for (let i = 0; i < sr; i++) { last = last * 0.75 + (Math.random() * 2 - 1) * 0.25; nd[i] = last * 1.6; }
      sound.noise = nb;
      sound.sfx = ac.createGain(); sound.sfx.gain.value = 0.35; const sl = ac.createBiquadFilter(); sl.type = 'lowpass'; sl.frequency.value = 3800; sl.Q.value = 0.5; sound.sfx.connect(sl); sl.connect(audio.out);
      sound.band = ac.createBiquadFilter(); sound.band.type = 'bandpass'; sound.band.frequency.value = 1300; sound.band.Q.value = 1.4;
      sound.buzzGain = ac.createGain(); sound.buzzGain.gain.value = 0; sound.band.connect(sound.buzzGain); sound.buzzGain.connect(sound.gain);
    } catch (err) { sound.ac = null; }
  }
  (globalThis.__twAudio ??= {}).fishing = { sound, updateSound, soundSplash };   // (the offline audio test renders the reel from here)
  audio.onReady(initSound);
  // Every visible splash makes a sound, scaled by how many drops it throws and how far it is from the camera: a soft low thump
  // for the heavier ones under a burst of water (dark noise, brightness falling away). Rate-limited so a running fish is a patter.
  function soundSplash(x, z, n, speed) {
    const ac = sound.ac; if (!ac || !sound.sfx || ac.state === 'suspended' || !sound.on || document.hidden) return;
    const now = ac.currentTime; if (now < sound.nextSplash) return;
    const d = Math.hypot(x - camera.position.x, z - camera.position.z), v = Math.min(1, n / 40) * Math.min(1, 0.45 + speed * 0.2) / (1 + d / 22);
    if (v < 0.03) return;
    sound.nextSplash = now + 0.09 + Math.random() * 0.06;
    const t0 = now + 0.01, dur = 0.22 + 0.55 * v, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = sound.noise; src.playbackRate.value = 0.8 + Math.random() * 0.5;
    f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.setValueAtTime(1100 + 1500 * v, t0); f.frequency.exponentialRampToValueAtTime(260, t0 + dur);
    g.gain.value = 0; g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.9 * v, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(sound.sfx); src.start(t0, Math.random() * 0.5, dur + 0.05);
    if (n >= 14) {
      const o = ac.createOscillator(), og = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(150 + Math.random() * 40, t0); o.frequency.exponentialRampToValueAtTime(60, t0 + 0.14);
      og.gain.value = 0; og.gain.setValueAtTime(0.0001, t0); og.gain.linearRampToValueAtTime(0.5 * v, t0 + 0.01); og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      o.connect(og); og.connect(sound.sfx); o.start(t0); o.stop(t0 + 0.2);
    }
  }
  function updateSound(clicksPerSec) {
    const ac = sound.ac; if (!ac || ac.state === 'suspended') return;
    const now = ac.currentTime, on = sound.on && !document.hidden;
    const cps = on ? clicksPerSec : 0;
    const buzzK = Math.min(1, Math.max(0, (cps - 26) / 40));
    if (buzzK > 0 && !sound.buzz) {
      sound.buzz = ac.createBufferSource(); sound.buzz.buffer = sound.noise; sound.buzz.loop = true; sound.buzz.connect(sound.band); sound.buzz.start();
    }
    if (sound.buzz) {
      sound.buzzGain.gain.setTargetAtTime(buzzK * 0.9, now, buzzK > 0 ? 0.06 : 0.12);   // (the scream was 6 dB quieter than the slow clicks; it is the loud moment)
      sound.band.frequency.setTargetAtTime(1000 + Math.min(cps, 120) * 7, now, 0.15);
      if (buzzK === 0 && sound.buzzGain.gain.value < 0.002) { sound.buzz.stop(); sound.buzz.disconnect(); sound.buzz = null; }
    }
    sound.clickGain.gain.setTargetAtTime(0.55 * (1 - 0.7 * buzzK), now, 0.05);
    if (cps < 2) { sound.next = now; return; }
    if (sound.next < now) sound.next = now;
    const gap = 1 / Math.min(cps, 34);
    while (sound.next < now + 0.08) {
      const src = ac.createBufferSource(); src.buffer = sound.buf; src.playbackRate.value = 0.94 + Math.random() * 0.1; src.connect(sound.clickGain); src.start(sound.next);
      sound.next += gap * (0.92 + Math.random() * 0.16);
    }
  }

  // ------------------------------------------------------------------ tackle (owned baits and lures live in state.g.tackle; tackle.js)
  const localTackle = normalizeTackle({ own: ['bait'], cur: 'bait' });
  const tk = () => {
    if (!game || !game.g) return localTackle;
    if (!tackleOk(game.g.tackle)) game.g.tackle = normalizeTackle(game.g.tackle);
    return game.g.tackle;
  };
  let pendingTackle = null;
  const saveSoon = () => { try { game?.emit?.('change'); } catch (e) { /* no listeners */ } };
  const tackle = {
    list: TACKLE,
    get current() { const t = tk(); return TACKLE_BY[t.cur] && t.own.includes(t.cur) ? t.cur : 'bait'; },
    owns(id) { return id === 'bait' || countOf(tk(), id) > 0; },
    count(id) { return countOf(tk(), id); },
    get teaserOn() { return !!tk().teaser; },
    select(id) {
      const t = tk(), x = TACKLE_BY[id]; if (!x || !tackle.owns(id)) return false;
      if (x.mode === 'teaser') { t.teaser = !t.teaser; return true; }
      if (x.mode === 'chum') return false;
      if (!t.own.includes(id)) t.own.push(id);
      t.cur = id; return true;
    },
    buy(id) {
      const x = TACKLE_BY[id]; if (!x) return { ok: false, reason: 'There is no such bait or lure.' };
      if (!x.sold?.includes('home')) return { ok: false, reason: x.gather ? `${x.name} is not sold here. ${x.how}` : `${x.name} is not sold at this market.` };
      const t = tk(), stack = x.pack != null || isConsumable(x);
      if (!stack && countOf(t, id) >= 3) return { ok: false, reason: `You already have three of the ${x.name.toLowerCase()}. That is all your tackle box holds.` };
      const money = game?.g?.money ?? 0;
      if (money < x.price) return { ok: false, reason: `Not enough money: it costs ${x.price} coins and you have ${money}.` };
      game.addMoney(-x.price); addItem(t, id, x.pack ?? 1);
      if (x.mode !== 'chum' && x.mode !== 'teaser') t.cur = id;
      game.save?.();
      return { ok: true };
    },
    /** Use up or lose one of an item; falls back to plain bait when the last one goes. Returns what is left. */
    spend(id) { const left = useItem(tk(), id); saveSoon(); return left; },
    add(id, n = 1) { const r = addItem(tk(), id, n); saveSoon(); return r; },
    /** Owned items in tackle-box order (line items, then the teaser and the chum bucket). */
    owned() { const t = tk(); return TACKLE.filter((x) => x.id === 'bait' || countOf(t, x.id) > 0); },
    /** Next owned bait or lure for the line. */
    next() { const own = tackle.owned().filter((x) => x.mode !== 'teaser' && x.mode !== 'chum'); const i = own.findIndex((x) => x.id === tackle.current); return own[(i + 1) % own.length].id; },
  };
  if (market && typeof market.addTab === 'function') {
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    market.addTab({
      id: 'tackle', label: 'Tackle',
      render() {
        let h = '<p class="twm-hint top">Each bait or lure brings different fish. Tap T while fishing for the next one you own; hold T to open your tackle box. Baits get used up; lures can be lost.</p><div class="twm-rows">';
        for (const [g, label] of TK_GROUPS) {
          const items = TACKLE.filter((x) => x.group === g); if (!items.length) continue;
          h += `<div class="twm-row twm-sub"><div class="twm-name"><b>${esc(label)}</b></div></div>`;
          for (const x of items) {
            const n = tackle.count(x.id), own = x.id === 'bait' || n > 0, cur = tackle.current === x.id, can = (game?.g?.money ?? 0) >= x.price;
            const sold = x.sold?.includes('home'), stack = x.pack != null || isConsumable(x);
            const have = x.id === 'bait' ? 'Always' : n > 0 ? (stack ? `${n} in the box` : n > 1 ? `${n} owned` : 'Owned') : x.gather ? 'Gather it' : '';
            const best = x.mode === 'chum' || x.mode === 'teaser' ? '' : `<br>Best retrieve: ${esc(RETRIEVE_TEXT[x.best])}.`;
            h += `<div class="twm-row${cur ? ' best' : ''}"><div class="twm-name"><b>${esc(x.name)}</b>${cur ? ' <em>On the line</em>' : ''}${have ? ` <small>${esc(have)}</small>` : ''}<span>${esc(x.desc)}<br>${esc(x.how)}${best}</span></div>`;
            if (sold && x.id !== 'bait') {
              const lbl = x.pack > 1 ? `${x.price}<small> coins for ${x.pack}</small>` : `${x.price}<small> coins</small>`;
              h += `<div class="twm-val${can ? '' : ' dim'}">${lbl}</div><button class="${can ? 'go' : ''}" data-act="tk-buy" data-id="${x.id}" data-key="tb-${x.id}">Buy</button>`;
              if (own && !cur && x.mode !== 'chum' && x.mode !== 'teaser') h += `<button data-act="tk-use" data-id="${x.id}" data-key="tu-${x.id}">Use</button>`;
            } else if (own && !cur && x.mode !== 'chum' && x.mode !== 'teaser') h += `<div class="twm-val dim">${x.id === 'bait' ? 'Free' : ''}</div><button data-act="tk-use" data-id="${x.id}" data-key="tu-${x.id}">Use</button>`;
            else h += `<div class="twm-val dim">${x.id === 'bait' ? 'Free' : sold ? '' : 'Not sold'}</div>`;
            h += '</div>';
          }
        }
        return h + '</div>';
      },
      act(a, d) {
        const x = TACKLE_BY[d.id];
        if (a === 'tk-buy') { const r = tackle.buy(d.id); return r.ok ? { note: x.mode === 'chum' ? 'Bought a chum bucket. Hold T while fishing to throw it.' : x.mode === 'teaser' ? 'Bought the flasher teaser. Hold T while fishing to put it out.' : `Bought: ${x.pack > 1 ? x.pack + ' x ' : ''}${x.name.toLowerCase()}. It is on your line now.` } : { note: r.reason, bad: true }; }
        if (a === 'tk-use') { tackle.select(d.id); return { note: `${x.name} on the line.` }; }
        return undefined;
      },
    });
  }

  // ------------------------------------------------------------------ state
  const api = { active: false, get state() { return state === 'gaff' ? 'fight' : state; },
    // Where the camera should also look while fishing: the float or lure once it is out, the cast marker while aiming, else null.
    get lookAt() { return lureOut ? bob : marker.visible ? marker.position : null; } };
  let state = 'idle', st = 0, clockT = 0;   // st = seconds in the current state
  let power = 0, castYaw = 0, yaw = 0, pitch = 0.95, pitchV = 0, heldTime = 0, reeling = false, reelRate = 0, reelSpin = 0, handleSpin = 0;
  let bendX = 0, bendY = 0, bendVX = 0, bendVY = 0, loadMag = 0, lineOut = 0, vis = 1;
  let msg = '', msgT = 0, msgTone = '', msgSub = '';
  const bob = new THREE.Vector3(), tip = new THREE.Vector3(), handPos = new THREE.Vector3(), handQ = new THREE.Quaternion(), qW = new THREE.Quaternion();
  const butt = new THREE.Vector3(), reelHandle = new THREE.Vector3(), lureDir = new THREE.Vector3(0, 0, 1);
  const rodState = { bend: 0, tip, reel: 0, phase: 'idle', hand: handPos, butt, reelHandle, tension: 0, lineOut: 0 };
  api.rodState = rodState; api.tackle = tackle;
  /** weather.js, for the rattler (it calls fish in a storm or fog); without it the page's __tw.weather is read. */
  api.setWeather = (w) => { weatherRef = w; };
  let lureOut = false;
  const fl = { sx: 0, sy: 0, sz: 0, tx: 0, tz: 0, dur: 1, apex: 3, started: false };
  const aimRes = { ok: false, x: 0, z: 0, d: 0, snapped: false };
  let bobDip = 0, twitch = 0, zone = 'open', zoneLabel = 'Open ocean', zoneWhat = '', surf = false, lureId = 'bait', water = 10;
  const shore = { x: 0, z: 0 };   // unit vector toward the shore at the float (surf wash)
  const bite = { t: 0, sec: 0, nibbles: 0, gap: 0, nibbling: false, picked: false, fast: false, ang: 0, none: false };
  const table = { ids: [], w: [], W: 0, mean: Infinity };
  const fish = { sp: null, len: 0.3, wt: 0.5, hit: null, y: -0.6, yaw: 0, thrash: 0, roll: 0, best: 0, jx: 0, jz: 0, jy: 0 };
  const lure = { depth: 0, depthT: 0, moving: false, hop: 0, pop: 0, spin: 0, speed: 0, dart: 0, zig: 1, tapT: 9, steadyT: 0, style: 'still', biteOff: -1, used: false };
  let item = TACKLE_BY.bait;   // the bait or lure on the line (tackle.js), kept in step with lureId
  const isBait = () => item.mode === 'float' || item.mode === 'bottom';
  const poseOut = { pitch: 0, yaw: 0, roll: 0, side: 0, pulse: 1 }, poseIn = { state: 'wait', moving: false, t: 0, st: 0, spin: 0, pop: 0, hop: 0, dart: 0, zig: 1 };
  const troll = { on: false, dist: 0, speed: 0, strikeT: -1 };
  const F = {};             // fight model state (see stepFight)
  const env = { ox: 0, oz: 0, rnd: Math.random, lineStrength: 1, reelSpeed: 1, depthAt, landR: 2.4, drag: 0.82, jumper: false, awayV: 0, maxLine: 130 };
  const landed = { where: 'bag', fx: 0, fy: 0, fz: 0, released: false };
  const gf = { phase: 'wait', t: 0, x: 0, z: 0, side: 1, sx: 0, sy: 0, sz: 0, done: false };
  const retract = { sx: 0, sy: 0, sz: 0, dur: 0.45 };
  const dbg = { fastBite: false, tensionPin: -1, pinCharge: false, lastEnd: '', events: [], forceSpecies: null };
  let lastCtx = null, aboard = false, boatSpeed = 0;

  function say(s, secs = 2.4, tone = '', sub = '') { msg = s; msgT = secs; msgTone = tone; msgSub = sub; }
  function setState(s) {
    const was = state; state = s; st = 0; api.active = s !== 'idle';
    if (s !== was) { try { if (s === 'flight') sfx.cast(power); else if (s === 'bite') sfx.bite(); else if (s === 'fight' && was !== 'gaff') sfx.hook(); } catch (e) { /* sound is a nicety */ } }
  }
  function surfaceY(x, z, t) { return ocean.heightAt(x, z, t); }
  function note(ev) { dbg.events.push(ev); if (dbg.events.length > 40) dbg.events.shift(); }
  const boatRef = () => boat ?? lastCtx?.boat ?? null;

  function hideLures() { bobber.visible = false; looks.hideAll(); lureOut = false; }
  function setItem(id) { lureId = TACKLE_BY[id] ? id : 'bait'; item = TACKLE_BY[lureId]; }
  let weatherRef = null;
  const stormNow = () => { const w = (weatherRef ?? globalThis.__tw?.weather)?.state; return w ? Math.max(w.storm ?? 0, (w.fog ?? 0) * 0.7) : 0; };
  const hourNow = () => { try { return game && game.hour ? game.hour() : null; } catch (e) { return null; } };
  function reset() {
    setState('idle'); hideFish(); hideLures(); lineMesh.visible = false; marker.visible = false; cross.visible = false; arc.visible = false; gaff.visible = false;
    arrow.visible = false; bite.nibbling = false; bite.nibbles = 0; bite.picked = false; reeling = false; troll.on = false; troll.strikeT = -1; lineOut = 0;
    for (const r of rings) r.m.visible = false;
    if (lure.used && isConsumable(item)) { tackle.spend(item.id); setItem(tackle.current); }
    lure.biteOff = -1; lure.used = false; lure.dart = 0; lure.tapT = 9; lure.steadyT = 0; lure.style = 'still';
    if (pendingTackle) {
      const p = TACKLE_BY[pendingTackle]; pendingTackle = null;
      if (p.mode === 'chum') throwChum(); else { tackle.select(p.id); setItem(tackle.current); say(`${p.name} on the line`, 2.4, 'gold', p.how); }
    }
  }
  function startRetract(text, secs, tone = '', sub = '') {
    if (text) say(text, secs ?? 2.6, tone, sub);
    retract.sx = bob.x; retract.sy = bob.y; retract.sz = bob.z; retract.dur = clamp(Math.hypot(bob.x - tip.x, bob.z - tip.z) * 0.03, 0.35, 0.9);
    hideFish(); arrow.visible = false; gaff.visible = false; troll.on = false; setState('retract');
  }

  // ------------------------------------------------------------------ zones and bites
  const reefD = (x, z) => { const r = world.reef; if (!r) return 9; return Math.hypot((x - r.x) / r.rx, (z - r.z) / r.rz); };
  /** Sea zone kind for fishing: the atlas zone, with the home reef's own outline and depth refining it near home. */
  function zoneAt(x, z) {
    let kind = atlasZoneAt(x, z).kind;
    const dep = depthAt(x, z);
    if (kind === 'reef' && world.reef && reefD(x, z) > 1.6 && dep > 12) kind = 'open';   // deep water off the home reef
    return kind;
  }
  function placeLabel(x, z, kind) {
    const dep = depthAt(x, z), dk = world.dock;
    if (dk && Math.abs(x - dk.x) < 10 && z < dk.zroot && z > dk.zend - 12 && dep > 1.2) return 'By the dock';
    if (dep < 2.6 && kind !== 'flats') return 'Shallows';
    return ZONE_LABEL[kind] ?? 'Open water';
  }
  function describeTable() {
    // the three likeliest species, in plain words
    const order = table.ids.map((id, i) => i).sort((a, b) => table.w[b] - table.w[a]).slice(0, 3);
    const names = order.map((i) => byId(table.ids[i])?.name.toLowerCase()).filter(Boolean);
    if (!names.length) return '';
    return names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  function readZone(x, z) {
    zone = zoneAt(x, z); water = Math.max(0.3, depthAt(x, z));
    surf = item.mode === 'float' && depthAt(x, z) < 1.4 && !aboard; shoreDir(x, z);
    biteTable(zone, lureId, water, { trolling: troll.on, speed: boatSpeed, alsoOpen: zone === 'reef' && water > 10, x, z, hour: hourNow(), storm: stormNow(), chum: chum.at(x, z) }, table);
    zoneLabel = placeLabel(x, z, zone); zoneWhat = describeTable();
  }
  function liveHits() {
    const hits = life.fishNear(bob.x, Math.max(-3, -water * 0.5), bob.z, 10, { families: ['bony'] });
    let n = 0; for (const h of hits) if (table.ids.includes(h.species.id)) n++;
    return { hits, n };
  }
  function scheduleBite(extra = 0) {
    let mean = table.mean;
    bite.none = !Number.isFinite(mean);
    if (bite.none) mean = 9999;
    else {
      if (surf) mean *= 0.8;                         // the surf stirs up food: fish feed in the wash
      if (isBait() && !troll.on && liveHits().n) mean *= 0.7;   // real fish nearby
      mean *= waitFactor(item, { chum: chum.at(bob.x, bob.z), teaser: tk().teaser && teaser.out > 0.5, trolling: troll.on });   // scent, chum, the teaser
      if (BITE_HOOKS.speed) mean *= BITE_HOOKS.speed(bob.x, bob.z);   // a bait ball nearby: the predators are feeding
      if (boat && boat.biteQuiet) mean *= boat.biteQuiet(bob.x, bob.z);   // shipyard.js: a quiet hull in the shallows (the flats skiff)
    }
    bite.sec = (dbg.fastBite ? 2.6 : bite.none || dbg.noBite ? 9999 : clamp(mean * rand(0.45, 1.4), 2.6, 60)) + extra;
    bite.t = 0; bite.nibbles = 0; bite.nibbling = false; bite.gap = 0; bite.picked = false; bite.fast = dbg.fastBite;
  }
  function pickCatch() {
    fish.hit = null;
    if (isBait() && !troll.on && Math.random() < 0.5) {
      const { hits } = liveHits();
      for (const h of hits) {
        if (!table.ids.includes(h.species.id)) continue;
        const f = clamp(h.length / h.species.length, 0.5, 1.2);
        fish.sp = h.species; fish.len = h.species.length * f; fish.hit = h; life.take(h, 60);
        break;
      }
    }
    if (!fish.hit) {
      fish.sp = byId(pickFrom(table)) ?? byId('sardine') ?? rodSpecies()[0];
      const r = fish.sp.length < 0.32 ? [0.85, 1.15] : sizeRange(troll.on && item.mode !== 'troll' && !item.troll ? TACKLE_BY.plug : item);
      fish.len = fish.sp.length * lerp(r[0], r[1], (Math.random() + Math.random()) / 2);
    }
    if (dbg.forceSpecies && byId(dbg.forceSpecies)) { fish.sp = byId(dbg.forceSpecies); fish.len = fish.sp.length * (dbg.forceLen ?? 0.95); }
    fish.wt = weightOf(fish.sp, fish.len);
    fishMesh = meshFor(fish.sp);
    bite.picked = true; bite.ang = Math.random() * 6.283;
  }
  function beginBite() {
    if (!bite.picked) pickCatch();
    setState('bite'); bobDip = 1; twitch = 1;
    const sy = surfaceY(bob.x, bob.z, clockT);
    if (item.mode === 'surface' || item.run === 'surface' && lure.depth < 0.5) { spawnRing(bob.x, bob.z, 3.2, 1.1); splash(bob.x, sy, bob.z, 30, 3.4); }
    else if (item.mode === 'float' || lure.depth < 1) { spawnRing(bob.x, bob.z, 2.6, 1.0); spawnRing(bob.x, bob.z, 1.4, 0.6); splash(bob.x, sy, bob.z, 18, 2.6); }
    fish.yaw = bite.ang + Math.PI / 2;
    say('', 0); note('bite');
  }
  function beginFight(ctx, strike = false) {
    lastCtx = ctx;
    newFight(F, fish.wt, bob.x, bob.z, ctx.origin.x, ctx.origin.z, Math.random);
    if (F.d < 2) { F.x = ctx.origin.x + Math.sin(castYaw) * 4; F.z = ctx.origin.z + Math.cos(castYaw) * 4; F.d = 4; }
    fish.y = Math.min(-0.6, bob.y); fish.thrash = 1; fish.roll = 0; fish.best = game?.g?.stats?.best?.[fish.sp.id] ?? 0;
    env.jumper = isJumper(fish.sp);
    setState('fight'); reeling = false; troll.on = false; lure.moving = false;
    // the bait is eaten; a toothy or heavy fish may bite through or bust off a lure a few seconds in
    if (isConsumable(item)) lure.used = true;   // taken off the count when the fight ends (reset), after the catch is logged
    lure.biteOff = dbg.biteOff ? 0.6 : Math.random() < biteOffChance(item, fish.sp, fish.wt) ? rand(1.2, 4) : -1;
    const sy = surfaceY(bob.x, bob.z, clockT);
    spawnRing(bob.x, bob.z, 2.8, 1.1); splash(bob.x, sy, bob.z, 20 + Math.round(20 * F.k), 2.8 + F.k);
    if (strike) {
      // a strike on a moving lure: it is hooked and already running, taking line (the reel screams)
      const dx = F.x - ctx.origin.x, dz = F.z - ctx.origin.z, d = Math.hypot(dx, dz) || 1;
      F.phase = 'run'; F.pt = 1.6 + 2.2 * F.k; F.runPow = 1; F.rdx = dx / d; F.rdz = dz / d; F.T = 0.6;
      if (env.jumper && Math.random() < 0.6) { F.jump = 0; F.jumpDur = 0.75 + 0.55 * F.k; F.jumpH = 1 + 2 * F.k; F.jumpHeld = false; F.jumps = 1; note('jump'); }
      say('Fish on! It is taking line', 2, 'good', 'Let it run, then hold to reel.');
    } else say('Fish on! Hold to reel', 1.6, 'good');
    note('hooked:' + fish.sp.id + (strike ? ':strike' : ''));
  }

  // ------------------------------------------------------------------ fight (per frame)
  let lastEv = '', evT = 0, wasAir = false, shakeT = 0;
  function updateFight(dt, t, ctx, held) {
    env.ox = ctx.origin.x; env.oz = ctx.origin.z;
    env.lineStrength = stat('lineStrength', 1); env.reelSpeed = stat('reelSpeed', 1);
    env.landR = 2.2 + Math.min(1.2, fish.len * 0.5) + (aboard ? 0.8 : 0);
    env.maxLine = 60 + 2.5 * stat('castRange', 28);
    env.drag = 0.8 + 0.03 * (env.lineStrength - 1);
    env.awayV = 0;
    const B = boatRef();
    if (aboard && B) {
      const dx = F.x - env.ox, dz = F.z - env.oz, d = Math.hypot(dx, dz) || 1;
      env.awayV = Math.max(0, -(Math.sin(B.heading) * B.speed * dx + Math.cos(B.heading) * B.speed * dz) / d);
    }
    const ev = stepFight(F, held, dt, env);
    if (dbg.tensionPin >= 0) F.T = dbg.tensionPin;
    if (ev) { lastEv = ev; evT = 0; note(ev); } else evT += dt;
    const sy = surfaceY(F.x, F.z, t), g = world.groundAt(F.x, F.z);
    // fish depth: fresh fish stay down, runs come up and throw water, a tired fish lies on its side at the surface
    const tired = F.stam < FIGHT.tired;
    fish.roll = lerp(fish.roll, tired ? 1.25 * (1 - F.stam / FIGHT.tired) + 0.3 : 0, Math.min(1, dt * 2));
    const yT = F.phase === 'run' ? -0.25 - 0.1 * Math.sin(t * 9) : tired ? -0.12 : lerp(-0.3, -0.65 - 0.6 * F.k, F.stam);
    fish.y = lerp(fish.y, Math.max(sy + yT, g + 0.12), Math.min(1, dt * 4));
    fish.thrash = lerp(fish.thrash, F.phase === 'run' ? 1 : F.phase === 'tell' ? 0.8 : tired ? 0.08 : 0.3, Math.min(1, dt * 5));
    const inAir = F.jump >= 0;
    if (inAir && !wasAir) { spawnRing(F.x, F.z, 2.4 + 1.5 * F.k, 1.0); splash(F.x, sy, F.z, 26 + Math.round(30 * F.k), 2.4 + 1.4 * F.k, 1.1, 0.3 + fish.len * 0.3); say('It jumps! Let go', 1.4, 'warn', 'Holding hard while it is in the air can pull the hook.'); }
    if (!inAir && wasAir) { spawnRing(F.x, F.z, 3 + 2 * F.k, 1.2); spawnRing(F.x, F.z, 1.6 + F.k, 0.8); splash(F.x, sy, F.z, 34 + Math.round(36 * F.k), 2.8 + 1.8 * F.k, 1.2, 0.4 + fish.len * 0.4); }
    wasAir = inAir;
    if (ev === 'shake') { shakeT = 0.5; bendVY -= 2.5 * (0.4 + F.k); }
    shakeT = Math.max(0, shakeT - dt);
    const ox = ctx.origin.x, oz = ctx.origin.z, inv = 0.6 / Math.max(F.d, 0.6);
    // the line meets the water just in front of the fish; in a leap it runs to the fish's mouth in the air
    if (inAir) {
      const u = clamp(F.jump / F.jumpDur, 0, 1);
      fish.y = sy + F.jumpH * 4 * u * (1 - u) - 0.2 + 0.2 * Math.abs(1 - 2 * u);
      const hd = fish.len * 0.45, hx = F.phase === 'rest' ? F.x - ox : F.rdx, hz = F.phase === 'rest' ? F.z - oz : F.rdz, hl = Math.hypot(hx, hz) || 1;
      bob.set(F.x + hx / hl * hd, fish.y, F.z + hz / hl * hd);
    } else bob.set(lerp(F.x, ox, inv), sy + 0.05, lerp(F.z, oz, inv));
    bobDip = lerp(bobDip, F.phase === 'run' ? 1 : F.phase === 'tell' ? 0.7 : tired ? 0 : 0.25, Math.min(1, dt * 5));
    if (!inAir && F.phase === 'run' && Math.random() < dt * (5 + 6 * F.k)) { spawnRing(F.x, F.z, 1.4 + F.k, 0.8); splash(F.x, sy, F.z, 3 + Math.round(4 * F.k), 1.6 + F.k); }
    if (F.phase === 'tell' && st > 0 && Math.random() < dt * 6) splash(F.x, sy, F.z, 4, 1.4 + F.k);
    if (shakeT > 0 && Math.random() < dt * 14) splash(F.x, sy, F.z, 2, 1.2 + F.k);
    if (tired && Math.random() < dt * 0.8) spawnRing(F.x, F.z, 0.9, 0.9);
    if (ev === 'tell' || ev === 'notyet') { spawnRing(F.x, F.z, 2.2 + F.k, 0.8); splash(F.x, sy, F.z, 8 + Math.round(10 * F.k), 2 + F.k); }
    if (ev === 'snap') {
      const lost = loseLure();
      splash(F.x, sy, F.z, 14, 2.5); startRetract('The line snapped', 3.2, 'warn', (F.spool ? 'It took all the line. Slow the boat and let it tire.' : 'Let go of the button while the fish runs.') + lost); dbg.lastEnd = 'snap'; return;
    }
    if (lure.biteOff >= 0 && st >= lure.biteOff && F.jump < 0) {
      const toothy = /barracuda|wahoo|moray|mackerel|lionfish/.test(fish.sp.id) || fish.sp.toothy;
      const lost = loseLure();
      splash(F.x, sy, F.z, 14, 2.5); startRetract(toothy ? 'It bit through the line' : 'It broke the lure off', 3.2, 'warn', (toothy ? 'Sharp teeth. Metal lures and baits stand up to them better.' : 'Too heavy a fish for that lure.') + lost);
      dbg.lastEnd = 'biteoff'; note('biteoff:' + item.id); return;
    }
    if (ev === 'thrown') {
      splash(F.x, sy, F.z, 14, 2.5);
      startRetract('It threw the hook', 3.2, 'warn', lastEv === 'jump' || F.jumpHeld ? 'You held it hard while it jumped. Let go when it leaps.' : 'The line went slack. Keep reeling while it rests.');
      dbg.lastEnd = 'thrown'; return;
    }
    if (ev === 'land') {
      const nearBoat = aboard || (B && Math.hypot(ox - B.position.x, oz - B.position.z) < 8);
      if (fish.wt >= BIG_KG && nearBoat && B) beginGaff(ctx, t); else landFish(ctx, t);
      return;
    }
    loadMag = 0.18 + F.T * 1.05;
    reeling = held && F.inV > 0;
    const pay = F.outV + F.slip * 6 + (F.spool ? 0 : env.awayV * 0.5);
    reelRate = reeling ? 6 + 3 * F.inV : pay > 0.3 ? -2.5 * pay : 0;
  }
  function landFish(ctx, t) {
    landed.fx = F.x; landed.fy = fish.y; landed.fz = F.z;
    const entry = { speciesId: fish.sp.id, name: fish.sp.name, length: fish.len, weight: fish.wt, method: 'rod' };
    if (fish.wt >= BIG_KG) entry.prefer = 'hold';
    let where;
    const well = baitWellFor(fish.sp);
    if (well && item.mode === 'sabiki' && tackle.count(well) < 24) {   // small fish on the sabiki go live into the bait well
      tackle.add(well, 1); where = 'well'; landed.wellN = tackle.count(well); landed.wellName = TACKLE_BY[well].name.toLowerCase();
      note('well:' + well);
    } else {
      try { where = log.add(entry); } catch (e) { console.error(e); where = null; }
    }
    landed.where = where === undefined ? 'bag' : where;   // older catch logs return nothing
    landed.released = landed.where === null;
    setState('landed'); hideLures(); arrow.visible = false;
    splash(F.x, surfaceY(F.x, F.z, t), F.z, 16, 2.4); spawnRing(F.x, F.z, 2.2, 1);
    dbg.lastEnd = 'landed:' + fish.sp.id; note(dbg.lastEnd);
    say('', 0);
  }

  // ------------------------------------------------------------------ gaffing a big fish beside the boat
  function gaffSpot(out, B) {
    const fx = Math.sin(B.heading), fz = Math.cos(B.heading), lx = fz, lz = -fx;   // forward, one beam
    out.x = B.position.x + lx * gf.side * 2.0 - fx * 1.6; out.z = B.position.z + lz * gf.side * 2.0 - fz * 1.6;
    return out;
  }
  function beginGaff(ctx, t) {
    const B = boatRef();
    const fx = Math.sin(B.heading), fz = Math.cos(B.heading);
    gf.side = ((F.x - B.position.x) * fz - (F.z - B.position.z) * fx) >= 0 ? 1 : -1;
    gf.phase = 'wait'; gf.t = 0; gf.x = F.x; gf.z = F.z; gf.done = false;
    setState('gaff'); hideLures(); arrow.visible = false;
    say('', 0); note('gaff');
  }
  function updateGaff(dt, t, ctx, fKey) {
    const B = boatRef();
    gaffSpot(_v4, B);
    gf.t += dt;
    if (gf.phase === 'wait') {
      gf.x = lerp(gf.x, _v4.x, Math.min(1, dt * 2)); gf.z = lerp(gf.z, _v4.z, Math.min(1, dt * 2));
      const sy = surfaceY(gf.x, gf.z, t);
      fish.y = lerp(fish.y, sy - 0.12, Math.min(1, dt * 3)); fish.roll = lerp(fish.roll, 1.35, Math.min(1, dt * 2)); fish.thrash = 0.1;
      if (Math.random() < dt * 0.9) spawnRing(gf.x, gf.z, 1.2, 0.9);
      F.x = gf.x; F.z = gf.z; F.d = Math.hypot(gf.x - ctx.origin.x, gf.z - ctx.origin.z); F.T = 0.45;
      bob.set(lerp(gf.x, ctx.origin.x, 0.2), sy + 0.05, lerp(gf.z, ctx.origin.z, 0.2));
      loadMag = 0.6; reelRate = 0;
      if (fKey) { gf.phase = 'swing'; gf.t = 0; note('gaffed'); }
      else if (ctx.press) say('Press F to gaff it', 1.6, 'gold');
      else if (gf.t > GAFF_WINDOW) {
        // it gets its breath back and runs again
        F.stam = 0.42; F.phase = 'tell'; F.pt = 0.35; F.rdx = (gf.x - ctx.origin.x) / (F.d || 1); F.rdz = (gf.z - ctx.origin.z) / (F.d || 1); F.T = 0.5;
        setState('fight'); lureOut = true; say('It got its breath back', 2.4, 'warn', 'Tire it again, then press F as soon as it is beside the boat.'); note('gaff-missed');
      }
      return;
    }
    // swing: the gaff reaches out and hooks it (0.35 s), then it is heaved over the rail into the hold (0.9 s)
    const sy = surfaceY(gf.x, gf.z, t);
    if (gf.phase === 'swing' && gf.t >= 0.35) { gf.phase = 'lift'; gf.t = 0; spawnRing(gf.x, gf.z, 2.6, 1); splash(gf.x, sy, gf.z, 30, 3); gf.sx = gf.x; gf.sy = fish.y; gf.sz = gf.z; }
    if (gf.phase === 'lift') {
      const u = Math.min(1, gf.t / 0.9), e = u * u * (3 - 2 * u);
      fish.y = lerp(gf.sy, B.position.y + 0.9, e) + 1.6 * Math.sin(Math.PI * u);
      gf.x = lerp(gf.sx, B.position.x - Math.sin(B.heading) * 1.2, e); gf.z = lerp(gf.sz, B.position.z - Math.cos(B.heading) * 1.2, e);
      fish.roll = lerp(1.35, 1.5, e);
      if (Math.floor(gf.t * 8) !== Math.floor((gf.t - dt) * 8) && u < 0.7) splash(gf.x, fish.y - 0.3, gf.z, 2, 0.5);
      if (u >= 1 && !gf.done) {
        gf.done = true;
        const entry = { speciesId: fish.sp.id, name: fish.sp.name, length: fish.len, weight: fish.wt, method: 'rod', prefer: 'hold' };
        let where; try { where = log.add(entry); } catch (e) { console.error(e); where = null; }
        landed.where = where === undefined ? 'bag' : where; landed.released = landed.where === null;
        dbg.lastEnd = 'gaffed:' + fish.sp.id + ':' + landed.where; note(dbg.lastEnd);
        if (landed.released) { splash(gf.x, sy, gf.z, 20, 2.6); say('No room in the hold', 3, 'warn', 'It slides back into the sea. Sell fish or buy a bigger hold.'); }
      }
      if (gf.t > 2.2) { reset(); return; }
    }
    F.x = gf.x; F.z = gf.z; loadMag = 0.25; reelRate = 0;
  }

  // ------------------------------------------------------------------ casting
  /** Landing point for a cast at distance R along yaw. Snaps to the nearest water along the line within reach. */
  function resolveLanding(o, a, R, maxR, out) {
    const sx = Math.sin(a), sz = Math.cos(a);
    out.ok = false; out.snapped = false;
    let best = -1, bd = 1e9;
    for (let d = MIN_LAND; d <= maxR + 1e-6; d += 0.5) {
      const x = o.x + sx * d, z = o.z + sz * d;
      if (!isWater(x, z)) continue;
      const k = Math.abs(d - R); if (k < bd) { bd = k; best = d; }
      if (d > R && best >= 0) break;
    }
    if (best < 0) { out.d = R; out.x = o.x + sx * R; out.z = o.z + sz * R; return out; }
    out.ok = true; out.snapped = bd > 0.5; out.d = best; out.x = o.x + sx * best; out.z = o.z + sz * best;
    return out;
  }
  function castRange(p) { const maxR = stat('castRange', 28) * (item.castK ?? 1); return MIN_RANGE + (maxR - MIN_RANGE) * p; }   // casting metal goes farther, a fly less far
  // camera.js: with ctx.aimRay (the crosshair ray, mouse captured) the cast goes to where that ray meets the water,
  // kept within the cast range; without it the distance comes from how long the button was held.
  function castDist(ctx) {
    const r = ctx.aimRay;
    if (r && r.direction.y < -1e-4) {
      const k = -r.origin.y / r.direction.y;
      if (k > 0) return clamp(Math.hypot(r.origin.x + r.direction.x * k - ctx.origin.x, r.origin.z + r.direction.z * k - ctx.origin.z), MIN_RANGE, castRange(1));
    }
    return r ? castRange(1) : castRange(power);   // a ray that never meets the water (looking at the sky) is a full cast
  }
  function groundClear(x, z, t) { const g = standY(x, z); return Math.max(g, surfaceY(x, z, t)); }

  // ------------------------------------------------------------------ rod pose: yaw and pitch springs; the blank bends with
  // line load, with its own inertia (the tip lags when the rod is swung) and a little droop under its own weight.
  function pose(dt, ctx) {
    let yawT = yawTarget(ctx), pitchT = 0.95, w = 7;
    switch (state) {
      case 'idle': pitchT = 0.95 + 0.02 * Math.sin(clockT * 1.7); w = 6; break;
      case 'charge': pitchT = lerp(1.05, 2.05, Math.min(1, power * 1.15)); w = 9; break;
      case 'whip': pitchT = st < 0.24 ? 0.22 : 0.62; w = st < 0.24 ? 26 : 9; break;
      case 'flight': pitchT = 0.6; w = 8; break;
      case 'wait':
        if (troll.on) pitchT = 0.75 + 0.04 * Math.sin(clockT * 1.1);
        else if (item.mode === 'jig' || item.mode === 'sabiki') pitchT = lure.hop > 0 ? 0.95 + 0.35 * Math.sin(Math.min(1, lure.hop) * Math.PI) : 0.7;
        else if (reeling && item.action === 'pop') pitchT = 0.45 + 0.18 * Math.max(0, Math.sin(lure.pop * Math.PI * 2));
        else pitchT = reeling ? 0.5 : 0.62 + 0.05 * Math.sin(clockT * 1.3);
        w = 6; break;
      case 'bite': pitchT = 0.6; w = 12; break;
      case 'fight': {
        // pump: lift while it rests and you reel, drop the tip toward a running fish
        const pump = reeling ? 0.18 * Math.sin(clockT * 2.4) : 0;
        pitchT = F.phase === 'run' || F.jump >= 0 ? 0.62 : 0.95 + pump - 0.25 * F.T; w = 6; break;
      }
      case 'gaff': pitchT = gf.phase === 'wait' ? 1.15 : 1.35; w = 6; break;
      case 'landed': pitchT = 1.3; w = 6; break;
      case 'retract': pitchT = 0.9; w = 6; break;
    }
    // critically damped pitch spring; its acceleration drives the blank's inertial flex
    const acc = w * w * (pitchT - pitch) - 2 * w * pitchV;
    pitchV += acc * dt; pitch += pitchV * dt;
    yaw += wrap(yawT - yaw) * Math.min(1, dt * (state === 'whip' ? 20 : 9));
    return acc;
  }
  function yawTarget(ctx) {
    if (state === 'idle') return ctx.facing;
    if (state === 'charge') return castYaw;
    if (state === 'landed') return yaw;
    const ex = state === 'fight' || state === 'gaff' ? F.x : bob.x, ez = state === 'fight' || state === 'gaff' ? F.z : bob.z;
    const dx = ex - ctx.origin.x, dz = ez - ctx.origin.z;
    return dx * dx + dz * dz > 0.5 ? Math.atan2(dx, dz) : yaw;
  }
  const rodInv = new THREE.Matrix4();
  const ringC = new Float32Array(NR * 3), ringQ = new Float32Array(NR * 4);
  function placeRod(ctx) {
    const hand = ctx.hand;
    if (hand) {
      if (rod.parent !== hand) hand.add(rod);
      hand.updateWorldMatrix(true, false); hand.getWorldPosition(handPos); hand.getWorldQuaternion(handQ);
    } else {
      if (rod.parent !== scene) scene.add(rod);
      handPos.copy(ctx.origin); handQ.identity();
    }
    vis = clamp(camera.position.distanceTo(handPos) / 8, 1, 2.4);   // thicker when far away, so it reads on screen
    grip.scale.set(vis, vis, 1); reel.scale.setScalar(Math.min(vis, 1.8)); reel.position.set(0, -0.012 * vis, 0);
    _q.setFromAxisAngle(AY, yaw); _q2.setFromAxisAngle(AX, -pitch); qW.copy(_q).multiply(_q2);
    if (hand) { rod.position.set(0, 0, 0); rod.quaternion.copy(handQ).invert().multiply(qW); }
    else { rod.position.copy(handPos); rod.quaternion.copy(qW); }
    rod.visible = true;
    rod.updateMatrixWorld(true);
    rodInv.copy(rod.matrixWorld).invert();
  }
  /** Bend the blank: load vector (local), inertial flex from the pitch acceleration, spring dynamics. */
  function bendRod(dt, acc, end) {
    // direction of the line pull at the tip, in rod space
    let lx = 0, ly = -1, lz = 0;
    if (end) { _v.copy(end).applyMatrix4(rodInv); lx = _v.x; ly = _v.y; lz = _v.z - ROD_L; const l = Math.hypot(lx, ly, lz); if (l > 1e-3) { lx /= l; ly /= l; lz /= l; } }
    const perp = Math.hypot(lx, ly), alpha = Math.atan2(perp, lz);   // angle between the rod axis and the line
    let tx = 0, ty = 0;
    if (perp > 1e-4 && loadMag > 0) { const m = Math.min(loadMag, alpha * 0.8 / 1.25); tx = lx / perp * m; ty = ly / perp * m; }
    // the tip lags when the rod swings (pitch acceleration), and droops a little under its own weight
    ty += clamp(-acc * 0.0007, -0.9, 0.9);
    _v.set(0, -1, 0).transformDirection(rodInv); tx += _v.x * 0.04; ty += _v.y * 0.04;
    if (twitch > 0) ty -= twitch * 0.25;
    const w = 24, z = 0.32;
    bendVX += (w * w * (tx - bendX) - 2 * z * w * bendVX) * dt; bendVY += (w * w * (ty - bendY) - 2 * z * w * bendVY) * dt;
    bendX += bendVX * dt; bendY += bendVY * dt;
  }
  function buildBlank() {
    const m = Math.hypot(bendX, bendY), th = m * 1.25;
    const nx = m > 1e-5 ? bendX / m : 0, ny = m > 1e-5 ? bendY / m : -1;
    _v3.set(-ny, nx, 0);                                   // bend axis: z cross n
    let px = 0, py = 0, pz = BLANK0, prevTh = 0;
    for (let i = 0; i < NR; i++) {
      const thi = th * CUM[i];
      if (i > 0) { const ds = SAMP[i] - SAMP[i - 1], tm = (thi + prevTh) / 2, c = Math.cos(tm), s = Math.sin(tm); px += nx * s * ds; py += ny * s * ds; pz += c * ds; }
      prevTh = thi;
      _q.setFromAxisAngle(_v3, thi);
      ringC[i * 3] = px; ringC[i * 3 + 1] = py; ringC[i * 3 + 2] = pz;
      ringQ[i * 4] = _q.x; ringQ[i * 4 + 1] = _q.y; ringQ[i * 4 + 2] = _q.z; ringQ[i * 4 + 3] = _q.w;
      _v.set(1, 0, 0).applyQuaternion(_q); _v2.set(0, 1, 0).applyQuaternion(_q);
      const rad = ringR[i] * vis;
      for (let r = 0; r < RAD; r++) {
        const a = (r / RAD) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (i * RAD + r) * 3;
        const ox = _v.x * c + _v2.x * s, oy = _v.y * c + _v2.y * s, oz = _v.z * c + _v2.z * s;
        bNor[k] = ox; bNor[k + 1] = oy; bNor[k + 2] = oz;
        bPos[k] = px + ox * rad; bPos[k + 1] = py + oy * rad; bPos[k + 2] = pz + oz * rad;
      }
    }
    blankGeo.attributes.position.needsUpdate = true; blankGeo.attributes.normal.needsUpdate = true;
    // guides follow the bend, hanging under the blank
    for (let gi = 0; gi <= GUIDE_N; gi++) {
      const s = gi < GUIDE_N ? GUIDE_S[gi] : ROD_L;
      let i = 1; while (i < NR - 1 && SAMP[i] < s) i++;
      const f = clamp((s - SAMP[i - 1]) / (SAMP[i] - SAMP[i - 1]), 0, 1);
      _p.set(lerp(ringC[(i - 1) * 3], ringC[i * 3], f), lerp(ringC[(i - 1) * 3 + 1], ringC[i * 3 + 1], f), lerp(ringC[(i - 1) * 3 + 2], ringC[i * 3 + 2], f));
      _q.set(ringQ[i * 4], ringQ[i * 4 + 1], ringQ[i * 4 + 2], ringQ[i * 4 + 3]);
      const rr = (gi < GUIDE_N ? GUIDE_R[gi] : 0.007) * vis, h = (gi < GUIDE_N ? GUIDE_H[gi] : 0.0) * vis;
      _v.set(0, -h, 0).applyQuaternion(_q); _p.add(_v);
      _m.compose(_p, _q, _s.setScalar(rr)); guides.setMatrixAt(gi, _m);
      // line points through the guides (rod space -> world)
      _v.copy(_p).applyMatrix4(rod.matrixWorld);
      pts[(1 + gi) * 3] = _v.x; pts[(1 + gi) * 3 + 1] = _v.y; pts[(1 + gi) * 3 + 2] = _v.z;
    }
    guides.instanceMatrix.needsUpdate = true;
    tip.set(pts[(1 + GUIDE_N) * 3], pts[(1 + GUIDE_N) * 3 + 1], pts[(1 + GUIDE_N) * 3 + 2]);
    // spool exit and reel handle in world space
    _v.set(0, -0.085, 0.072).applyMatrix4(reel.matrixWorld); pts[0] = _v.x; pts[1] = _v.y; pts[2] = _v.z;
    _v.set(0, 0, -BUTT).applyMatrix4(rod.matrixWorld); butt.copy(_v);
    rodState.bend = m;
  }
  function spinReel(dt) {
    handleSpin += reelRate * dt; reelSpin += reelRate * 5.2 * dt;   // gear ratio 5.2 : 1
    rotor.rotation.z = reelSpin; handle.rotation.x = handleSpin;
    handle.updateWorldMatrix(true, false); reelHandle.copy(knob).applyMatrix4(handle.matrixWorld);
    rodState.reel = reelRate / (Math.PI * 2);
  }

  // ------------------------------------------------------------------ line: through the guides, sagging and blown by the wind
  // when slack, straight under load, into the water to a sunk lure, catching the light as it moves.
  function buildLine(end, tension, t) {
    const n0 = 1 + GUIDE_N;                               // tip index
    const tx = pts[n0 * 3], ty = pts[n0 * 3 + 1], tz = pts[n0 * 3 + 2];
    const ex = end.x, ey = end.y, ez = end.z;
    const surfE = surfaceY(ex, ez, t), depthE = surfE - ey;
    const horiz = Math.hypot(ex - tx, ez - tz);
    // water entry point: the line runs straight under the water to a sunk lure
    let qx = ex, qy = ey, qz = ez;
    if (depthE > 0.08 && horiz > 0.2) {
      const f = 1 - clamp(depthE / (horiz * 0.9 + depthE + 0.01), 0.02, 0.65);
      qx = lerp(tx, ex, f); qz = lerp(tz, ez, f); qy = surfaceY(qx, qz, t);
    }
    const dist = Math.hypot(qx - tx, qz - tz) + Math.abs(qy - ty) * 0.3;
    const slack = clamp(1 - tension, 0, 1);
    const sag = clamp(slack * slack * dist * 0.12, 0, 3.2) + (state === 'flight' ? 0.02 * dist : 0);
    const W = ocean.wind, ws = (W?.speed ?? 5) * slack * slack * dist * 0.006;
    const wx = Math.sin(W?.dir ?? 0) * ws, wz = Math.cos(W?.dir ?? 0) * ws;   // ocean.js: the air moves toward (sin dir, cos dir)
    const strum = tension > 0.7 && state === 'fight' ? (tension - 0.7) * 0.05 : 0;
    const AIR = FREE_N - WATER_N;
    for (let j = 0; j < FREE_N; j++) {
      const idx = (n0 + 1 + j) * 3;
      let x, y, z, wet = 0;
      if (j < AIR) {
        const u = (j + 1) / AIR, b = 4 * u * (1 - u);
        x = lerp(tx, qx, u) + wx * b; z = lerp(tz, qz, u) + wz * b;
        y = lerp(ty, qy, u) - sag * b + (strum ? Math.sin(t * 70 + u * 18) * strum * b : 0);
        if (u < 0.999) { const c = groundClear(x, z, t) + 0.04; if (y < c) y = c; }
      } else {
        const u = (j - AIR + 1) / WATER_N;
        x = lerp(qx, ex, u); y = lerp(qy, ey, u); z = lerp(qz, ez, u); wet = depthE > 0.08 ? 1 : 0;
      }
      pts[idx] = x; pts[idx + 1] = y; pts[idx + 2] = z; ptsWet[n0 + 1 + j] = wet;
    }
    // smooth the draped part so it rolls over ridges instead of kinking
    for (let j = 1; j < AIR - 1; j++) {
      const i = (n0 + 1 + j) * 3 + 1;
      pts[i] = Math.max(pts[i], (pts[i - 3] + pts[i + 3]) * 0.5 - 0.02);
    }
    for (let i = 0; i <= n0; i++) ptsWet[i] = 0;
    // colours: tension tint, wet line darker, glint where the line is square to the sun-camera half vector
    if (state === 'fight' || state === 'gaff') {
      const T = F.T;
      if (T < 0.6) lineC.copy(LINE_CALM); else if (T < FIGHT.warnT) lineC.copy(LINE_CALM).lerp(LINE_TIGHT, (T - 0.6) / (FIGHT.warnT - 0.6));
      else lineC.copy(LINE_TIGHT).lerp(LINE_DANGER, clamp((T - FIGHT.warnT) / 0.12, 0, 1));
    } else lineC.copy(LINE_CALM);
    const cam = camera.position, sun = SHARED.sunDir.value, sunUp = clamp(sun.y * 3, 0, 1);
    const w = Math.max(0.004, cam.distanceTo(tip) * 0.0011);
    for (let i = 0; i < LINE_N; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(LINE_N - 1, i + 1) * 3, k = i * 3;
      _v.set(pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2]);           // tangent
      _v2.set(pts[k] - cam.x, pts[k + 1] - cam.y, pts[k + 2] - cam.z);                      // camera to point
      _v3.crossVectors(_v, _v2); const l = _v3.length(); if (l > 1e-9) _v3.multiplyScalar(w / l); else _v3.set(w, 0, 0);
      const o = i * 6;
      linePos[o] = pts[k] + _v3.x; linePos[o + 1] = pts[k + 1] + _v3.y; linePos[o + 2] = pts[k + 2] + _v3.z;
      linePos[o + 3] = pts[k] - _v3.x; linePos[o + 4] = pts[k + 1] - _v3.y; linePos[o + 5] = pts[k + 2] - _v3.z;
      // Kajiya-Kay style glint for a thin thread
      const tl = _v.length() || 1, vl = _v2.length() || 1;
      _v4.set(sun.x - _v2.x / vl, sun.y - _v2.y / vl, sun.z - _v2.z / vl).normalize();
      const th = (_v.x * _v4.x + _v.y * _v4.y + _v.z * _v4.z) / tl, sinTH = Math.sqrt(Math.max(0, 1 - th * th));
      const g = Math.pow(sinTH, 90) * 0.9 * sunUp;
      const wet = ptsWet[i];
      const r = wet ? LINE_WET.r * 0.8 : lineC.r, gg = wet ? LINE_WET.g * 0.8 : lineC.g, bb = wet ? LINE_WET.b * 0.85 : lineC.b;
      const gl = wet ? g * 0.2 : g;
      lineCol[o] = lineCol[o + 3] = Math.min(1, r * (0.82 + 0.18 * sunUp) + gl);
      lineCol[o + 1] = lineCol[o + 4] = Math.min(1, gg * (0.82 + 0.18 * sunUp) + gl);
      lineCol[o + 2] = lineCol[o + 5] = Math.min(1, bb * (0.82 + 0.18 * sunUp) + gl);
    }
    lineGeo.attributes.position.needsUpdate = true; lineGeo.attributes.color.needsUpdate = true; lineMesh.visible = true;
  }
  /** Only the spool-to-tip part (no lure out): the line hangs a short way below the tip with the hook. */
  function buildShortLine(t) {
    _v4.set(tip.x, tip.y - 0.35 * vis, tip.z);
    buildLine(_v4, 0.95, t);
  }

  function aimYaw(ctx) {
    const a = ctx.aim, o = ctx.origin;
    if (a) { const dx = a.x - o.x, dz = a.z - o.z; if (dx * dx + dz * dz > 0.6) return Math.atan2(dx, dz); }
    return ctx.facing;
  }
  function shoreDir(x, z) {   // unit vector toward shallower water (the beach), or zero far from shore
    const gx = depthAt(x - 1, z) - depthAt(x + 1, z), gz = depthAt(x, z - 1) - depthAt(x, z + 1), l = Math.hypot(gx, gz);
    if (l < 1e-4) { shore.x = shore.z = 0; } else { shore.x = gx / l; shore.z = gz / l; }
  }
  function cycleTackle() { changeTo(tackle.next(), true); }
  /** Put an item on the line (or throw the chum, or put the teaser out). cycling: from a T tap. */
  function changeTo(id, cycling = false) {
    const x = TACKLE_BY[id]; if (!x) return;
    if (x.mode === 'teaser') { tackle.select(id); say(tackle.teaserOn ? 'Teaser out' : 'Teaser in', 2.2, 'gold', tackle.teaserOn ? 'It trails off the stern while you troll.' : ''); note('teaser:' + tackle.teaserOn); return; }
    if (x.mode === 'chum') {
      if (state === 'fight' || state === 'gaff' || state === 'bite' || state === 'wait' || state === 'idle' || state === 'landed') { throwChum(); return; }
      pendingTackle = id; return;
    }
    if (cycling && id === tackle.current) { say('You only have bait', 2.6, '', 'Buy lures at the market\'s Tackle tab, or dig for worms on the beach.'); return; }
    if (id === lureId && state !== 'idle') return;
    if (state === 'idle' || state === 'charge') { tackle.select(id); setItem(tackle.current); say(`${x.name} on the line`, 2.4, 'gold', x.how); return; }
    if (state === 'wait' || state === 'flight' || state === 'retract') { pendingTackle = id; if (state !== 'retract') startRetract(isBait() ? 'Reeling in to change the bait' : 'Reeling in to change the lure', 1.6); return; }
    say('Land this fish first', 1.6, 'warn');
  }
  /** Throw a bucket of chum: where the line is in the water, else a few metres in front. */
  function throwChum() {
    if (tackle.count('chum') <= 0) { say('No chum left', 2.2, 'warn', 'Buy a chum bucket at the market\'s Tackle tab.'); return false; }
    const o = lastCtx?.origin; if (!o) return false;
    let x, z;
    if (lureOut && (state === 'wait' || state === 'bite' || state === 'fight')) { x = bob.x; z = bob.z; }
    else { const a = lastCtx.facing ?? 0; x = o.x + Math.sin(a) * 6; z = o.z + Math.cos(a) * 6; }
    if (!isWater(x, z)) { say('Throw it into the water', 2.2, 'warn', 'Face the sea first.'); return false; }
    tackle.spend('chum'); chum.throw(x, z, clockT);
    splash(x, surfaceY(x, z, clockT), z, 22, 2.2); spawnRing(x, z, 3, 1.1);
    say('Chum in the water', 2.8, 'good', 'Fish gather here for a couple of minutes.' + (tackle.count('chum') > 0 ? ` ${tackle.count('chum')} left.` : ''));
    note('chum'); if (state === 'wait') { readZone(bob.x, bob.z); scheduleBite(); }
    return true;
  }
  /** The lure is gone (snapped, bitten off, snagged). Returns a sentence for the message, or ''. */
  function loseLure() {
    if (isConsumable(item) || item.id === 'bait') return '';
    const left = tackle.spend(item.id);
    note('lost:' + item.id);
    return left > 0 ? ` You lost a ${item.short.toLowerCase()}; ${left} left.` : ` Your ${item.name.toLowerCase()} went with it.`;
  }
  /** Which live bait a small fish becomes on the sabiki (null: it goes in the bag). */
  function baitWellFor(sp) {
    if (!sp || sp.length > 0.4) return null;
    return /eel/.test(sp.id) ? 'sand-eel' : 'live-sardine';
  }
  /** The troll line out: let line out to TROLL_DIST astern; the lure follows the boat's track. */
  function trollTarget(ctx, out) {
    const B = boatRef(); const h = B ? B.heading : ctx.facing + Math.PI;
    out.x = ctx.origin.x - Math.sin(h) * troll.dist; out.z = ctx.origin.z - Math.cos(h) * troll.dist;
    return out;
  }

  const tHold = { t: 0, pending: false };
  box.onPick = (it) => { box.close(); tHold.pending = false; if (it) changeTo(it.id); };
  api.update = function update(dt, t, ctx) {
    dt = clamp(dt, 0, 0.05); clockT = t; lastCtx = ctx; st += dt;
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) { msg = ''; msgSub = ''; msgTone = ''; } }
    const tKey = ctx.pressed ? ctx.pressed.has('KeyT') : keyQ.t, fKey = ctx.pressed ? ctx.pressed.has('KeyF') : keyQ.f;
    keyQ.t = keyQ.f = false;
    chum.update(dt, t); teaser.update(dt, t, !!ctx.enabled && tk().teaser && troll.on && state === 'wait', ctx.boat ?? boat);
    if (!ctx.enabled) {
      if (box.isOpen) box.close(); tHold.pending = false;
      if (state !== 'idle') reset();
      // the idle line and aim helpers live in world space: hide them too, or they stay behind where the rod was put away
      lineMesh.visible = false; marker.visible = false; cross.visible = false; arc.visible = false; arrow.visible = false; gaff.visible = false;
      rod.visible = false; heldTime = 0; setShow(panel, 'shown', false, 'block'); setShow(bang, 'bang', false, 'block'); setShow(lureChip, 'chip', false, 'block');
      updateRings(dt, t); updateDrops(dt, t); updateSound(0);
      rodState.phase = 'idle'; rodState.reel = 0; rodState.tension = 0; rodState.lineOut = 0;
      return;
    }
    const B = ctx.boat ?? boat;
    aboard = !!ctx.aboard && !!B; boatSpeed = aboard ? B.speed : 0;
    if (state === 'idle' && lureId !== tackle.current) setItem(tackle.current);
    if (item.id !== lureId) setItem(lureId);
    if (warmN !== SPECIES.length) { warmN = SPECIES.length; warmQueue = rodSpecies().filter((s) => !fishMeshes.has(s.id)); }
    if (warmQueue.length && state === 'idle') meshFor(warmQueue.pop());   // build species meshes one per frame
    const held = ctx.held; heldTime = held ? heldTime + dt : 0; twitch = Math.max(0, twitch - dt * 3);
    // T: a tap puts the next bait or lure on; held, it opens the tackle box until it is let go
    if (tKey) { tHold.t = 0; tHold.pending = true; }
    if (tHold.pending) {
      if (keyQ.tDown) { tHold.t += dt; if (tHold.t >= 0.3 && !box.isOpen) { box.open(tackle.owned(), tackle.current, tackle.count, tackle.teaserOn); note('box'); } }
      else { tHold.pending = false; if (box.isOpen) { const it = box.selected; box.close(); if (it) changeTo(it.id); } else cycleTackle(); }
    }
    if (ctx.cancel && state !== 'idle') {
      if (state === 'charge') reset(); else if (state !== 'retract' && state !== 'landed') startRetract(state === 'fight' || state === 'gaff' ? 'You let the fish go' : 'Line reeled in', 1.6);
    }
    reeling = false; reelRate = 0; loadMag = 0.05;
    let lineEnd = null, lineTension = 0.3;

    switch (state) {
      case 'idle':
        if (ctx.press && !ctx.cancel) {
          if (aboard && Math.abs(boatSpeed) > TROLL_ON) {
            // trolling: drop the lure astern and let line out
            castYaw = B.heading + Math.PI; fl.started = true;
            fl.sx = tip.x; fl.sy = tip.y; fl.sz = tip.z;
            troll.dist = 5; trollTarget(ctx, _v4); fl.tx = _v4.x; fl.tz = _v4.z; fl.dur = 0.5; fl.apex = 1;
            bob.set(fl.sx, fl.sy, fl.sz); showLure(); troll.on = true;
            setState('flight'); note('troll-out'); say('Letting the line out', 1.6);
          } else { power = 0; castYaw = aimYaw(ctx); setState('charge'); say('', 0); }
        }
        break;
      case 'charge': {
        if (!dbg.pinCharge) power = Math.min(1, power + dt / CHARGE_TIME);
        castYaw += wrap(aimYaw(ctx) - castYaw) * Math.min(1, dt * 12);
        resolveLanding(ctx.origin, castYaw, castDist(ctx), castRange(1), aimRes);
        if ((ctx.release || !held) && !dbg.pinCharge) {
          if (!aimRes.ok) { reset(); say('No water within reach that way', 2.8, 'warn', 'Turn toward the sea and cast again.'); note('nowater'); break; }
          fl.started = false; setState('whip'); say('', 0);
        }
        break;
      }
      case 'whip':
        // the lure leaves the tip as the rod comes through, about 0.13 s into the forward stroke
        if (st >= 0.13 && !fl.started) {
          fl.started = true;
          resolveLanding(ctx.origin, castYaw, castDist(ctx), castRange(1), aimRes);
          if (!aimRes.ok) { reset(); say('No water within reach that way', 2.8, 'warn', 'Turn toward the sea and cast again.'); note('nowater'); break; }
          fl.sx = tip.x; fl.sy = tip.y; fl.sz = tip.z; fl.tx = aimRes.x; fl.tz = aimRes.z;
          fl.dur = 0.5 + aimRes.d * 0.025; fl.apex = 1.2 + aimRes.d * 0.13;
          bob.set(fl.sx, fl.sy, fl.sz); showLure(); marker.visible = false; cross.visible = false; arc.visible = false;
          setState('flight'); note('cast:' + aimRes.d.toFixed(1) + (aimRes.snapped ? ':snapped' : ''));
        }
        break;
      case 'flight': {
        const u = Math.min(1, st / fl.dur);
        if (troll.on) { trollTarget(ctx, _v4); fl.tx = _v4.x; fl.tz = _v4.z; }
        const gy = surfaceY(fl.tx, fl.tz, t) + 0.08;
        const x = lerp(fl.sx, fl.tx, u), z = lerp(fl.sz, fl.tz, u);
        const ny = Math.max(lerp(fl.sy, gy, u) + 4 * fl.apex * u * (1 - u), u < 1 ? groundClear(x, z, t) + 0.35 : -99);
        lureDir.set(x - bob.x, ny - bob.y, z - bob.z); if (lureDir.lengthSq() > 1e-8) lureDir.normalize();
        bob.set(x, ny, z);
        lineEnd = bob; lineTension = 0.75; reelRate = -9;   // line pays off the spool
        lineOut = Math.hypot(bob.x - ctx.origin.x, bob.z - ctx.origin.z);
        if (u >= 1) {
          bobDip = 0.6; const sy = surfaceY(bob.x, bob.z, t), heavy = item.mode === 'jig' || item.mode === 'bottom' ? 1.4 : item.mode === 'float' ? 1 : item.id === 'fly' ? 0.4 : 0.8;
          spawnRing(bob.x, bob.z, 2.4 * heavy, 1.2); spawnRing(bob.x, bob.z, 1.4 * heavy, 0.8); splash(bob.x, sy, bob.z, Math.round(16 * heavy), 2.2 * heavy);
          const wd = depthAt(bob.x, bob.z);
          lure.depth = 0; lure.depthT = item.mode === 'jig' || item.mode === 'bottom' ? Math.min(45, Math.max(0.5, wd - (item.mode === 'bottom' ? 0.15 : 0.6)))
            : item.mode === 'sabiki' ? Math.min(12, Math.max(0.5, wd * 0.6)) : item.mode === 'float' ? floatDepth(wd) : item.id === 'spoon' ? Math.min(1.8, wd * 0.5) : 0;
          lure.hop = 0; lure.pop = 0; lure.moving = false; lure.dart = 0; lure.tapT = 9; lure.steadyT = 0; lure.style = 'still';
          readZone(bob.x, bob.z); scheduleBite(); setState('wait'); note('zone:' + zone + ':' + lureId + (troll.on ? ':troll' : '') + (surf ? ':surf' : ''));
          if (bite.none && !troll.on) say(`Nothing here takes the ${item.short.toLowerCase()}`, 3.2, 'warn', 'Try another bait or lure (T), or another spot.');
        }
        break;
      }
      case 'wait': updateWait(dt, t, ctx, held); if (state === 'wait') { lineEnd = bob; lineTension = waitTension; } else if (state === 'fight' || state === 'bite' || state === 'retract') lineEnd = bob; break;
      case 'bite': {
        bob.y = item.mode === 'float' || lure.depth < 0.2 ? surfaceY(bob.x, bob.z, t) + 0.08 : surfaceY(bob.x, bob.z, t) - lure.depth; bobDip = 1;
        const drag = Math.min(st, HOOK_WINDOW) * 0.9 * dt * 2;   // the fish tows the float a little
        if (isWater(bob.x + Math.sin(fish.yaw) * drag, bob.z + Math.cos(fish.yaw) * drag)) { bob.x += Math.sin(fish.yaw) * drag; bob.z += Math.cos(fish.yaw) * drag; }
        lineEnd = bob; lineTension = 0.6; loadMag = 0.45 + 0.2 * Math.sin(st * 40);
        if (ctx.press && st <= HOOK_WINDOW) { beginFight(ctx); break; }
        if (st > HOOK_WINDOW) { missBite(t); break; }
        break;
      }
      case 'fight': {
        updateFight(dt, t, ctx, held);
        if (state === 'fight') { lineEnd = bob; lineTension = F.T; }
        else if (state === 'gaff' || state === 'retract') lineEnd = bob;
        break;
      }
      case 'gaff': {
        updateGaff(dt, t, ctx, fKey);
        if (state === 'gaff') { lineEnd = _v4.set(F.x, fish.y + 0.1, F.z); lineTension = gf.phase === 'wait' ? 0.8 : 0.9; }
        break;
      }
      case 'landed': {
        lineEnd = null; loadMag = 0.25 + 0.4 * Math.min(1, fish.wt / 10);
        if (landed.released && st > 1.2) {   // bag full: it drops back into the water
          if (st - dt <= 1.2) splash(tip.x, surfaceY(tip.x, tip.z, t), tip.z, 8, 1.6);
        }
        if (st > 2.4 && !dbg.pinCharge) { reset(); hideFish(); }
        break;
      }
      case 'retract': {
        const u = Math.min(1, st / retract.dur);
        const x = lerp(retract.sx, tip.x, u), z = lerp(retract.sz, tip.z, u);
        bob.set(x, Math.max(lerp(retract.sy, tip.y, u) + 4.5 * u * (1 - u), groundClear(x, z, t) + 0.2), z);
        lineEnd = bob; lineTension = 0.85; reelRate = 14;
        if (u >= 1) reset();
        break;
      }
    }

    // ---- visuals shared by all states
    const acc = pose(dt, ctx); placeRod(ctx);
    if (state === 'fight' || state === 'gaff') loadMag = Math.max(loadMag, 0.18 + F.T * 1.05);
    bendRod(dt, acc, lineEnd ?? (state === 'landed' ? _v4.set(tip.x, tip.y - 2, tip.z) : null));
    buildBlank(); spinReel(dt);
    rodState.tension = state === 'fight' || state === 'gaff' ? F.T : lineEnd ? lineTension * 0.4 : 0;
    rodState.lineOut = lineOut = lineEnd ? Math.hypot(bob.x - ctx.origin.x, bob.z - ctx.origin.z) : 0;
    rodState.phase = state === 'charge' ? 'windup' : state === 'whip' || state === 'flight' ? 'cast' : state === 'fight' || state === 'gaff' ? 'fight'
      : state === 'landed' ? 'land' : state === 'idle' ? 'idle' : 'out';

    if (state === 'charge') {
      const ok = aimRes.ok, mx = aimRes.x, mz = aimRes.z;
      const my = ok ? surfaceY(mx, mz, t) + 0.07 : groundClear(mx, mz, t) + 0.08;
      marker.visible = ok; cross.visible = !ok;
      if (ok) {
        marker.position.set(mx, my, mz);
        const pulse = (1.1 + 0.1 * Math.sin(t * 8)) * (0.8 + camera.position.distanceTo(marker.position) / 60);
        marker.scale.set(pulse, 1, pulse);
        marker.material.color.set(aimRes.snapped ? 0x9be7ff : 0xffd27a);
      } else { cross.position.set(mx, my, mz); cross.rotation.y = castYaw + Math.PI / 4; cross.scale.setScalar(clamp(camera.position.distanceTo(cross.position) / 30, 1, 2.4)); }
      // arc preview from the rod tip to the landing point
      const d = aimRes.d, apex = 1.2 + d * 0.13;
      for (let i = 0; i < ARC_N; i++) {
        const u = (i + 1) / ARC_N, x = lerp(tip.x, mx, u), z = lerp(tip.z, mz, u);
        arcPos[i * 3] = x; arcPos[i * 3 + 1] = Math.max(lerp(tip.y, my, u) + 4 * apex * u * (1 - u), groundClear(x, z, t) + 0.3); arcPos[i * 3 + 2] = z;
      }
      arcGeo.attributes.position.needsUpdate = true; arc.visible = true;
      arc.material.color.set(ok ? 0xffd27a : 0xff7b6b);
    }
    if (lineEnd) buildLine(lineEnd, lineTension, t);
    else if (state === 'idle' || state === 'charge' || state === 'whip' || state === 'landed') buildShortLine(t);
    else lineMesh.visible = false;

    drawLure(dt, t);
    drawFish(dt, t, ctx);
    // run arrow: where the fish is going
    const showArrow = state === 'fight' && (F.phase === 'run' || F.phase === 'tell') && F.jump < 0;
    arrow.visible = showArrow;
    if (showArrow) {
      const camD = camera.position.distanceTo(bob), sc = clamp(camD / 22, 1.1, 2.8) * (0.8 + 0.4 * F.k);
      const off = 1.4 * sc;
      arrow.position.set(F.x + F.rdx * off, surfaceY(F.x, F.z, t) + 0.12, F.z + F.rdz * off);
      arrow.rotation.y = Math.atan2(F.rdx, F.rdz);
      const blink = F.phase === 'tell' ? 0.55 + 0.45 * Math.sin(st * 30) : 0.92;
      arrow.material.opacity = blink; arrow.scale.setScalar(sc * (F.phase === 'tell' ? 0.85 : 1));
    }
    updateRings(dt, t); updateDrops(dt, t);
    updateSound(reelRate < -0.5 ? -reelRate * (state === 'fight' && F.slip > 0 ? 9 : 3.2) : 0);
    updateUI(dt, ctx, t, held);
  };

  // ------------------------------------------------------------------ waiting: float, bottom baits, lures retrieved, jig hops, trolling
  let waitTension = 0.1;
  /** How deep the bait hangs under the float in this much water. */
  function floatDepth(wd) { const b = item.band ?? [0.3, 3]; return clamp(Math.min(b[1] * 0.45, wd - 0.4), 0.3, 12); }
  /** Retrieve style now: twitch (a tap in the last 1.6 s), jig (hops), steady (held), still. */
  function styleNow(held) {
    if (lure.tapT < 1.6) return 'twitch';
    if (lure.hop > 0) return 'jig';
    if (held && heldTime > 0.3) return item.mode === 'jig' || item.mode === 'sabiki' ? 'jig' : 'steady';
    return 'still';
  }
  function snagged(sy) {
    if (dbg.snag !== 'lose' && (dbg.snag === 'free' || Math.random() < 0.45)) { say('Snagged, but it pulled free', 2.2, 'warn', 'Hop it more gently over the reef.'); lure.depth = Math.max(0, lure.depth - 1); note('snag-free'); return false; }
    const lost = loseLure();
    splash(bob.x, sy, bob.z, 6, 1.2); startRetract('Snagged on the bottom. The line parted', 3, 'warn', lost.trim() || 'Wrecks and reefs grab lures.'); dbg.lastEnd = 'snag'; note('snag'); return true;
  }
  function baitGone(text) {
    // a nibbler took the bait: put on another from the box, or fall back to plain bait
    if (!isConsumable(item)) return;
    const left = tackle.spend(item.id); note('stolen:' + item.id);
    if (left > 0) say(text, 2.4, 'warn', `It took the bait. You put on another; ${left} left.`);
    else { say(text, 3, 'warn', `It took your last ${item.short.toLowerCase()}. Back to plain bait.`); setItem('bait'); }
  }
  function updateWait(dt, t, ctx, held) {
    const o = ctx.origin;
    const sy = surfaceY(bob.x, bob.z, t);
    // trolling switches on as the boat picks up speed with a line out, and off when she slows
    const sp = Math.abs(boatSpeed);
    if (aboard && !troll.on && sp > TROLL_ON) {
      troll.on = true; troll.dist = Math.hypot(bob.x - o.x, bob.z - o.z); readZone(bob.x, bob.z); scheduleBite();
      const w = item.troll ?? [1.5, 4.5];
      say('Trolling', 2, 'good', `Keep her between ${Math.round(knots(w[0]))} and ${Math.round(knots(w[1] + 0.2))} knots.`); note('troll-on');
    }
    else if (troll.on && (!aboard || sp < TROLL_OFF)) { troll.on = false; lure.depthT = 0; readZone(bob.x, bob.z); scheduleBite(); note('troll-off'); }
    if (troll.on) {
      const pay = troll.dist < TROLL_DIST && !(held && heldTime > 0.25);
      if (pay) { troll.dist = Math.min(TROLL_DIST, troll.dist + 5 * dt); reelRate = -5; }
      if (held && heldTime > 0.25) { troll.dist -= 6 * stat('reelSpeed', 1) * dt; reeling = true; reelRate = 9; if (troll.dist < 3) { startRetract('Line reeled in', 1.2); return; } }
      trollTarget(ctx, _v4);
      const k = Math.min(1, dt * 1.6);
      const nx = lerp(bob.x, _v4.x, k), nz = lerp(bob.z, _v4.z, k);
      lureDir.set(nx - bob.x, 0, nz - bob.z); if (lureDir.lengthSq() > 1e-8) lureDir.normalize();
      const dep = item.mode === 'surface' || item.run === 'surface' ? (item.mode === 'troll' ? 0.08 : 0) : item.id === 'plug' ? 1.4
        : item.troll && item.dive ? Math.min(item.dive * 0.8, water - 0.5) : item.dive ? item.dive * 0.4 : item.mode === 'jig' ? 1 : 0.15;
      lure.depth = lerp(lure.depth, Math.max(0, dep), Math.min(1, dt * 2));
      bob.set(nx, surfaceY(nx, nz, t) - lure.depth, nz);
      lure.moving = true; lure.speed = sp; lure.style = 'troll';
      if ((item.mode === 'surface' || item.run === 'surface') && Math.random() < dt * (item.mode === 'troll' ? 6 : 4)) splash(bob.x, surfaceY(bob.x, bob.z, t), bob.z, item.mode === 'troll' ? 3 : 2, 0.9);
      if (Math.random() < dt * 2.5) spawnRing(bob.x, bob.z, 0.7, 0.6);
      // bites: the clock runs with the trolling speed; a strike hooks the fish at once
      const sk = trollSpeedFactor(item, sp);
      bite.t += dt * sk;
      if (!bite.picked && bite.t > bite.sec - 1.4) { biteTable(zone, lureId, water, { trolling: true, speed: sp, alsoOpen: zone === 'reef' && water > 10, x: bob.x, z: bob.z, hour: hourNow(), storm: stormNow(), chum: chum.at(bob.x, bob.z) }, table); if (table.W > 0) pickCatch(); else bite.t = 0; }
      if (bite.picked && bite.t > bite.sec) { troll.strikeT = 0; beginFight(ctx, true); return; }
      waitTension = 0.55 + 0.05 * Math.min(4, sp); loadMag = 0.22 + 0.06 * Math.min(5, sp);
      return;
    }
    if (isBait()) {
      const bottom = item.mode === 'bottom';
      if (held && heldTime > 0.25 && !bite.nibbling) {          // hold to reel the float (or the bottom rig) back in
        reeling = true; reelRate = 9;
        const dx = o.x - bob.x, dz = o.z - bob.z, dist = Math.hypot(dx, dz);
        if (dist < 1.8) { startRetract('Line reeled in', 1.2); return; }
        const step = Math.min(dist, 6 * stat('reelSpeed', 1) * dt);
        bob.x += dx / dist * step; bob.z += dz / dist * step;
        if (bite.picked) { if (fish.hit) fish.hit = null; bite.picked = false; hideFish(); }
        bite.t = Math.min(bite.t, bite.sec - APPROACH - 0.5);
        if (!isWater(bob.x, bob.z)) { startRetract('', 0); return; }
        if (bottom) lure.depthT = Math.max(0.3, depthAt(bob.x, bob.z) - 0.15);
      } else if (ctx.press && bite.nibbling) {
        say('Too early', 2.4, 'warn', bottom ? 'Wait for the rod tip to pull right down.' : 'Wait until the float is pulled right under.');
        bite.nibbling = false; bite.nibbles = 0; hideFish(); scheduleBite(1 + rand(0, 2)); twitch = 1; note('early');
        spawnRing(bob.x, bob.z, 1.6, 0.8); splash(bob.x, bottom ? sy : bob.y, bob.z, 6, 1.4);
        if (Math.random() < BAIT_STEAL) baitGone('Too early');
      }
      if (bottom) { lure.depth = Math.min(lure.depthT, lure.depth + dt * 3); bob.y = sy - lure.depth; }
      else bob.y = sy + 0.08;
      if (!reeling) bite.t += dt * (bottom && lure.depth < lure.depthT - 0.1 ? 0.5 : 1);
      if (!bite.picked && bite.t > bite.sec - APPROACH && !reeling) pickCatch();
      if (!bite.nibbling && bite.t > bite.sec && !reeling) { bite.nibbling = true; bite.nibbles = bite.fast ? 1 : 1 + Math.floor(Math.random() * 3); bite.gap = rand(0.3, 0.6); }
      if (bite.nibbling) {
        bite.gap -= dt;
        if (bite.gap <= 0) {
          if (bite.nibbles > 0) {
            bite.nibbles--; bobDip = 0.5; twitch = 1; sfx.nibble();
            if (bottom) spawnRing(bob.x, bob.z, 0.6, 0.4); else { spawnRing(bob.x, bob.z, 1.0, 0.6); splash(bob.x, bob.y - 0.08, bob.z, 3, 0.9); }
            bite.gap = bite.nibbles > 0 ? rand(0.6, 1.4) : rand(0.6, 1.2);
          } else { beginBite(); return; }
        }
      }
      bobDip = Math.max(0, bobDip - dt * 3);
      waitTension = reeling ? 0.8 : bottom ? 0.35 : 0.1; loadMag = reeling ? 0.3 : bottom ? 0.12 : 0.06;
      if (!bite.nibbling && !bottom && Math.floor(t / 2.4) !== Math.floor((t - dt) / 2.4)) spawnRing(bob.x, bob.z, 0.9, 1.4);
      if (bite.none && st > 25 && Math.floor(st / 25) !== Math.floor((st - dt) / 25)) say('Nothing is biting here', 3, 'warn', 'Try another bait or lure (T), or another spot.');
      return;
    }
    // lures: hold to reel steadily, tap to twitch (jigs: hold to hop). The bite clock runs with how well it is worked.
    const dx = o.x - bob.x, dz = o.z - bob.z, dist = Math.hypot(dx, dz) || 1;
    const rs = stat('reelSpeed', 1);
    lure.moving = false; lure.tapT += dt; lure.dart = Math.max(0, lure.dart - dt / 0.35);
    // a tap: press and let go within a fifth of a second
    let tap = false;
    if (held) lure.holdDur = heldTime; else if (lure.holdDur > 0) { tap = lure.holdDur < 0.22; lure.holdDur = 0; }
    if (tap) {
      lure.tapT = 0; lure.dart = 1; twitch = 0.5; lure.zig = -lure.zig; note('twitch');
      if (item.mode === 'surface') {   // pop or walk: a splash, a ring and a short skip
        const big = item.action === 'pop';
        splash(bob.x, sy, bob.z, big ? 16 : 6, big ? 1.9 : 1.1); spawnRing(bob.x, bob.z, big ? 1.3 : 0.8, 0.6); if (big) spawnRing(bob.x, bob.z, 0.6, 0.4);
        lure.pop = Math.floor(lure.pop) + 1;
      }
    }
    const jigLike = item.mode === 'jig' || item.mode === 'sabiki';
    if (jigLike) {
      const H = item.hop ?? (item.mode === 'sabiki' ? { h: 0.9, dur: 0.7 } : { h: 3.5, dur: 0.9 });
      const sink = H.flutter ? 1.4 : 3.2;
      lure.depth = Math.min(lure.depthT, lure.depth + dt * sink);           // sinks (the slow-pitch jig flutters down)
      const startHop = (held && heldTime > 0.12 && lure.hop <= 0) || (tap && lure.hop <= 0);
      // a hop off a reef or wreck bottom can snag
      if (startHop && item.mode === 'jig' && lure.depth >= lure.depthT - 0.3 && (dbg.snag || Math.random() < snagChance(item, zone))) { if (snagged(sy)) return; }
      if (held && heldTime > 0.12 && lure.hop <= 0) { lure.hop = 0.001; reelRate = 8; }
      if (tap && lure.hop <= 0) lure.hop = 0.5;                            // a short lift
      if (lure.hop > 0) {
        lure.hop += dt / H.dur; lure.moving = true; reeling = true; reelRate = 6;
        const step = Math.min(dist, 1.1 * rs * dt); bob.x += dx / dist * step; bob.z += dz / dist * step;
        lure.depth = Math.max(0, lure.depth - Math.sin(Math.min(1, lure.hop) * Math.PI) * H.h * dt);
        if (lure.hop >= 1) lure.hop = 0;
      }
      bob.y = sy - lure.depth;
      lure.style = styleNow(held);
      const onBottom = lure.depth >= lure.depthT - 0.1;
      const k = lure.moving ? retrieveK(item, lure.style === 'twitch' ? 'twitch' : 'jig') : onBottom ? Math.min(1.2, retrieveK(item, 'still') / 0.6) : H.flutter ? 1 : 0.6;
      bite.t += dt * k;
      waitTension = lure.hop > 0 ? 0.7 : 0.4; loadMag = lure.hop > 0 ? 0.35 : 0.12;
    } else {
      const speed = (item.mode === 'surface' ? 1.6 : item.id === 'plug' || item.mode === 'troll' ? 2.1 : 2.4) * (item.speedK ?? 1) * rs;
      const dive = item.dive ?? 1.3;
      lure.depthT = item.mode === 'surface' ? 0 : item.mode === 'troll' ? (held ? Math.min(dive, water - 0.3) : 0.05)
        : held ? Math.min(dive, water - 0.3) : item.id === 'fly' ? Math.min(0.6, water - 0.2) : Math.min(2.2, water - 0.3);
      if (item.mode === 'cast' && lure.dart > 0) lure.depthT = Math.min(water - 0.3, lure.depthT + 0.3);   // a twitch makes it dive and dart
      lure.depth = lerp(lure.depth, Math.max(0, lure.depthT), Math.min(1, dt * (held ? 2.5 : 0.8)));
      let step = 0;
      if (held && heldTime > 0.08) {
        reeling = true; lure.moving = true; reelRate = 7;
        step = speed * dt;
        if (item.action === 'pop') {   // held: it pops along, a quick pull and a splash, then a pause
          const was = lure.pop; lure.pop += dt / 0.7;
          const ph = lure.pop % 1; step = ph < 0.25 ? speed * 3.2 * dt : 0.15 * dt;
          if (Math.floor(was) !== Math.floor(lure.pop) || was === 0) { splash(bob.x, sy, bob.z, 6, 1.2); spawnRing(bob.x, bob.z, 0.9, 0.6); twitch = 0.6; }
        }
        lure.spin += dt * 18;
        if (item.mode === 'cast' && item.dive >= 4 && lure.depth > water - 0.5 && Math.random() < dt * snagChance(item, zone) * 2) { if (snagged(sy)) return; }
      }
      if (lure.dart > 0) { step += (item.action === 'strip' ? 1.6 : 2.6) * rs * dt * lure.dart; lure.moving = true; lure.spin += dt * 30; }
      if (step > 0) { step = Math.min(dist, step); bob.x += dx / dist * step; bob.z += dz / dist * step; }
      if (item.mode === 'surface' && lure.moving && Math.random() < dt * (item.action === 'walk' ? 3 : 1.5)) spawnRing(bob.x, bob.z, 0.6, 0.5);
      bob.y = sy - lure.depth;
      lure.style = styleNow(held);
      bite.t += dt * (lure.moving || lure.style === 'twitch' ? retrieveK(item, lure.style === 'still' ? 'steady' : lure.style) : retrieveK(item, 'still'));
      waitTension = reeling ? 0.7 : 0.15; loadMag = reeling ? 0.3 : 0.07;
    }
    if (dist < 2.6) { startRetract('Cast again', 1.4); return; }
    if (!isWater(bob.x, bob.z)) { startRetract('', 0); return; }
    lureDir.set(dx / dist, 0, dz / dist);
    if (!bite.picked && bite.t > bite.sec - APPROACH) pickCatch();
    if (bite.picked && bite.t > bite.sec) {
      // a strike: on a moving lure the fish usually hooks itself; on a still jig you must set the hook (click)
      if ((lure.moving || lure.tapT < 0.6) && (item.mode !== 'jig')) {
        if (Math.random() < 0.82) { beginBite(); beginFight(ctx, true); return; }
        say('It missed the lure', 1.8, 'warn', 'Keep it moving.'); hideFish(); scheduleBite(1); note('missed-lure');
        spawnRing(bob.x, bob.z, 1.6, 0.8); splash(bob.x, sy, bob.z, 10, 1.8); return;
      }
      beginBite(); return;
    }
    if (bite.none && st > 25 && Math.floor(st / 25) !== Math.floor((st - dt) / 25)) say('Nothing is biting here', 3, 'warn', 'Try another bait or lure (T), or another spot.');
  }
  function showLure() {
    hideLures(); lureOut = true;
    if (item.mode === 'float') bobber.visible = true;
    if (item.id !== 'bait' || state === 'wait') looks.get(item.id).visible = true;
  }
  function drawLure(dt, t) {
    const out = state === 'flight' || state === 'wait' || state === 'bite' || state === 'retract' || (state === 'fight' && item.mode === 'float');
    if (!out) { bobber.visible = false; looks.hideAll(); lureOut = state === 'fight' || state === 'gaff'; return; }
    lureOut = true;
    const camD = camera.position.distanceTo(bob);
    const m = looks.get(item.id);
    if (item.mode === 'float') {
      bobber.visible = true;
      const sc = clamp(camD / 26, 1, 2.4);
      bobber.scale.setScalar(sc);
      const under = state === 'bite' || (state === 'fight' && F.phase !== 'rest');
      const dip = under ? 0.55 * sc * Math.min(1, bobDip) : 0.28 * sc * bobDip;
      let bx = bob.x, bz = bob.z;
      if (surf && state === 'wait') { const w = Math.sin(t * 0.9) * 0.35 + Math.sin(t * 2.3) * 0.08; bx += shore.x * w; bz += shore.z * w; }
      const bobY = bob.y - (state === 'wait' && troll.on ? 0 : dip) + (state === 'wait' ? Math.sin(t * 2.1) * 0.03 : 0);
      bobber.position.set(bx, bobY, bz);
      const rock = state === 'flight' ? 0 : surf ? 0.22 : 0.12;
      bobber.rotation.set(Math.sin(t * 1.7) * rock, 0, Math.cos(t * 1.3) * rock);
      if (state === 'flight' || state === 'retract') bobber.rotation.x = st * 8;
      halo.visible = state === 'wait' && !troll.on;
      halo.material.opacity = bite.nibbling ? 0.85 : 0.45;
      // the bait itself hangs under the float, swimming if it is alive
      m.visible = state === 'wait' && !troll.on;
      if (m.visible) {
        poseIn.state = 'wait'; poseIn.moving = false; poseIn.t = t; poseIn.st = st;
        looks.pose(item, poseIn, poseOut);
        const k = clamp(camD / 12, 1.3, 3.2) * looks.drawK(item.id), hang = Math.min(lure.depthT || 0.8, 2.5);
        _e.set(-poseOut.pitch, castYaw + poseOut.yaw, poseOut.roll, 'YXZ'); m.quaternion.setFromEuler(_e);
        m.position.set(bx + Math.sin(castYaw + Math.PI / 2) * poseOut.side, bobY - hang, bz + Math.cos(castYaw + Math.PI / 2) * poseOut.side);
        m.scale.setScalar(k);
      }
      return;
    }
    bobber.visible = false;
    m.visible = true;
    const sc = clamp(camD / 9, 1.6, 4.5) * looks.drawK(item.id);
    poseIn.state = state; poseIn.moving = lure.moving; poseIn.t = t; poseIn.st = st; poseIn.spin = lure.spin; poseIn.pop = lure.pop; poseIn.hop = lure.hop; poseIn.dart = lure.dart; poseIn.zig = lure.zig;
    looks.pose(item, poseIn, poseOut);
    m.scale.set(sc, sc, sc * poseOut.pulse);
    let yawL = Math.atan2(lureDir.x, lureDir.z) + poseOut.yaw, pitchL = poseOut.pitch;
    if (state === 'flight' || state === 'retract') pitchL = Math.asin(clamp(lureDir.y, -1, 1)) || 0;
    if (item.mode === 'sabiki' && state !== 'flight' && state !== 'retract') { yawL = Math.atan2(lureDir.x, lureDir.z) + t * 0.3; pitchL = 0; }   // it hangs straight down
    _e.set(-pitchL, yawL, poseOut.roll, 'YXZ'); m.quaternion.setFromEuler(_e);
    const sx = Math.cos(Math.atan2(lureDir.x, lureDir.z)), sz = -Math.sin(Math.atan2(lureDir.x, lureDir.z));
    m.position.set(bob.x + sx * poseOut.side * sc * 0.3, bob.y + (item.mode === 'sabiki' && state === 'wait' ? 0.75 * sc : 0), bob.z + sz * poseOut.side * sc * 0.3);
    if (item.glow) { const h = hourNow(); looks.glow(m, h == null || h < 6 || h > 18.5, t); }
  }
  function drawFish(dt, t, ctx) {
    if (state === 'wait' && bite.picked && fishMesh) {
      // the fish is seen coming in under the float, or chasing the lure, before it takes it
      const u = clamp((bite.t - (bite.sec - APPROACH)) / APPROACH, 0, 1);
      if (isBait() && !troll.on) {
        const r = lerp(3.2, 0.55, u), a = bite.ang + u * 2.2 + (bite.nibbling ? Math.sin(t * 5) * 0.2 : 0);
        const x = bob.x + Math.sin(a) * r, z = bob.z + Math.cos(a) * r, y = Math.max(surfaceY(x, z, t) - 0.65, world.groundAt(x, z) + 0.1);
        placeFish(fishMesh, fish.sp, fish.len, x, y, z, a + Math.PI / 2 + (surf ? Math.sin(t * 7) * 0.4 : 0), 0, 0, surf ? 1.4 : 0.9, dt, surf ? 2 : 1);
        fish.yaw = a + Math.PI / 2;
      } else {
        // chasing: behind the lure along its track, closing in
        const back = lerp(4 + fish.len * 2, 0.4 + fish.len * 0.5, u) + Math.sin(t * 3) * 0.2;
        const x = bob.x - lureDir.x * back + Math.sin(t * 2.1) * 0.3, z = bob.z - lureDir.z * back + Math.cos(t * 1.7) * 0.3;
        const y = Math.max(Math.min(bob.y - 0.2, surfaceY(x, z, t) - 0.35 - 0.3 * fish.len), world.groundAt(x, z) + 0.15);
        placeFish(fishMesh, fish.sp, fish.len, x, y, z, Math.atan2(lureDir.x, lureDir.z) + Math.sin(t * 6) * 0.15, 0, 0, 1.2, dt, 1.8);
        fish.yaw = Math.atan2(lureDir.x, lureDir.z);
        if (u > 0.6 && Math.random() < dt * 3 && bob.y > surfaceY(bob.x, bob.z, t) - 0.6) spawnRing(x, z, 0.9 + fish.len * 0.4, 0.7);
      }
    } else if (state === 'bite' && fishMesh) {
      const x = bob.x - Math.sin(fish.yaw) * 0.3, z = bob.z - Math.cos(fish.yaw) * 0.3;
      placeFish(fishMesh, fish.sp, fish.len, x, Math.max(bob.y - 0.75, world.groundAt(x, z) + 0.1), z, fish.yaw + Math.sin(st * 30) * 0.5, 0.15, Math.sin(st * 22) * 0.3, 1.5, dt, 3);
    } else if (state === 'fight' && fishMesh) {
      const dx = F.x - ctx.origin.x, dz = F.z - ctx.origin.z;
      const heading = F.phase === 'rest' ? Math.atan2(dx, dz) : Math.atan2(F.rdx, F.rdz);
      const th = fish.thrash;
      if (F.jump >= 0) {
        // a leap: out of the water in an arc along the run, twisting, head up then down
        const u = clamp(F.jump / F.jumpDur, 0, 1), y = fish.y;
        const pitchJ = Math.atan2(F.jumpH * 4 * (1 - 2 * u), Math.max(0.6, F.jumpDur * 3));
        placeFish(fishMesh, fish.sp, fish.len, F.x, y, F.z, heading + Math.sin(t * 11) * 0.35, pitchJ, Math.sin(u * Math.PI * 2.2) * 0.9, 1.6, dt, 2.6);
        if (Math.random() < dt * 20) splash(F.x, y - fish.len * 0.2, F.z, 1, 0.5, 0.8, fish.len * 0.4);   // water streaming off it
      } else {
        const shake = shakeT > 0 ? Math.sin(t * 38) * 0.5 * shakeT : 0;
        placeFish(fishMesh, fish.sp, fish.len, F.x, fish.y, F.z, heading + Math.sin(t * 9) * 0.45 * th + shake, F.phase === 'run' ? 0.1 : 0, fish.roll + Math.sin(t * 7) * 0.3 * th, 0.3 + 1.2 * th, dt, 0.4 + 2.4 * th);
      }
    } else if (state === 'gaff' && fishMesh) {
      const B = boatRef();
      const along = B ? B.heading : yaw;
      placeFish(fishMesh, fish.sp, fish.len, F.x, fish.y, F.z, along + Math.sin(t * 2) * 0.12, gf.phase === 'lift' ? 0.3 : 0, fish.roll, gf.phase === 'wait' ? 0.35 : 0.9, dt, gf.phase === 'wait' ? 0.6 : 2.2);
      // the gaff from the angler's side to the fish
      gaff.visible = gf.phase !== 'wait' && gf.t < 1.6;
      if (gaff.visible) {
        _v.set(handPos.x, handPos.y + 0.2, handPos.z);
        const u = gf.phase === 'swing' ? Math.min(1, gf.t / 0.35) : 1;
        _v2.set(F.x, fish.y + 0.2 * fish.len, F.z);
        _v3.copy(_v2).sub(_v); const L = _v3.length() || 1;
        gaff.position.copy(_v); gaff.lookAt(_v.x + _v3.x, _v.y + _v3.y, _v.z + _v3.z);
        gaff.scale.set(1, 1, lerp(0.4, L / 1.95, u));
      }
    }
    if (state === 'landed') {
      const f = fishMesh ?? (fishMesh = meshFor(fish.sp));
      const s = Math.min(1, st / 0.35), sw = Math.sin(t * 12) * 0.18 * Math.max(0, 1 - st / 2);
      // held up to the camera: small fish are drawn larger so the catch reads from the top-down view
      const big = fish.len > 0.9 ? clamp(camera.position.distanceTo(tip) / 45, 1, 1.8) : clamp(camera.position.distanceTo(tip) / 16, 1, 2.6) * clamp(0.5 / fish.len, 1, 1.8);
      const hang = fish.len * (fish.sp.show ?? 1) * big * 0.5;
      let x = lerp(landed.fx, tip.x, s), y = lerp(landed.fy, tip.y - 0.5 - hang, s) + 1.4 * s * (1 - s), z = lerp(landed.fz, tip.z, s);
      if (landed.released && st > 1.2) { const u = Math.min(1, (st - 1.2) / 0.4); y = lerp(tip.y - 0.5 - hang, surfaceY(x, z, clockT) - 0.5, u * u); }
      if (landed.released && st > 1.6) f.mesh.visible = false;
      else {
        // shown broadside to the camera: lying across the view with its flank turned up, tail flapping
        const camYaw = Math.atan2(camera.position.x - x, camera.position.z - z), up = s * (landed.released && st > 1.2 ? 0 : 1);
        placeFish(f, fish.sp, fish.len, x, y + hang * 0.6 * up, z, camYaw + Math.PI / 2 + sw * 1.5, lerp(Math.PI / 2 - 0.15, 0.35, up), lerp(sw, 1.25, up), 0.8, dt, 1.4, big);
      }
      if (Math.floor(st * 6) !== Math.floor((st - dt) * 6) && st < 1.6) splash(x, y - hang, z, 1, 0.4);   // drips
    }
  }

  function missBite(t) {
    say('Missed it', 2.4, 'warn', item.mode === 'float' ? 'Click as soon as the float goes under.' : 'Click as soon as the rod tip pulls down.');
    hideFish(); bobDip = 0; bite.nibbling = false; bite.nibbles = 0; bite.picked = false;
    scheduleBite(2 + rand(0, 3)); setState('wait'); note('missed');
    if (isBait() && Math.random() < BAIT_STEAL) baitGone('Missed it');
    spawnRing(bob.x, bob.z, 1.8, 0.9); splash(bob.x, surfaceY(bob.x, bob.z, t), bob.z, 8, 1.6);
  }

  // ------------------------------------------------------------------ UI
  const proj = new THREE.Vector3();
  const fmtKg = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(kg < 10 ? 1 : 0)} kg`);
  const kn = (v) => (Math.abs(v) * 1.944).toFixed(0);
  function updateUI(dt, ctx, t, held) {
    let text = '', sub = '', tone = '';
    if (msgT > 0 && msg) { text = msg; sub = msgSub; tone = msgTone; }
    else if (state === 'charge') {
      text = aimRes.ok ? (power > 0.97 ? 'Full power. Release to cast' : 'Release to cast') : 'No water within reach that way';
      tone = aimRes.ok ? '' : 'warn';
      sub = !aimRes.ok ? 'Turn toward the sea.' : aimRes.snapped ? `Lands in the nearest water, ${Math.round(aimRes.d)} m out.` : ctx.aimRay ? `${Math.round(aimRes.d)} m, at the crosshair.` : `${Math.round(aimRes.d)} m. Hold longer to cast farther.`;
    } else if (state === 'flight') { text = ' '; sub = ''; }
    else if (state === 'wait') {
      const L = item, where = `${zoneLabel}${zoneWhat ? ': ' + zoneWhat : ''}`;
      const n = isConsumable(L) ? ` ${tackle.count(L.id)} left.` : '', chumK = chum.at(bob.x, bob.z) > 0.2 ? ' Chum is working here.' : '';
      const off = L.best !== 'still' && L.best !== 'troll' && st > 6 && retrieveK(L, lure.style) < 0.75 * retrieveK(L, L.best) ? ` Try to ${RETRIEVE_TEXT[L.best]}.` : '';
      if (troll.on) {
        const sk = trollSpeedFactor(L, boatSpeed);
        text = sk < 0.5 ? (Math.abs(boatSpeed) < 1.5 ? 'Too slow to troll' : 'Too fast to troll') : 'Trolling';
        tone = sk < 0.5 ? 'warn' : '';
        sub = `${kn(boatSpeed)} knots, ${Math.round(troll.dist)} m of line${tk().teaser && teaser.out > 0.5 ? ', teaser out' : ''}. ${where}.`;
        if (sk < 0.5 && L.troll) sub = `The ${L.short.toLowerCase()} trolls best at ${Math.round(knots(L.troll[0]))} to ${Math.round(knots(L.troll[1] + 0.2))} knots. ` + sub;
      } else if (reeling && isBait()) { text = 'Reeling in'; sub = 'Let go to wait for a bite.'; }
      else if (bite.nibbling) { text = 'Something is nibbling'; sub = L.mode === 'bottom' ? 'Wait for the rod tip to pull right down.' : 'Wait until the float goes right under.'; tone = 'gold'; }
      else if (L.mode === 'float') { text = 'Waiting for a bite'; sub = `${zoneLabel}${surf ? ', in the surf' : ''}${zoneWhat ? ': ' + zoneWhat : ''}. Hold to reel in.${n}${chumK}`; }
      else if (L.mode === 'bottom') { text = lure.depth < lure.depthT - 0.1 ? `${L.short} sinking` : `${L.short} on the bottom, ${lure.depth.toFixed(0)} m`; sub = `${where}. Watch the rod tip.${n}${chumK}`; }
      else if (L.mode === 'jig' || L.mode === 'sabiki') { text = lure.depth < lure.depthT - 0.1 ? `${L.short} sinking, ${lure.depth.toFixed(0)} m` : L.mode === 'sabiki' ? `Sabiki at ${lure.depth.toFixed(0)} m` : `${L.short} on the bottom, ${lure.depth.toFixed(0)} m`; sub = `${where}. ${L.mode === 'sabiki' ? 'Hold to jig it slowly.' : 'Hold to hop it, tap for a short lift.'}${off}${chumK}`; }
      else { text = lure.style === 'twitch' ? `Twitching the ${L.short.toLowerCase()}` : reeling ? `Retrieving the ${L.short.toLowerCase()}` : L.mode === 'surface' ? `Tap to work the ${L.short.toLowerCase()}` : `Hold to retrieve the ${L.short.toLowerCase()}`; sub = `${where}.${off}${chumK}`; }
    } else if (state === 'bite') { text = item.mode === 'float' ? 'Bite! Click now' : 'Taken! Click to set the hook'; tone = 'gold'; sub = ''; }
    else if (state === 'fight') {
      const tired = F.stam < FIGHT.tired;
      if (F.jump >= 0) { text = held ? 'Let go! It is jumping' : 'It jumps'; tone = 'warn'; sub = 'Hold again when it is back in the water.'; }
      else if (F.spool) { text = 'Nearly out of line!'; tone = 'warn'; sub = aboard ? 'Slow the boat or turn toward the fish.' : 'Let it tire.'; }
      else if (F.phase === 'run') {
        if (held) { text = F.slip > 0 ? 'The drag is screaming. Let go' : 'Let go! It is running'; tone = 'warn'; sub = 'Holding now can snap the line.'; }
        else { text = 'It is running. Let it go'; sub = 'Reel again when it stops.'; }
      } else if (F.phase === 'tell') { text = lastEv === 'notyet' ? 'Not yet. It is still strong' : 'It is about to run'; tone = 'warn'; sub = 'Let go of the button.'; }
      else if (F.slack > 0.5) { text = 'Slack line. Reel!'; tone = 'warn'; sub = 'Hold the button or it throws the hook.'; }
      else if (env.awayV > 1.6) { text = 'The boat is dragging it'; tone = 'warn'; sub = 'Ease the sails (S) to slow down.'; }
      else if (tired) { text = 'It is tired. Reel it in'; tone = 'good'; sub = `${Math.round(F.d)} m out.${fish.wt >= BIG_KG && aboard ? ' Bring it beside the boat.' : ''}`; }
      else { text = held ? 'Reeling in' : 'Hold to reel'; sub = `${Math.round(F.d)} m out. Tire it out, then bring it in.`; }
    } else if (state === 'gaff') {
      if (gf.phase === 'wait') { text = 'Press F to gaff it'; tone = 'gold'; sub = `${fish.sp.name}, about ${fmtKg(fish.wt)}. It is beside the boat.`; }
      else if (!gf.done) { text = 'Gaffed'; tone = 'good'; sub = 'Heaving it aboard.'; }
      else if (!landed.released) { text = `${fish.sp.name}, ${Math.round(fish.len * 100)} cm, ${fmtKg(fish.wt)}`; tone = 'gold'; sub = landed.where === 'hold' ? 'Into the boat\'s hold.' : 'Into your bag.'; }
    } else if (state === 'landed') {
      text = `${fish.sp.name}, ${Math.round(fish.len * 100)} cm, ${fmtKg(fish.wt)}`; tone = 'gold';
      sub = landed.where === 'well' ? `Into the bait well: ${landed.wellN} ${landed.wellName}${landed.wellN === 1 ? '' : 's'}. Hold T to put one on.` : landed.released ? (fish.wt >= BIG_KG ? 'No room for it, so you let it go.' : 'Your bag is full, so you let it go.') : landed.where === 'hold' ? 'Into the boat\'s hold.' : fish.wt > fish.best && fish.best > 0 ? 'Your biggest one yet.' : 'Into your bag.';
    } else if (state === 'retract') text = '';
    const showPanel = text !== '';
    if (text !== cache.status) { cache.status = text; elStatus.textContent = text; }
    if (sub !== cache.sub) { cache.sub = sub; elSub.textContent = sub; }
    if (tone !== cache.tone) { cache.tone = tone; elStatus.className = 'fx-status' + (tone ? ' ' + tone : ''); }
    setShow(rowPower, 'power', state === 'charge', 'flex');
    const fighting = state === 'fight' || (state === 'gaff' && gf.phase === 'wait');
    setShow(rowTension, 'tension', fighting, 'flex');
    setShow(rowEnergy, 'energy', fighting, 'flex');
    if (state === 'charge') fillPower.style.transform = `scaleX(${power.toFixed(3)})`;
    if (fighting) {
      fillTension.style.transform = `scaleX(${clamp(F.T, 0.02, 1).toFixed(3)})`;
      const cls = F.T > FIGHT.warnT ? 'warn' : F.T < FIGHT.slackT ? 'slack' : 'good';
      if (cls !== cache.cls) { cache.cls = cls; rowTension.className = 'fx-row fx-tension ' + cls; }
      fillEnergy.style.transform = `scaleX(${Math.max(0.02, F.stam).toFixed(3)})`;
      const ecls = F.stam < FIGHT.tired ? 'tired' : '';
      if (ecls !== cache.ecls) { cache.ecls = ecls; rowEnergy.className = 'fx-row fx-energy ' + ecls; }
    }
    setShow(panel, 'shown', showPanel && text.trim() !== '', 'block');
    // the panel sits in a fixed spot at the lower right, above the lure chip, so it never covers the boat or the player
    // the bait or lure on the line, with the key to change it
    const chipId = state === 'idle' ? tackle.current : lureId, chipX = TACKLE_BY[chipId];
    const chipN = isConsumable(chipX) ? tackle.count(chipId) : -1, chipF = (tackle.teaserOn ? 1 : 0) + (chum.active ? 2 : 0);
    setShow(lureChip, 'chip', !box.isOpen, 'block');
    if (chipId !== cache.chipText || chipN !== cache.chipN || chipF !== cache.chipF) {
      cache.chipText = chipId; cache.chipN = chipN; cache.chipF = chipF;
      lureChip.innerHTML = `<kbd>T</kbd>${chipX.name}${isConsumable(chipX) ? ` <b>${tackle.count(chipId)}</b>` : ''}${tackle.teaserOn ? ' · teaser' : ''}${chum.active ? ' · chum' : ''}`;
    }
    if (box.isOpen) box.refresh();
    const showBang = state === 'bite' || (state === 'gaff' && gf.phase === 'wait');
    setShow(bang, 'bang', showBang, 'block');
    if (showBang) {
      if (state === 'gaff') proj.set(F.x, fish.y + 1.4, F.z); else { proj.copy(bob); proj.y += 1.8; }
      proj.project(camera);
      const s = 1 + 0.2 * Math.sin(st * 30);
      const txt = state === 'gaff' ? 'F' : '!';
      if (bang.textContent !== txt) bang.textContent = txt;
      bang.style.transform = `translate(${((proj.x * 0.5 + 0.5) * window.innerWidth - 19).toFixed(0)}px, ${((-proj.y * 0.5 + 0.5) * window.innerHeight - 19).toFixed(0)}px) scale(${s.toFixed(2)})`;
    }
  }

  /** Hint line for the page's key bar. K(label) formats a key. */
  api.hint = function hint(K) {
    const L = TACKLE_BY[state === 'idle' ? tackle.current : lureId].short;
    if (state === 'gaff') return `${K('F')} gaff the fish · ${K('Esc')} let it go`;
    if (state === 'fight') return `${K('Left mouse')} hold to reel, let go when it runs or jumps · ${K('Esc')} let it go`;
    if (state === 'idle') return aboard && Math.abs(boatSpeed) > TROLL_ON ? `${K('Left mouse')} let a line out to troll · ${K('T')} ${L}, hold for the tackle box` : `${K('Left mouse')} hold to cast · ${K('T')} ${L}, hold for the tackle box`;
    if (state === 'wait' && troll.on) { const w = item.troll ?? [1.5, 4.5]; return `Trolling: keep ${Math.round(knots(w[0]))} to ${Math.round(knots(w[1] + 0.2))} knots · ${K('Left mouse')} hold to reel in · ${K('T')} change lure`; }
    const m = item.mode;
    const how = m === 'float' ? 'click when the float goes under, hold to reel in' : m === 'bottom' ? 'click when the rod tip pulls down, hold to reel in'
      : m === 'jig' ? 'hold to hop, tap for a short lift' : m === 'sabiki' ? 'hold to jig it' : m === 'surface' ? 'tap to work it, hold to skim it' : 'hold to reel, tap to twitch';
    return `${K('Left mouse')} ${how} · ${K('T')} change, hold for the tackle box · ${K('Esc')} reel in`;
  };

  // ------------------------------------------------------------------ sharks (sharks.js): a shark takes the fish off the hook
  /** Ends the fight with the fish gone. Returns { id, len, wt } of the fish taken, or null if no fish is on the line (or it is already on the gaff). */
  api.sharkTake = (text = 'A shark took your fish', sub = 'Only the head came up.') => {
    if (!(state === 'fight' || (state === 'gaff' && gf.phase === 'wait')) || !fish.sp) return null;
    const got = { id: fish.sp.id, len: fish.len, wt: fish.wt };
    splash(F.x, surfaceY(F.x, F.z, clockT), F.z, 18, 2.8); spawnRing(F.x, F.z, 2.6, 1);
    startRetract(text, 3.6, 'warn', sub); dbg.lastEnd = 'shark'; note('shark:' + got.id);
    return got;
  };

  // ------------------------------------------------------------------ test hooks (used by test pages and scripts; harmless in the game)
  api.debug = {
    get state() { return api.state; },
    get rawState() { return state; },
    get tension() { return F.T ?? 0; },
    get fishRun() { return (state === 'fight' && (F.phase === 'run' || F.phase === 'tell')) || F.jump >= 0; },
    get phase() { return F.phase; },
    get jumping() { return state === 'fight' && F.jump >= 0; },
    get stamina() { return F.stam; },
    get fishDist() { return F.d; },
    get power() { return power; },
    get bobber() { return bob; },
    get zone() { return zone; },
    get table() { return { ids: table.ids.slice(), w: table.w.slice(), W: table.W, mean: table.mean }; },
    get surf() { return surf; },
    get aim() { return aimRes; },
    get lure() { return lureId; },
    get item() { return item; },
    get style() { return lure.style; },
    get lureDepth() { return lure.depth; },
    get chum() { return chum; },
    get teaser() { return teaser; },
    get box() { return box; },
    get looks() { return looks; },
    tk: () => tk(), changeTo: (id) => changeTo(id), throwChum: () => throwChum(),
    /** Simulate a tap (press and let go) on the next frames: for tests without a pointer. */
    tap() { lure.holdDur = 0.1; },
    get trolling() { return troll.on; },
    get fish() { return fish.sp ? { id: fish.sp.id, len: fish.len, wt: fish.wt, k: F.k } : null; },
    get lastEnd() { return dbg.lastEnd; },
    get events() { return dbg.events; },
    get landedWhere() { return landed.where; },
    get gaff() { return { phase: gf.phase, t: gf.t, done: gf.done }; },
    get line() { return { pos: linePos, pts, n: LINE_N }; },
    get bend() { return { x: bendX, y: bendY, m: Math.hypot(bendX, bendY) }; },
    get fight() { return F; },
    zoneAt, biteTable, castDist: (ctx) => castDist(ctx), castRange,
    resolveLanding: (o, a, R) => resolveLanding(o, a, R, castRange(1), { ok: false, x: 0, z: 0, d: 0, snapped: false }),
    set fastBite(v) { dbg.fastBite = !!v; },
    set tensionPin(v) { dbg.tensionPin = v; },
    set forceSpecies(v) { dbg.forceSpecies = v; },
    set forceLen(v) { dbg.forceLen = v; },
    /** Tests: true makes the next hooked fish bite off the lure; snag 'lose' | 'free' makes every jig hop snag. */
    set biteOff(v) { dbg.biteOff = !!v; },
    set noBite(v) { dbg.noBite = !!v; },
    set snag(v) { dbg.snag = v || null; },
    gaffNow() { keyQ.f = true; },
    /** Force a state for screenshots: 'charge' | 'flight' | 'wait' | 'bite' | 'fight' | 'jump' | 'gaff' | 'landed' (needs ctx from a previous update). */
    force(name, ctx = lastCtx, opts = {}) {
      if (!ctx) return;
      lastCtx = ctx; reset();
      if (opts.lure && TACKLE_BY[opts.lure]) { const tt = tk(); if (!(countOf(tt, opts.lure) > 0)) addItem(tt, opts.lure, TACKLE_BY[opts.lure].pack ?? 1); tackle.select(opts.lure); }
      setItem(tackle.current);
      const range = opts.range ?? 14, a = opts.yaw ?? ctx.facing, o = ctx.origin;
      dbg.pinCharge = (name === 'charge' || name === 'landed') && opts.pin !== false;
      if (name === 'charge') { power = opts.power ?? 0.7; castYaw = a; setState('charge'); return; }
      bob.set(o.x + Math.sin(a) * range, 0, o.z + Math.cos(a) * range); showLure(); twitch = 0; castYaw = a;
      readZone(bob.x, bob.z);
      if (name === 'flight') { fl.sx = tip.x; fl.sy = tip.y; fl.sz = tip.z; fl.tx = bob.x; fl.tz = bob.z; fl.dur = 1.2; fl.apex = 3.5; fl.started = true; setState('flight'); st = 0.6; return; }
      scheduleBite(30);
      if (name === 'wait') { setState('wait'); return; }
      fl.started = true;
      if (name === 'bite') { beginBite(); return; }
      if (name === 'fight' || name === 'jump' || name === 'gaff') {
        beginBite(); beginFight(ctx);
        if (name === 'jump') { F.phase = 'run'; F.pt = 3; F.runPow = 1; F.rdx = Math.sin(a + 0.6); F.rdz = Math.cos(a + 0.6); startJump(F, Math.random); F.jumpDur = opts.dur ?? F.jumpDur; }
        if (name === 'gaff' && boatRef()) { F.stam = 0.1; beginGaff(ctx, clockT); fish.y = -0.1; }
      }
      if (name === 'landed') { beginBite(); landed.fx = bob.x; landed.fy = -0.5; landed.fz = bob.z; landed.where = 'bag'; landed.released = false; setState('landed'); hideLures(); st = 0.6; }
    },
  };
  return api;
}
