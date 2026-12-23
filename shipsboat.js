// Tidewright: the ship's boat. A ship anchors off and you go ashore in her boat (docs/LINEUP.md: a working ship's boat).
//
// Which boats carry one is data on the boat (ship.js RIG[tier].shipsBoat: the brigantine's, brig.js, the barque's, barque.js, and
// the expedition ketch's tender, ketch.js): which small
// boat it is (a SMALL boat of ship.js, the dinghy), where it sits on her deck and the side it goes over. ship.js draws it
// on its chocks (buildShipsBoat, the mesh 'ship-boat'); a bigger ship (the barque) needs only that field.
//
//   const sb = createShipsBoat({ scene, state, boat, player, ocean, yard, rowing, net });
//     create it with the other E hooks, before cabins.js (which must stay the outermost one).
//   sb.update(dt, t)   once per frame, after yard.update (the boat has moved and been refitted) and before player.update.
//   sb.lower(t) / sb.hoist(t) -> { ok, text }   the same as E at the boat on deck / E alongside the ship (tests).
//   sb.out             true while the boat is in the water.
//   sb.hint(K)         the hint-line's word on it ('' if none): at anchor aboard a ship that carries one, where E lowers it
//                      (K: index.html's key names, so a rebound key reads as bound).
//   sb.cross(kind, R, hyst, t) -> bool   the region loader's canCross (index.html asks it first): false while the boat is
//                      out, and the boat (or the swimmer) is put back on this side of R's ring and told why (Phase 14).
//
// How it works. Lowered (at anchor, on deck by the boat, E): the ship stays where she lies as a model of her own at her
// anchor (drawn as traders.js draws a ship, with ocean.hulls for the water round her), and the player's boat becomes the
// ship's boat (shipyard.js useTender): it is the dinghy in the water alongside, oars out (rowing.js), sailed and rowed as
// the dinghy is. Come back alongside, slow, and E hoists it: the boat is the ship again, at her anchor, and the boat on
// its chocks. The saved game keeps both: state.g.shipsBoat { out, x, z, h, tier, region, origin } is where the ship lies (local to the origin, in that region; shipsboat-rules.js), and the
// player's boat (index.html writeWorld) is where the boat is. Co-op: solo games only for now (it says so).
// The ship's boat stays in the region where the ship lies (Phase 14): rowed or sailed out to a region's ring she is turned back
// there with a line, as a guest heading out alone is (index.html fleetTurnBack). Her record counts only in its own region, so
// leaving with it would make the dinghy the ship (update: no record here, no tender) and a second lowering would write over
// the ship's place; and the ship cannot be brought along without a crew aboard her. While a record is out anywhere, the boat
// will not go over the side again.
//
// A boat in davits (ship.js buildShipsBoat, mesh.userData.hang) is seen to go down and up on her falls: lowered, the dinghy
// (your boat now) starts at the davit heads and settles to the water under them, the anchored ship's falls paying out after
// it and then hauled up; hoisted, her boat on your own ship's model rises from the water to the heads (gripes on again at
// the top). Both take SHIPS_BOAT.falls seconds; the switch itself is at once, as before.
import { constrain, deckY } from './crew.js';   // where you may stand on her deck
import { railAt } from './pothaul.js';
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import * as THREE from 'three';
import * as SHIP from './ship.js';
import { SHARED } from './shared.js';
import { HULL } from './ocean.js';   // (the sea's cut for the hull: off while the boat hangs on her falls above it)
import { hintKey } from './controls-settings.js';
import { onShift, shiftXZ, ORIGIN, SHIFT_STEP } from './origin.js';
import { worldId } from './region.js';
import { stamp, isHere, adopt } from './shipsboat-rules.js';   // Phase 11: the moving origin (places here are local metres)   // the player's chosen keys (or the controller's buttons) in what the boat says

/** What the player hears when the ship's boat reaches the ring of the ship's region (Phase 14). */
export const TURN_BACK = 'The ship\'s boat stays near her ship. Hoist it aboard her before you sail out of these waters.';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, f) => a + (b - a) * f;
const sstep = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const GLASS_OFF = new THREE.Color(SHIP.C.glassOff), GLASS_ON = new THREE.Color(SHIP.C.glassOn);

export const SHIPS_BOAT = {
  gap: 0.9,        // m: between her side and the boat's when it is lowered
  reach: 4.5,      // m: how far off her side the boat may lie to hoist it
  slow: 1.2,       // m/s: the most way the boat may carry to hoist it
  near: 2.6,       // m: how close to the boat on deck you stand to lower it (E)
  fend: 0.5,       // m: the boat is kept this far off her side (it cannot sail into her)
  falls: 4.0,      // s: a boat in davits (the barque's) goes down or up on her falls this long
  swing: 4.2,      // s: a boat on chocks (the ketch's, the brigantine's) comes up over the rail on a tackle this long, and more from far along her side
  side: 1.0, over: 0.42, step: 1.55,   // m: her middle off the ship's rail while she goes up, her keel's way over it, and where you step out (from the ship's middle)
  haul: 1.5,       // s: and the falls are hauled up again after she is in the water
};

/** The ship's boat of a boat tier, or null: { small, tier (the small boat's tier), z, clear, side }. */
export function shipsBoatOf(tier) {
  const G = SHIP.RIG[tier | 0], q = G && G.shipsBoat;
  if (!q) return null;
  return { ...q, tier: SHIP.RIG.findIndex((g) => g.small === q.small) };
}

export function createShipsBoat({ scene, state, boat, player, ocean, yard, rowing = null, net = null }) {
  const say = (text, t) => { if (player && player.say) player.say(text, t); else if (state) state.emit('message', text); };
  const solo = () => !net || (net.mode !== 'host' && net.mode !== 'guest');
  const LOOK = ocean.look;
  let ship = null;          // the anchored ship while the boat is out: { root, model, hull, st, rec, prof, chain }
  const _e = new THREE.Euler(0, 0, 0, 'YXZ');
  const anchorLamp = SHARED.anchorLamp || (SHARED.anchorLamp = { pos: new THREE.Vector3(), k: 0 });   // her lantern, for sky.js's light pool and halo

  // The record counts only in the region it was left in (and it is brought into the current origin's frame, adopt); one left in
  // another region stays in the save, untouched, and is here again when the player returns.
  const rec = () => {
    const r = state.g && state.g.shipsBoat;
    if (!isHere(r, worldId())) return null;
    if (r.region !== worldId() || !r.origin || r.origin.ix !== Math.round(ORIGIN.x / SHIFT_STEP) || r.origin.iz !== Math.round(ORIGIN.z / SHIFT_STEP)) { r.region = worldId(); adopt(r, ORIGIN.x, ORIGIN.z); }
    return r;
  };
  // The origin moved (origin.js, Phase 11): the ship at her anchor (her record is where she lies, in local metres like the
  // player's boat; the save keeps the origin beside it), her model and her lantern's place.
  const offShift = onShift((dx, dz) => {
    rec();   // (the origin has moved: rec() brings the record into the new frame, x and z less the step, origin marked)
    if (ship) { shiftXZ(dx, dz, ship.root.position, anchorLamp.pos); ship.root.updateMatrixWorld(true); }
  }, 'shipsboat');
  const tenderRec = (q) => ({ tier: q.tier, up: {}, look: {}, name: '' });

  // ── the ship at anchor (a model of her own, as traders.js draws a ship near by) ──
  function buildShip(r) {
    const roller = { ...SHIP.ROLLER }, wet = SHIP.makeHullWet(), model = SHIP.buildBoatModel(LOOK, { wet });
    let bow = null;
    try { SHIP.refitBoatModel(model, LOOK, yard.ownSpec ? yard.ownSpec() : { tier: r.tier, up: {}, look: {} }); bow = { ...SHIP.ROLLER }; }
    finally { Object.assign(SHIP.ROLLER, roller); }
    const root = model.root; root.name = 'ships-boat-ship'; root.rotation.order = 'YXZ';
    root.traverse((o) => { if (o.isMesh) o.castShadow = o === model.hull; });
    model.captain.visible = false;   // nobody at her helm: you are in the boat
    model.burgee.visible = false; model.tellMain.visible = model.tellJibP.visible = model.tellJibS.visible = false;
    if (model.shipsBoat) model.shipsBoat.visible = false;   // the boat is in the water
    setFalls(model, 0);   // (a boat in davits: her falls hauled up to the davit heads)
    const sq = model.extra && model.extra.square; if (sq) for (const s of sq.masts || [sq]) if (s.set) s.set.fill(0);   // her square sails furled on their yards (at anchor; a ship of several square masts: each)
    // her anchor cable from the bow roller down into the water ahead of her
    const a = new THREE.Vector3(bow.x, bow.y, bow.z), b = new THREE.Vector3(bow.x, -4, bow.z + 4.5), len = a.distanceTo(b);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 5, 1), new THREE.MeshLambertMaterial({ color: '#3a3532' }));
    chain.position.copy(a).add(b).multiplyScalar(0.5); chain.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    chain.name = 'ships-boat-cable'; root.add(chain);
    scene.add(root);
    const hull = ocean.hulls ? ocean.hulls.add({ object: root, tier: r.tier, wake: false, wet }) : null;
    if (hull) hull.solid = false;   // (this file fends the boat off her and lets it lie alongside: hullcontact.js leaves her be)
    const P = new Float32Array(SHIP.HULL_MASK_N * 4), pr = SHIP.hullMaskProfile(r.tier, P);
    const prof = { z0: pr.z0, z1: pr.z1, beam: (z) => { const u = clamp((z - pr.z0) / (pr.z1 - pr.z0), 0, 1) * (SHIP.HULL_MASK_N - 1), i = Math.min(SHIP.HULL_MASK_N - 2, Math.floor(u)), f = u - i; return P[i * 4] * (1 - f) + P[(i + 1) * 4] * f; } };
    const st = { hoist: 0, awa: 0, aws: 6, far: false, fine: false, ropeMin: 0, sheet: 0.5, luff: 0, quality: 1, reef: 0, reefF: 0, side: 0, boom: 0, fillM: 0, fillJ: 0, jib: 0 };
    ship = { root, model, hull, st, rec: r, prof, chain, wet, drawn: false };
    poseShip(0);
  }
  function dropShip() {
    if (!ship) return;
    anchorLamp.k = 0;
    if (ship.hull) ship.hull.remove();
    scene.remove(ship.root);
    ship.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    ship.chain.material.dispose();
    ship = null;
  }
  function poseShip(t, dt = 0) {
    const r = ship.rec, P = ship.prof, fx = Math.sin(r.h), fz = Math.cos(r.h), lx = fz, lz = -fx;
    const cz = (P.z0 + P.z1) / 2, hl = (P.z1 - P.z0) * 0.35, cx = r.x + fx * cz, czw = r.z + fz * cz, bw = P.beam(cz) * 0.7;
    let y = 0, pitch = 0, roll = 0;
    if (ocean.heightAt) {
      const hb = (ocean.feelAt ?? ocean.heightAt)(cx + fx * hl, czw + fz * hl, t, ship.root), hs = (ocean.feelAt ?? ocean.heightAt)(cx - fx * hl, czw - fz * hl, t, ship.root);
      const hp = (ocean.feelAt ?? ocean.heightAt)(cx + lx * bw, czw + lz * bw, t, ship.root), hq = (ocean.feelAt ?? ocean.heightAt)(cx - lx * bw, czw - lz * bw, t, ship.root);
      y = (hb + hs + hp + hq) / 4; pitch = -Math.atan2(hb - hs, 2 * hl) * 0.8; roll = Math.atan2(hp - hq, 2 * bw) * 0.6;
    }
    _e.set(pitch, r.h, roll, 'YXZ'); ship.root.quaternion.setFromEuler(_e);
    ship.root.position.set(r.x, y + cz * Math.sin(pitch), r.z);
    if (ship.hull) { ship.hull.on = true; ship.hull.speed = 0; ship.hull.heel = roll; }
    // her furled sails and flags (drawExtraRig draws the gaff and the square sails; hoist 0: furled)
    const M = ship.model;
    if (!ship.drawn || dt > 0) {
      M.bundles.begin(false, false);
      SHIP.drawExtraRig(M, ship.st, null, null, clamp(dt, 0, 0.05), t, LOOK.sailGlow ? LOOK.sailGlow.value : 0.6, null);
      ship.drawn = true;
    }
    // her anchor light: lit at dusk as your own boat's lantern is (sky.js lights that glass; her side lights and portholes
    // follow it, as ocean.js does for your boat), or by the night itself when your boat has no lantern glass to follow
    const g = boat.lantern && boat.lantern.glass, lampL = g ? clamp((g.color.r - GLASS_OFF.r) / (GLASS_ON.r - GLASS_OFF.r), 0, 1) : sstep(0.3, 0.6, SHARED.night.value);
    M.lanternMat.color.copy(GLASS_OFF).lerp(GLASS_ON, lampL); M.navMat.color.setScalar(0.22 + 0.78 * lampL);
    ship.lamp = lampL;
    if (M.lantern) { M.lantern.getWorldPosition(anchorLamp.pos); anchorLamp.k = lampL; } else anchorLamp.k = 0;   // sky.js: her halo and light pool
    const wd = ocean.wind ? ocean.wind.dir : 0, yaw = wd + Math.PI - r.h;
    M.pennant.rotation.y = yaw; SHIP.shapeStreamer(M.pennant, t, 0.6);
    M.ensign.rotation.y = yaw; SHIP.shapeStreamer(M.ensign, t + 1.3, 0.6);
  }

  // ── where things are ──
  const shipLocal = (x, z, r, out) => {   // world (x, z) in the anchored ship's frame: out.x to port, out.z forward
    const dx = x - r.x, dz = z - r.z, c = Math.cos(r.h), s = Math.sin(r.h);
    out.x = dx * c - dz * s; out.z = dx * s + dz * c; return out;
  };
  const _l = { x: 0, z: 0 };
  // the boat's middle (its frame's origin is forward: the dinghy runs z -3.3 to 0.2)
  const boatMid = () => { const q = rec() && shipsBoatOf(rec().tier), G = SHIP.RIG[(q && q.tier) | 0], zc = G && G.lines ? (G.lines.stern + G.lines.bow) / 2 : -1.55;
    return { x: boat.position.x + Math.sin(boat.heading) * zc, z: boat.position.z + Math.cos(boat.heading) * zc, zc }; };
  /** How far the boat lies off the ship's side (m, negative: under her hull), and its place in her frame. */
  function offSide() {
    const r = rec(); if (!r || !ship) return null;
    const m = boatMid(), L = shipLocal(m.x, m.z, r, _l), P = ship.prof;
    const zc = clamp(L.z, P.z0, P.z1), half = P.beam(zc);
    const ends = Math.max(0, P.z0 - L.z, L.z - P.z1);
    return { d: ends > 0 ? Math.hypot(ends, Math.max(0, Math.abs(L.x) - half)) : Math.abs(L.x) - half, x: L.x, z: L.z, half, m };
  }
  // On deck by the boat: in the ship's frame, within SHIPS_BOAT.near of its chocks (q.stand: where you stand by a boat in
  // davits at her side, x).
  function byTheBoat() {
    const q = shipsBoatOf(yard.record.tier); if (!q || player.mode !== 'crew') return false;
    const r = { x: boat.position.x, z: boat.position.z, h: boat.heading }, L = shipLocal(player.position.x, player.position.z, r, _l);
    return Math.abs(L.x - (q.stand || 0) * (q.side || 1)) < 2.2 && Math.abs(L.z - q.z) < SHIPS_BOAT.near;
  }

  // ── on the falls (a boat in davits) ──
  let anim = null;   // { k: 'down' | 'haul' | 'up', u, ... }
  // Phase 14: a boat lowered from davits keeps its oars stowed inside it while it hangs; they ship once it is in the water
  // (otherwise they dangle below the hull). `oarsDue` is true from E until then; hoisting, a load or a new game clears it.
  let oarsDue = false, afterOars = '';   // (afterOars: what lower() said, said again when the oars are out, or the oars' own line takes its place)
  const shipOars = (t = 0) => { if (!oarsDue) return; oarsDue = false; if (rowing && !rowing.out && rec()) { rowing.toggle(t); if (afterOars) say(afterOars, t); } };
  const ease = (u) => sstep(0, 1, u);
  const hangOf = (model) => (model && model.shipsBoat && model.shipsBoat.userData.hang) || null;
  function setFalls(model, extra) {   // the falls from the davit heads to the slings, extra m longer than stowed
    const h = hangOf(model), f = model && model.shipsBoatFalls; if (!h || !f) return;
    f.scale.y = h.fall0 + Math.max(0, extra);
  }
  function stepAnim(dt) {
    if (!anim) return;
    anim.u = Math.min(1, anim.u + dt / (anim.dur || (anim.k === 'haul' ? SHIPS_BOAT.haul : SHIPS_BOAT.falls)));
    const e = ease(anim.u);
    if (anim.k === 'down' || anim.k === 'haul') {
      if (!ship || ship.rec !== anim.rec) { anim = null; if (player.mode === 'helm') shipOars(player._t); return; }
      const D = anim.drop;
      if (anim.k === 'down') {   // the dinghy (your boat) held under the davits, coming down to the water
        boat.position.x = anim.x; boat.position.z = anim.z; boat.heading = anim.h; boat.speed = 0;
        boat.position.y += D * (1 - e);
        if (D * (1 - e) > 0.25) HULL.uHullZ.value.z = 0;   // clear of the water: no hole in the sea under her
        setFalls(ship.model, D * e);
      } else setFalls(ship.model, D * (1 - e));
      if (anim.k === 'down' && anim.u >= 1 && player.mode === 'helm') shipOars(player._t);   // it is in the water: the oars go out
      if (anim.u >= 1) anim = anim.k === 'down' ? { ...anim, k: 'haul', u: 0 } : null;
    } else if (anim.k === 'swing') swing();
    else {   // up: her boat on your own ship's model, from the water to the davit heads
      const M = boat.debug && boat.debug.model, sb = M && M.shipsBoat;
      const done = (b) => { b.position.y = 0; const g = b.getObjectByName('ship-boat-gripes'); if (g) g.visible = true; };
      if (!sb || sb !== anim.sb || rec()) { done(anim.sb); anim = null; return; }
      sb.position.y = -anim.drop * (1 - e); setFalls(M, anim.drop * (1 - e));
      if (anim.u >= 1) { done(sb); anim = null; }
    }
  }
  // A ship without davits: her boat comes up on a tackle from the mast, along her side to abreast of its chocks, up clear of the rail, in over
  // it and down on the chocks. The whole way is in the ship's frame. (It used to be on its chocks in one frame, with you left in the sea.)
  function swing() {
    const A = anim, M = boat.debug && boat.debug.model, sb = A.sb;
    if (!M || M.shipsBoat !== sb || rec()) { endSwing(); return; }
    const u = A.u, e1 = sstep(0, 0.34, u), eu = sstep(0.06, 0.52, u), e2 = sstep(0.46, 0.84, u), e3 = sstep(0.8, 1, u), at = A.at;
    const x = lerp(lerp(A.x0, A.x1, e1), at[0], e2), z = lerp(A.z0, at[2], e1), y = lerp(lerp(A.y0, A.top, eu), at[1], e3), a = A.a0 * (1 - e1), c = Math.cos(a), s = Math.sin(a);
    sb.rotation.y = a; sb.position.set(x - (c * at[0] + s * at[2]), y - at[1], z - (c * at[2] - s * at[0]));   // (her mesh is made where she sits: turned about her own origin)
    const R = A.rope; if (R) { const hook = _p.set(x, y + 2.1, z + A.zc); rope(R.children[0], A.head, hook); for (let i = 1; i < 3; i++) { const d = (i === 1 ? 1.25 : -1.25); rope(R.children[i], hook, _q.set(x + s * d, y + 0.62, z + A.zc + c * d)); } }
    if (u >= 1) endSwing();
  }
  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _d = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const rope = (m, a, b) => { m.position.copy(a).add(b).multiplyScalar(0.5); _d.copy(b).sub(a); m.scale.y = _d.length(); m.quaternion.setFromUnitVectors(UP, _d.normalize()); };
  function endSwing() { const A = anim; anim = null; if (!A) return; A.sb.position.set(0, 0, 0); A.sb.rotation.y = 0; A.sb.geometry.setDrawRange(0, Infinity); if (A.rope) { A.rope.removeFromParent(); A.rope.children[0].geometry.dispose(); A.rope.children[0].material.dispose(); A.rope.children[3]?.geometry.dispose(); } }

  /** Can the boat go over the side now? { ok, text } (text: what stops it). */
  function canLower() {
    const q = shipsBoatOf(yard.record.tier);
    if (!q) return { ok: false, text: 'She carries no ship\'s boat.' };
    if (rec() || yard.tender || (state.g && state.g.shipsBoat && state.g.shipsBoat.out)) return { ok: false, text: 'The ship\'s boat is already in the water.' };   // (out in another region too: never two)
    if (!solo()) return { ok: false, text: 'The ship\'s boat is for solo games for now.' };
    if (yard.shown !== yard.record) return { ok: false, text: 'She carries no ship\'s boat.' };
    if (player.mode !== 'helm' && player.mode !== 'crew') return { ok: false, text: 'Go aboard her first.' };
    if (boat.anchorState !== 'set') return { ok: false, text: `Anchor first (${hintKey('X')}): the boat goes over the side at anchor.` };
    return { ok: true, text: '' };
  }
  function canHoist() {
    const r = rec(); if (!r) return { ok: false, text: 'The ship\'s boat is aboard.' };
    if (player.mode !== 'helm') return { ok: false, text: 'Get into the boat first.' };
    const o = offSide(); if (!o) return { ok: false, text: 'The ship is not here.' };
    if (o.d > SHIPS_BOAT.reach) return { ok: false, text: 'Bring the boat alongside the ship first.' };
    if (Math.abs(boat.speed) > SHIPS_BOAT.slow) return { ok: false, text: 'Too fast to hook on. Slow down alongside first.' };
    return { ok: true, text: '' };
  }

  function lower(t = 0) {
    const c = canLower(); if (!c.ok) { say(c.text, t); return c; }
    const from = player.mode === 'crew' && player.position ? { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.facing } : null;
    const q = shipsBoatOf(yard.record.tier), r = { out: 1, x: boat.position.x, z: boat.position.z, h: boat.heading, tier: yard.record.tier }, anc = boat.anchorPoint; if (anc && Number.isFinite(anc.x)) r.a = [+(anc.x - r.x).toFixed(2), +(anc.z - r.z).toFixed(2)];   // where her anchor lies, from her
    stamp(r, worldId(), ORIGIN.x, ORIGIN.z);   // (the real region and origin, as writeWorld saves them)
    state.g.shipsBoat = r;
    buildShip(r);
    boat.restoreRig({ anchor: 0 });   // (the anchor stays down under the ship: her model carries the cable; the boat has its own)
    yard.useTender(tenderRec(q));
    // the boat alongside, on her side (q.side: +1 port), level with where it sat on deck
    const fx = Math.sin(r.h), fz = Math.cos(r.h), lx = fz, lz = -fx, G = SHIP.RIG[q.tier], zc = (G.lines.stern + G.lines.bow) / 2;
    const hang = hangOf(ship.model);   // in davits: right under them; else a little off her side
    const off = hang ? hang.x : (q.side || 1) * (ship.prof.beam(q.z) + SHIPS_BOAT.gap + Math.max(...G.lines.B));
    boat.position.x = r.x + fx * (q.z - zc) + lx * off; boat.position.z = r.z + fz * (q.z - zc) + lz * off;
    boat.heading = r.h; boat.speed = 0;
    anim = hang ? { k: 'down', u: 0, rec: r, drop: hang.drop, x: boat.position.x, z: boat.position.z, h: boat.heading } : null;
    if (hang) { boat.position.y += hang.drop; setFalls(ship.model, 0); }
    if (boat.debug && boat.debug.st) { boat.debug.st.yawRate = 0; boat.debug.st.hoist = 0; }
    if (player.changeBoat && from) player.changeBoat(from, from.yaw); else player.setMode('helm');   // over the rail and down into it
    oarsDue = false;
    if (rowing && !rowing.out) { if (hang || player.mode !== 'helm') oarsDue = true; else rowing.toggle(t); }   // (in davits: the oars wait until it is in the water)
    const fw = hintKey('W'), bk = hintKey('S'), oars = fw === bk ? fw : `${fw} and ${bk}`;   // (one stick on a controller)
    const text = `The ship's boat is in the water alongside, oars out. Row ashore with ${oars}; bring it back alongside her and press ${hintKey('E')} to hoist it.`;
    say(text, t); afterOars = text;
    state.emit && state.emit('shipsboat', true);
    return { ok: true, text };
  }
  const _l3 = new THREE.Vector3();
  function hoist(t = 0) {
    const c = canHoist(); if (!c.ok) { say(c.text, t); return c; }
    const r = rec(), o = offSide(), G0 = boat.group, seat = player.position ? G0.worldToLocal(_l3.set(player.position.x, player.position.y, player.position.z)).clone() : null, org = { x: boat.position.x, y: boat.position.y, z: boat.position.z, h: boat.heading }, from = player.position ? { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.facing } : null; oarsDue = false;
    if (rowing && rowing.out) rowing.toggle(t);
    if (rowing && rowing.reset) rowing.reset();   // (at once: the boat's oars are lifted in with it, or the ship's own sweeps swing out and in)
    yard.useTender(null);
    boat.position.x = r.x; boat.position.z = r.z; boat.heading = r.h; boat.speed = 0;
    if (boat.debug && boat.debug.st) { boat.debug.st.yawRate = 0; boat.debug.st.hoist = 0; }
    boat.restoreRig({ anchor: 1 }); if (Array.isArray(r.a) && boat.anchorPoint && Math.hypot(r.a[0], r.a[1]) < 90) { boat.anchorPoint.x = r.x + r.a[0]; boat.anchorPoint.z = r.z + r.a[1]; }   // (the anchor where it was, or she fell back on a fresh one with the boat in the air)
    dropShip();
    state.g.shipsBoat = { out: 0 };
    { const M = boat.debug && boat.debug.model, h = hangOf(M);   // in davits: she comes up on her falls
      if (anim && anim.k === 'swing') endSwing(); else if (anim && anim.sb) { anim.sb.position.y = 0; }
      anim = h ? { k: 'up', u: 0, sb: M.shipsBoat, drop: h.drop } : null;
      if (h) { M.shipsBoat.position.y = -h.drop; setFalls(M, h.drop); const g = M.shipsBoat.getObjectByName('ship-boat-gripes'); if (g) g.visible = false; } }
    // you sit in it all the way up, and step out on to her deck beside it
    { const M = boat.debug && boat.debug.model, sb = M && M.shipsBoat, at = sb && sb.userData.at, q = shipsBoatOf(yard.record.tier), sx = Math.sign(o.x) || 1;
      if (sb && at && !hangOf(M)) {
        const L = shipLocal(org.x, org.z, r, { x: 0, z: 0 }), D = SHIP.RIG[q.tier].lines, zc = (D.stern + D.bow) / 2, rail = boat.deck && boat.deck.rail ? railAt(boat.deck.rail, q.z) : { x: 2, y: at[1] };
        const m = (SHIP.RIG[yard.record.tier].masts || []).reduce((p, k) => (!p || Math.abs(k.z - q.z) < Math.abs(p.z - q.z) ? k : p), null), a0 = Math.atan2(Math.sin(org.h - r.h), Math.cos(org.h - r.h));
        const g = new THREE.CylinderGeometry(0.014, 0.014, 1, 4), w = new THREE.MeshLambertMaterial({ color: '#b9a984' }), ropes = new THREE.Group(); ropes.name = 'ship-boat-tackle'; for (let i = 0; i < 3; i++) ropes.add(new THREE.Mesh(g, w)); sb.parent.add(ropes);
        const K = sb.userData.chocks; if (K) {   // the chocks stay on deck while she is in the air: their few vertices, drawn apart
          const cg = new THREE.BufferGeometry(); for (const n in sb.geometry.attributes) { const A = sb.geometry.attributes[n], k = A.itemSize; cg.setAttribute(n, new THREE.BufferAttribute(A.array.slice(K[0] * k, (K[0] + K[1]) * k), k, A.normalized)); }
          sb.geometry.setDrawRange(0, K[0]); const c = new THREE.Mesh(cg, sb.material); c.receiveShadow = true; ropes.add(c); }
        anim = { k: 'swing', u: 0, sb, at, zc, a0, x0: L.x, y0: org.y - boat.position.y, z0: L.z, x1: sx * (rail.x + SHIPS_BOAT.side), top: Math.max(rail.y + SHIPS_BOAT.over, at[1] + 0.25), rope: ropes,
          head: new THREE.Vector3(0, m ? m.y + (m.hounds || m.h || 7) * 0.9 : at[1] + 8, m ? m.z : q.z), dur: SHIPS_BOAT.swing + Math.max(0, Math.abs(L.z - at[2]) - 3) / 4 };
        swing();
      }
      const C = boat.deck && constrain({ x: sx * (hangOf(M) ? Math.abs(q.stand || 1.4) : SHIPS_BOAT.step), z: q.z }), to = C && { x: C.x, y: deckY(C.z, C.x), z: C.z };
      if (from && seat && at && to && player.rideUp && anim) {
        const A = anim, f = new THREE.Vector3();
        player.rideUp((out) => { sb.updateWorldMatrix(true, false); sb.localToWorld(f.set(seat.x + at[0], seat.y + at[1], seat.z + at[2])); out.x = f.x; out.y = f.y; out.z = f.z; out.yaw = boat.heading + sb.rotation.y; return anim === A; }, to);
      } else player.setMode('helm'); }
    const text = 'The ship\'s boat is hoisted aboard and lashed on its chocks. She is still at anchor.';
    say(text, t);
    state.emit && state.emit('shipsboat', false);
    return { ok: true, text };
  }

  // ── E and the prompt (chained like traders.js and nightfish.js; cabins.js wraps this) ──
  const P_LOWER = 'E lower the ship\'s boat', P_HOIST = 'E hoist the ship\'s boat aboard';
  if (player) {
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const mineI = (t) => {
      if (player.prompt === P_LOWER) { lower(t); return true; }
      if (player.prompt === P_HOIST) { hoist(t); return true; }
      return otherI ? otherI(t) : false;
    };
    const mineN = () => {
      if (otherN) otherN();
      if (!isPlainPrompt(player.prompt, 'E set a pot over the side')) return;   // (a pot can be set from anywhere on deck, the boat only from beside it: there the boat comes first)
      if (rec()) { if (player.mode === 'helm' && canHoist().ok) player.prompt = P_HOIST; }
      else if (player.prompt !== 'E step ashore' && byTheBoat() && canLower().ok) player.prompt = P_LOWER;   // (with a landing in reach E steps ashore)
    };
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => mineI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => mineN, set: (f) => { otherN = f; } });
  }

  /** The hint-line's mention: at anchor, aboard, and the boat could go over the side, say where E does it (the prompt
   *  itself takes over once you stand by the boat). '' otherwise. */
  function hint(K = (k) => k) {
    if (rec() || player.prompt === P_LOWER || !canLower().ok) return '';
    return player.mode === 'helm' ? `the ship's boat: leave the helm, then ${K('E')} by it on deck lowers it`
      : `${K('E')} by the boat on deck lowers the ship's boat`;
  }

  // ── the region's ring: the ship's boat does not leave the ship's region (the loader's canCross, through index.html) ──
  let backAt = -99;
  function cross(kind, R, hyst = 0, t = 0) {
    if (!rec()) return true;
    const aboard = player.mode === 'helm' || player.mode === 'crew', P = aboard ? boat.position : player.position;
    if (R && R.at && R.ring) {   // back to this side of the ring, 40 m in from where the loader turns (leave) or 40 m out (arrive)
      const cx = R.at.x - ORIGIN.x, cz = R.at.z - ORIGIN.z, dx = P.x - cx, dz = P.z - cz, d = Math.hypot(dx, dz) || 1;
      const k = (kind === 'arrive' ? R.ring + 40 : R.ring + hyst - 40) / d;
      if (kind === 'arrive' ? k > 1 : k < 1) { P.x = cx + dx * k; P.z = cz + dz * k; }
      if (aboard) boat.speed = 0; else if (player.velocity) { player.velocity.x = 0; player.velocity.z = 0; }
    }
    if (TURN_BACK && (t - backAt > 4 || t < backAt)) { backAt = t; say(TURN_BACK, t); }
    return false;
  }

  // ── every frame: follow the saved game (a load, a new game), pose the ship, keep the boat off her side ──
  function update(dt, t) {
    const r = rec(); if (!r) oarsDue = false;
    if (net && net.mode === 'guest') { if (ship) dropShip(); return; }
    if (r && !shipsBoatOf(r.tier)) { state.g.shipsBoat = { out: 0 }; return; }
    if (r && (!ship || ship.rec !== r)) { if (ship) dropShip(); buildShip(r); }
    if (!r && ship) dropShip();
    if (r && !yard.tender) yard.useTender(tenderRec(shipsBoatOf(r.tier)));
    if (!r && yard.tender) yard.useTender(null);
    stepAnim(dt);
    if (oarsDue && !anim && player.mode === 'helm') shipOars(t);   // (down in the boat: the oars go out)
    if (!ship) return;
    poseShip(t, dt);
    // fend off: the boat cannot sail or row into her (her hull is a model, not a boat the sea knows)
    const o = offSide();
    if (o && o.d < SHIPS_BOAT.fend && o.z > ship.prof.z0 - 1 && o.z < ship.prof.z1 + 1) {
      const sx = o.x >= 0 ? 1 : -1, push = SHIPS_BOAT.fend - o.d, c = Math.cos(r.h), s = Math.sin(r.h);
      boat.position.x += sx * push * c; boat.position.z += -sx * push * s;
      boat.speed *= 0.6;
    }
  }

  return {
    offShift,
    update, lower, hoist, canLower, canHoist, hint, cross,
    get out() { return !!rec(); },
    get ship() { return ship ? ship.root : null; },
    offSide,
    debug: { get ship() { return ship; }, byTheBoat, get anim() { return anim; } },
  };
}
