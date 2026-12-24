// Tidewright: the harbour tow (docs/LINEUP.md section 4, "Moving without wind in harbour"). A ship too big to row (the
// four-masted barque, barque.js: yard.anchorsOff; the brigantine, brig.js: yard.harbourTow) calls a small tug at her helm for a fee. The tug is a
// service, drawn while it works, not a boat to own.
//
//   const tow = createTow({ scene, state, boat, player, world, yard, docking, net });
//   tow.update(dt, t)   once per frame, after the boat has moved (crew.update) and before docking.update.
//   tow.call() -> { ok, text }   what O does at her helm: call the tow, or cast it off while it tows.
//   tow.toggle(t) -> bool        O at the helm: true if the tow took the key (she is a ship that takes a tow), else false
//                                (index.html then hands O to the oars, as before).
//   tow.on                       true while the tug has her.
//   co-op: the host's world block carries where the tug lies (w.tg = [ahead, to port of her stem, m; speed]); a guest draws it.
//   tow.hint(K)                  the helm hint-line's word on it ('' on every other boat).
//
// The simplest sensible tow (the lineup leaves the details open): within TOW.near of a dock head or quay end, O calls it for
// TOW.fee coins. Lying further off than the anchorage, the tug brings her in to anchor TOW.inOff out from the head, in water
// deep enough for her; at the anchorage already, it takes her out TOW.out from the head to open water and casts off, her
// anchor up and her sails ready. It tows her in a straight line at TOW.speed and turns her gently; if the line crosses water
// shallower than her draught it says so and does not go. She is held by boat.puppet while it tows (as a co-op guest's boat
// is), so her helm and sails are idle. O again casts it off where she is (no refund). In co-op the host calls it, not a guest; a loaded game
// starts with no tow.
import * as THREE from 'three';
import { makeToonMaterial, SHARED } from './shared.js';
import { tugShell as tugBoat, tugLights, tugProfile } from './trader-boat.js';
import { TIERS } from './shipyard.js';
import { BARQUE } from './barque.js';
import { RIG } from './ship.js';
import { createRide } from './boatride.js';   // the tug on the swell
import { onShift, shiftXZ, shiftObjects } from './origin.js';   // Phase 11: the moving origin (places here are local metres)

const TUG_SPEED = 4;   // m/s the tug itself can move to keep its place ahead of her bow
export const TOW = { ...BARQUE.tow, rope: 28, turn: 0.06, keel: 1.5, step: 2, side: 1.0, look: 0.5, ahead: 12, swing: 1.4, grace: 10, stuck: 90 };   // rope: m of towline; turn: rad/s she is turned at most; keel: m of water under her keel; step: m between the soundings along her way (a spit of land narrower than that could still be missed; 8 m let one through); side: m outside her beam the soundings go on either side; look: s between the soundings ahead while she is towed; ahead: m ahead of her stem they reach at full tow speed; swing: rad off her course beyond which the tug swings her round where she lies before it tows her on; grace: s after the start within which a tow that stops short gives the fee back
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
// One step of the tow toward (tx, tz): she eases in to the spot, and slows as far off her course as she is turned (well off it,
// beyond TOW.swing, the tug swings her round where she lies). update() tows her by it and plan() sounds her way by it, so the
// way sounded is the way she goes. Swung round where she lies (barely moving), she turns about her middle, s.pivot m ahead of
// her origin, as a tug swings a ship; under way, about her origin. s: { x, z, h, v, pivot }; returns the turn made.
export function towStep(s, tx, tz, dt) {
  const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz), err = wrapPi(Math.atan2(dx, dz) - s.h);
  const want = Math.min(TOW.speed, Math.sqrt(2 * 0.08 * Math.max(0, d - 1))) * clamp(1 - Math.abs(err) / TOW.swing, 0, 1);
  s.v += clamp(want - s.v, -0.15 * dt, 0.15 * dt);
  const turn = clamp(err, -TOW.turn * dt, TOW.turn * dt);
  const h0 = s.h, pv = (s.pivot || 0) * clamp(1 - s.v / 0.5, 0, 1); s.h = wrapPi(s.h + turn);
  s.x += (Math.sin(h0) - Math.sin(s.h)) * pv + Math.sin(s.h) * s.v * dt; s.z += (Math.cos(h0) - Math.cos(s.h)) * pv + Math.cos(s.h) * s.v * dt;
  return turn;
}

/** Can this tier take the tow? (a ship too big to row: one that anchors off, or one marked harbourTow) */
export const takesTow = (tier) => { const T = TIERS[tier | 0]; return !!(T && (T.anchorsOff || T.harbourTow)); };

/** Dock heads from docking.js berths: one per dock, { name, x, z (the head), dx, dz (out to sea) }. */
export function dockHeads(berths) {
  const by = new Map();
  for (const B of berths || []) { const id = String(B.id).split(':')[0]; if (!by.has(id)) by.set(id, { name: B.name, x: B.ox + B.ax * B.a1, z: B.oz + B.az * B.a1, dx: B.ax, dz: B.az }); }
  return [...by.values()];
}

/** The tug (trader-boat.js tugShell: built a few parts a frame) and the towline. */
function buildTug() {
  const T = tugBoat(), line = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 5), makeToonMaterial({ color: '#c9b182', key: 'tow-#c9b182' })); line.name = 'towline';
  return { ...T, line };
}

export function createTow({ scene, state, boat, player, world, yard, docking = null, net = null, ocean = null, w = null }) {
  const ride = createRide('smack', 6.5, 2.2);
  const solo = () => !net || net.mode !== 'guest';   // solo, and the host: she is the host's ship, and guests follow her place as ever
  const tierNow = () => (yard && yard.shown ? yard.shown.tier | 0 : 0);
  const aboardShip = () => !(yard && yard.tender) && takesTow(tierNow());
  const draught = () => (TIERS[tierNow()] && TIERS[tierNow()].draught) || 5;
  const groundAt = (x, z) => (world && world.groundAt ? world.groundAt(x, z) : -100);
  let extra = 0;   // m more water the plan asks for than the sounding as she goes (so that never trips over what the plan passed)
  const deep = (x, z) => groundAt(x, z) < -(draught() + TOW.keel + extra);
  let job = null, tug = null;   // job: { kind 'in' | 'out', tx, tz, v, phase }

  function nearestHead() {
    const heads = dockHeads(docking && docking.berths ? docking.berths() : []);
    let best = null, bd = Infinity;
    for (const h of heads) { const d = Math.hypot(boat.position.x - h.x, boat.position.z - h.z); if (d < bd) { bd = d; best = h; } }
    return best && bd <= TOW.near ? { ...best, d: bd } : null;
  }
  // Spots at least `from` out from the head, along its seaward line, where she lies in deep water along her whole length
  // (towed in she lies there heading in, her stem toward the head; towed out, heading out): the first `n` of them, nearest
  // first. She is towed to her origin and comes to rest on whatever heading the way in leaves her, so plan() tries them in turn.
  function offHead(h, from, inward, n = 1) {
    const hd = inward ? Math.atan2(-h.dx, -h.dz) : Math.atan2(h.dx, h.dz), w = halfBeam() + TOW.side, out = [];
    for (let a = from; a <= TOW.out + 200 && out.length < n; a += 10) {
      const x = h.x + h.dx * a, z = h.z + h.dz * a;
      if (deep(x, z) && length(x, z, hd, w)) out.push({ x, z });
    }
    return out;
  }
  // Her way to the spot, as update() will tow her (towStep: she swings toward it, slowing as she turns), sounded across her
  // beam at sections every 2 TOW.step m from her origin to her stem, and as far ahead of her stem as update() sounds as she
  // goes (ahead()), each time her stem or her origin has moved TOW.step m; from where she starts to where she lies at the
  // end. Her origin is aft (her stem is RIG.bow ahead of it), so in a turn her midbody sweeps water her stem never crossed.
  // The plan sounds MARGIN m wider and asks DEEPER m more water than update() does, so the tow it passes never stops short.
  const MARGIN = 0.5, DEEPER = 0.3;
  const bowOf = () => (TIERS[tierNow()] && TIERS[tierNow()].bow) || (RIG[tierNow()] && RIG[tierNow()].bow) || 50;
  const halfBeam = () => ((TIERS[tierNow()] && TIERS[tierNow()].beam) || 10) / 2;
  function across(x, z, h, along, w) {   // her section at `along` m ahead of her origin, sounded every TOW.step m from side to side
    const fx = Math.sin(h), fz = Math.cos(h), cx = x + fx * along, cz = z + fz * along, n = Math.max(1, Math.ceil(w / TOW.step));
    for (let i = -n; i <= n; i++) { const o = w * i / n; if (!deep(cx + fz * o, cz - fx * o)) return false; }
    return true;
  }
  function length(x, z, h, w) {   // her whole length at (x, z, h)
    const bow = bowOf();
    for (let a = 0; a < bow; a += 2 * TOW.step) if (!across(x, z, h, a, w)) return false;
    return across(x, z, h, bow, w);
  }
  // ahead of her stem, as far as she runs in a few seconds at v, and short of the spot (d m off; update() leaves the last
  // `keep` m to the plan, which sounded her whole length where she comes to lie, on the heading she lies at)
  function ahead(x, z, h, v, d, w, keep = 0) {
    const bow = bowOf(), reach = Math.min(TOW.ahead, 2 + v * 5);
    for (let a = bow + TOW.step; a <= bow + reach && a < bow + d - keep; a += TOW.step) if (!across(x, z, h, a, w)) return false;
    return true;
  }
  // sound: false only follows her way and sounds where she ends (cheap: which spot to sound the whole way to)
  let why = 'way';   // why way() last said no: 'way' (shoal or land on the track) or 'fit' (the track is clear but she does not fit where it ends)
  function clearWay(x0, z0, h0, x1, z1, sound = true) {
    extra = DEEPER;
    try { return way(x0, z0, h0, x1, z1, sound); } finally { extra = 0; }
  }
  function way(x0, z0, h0, x1, z1, sound) {
    const bow = bowOf(), w = halfBeam() + TOW.side + MARGIN, dt = 0.25, s = { x: x0, z: z0, h: h0, v: 0, pivot: bow / 2 };
    why = 'way';
    if (sound && !(length(x0, z0, h0, w) && ahead(x0, z0, h0, 0, Math.hypot(x1 - x0, z1 - z0), w))) return false;
    let lx = x0, lz = z0, lh = h0, straight = 0;   // straight: m run since she last turned (until a length of it, her body sweeps
    for (let k = 0; k < 40000; k++) {             // water her stem has not: sound her whole length; after that, her stem on)
      const d = Math.hypot(x1 - s.x, z1 - s.z);
      if (d < 3 && s.v < 0.3) { const fits = length(s.x, s.z, s.h, w); if (!fits) why = 'fit'; return fits; }   // where she lies at the end
      towStep(s, x1, z1, dt);
      const run = Math.hypot(s.x - lx, s.z - lz), sw = Math.abs(wrapPi(s.h - lh));
      if (sound && (run >= TOW.step || sw * bow >= TOW.step)) {
        straight = sw > 1e-3 ? 0 : straight + run; lx = s.x; lz = s.z; lh = s.h;
        if (!(straight > bow + TOW.step ? across(s.x, s.z, s.h, bow, w) : length(s.x, s.z, s.h, w)) || !ahead(s.x, s.z, s.h, s.v, d, w)) { why = 'way'; return false; }
      }
    }
    why = 'way'; return false;   // (never got there)
  }

  function plan() {
    if (!aboardShip()) return { ok: false, text: 'Only a ship too big to row takes the harbour tow.' };
    if (!solo()) return { ok: false, text: 'Only the host can call the harbour tow.' };
    if (player.mode !== 'helm') return { ok: false, text: 'Call the tow from her helm.' };
    if (boat.moor && boat.moor.on) return { ok: false, text: 'She is made fast. Cast off first.' };
    const h = nearestHead();
    if (!h) return { ok: false, text: `No harbour within reach. The tow works within ${TOW.near} m of a quay or a dock.` };
    const inside = h.d < TOW.inOff + 80, spots = offHead(h, inside ? TOW.out : TOW.inOff, !inside, 6);
    if (!spots.length) return { ok: false, text: `No water deep enough for her off the ${h.name}.` };
    const { x, z } = boat.position, hd = boat.heading;
    let to = null;
    let full = 0, tight = 0;   // (sounding her whole way is the dear part: three tries at most; tight: the tries that failed only for lack of room at the end)
    for (const sp of spots) if (clearWay(x, z, hd, sp.x, sp.z, false) && full++ < 3) { if (clearWay(x, z, hd, sp.x, sp.z)) { to = sp; break; } if (why === 'fit') tight++; }
    if (!to && tight && tight === full) return { ok: false, text: `The ${inside ? 'open water' : 'anchorage'} off the ${h.name} is too tight for her: the way there is clear, but there is no room to lie there. Try another harbour.` };
    if (!to) return { ok: false, text: `The water between her and the ${inside ? 'open sea' : 'anchorage'} is too shallow for her ${draught().toFixed(1)} m draught. Sail clear first.` };
    return { ok: true, kind: inside ? 'out' : 'in', tx: to.x, tz: to.z, name: h.name };
  }

  function showTug() {
    if (!tug) { tug = buildTug(); }
    scene.add(tug.g); scene.add(tug.line); if (ocean && ocean.hulls && !tug.sea) { tug.sea = ocean.hulls.add({ object: tug.g, profile: tugProfile(), wake: true }); tug.sea.name = 'the tug'; }   // solid, with her own bow wave and wake
  }
  function hideTug() { if (tug) { scene.remove(tug.g); scene.remove(tug.line); if (tug.sea) { tug.sea.remove(); tug.sea = null; } } }
  function start(p) {
    job = { kind: p.kind, tx: p.tx, tz: p.tz, v: 0, name: p.name, sound: 0, t: 0, best: Infinity, bestT: 0, touched: -1e9 };
    showTug();
    boat.puppet = { x: boat.position.x, z: boat.position.z, h: boat.heading, spd: 0, sheet: boat.sheet, hoist: 0, yawRate: 0, anchor: 0, towed: tug.sea || true };   // towed: she still meets other boats (damage.js hullTick), but not this one, her own tug close under her bow as she swings
  }
  function stop(anchor) {
    if (!job) return;
    job = null; boat.puppet = null; boat.speed = Math.min(boat.speed, 0.5);
    hideTug(); if (w) delete w.tg;
    if (anchor && boat.setAnchor) boat.setAnchor(true);
  }

  function call() {
    if (job) { stop(false); return { ok: true, text: 'Tow cast off. She is on her own.' }; }
    const p = plan(); if (!p.ok) return p;
    if ((state.g.money | 0) < TOW.fee) return { ok: false, text: `The harbour tow costs ${TOW.fee} coins and you have ${state.g.money | 0}.` };
    if (state.addMoney) state.addMoney(-TOW.fee); else { state.g.money -= TOW.fee; state.emit && state.emit('money', state.g.money); }
    start(p);
    return { ok: true, text: p.kind === 'in' ? `The tug has her line. She is towed in to anchor off the ${p.name} (${TOW.fee} coins).` : `The tug has her line. She is towed out to open water (${TOW.fee} coins).` };
  }
  const say = (r) => { if (r && r.text) { if (player.say) player.say(r.text); else if (state.emit) state.emit('message', r.text); } return r; };

  const _f = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _s = { x: 0, z: 0, h: 0, v: 0 };
  function update(dt, t = 0) {
    if (guestTug(dt, t) || !job) return;
    if (!aboardShip() || !solo() || boat.puppet == null) { stop(false); return; }
    const P = boat.puppet, d = Math.hypot(job.tx - P.x, job.tz - P.z); if (P.spd < job.v - 1e-3) job.touched = job.t; job.v = clamp(Math.min(job.v, P.spd), 0, TOW.speed);   // (less than the tug gave her: she met another boat)
    if (d < job.best - 1 || job.v < 0.01 && job.t < TOW.grace) { job.best = d; job.bestT = job.t; }
    if (d < 3 && job.v < 0.3) {
      const { kind, name } = job; stop(kind === 'in');
      say({ text: kind === 'in' ? `The tug lets go. She is at anchor off the ${name}.` : 'The tug casts off. She is in open water: make sail.' });
      return;
    }
    if (job.t - job.bestT > TOW.stuck && job.t - job.touched < 8) {   // a boat lies in her way and she cannot get by: the tug lets go there
      const { name } = job; stop(true); say({ text: `The tug lets go. She is at anchor off the ${name}.` }); return;
    }
    // sounding ahead as she goes (the plan sounded her way, but the tide falls and a save can move her): land or a bank
    // ahead of her stem, as far ahead as she will run in a few seconds, and the tug stops and lets go, her anchor down where
    // she is (the fee is not given back)
    job.sound -= dt; job.t += dt;
    if (job.sound <= 0) {
      job.sound = TOW.look;
      const w = halfBeam() + TOW.side;
      if (!across(P.x, P.z, P.h, bowOf(), w) || !ahead(P.x, P.z, P.h, job.v, d, w, 2 * TOW.step)) {
        const { name, t } = job, back = t < TOW.grace;   // (stopped before she is under way: the fee back)
        stop(true);
        if (back) { if (state.addMoney) state.addMoney(TOW.fee); else { state.g.money += TOW.fee; state.emit && state.emit('money', state.g.money); } }
        say({ text: `The tug stops short: the water ahead is too shallow for her. She is at anchor${name ? ` off the ${name}` : ''}${back ? ` (your ${TOW.fee} coins back)` : ''}.` });
        return;
      }
    }
    _s.x = P.x; _s.z = P.z; _s.h = P.h; _s.v = job.v; _s.pivot = bowOf() / 2;
    const turn = towStep(_s, job.tx, job.tz, dt);
    P.x = _s.x; P.z = _s.z; P.h = _s.h; job.v = _s.v;
    P.yawRate = turn / Math.max(dt, 1e-6); P.spd = job.v; P.sheet = boat.sheet; P.hoist = 0;
    // the tug ahead of her bow on its towline
    const bow = bowOf() + ((RIG[tierNow()] && RIG[tierNow()].sprit) || 0);
    _f.set(Math.sin(P.h), 0, Math.cos(P.h));
    // the tug is not nailed to her heading: while she swings about her middle her bow sweeps round, and a tug fixed ahead of it
    // would slide sideways through the water on that big arc. It makes for the spot ahead of her bow at its own pace, never
    // further from her bow than the line allows, and lies along the line (the way she pulls it).
    const reach = TOW.rope + 6.5, ix = P.x + _f.x * (bow + reach), iz = P.z + _f.z * (bow + reach), bx = P.x + _f.x * bow, bz = P.z + _f.z * bow;
    if (!job.tug) job.tug = { x: ix, z: iz };
    const T = job.tug, gx = ix - T.x, gz = iz - T.z, gd = Math.hypot(gx, gz), step = Math.min(gd, TUG_SPEED * dt);
    if (gd > 1e-6) { T.x += gx / gd * step; T.z += gz / gd * step; }
    const lx = T.x - bx, lz = T.z - bz, ld = Math.hypot(lx, lz) || 1;
    if (ld > reach) { T.x = bx + lx / ld * reach; T.z = bz + lz / ld * reach; }   // the line is taut: she drags it along
    drawTug(P, bx, bz, reach, job.v, dt, t);
    // where the tug lies from her bow, ahead and to port, for the friends aboard (w.tg; ten times a second)
    if (w && (pub -= dt) <= 0) { pub = 0.1; if (net && net.mode === 'host') { const x = T.x - bx, z = T.z - bz; w.tg = [r2(x * _f.x + z * _f.z), r2(x * _f.z - z * _f.x), r2(job.v)]; } else delete w.tg; }
  }
  const T0 = { x: 0, z: 0 }, r2 = (v) => Math.round(v * 100) / 100; let pub = 0, seen = null;
  /** A guest: the host's tug and its towline, ahead of the ship as the guest sees her. True while we are a guest (nothing here is ours). */
  function guestTug(dt, t) {
    if (solo()) { if (seen) { seen = null; if (!job) hideTug(); } return false; }
    const hp = net.hostPresence ? net.hostPresence() : null, a = hp && hp.w && hp.w.tg;
    if (job) stop(false);
    if (!Array.isArray(a) || !boat.puppet || !a.every((v) => Number.isFinite(v) && Math.abs(v) < 200) || a.length < 3) { if (seen) { seen = null; hideTug(); } return true; }
    if (!seen) { seen = { a: a[0], b: a[1] }; showTug(); }
    const k = 1 - Math.exp(-dt * 5); seen.a += (a[0] - seen.a) * k; seen.b += (a[1] - seen.b) * k;
    const h = boat.heading, sx = Math.sin(h), cz = Math.cos(h), bow = bowOf() + ((RIG[tierNow()] && RIG[tierNow()].sprit) || 0), bx = boat.position.x + sx * bow, bz = boat.position.z + cz * bow;
    T0.x = bx + sx * seen.a + cz * seen.b; T0.z = bz + cz * seen.a - sx * seen.b;
    drawTug({ h }, bx, bz, TOW.rope + 6.5, a[2], dt, t, T0); return true;
  }
  function drawTug(P, bx, bz, reach, v, dt, t, T = job.tug) {
    const ld = Math.hypot(T.x - bx, T.z - bz);
    const th = ld > 0.5 ? Math.atan2(T.x - bx, T.z - bz) : P.h, q = ride.step(dt, ocean, t, T.x, T.z, th, 0);
    tug.g.position.set(T.x, q.y, T.z); tug.g.rotation.set(-q.pitch, th, q.roll, 'YXZ');
    tug.step(4); tugLights(tug, SHARED.night.value); if (tug.sea) tug.sea.speed = v;
    _a.set(bx, 3, bz); _b.set(bx + (T.x - bx) * (TOW.rope / reach), 1.2 + q.y, bz + (T.z - bz) * (TOW.rope / reach));
    tug.line.position.copy(_a).lerp(_b, 0.5); tug.line.scale.set(1, _a.distanceTo(_b), 1);
    tug.line.quaternion.setFromUnitVectors(_up, _b.sub(_a).normalize());
  }

  if (state && state.on) state.on('load', () => stop(false));
  // The origin moved (origin.js, Phase 11): a tow under way (where she is towed to, the tug, her puppet, which is ours while
  // the tug has her) and the tug and its line as drawn.
  const offShift = onShift((dx, dz) => {
    if (seen && tug) shiftObjects(dx, dz, tug.g, tug.line);
    if (!job) return;
    job.tx -= dx; job.tz -= dz; shiftXZ(dx, dz, job.tug, boat.puppet);
    if (tug) shiftObjects(dx, dz, tug.g, tug.line);
  }, 'tow');
  return {
    update, call, plan, offShift,
    toggle() { if (!aboardShip() || player.mode !== 'helm') return false; say(call()); return true; },
    get on() { return !!job; }, get kind() { return job ? job.kind : null; }, get tug() { return tug ? tug.g : null; },
    hint(K) { if (!aboardShip() || !solo()) return ''; if (job) return `${K('O')} cast off the tow`; return nearestHead() ? `${K('O')} harbour tow (${TOW.fee} coins)` : ''; },
  };
}
