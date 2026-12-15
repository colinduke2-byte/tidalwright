// Headless clip check for any boat, the big ones included: node tests/ship/big-clip-node.mjs 9 [--quick] [--stowed] [--lv=N] [--twa=38,45] [--turns] [--fine]
// Like tests/ship/small-clip-node.mjs it runs the geometry code of tests/ship/clip.mjs itself (the block from MOUNTS to the
// islands function is read from that file, so there is one set of rules) on models built in node; here every sail of a
// big boat (the booms of the other masts, the headsails, the topsails, the furled bundles) is drawn by ship.js
// drawExtraRig through the boat's sail plan, as shipyard.js draws it. --stowed adds the case at anchor with the sails down.
// After the points of sail it puts her through a tack and a gybe, both ways, and checks several moments on the way (the boom
// and the helmsman, who move across together, are read where they are each time); --turns runs only those, --fine samples them densely.
// The browser test clip.mjs stays the one that counts: this one is for the cloud computer, which has no browser.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const { RIG, refitBoatModel, drawExtraRig, sailNormals } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const args = process.argv.slice(2), QUICK = args.includes('--quick'), STOWED = args.includes('--stowed'), TURNS = args.includes('--turns'), FINE = args.includes('--fine');
const LV = +(args.find((a) => a.startsWith('--lv='))?.slice(5) || 9);   // --lv=N: no part above level N, as in clip.mjs
const tiers = (args.find((a) => /^\d+(,\d+)*$/.test(a)) || '9').split(',').map(Number);
const src = readFileSync(new URL('./clip.mjs', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('  // Parts fixed to one another on purpose'), src.indexOf('  const out = [];'));
const lib = new Function('THREE', block + '\nreturn { mounted, trisOf, partsOf, grid, clash, where, islands, overlap, box, boxOf, inv, segTri, setAt: (v) => { clash.at = v; } };')(THREE);
const { mounted, trisOf, partsOf, grid, clash, where, islands, overlap, inv } = lib;
let bad = 0;
for (const tier of tiers) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 7, wave: 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model, root = model.root;
  const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Math.min(LV, Y.UPGRADES[k].levels.length);
  refitBoatModel(model, ocean.look, { tier, up: { ...up, cloth: 3 }, look: { pattern: 2, name: 'Sea Otter' } });
  Y.applyTune(boat, tier, up); const plan = Y.createSailPlan(boat, tier);
  const mc = boat.debug.mainClear;
  if (RIG[tier].clear === 'free' && mc) { mc.boom = (a) => a; mc.fit = (m) => sailNormals(m); }
  // adv(s): s seconds of play; steer(k, n): before each frame, sets the heading (a turn driven at a set pace) and returns the rudder
  let t = 0; const adv = (s, steer = null) => { for (let n = 0; n < Math.round(s * 30); n++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = 1 / 30;
    const rudder = steer ? steer(n) : 0;
    boat.update(1 / 30, t, { rudder, trim: 0, crewed: true }); drawExtraRig(model, boat.debug.st, mc || null, plan, 1 / 30, t, 0.62, createMainClearance); } };
  boat.speed = 0; adv(0.5);
  root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
  const parts = {};
  for (const c of root.children) {
    if (c === model.boomPivot || model.extra?.booms?.some((bb) => bb.pivot === c) || c === model.hidden) continue;
    if (c === model.captain) { c.traverse((o) => { if (o.isMesh && o.visible) (parts.captain ||= []).push(...trisOf(o)); }); continue; }
    if (c === model.tiller) { c.traverse((o) => { if (o.isMesh) (parts.tiller ||= []).push(...trisOf(o)); }); continue; }
    if (!c.isMesh || !c.visible && c !== model.detail) continue;
    if (c.geometry.type === 'PlaneGeometry') { (parts.plate ||= []).push(...trisOf(c)); continue; }
    if (c.material === model.navMat) { (parts.nav ||= []).push(...trisOf(c)); continue; }
    if (c.material === model.lanternMat) { (parts.glass ||= []).push(...trisOf(c)); continue; }
    if (c.userData.parts) partsOf(c, c.name || 'untagged', parts);
    for (const k of c.children) if (k.isMesh && k.visible && k.userData.parts) partsOf(k, k.name || 'untagged', parts);   // (a ship's boat's detail rides on its mesh)
  }
  const names = Object.keys(parts).filter((k) => parts[k].length), grids = {};
  for (const k of names) grids[k] = grid(parts[k]);
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = names[i], c = names[j];
    if (mounted(a, c) || !overlap(grids[a].box, grids[c].box)) continue;
    lib.setAt(null); const n = clash(parts[a], grids[c]), at = where();
    if (n) { bad++; console.log(`tier ${tier} static  ${a} x ${c}: ${n} triangles${at}`); }
  }
  for (const isl of islands(parts, names)) { bad++; console.log(`tier ${tier} float   ${isl.names.join('+')}: ${isl.n} triangles hang free near (${isl.at.map((q) => q.toFixed(2)).join(', ')})`); }
  // sailing: every sail and boom (and the furled bundles) over the points of sail, both tacks, the sheet range and the reefs
  const worst = new Map(), wdir = ocean.windAt(0).dir;
  const twaArg = args.find((a) => a.startsWith('--twa='))?.slice(6).split(',').map(Number);
  const twas = twaArg || (QUICK ? [38, 45, 90, 150] : [38, 45, 60, 90, 120, 150, 178]), sheets = QUICK ? [null, 1.5] : [null, 0.13, 0.6, 1.0, 1.5], reefs = QUICK ? [0, 3] : [0, 1, 2, 3];
  const offs = plan ? (QUICK ? [0, 0.9] : [0, -0.7, 0.9]) : [0];
  const cases = [];
  for (const side of [1, -1]) for (const twa of twas) for (const sheet of sheets) for (const off of offs) for (const reef of reefs) if (!(off !== 0 && (sheet === null || reef))) cases.push([side, twa, sheet, off, reef]);
  if (TURNS) cases.length = 0;   // --turns: only the tack and the gybe
  if (STOWED) cases.push([0, 90, null, 0, 0]);
  // Through a tack and a gybe (both ways, full and reefed): the boat put on the first tack, then turned at a steady rate
  // (TURN s for the whole turn, the speed held) and sampled at several moments on the way, while the boom crosses.
  // --fine: every 2.5 % from 20 % to the end (33 moments a turn; slow, and it still finds a few clashes: docs/BACKLOG.md)
  const TURN = 4, moments = FINE ? Array.from({ length: 33 }, (_, i) => 0.2 + i * 0.025) : QUICK ? [0.4, 0.5, 0.6, 0.75] : [0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1];
  const turns = []; if (!twaArg) for (const [kind, twa] of [['tack', 45], ['gybe', 150]]) for (const side of [1, -1]) for (const reef of QUICK ? [0] : [0, 3]) turns.push([kind, twa, side, reef]);
  for (const [side, twa, sheet, off, reef] of cases) {
    const stowed = side === 0;
    boat.position.set(0, 0, 0); boat.speed = stowed ? 0 : 3; boat.heading = wdir + Math.PI + (side || 1) * twa * Math.PI / 180;
    boat.autoTrim = sheet === null; if (sheet !== null) boat.sheet = sheet;
    boat.reef = reef; if (plan) { plan.followReef(reef); for (const g of plan.groups) g.off = off; }
    if (stowed) { boat.restoreRig({ anchor: 1 }); adv(3); } else adv(4);
    if (sheet !== null) boat.sheet = sheet;
    check(`${side > 0 ? 'stbd' : 'port'} tack twa ${twa} sheet ${sheet === null ? 'auto' : sheet}${off ? ' off ' + off : ''} reef ${reef}`, stowed);
  }
  for (const [kind, twa, side, reef] of turns) for (const u of moments) {
    boat.position.set(0, 0, 0); boat.speed = 3; boat.autoTrim = true; boat.reef = reef; if (plan) { plan.followReef(reef); for (const g of plan.groups) g.off = 0; }
    const h0 = wdir + Math.PI + side * twa * Math.PI / 180, h1 = wdir + Math.PI + side * (kind === 'tack' ? -twa : 360 - twa) * Math.PI / 180;
    boat.heading = h0; adv(4);
    const N = Math.round(u * TURN * 30), dir = Math.sign(h1 - h0);
    adv(N / 30, (n) => { boat.heading = h0 + (h1 - h0) * (n + 1) / (TURN * 30); boat.speed = 3; return dir; });
    check(`${kind} from ${side > 0 ? 'stbd' : 'port'} tack, ${Math.round(u * 100)}% through, reef ${reef}`, false);
  }
  function check(cfg, stowed) {
    root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
    // the helmsman and the tiller move as she sails (he sits to windward, leans with the heel; the tiller follows the rudder):
    // read them where they are now, not where they sat at the start
    for (const [k, o] of [['captain', model.captain], ['tiller', model.tiller]]) if (o && grids[k]) {
      parts[k] = []; o.traverse((c) => { if (c.isMesh && (c.visible || k === 'tiller')) parts[k].push(...trisOf(c)); }); grids[k] = grid(parts[k]); }
    const dyn = {}, sailMeshes = [['sail0', model.main]];
    if (!tier) sailMeshes.push(['jib', model.jib]);
    (model.extra?.booms || []).forEach((bb) => sailMeshes.push(['sail' + bb.i, bb.sail]));
    (model.extra?.heads || []).forEach((h) => sailMeshes.push(['head-' + h.name, h.mesh]));
    (model.extra?.topsails || []).forEach((tm, ti) => sailMeshes.push(['topsail' + ti, tm.mesh]));
    for (const [n, m] of sailMeshes) if (m && m.visible && m.parent?.visible !== false) dyn[n] = trisOf(m);
    const pivots = [['boom0', model.boomPivot], ...(model.extra?.booms || []).map((bb) => ['boom' + bb.i, bb.pivot])];
    for (const [n, p] of pivots) p.children.forEach((c) => { if (c.isMesh && c.userData.parts) dyn[n] = (dyn[n] || []).concat(trisOf(c)); });
    for (const [n, m] of [['ensign', model.ensign], ['pennant', model.pennant], ['burgee', model.burgee]]) if (m && m.visible) dyn[n] = trisOf(m);
    const Bn = model.bundles; if (Bn && Bn.mesh.visible) dyn.bundles = trisOf(Bn.mesh, 0, Bn.mesh.geometry.drawRange.count);
    const dn = Object.keys(dyn).filter((k) => dyn[k].length), dg = {}; for (const k of dn) dg[k] = grid(dyn[k]);
    if (stowed) cfg = 'at anchor, the sails down';
    const own = (d, s) => { const i = d.replace(/\D/g, ''); return (d.startsWith('sail') || d.startsWith('boom')) && (s === 'mast' + i || s === 'boom' + i || s === 'sail' + i)
      || (d.startsWith('head') && (s === 'stays' || s === 'sprit')) || (d === 'jib' && (s === 'stays' || s === 'sprit')) || (d === 'pennant' && (s.startsWith('mast') || (model.extra?.pennantBoom && s === 'boom' + model.extra.pennantBoom.i)))
      || (d === 'burgee' && s.startsWith('shrouds')) || (d === 'ensign' && (s === 'backstay' || s === 'staff' || (model.extra?.ensignBoom?.m.lug && s === 'boom' + model.extra.ensignBoom.i))) || (d.startsWith('sail') && s.startsWith('boom') && d.slice(4) === s.slice(4))
      || (d === 'bundles' && (s.startsWith('boom') || s.startsWith('topsail') || s.startsWith('sail') || s === 'stays' || s === 'sprit' || s === 'jib' || s.startsWith('head-'))); };
    const note = (a, c, n) => { const at = where(); if (!n) return; const k = a + ' x ' + c, w = worst.get(k); if (!w || n > w.n) worst.set(k, { n, cfg: cfg + at, count: (w?.count || 0) + 1 }); else w.count++; };
    for (const d of dn) {
      for (const s of names) if (!own(d, s) && overlap(dg[d].box, grids[s].box)) { lib.setAt(null); note(d, s, clash(dyn[d], grids[s])); }
      for (const e of dn) if (e > d && !own(d, e) && !own(e, d) && overlap(dg[d].box, dg[e].box)) { lib.setAt(null); note(d, e, clash(dyn[d], dg[e])); }
    }
  }
  for (const [k, w] of worst) { bad++; console.log(`tier ${tier} sailing ${k}: ${w.n} triangles in ${w.count} cases, worst: ${w.cfg}`); }
}
console.log(bad ? `${bad} clashes` : 'no clashes');
process.exit(bad ? 1 : 0);
