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

export const TOW = { ...BARQUE.tow, rope: 28, turn: 0.06, keel: 1.5 };   // rope: m of towline; turn: rad/s she is turned at most; keel: m of water under her keel
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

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
  // the first deep spot at least `from` out from the head, along its seaward line
  function offHead(h, from) { for (let a = from; a <= TOW.out + 200; a += 10) { const x = h.x + h.dx * a, z = h.z + h.dz * a; if (deep(x, z)) return { x, z }; } return null; }
  function clearLine(x0, z0, x1, z1) { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 8); for (let i = 1; i <= n; i++) if (!deep(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)) return false; return true; }

  function plan() {
    if (!aboardShip()) return { ok: false, text: 'Only a ship too big to row takes the harbour tow.' };
    if (!solo()) return { ok: false, text: 'The harbour tow is for solo games for now.' };
    if (player.mode !== 'helm') return { ok: false, text: 'Call the tow from her helm.' };
    if (boat.moor && boat.moor.on) return { ok: false, text: 'She is made fast. Cast off first.' };
    const h = nearestHead();
    if (!h) return { ok: false, text: `No harbour within reach. The tow works within ${TOW.near} m of a quay or a dock.` };
    const inside = h.d < TOW.inOff + 80, to = offHead(h, inside ? TOW.out : TOW.inOff);
    if (!to) return { ok: false, text: `No water deep enough for her off the ${h.name}.` };
    if (!clearLine(boat.position.x, boat.position.z, to.x, to.z)) return { ok: false, text: `The water between her and the ${inside ? 'open sea' : 'anchorage'} is too shallow for her ${draught().toFixed(1)} m draught. Sail clear first.` };
    return { ok: true, kind: inside ? 'out' : 'in', tx: to.x, tz: to.z, name: h.name };
  }

  function start(p) {
    job = { kind: p.kind, tx: p.tx, tz: p.tz, v: 0, name: p.name };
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

  const _f = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
  function update(dt) {
    if (!job) return;
    if (!aboardShip() || !solo() || boat.puppet == null) { stop(false); return; }
    const P = boat.puppet, dx = job.tx - P.x, dz = job.tz - P.z, d = Math.hypot(dx, dz);
    if (d < 3 && job.v < 0.3) {
      const { kind, name } = job; stop(kind === 'in');
      say({ text: kind === 'in' ? `The tug lets go. She is at anchor off the ${name}.` : 'The tug casts off. She is in open water: make sail.' });
      return;
    }
    const want = Math.min(TOW.speed, Math.sqrt(2 * 0.08 * Math.max(0, d - 1)));   // ease in to the spot
    job.v += clamp(want - job.v, -0.15 * dt, 0.15 * dt);
    const turn = clamp(wrapPi(Math.atan2(dx, dz) - P.h), -TOW.turn * dt, TOW.turn * dt);
    P.h = wrapPi(P.h + turn); P.yawRate = turn / Math.max(dt, 1e-6); P.spd = job.v;
    P.x += Math.sin(P.h) * job.v * dt; P.z += Math.cos(P.h) * job.v * dt; P.sheet = boat.sheet; P.hoist = 0;
    // the tug ahead of her bow on its towline
    const bow = ((RIG[tierNow()] && RIG[tierNow()].bow) || 50) + ((RIG[tierNow()] && RIG[tierNow()].sprit) || 0);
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
