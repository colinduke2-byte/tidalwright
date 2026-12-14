// Layout review (Phase 8): every named place, building, dock and mark in the home sea, collected in node from the game's own
// modules on the game's own ground (tests/layout/world-node.mjs). import { collect } from './collect-node.mjs' -> { W, places, town, docks, ... }
// Run directly to write the JSON: node --import ./tests/reef/register.mjs tests/layout/collect-node.mjs [out.json]
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
const { W, ISLANDS } = await import('./world-node.mjs');
// a do-nothing stand-in for the page objects the modules take (DOM, player, camera, menus): any property is another stand-in
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
globalThis.document = stub(); globalThis.window.document = globalThis.document; globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1; globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11 }, { get: (t, k) => (k in t ? t[k] : stub()) });
const G = (x, z) => W.groundAt(x, z);
const r1 = (v) => Math.round(v * 10) / 10;

export async function collect() {
  const out = { islands: ISLANDS.map((I) => ({ id: I.id, name: I.name, x: I.x, z: I.z, r: I.r })), places: [], docks: [], buildings: [], lines: [], town: null, errors: [] };
  const P = (cat, name, x, z, extra = {}) => out.places.push({ cat, name, x: r1(x), z: r1(z), g: r1(G(x, z)), ...extra });
  // 1. every island loaded once: its docks and landmarks
  for (const I of ISLANDS) {
    if (I.kind === 'home') continue;
    const rec = W.islands.find((r) => r.id === I.id);
    for (let k = 0; k < 6000 && !rec.loaded; k++) W.update(k * 0.016, { x: I.x, y: 0, z: I.z });
    for (const l of rec.landmarks || []) P('island', l.name, l.x, l.z, { isle: I.id });
    (rec.docks || []).forEach((d, i) => out.docks.push({ isle: I.id, name: `${I.name} dock ${i}`, berth: d.berth || null, x: r1(d.berth ? d.berth.x0 : d.x), z: r1(d.berth ? d.berth.z0 : d.z) }));
    for (let k = 0; k < 40; k++) W.update(k * 0.016, { x: 7000, y: 0, z: 7000 });
  }
  // home: dock, hut, fire
  const D = W.dock; out.docks.push({ isle: 'home', name: 'Driftwood Key jetty', home: D, x: D.x, z: D.zroot, berth: { x0: D.x, z0: D.zroot, dx: 0, dz: -1, len: D.len, w: 2.2, y: 1.1 } });
  P('home', 'Hut', W.hut.x, W.hut.z); P('home', 'Campfire', W.fire.x, W.fire.z);
  // 2. the town
  try {
    const { createTown } = await import('../../town.js');
    const town = createTown({ scene: new THREE.Scene(), world: W, state, player: stub(), boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null });
    const L = town.computeLayout(); out.town = L;
    const B = (k, b) => b && out.buildings.push({ town: 'gull', id: k, x: b.x, z: b.z, ry: b.ry, w: b.w, d: b.d, y: b.y, lo: b.lo, hi: b.hi, front: b.front });
    for (const k in L.B) B(k, L.B[k]); L.cottages.forEach((c, i) => B('cottage' + i, c));
    out.lines.push({ cat: 'street', name: 'Gullhaven street', pts: L.street.map((q) => [q.x, q.z, q.y]) });
    if (L.trail) out.lines.push({ cat: 'trail', name: 'Lookout trail', pts: L.trail.pts.map((p, i) => [p[0], p[1], L.trail.ys ? L.trail.ys[i] : G(p[0], p[1])]) });
    if (L.look) P('town', 'Lookout', L.look.x, L.look.z);
    if (L.slip) P('town', 'Slip (top)', L.slip.x0, L.slip.z0, { slip: L.slip });
    out.docks.push({ isle: 'cliffs', name: 'Gullhaven quay', quay: L.quay, x: L.quay.root.x, z: L.quay.root.z, berth: { x0: L.quay.root.x, z0: L.quay.root.z, dx: L.quay.dv[0], dz: L.quay.dv[1], len: L.quay.len, w: 4.2, y: L.quay.y } });
    P('town', 'Quay mooring', L.quay.moor.x, L.quay.moor.z);
    for (const l of L.lamps) P('lamp', 'lamp', l.x, l.z);
  } catch (e) { out.errors.push('town: ' + e.message); }
  // 3. home plots and settler plots
  const H = await import('../../home.js');
  for (const [id, p] of Object.entries(H.PLOTS)) out.buildings.push({ town: 'home', id, x: p.x, z: p.z, ry: p.ry, w: p.w, d: p.d, shore: !!p.shore, y: p.y });
  const ST = await import('../../settlers.js');
  for (const p of ST.PLOTS) { const [w, d] = ST.SIZE_DIM[p.max]; out.buildings.push({ town: 'settlers', id: p.id, x: p.x, z: p.z, ry: p.ry, w, d }); }
  // 4. outposts
  const O = await import('../../outposts.js');
  for (const s of O.SITES) {
    const I = ISLANDS.find((q) => q.id === s.island);
    try { const f = O.findSite(G, I, s); if (f) { P('outpost', s.name, f.hut?.x ?? f.x, f.hut?.z ?? f.z, { isle: s.island, site: f }); } else P('outpost', s.name + ' (no site)', I.x, I.z, { isle: s.island, missing: true }); }
    catch (e) { out.errors.push('outpost ' + s.id + ': ' + e.message); }
  }
  // 5. sea landmarks, ruins, carvings, cliff dives, lighthouse, events spots, guides
  const LM = await import('../../landmarks.js');
  for (const l of LM.LANDMARKS) P('landmark', l.name, l.x, l.z, { surface: !!l.surface, kind: l.kind });
  try { const { createRuins } = await import('../../ruins.js'); const R = createRuins({ scene: new THREE.Scene(), world: W, state, player: stub(), camera: new THREE.PerspectiveCamera(), menu: stub() }); for (const s of R.sites) P('ruin', s.name, s.x, s.z); }
  catch (e) { out.errors.push('ruins: ' + e.message); }
  const CV = await import('../../carvings.js');
  for (const c of CV.CARVINGS) P('carving', c.name, c.site.x, c.site.z, { from: c.from, to: c.to });
  const CD = await import('../../cliffdive.js');
  for (const s of CD.DIVE.spots) { const L2 = CD.landingOf(s); P('dive', s.name + ` (${s.h} m)`, s.x, s.z, { isle: s.isle, h: s.h, kind: s.kind, landing: { x: L2.x, z: L2.z, g: G(L2.x, L2.z) }, need: CD.needDepth(s.h) }); }
  const LH = await import('../../lighthouse.js');
  P('lighthouse', 'Lantern Cays light', LH.TOWER.X, LH.TOWER.Z); P('lighthouse', 'Keeper cottage', LH.TOWER.cottage.x, LH.TOWER.cottage.z);
  const EV = await import('../../events.js');
  for (const s of EV.SPOTS) if (s.x != null) P('spot', s.name, s.x, s.z);
  try { const GD = await import('../../guides.js'); for (const p of GD.PLACES) { try { const it = p.site(W); let r = it.next(); while (!r.done) r = it.next(); const S = r.value; if (S) P('guide', p.name, S.x, S.z); } catch (e) { out.errors.push('guide ' + p.id + ': ' + e.message); } } }
  catch (e) { out.errors.push('guides: ' + e.message); }
  try { const SF = await import('../../seafloor.js'); const LY = SF.SEAFLOOR_LAYOUT; for (const [k, v] of Object.entries(LY || {})) if (v && v.x != null) P('seafloor', v.name || k, v.x, v.z); }
  catch (e) { out.errors.push('seafloor: ' + e.message); }
  try { const WR = await import('../../wrecks.js'); for (const s of WR.STORIES ? Object.values(WR.STORIES) : []) if (s.x != null) P('wreck', s.name || s.id, s.x, s.z); }
  catch (e) { out.errors.push('wrecks: ' + e.message); }
  return { W, ...out };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const o = await collect(); delete o.W;
  const json = JSON.stringify(o, (k, v) => (typeof v === 'function' ? undefined : v && v.isObject3D ? undefined : v));
  writeFileSync(process.argv[2] || 'layout.json', json);
  console.log('places', o.places.length, 'buildings', o.buildings.length, 'docks', o.docks.length, 'errors', o.errors.join(' | ') || 'none');
}
