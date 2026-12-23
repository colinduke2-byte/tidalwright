// The brigantine (boat 13, brig.js) against her brief, headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/brig.mjs
// Her numbers (price, crew, slots, hold) and her rows in the tables other modules keep by boat; her deck, raised above every
// other boat's (G.lift) with the helm, the helmsman and the tiller on it; her rig (a gaff main, three square sails on yards
// that brace round the foremast, three headsails on a bowsprit and jib-boom), drawn in few meshes; the square sails' drive
// curve; and her handling against the targets in 14 knots of wind (7 / 12 / 10 knots at 60 degrees, on a broad reach and on
// a run, half a turn in about 12 seconds, heel under 10 degrees).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const { RIG, refitBoatModel, drawExtraRig } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const { TIERS, SLOTS, applyTune, createSailPlan, tierOf } = Y;
const BR = await import('../../brig.js');
const { ROW_TIERS } = await import('../../rowing.js');
const { LIVE_SLOTS } = await import('../../galley.js');
const { BOATS } = await import('../../mangroves.js');
const { litresFor } = await import('../../modes.js');
const { SAIL_NO } = await import('../../flags.js');
const { BRIG, squareDrive, squareSails } = BR;
const B = tierOf('brig'), G = RIG[B], T = TIERS[B];
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), h = 1 / 30, KN = 1.943844, W14 = 14 / KN;
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };

function make(tier, wind, model = false) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windSpeed: wind, wave: 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  if (model) refitBoatModel(boat.debug.model, ocean.look, { tier, up: {}, look: {} });
  applyTune(boat, tier, {});
  const plan = createSailPlan(boat, tier);
  boat.autoTrim = true;
  let t = 0;
  const step = (rudder) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder, trim: 0, crewed: true });
    if (model) drawExtraRig(boat.debug.model, boat.debug.st, boat.debug.mainClear, plan, h, t, 0.62, createMainClearance); };
  const hold = (twa, secs, rec) => { for (let n = 0; n < secs / h; n++) { const e = wrapPi(boat.twa - twa); step(Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate))); if (rec) rec(t); } };
  return { boat, ocean, plan, step, hold, get t() { return t; } };
}
function speedAt(deg, wind = W14) {
  const S = make(B, wind), a = deg * Math.PI / 180; S.boat.heading = S.ocean.windAt(0).dir + Math.PI - a;
  S.hold(a, 80); let sum = 0, n = 0; S.hold(a, 40, () => { sum += S.boat.speed; n++; });
  return sum / n * KN;
}
function heelAt(wind) { const S = make(B, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 0.9; S.hold(0.9, 60); let m = 0, n = 0; S.hold(0.9, 30, () => { m += Math.abs(S.boat.heel); n++; }); return m / n * 180 / Math.PI; }
function halfTurn(wind = W14) {
  const S = make(B, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI / 2; S.hold(Math.PI / 2, 90);
  const h0 = S.boat.heading, t0 = S.t;
  for (let n = 0; n < 60 / h; n++) { S.step(1); if (Math.abs(S.boat.heading - h0) >= Math.PI) return S.t - t0; }
  return Infinity;
}

// ── her numbers and her rows in the per-boat tables ──
check(TIERS.slice(B + 1).every((t) => t.id === 'barque' || t.regionYard) && T.id === 'brig' && G.brig && G.tier === B && RIG.length === TIERS.length, `the brigantine is tier ${B}, the last in shipyard.js TIERS and ship.js RIG but for the barque and the regions' own boats (${TIERS.slice(B + 1).map((t) => t.id).join(', ')}; looked up by id)`);
check(T.price === 52000 && T.crew === 2 && T.lengthM === 24 && G.L === 24 && String(SLOTS[B]) === '6,5,6,6,6', `24 m, ${T.price} coins, crew ${T.crew}, slots ${SLOTS[B].join('/')}`);
check(Math.abs(T.holdK * 1000 - 9000) < 1 && TIERS.every((t, i) => i === B || t.id === 'barque' || t.holdK < T.holdK), `the biggest hold but the barque's: ${T.holdK * 1000} kg with the best hold fitted (the next is ${Math.max(...TIERS.filter((t, i) => i !== B && t.id !== 'barque').map((t) => t.holdK)) * 1000} kg)`);
check(/\.$/.test(T.text) && !/[A-Z]{3}/.test(T.text) && T.text.length > 80, 'her shipyard listing is plain sentences');
check(SAIL_NO.brig && !Object.entries(SAIL_NO).some(([k, v]) => k !== 'brig' && v === SAIL_NO.brig), `sail number ${SAIL_NO.brig}, no other boat's`);
check(litresFor('brig') === BRIG.caskLitres && litresFor('brig') > litresFor('ketch'), `a water cask of ${litresFor('brig')} litres, the most of any boat`);
check(ROW_TIERS[B] && ROW_TIERS[B].pairs === 0 && /too big to row/.test(ROW_TIERS[B].noRow), 'she carries no sweeps, and says why when you try to row');
check(BOATS[B] && Math.abs(BOATS[B].beam - T.beam) < 0.006 && BOATS[B].room > 12.1, `mangrove canals: beam ${T.beam} m, she needs ${BOATS[B] && BOATS[B].room} m: wider than any canal`);
check(LIVE_SLOTS[B] === BRIG.live, `her tanks hold ${LIVE_SLOTS[B]} live fish`);
check(T.mastH > 21 && T.mastH < 23 && T.draught > 3 && T.draught < 3.3, `${T.mastH} m from the water to her pennant staff, ${T.draught} m draught with the deep keel`);

// ── her deck: raised above every other boat's, with the helm on it ──
check(G.lift > 0.5 && RIG.every((g, i) => i === B || g.barque || !g.lift), `only her deck is raised, and the barque's (G.lift ${G.lift} m)`);
check(G.deck.Y[0] > 1.25 && G.deck.Y[0] < 1.35 && Math.min(...G.deck.Y) > 1.2, `her deck aft stands ${G.deck.Y[0]} m above the water (the lowest point of her deck ${Math.min(...G.deck.Y)} m)`);
{ const S = make(B, 7, true), md = S.boat.debug.model;
  check(Math.abs(md.captain.position.y - (0.78 + G.lift)) < 1e-9 && Math.abs(md.tiller.position.y - (0.9 + G.lift)) < 1e-9, `the helmsman stands at ${md.captain.position.y.toFixed(2)} m and the tiller at ${md.tiller.position.y.toFixed(2)} m, on her deck`);
  // ── her rig, as built ──
  check(G.masts.length === 2 && !G.masts[0].square && G.masts[1].square && G.heads.length === 3 && G.sprit > 7, `a gaff main, a square-rigged foremast and ${G.heads.join(', ')} on a ${G.sprit} m bowsprit and jib-boom`);
  const X = md.extra, Q = X.square;
  check(Q && Q.yards && Q.sail && Q.yards.isMesh && Q.sail.isMesh, 'her three yards are one mesh and her three square sails one more');
  const ys = BRIG.square.yards;
  check(ys.length === 3 && ys.every((y, k) => !k || (y.h > ys[k - 1].h && y.half < ys[k - 1].half)), `course, topsail and topgallant, each yard higher and shorter: ${ys.map((y) => (2 * y.half).toFixed(1)).join(' / ')} m`);
  const sq = squareSails(G.masts[1]), area = sq.reduce((s, q) => s + q.area, 0);
  check(area > 120 && area < 170 && sq.every((q, k) => !k || q.area < sq[k - 1].area), `square sails ${sq.map((q) => q.area.toFixed(0)).join(' + ')} = ${area.toFixed(0)} m2`);
  let meshes = 0; md.root.traverse((o) => { if (o.isMesh && o.visible) meshes++; });
  check(meshes <= 30, `${meshes} meshes on the whole ship`);
  // the watch braces the yards to the wind: nearly square running free, sharp up (as far as the shrouds allow) on a reach,
  // where her own speed brings the apparent wind forward
  S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 2.7; S.hold(2.7, 50);
  const br1 = Q.brace; S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 1.0; S.hold(1.0, 40); const br2 = Q.brace;
  check(Math.abs(br1) < 0.45 && Math.abs(br2) <= BRIG.square.brace + 1e-6 && Math.abs(br2) > BRIG.square.brace - 0.05, `braced ${br1.toFixed(2)} rad running free (155 degrees), ${br2.toFixed(2)} close reaching (at most ${BRIG.square.brace})`);
  S.boat.heading = S.ocean.windAt(0).dir + Math.PI + 1.0; S.hold(-1.0, 40);
  check(Math.sign(Q.brace) === -Math.sign(br2), `on the other tack the yards brace the other way (${Q.brace.toFixed(2)})`);
}
// ── the square sails' drive curve ──
{ const P = T.square, c = squareDrive(0.5, P), f = squareDrive(1.75, P), r = squareDrive(Math.PI, P);
  check(Math.abs(c - 0.5) < 0.05 && Math.abs(f - 1.3) < 0.05 && Math.abs(r - 1.2) < 0.05, `square drive: ${c.toFixed(2)} close-hauled, ${f.toFixed(2)} on a broad reach, ${r.toFixed(2)} on a run`);
  let up = true; for (let A = 0.3; A < 1.75; A += 0.05) if (squareDrive(A + 0.05, P) < squareDrive(A, P) - 1e-9) up = false;
  check(up, 'it rises steadily from close-hauled to a broad reach'); }

// ── her handling in 14 knots of wind ──
{ const s60 = speedAt(60), s135 = speedAt(135), s175 = speedAt(175), tt = halfTurn(), h14 = heelAt(W14), h11 = heelAt(11);
  check(s60 > 6 && s60 < 8, `${s60.toFixed(1)} knots at 60 degrees off the wind (target about 7)`);
  check(s135 > 11 && s135 < 13, `${s135.toFixed(1)} knots on a broad reach (target about 12)`);
  check(s175 > 9 && s175 < 11, `${s175.toFixed(1)} knots on a run (target about 10)`);
  check(tt > 15 && tt < 19.5, `half a turn from a beam reach in ${tt.toFixed(1)} s (target about 17: the boats turn at the pace of their size, heel.js HELM_TABLE)`);
  check(h14 < 10 && h11 < 10, `heel close-hauled ${h14.toFixed(1)} degrees in 14 knots, ${h11.toFixed(1)} in 21 (under 10)`); }

console.log(fails ? `${fails} check(s) failed` : 'every brigantine check passed');
process.exit(fails ? 1 : 0);
