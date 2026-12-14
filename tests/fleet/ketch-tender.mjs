// The expedition ketch's tender (ketch.js rig.shipsBoat; ship.js buildShipsBoat, shipsboat.js), headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/ketch-tender.mjs
// Her tender was a drawn shape only; now it is the ship's boat the brigantine and the barque carry: the dinghy right way up
// on two chocks on her foredeck, its stern just forward of the mainmast's fife rail, its bow over the windlass. The same flow
// as theirs: at anchor E by it lowers it over her port side (the player's boat becomes the dinghy through the shipyard's
// tender, oars out), the ketch stays at her anchor as a model of her own with the tender gone from its chocks; it cannot be
// rowed into her side; it is hoisted only alongside and slow, and then the boat is the ketch again where she lay, at anchor.
// A saved game with it out comes back with it out, an old save (no shipsBoat) and a new game have it aboard. What it says
// names the player's chosen keys (controls-settings.js). Her lab counts from the tender within 300 m of her, not beyond.
// Every gap on deck is measured (the triangles of the tender against the mast, fife rail, forehatch and windlass); the
// clash check over the points of sail is tests/ship/big-clip-node.mjs 9 (node) and tests/ship/clip.mjs 9 (browser).
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const SHIP = await import('../../ship.js');
const { RIG, refitBoatModel } = SHIP;
const { tierOf, applyTune, TIERS } = await import('../../shipyard.js');
const { createShipsBoat, shipsBoatOf, SHIPS_BOAT } = await import('../../shipsboat.js');
const { createRowing } = await import('../../rowing.js');
const { KETCH, tenderNear } = await import('../../ketch.js');
const { bindings } = await import('../../controls-settings.js');
const B = tierOf('ketch'), DINGHY = tierOf('dinghy'), G = RIG[B];
let fails = 0;
const check = (ok, text, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${!ok && extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); if (!ok) fails++; };

// ── the tender on her foredeck ──
const q = shipsBoatOf(B);
check(q && q.tier === DINGHY && q.side === 1, `she carries the dinghy, lowered to port (tier ${q && q.tier})`);
const scene0 = new THREE.Scene(), ocean0 = createOcean(scene0), boat0 = createBoat(scene0, ocean0), model0 = boat0.debug.model;
refitBoatModel(model0, ocean0.look, { tier: B, up: {}, look: {} });
const sb = model0.root.getObjectByName('ship-boat');
check(!!sb && model0.shipsBoat === sb, 'ship.js draws her tender as a mesh of its own (ship-boat)');
{ const names = new Set(); model0.root.traverse((o) => { if (o.isMesh && o.userData.parts) for (const [n] of o.userData.parts) names.add(n); });
  check(!names.has('ketchtender'), 'the old drawn tender (upside down, for looks) is gone'); }
if (sb) {
  model0.root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(sb), main = G.masts[1];
  check(bb.min.z > main.z + 0.3 && bb.max.z < G.bow - 1.5, `on her foredeck, forward of the mainmast (z ${bb.min.z.toFixed(2)} to ${bb.max.z.toFixed(2)}, the mast at ${main.z})`);
  check(bb.max.x < 0.8 && bb.min.x > -0.8, `on her middle line, inside the crew's box (half breadth ${bb.max.x.toFixed(2)} m)`);
  // the crew's boxes cover every point of it (they step with its bow), and a walker gets round it both ways
  { const inv = new THREE.Matrix4().copy(model0.root.matrixWorld).invert(), v = new THREE.Vector3(); let out = null;
    sb.traverse((o) => { if (!o.isMesh || out) return; const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count && !out; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
        if (!G.boxes.some((b) => v.z >= b.z0 && v.z <= b.z1 && Math.abs(v.x) <= b.x)) out = [+v.x.toFixed(2), +v.z.toFixed(2)]; } });
    check(!out, 'the crew\'s boxes (crew.js) cover all of it', out); }
  { const CREW = await import('../../crew.js'); CREW.setDeck(G.deck);
    const walk = (from, to, dt) => { const p = { ...from }; for (let i = 0; i < 10 / dt; i++) {
      const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz); if (d < 0.05) break;
      p.x += dx / d * 1.7 * dt; p.z += dz / d * 1.7 * dt; CREW.constrain(p); } return p; };
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) for (const s of [1, -1]) {
      const a = walk({ x: 0, z: G.deck.zmax - 0.3 }, { x: s * 1.2, z: 5.5 }, dt);
      check(a.z < 6.2, `from the bow aft past it to ${s > 0 ? 'port' : 'starboard'} (${Math.round(1 / dt)} fps): reaches z ${a.z.toFixed(2)}`);
      const f = walk({ x: s * 1.2, z: 5.5 }, { x: 0, z: G.deck.zmax - 0.3 }, dt);
      check(f.z > G.deck.zmax - 0.5, `and forward again to the bow (reaches z ${f.z.toFixed(2)})`); }
    // beside each step of the boxes, pushing aft and inboard at once: the walker stops at the corner, never through the tender
    const through = (from, to, dt) => { const p = { ...from }; let worst = 9;
      for (let i = 0; i < 4 / dt; i++) { const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
        p.x += dx / d * 1.7 * dt; p.z += dz / d * 1.7 * dt; CREW.constrain(p);
        if (p.z > 6.4 && p.z < 9.85) worst = Math.min(worst, Math.sign(from.x) * p.x - (p.z < 8.9 ? 0.75 : p.z < 9.5 ? 0.58 : 0.3)); }
      return worst; };
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) for (const s of [1, -1]) for (const [x, z] of [[0.7, 9.3], [0.5, 9.85], [0.9, 8.5]]) {
      const w = through({ x: s * x, z }, { x: -s * 1.2, z: 5.5 }, dt);
      check(w >= 0, `from x ${(s * x).toFixed(1)} z ${z} pushing aft and inboard (${Math.round(1 / dt)} fps) it stays outside the tender (by ${(w * 100).toFixed(0)} cm)`); }
    CREW.setDeck(null); }
  // the gaps: every triangle of the tender against the parts round it, with the clip test's own geometry code
  const src = readFileSync(new URL('../ship/clip.mjs', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('  // Parts fixed to one another on purpose'), src.indexOf('  const out = [];'));
  const lib = new Function('THREE', block + '\nreturn { trisOf, partsOf, inv, ptTri };')(THREE);
  lib.inv.copy(model0.root.matrixWorld).invert();
  const mine = []; sb.traverse((o) => { if (o.isMesh) mine.push(...lib.trisOf(o)); });
  const parts = {}; for (const c of model0.root.children) if (c !== sb && c.isMesh && c.userData.parts) lib.partsOf(c, c.name || 'x', parts);
  const verts = []; for (const t of mine) for (let k = 0; k < 3; k++) verts.push([t[k * 3], t[k * 3 + 1], t[k * 3 + 2]]);
  const gap = (n) => { let d = 9; for (const t of parts[n] || []) for (let i = 0; i < verts.length; i += 2) { const v = verts[i]; d = Math.min(d, lib.ptTri(v[0], v[1], v[2], t)); } return d; };
  for (const [n, what, min] of [['mast1', 'the mainmast', 0.15], ['fiferail', 'its fife rail', 0.08], ['house2', 'the forehatch', 0.15], ['windlass', 'the windlass', 0.15], ['samson', 'the samson post', 0.3], ['chain', 'the anchor chain', 0.2], ['stays', 'the stays', 0.3], ['shrouds1', 'the main shrouds', 0.3]]) {
    const d = gap(n); check(d >= min, `clear of ${what} by ${d < 9 ? (d * 100).toFixed(0) + ' cm' : 'far'}`); }
  const deck = (z) => { const Z = G.deck.Z, Y = G.deck.Y; let i = 1; while (i < Z.length - 1 && Z[i] < z) i++; return Y[i - 1] + (Y[i] - Y[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); };
  check(Math.abs(bb.min.y + 0.02 - deck(q.z + q.chocks[0])) < 0.06, `its chocks stand on the deck (${bb.min.y.toFixed(2)} at the deck ${deck(q.z + q.chocks[0]).toFixed(2)})`);
  for (const dz of q.chocks) check(q.z + dz < G.houses[2].z0 - 0.1 || q.z + dz > G.houses[2].z1 + 0.1, `a chock at z ${(q.z + dz).toFixed(2)}, clear of the forehatch`);
  const parts2 = new Set(); sb.traverse((o) => { for (const [n] of (o.userData && o.userData.parts) || []) parts2.add(n); });
  check(!parts2.has('keel') && !parts2.has('lanternpole') && !parts2.has('staff'), 'stowed: no daggerboard, lantern post or ensign staff', [...parts2]);
  let tris = 0; sb.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  check(tris < 9000, `it costs ${tris} triangles`);
}
check(/tender/.test(TIERS[B].text) && /row ashore/.test(TIERS[B].text), 'her shipyard text says the tender rows ashore');
refitBoatModel(model0, ocean0.look, { tier: 3, up: {}, look: {} });
check(!model0.root.getObjectByName('ship-boat') && model0.shipsBoat === null, 'a refit to another boat takes it off again');

// ── her lab from the tender (ketch.js tenderNear, used by shipyard.js KETCH_NOW.near) ──
{ const r = { out: 1, x: 100, z: 50, h: 0, tier: B };
  check(tenderNear(r, 'ketch', 100 + 250, 50, KETCH.lab.near), 'out in her tender 250 m from her, her lab counts');
  check(!tenderNear(r, 'ketch', 100 + 350, 50, KETCH.lab.near), '350 m off, it does not');
  check(!tenderNear({ ...r, out: 0 }, 'ketch', 100, 50, KETCH.lab.near) && !tenderNear(null, 'ketch', 100, 50, KETCH.lab.near), 'with the tender aboard (or no record), the tender rule says nothing');
  check(!tenderNear(r, 'brig', 100, 50, KETCH.lab.near), 'the brigantine\'s boat brings no lab'); }

// ── lowering and hoisting, with the player, the yard and the save stubbed ──
const scene = new THREE.Scene(), ocean = createOcean(scene);
ocean.setWeather({ windSpeed: 4, wave: 0.2 });
const boat = createBoat(scene, ocean, { groundAt: () => -8, spawn: { x: 100, z: 50, heading: 0.7 } });
const said = [];
const player = { mode: 'crew', position: new THREE.Vector3(), prompt: '', near: {}, say: (s) => said.push(s), setMode(m) { this.mode = m; } };
const state = { g: {}, emit() {}, on() {} };
const own = { tier: B, up: {}, look: {} };
const yard = {
  record: own, shown: own, tender: null, refits: 0,
  useTender(r) { this.tender = r ? { ...r } : null; const rec = this.tender || own; this.shown = this.tender ? this.tender : own; refitBoatModel(boat.debug.model, ocean.look, { tier: rec.tier, up: {}, look: {} }); applyTune(boat, rec.tier, {}); this.refits++; },
  ownSpec: () => ({ tier: B, up: {}, look: {} }),
};
yard.useTender(null);
const rowing = createRowing({ scene, boat, player, ocean, state });
const S = createShipsBoat({ scene, state, boat, player, ocean, yard, rowing });
let t = 0;
const step = (n = 1, inp = { rudder: 0, trim: 0, crewed: true }) => { for (let i = 0; i < n; i++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(1 / 30, t, inp); S.update(1 / 30, t); } };
const onDeckAt = (lx, lz) => { const h = boat.heading; player.position.set(boat.position.x + lx * Math.cos(h) + lz * Math.sin(h), 2, boat.position.z - lx * Math.sin(h) + lz * Math.cos(h)); };
const prompt = () => { player.prompt = 'E jump overboard'; player.onNear(); return player.prompt; };

step(10);
onDeckAt(0.5, q.z);
check(!S.canLower().ok && /anchor/i.test(S.canLower().text), `under way it will not go over the side ("${S.canLower().text}")`);
check(prompt() === 'E jump overboard', 'no lower prompt while she is not anchored');
const KK = (k) => `[${k}]`;   // the hint-line's key names (index.html K), here marked so the test sees them used
check(S.hint(KK) === '', 'and the hint-line says nothing of it under way');
boat.restoreRig({ anchor: 1 });
check(boat.anchorState === 'set', 'anchored');
check(prompt() === 'E lower the ship\'s boat', `on deck by the boat at anchor, E says "${prompt()}"`);
onDeckAt(0.5, q.z + 6);
check(prompt() === 'E jump overboard', 'away from the boat (6 m forward) it does not');
check(/^\[E\] by the boat on deck lowers the ship's boat$/.test(S.hint(KK)), `but the hint-line says where E lowers it ("${S.hint(KK)}")`);
player.mode = 'helm'; player.prompt = 'E leave the helm';
check(/leave the helm, then \[E\] by it on deck lowers it/.test(S.hint(KK)), `at her helm too ("${S.hint(KK)}")`);
player.mode = 'crew';
onDeckAt(0.5, q.z); prompt();
check(S.hint(KK) === '', 'by the boat the prompt says it, not the hint-line as well');
onDeckAt(0.5, q.z);
const ship0 = { x: boat.position.x, z: boat.position.z, h: boat.heading };
prompt(); player.onInteract(0);
check(S.out && state.g.shipsBoat && state.g.shipsBoat.out === 1, 'E lowers it: the save says it is out');
check(yard.tender && yard.tender.tier === DINGHY && boat.tune.tier === DINGHY, 'the player\'s boat is now the dinghy (the shipyard\'s tender)');
check(/Row ashore with W and S/.test(said[said.length - 1]) && /press E to hoist/.test(said[said.length - 1]), `it says the keys ("${said[said.length - 1]}")`);
check(player.mode === 'helm' && rowing.out, `in the boat at the oars (${player.mode}, oars ${rowing.out ? 'out' : 'in'})`);
check(!boat.anchored, 'the boat is not at anchor');
const ship = S.ship;
check(!!ship && ship.parent === scene && Math.hypot(ship.position.x - ship0.x, ship.position.z - ship0.z) < 0.01, 'the ship lies where she was, a model of her own');
check(ship && ship.getObjectByName('ship-boat') && !ship.getObjectByName('ship-boat').visible, 'with her tender gone from its chocks');
check(ship && !!ship.getObjectByName('ships-boat-cable'), 'and her anchor cable down from the bow');
check(S.hint(KK) === '', 'with the boat out the hint-line does not offer to lower it');
// her anchor light: lit as your own boat's lantern is (sky.js lights that glass at dusk), dark by day
{ const M = S.debug.ship.model, g = boat.lantern.glass, keep = g.color.clone(), on = new THREE.Color(SHIP.C.glassOn), off = new THREE.Color(SHIP.C.glassOff);
  g.color.copy(on); step(1);
  check(M.lanternMat.color.getHex() === on.getHex() && M.navMat.color.r > 0.99, `at night her anchor light is lit (glass #${M.lanternMat.color.getHexString()})`);
  { const A = SHARED.anchorLamp, w = new THREE.Vector3(); if (M.lantern) M.lantern.getWorldPosition(w);
    check(A && A.k > 0.99 && M.lantern && A.pos.distanceTo(w) < 0.01, `and it shines on the water and her deck: sky.js has her lantern lit at its place (k ${A && A.k.toFixed(2)})`); }
  g.color.copy(off); step(1);
  check(M.lanternMat.color.getHex() === off.getHex() && M.navMat.color.r < 0.25 && SHARED.anchorLamp.k < 0.01, `by day it is dark, with no pool of light (glass #${M.lanternMat.color.getHexString()})`);
  g.color.copy(keep); }
const o0 = S.offSide();
check(o0 && o0.d > SHIPS_BOAT.fend && o0.d < 2.5 && o0.x > 0, `alongside to port, ${o0 && o0.d.toFixed(2)} m off her side`);
check(S.canHoist().ok, 'alongside and still it could be hoisted at once');
// rowing away and back
for (let i = 0; i < 30 * 20; i++) { boat.speed = 1.6; boat.heading = ship0.h + 1.2; step(1); }
const far = S.offSide();
check(far.d > SHIPS_BOAT.reach, `rowed off ${far.d.toFixed(1)} m`);
check(!S.canHoist().ok && /alongside/.test(S.canHoist().text), `away from her it will not hoist ("${S.canHoist().text}")`);
player.prompt = 'E jump overboard'; player.onNear();
check(player.prompt === 'E jump overboard', 'and E does not offer it');
// try to row into her: the boat is fended off her side
const back = (k) => { const m = S.offSide().m; return Math.atan2(ship0.x + Math.sin(ship0.h) * 8 - m.x, ship0.z + Math.cos(ship0.h) * 8 - m.z) + k; };
let least = 99;
for (let i = 0; i < 30 * 30; i++) { boat.heading = back(0); boat.speed = 1.8; step(1); least = Math.min(least, S.offSide().d); }
check(least > SHIPS_BOAT.fend - 0.15, `rowing at her, the boat stays off her side (closest ${least.toFixed(2)} m)`);
boat.speed = 2.5; step(1);
check(!S.canHoist().ok && /fast/i.test(S.canHoist().text), `too fast to hook on ("${S.canHoist().text}")`);
// save and load with the boat out
const boatAt = { x: boat.position.x, z: boat.position.z, h: boat.heading };
const saved = JSON.stringify(state.g);
state.g = JSON.parse(saved); yard.useTender(null); boat.position.x = boatAt.x; boat.position.z = boatAt.z;   // (index.html applyWorld puts the boat back; the yard starts as the ship)
step(2);
check(S.out && yard.tender && yard.tender.tier === DINGHY, 'a saved game with the boat out loads with the boat out');
check(S.ship && S.ship !== ship && !ship.parent && Math.hypot(S.ship.position.x - ship0.x, S.ship.position.z - ship0.z) < 0.01, 'the ship is drawn again where she lay (the old model gone)');
boat.speed = 0.3; step(1);
for (let i = 0; i < 30 * 20 && S.offSide().d > SHIPS_BOAT.reach - 0.5; i++) { boat.heading = back(0); boat.speed = 0.8; step(1); }
boat.speed = 0.2;
player.prompt = 'E jump overboard'; player.onNear();
check(player.prompt === 'E hoist the ship\'s boat aboard', `back alongside, E says "${player.prompt}"`);
player.onInteract(1);
check(!S.out && state.g.shipsBoat.out === 0 && !yard.tender && boat.tune.tier === B, 'E hoists it: the boat is the ship again');
check(Math.hypot(boat.position.x - ship0.x, boat.position.z - ship0.z) < 0.01 && Math.abs(boat.heading - ship0.h) < 1e-6, 'where she lay');
check(boat.anchorState === 'set', 'still at anchor');
check(!S.ship && !ship.parent && SHARED.anchorLamp.k === 0, 'the anchored model is gone, and her light with it');
check(!rowing.out && player.mode === 'helm', 'oars in, at her helm');
check(!!boat.debug.model.root.getObjectByName('ship-boat') && boat.debug.model.root.getObjectByName('ship-boat').visible, 'the boat is back on its chocks');
// rebound keys: what it says follows the player's keys
bindings.set('forward', 'KeyI'); bindings.set('back', 'KeyK'); bindings.set('interact', 'KeyF');
player.mode = 'crew'; onDeckAt(0.5, q.z); S.lower(1.5);
check(/Row ashore with I and K/.test(said[said.length - 1]) && /press F to hoist/.test(said[said.length - 1]), `with the keys moved it names them ("${said[said.length - 1]}")`);
bindings.reset('forward'); bindings.reset('back'); bindings.reset('interact');
for (let i = 0; i < 5; i++) { boat.speed = 0; step(1); }
S.hoist(1.6);
check(!S.out, 'hoisted again');
// an old save (from before the ketch's tender rowed: no shipsBoat at all) loads with the tender aboard
state.g = {}; step(2);
check(!S.out && !S.ship && !yard.tender && boat.tune.tier === B && boat.debug.model.root.getObjectByName('ship-boat').visible, 'an old save without the record: the tender is aboard on its chocks');
// a new game while the boat is out puts it back aboard
player.mode = 'crew'; onDeckAt(0.5, q.z); S.lower(2);
check(S.out, 'lowered again');
state.g = {}; step(2);
check(!S.out && !S.ship && !yard.tender && boat.tune.tier === B, 'a new game: the boat is aboard and the ship is the player\'s boat');
// co-op: solo only for now
boat.restoreRig({ anchor: 1 }); player.mode = 'crew'; onDeckAt(0.5, q.z);
const Sco = createShipsBoat({ scene, state, boat, player: { ...player, say() {} }, ocean, yard, rowing, net: { mode: 'host' } });
check(!Sco.canLower().ok && /solo/.test(Sco.canLower().text), `in co-op it says so ("${Sco.canLower().text}")`);

console.log(fails ? `${fails} FAILED` : 'all ship\'s boat checks pass');
process.exit(fails ? 1 : 0);
