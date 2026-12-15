// Tidewright: the six Tavari star-path carvings (Phase 7, Wayfinder). One carved stone stands at the departure shore of each
// leg between two islands. It is cut with the star that rises or sets over that course and the outline of the island at
// the end of it. Source: docs/drafts/phase7-wayfinder.md (section 3 and the correction after it).
//
//   const carv = createCarvings({ scene, world, state, player, journal, modes });   // after wayfinder.js; nothing else to call
//   carv.update(dt)          once per frame (shows the stones near you, answers the prompt)
//   carv.read(id)            -> { title, html } and records it; what E does at a stone (tests call it too)
//   carv.sites()             where each stone stands now
//   readText(c, wayfinder)   pure: the text of one stone, for Wayfinder (how to use it) or Normal (lore only)
//
// In Wayfinder mode the stones are how you find your way: the card says which star to hold and how to carry the course on.
// In a normal game they are lore: what the Tavari cut and why. The bearings are for level design and are never shown.
// Each stone is one merged mesh with makeToonMaterial (about 300 triangles); only the stones within `show` m are visible,
// so at most one or two are ever drawn. Save: state.g.carvings = { id: day first read }, {} for an old save.
import * as THREE from 'three';
import * as P from './poi-props.js';
import { makeToonMaterial } from './shared.js';
import { ISLANDS } from './atlas.js';
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));

// ───────────────────────────── the data (one table, for tuning) ─────────────────────────────
export const CARVINGS_TUNING = {
  show: 650,      // m: a stone is drawn only this close
  reach: 3.2,     // m: how close you must stand to read it
  slab: { w: 1.1, h: 1.55, d: 0.3 },   // the standing stone, metres
  tolerance: 3.5, // degrees: how far a star's rising or setting point may be from the course (tests/wayfinder/carvings-node.mjs)
};

/** The six courses. from / to: atlas island ids. star: the named star the stone shows ringed; at: 'rise' | 'set' | 'upright'. course: the
 *  bearing the star stands on at 20 N (degrees true, never shown). site: where the stone stands, on dry ground of the departure
 *  island (checked in the browser test); raise: metres of cairn under it where the shore floods (the Tangle Isles).
 *  pits: [u, v, size] star pits on the face, u right, v up, in metres from the middle of the face; lines: pit index pairs. */
export const CARVINGS = [
  { id: 'pointers', name: 'The Pointers stone', from: 'home', to: 'cliffs', star: 'Merak', at: 'set', course: 332,
    site: { x: -32.5, z: -21.5 }, fig: 'pointers',   // clear of settler plot p3 and every Key plot (tests/layout/fixes-node.mjs)
    pits: [[-0.14, 0.32, 1.6], [-0.13, 0.04, 1], [0.1, 0.06, 1], [0.12, 0.3, 1], [-0.1, 0.5, 1.2]], ring: 0, lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4]],
    carved: 'Four pits make a bowl, and a line runs up from its lower corner to one lone pit. The lowest pit has a ring cut round it and a wavy line beneath. Under that stand tall cliffs with a narrow white stack beside a notch.',
    lore: 'The Tavari knew the Pointers as the ladle. The ringed pit is the lower star of its bowl, the last to go down into the sea in the north-west, and the cliffs below are the shore it leads to.',
    use: 'Wait for the lower of the two Pointers, Merak, to sink toward the sea. The place where it meets the water is the way to Gullhaven. Hold the bow there, and when the star is gone keep the swell on the same part of the hull. Watch for the white stack in its notch.' },
  { id: 'scorpion', name: 'The Scorpion stone', from: 'cliffs', to: 'cays', star: 'Antares', at: 'rise', course: 118,
    site: { x: -1550, z: -3048 }, fig: 'cays',
    pits: [[0.3, 0.42, 1], [0.2, 0.3, 1], [0.1, 0.16, 1.7], [0.0, 0.0, 1], [-0.1, -0.1, 1], [-0.2, -0.12, 1]], ring: 2, lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
    carved: 'A curved row of pits, hooked like a tail, with one big pit set in it ringed round, as red as a coal. A line below it meets the sea. Beyond are three low bars, and one small pit above the middle bar.',
    lore: 'The Tavari said the Scorpion crawls up out of the sea each night with its red heart first. The three low bars are the Lantern Cays, and the small pit over them is a light.',
    use: 'Wait for the red star, Antares, the heart of the Scorpion, to climb out of the sea. Where it rises is the way to the Lantern Cays. Hold the bow on it while it is low; once it climbs, keep the swell where it met the hull. At dusk the cays\' light will show you the right approach.' },
  { id: 'twins', name: 'The Twins stone', from: 'home', to: 'atoll', star: 'Castor', at: 'rise', course: 56,
    site: { x: 41.5, z: -20.5 }, fig: 'atoll',   // 3.5 m off the back wall of settler plot p1's house (tests/layout/fixes-node.mjs)
    pits: [[-0.12, 0.45, 1.5], [0.14, 0.4, 1.2], [-0.16, 0.18, 1], [0.12, 0.12, 1], [-0.2, -0.04, 1], [0.1, -0.08, 1]], ring: 0, lines: [[0, 2], [2, 4], [1, 3], [3, 5], [0, 1]],
    carved: 'Two bright pits side by side, each with a body of pits hanging down like a pair of standing figures. The left pit is ringed. Under them lies a ring of small stones set in a circle, with a gap at one side.',
    lore: 'The Tavari saw two brothers in the Twins, one fair and one dark, always rising together. The ring of stones is the ring of palms they found at the end of the crossing.',
    use: 'Wait for the Twins to rise. The left of the pair, Castor, is the one to steer by. Where it comes out of the sea is the way to Palm Ring. Hold the bow on it low, then carry the course on by the swell. The ring of palms will rise as a low green circle.' },
  { id: 'cross', name: 'The Cross stone', from: 'atoll', to: 'mangrove', star: 'Acrux', at: 'upright', course: 175,
    site: { x: 1957, z: -1033 }, fig: 'mangrove',
    pits: [[0.0, 0.5, 1], [0.0, 0.14, 1.2], [0.12, 0.2, 1], [0.0, -0.14, 1.7], [-0.12, 0.12, 1]], ring: 3, lines: [[0, 3], [4, 2]],
    carved: 'Four pits in a tall kite, one long bar and one short, with the lowest pit ringed. A line carried down from its foot meets the sea a hand to the left. Under that is a tangle of short roots hanging from one long bar.',
    lore: 'The Tavari called it the Anchor, standing upright over the sea when the year turned. It rides so low in these waters that only a clear horizon shows it.',
    use: 'On a clear night with a clear low horizon, find the Cross standing upright, and take its foot, Acrux. Sail a little to the left of where the foot stands over the sea, toward the Tangle Isles. It is only a few fists above the water, so take the line at once and keep it by the swell.' },
  { id: 'sickle', name: 'The Sickle stone', from: 'mangrove', to: 'volcano', star: 'Regulus', at: 'set', course: 283,
    site: { x: 2038, z: 2505 }, raise: 0.6, fig: 'volcano',
    pits: [[-0.1, 0.5, 1], [-0.16, 0.4, 1], [-0.18, 0.28, 1], [-0.14, 0.16, 1], [-0.04, 0.1, 1.7], [0.1, 0.18, 1]], ring: 4, lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
    carved: 'A curved row of pits like a reaping hook, with the pit at its foot ringed. A wavy line runs under the hook. Below that, a peak with a high shoulder on one side and a lower one cut on the other.',
    lore: 'The Tavari called the Lion\'s head the Sickle and its foot the Heart. The sickle goes down into the sea in the west, and the peak below it is the mountain that smokes.',
    use: 'When the Sickle goes down in the evening, its foot, Regulus, is the one that sets last. Where it meets the sea is the way to Emberpeak. Hold the bow on it low and carry the line on by the swell. Know the peak by its shoulder: one side is cut lower than the other.' },
  { id: 'crane', name: 'The Crane stone', from: 'volcano', to: 'whalebone', star: 'Alnair', at: 'rise', course: 141,
    site: { x: -2546, z: 1693 }, fig: 'whalebone',
    pits: [[0.2, 0.46, 1], [0.1, 0.34, 1], [0.0, 0.18, 1], [-0.04, -0.06, 1.7], [0.16, 0.02, 1]], ring: 3, lines: [[0, 1], [1, 2], [2, 3], [2, 4]],
    carved: 'A long neck of pits leading down to one ringed pit at the foot, with a short wing out to one side. Under it runs a cliff cut by a deep notch, with a row of curved ribs beside it.',
    lore: 'The Tavari saw a crane with its neck stretched toward the south, always the first of its kind to rise. The ribs and the notch are Whalebone, the cliff the old ones named for the great bones on its shore.',
    use: 'Wait for the Crane to rise low over the sea. Its foot, Alnair, is the ringed star. Where it climbs out of the sea is the way to Whalebone. Hold the bow on it while it is low, then keep the swell where it met the hull. Look for the break in the cliff as the island rises.' },
];
export const CARVING_BY_ID = Object.fromEntries(CARVINGS.map((c) => [c.id, c]));

const D2R = Math.PI / 180, deg360 = (d) => ((d % 360) + 360) % 360;
/** True bearing (0 north, 90 east) from island a to island b, from the atlas. */
export const legBearing = (a, b) => deg360(Math.atan2(ISL[b].x - ISL[a].x, -(ISL[b].z - ISL[a].z)) / D2R);
/** Bearing from one point to an island. */
export const bearingTo = (x, z, id) => deg360(Math.atan2(ISL[id].x - x, -(ISL[id].z - z)) / D2R);
const whatStar = (c) => `${c.star} ${c.at === 'rise' ? 'rising' : c.at === 'set' ? 'setting' : 'standing upright'}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/** The text of one stone. Wayfinder: what is cut and how to steer by it. Normal: what is cut and its story. Pure (node-tested). */
export function readText(c, wayfinder) {
  const dest = ISL[c.to].name;
  return { title: c.name, line: `${whatStar(c)}, to ${dest}`, paras: wayfinder ? [c.carved, c.use] : [c.carved, c.lore] };
}
export function cardHtml(c, wayfinder) {
  const t = readText(c, wayfinder);
  return `<b>${esc(t.title)}</b><br>${t.paras.map(esc).join('<br><br>')}`;
}
export const migrateCarvings = (g) => {
  const out = {};
  if (g && typeof g === 'object' && !Array.isArray(g)) for (const c of CARVINGS) if (Number.isFinite(g[c.id])) out[c.id] = g[c.id] | 0;
  return out;
};

// ───────────────────────────── the stone ─────────────────────────────
const STONE = '#9a9486', STONE_D = '#7c776b', CUT = '#2c2a27', RING = '#cbc2a8', LINE = '#4a4640';
const sg = () => P.boxG();

/** One carving, in its own frame: +z is the carved face (toward the reader), -z along the course, y up from the ground. */
export function carvingBatch(c) {
  const T = CARVINGS_TUNING.slab, b = new P.Batch(), cy = 0.12 + T.h / 2, face = T.d / 2 + 0.006;
  // cairn and slab
  b.add(sg(), 0, -0.05, 0.02, { sx: T.w + 0.5, sy: 0.5, sz: T.d + 0.5, color: STONE_D, jitter: 0.08 });
  b.add(sg(), -0.25, 0.2, 0.18, { sx: 0.34, sy: 0.18, sz: 0.28, ry: 0.4, color: STONE_D, jitter: 0.1 });
  b.add(sg(), 0.38, 0.19, 0.2, { sx: 0.3, sy: 0.16, sz: 0.26, ry: -0.3, color: STONE, jitter: 0.1 });
  b.add(sg(), 0, cy, 0, { sx: T.w, sy: T.h, sz: T.d, color: STONE, jitter: 0.05 });
  b.add(sg(), 0, 0.12 + T.h + 0.03, 0, { sx: T.w * 0.8, sy: 0.08, sz: T.d * 0.9, rz: 0.06, color: STONE_D, jitter: 0.06 });
  // the sighting arm on top, pointing along the course (-z): a flat bar and a diamond tip
  const top = 0.12 + T.h + 0.1;
  b.add(sg(), 0, top, -0.4, { sx: 0.09, sy: 0.07, sz: 0.9, color: STONE_D, jitter: 0.04 });
  b.add(sg(), 0, top, -0.9, { sx: 0.13, sy: 0.07, sz: 0.13, ry: Math.PI / 4, color: STONE, jitter: 0.04 });
  // the carved face: pits and lines (v is measured from the middle of the face, a little above the slab centre)
  const mid = cy + 0.18;
  const at = (u, v) => [u, mid + v];
  const pit = (u, v, s, ring) => { const [x, y] = at(u, v), r = 0.034 * s; if (ring) b.add(P.cylG(), x, y, face, { rx: Math.PI / 2, sx: r * 2.9, sy: 0.012, sz: r * 2.9, color: RING, jitter: 0.02 }); b.add(P.cylG(), x, y, face + 0.004, { rx: Math.PI / 2, sx: r * 2, sy: 0.016, sz: r * 2, color: CUT, jitter: 0 }); };
  const bar = (u0, v0, u1, v1, w = 0.016, col = LINE) => { const [x0, y0] = at(u0, v0), [x1, y1] = at(u1, v1), L = Math.hypot(x1 - x0, y1 - y0); b.add(sg(), (x0 + x1) / 2, (y0 + y1) / 2, face, { sx: L, sy: w, sz: 0.014, rz: Math.atan2(y1 - y0, x1 - x0), color: col, jitter: 0 }); };
  for (const [i, j] of c.lines) bar(c.pits[i][0], c.pits[i][1], c.pits[j][0], c.pits[j][1], 0.012);
  c.pits.forEach(([u, v, s], i) => pit(u, v, s, i === c.ring));
  // the sea: a wavy line (the horizon the star crosses), then the island outline under it
  const wy = -0.2;
  for (let k = -3; k < 3; k++) { const u = k * 0.15; bar(u, wy + 0.012, u + 0.075, wy - 0.012, 0.014); bar(u + 0.075, wy - 0.012, u + 0.15, wy + 0.012, 0.014); }
  outline(c.fig, bar, pit);
  return b;
}
function outline(fig, bar, pit) {
  const base = -0.52;
  const blk = (u, w, h, v0 = base) => { bar(u - w / 2, v0 + h / 2, u + w / 2, v0 + h / 2, h, CUT); };
  switch (fig) {
    case 'pointers': blk(-0.12, 0.34, 0.14); blk(0.2, 0.16, 0.14); bar(0.04, base - 0.05, 0.04, base + 0.28, 0.035, RING); break;   // the cliffs round a notch, and the white stack
    case 'cays': blk(-0.28, 0.2, 0.05); blk(0, 0.2, 0.05); blk(0.28, 0.2, 0.05); pit(0, base + 0.22, 0.7, true); break;               // three low bars and a light
    case 'atoll': for (let k = 0; k < 9; k++) { const a = k * (Math.PI * 2 / 9) + 0.3; if (k === 5) continue; bar(Math.cos(a) * 0.15, base + 0.1 + Math.sin(a) * 0.1, Math.cos(a) * 0.15 + 0.02, base + 0.1 + Math.sin(a) * 0.1, 0.045, CUT); } break;   // a ring with a gap
    case 'mangrove': blk(0, 0.64, 0.05, base + 0.12); for (let k = -3; k <= 3; k++) bar(k * 0.09, base + 0.12, k * 0.09 + (k % 2 ? 0.02 : -0.02), base - 0.02, 0.018, CUT); break;   // a bar with roots hanging
    case 'volcano': bar(-0.3, base, -0.08, base + 0.26, 0.024, CUT); bar(-0.08, base + 0.26, 0.04, base + 0.26, 0.024, CUT); bar(0.04, base + 0.26, 0.1, base + 0.14, 0.024, CUT); bar(0.1, base + 0.14, 0.3, base, 0.024, CUT); blk(0, 0.62, 0.025, base); break;   // a high shoulder and one cut lower
    case 'whalebone': blk(-0.2, 0.3, 0.18); blk(0.14, 0.12, 0.18); for (let k = 0; k < 4; k++) bar(0.26 + k * 0.045, base, 0.26 + k * 0.045 + 0.03, base + 0.2, 0.016, RING); break;   // a cliff with a notch, and curved ribs
  }
}
/** The batch as one toon mesh. */
export function carvingMesh(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(b.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, makeToonMaterial({ vertexColors: true }));
  m.castShadow = false; m.receiveShadow = true;
  return m;
}

// ───────────────────────────── in the game ─────────────────────────────
export function createCarvings({ scene, world, state, player = null, journal = null, modes = null } = {}) {
  const T = CARVINGS_TUNING, root = new THREE.Group(); root.name = 'carvings'; scene.add(root);
  const G = (x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : 0; };
  const map = () => (state.g.carvings = state.g.carvings && typeof state.g.carvings === 'object' ? state.g.carvings : migrateCarvings(state.g.carvings));
  const wf = () => !!(modes && modes.isWayfinder);
  state.on('load', () => { state.g.carvings = migrateCarvings(state.g.carvings); });
  const stones = CARVINGS.map((c) => {
    const m = carvingMesh(carvingBatch(c)), y = Math.max(G(c.site.x, c.site.z), ...[[1.1, 0], [-1.1, 0], [0, 0.5], [0, -0.5]].map(([dx, dz]) => G(c.site.x + dx, c.site.z + dz))) - 0.1 + (c.raise || 0);
    m.position.set(c.site.x, y, c.site.z); m.rotation.y = -c.course * D2R; m.visible = false; m.name = 'carving-' + c.id; root.add(m);
    if (c.raise) { const g = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.3, c.raise + 0.5, 7), makeToonMaterial({ color: 0x7c776b })); g.position.set(c.site.x, y - (c.raise + 0.5) / 2 + 0.1, c.site.z); g.name = 'carving-base-' + c.id; g.visible = false; root.add(g); m.userData.base = g; }
    // the stone is solid: an oriented box in the walkers' collision list (the home list is searched from every island, so a stone on
    // another island is solid too); it covers the slab and its cairn, and is placed by the same rotation as the mesh
    if (world.boxes && Array.isArray(world.boxes) && !world.boxes.some((b) => b.carving === c.id)) world.boxes.push({ x: c.site.x, z: c.site.z, hw: (T.slab.w + 0.3) / 2, hd: (T.slab.d + 0.3) / 2, rot: -c.course * D2R, carving: c.id });
    return { c, m, y };
  });
  const focus = () => (player && player.position ? player.position : { x: 0, z: 0 });
  const near = () => { const f = focus(); let best = null, bd = T.reach; for (const s of stones) { const d = Math.hypot(f.x - s.c.site.x, f.z - s.c.site.z); if (d < bd) { bd = d; best = s; } } return best; };
  function read(id) {
    const c = CARVING_BY_ID[id]; if (!c) return null;
    const first = !map()[id]; if (first) { map()[id] = state.g.day | 0; state.emit && state.emit('change'); }
    if (state.emit) state.emit('carving', { id: c.id, name: c.name, from: c.from, to: c.to, star: c.star });   // Phase 9: wayfinder.js starts the star path
    const html = cardHtml(c, wf()), t = readText(c, wf());
    if (journal && journal.toast) journal.toast(html, 18);
    return { title: t.title, html, text: t.paras.join(' '), first };
  }
  // E reads a stone, in front of whatever else answers E (chained like discs.js and critters.js)
  if (player) {
    for (const [key, mine] of [['onInteract', () => { const s = near(); if (!s || player.mode === 'helm' || player.mode === 'crew') return false; read(s.c.id); return true; }],
      ['onNear', () => { const s = near(); if (s && player.mode !== 'helm' && player.mode !== 'crew') player.prompt = 'E read the star path'; }]]) {
      const prev = Object.getOwnPropertyDescriptor(player, key);
      let other = prev && !prev.get ? prev.value : null;
      const inner = () => (prev && prev.get ? prev.get() : other);
      const fn = homeLayer(key === 'onInteract' ? (t) => mine(t) || (inner() ? inner()(t) : false) : () => { const f = inner(); if (f) f(); mine(); }, inner);   // Phase 11 (2.2): away from home the layers under ours answer
      Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
    }
  }
  let acc = 1;
  function update(dt) {
    acc += dt || 0; if (acc < 0.5) return; acc = 0;
    const f = focus();
    for (const s of stones) { const on = Math.hypot(f.x - s.c.site.x, f.z - s.c.site.z) < T.show; s.m.visible = on; if (s.m.userData.base) s.m.userData.base.visible = on; }
  }
  return { update, read, near: () => { const s = near(); return s ? s.c.id : null; }, stones, sites: () => stones.map((s) => ({ id: s.c.id, x: s.c.site.x, y: s.y, z: s.c.site.z, visible: s.m.visible })), root,
    get readIds() { return Object.keys(map()); } };
}
