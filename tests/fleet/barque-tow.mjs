// The harbour tow (tow.js) and the barque's refusal to lie alongside (docking.js), headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/barque-tow.mjs
// At her helm within reach of a dock, O calls the tug for its fee: lying off, it tows her in to anchor off the dock head in
// water deep enough for her; at the anchorage, it tows her out to open water and casts off. It will not go over shallow
// water, far from any harbour, without the fee, for a co-op guest, or on a boat that rows; O again casts it off; a loaded game has
// no tow. The world, the dock and the save are stubbed.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { tierOf, applyTune, TIERS } = await import('../../shipyard.js');
const { refitBoatModel } = await import('../../ship.js');
const { createTow, TOW, takesTow } = await import('../../tow.js');
const { NO_MOOR } = await import('../../barque.js');
const { ROW_TIERS } = await import('../../rowing.js');
const BQ = tierOf('barque');
let fails = 0;
const check = (ok, text, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${!ok && extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); if (!ok) fails++; };

const BG = tierOf('brig');
check(takesTow(BQ) && takesTow(BG) && TIERS.every((T, t) => t === BQ || t === BG || !takesTow(t)), 'only the two ships too big to row, the barque and the brigantine, take the tow');
check(TOW.fee === 400 && TOW.speed > 1 && TOW.speed < 3 && TOW.inOff < TOW.out && TOW.near >= 400, `a ${TOW.fee} coin tow at ${TOW.speed} m/s, in to ${TOW.inOff} m off a dock head, out to ${TOW.out} m, within ${TOW.near} m`);
check(/anchor off/i.test(NO_MOOR) && /tow/.test(NO_MOOR) && /too big/i.test(ROW_TIERS[BQ].noRow), 'she lies alongside no quay and rows no sweeps, and says why');

let shallow = null, shelf = 0;   // shallow [x0, x1, z0, z1]: a bank in the way; shelf: 5.8 m of water out to z shelf
const world = { groundAt: (x, z) => (shallow && x > shallow[0] && x < shallow[1] && z > shallow[2] && z < shallow[3] ? -2 : (z < 40 ? -3 : z < shelf && Math.abs(x) < 300 ? -5.8 : -30)) };   // the dock stands in 3 m of water out to z 40
// one stone quay running out to sea along +z from (0, 0), 40 m long, both faces
const berth = (s) => ({ id: `q:${s}`, name: 'test quay', ox: s * 2.25, oz: 0, ax: 0, az: 1, nx: s, nz: 0, a0: 0, a1: 40, y: 1, cleats: [], fenders: [] });
const docking = { berths: () => [berth(1), berth(-1)] };
const scene = new THREE.Scene(), ocean = createOcean(scene);
ocean.setWeather({ windSpeed: 1, wave: 0.1 });
const boat = createBoat(scene, ocean, { groundAt: (x, z) => world.groundAt(x, z), spawn: { x: 30, z: 420, heading: 2.5 } });
const said = [], listeners = {};
const player = { mode: 'helm', say: (s) => said.push(s) };
const state = { g: { money: 100 }, emit() {}, on(k, f) { listeners[k] = f; }, addMoney(n) { this.g.money += n; } };
const own = { tier: BQ, up: {}, look: {} };
const yard = { shown: own, tender: null };
const use = (tier) => { own.tier = tier; refitBoatModel(boat.debug.model, ocean.look, { tier, up: {}, look: {} }); applyTune(boat, tier, {}); };
use(BQ);
const net = { mode: 'solo' };
const tow = createTow({ scene, state, boat, player, world, yard, docking, net, ocean });
let t = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(1 / 30, t, { rudder: 0, trim: 0, crewed: true }); tow.update(1 / 30, t); } };
const KK = (k) => `[${k}]`;
step(5);

check(/\[O\] harbour tow \(400 coins\)/.test(tow.hint(KK)), `at her helm near a quay the hint-line offers it ("${tow.hint(KK)}")`);
let r = tow.call();
check(!r.ok && /400 coins and you have 100/.test(r.text) && !tow.on, `without the fee it does not come ("${r.text}")`);
state.g.money = 1000;
net.mode = 'guest'; r = tow.call(); net.mode = 'solo';
check(!r.ok && /Only the host/.test(r.text), `a co-op guest cannot call it, and is told ("${r.text}")`);
net.mode = 'host'; r = tow.plan(); net.mode = 'solo';
check(r.ok && r.kind === 'in', `a co-op host can: she is the host's ship`);
shallow = [-200, 200, 200, 260]; r = tow.call();
check(!r.ok && /too shallow/.test(r.text) && state.g.money === 1000, `over a bank it will not go ("${r.text}")`);
// a spit of land 3 m wide across her way, between soundings 8 m apart: the old check sounded every 8 m and could miss it
for (const z0 of [300, 302, 304, 306]) {
  shallow = [-200, 200, z0, z0 + 3]; r = tow.call();
  check(!r.ok && /too shallow/.test(r.text) && state.g.money === 1000, `over a 3 m spit at z ${z0} it will not go ("${r.text}")`);
}
// a rock under her side where she would lie at the anchorage (her keel line is x 0, her side 5.2 m out): the tug takes her
// further out, to where her whole length lies clear of it
shallow = [3.5, 4.5, 100, 103]; r = tow.plan();
check(r.ok && r.tz > 40 + TOW.inOff + 5 && r.tz < 40 + TOW.inOff + 60, `a rock under her side at the anchorage: she is taken further out, to lie clear of it (her origin ${(r.tz - 40).toFixed(0)} m off the head)`);
shallow = null;
r = tow.call();
check(r.ok && tow.on && tow.kind === 'in' && state.g.money === 600, `O calls it: ${r.text}`);
check(!!boat.puppet && !!scene.getObjectByName('harbour-tug') && !!scene.getObjectByName('towline'), 'the tug and its towline are drawn, and the tug has her');
step(60); { const g = scene.getObjectByName('harbour-tug'), h = ocean.hulls.list.find((q) => q.object === g); check(!!h && h.on && h.solid !== false && h.speed > 0.05 && g.children[0].geometry.attributes.position.count > 9000, `the tug lies in the sea as a hull: her own wake at ${h && h.speed.toFixed(1)} m/s`); }
const in0 = { x: boat.position.x, z: boat.position.z };
let n = 0; while (tow.on && n < 30 * 600) { step(30); n += 30; }
const dIn = Math.hypot(boat.position.x - 0, boat.position.z - (40 + TOW.inOff));
check(!tow.on && !boat.puppet, `she is brought in, in ${(n / 30).toFixed(0)} s from ${Math.hypot(in0.x, in0.z - 130).toFixed(0)} m off`);
check(dIn < 4, `to the anchorage ${TOW.inOff} m off the quay's head (${dIn.toFixed(1)} m from it)`);
check(boat.anchorState === 'dropping' || boat.anchorState === 'set', `and she anchors there (${boat.anchorState})`);
check(!scene.getObjectByName('harbour-tug') && !ocean.hulls.list.some((q) => q.name === 'the tug'), 'the tug is gone');
check(said.some((s) => /at anchor off the test quay/.test(s)), `it says so ("${said[said.length - 1]}")`);
step(30 * 5);
r = tow.call();
check(r.ok && tow.kind === 'out' && state.g.money === 200, `at the anchorage O takes her out: ${r.text}`);
n = 0; while (tow.on && n < 30 * 900) { step(30); n += 30; }
const dOut = Math.hypot(boat.position.x, boat.position.z - (40 + TOW.out));
check(!tow.on && dOut < 4 && boat.anchorState === 'up', `out in open water ${TOW.out} m off the head (${dOut.toFixed(1)} m from it), her anchor up (${boat.anchorState})`);
// land that rises ahead of her while she is towed (a falling tide): the tug stops short and she anchors where she is
state.g.money = 1000; boat.position.set(30, boat.position.y, 420); step(2);
r = tow.call(); step(30 * 5);
check(r.ok && tow.on && tow.kind === "in", `towed in again (${r.text}; at ${boat.position.x.toFixed(0)}, ${boat.position.z.toFixed(0)})`);
{ const P = boat.puppet, a = TIERS[BQ].bow + 6, x = P.x + Math.sin(P.h) * a, z = P.z + Math.cos(P.h) * a; shallow = [x - 4, x + 4, z - 4, z + 4]; step(30); }
check(!tow.on && !boat.puppet && (boat.anchorState === 'dropping' || boat.anchorState === 'set') && /stops short/.test(said[said.length - 1]), `a bank rising ahead stops the tow, her anchor down ("${said[said.length - 1]}")`);
shallow = null; boat.setAnchor && boat.setAnchor(false); step(30);
// a shelf too shallow for her out to 85 m off the head (as the home dock's is, out to about 60 m): she lies with her stem
// just clear of it, and the tug swings her round where she lies to take her out again. No part of her is ever over it.
{
  const T = TIERS[BQ], over = (P) => { for (let a = 0; a <= T.bow; a += 1) for (const o of [-T.beam / 2, 0, T.beam / 2]) { const x = P.x + Math.sin(P.h) * a + Math.cos(P.h) * o, z = P.z + Math.cos(P.h) * a - Math.sin(P.h) * o; if (world.groundAt(x, z) > -T.draught) return true; } return false; };
  let bad = 0; const go = (max) => { let k = 0; while (tow.on && k < 30 * max) { step(1); k++; if (boat.puppet && over(boat.puppet)) bad++; } return k / 30; };
  shelf = 40 + 85; state.g.money = 1000; boat.position.set(30, boat.position.y, 420); boat.heading = 2.5; step(2);
  r = tow.call(); const sIn = go(600);
  check(r.ok && !tow.on && boat.puppet == null && /lets go/.test(said[said.length - 1]), `with a shelf out to 85 m she is towed in (${r.text}; ${sIn.toFixed(0)} s, "${said[said.length - 1]}")`);
  const stem = boat.position.z - T.bow * Math.abs(Math.cos(boat.heading));
  check(stem > shelf && stem < shelf + 14, `to lie with her stem just clear of the shelf (${(stem - shelf).toFixed(1)} m)`);
  step(30 * 5); r = tow.call(); const sOut = go(900);
  check(r.ok && !tow.on && /open water/.test(said[said.length - 1]), `and the tug takes her out again (${r.text}; ${sOut.toFixed(0)} s, "${said[said.length - 1]}")`);
  // a rock where her midbody would sweep as she is swung round at the start of a tow (her stem never crosses it)
  let refused = 0, stopped = 0;
  shelf = 0;
  for (const [ox, oz] of [[-20, 2], [-14, 8], [-8, 14], [20, 2], [14, 8], [8, 14]]) {
    boat.setAnchor && boat.setAnchor(false); boat.position.set(0, boat.position.y, 40 + 90); boat.heading = Math.PI; step(2);
    const x0 = boat.position.x + ox, z0 = boat.position.z + oz; shallow = [x0 - 1.5, x0 + 1.5, z0 - 1.5, z0 + 1.5];
    state.g.money = 1000; r = tow.call();
    if (!r.ok) { refused++; continue; }
    go(900); if (/stops short/.test(said[said.length - 1])) stopped++;
  }
  shallow = null; boat.setAnchor && boat.setAnchor(false);
  check(bad === 0, `no part of her is ever towed over ground too shallow for her (${bad} frames; rocks in her swing: ${refused} refused, ${stopped} stopped short)`);
  step(30);
}
// cast off half way, and a loaded game
state.g.money = 1000; boat.position.set(30, boat.position.y, 420); step(2);
r = tow.call(); step(30 * 10);
check(tow.on && tow.call().ok && !tow.on && !boat.puppet, `O again casts the tow off where she is (${r.text})`);
r = tow.call(); listeners.load && listeners.load({});
check(!tow.on && !boat.puppet, 'a loaded game has no tow');
boat.position.set(3000, boat.position.y, 3000); step(2);
check(!tow.call().ok && tow.hint(KK) === '', 'far from any harbour it is not offered');
// other boats: O is the oars, as before
use(tierOf('classic')); boat.position.set(30, boat.position.y, 420); step(2);
check(!tow.toggle(t) && tow.hint(KK) === '', 'on any other boat O is the oars, as before');
use(BQ); yard.tender = { tier: tierOf('dinghy') };
check(!tow.toggle(t), 'nor in her ship\'s boat');

// the brigantine calls it too: towed in to anchor off the same quay
yard.tender = null; use(BG); boat.setAnchor && boat.setAnchor(false); boat.position.set(30, boat.position.y, 420); boat.heading = 2.5; state.g.money = 1000; step(2);
check(/\[O\] harbour tow/.test(tow.hint(KK)) && tow.toggle(t) && tow.on && state.g.money === 600, `the brigantine: O calls the tow ("${said[said.length - 1]}")`);
n = 0; while (tow.on && n < 30 * 900) { step(30); n += 30; }
check(!tow.on && Math.hypot(boat.position.x, boat.position.z - (40 + TOW.inOff)) < 4, 'and she is brought in to the anchorage');

// co-op: the host's world block says where the tug lies, and a friend aboard sees it there, on its line; it goes when the tug does
{
  const w = {}, hostNet = { mode: 'host' }, T1 = createTow({ scene, state, boat, player, world, yard, docking, net: hostNet, ocean, w });
  boat.setAnchor && boat.setAnchor(false); boat.position.set(30, boat.position.y, 420); boat.heading = 2.5; state.g.money = 1000; step(2);
  const S2 = new THREE.Scene(), boat2 = { position: new THREE.Vector3(), heading: 0, puppet: {}, sheet: 0.5 }, gNet = { mode: 'guest', hostPresence: () => ({ w: JSON.parse(JSON.stringify(w)) }) };
  const T2 = createTow({ scene: S2, state: { g: { money: 0 }, on() {} }, boat: boat2, player, world, yard, docking, net: gNet, ocean });
  T1.toggle(t); let far = 0, frames = 0;
  for (let i = 0; i < 30 * 60 && T1.on; i++) { t += 1 / 30; boat.update(1 / 30, t, null); T1.update(1 / 30, t); boat2.position.copy(boat.position); boat2.heading = boat.heading; T2.update(1 / 30, t);
    if (i > 60 && T1.on) { frames++; far = Math.max(far, T2.tug ? Math.hypot(T2.tug.position.x - T1.tug.position.x, T2.tug.position.z - T1.tug.position.z) : 99); } }
  check(frames > 300 && far < 0.6 && S2.children.includes(T2.tug), `a friend aboard sees the tug where the host does (${far.toFixed(2)} m apart at most in ${frames} frames)`);
  if (T1.on) T1.call(); T2.update(1 / 30, t); check(!w.tg && !S2.children.includes(T2.tug), 'and it is gone when the tug lets go');
  boat2.puppet = {}; w.tg = ['x', null, 1e9]; T2.update(1 / 30, t); check(!S2.children.includes(T2.tug), 'nonsense from the line draws no tug');
}
console.log(fails ? `${fails} FAILED` : 'all harbour tow checks pass');
process.exit(fails ? 1 : 0);
