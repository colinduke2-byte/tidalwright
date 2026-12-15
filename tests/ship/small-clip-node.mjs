// Headless clip check for the small boats, for quick turns while building them: node tests/ship/small-clip-node.mjs [4,5,outrigger] [--quick]
// It runs the geometry code of tests/ship/clip.mjs itself (the block from MOUNTS to the islands function is read from that
// file, so there is one set of rules) on models built in node. The browser test clip.mjs stays the one that counts.
// The sea: on a boat with an outrigger (parts outrig*: the reef outrigger), her booms, platform and stern light's post must stay
// above the sea surface (ocean.js heightAt, the waves included) through the last two seconds of every sailing case, and the float
// must lie in the water at rest (some of it under the surface and some above). How deep the float's top goes under while she
// heels onto it is printed as a note: her heel is her handling (docs/BACKLOG.md, Phase 12 task 3.5), not a clash.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { RIG, refitBoatModel, drawExtraRig, sailNormals } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
// tiers: numbers, or boat ids for the boats appended after the first six (e.g. outrigger: shipyard.js tierOf)
const args = process.argv.slice(2), tiers = (args.find((a) => /^\w+(,\w+)*$/.test(a)) || '4,5').split(',').map((a) => (/^\d+$/.test(a) ? Number(a) : Y.tierOf(a))), QUICK = args.includes('--quick');
const src = readFileSync(new URL('./clip.mjs', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('  // Parts fixed to one another on purpose'), src.indexOf('  const out = [];'));
const lib = new Function('THREE', block + '\nreturn { mounted, trisOf, partsOf, grid, clash, where, islands, overlap, box, boxOf, inv, segTri, setAt: (v) => { clash.at = v; } };')(THREE);
const { mounted, trisOf, partsOf, grid, clash, where, islands, overlap, inv } = lib;
let bad = 0;
for (const tier of tiers) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 7, wave: 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model, root = model.root;
  const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
  refitBoatModel(model, ocean.look, { tier, up: { ...up, cloth: 3 }, look: { pattern: 2, name: 'Sea Otter' } });
  Y.applyTune(boat, tier, up); Y.createSailPlan(boat, tier);
  const mc = boat.debug.mainClear;
  if (RIG[tier].clear === 'free') { mc.boom = (a) => a; mc.fit = (m) => sailNormals(m); }
  let t = 0, sea = null; const adv = (s) => { const N = Math.round(s * 30); for (let n = 0; n < N; n++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(1 / 30, t, { rudder: 0, trim: 0, crewed: true }); drawExtraRig(model, boat.debug.st, mc, null, 1 / 30, t, 0.62); if (sea && n >= N - 60) sea.frame(); } };
  boat.speed = 0; adv(0.5);
  root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
  const parts = {};
  for (const c of root.children) {
    if (c === model.boomPivot || c === model.hidden) continue;
    if (c === model.captain) { c.traverse((o) => { if (o.isMesh && o.visible) (parts.captain ||= []).push(...trisOf(o)); }); continue; }
    if (c === model.tiller) { c.traverse((o) => { if (o.isMesh) (parts.tiller ||= []).push(...trisOf(o)); }); continue; }
    if (!c.isMesh || !c.visible && c !== model.detail) continue;
    if (c.geometry.type === 'PlaneGeometry') { (parts.plate ||= []).push(...trisOf(c)); continue; }
    if (c.material === model.navMat) { (parts.nav ||= []).push(...trisOf(c)); continue; }
    if (c.material === model.lanternMat) { (parts.glass ||= []).push(...trisOf(c)); continue; }
    if (c.userData.parts) partsOf(c, c.name || 'untagged', parts);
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
  // the sea: the outrigger's float, booms, platform and light post against the surface (each part's corners, in her own frame)
  if (parts.outrigfloat) {
    const pts = {}; for (const k of ['outrigfloat', 'outrigboom', 'outrigplat', 'lanternpole']) if (parts[k]) {
      const seen = new Set(); pts[k] = []; for (const tr of parts[k]) for (let q = 0; q < 9; q += 3) { const key = tr.slice(q, q + 3).map((x) => x.toFixed(3)).join(); if (!seen.has(key)) { seen.add(key); pts[k].push(new THREE.Vector3(tr[q], tr[q + 1], tr[q + 2])); } } }
    const w = new THREE.Vector3(), gap = (k) => { let lo = Infinity, hi = -Infinity, at = null; for (const p of pts[k]) { w.copy(p).applyMatrix4(root.matrixWorld); const d = w.y - ocean.heightAt(w.x, w.z, t); if (d < lo) { lo = d; at = p; } if (d > hi) hi = d; } return { lo, hi, at }; };
    root.updateMatrixWorld(true); const rest = gap('outrigfloat');
    if (!(rest.lo < 0 && rest.hi > 0)) { bad++; console.log(`tier ${tier} sea     outrigfloat at rest: ${rest.lo.toFixed(2)} to ${rest.hi.toFixed(2)} m from the surface, not in the water`); }
    sea = { cfg: '', dry: new Map(), awash: null,
      frame() { root.updateMatrixWorld(true);
        for (const k of ['outrigboom', 'outrigplat', 'lanternpole']) if (pts[k]) { const g = gap(k); if (g.lo < 0) { const o = this.dry.get(k); if (!o || g.lo < o.lo) this.dry.set(k, { lo: g.lo, cfg: this.cfg, at: g.at, count: (o?.count || 0) + 1 }); else o.count++; } }
        const f = gap('outrigfloat'); if (f.hi < 0 && (!this.awash || f.hi < this.awash.hi)) this.awash = { hi: f.hi, cfg: this.cfg }; } };
  }
  // sailing
  const worst = new Map(), wdir = ocean.windAt(0).dir;
  const twas = QUICK ? [38, 45, 90, 150] : [38, 45, 60, 90, 120, 150, 178], sheets = QUICK ? [null, 1.5] : [null, 0.13, 0.6, 1.0, 1.5], reefs = QUICK ? [0, 3] : [0, 1, 2, 3];
  for (const side of [1, -1]) for (const twa of twas) for (const sheet of sheets) for (const reef of reefs) {
    boat.position.set(0, 0, 0); boat.speed = 3; boat.heading = wdir + Math.PI + side * twa * Math.PI / 180;
    if (sea) sea.cfg = `${side > 0 ? 'stbd' : 'port'} tack twa ${twa} sheet ${sheet === null ? 'auto' : sheet} reef ${reef}`;
    boat.autoTrim = sheet === null; if (sheet !== null) boat.sheet = sheet; boat.reef = reef; adv(4); if (sheet !== null) boat.sheet = sheet;
    root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
    const dyn = { sail0: trisOf(model.main) };
    model.boomPivot.children.forEach((c) => { if (c.isMesh && c.userData.parts) dyn.boom0 = (dyn.boom0 || []).concat(trisOf(c)); });
    for (const [n, m] of [['ensign', model.ensign], ['pennant', model.pennant]]) if (m.visible) dyn[n] = trisOf(m);
    const dn = Object.keys(dyn).filter((k) => dyn[k].length), dg = {}; for (const k of dn) dg[k] = grid(dyn[k]);
    const cfg = `${side > 0 ? 'stbd' : 'port'} tack twa ${twa} sheet ${sheet === null ? 'auto' : sheet} reef ${reef}`;
    const own = (d, s) => ((d === 'sail0' || d === 'boom0') && (s === 'mast0' || s === 'boom0' || s === 'sail0')) || (d === 'pennant' && s.startsWith('mast')) || (d === 'ensign' && s === 'staff');
    const note = (a, c, n) => { const at = where(); if (!n) return; const k = a + ' x ' + c, w = worst.get(k); if (!w || n > w.n) worst.set(k, { n, cfg: cfg + at, count: (w?.count || 0) + 1 }); else w.count++; };
    for (const d of dn) {
      for (const s of names) if (!own(d, s) && overlap(dg[d].box, grids[s].box)) { lib.setAt(null); note(d, s, clash(dyn[d], grids[s])); }
      for (const e of dn) if (e > d && !own(d, e) && !own(e, d) && overlap(dg[d].box, dg[e].box)) { lib.setAt(null); note(d, e, clash(dyn[d], dg[e])); }
    }
  }
  for (const [k, w] of worst) { bad++; console.log(`tier ${tier} sailing ${k}: ${w.n} triangles in ${w.count} cases, worst: ${w.cfg}`); }
  if (sea) {
    for (const [k, o] of sea.dry) { bad++; console.log(`tier ${tier} sea     ${k}: ${(-o.lo).toFixed(2)} m under the surface in ${o.count} frames, worst: ${o.cfg} at (${o.at.toArray().map((q) => q.toFixed(2)).join(', ')})`); }
    console.log(`tier ${tier} sea     booms, platform and light post above the water${sea.dry.size ? ' except as above' : ''}; note: the float's top ${sea.awash ? `goes ${(-sea.awash.hi).toFixed(2)} m under the surface at worst (${sea.awash.cfg})` : 'stays out of the water'}`);
    sea = null;
  }
}
console.log(bad ? `${bad} clashes` : 'no clashes');
process.exit(bad ? 1 : 0);
