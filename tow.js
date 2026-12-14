// Tidewright: the harbour tow (docs/LINEUP.md section 4, "Moving without wind in harbour"). A ship too big to row or to lie
// alongside (the four-masted barque, barque.js: yard.anchorsOff) calls a small tug at her helm for a fee. The tug is a
// service, drawn while it works, not a boat to own.
//
//   const tow = createTow({ scene, state, boat, player, world, yard, docking, net });
//   tow.update(dt, t)   once per frame, after the boat has moved (crew.update) and before docking.update.
//   tow.call() -> { ok, text }   what O does at her helm: call the tow, or cast it off while it tows.
//   tow.toggle(t) -> bool        O at the helm: true if the tow took the key (she is a ship that takes a tow), else false
//                                (index.html then hands O to the oars, as before).
//   tow.on                       true while the tug has her.
//   tow.hint(K)                  the helm hint-line's word on it ('' on every other boat).
//
// The simplest sensible tow (the lineup leaves the details open): within TOW.near of a dock head or quay end, O calls it for
// TOW.fee coins. Lying further off than the anchorage, the tug brings her in to anchor TOW.inOff out from the head, in water
// deep enough for her; at the anchorage already, it takes her out TOW.out from the head to open water and casts off, her
// anchor up and her sails ready. It tows her in a straight line at TOW.speed and turns her gently; if the line crosses water
// shallower than her draught it says so and does not go. She is held by boat.puppet while it tows (as a co-op guest's boat
// is), so her helm and sails are idle. O again casts it off where she is (no refund). Solo games only for now; a loaded game
// starts with no tow.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { TIERS } from './shipyard.js';
import { BARQUE } from './barque.js';
import { RIG } from './ship.js';

export const TOW = { ...BARQUE.tow, rope: 28, turn: 0.06, keel: 1.5, step: 2, side: 1.0, look: 0.5, ahead: 12, swing: 1.4 };   // rope: m of towline; turn: rad/s she is turned at most; keel: m of water under her keel; step: m between the soundings along her way (a spit of land narrower than that could still be missed; 8 m let one through); side: m outside her beam the soundings go on either side; look: s between the soundings ahead while she is towed; ahead: m ahead of her stem they reach at full tow speed; swing: rad off her course beyond which the tug swings her round where she lies before it tows her on
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
// One step of the tow toward (tx, tz): she eases in to the spot, and slows as far off her course as she is turned (well off it,
// beyond TOW.swing, the tug swings her round where she lies). update() tows her by it and plan() sounds her way by it, so the
// way sounded is the way she goes. s: { x, z, h, v }; returns the turn made.
export function towStep(s, tx, tz, dt) {
  const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz), err = wrapPi(Math.atan2(dx, dz) - s.h);
  const want = Math.min(TOW.speed, Math.sqrt(2 * 0.08 * Math.max(0, d - 1))) * clamp(1 - Math.abs(err) / TOW.swing, 0, 1);
  s.v += clamp(want - s.v, -0.15 * dt, 0.15 * dt);
  const turn = clamp(err, -TOW.turn * dt, TOW.turn * dt);
  s.h = wrapPi(s.h + turn); s.x += Math.sin(s.h) * s.v * dt; s.z += Math.cos(s.h) * s.v * dt;
  return turn;
}

/** Can this tier take the tow? (a ship that anchors off) */
export const takesTow = (tier) => !!(TIERS[tier | 0] && TIERS[tier | 0].anchorsOff);

/** Dock heads from docking.js berths: one per dock, { name, x, z (the head), dx, dz (out to sea) }. */
export function dockHeads(berths) {
  const by = new Map();
  for (const B of berths || []) { const id = String(B.id).split(':')[0]; if (!by.has(id)) by.set(id, { name: B.name, x: B.ox + B.ax * B.a1, z: B.oz + B.az * B.a1, dx: B.ax, dz: B.az }); }
  return [...by.values()];
}

/** The tug: a small black hull, a white wheelhouse, a funnel with a red band; and the towline. */
function buildTug() {
  const g = new THREE.Group(); g.name = 'harbour-tug';
  const mat = (c) => makeToonMaterial({ color: c, key: 'tow-' + c });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.0, 13), mat('#1f2326')); hull.position.y = 0.4; g.add(hull);
  const house = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.2, 4.2), mat('#ece6d8')); house.position.set(0, 2.5, 1.6); g.add(house);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 2.6, 10), mat('#b8322a')); funnel.position.set(0, 3.6, -1.6); g.add(funnel);
  for (const m of [hull, house, funnel]) { m.castShadow = true; m.receiveShadow = true; }
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 5), mat('#c9b182')); line.name = 'towline';
  return { g, line };
}

export function createTow({ scene, state, boat, player, world, yard, docking = null, net = null }) {
  const solo = () => !net || (net.mode !== 'host' && net.mode !== 'guest');
  const tierNow = () => (yard && yard.shown ? yard.shown.tier | 0 : 0);
  const aboardShip = () => !(yard && yard.tender) && takesTow(tierNow());
  const draught = () => (TIERS[tierNow()] && TIERS[tierNow()].draught) || 5;
  const groundAt = (x, z) => (world && world.groundAt ? world.groundAt(x, z) : -100);
  const deep = (x, z) => groundAt(x, z) < -(draught() + TOW.keel);
  let job = null, tug = null;   // job: { kind 'in' | 'out', tx, tz, v, phase }

  function nearestHead() {
    const heads = dockHeads(docking && docking.berths ? docking.berths() : []);
    let best = null, bd = Infinity;
    for (const h of heads) { const d = Math.hypot(boat.position.x - h.x, boat.position.z - h.z); if (d < bd) { bd = d; best = h; } }
    return best && bd <= TOW.near ? { ...best, d: bd } : null;
  }
  // the first spot at least `from` out from the head, along its seaward line, where she lies in deep water along her whole
  // length (towed in she lies there heading in, her stem toward the head; towed out, heading out)
  function offHead(h, from, inward) {
    const hd = inward ? Math.atan2(-h.dx, -h.dz) : Math.atan2(h.dx, h.dz), bow = bowOf(), w = halfBeam() + TOW.side;
    for (let a = from; a <= TOW.out + 200; a += 10) {
      const x = h.x + h.dx * a, z = h.z + h.dz * a;
      let fits = deep(x, z); for (let b = TOW.step; b < bow && fits; b += TOW.step) fits = across(x, z, hd, b, w);
      if (fits) fits = across(x, z, hd, bow, w);   // (and at her stem)
      if (fits) return { x, z };
    }
    return null;
  }
  // Her way to the spot, as update() will tow her (towStep: she swings toward it, slowing as she turns), sounded across her
  // beam (TOW.side outside it on either side) at sections every 2 TOW.step m from her origin to her stem, each time her stem
  // or her origin has moved TOW.step m; and at the end along her whole length where she will lie. Her origin is aft (her stem
  // is RIG.bow ahead of it), so in a turn her midbody sweeps water her stem never crossed.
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
  function clearWay(x0, z0, h0, x1, z1) {
    const bow = bowOf(), w = halfBeam() + TOW.side, dt = 0.25, s = { x: x0, z: z0, h: h0, v: 0 };
    let lx = x0, lz = z0, lh = h0;
    for (let k = 0; k < 40000; k++) {   // (about 2.8 hours of towing at most)
      if (Math.hypot(x1 - s.x, z1 - s.z) < 3 && s.v < 0.3) return length(x1, z1, s.h, w) && length(s.x, s.z, s.h, w);   // where she lies at the end
      towStep(s, x1, z1, dt);
      if (Math.hypot(s.x - lx, s.z - lz) >= TOW.step || Math.abs(wrapPi(s.h - lh)) * bow >= TOW.step) {
        lx = s.x; lz = s.z; lh = s.h;
        if (!length(s.x, s.z, s.h, w)) return false;
      }
    }
    return false;   // (never got there)
  }

  function plan() {
    if (!aboardShip()) return { ok: false, text: 'Only a ship too big to row takes the harbour tow.' };
    if (!solo()) return { ok: false, text: 'The harbour tow is for solo games for now.' };
    if (player.mode !== 'helm') return { ok: false, text: 'Call the tow from her helm.' };
    if (boat.moor && boat.moor.on) return { ok: false, text: 'She is made fast. Cast off first.' };
    const h = nearestHead();
    if (!h) return { ok: false, text: `No harbour within reach. The tow works within ${TOW.near} m of a quay or a dock.` };
    const inside = h.d < TOW.inOff + 80, to = offHead(h, inside ? TOW.out : TOW.inOff, !inside);
    if (!to) return { ok: false, text: `No water deep enough for her off the ${h.name}.` };
    if (!clearWay(boat.position.x, boat.position.z, boat.heading, to.x, to.z)) return { ok: false, text: `The water between her and the ${inside ? 'open sea' : 'anchorage'} is too shallow for her ${draught().toFixed(1)} m draught. Sail clear first.` };
    return { ok: true, kind: inside ? 'out' : 'in', tx: to.x, tz: to.z, name: h.name };
  }

  function start(p) {
    job = { kind: p.kind, tx: p.tx, tz: p.tz, v: 0, name: p.name, sound: 0 };
    if (!tug) { tug = buildTug(); }
    scene.add(tug.g); scene.add(tug.line);
    boat.puppet = { x: boat.position.x, z: boat.position.z, h: boat.heading, spd: 0, sheet: boat.sheet, hoist: 0, yawRate: 0, anchor: 0 };
  }
  function stop(anchor) {
    if (!job) return;
    job = null; boat.puppet = null; boat.speed = Math.min(boat.speed, 0.5);
    if (tug) { scene.remove(tug.g); scene.remove(tug.line); }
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

  const _f = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _s = { x: 0, z: 0, h: 0, v: 0 };
  function update(dt) {
    if (!job) return;
    if (!aboardShip() || !solo() || boat.puppet == null) { stop(false); return; }
    const P = boat.puppet, d = Math.hypot(job.tx - P.x, job.tz - P.z);
    if (d < 3 && job.v < 0.3) {
      const { kind, name } = job; stop(kind === 'in');
      say({ text: kind === 'in' ? `The tug lets go. She is at anchor off the ${name}.` : 'The tug casts off. She is in open water: make sail.' });
      return;
    }
    // sounding ahead as she goes (the plan sounded her way, but the tide falls and a save can move her): land or a bank
    // ahead of her stem, as far ahead as she will run in a few seconds, and the tug stops and lets go, her anchor down where
    // she is (the fee is not given back)
    job.sound -= dt;
    if (job.sound <= 0) {
      job.sound = TOW.look;
      const bow = bowOf(), w = halfBeam() + TOW.side;
      let shoal = false;
      const reach = Math.min(TOW.ahead, 2 + job.v * 5);
      for (let a = bow; a <= bow + reach && !shoal; a += TOW.step) if (a < bow + d && !across(P.x, P.z, P.h, a, w)) shoal = true;
      if (shoal) { const { name } = job; stop(true); say({ text: `The tug stops short: the water ahead is too shallow for her. She is at anchor${name ? ` off the ${name}` : ''}.` }); return; }
    }
    _s.x = P.x; _s.z = P.z; _s.h = P.h; _s.v = job.v;
    const turn = towStep(_s, job.tx, job.tz, dt);
    P.x = _s.x; P.z = _s.z; P.h = _s.h; job.v = _s.v;
    P.yawRate = turn / Math.max(dt, 1e-6); P.spd = job.v; P.sheet = boat.sheet; P.hoist = 0;
    // the tug ahead of her bow on its towline
    const bow = bowOf() + ((RIG[tierNow()] && RIG[tierNow()].sprit) || 0);
    _f.set(Math.sin(P.h), 0, Math.cos(P.h));
    tug.g.position.set(P.x + _f.x * (bow + TOW.rope + 6.5), 0, P.z + _f.z * (bow + TOW.rope + 6.5)); tug.g.rotation.y = P.h;
    _a.set(P.x + _f.x * bow, 3, P.z + _f.z * bow); _b.set(P.x + _f.x * (bow + TOW.rope), 1.2, P.z + _f.z * (bow + TOW.rope));
    tug.line.position.copy(_a).lerp(_b, 0.5); tug.line.scale.set(1, _a.distanceTo(_b), 1);
    tug.line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _b.clone().sub(_a).normalize());
  }

  if (state && state.on) state.on('load', () => stop(false));
  return {
    update, call, plan,
    toggle() { if (!aboardShip() || player.mode !== 'helm') return false; say(call()); return true; },
    get on() { return !!job; }, get kind() { return job ? job.kind : null; }, get tug() { return tug ? tug.g : null; },
    hint(K) { if (!aboardShip() || !solo()) return ''; if (job) return `${K('O')} cast off the tow`; return nearestHead() ? `${K('O')} harbour tow (${TOW.fee} coins)` : ''; },
  };
}
