// The four-masted barque (boat 14, barque.js) against her brief (docs/LINEUP.md section 4), headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/barque.mjs [--quick]   (--quick: no handling runs)
// Her numbers (price 150,000, crew, slots 8/6/8/10/8, a 20,000 kg hold, 55 m) and her rows in the tables other modules keep by
// boat; her deck, raised above every boat's but hers and the brigantine's (G.lift) with the helm, the helmsman and the tiller on
// it; her rig (a gaff spanker on her jigger, three square-rigged masts of six yards each, three headsails on a bowsprit and
// jib-boom), every square sail in ONE mesh and every yard in ONE more, the whole ship in no more meshes than the brigantine;
// the yards braced to the wind, mast by mast, and clear of the lower shrouds at full brace; and her handling against the
// targets in 14 knots of wind (about 6 knots at 60 degrees, 14 on a broad reach, 12 dead downwind, 16 or more in 21 knots;
// half a turn in 25 to 35 s; 90 % of full speed after 40 to 60 s; heel under 10 degrees).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const { RIG, refitBoatModel, drawExtraRig } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const { TIERS, SLOTS, applyTune, createSailPlan, tierOf } = Y;
const { BARQUE } = await import('../../barque.js');
const { squareSails } = await import('../../brig.js');
const { ROW_TIERS } = await import('../../rowing.js');
const { LIVE_SLOTS } = await import('../../galley.js');
const { BOATS } = await import('../../mangroves.js');
const { litresFor } = await import('../../modes.js');
const { SAIL_NO } = await import('../../flags.js');
const { idOfRig } = await import('../../parts2.js');
const B = tierOf('barque'), BR = tierOf('brig'), G = RIG[B], T = TIERS[B];
const QUICK = process.argv.includes('--quick');
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), h = 1 / 30, KN = 1.943844, W14 = 14 / KN, W21 = 21 / KN;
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
  S.hold(a, 150); let sum = 0, n = 0; S.hold(a, 50, () => { sum += S.boat.speed; n++; });
  return sum / n * KN;
}
function heelAt(wind) { const S = make(B, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 1.05; S.hold(1.05, 120); let m = 0, n = 0; S.hold(1.05, 30, () => { m += Math.abs(S.boat.heel); n++; }); return m / n * 180 / Math.PI; }
function halfTurn(wind = W14) {
  const S = make(B, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI / 2; S.hold(Math.PI / 2, 150);
  const h0 = S.boat.heading, t0 = S.t;
  for (let n = 0; n < 120 / h; n++) { S.step(1); if (Math.abs(S.boat.heading - h0) >= Math.PI) return S.t - t0; }
  return Infinity;
}
// From rest on a broad reach: the seconds until she makes 90 % of the speed she settles at.
function to90(wind = W14) {
  const S = make(B, wind), a = 135 * Math.PI / 180; S.boat.heading = S.ocean.windAt(0).dir + Math.PI - a; S.boat.speed = 0;
  const v = []; S.hold(a, 200, () => v.push(S.boat.speed));
  const full = v.slice(-300).reduce((s, x) => s + x, 0) / 300, i = v.findIndex((x) => x >= 0.9 * full);
  return i < 0 ? Infinity : (i + 1) * h;
}

// ── her numbers and her rows in the per-boat tables ──
check(TIERS.slice(B + 1).every((t) => t.regionYard) && T.id === 'barque' && G.barque && !G.brig && G.tier === B && RIG.length === TIERS.length && BR === B - 1, `the four-masted barque is tier ${B}, the last in shipyard.js TIERS and ship.js RIG but for the regions' own boats (${TIERS.slice(B + 1).map((t) => t.id).join(', ')}), after the brigantine (looked up by id)`);
check(T.price === 125000 && T.crew === 4 && T.lengthM === 55 && G.L === 55 && String(SLOTS[B]) === '8,6,8,10,8', `55 m, ${T.price} coins, crew ${T.crew}, slots ${SLOTS[B].join('/')}`);
check(Math.abs(T.holdK * 1000 - 20000) < 1 && TIERS.every((t, i) => i === B || t.holdK < T.holdK), `the biggest hold: ${T.holdK * 1000} kg with the best hold fitted (the next is ${Math.max(...TIERS.filter((t, i) => i !== B).map((t) => t.holdK)) * 1000} kg)`);
check(TIERS.every((t, i) => i === B || t.price < T.price), `the dearest boat in the yard (the next is ${Math.max(...TIERS.filter((t, i) => i !== B).map((t) => t.price))})`);
check(/\.$/.test(T.text) && !/[A-Z]{3}/.test(T.text) && T.text.length > 80 && /tow/.test(T.text) && /anchors off/.test(T.text), 'her shipyard listing is plain sentences and says she anchors off and takes a tow');
check(!T.locked && !T.unlock && !T.needs, 'she can be bought at any time, like every boat (nothing locks her)');
check(SAIL_NO.barque && !Object.entries(SAIL_NO).some(([k, v]) => k !== 'barque' && v === SAIL_NO.barque), `sail number ${SAIL_NO.barque}, no other boat's`);
check(litresFor('barque') === BARQUE.caskLitres && litresFor('barque') > litresFor('brig'), `a water cask of ${litresFor('barque')} litres, the most of any boat`);
check(ROW_TIERS[B] && ROW_TIERS[B].pairs === 0 && /too big to row/.test(ROW_TIERS[B].noRow), 'she carries no sweeps, and says why when you try to row');
check(BOATS[B] && Math.abs(BOATS[B].beam - T.beam) < 0.006 && BOATS[B].room > 12.1, `mangrove canals: beam ${T.beam} m, she needs ${BOATS[B] && BOATS[B].room} m: wider than any canal`);
check(LIVE_SLOTS[B] === BARQUE.live, `her tanks hold ${LIVE_SLOTS[B]} live fish`);
check(idOfRig(G) === 'barque' && idOfRig(RIG[BR]) === 'brig', 'parts2.js knows her by her own id (and the brigantine by hers)');
check(T.mastH > 34 && T.mastH < 40 && T.draught > 5 && T.draught < 6.5, `${T.mastH} m from the water to her pennant staff, ${T.draught} m draught`);
check(Math.abs(G.masts[2].top + 1.0 - T.mastH) < 1.2, `her mainmast's truck stands ${G.masts[2].top.toFixed(1)} m above the water (her listed air draught ${T.mastH} m includes the pennant staff)`);

// ── her deck: raised above the small boats' and the brigantine's, with the helm on it ──
check(G.lift > RIG[BR].lift && RIG.every((g, i) => i === B || i === BR || !g.lift), `her deck stands G.lift ${G.lift} m higher (the brigantine's ${RIG[BR].lift}, every other boat's none)`);
// (her poop and fo'c'sle head, barque.js RAISED: her main deck aft is the poop's break less its height, and every height of her
// deck the walkers' table holds is a step of the deck the hull draws)
const { RAISED } = await import('../../barque.js'), P0 = RAISED.POOP, F0 = RAISED.FOC, aft0 = +(G.deck.Y[0] - P0.h).toFixed(3);
check(aft0 > 2.4 && aft0 < 2.8 && Math.min(...G.deck.Y) > 2.4 && Math.abs(G.lift - G.hullLift - P0.h) < 1e-9, `her deck aft stands ${aft0} m above the water under her poop, ${G.deck.Y[0]} m on it (the lowest point of her deck ${Math.min(...G.deck.Y)} m)`);
{ const at = (z) => { const Z = G.deck.Z, Yd = G.deck.Y; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return Yd[i - 1] + (Yd[i] - Yd[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return Yd[Yd.length - 1]; };
  const poop = at(P0.z1 - P0.ramp - 0.05) - at(P0.z1 + 0.05), foc = at(F0.z0 + F0.ramp + 0.05) - at(F0.z0 - 0.05);
  check(Math.abs(poop - P0.h) < 0.03 && Math.abs(foc - F0.h) < 0.05 && P0.ramp <= 0.25 && F0.ramp <= 0.25, `a low poop ${poop.toFixed(2)} m above her main deck at its break, a fo'c'sle head ${foc.toFixed(2)} m, each a square step (${P0.ramp} m)`); }
{ // her main deck's sheer (the deck as the hull draws it, less the poop and the fo'c'sle head over it)
  const Zs = G.lines.Z, Ym = Zs.map((z, i) => G.deck.Y[G.deck.Z.indexOf(z)] - (z < P0.z1 - P0.ramp ? P0.h : 0) - (z > F0.z0 + F0.ramp ? F0.h : 0));
  let up = true; for (let i = 1; i < Ym.length; i++) if (Ym[i] < Ym[i - 1] - 0.05) up = false;
  check(up && Ym[Ym.length - 1] - Ym[0] > 1 && Ym[Ym.length - 1] - Ym[0] < 2.6, `a proper sheer: her main deck rises ${(Ym[Ym.length - 1] - Ym[0]).toFixed(2)} m from her stern to her bow`); }
check(G.lines.stern < -3.3 - 2 && G.bow > 51, `a counter carried ${(-3.3 - G.lines.stern).toFixed(1)} m aft of her rudder post, her stem at ${G.bow.toFixed(1)} m`);
check(T.beam > 9.5 && T.beam < 11.5, `beam ${T.beam} m (length to beam ${(55 / T.beam).toFixed(1)})`);
{ const S = make(B, 7, true), md = S.boat.debug.model;
  check(Math.abs(md.captain.position.y - (0.78 + G.lift)) < 1e-9 && Math.abs(md.tiller.position.y - (0.9 + G.lift)) < 1e-9, `the helmsman sits at ${md.captain.position.y.toFixed(2)} m and the tiller at ${md.tiller.position.y.toFixed(2)} m, on her deck`);
  // ── her rig, as built ──
  check(G.masts.length === 4 && !G.masts[0].square && G.masts.slice(1).every((m) => m.square) && G.heads.length === 3 && G.sprit > 12, `a gaff spanker, three square-rigged masts and ${G.heads.join(', ')} on a ${G.sprit} m bowsprit and jib-boom`);
  check(G.masts.every((m, i) => !i || m.z > G.masts[i - 1].z + 10), `masts ${G.masts.map((m) => m.z.toFixed(1)).join(', ')} m from her stern post: room between them for the yards to brace`);
  const X = md.extra, Q = X.square;
  check(Q && Q.masts && Q.masts.length === 3 && Q.yards.isMesh && Q.sail.isMesh && Q.yards.parent === md.root && Q.sail.parent === md.root, 'all her yards are one mesh and all her square sails one more, on the boat itself');
  for (const m of G.masts.slice(1)) { const ys = m.square.yards;
    check(ys.length === 6 && ys.every((y, k) => !k || (y.h > ys[k - 1].h && y.half < ys[k - 1].half)), `${m.name}: ${ys.map((y) => y.name.replace(/^(Fore|Main|Mizzen) /, '')).join(', ')}, each yard higher and shorter: ${ys.map((y) => (2 * y.half).toFixed(1)).join(' / ')} m`); }
  const sq = G.masts.slice(1).flatMap((m) => squareSails(m)), area = sq.reduce((s, q) => s + q.area, 0);
  check(area > 900 && area < 1500, `${sq.length} square sails, ${area.toFixed(0)} m2 (the spanker ${(G.masts[0].area * 11.22).toFixed(0)} m2, the headsails ${(G.headArea.reduce((a, b) => a + b, 0) * 11.22).toFixed(0)} m2)`);
  let meshes = 0; md.root.traverse((o) => { if (o.isMesh && o.visible) meshes++; });
  check(meshes <= 30, `${meshes} meshes on the whole ship (the brigantine is held to 30)`);
  const tri = md.triangles;
  check(tri.near <= 100000 && tri.far <= 45000, `${tri.far} triangles drawn far off, ${tri.near} near (LINEUP's caps: 45,000 far, 100,000 near)`);
  { // and with every part that fits her at its best and every look (shipyard.js ?yard=barquefull, the frame budget's worst case)
    const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(B, k)) up[k] = Y.UPGRADES[k].levels.length;
    const F = make(B, 7, true), mf = F.boat.debug.model;
    refitBoatModel(mf, F.ocean.look, { tier: B, up, look: { figure: 1, pattern: 2, finish: 1, cloth: 1, rope: 1, boot: 1 }, cloth: 3 });
    const tf = mf.triangles; check(tf.near <= 100000 && tf.far <= 45000, `fully fitted: ${tf.far} triangles drawn far off, ${tf.near} near (the same caps)`); }
  // far off her square sails are drawn through a coarser grid of the same cloth (G.squareLod), one draw range or the other
  { const g = md.extra.square.sail.geometry, L = g.userData.lod, st = S.boat.debug.st, r0 = [g.drawRange.start, g.drawRange.count];
    st.far = true; S.step(0); const r1 = [g.drawRange.start, g.drawRange.count]; st.far = false; S.step(0); const r2 = [g.drawRange.start, g.drawRange.count];
    check(!!L && L.far > 0 && L.far * 4 <= L.near && r0 + '' === [0, L.near] + '' && r1 + '' === [L.near, L.far] + '' && r2 + '' === r0 + '', `her square sails near: ${L && L.near / 3} triangles; far off ${L && L.far / 3}, the same cloth (draw ranges ${r0} far off ${r1}, back ${r2})`); }
  // the watch braces every mast's yards to the wind: nearly square running before it, sharp up (as far as the shrouds allow)
  // on a reach, where her own speed brings the apparent wind forward; the other way on the other tack. (At 155 degrees she is
  // fast enough that the apparent wind is near the beam, so the running check is made at 165.)
  S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 2.88; S.hold(2.88, 40);
  let apart = 0, n1 = 0; const br1 = Q.masts.map(() => 0);   // (over 40 s, not one moment: the yards follow every shift of the wind)
  S.hold(2.88, 40, () => { const b = Q.masts.map((s) => s.brace); n1++; for (let i = 0; i < b.length; i++) br1[i] += Math.abs(b[i]); apart = Math.max(apart, Math.max(...b) - Math.min(...b)); }); for (let i = 0; i < br1.length; i++) br1[i] /= n1;
  check(apart < 0.2, `running, her three masts' yards lie together (at most ${apart.toFixed(2)} rad apart)`);
  S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 1.0; S.hold(1.0, 60); const br2 = Q.masts.map((s) => s.brace);
  const lim = G.masts[1].square.brace;
  check(br1.every((b) => Math.abs(b) < 0.45) && br2.every((b) => Math.abs(b) <= lim + 1e-6 && Math.abs(b) > lim - 0.05), `braced ${br1.map((b) => b.toFixed(2)).join(' / ')} rad running (165 degrees), ${br2.map((b) => b.toFixed(2)).join(' / ')} close reaching (at most ${lim})`);
  S.boat.heading = S.ocean.windAt(0).dir + Math.PI + 1.0; S.hold(-1.0, 60);
  check(Q.masts.every((s, k) => Math.sign(s.brace) === -Math.sign(br2[k])), `on the other tack the yards brace the other way (${Q.masts.map((s) => s.brace.toFixed(2)).join(' / ')})`);
  // the cloth and the yards follow each mast's brace in the boat's frame: the lee yardarm of the main course forward of the mast
  { const S2 = Q.masts[1], q = S2.Q.yards[0], p = new THREE.Vector3(-Math.sign(S2.brace) * q.half, q.h, S2.z[0]).applyMatrix4(new THREE.Matrix4().makeRotationY(S2.brace).premultiply(S2.frame));
    const pos = Q.yards.geometry.attributes.position; let best = Infinity; for (let i = S2.yv[0]; i < S2.yv[1]; i++) best = Math.min(best, Math.hypot(pos.getX(i) - p.x, pos.getY(i) - p.y, pos.getZ(i) - p.z));
    check(best < 0.4 && Math.abs(p.z - G.masts[2].z) > 4, `the main yard's lee arm is drawn where the brace puts it (${best.toFixed(2)} m), ${(p.z - G.masts[2].z).toFixed(1)} m from the mast`); }
  // at full brace every yardarm keeps clear of the lower shrouds (which stop the yards in a real ship)
  { let worst = Infinity, at = '';
    for (const S2 of Q.masts) for (const b of [lim, -lim]) {
      const M = new THREE.Matrix4().makeRotationY(b).premultiply(S2.frame), Fi = S2.frame.clone().invert();
      for (let k = 0; k < S2.Q.yards.length; k++) { const q = S2.Q.yards[k];
        for (let u = 0.03; u <= 1; u += 0.03) for (const sx of [1, -1]) {
          const p = new THREE.Vector3(sx * u * q.half, q.h, S2.z[k]).applyMatrix4(M).applyMatrix4(Fi);   // the yard's point in the mast's frame
          for (const l of S2.P.lines) { if (l[4] !== 'shroud' && l[4] !== 'topmast shroud') continue;
            const a = l[0], c = l[1], d = c.clone().sub(a), tt = Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / d.lengthSq())), dist = p.distanceTo(a.clone().addScaledVector(d, tt)) - q.r;
            if (dist < worst) { worst = dist; at = `${S2.m.name} ${q.name}`; } } } } }
    check(worst > 0.15, `braced hard round, every yard clears every shroud by 15 cm or more (closest ${worst.toFixed(2)} m: ${at})`); }
}
// ── the square sails' drive curve: the brigantine's ──
{ const P = T.square, Pb = TIERS[BR].square;
  check(P.close === Pb.close && P.free === Pb.free && P.run >= Pb.run && P.max === Math.PI / 2 && Math.abs(P.min - (Math.PI / 2 - G.masts[1].square.brace)) < 1e-9, `her square sails drive by the brigantine's curve (her run ${P.run}, the brigantine's ${Pb.run}: a long ship that runs on), braced as far as her shrouds allow`); }

// ── her handling in 14 knots of wind ──
if (!QUICK) {
  const s60 = speedAt(60), s135 = speedAt(135), s175 = speedAt(175), s21 = speedAt(135, W21), tt = halfTurn(), h14 = heelAt(W14), h21 = heelAt(W21), t90 = to90();
  check(s60 > 5 && s60 < 7, `${s60.toFixed(1)} knots at 60 degrees off the wind (target about 6)`);
  check(s135 > 13 && s135 < 15, `${s135.toFixed(1)} knots on a broad reach (target about 14)`);
  check(s175 > 11 && s175 < 13, `${s175.toFixed(1)} knots dead downwind (target about 12)`);
  check(s21 >= 16, `${s21.toFixed(1)} knots on a broad reach in 21 knots of wind (target 16 or more)`);
  check(tt > 25 && tt < 35, `half a turn from a beam reach in ${tt.toFixed(1)} s (target 25 to 35)`);
  check(t90 > 40 && t90 < 60, `90 % of full speed from rest after ${t90.toFixed(1)} s (target 40 to 60)`);
  check(h14 < 10 && h21 < 10, `heel close-hauled ${h14.toFixed(1)} degrees in 14 knots, ${h21.toFixed(1)} in 21 (under 10)`);
}
console.log(fails ? `${fails} check(s) failed` : 'every four-masted barque check passed');
process.exit(fails ? 1 : 0);
