// Boarding ladders (ladders.js), no browser: node --import ./tests/zone/on-index.mjs tests/boats/ladders-node.mjs [tiers] [--quick]
// For every boat in the shipyard: her rail's height over the water and the kind of boarding she gets (a ladder for a rail over
// 0.6 m); the ladder hangs from her rail into the water and touches nothing but her hull; and the climb from the water to the
// deck never passes through her. A climb is checked from swimmers all round her (those within reach of a ladder): the feet's path
// (the swim along her side at the swimmer's height, up the ladder, over the rail, down onto the deck) and the chest's path a metre
// over the feet while on the ladder and over the rail, against every triangle of her hull, houses and fittings. The same at 15
// degrees of heel each way and 4 degrees of pitch (the water then lies differently against her: the swim is re-levelled), and
// with every part fitted (her dive platform among them). Also: the way down the ladder, the jump over the side from her deck, and the
// climb from a dock 1.15 m above the water. Prints one line per boat and ALL PASS, or FAIL lines and exits 1.
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const L = await import('../../ladders.js');
const { SLOOP_DECK } = await import('../../crew.js');
const args = process.argv.slice(2), QUICK = args.includes('--quick');
const only = args.find((a) => /^[a-z,]+$/.test(a) && !a.startsWith('-'));
const src = readFileSync(new URL('../ship/clip.mjs', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('  // Parts fixed to one another on purpose'), src.indexOf('  const out = [];'));
const lib = new Function('THREE', block + '\nreturn { trisOf, partsOf, grid, clash, where, segTri, inv };')(THREE);
let fails = 0, steps = 0, noStep = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; if (!pass || process.env.V) console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${info}]` : ''}`); };

const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model, root = model.root;
const EXPECT = { transom: ['sloop', 'cutter', 'schooner', 'classic', 'catamaran', 'ketch', 'yacht'], side: ['smack', 'lugger', 'junk'], pilot: ['brig', 'barque'], roll: ['dinghy', 'skiff', 'outrigger', 'fjordboat'] };

// Her triangles in boat space, by part, without what moves or is not solid (sails, booms, the helmsman) and without her ladders.
function boatTris() {
  root.updateMatrixWorld(true); lib.inv.copy(root.matrixWorld).invert();
  const parts = {}, skip = new Set([model.captain, model.boomPivot, model.hidden, model.rig, model.jib, ...(model.extra?.booms || []).map((b) => b.pivot)]);
  const visit = (o) => {
    if (skip.has(o) || !o.visible || o.name === 'tw-ladder' || o.name === 'tw-boardladders') return;
    if (o.isMesh && !/sail|glass|telltale/.test(o.name || '')) lib.partsOf(o, o.name || 'untagged', parts);
    for (const c of o.children) visit(c);
  };
  for (const c of root.children) visit(c);
  for (const k of Object.keys(parts)) if (/^(mast|shrouds|stays|backstay|bobstay|whiskers|sprit|boom|gaff|yards?$|character|captain|ship-sails|ship-square)/.test(k)) delete parts[k];
  const all = []; for (const k of Object.keys(parts)) for (const t of parts[k]) { t.part = k; all.push(t); }
  return { parts, all, g: lib.grid(all) };
}
// A segment against the grid: the first triangle it passes through (its part's name), or null.
function segHit(G, a, b) {
  const C = G.C, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (C * 0.5))), seen = new Set();
  for (let i = 0; i <= n; i++) {
    const f = i / n, x = Math.floor((a[0] + (b[0] - a[0]) * f) / C), y = Math.floor((a[1] + (b[1] - a[1]) * f) / C), z = Math.floor((a[2] + (b[2] - a[2]) * f) / C);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const c = G.G.get((x + dx) + ',' + (y + dy) + ',' + (z + dz)); if (!c) continue;
      for (const k of c) { if (seen.has(k)) continue; seen.add(k); const t = G.ts[k]; if (lib.segTri(a[0], a[1], a[2], b[0], b[1], b[2], t)) return t.part + ` near (${a.map((q) => q.toFixed(2)).join(', ')})`; }
    }
  }
  return null;
}
// The water's height in boat space at boat-space (x, z) when she lies heeled and pitched (world: still water at y = 0).
const Q = new THREE.Quaternion(), Qi = new THREE.Quaternion(), E = new THREE.Euler(), v = new THREE.Vector3();
function waterY(x, z) {   // the boat-space y whose world height is y0 - 0.1 (a swimmer's root), along the boat-space vertical
  v.set(x, 0, z).applyQuaternion(Q); const y0 = v.y; v.set(0, 1, 0).applyQuaternion(Q); return (-0.1 - y0) / v.y;
}
// Check one route: feet from the first point to the deck head, and the chest (feet + 1.1 m, world up) on the ladder and over.
function checkRoute(G, R, label) {
  const pts = R.pts.map((p) => [p.x, p.w ? waterY(p.x, p.z) : p.y + 0.06, p.z]);   // (feet on a deck or a rung stand on it: checked 6 cm up)
  const iHead = R.pts.findIndex((p, i) => i > 0 && Math.abs(p.x - R.P.head[0]) < 1e-6 && Math.abs(p.z - R.P.head[2]) < 1e-6 && Math.abs(p.y - R.P.head[1]) < 1e-6);
  const end = iHead > 0 ? iHead : pts.length - 1;
  v.set(0, 1.1, 0).applyQuaternion(Qi); const up = [v.x, v.y, v.z];
  for (let i = 1; i <= end; i++) {
    const a = pts[i - 1], b = pts[i], h = segHit(G, a, b);
    if (h) return `${label}: the feet pass through ${h}`;
    // (on the ladder the body leans with her, player.js tiltWithBoat: its chest is up her mast; over her rail, straight up)
    const cu = R.pts[i].u <= L.BOARD.U.top + 1e-6 ? [0, 1.1, 0] : up;
    if (!R.pts[i].w && !R.pts[i - 1].w && i < end) { const h2 = segHit(G, [a[0] + cu[0], a[1] + cu[1], a[2] + cu[2]], [b[0] + cu[0], b[1] + cu[1], b[2] + cu[2]]); if (h2) return `${label}: the chest passes through ${h2}`; }
  }
  // the walk on deck from the head to the helm keeps off her houses (crew.js keeps a walker off them the same way)
  for (let i = end + 1; i < pts.length; i++) {
    if (L.walkBlocked(R.plan, pts[i - 1][0], pts[i - 1][2], pts[i][0], pts[i][2])) return `${label}: the walk aft crosses a house`;
    // (stepping over a coaming or a seat; the last 0.45 m is sitting down on the helm seat, the seat clip's own move)
    let b = pts[i]; if (i === pts.length - 1) { const a = pts[i - 1], d = Math.hypot(b[0] - a[0], b[2] - a[2]); if (d <= 0.5) continue; const f = 1 - 0.45 / d; b = [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)]; }
    const h = segHit(G, pts[i - 1], b); if (h) return `${label}: the feet pass through ${h} on the walk aft`;
  }
  return null;
}

const rows = [];
const tiers = Y.TIERS.map((T, i) => i).filter((i) => !only || only.split(',').includes(Y.TIERS[i].id));
for (const tier of tiers) {
  const id = Y.TIERS[tier].id, G = RIG[tier];
  for (const fit of QUICK ? ['bare'] : ['bare', 'full']) {
    const up = {}; if (fit === 'full') for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    if (tier || fit === 'full') refitBoatModel(model, ocean.look, { tier, up, look: { name: 'Sea Otter' } });
    const deck = tier ? G.deck : SLOOP_DECK;
    // the sloop's own ladder (player.js) as the game hangs it
    let own = boat.group.getObjectByName('tw-ladder'); if (!own) { own = new THREE.Group(); own.name = 'tw-ladder'; own.position.set(0.5, 0.78, -3.37); boat.group.add(own); }
    const t0 = performance.now();
    const plan = L.fitBoarding(boat, model, { G, tierId: id, deck, up, helmY: G.small || G.lift ? model.captain.position.y + 0.02 : 0.8 });
    const ms = performance.now() - t0;
    { // the same plan while she is far off and her detail is hidden (ocean.js's level of detail)
      model.detail.visible = false;
      const far = L.planBoarding({ root: model.root, G, tierId: id, deck, up, helm: plan.helm, skip: [model.captain, model.boomPivot, model.hidden, model.rig, model.jib, ...(model.extra?.booms || []).map((b) => b.pivot)], lod: [model.detail], sloopLadder: plan.points[0] && id === 'sloop' ? { z: own.position.z, y: own.position.y } : null });
      model.detail.visible = true;
      ok(`${id} ${fit}: the same plan when her detail is hidden`, JSON.stringify(far.points.map((P) => P.line)) === JSON.stringify(plan.points.map((P) => P.line)) && far.kind === plan.kind);
    }
    const want = Object.keys(EXPECT).find((k) => EXPECT[k].includes(id));
    ok(`${id} ${fit}: boarding kind ${want}`, plan.kind === want, plan.kind);
    ok(`${id} ${fit}: a ladder when her rail is over ${L.BOARD.ROLL_MAX} m, a roll-in under it`, plan.kind === 'roll' ? plan.freeboard <= 0.66 : plan.freeboard > L.BOARD.ROLL_MAX, plan.freeboard.toFixed(2));
    ok(`${id} ${fit}: planned in under 200 ms`, ms < 200, ms.toFixed(0));   // (once per refit: a boat bought, changed or fitted)
    if (plan.kind !== 'roll') {
      const at = L.BOARD.AT[id], nWant = plan.kind === 'transom' ? 1 : at ? at.sides.length : 2;
      ok(`${id} ${fit}: ${plan.kind === 'transom' ? 'one ladder' : at ? 'her ladder where she has her place for it' : 'one each side'}`, plan.points.length === nWant, plan.notes.join('; '));
      if (at) for (const P of plan.points) ok(`${id} ${fit} ${P.id}: within 3 m of z ${at.z}`, at.sides.includes(P.side) && Math.abs(P.ladder.z - at.z) < 3, P.ladder.z.toFixed(2));
      const lad = boat.group.getObjectByName('tw-boardladders');
      ok(`${id} ${fit}: her ladders are drawn, and the sloop's old wooden one is hidden`, (lad.children.length > 0 || plan.points.every((P) => P.ladder.none)) && !own.visible);
      const R0p = plan.prof;
      for (const P of plan.points) {
        ok(`${id} ${fit} ${P.id}: the climb starts in the water, and the ladder reaches under it (on a dive platform: from its boards)`, P.line[0][1] < -0.3 && P.ladder.foot < (P.platform ? 0.9 : -0.3), `${P.line[0][1].toFixed(2)} ${P.ladder.foot}`);
        { const rail = R0p.at(R0p.top, P.ladder.z, 0.3); ok(`${id} ${fit} ${P.id}: its head is at her rail`, P.ladder.top > rail - 0.15 && P.ladder.top < rail + 0.25, `${P.ladder.top.toFixed(2)} rail ${rail.toFixed(2)}`); }
        if (!P.ladder.none) { const R = P.ladder.rungs, gaps = R.slice(1).map((r, i) => r[1] - R[i][1]); ok(`${id} ${fit} ${P.id}: rungs ${L.BOARD.RUNG} m apart, ${L.BOARD.WIDTH} m wide, the top one within a rung of her rail`, R.length >= (P.platform ? 1 : 2) && gaps.every((d) => Math.abs(d - 0.3) < 0.02) && L.BOARD.WIDTH >= 0.4 && L.BOARD.WIDTH <= 0.45 && P.ladder.top - R[R.length - 1][1] <= 0.34, gaps.map((d) => d.toFixed(2)).join(' ')); }
        // nothing of it floats or sinks into her: each rung of a rope ladder just off her side where she bulges, or hanging plumb under her rail
        if (P.kind !== 'transom') { const off = P.ladder.rungs.map((r) => Math.abs(r[0]) - Math.max(...[-0.22, 0, 0.22].map((dz) => L.sideAt(plan, P.side, r[1], r[2] + dz))));
          ok(`${id} ${fit} ${P.id}: it lies against her side (each rung 4 to 5 cm off it, or plumb under her rail)`, P.ladder.rungs.every((r, k) => off[k] > 0.035 && (off[k] < 0.055 || Math.abs(Math.abs(r[0]) - Math.abs(P.ladder.x)) < 1e-6)), off.map((d) => d.toFixed(2)).join(' ')); }
      }
    }
    const T = boatTris();
    // the ladder touches nothing but the hull it hangs on
    const lad = boat.group.getObjectByName('tw-boardladders');
    if (lad && lad.children.length) {
      const lt = []; lib.inv.copy(root.matrixWorld).invert(); for (const m of lad.children) lib.trisOf(m, 0, Infinity, lt);
      for (const k of Object.keys(T.parts)) {
        if (/^(hull|cap|bulwark|hulls.*)$/.test(k)) continue;
        const n = lib.clash(lt, lib.grid(T.parts[k])); ok(`${id} ${fit}: her ladders clear of ${k}`, n === 0, `${n} triangles${lib.where()}`);
      }
    }
    // climbs from all round her, at rest and heeled
    let routes = 0, worst = 0, jumps = 0, jumpsAll = 0;
    const R0 = plan.prof, mid = (R0.zAft + R0.zFwd) / 2, halfL = (R0.zFwd - R0.zAft) / 2;
    const starts = [];
    for (let k = 0; k < (QUICK ? 10 : 20); k++) { const a = (k / (QUICK ? 10 : 20)) * Math.PI * 2; starts.push([Math.sin(a) * (R0.at(R0.low, mid, halfL) + 1.6), mid + Math.cos(a) * (halfL + 1.6)]); }
    for (const P of plan.points) for (const dz of [-1.5, 1.5]) starts.push([P.approach[0] + P.out[0] * 2, P.approach[2] + P.out[1] * 2 + dz]);   // (by each ladder: a long ship's are far from her ends)
    for (const [fx, fz] of [[R0.at(R0.low, -2, 0.3) + 1.5, -2], [-(R0.at(R0.low, -2, 0.3) + 1.5), -1], [0.4, R0.zAft - 1.3]]) starts.push([fx, fz]);
    for (const [hx, hp] of [[0, 0], [15, 0], [-15, 0], [0, 4], [10, -3]]) {
      if (QUICK && hx === 10) continue;
      E.set(hp * Math.PI / 180, 0, hx * Math.PI / 180, 'YXZ'); Q.setFromEuler(E); Qi.copy(Q).invert();
      for (const [fx, fz] of starts) {
        const n = L.nearestPoint(plan, fx, fz); if (!n || n.len > L.BOARD.REACH) continue;
        for (const target of [nearHelm(n.P) ? { x: 0, z: -2.15, y: plan.helm.y } : null, null]) {   // (a ship's ladder far from her helm: aboard at its head, as player.js does)
          const R = L.boardRoute(plan, { x: fx, y: 0, z: fz }, true, target); R.plan = plan; routes++;
          const bad = checkRoute(T.g, R, `${id} ${fit} heel ${hx} pitch ${hp} from (${fx.toFixed(1)}, ${fz.toFixed(1)}) to ${target ? 'the helm' : 'the ladder head'}`);
          ok(bad || `${id} climb`, !bad); if (bad) break;
          worst = Math.max(worst, R.len);
        }
      }
    }
    ok(`${id} ${fit}: climbs checked`, routes >= (plan.kind === 'transom' ? 4 : 8), routes);
    // down the ladder into the water, and a jump over the side from her deck
    Q.identity(); Qi.identity();
    for (const P of plan.points) {
      const D = L.descendRoute(plan, nearHelm(P) ? { x: 0, y: plan.helm.y, z: -2.15 } : { x: P.head[0], y: P.head[1], z: P.head[2] }, P); D.plan = plan; D.pts.reverse();
      const bad = checkRoute(T.g, D, `${id} ${fit} down the ${P.id} ladder`); ok(bad || 'down', !bad);
    }
    for (const side of [1, -1]) for (const z of [-1.8, mid]) {
      // from a place on deck where one can stand (nothing over the deck there), as near her rail as there is one
      const z2 = clamp(z, deck.zmin, deck.zmax - 0.5), w = plan.deck.w(z2), fy = plan.deck.y(z2);
      let sx = null; for (let x = w - 0.15; x >= 0; x -= 0.05) if (!plan.deck.inBox(side * x, z2, 0.05) && plan.col.topNear(side * x, z2, 0.12, fy + 1.9, fy + 0.04) === -Infinity) { sx = side * x; break; }
      if (sx === null) continue;
      const from = { x: sx, y: fy, z: z2 }, J = L.jumpRoute(plan, from, side);
      const segs = [];
      if (!J) { const p = L.plainJump(from, side, 16); for (let k = 1; k < p.length; k++) segs.push([p[k - 1], p[k]]); }
      else for (let i = 1; i < J.length; i++) {   // the route's arcs, sampled
        const a = J[i - 1], b = J[i], arc = b.arc || 0;
        for (let k = 0; k < 8; k++) { const f0 = k / 8, f1 = (k + 1) / 8;
          segs.push([[lerp(a.x, b.x, f0), lerp(a.y, b.y, f0) + 4 * f0 * (1 - f0) * arc + (i === 1 && k === 0 ? 0.12 : 0), z2], [lerp(a.x, b.x, f1), lerp(a.y, b.y, f1) + 4 * f1 * (1 - f1) * arc, z2]]); }
      }
      let h = null; for (const [a, b] of segs) if ((h = segHit(T.g, a, b))) break;
      ok(`${id} ${fit}: the jump over the ${side > 0 ? 'port' : 'starboard'} side at z ${z2.toFixed(1)} clears her${J ? ' (from her rail)' : ''}`, !h, h || '');
      const land = segs[segs.length - 1][1]; ok(`${id} ${fit}: the jump lands clear of her`, Math.abs(land[0]) > R0.at(R0.low, z2, 0.6) + 0.4, land[0].toFixed(2));
      jumps += J ? 1 : 0; jumpsAll++;
    }
    // from a dock alongside, 1.15 m over the water, beside the ladder (or amidships for a roll-in)
    {
      const P = plan.kind === 'roll' ? null : plan.points[0], dz = P ? P.line[0][2] : mid, side = P ? (P.kind === 'transom' ? 1 : P.side) : -1;
      const fx = P && P.kind === 'transom' ? P.line[0][0] : side * (R0.at(R0.low, dz, 0.5) + 0.7), fz = P && P.kind === 'transom' ? R0.zAft - 0.9 : dz;
      const R = L.boardRoute(plan, { x: fx, y: 1.15, z: fz }, false, nearHelm(P) ? { x: 0, z: -2.15, y: plan.helm.y } : null); R.plan = plan;
      const bad = checkRoute(T.g, R, `${id} ${fit} from a dock`); ok(bad || 'dock', !bad);
    }
    // on foot from a quay alongside, wherever he stands: a step over her rail there (ladders.js quayStep), never through her
    for (const side of [1, -1]) for (const f of [-0.3, -0.1, 0.1, 0.3]) {
      const z = mid + f * 2 * halfL, helm = { x: 0, z: -2.15, y: plan.helm.y }, from = { x: side * (R0.at(R0.side, z, 0.4) + 0.7), y: 1.15, z }, q = L.quayStep(plan, from, plan.helm); if (!q) { noStep++; continue; }
      const far = Math.hypot(q.head[0], q.head[2] + 2.15) > L.BOARD.QUAY_FAR, R = L.boardRoute(plan, from, false, far ? { x: q.head[0], y: q.head[1], z: q.head[2] } : helm); R.plan = plan; steps++;
      ok(`${id} ${fit}: from a quay he steps over her rail where he stands`, R.P.quay && R.P.side === side);
      const bad = checkRoute(T.g, R, `${id} ${fit} from a quay (${from.x.toFixed(1)}, ${z.toFixed(1)})`); ok(bad || 'quay', !bad);
    }
    rows.push(`${id.padEnd(10)} ${fit.padEnd(4)} ${plan.kind.padEnd(8)} rail ${plan.freeboard.toFixed(2)} m  ${plan.kind === 'roll' ? `rolls in z ${plan.rollZ.map((q) => q.toFixed(1)).join('..')}` : plan.points.map((P) => `${P.id} z ${P.line[0][2].toFixed(1)}`).join(', ')}  ${routes} climbs, longest ${worst.toFixed(1)} m, ${jumps} of ${jumpsAll} jumps from the rail`);
  }
}
function lerp(a, b, t) { return a + (b - a) * t; }
function nearHelm(P) { return !P || Math.hypot(P.head[0], P.head[2] + 2.15) <= L.BOARD.LONG_WALK; }
function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
for (const r of rows) console.log(r);
console.log(`from a quay: ${steps} steps over her rail, ${noStep} places without one (her side is too high there, or fittings are in the way: her ladder)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
