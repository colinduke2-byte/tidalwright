// The junk-rigged trader against her character in docs/BOATS.md, headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/junk.mjs
// Her numbers (price, crew, slots, the biggest hold), her rows in the tables other modules keep by boat, her battened sails
// (the battens, the cloth between them, a reef that drops whole panels from the bottom, quickly and for little drive), her
// handling against the schooner and the gaff-rigged smack, and her derrick.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const { RIG, refitBoatModel, drawExtraRig } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const { TIERS, SLOTS, applyTune, createSailPlan, partFits, tierOf } = Y;
const JK = await import('../../junk.js');
const { ROW_TIERS } = await import('../../rowing.js');
const { LIVE_SLOTS } = await import('../../galley.js');
const { BOATS } = await import('../../mangroves.js');
const { litresFor } = await import('../../modes.js');
const { hasCabinFor } = await import('../../cabins.js');
const J = tierOf('junk'), SCH = tierOf('schooner'), SMK = tierOf('smack'), G = RIG[J], T = TIERS[J], { JUNK } = JK;
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), h = 1 / 30, KN = 1.943844;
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
  const step = (rudder, crewed = true) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder, trim: 0, crewed });
    if (model) drawExtraRig(boat.debug.model, boat.debug.st, boat.debug.mainClear, plan, h, t, 0.62, createMainClearance); };
  const hold = (twa, secs, rec) => { for (let n = 0; n < secs / h; n++) { const e = wrapPi(boat.twa - twa); step(Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate))); if (rec) rec(t); } };
  return { boat, ocean, plan, step, hold, get t() { return t; } };
}
function speedAt(tier, deg, wind = 7, reef = 0) {
  const S = make(tier, wind), a = deg * Math.PI / 180; S.boat.heading = S.ocean.windAt(0).dir + Math.PI - a; S.boat.reef = reef; S.plan.followReef(reef);
  S.hold(a, 80); let sum = 0, n = 0; S.hold(a, 40, () => { sum += S.boat.speed; n++; });
  return sum / n * KN;
}
function heelAt(tier, wind = 11) { const S = make(tier, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 0.9; S.hold(0.9, 60); let m = 0, n = 0; S.hold(0.9, 30, () => { m += Math.abs(S.boat.heel); n++; }); return m / n * 180 / Math.PI; }

// ── her numbers ──
check(T.id === 'junk' && J === TIERS.length - 1 - TIERS.slice(J + 1).length && G.junk && G.tier === J, `the junk-rigged trader is tier ${J} in shipyard.js TIERS and ship.js RIG (looked up by id)`);
check(T.price === 26000 && T.crew === 4 && T.lengthM === 16 && G.L === 16 && String(SLOTS[J]) === '4,3,4,4,5', `16 m, ${T.price} coins, crew ${T.crew}, slots ${SLOTS[J].join('/')}`);
{ const BR = tierOf('brig'), BQ = tierOf('barque'), others = (i) => i !== J && i !== BR && i !== BQ;   // (the brigantine and the barque, ships, carry more: tests/fleet/brig.mjs, barque.mjs)
  check(TIERS.every((t, i) => !others(i) || !(t.holdK >= T.holdK)), `the biggest hold of any boat short of a ship: ${T.holdK} times the sloop's (the next is ${Math.max(...TIERS.filter((t, i) => others(i)).map((t) => t.holdK || 1))})`); }
check(/\.$/.test(T.text) && !/[A-Z]{3}/.test(T.text) && T.text.length > 80, 'her shipyard listing is plain sentences');
check(ROW_TIERS[J] && ROW_TIERS[J].name === 'sweeps' && ROW_TIERS[J].pairs === 3, `she rows with ${ROW_TIERS[J] && ROW_TIERS[J].pairs} pairs of sweeps`);
check(BOATS[J] && Math.abs(BOATS[J].beam - T.beam) < 0.006 && BOATS[J].room > 9.3 && BOATS[J].room < 12.1, `mangrove canals: beam ${T.beam} m, she needs ${BOATS[J] && BOATS[J].room} m between the roots (Heron Run, 12.1 m, takes her; Firefly Reach, 9.3 m, does not)`);
check(LIVE_SLOTS[J] === JK.JUNK_LIVE && LIVE_SLOTS.every((n, i) => i === J || n < LIVE_SLOTS[J]), `her tanks hold ${LIVE_SLOTS[J]} live fish, the most of any boat`);
check(litresFor('junk') > 20 && hasCabinFor(J), `a water cask of ${litresFor('junk')} litres, and a poop cabin below`);
check(!partFits(J, 'crane') && !partFits(J, 'nest') && !partFits(J, 'platform') && T.derrickKg === JUNK.derrick.kg && T.derrickKg > 0,
  `her derrick lifts ${T.derrickKg} kg without the crane part; no crane, crow's nest or stern platform fits her (the derrick, the lug yards and the rudder are in their places)`);

// ── her rig ──
check(G.masts.length === 3 && G.masts.every((m) => m.junk && m.pole) && !G.heads.length && !G.sprit, 'three unstayed pole masts, a battened lug sail on each, no headsails and no bowsprit');
{ const main = G.masts[1], area = G.masts.reduce((s, m) => s + m.sailM2, 0);
  check(G.masts.every((m) => m.junk.n === JUNK.panels && m.junk.len.length === JUNK.panels + 1), `each sail has ${JUNK.panels} panels between ${JUNK.panels + 1} battens (the boom and the yard are the first and the last)`);
  check(G.masts.every((m) => m.junk.zf > 0.1 * m.boom && m.junk.zf < 0.25 * m.boom), `balanced: ${(100 * main.junk.zf / main.boom).toFixed(0)} % of each sail is ahead of its mast`);
  check(area > 40 && area < 70 && main.sailM2 > 2 * G.masts[0].sailM2, `sail area ${area.toFixed(1)} m2, the mainsail ${main.sailM2.toFixed(1)}`);
  // the battens fan: the lower ones lie parallel to the boom, the upper ones steepen to the yard
  const b = JK.junkBattens(main, 0), n = JUNK.panels; let par = true, fan = true;
  for (let k = 1; k <= n; k++) { if (k <= JUNK.par && Math.abs(b.a[k] - b.a[0]) > 1e-9) par = false; if (k > JUNK.par && !(b.a[k] > b.a[k - 1] + 0.02)) fan = false; if (!(b.y[k] > b.y[k - 1] + 0.3)) fan = false; }
  check(par && fan, `the lower ${JUNK.par} battens lie parallel to the boom and the upper ${n - JUNK.par} fan up to the yard, peaked ${(b.a[n] * 180 / Math.PI).toFixed(0)} degrees`);
}

// ── the reef: whole panels from the bottom ──
check([0, 1, 2, 3].every((r) => Math.abs(JK.panelsDown([0, 0.16, 0.3, 0.44][r], 1) - JUNK.reefPanels[r]) < 1e-9) && JK.panelsDown(0, 0) === JUNK.panels && String(JUNK.reefPanels) === '0,1,2,3',
  'each reef drops one more panel; lowered, all six are down');
{ const m = G.masts[1], full = JK.junkBattens(m, 0, { y: [], a: [], o: [] }), r2 = JK.junkBattens(m, 2, { y: [], a: [], o: [] });
  check(r2.o[1] === 0 && r2.o[2] === 0 && r2.o[3] === 1 && r2.o[6] === 1 && Math.abs(r2.y[2] - r2.y[0] - 2 * JUNK.stack) < 1e-9 && Math.abs((full.y[6] - r2.y[6]) - (full.y[2] - full.y[0] - 2 * JUNK.stack)) < 1e-9,
    `two reefs: the two lowest battens lie on the boom (${(100 * JUNK.stack).toFixed(1)} cm apart), every panel above is untouched and the yard is ${(full.y[6] - r2.y[6]).toFixed(2)} m lower`);
  const half = JK.junkBattens(m, 0.5, { y: [], a: [], o: [] });
  check(half.o[1] === 0.5 && half.o[2] === 1 && half.y[1] < full.y[1] && half.y[1] > r2.y[1], 'between two reefs only the lowest set panel is folding'); }
check(T.tune.reefRate >= 3 && T.tune.reefArea.every((a, i) => a >= [1, 0.8, 0.6, 0.38][i]) && T.tune.reefArea[3] > 0.38, `a reef goes in ${T.tune.reefRate} times as fast as a soft sail's and leaves ${T.tune.reefArea.map((a) => Math.round(a * 100)).join(' / ')} % of the sail (a soft sail 100 / 80 / 60 / 38)`);

// the real boat: reef her under way, time the panels coming down, look at the cloth and the battens
{ const S = make(J, 7, true), b = S.boat, a = 1.6; b.heading = S.ocean.windAt(0).dir + Math.PI - a; S.hold(a, 20);
  const X = b.debug.model.extra, booms = X.booms;
  check(booms.length === 3 && booms.every((bm) => bm.sail.visible && Math.abs(bm.down) < 1e-6) && !!X.battens, 'under way: three sails set full, the battens drawn');
  b.reef = 1; S.plan.followReef(1); let tJ = 0; while (booms[1].down < 0.98 && tJ < 60) { S.hold(a, h); tJ += h; }
  const S2 = make(SCH, 7), b2 = S2.boat; b2.heading = S2.ocean.windAt(0).dir + Math.PI - a; S2.hold(a, 20); b2.reef = 1; S2.plan.followReef(1); let tS = 0; while (b2.debug.st.reefF < 0.98 * 0.16 && tS < 60) { S2.hold(a, h); tS += h; }
  check(tJ < 0.4 * tS && tJ < 2.5, `one pull: her first panel is down in ${tJ.toFixed(1)} s (the schooner's first reef takes ${tS.toFixed(1)} s)`);
  b.reef = 2; S.plan.followReef(2); S.hold(a, 8);
  let bad = 0, folded = true, topOk = true;
  for (const bm of booms) { const P = bm.sail.geometry.attributes.position.array, g = bm.m.junk, per = 18 / g.n, row = (i) => P[(i * 13) * 3 + 1];
    for (const v of P) if (!Number.isFinite(v)) bad++;
    if (!(row(Math.round(2 * per)) - row(0) < 2 * JUNK.stack + 0.01)) folded = false;                 // the two lowest panels lie on the boom
    if (!(Math.abs((row(18) - row(Math.round(2 * per))) - (g.ys[g.n] - g.ys[2])) < 0.02)) topOk = false;   // the four above stand at their full height
    if (Math.abs(bm.down - 2) > 0.02) folded = false; }
  check(!bad && folded && topOk, 'two reefs on the real sails: the cloth of the two lowest panels lies folded on the boom, the four above are full, no bad numbers');
  check(Math.abs(b.debug.st.reefA - T.tune.reefArea[2]) < 0.01, `her drive with two reefs is ${(100 * b.debug.st.reefA).toFixed(0)} % of full sail`);
  for (let n = 0; n < 6 / h; n++) S.step(0, false);
  check(booms.every((bm) => bm.down > JUNK.panels - 0.05), 'with nobody aboard her sails come down: every panel is stacked on its boom');
}

// ── her handling (7 m/s of wind) ──
{ const A = [60, 90, 120, 150], pj = A.map((d) => speedAt(J, d)), ps = A.map((d) => speedAt(SCH, d)), j45 = speedAt(J, 45), k45 = speedAt(SMK, 45), kBest = Math.max(...[60, 90, 120].map((d) => speedAt(SMK, d)));
  const best = Math.max(...pj);
  check(pj.every((v, i) => v < ps[i]), `slower than the schooner at TWA ${A.join('/')}: ${pj.map((v) => v.toFixed(1)).join('/')} kn against ${ps.map((v) => v.toFixed(1)).join('/')}`);
  check(pj[3] > 0.85 * ps[3] && pj[3] > 0.8 * best, `decent off the wind: ${pj[3].toFixed(1)} kn at TWA 150, ${(100 * pj[3] / ps[3]).toFixed(0)} % of the schooner's and ${(100 * pj[3] / best).toFixed(0)} % of her own best`);
  check(j45 / best < k45 / kBest, `points lower than a gaff rig: at TWA 45 she makes ${(100 * j45 / best).toFixed(0)} % of her best speed, the gaff smack ${(100 * k45 / kBest).toFixed(0)} %`);
  check(Math.abs(best - T.stats.speed) < 0.35, `her listed speed ${T.stats.speed} kn is her measured best ${best.toFixed(1)}`);
  const hj = heelAt(J), hs = heelAt(SCH); check(hj < 0.8 * hs, `steady: she heels ${hj.toFixed(1)} degrees close-hauled in 11 m/s (the schooner ${hs.toFixed(1)})`);
  const r2 = speedAt(J, 90, 7, 2), s2 = speedAt(SCH, 90, 7, 2); check(r2 / pj[1] > s2 / ps[1], `two reefs cost her ${(100 - 100 * r2 / pj[1]).toFixed(0)} % of her speed on a reach (the schooner ${(100 - 100 * s2 / ps[1]).toFixed(0)} %)`);
}
console.log(fails ? `${fails} FAILED` : 'every junk check passed');
process.exit(fails ? 1 : 0);
