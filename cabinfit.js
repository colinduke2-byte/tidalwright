// Tidewright cabin fittings (Phase 8, below decks): the per-boat things in a cabin that are not the fleet's furniture
// (ownership.js, boatlooks.js) or the galley (galley.js): sea berths with lee cloths, pilot berths, crew bunks, lockers, sea
// chests, oilskins on their hooks, a lantern, and what each boat's second compartment holds (cabins.js SPECS fwd):
//   the cutter's forepeak: a V berth forward of the mast, sail bags, oilskins by the door
//   the schooner's fo'c'sle: a pilot berth each side behind a lee cloth, lockers under them, a sea chest, a lantern
//   the three-master's crew's fo'c'sle: two tiers of bunks each side with lee cloths, sea chests, oilskins, a lantern
//   the smack's fish hold, seen through the hatch in her cabin's bulkhead: pounds of boards, fish boxes, ice, baskets
//   the ketch's store room: casks, sacks and crates, and racks of the lab's specimen jars behind their fiddles
//   the racing yacht's forepeak: pipe cots folded up against the hull and her sail bags
//   the brigantine's hold: water casks chocked along the sides, cargo crates and sacks, a coil of hawser, a lantern; and through
//     the open doorway in its forward bulkhead (SPECS fwd.part) the crew's fo'c'sle: the three-master's tiers of bunks and sea chests
// and in the small cabins: the sloop's cuddy a locker forward, a bucket and a primus, an oilskin on its hook; the lugger's
// cabin the divers' gear (a face glass, a net bag, a shell box).
//
// It is wired through cabins.js CABIN_HOOKS (cabins.js puts the three functions there):
//   build(c)        marked pre: built into the cabin's own batch (c.B), no draw call of its own; returns { spots }
//   plan(plan, c)   the key strip's wording for the rooms (plan.where)
//   use(spot, t)    nothing of its own yet (its spots speak through say())
// c: cabins.js's build context (the hull and deck lines, the batches, the codes, the palette, the second compartment).
import * as THREE from 'three';
import { tierOf } from './shipyard.js';
import { tableSeat, SIT_LABEL } from './cabins.js';
import { lantern as hangLantern, oilskinCoat, loft, mug, piping, rbox, BAG, WOODZ } from './cabinkit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;
// Colours and sizes (m) in one place.
export const FIT = {
  canvas: '#d8ccaa', canvasDark: '#b7a982', blanket: '#7b858c', blanketB: '#8a5a4a', ticking: '#d9d4c4', oilskin: '#f2c230',
  chest: '#5b6e7c', chestB: '#7a4a2e', rope: '#cbb58a', cask: '#8b5e36', hoop: '#3a3532', sack: '#cdb98e', crate: '#a8814f',
  jar: '#cfe0d6', fishbox: '#9a8a6a', ice: '#e4f1f4', bag: '#e8e2d2', bagB: '#c9c2ae', pipe: '#9aa3a8',
  berthW: 0.62,           // a berth's width from its front to the hull, at most
  berthTop: 0.42,         // a sea berth's mattress above its sole
  leeH: 0.3,              // a lee cloth's height above the mattress
  lampPower: 0.09,        // the fo'c'sle lantern
};

// What each second compartment is, in one plain sentence (E at the doorway).
export const LOOK = {
  forepeak: 'The forepeak: a V berth forward of the mast, the sail bags stowed on it, oilskins on their hooks by the door and the forehatch over it.',
  "fo'c'sle": "The fo'c'sle: a pilot berth each side behind its lee cloth, lockers under them, a sea chest and a lantern. The foremast comes down through it to the keel.",
  "crew's fo'c'sle": "The crew's fo'c'sle: two tiers of bunks each side with lee cloths, the sea chests between them, oilskins on the bulkhead and the mainmast coming down through it.",
  'fish hold': 'The fish hold, through the hatch in the bulkhead: pounds of loose boards to keep the catch from shifting, fish boxes, ice and baskets, lit from the hold hatch on deck.',
  'store room': 'The store room: water casks, sacks and crates, and racks of the lab\'s specimen jars behind their fiddles. The mainmast comes down through it.',
  yachtpeak: 'The forepeak: pipe cots folded up against the hull and her sail bags, all forward of the mast.',
  hold: "The hold: water casks chocked along her sides, cargo crates and sacks, a coil of hawser and the mainmast coming down to the keel. Through the doorway forward, the crew's fo'c'sle: two tiers of bunks each side and their sea chests.",
};

/** Build a cabin's fittings into its batch (c.B). */
export function buildFit(c) {
  const { B, S, F, codes: K, xh, yd, sole, za, zf, zx, sole2, tier } = c;
  const out = { spots: [], blocks: [] };
  const id = ['sloop', 'cutter', 'schooner', 'classic', 'smack', 'lugger', 'ketch', 'yacht', 'catamaran', 'junk', 'brig', 'barque'].find((k) => tierOf(k) === tier);
  if (!id) return out;
  B.tag('cabin-fit');
  const t = mk(c, out.blocks);
  if (id === 'sloop') sloopCuddy(c, t);
  if (id === 'lugger') luggerGear(c, t);
  if (id === 'catamaran') catDinette(c, t, out);
  if (F) {
    if (id === 'cutter') forepeak(c, t);
    else if (id === 'schooner') pilotBerths(c, t);
    else if (id === 'classic') crewBunks(c, t);
    else if (id === 'smack') fishHold(c, t);
    else if (id === 'ketch') storeRoom(c, t);
    else if (id === 'yacht') yachtPeak(c, t, out);
    else if (id === 'junk') junkHold(c, t);
    else if (id === 'brig' || id === 'barque') { shipHold(c, t, out); if (c.partDoor) crewBunks({ ...c, zf: c.partDoor.z, door: c.partDoor, masts: [] }, t, out); }
  }
  homely(c, t, id, out);
  // E at the forward end of the walk, on the doorway's side: what the second compartment is
  if (F && !S.sit) {
    const text = id === 'junk' ? LOOK.hold.slice(0, LOOK.hold.indexOf('.') + 1) : LOOK[F.name] || '';   // (the junk has no fo'c'sle beyond)
    if (text) out.spots.push({ id: 'fit-look', x: c.walkX * (c.door && c.door.dx < 0 ? -1 : 1), z: Math.min(zf - 0.3, S.walkZ1 ?? zf - 0.25), r: 0.35, label: `E look into the ${F.name}`, say: () => text, at: c.door ? [c.door.kind === 'hatch' ? c.door.x1 + 0.3 : c.door.dx, zf] : undefined, y: c.door ? (c.door.y0 + c.door.y1) / 2 : undefined });
  }
  void K; void xh; void yd; void sole; void za; void zx; void sole2;
  return out;
}

/** The rooms in the key strip: "saloon, the fo'c'sle through the door forward". */
export function planFit(plan) {
  const r = plan.rooms || [];
  if (r.length < 2) return;
  const how = plan.door && plan.door.kind === 'hatch' ? 'through the hatch forward' : plan.door && plan.door.kind === 'open' ? 'open forward' : 'through the door forward';
  plan.where = `${r[0].name}, the ${r[1].name} ${how}${r[2] ? ` and the ${r[2].name} beyond it` : ''}`;
}
export function useFit() { return false; }

// ───────── what makes each cabin somebody's ─────────
// Small things hung or set where nobody walks, by the ship: the fishermen's net floats and drying socks, the captain's curtains, globe
// and spy-glass, the trader's paper lanterns and tea things, the racing yacht's prize cups and signal flags, stores slung in nets.
function homely(c, t, id, out) {
  const { B, S, codes: K, COL, xh, xWall, yd, yc, za, zf, zr, sole, ports, py, PR } = c, ysh = S.shelf + 0.02, xs = S.xs, { box } = t;
  const curtains = (cols, len = 0.17) => {   // a pair drawn back beside every port, on a brass rod
    B.tag('cabin-curtains');
    for (const sx of [1, -1]) for (const z of ports) {
      const yt = py + PR + 0.045, xt = xWall(yt, z) - 0.035, yb = yt - 2 * PR - len + 0.06, xb = xWall(Math.max(yb, yd(z) + 0.01), z) - 0.03;
      B.rod(V(sx * xt, yt, z - PR - 0.07), V(sx * xt, yt, z + PR + 0.07), 0.006, 0.006, COL.brass, 5, true);
      for (const d of [-1, 1]) for (let i = 0; i < 3; i++) B.rod(V(sx * (xt - 0.004 * (i % 2)), yt, z + d * (PR + 0.052 - i * 0.022)), V(sx * xb, yb, z + d * (PR + 0.05 - i * 0.013)), 0.013, 0.016, cols[i % cols.length], 5, true);
    }
  };
  const net = (x, y, z, l, cols) => {   // a string net slung fore and aft from the deckhead, with something round in it
    for (let i = 0; i < 6; i++) { const u = (i + 0.5) / 6, k = Math.sin(Math.PI * u); B.geo(new THREE.SphereGeometry(0.052, 8, 6), cols[i % cols.length], B.at(x + (i % 2 ? 0.03 : -0.03), y - 0.17 * k - 0.03, z + (u - 0.5) * l * 0.8), K.CLOTH); }
    for (const o of [-0.075, 0, 0.075]) { let a = V(x, y, z - l / 2); for (let i = 1; i <= 6; i++) { const u = i / 6, k = Math.sin(Math.PI * u), b = V(x + o * k, y - 0.25 * k + Math.abs(o) * 1.2 * k, z + (u - 0.5) * l); B.rod(a, b, 0.004, 0.004, FIT.rope, 3); a = b; } }
  };
  // Pictures, so no wall is bare: a frame, a painted sea and what sails on it. On her side (sx 1 port, -1 starboard) at height y, lying to
  // the slope of the wall there; or on a bulkhead (face 1 looking forward, -1 aft) at x.
  const HUES = [['#a9cbd0', '#3f7f8c', '#efe6cf'], ['#e6b98a', '#5c6f86', '#b8533a'], ['#c9d7c0', '#4c7a6a', '#d9b25a'], ['#d8c9a6', '#7c6a4a', '#8c3a2c']];
  const picture = (at, w, h, k, frame = COL.woodDark) => {
    B.tag('cabin-homely');
    const [sky, sea, sail] = HUES[k % 4], m = new THREE.Matrix4(), X = new THREE.Vector3(), Yv = new THREE.Vector3(), N = new THREE.Vector3(), o = new THREE.Vector3();
    if (at.sx) { const { sx, y, z } = at, f = at.wall ? xWall : (yy, zz) => xh(zz, yy), P = (yy, zz) => V(sx * (f(yy, zz) - (at.wall ? 0.012 : 0.032)), yy, zz), c0 = P(y, z); Yv.copy(P(y + h / 2, z)).sub(P(y - h / 2, z)).normalize(); X.copy(P(y, z + sx * w / 2)).sub(P(y, z - sx * w / 2)).normalize(); N.crossVectors(X, Yv).normalize(); Yv.crossVectors(N, X); o.copy(c0); }
    else { X.set(at.face, 0, 0); Yv.set(0, 1, 0); N.set(0, 0, at.face); o.set(at.x, at.y, at.z + at.face * 0.008); }
    m.makeBasis(X, Yv, N).setPosition(o);
    const q = (x0, x1, y0, y1, d, col) => B.quad(V(x0, y0, d).applyMatrix4(m), V(x1, y0, d).applyMatrix4(m), V(x1, y1, d).applyMatrix4(m), V(x0, y1, d).applyMatrix4(m), col, N, N, N, N, K.CLOTH), t2 = (a, b2, c2, d, col) => B.tri(V(a[0], a[1], d).applyMatrix4(m), V(b2[0], b2[1], d).applyMatrix4(m), V(c2[0], c2[1], d).applyMatrix4(m), col, N, N, N, K.CLOTH);
    B.geo(new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.016), frame, m, K.PANEL);
    q(-w / 2, w / 2, -h * 0.12, h / 2, 0.0095, sky); q(-w / 2, w / 2, -h / 2, -h * 0.12, 0.0095, sea);
    const u = h * 0.36; t2([-u * 0.62, -h * 0.13], [u * 0.08, -h * 0.13], [u * 0.08, u], 0.0105, sail); t2([u * 0.14, -h * 0.13], [u * 0.6, -h * 0.13], [u * 0.14, u * 0.85], 0.0105, sail); q(-u * 0.6, u * 0.55, -h * 0.22, -h * 0.15, 0.0105, '#3a2c24');
  };
  const slung = Math.min(yc, yd(zf)) , zm = (za + 0.5 + zf) / 2;
  if (id === 'smack') {
    B.tag('cabin-homely');
    const y = yc - 0.13, x = -(xs + 0.12), z0 = za + 0.75, z1 = Math.min(zr, zf) - 0.12;   // a line over the galley: socks and a gansey drying
    B.rod(V(x, y, z0), V(x, y - 0.015, z1), 0.004, 0.004, FIT.rope, 3);
    ['#c9493a', '#c9493a', '#e8e0cc', '#e8e0cc'].forEach((col, i) => { const z = z0 + 0.1 + i * 0.125; box(0.02, 0.15, 0.055, col, x, y - 0.08, z, K.CLOTH); box(0.02, 0.05, 0.1, col, x, y - 0.17, z + 0.02, K.CLOTH); });
    const xf = xs + 0.16, zf0 = za + 0.62;   // glass net floats in their string, hung over the foot of the bunk
    [['#6fae9c', 0.075, 0.2], ['#5b93a8', 0.06, 0.3], ['#8bb58a', 0.055, 0.15]].forEach(([col, r, d], i) => { const z = zf0 + i * 0.13; B.rod(V(xf, yc - 0.02, z), V(xf, yc - d + r, z), 0.004, 0.004, FIT.rope, 3); B.geo(new THREE.SphereGeometry(r, 10, 8), col, B.at(xf, yc - d, z), K.PAINT); for (const a of [0, Math.PI / 2]) B.geo(new THREE.TorusGeometry(r + 0.003, 0.004, 3, 12), FIT.rope, B.at(xf, yc - d, z, 0, a, 0), K.CLOTH); });
  }
  if (id === 'schooner') { curtains(['#efe6cf', '#5d86a0']); net(-(xs + 0.12), yc - 0.05, zm - 0.2, 0.5, ['#d98f33', '#c65b2e', '#d9b64a']); }
  if (id === 'classic') {   // the captain's cabin
    curtains(['#8e2f2a', '#a83a31']);
    B.tag('cabin-homely');
    const x = xs + 0.2, y = yc - 0.075, z0 = zm - 0.34;   // his spy-glass in brackets under the deckhead, over the bunk
    B.rod(V(x, y, z0), V(x, y, z0 + 0.34), 0.028, 0.028, COL.brass, 9, true); B.rod(V(x, y, z0 + 0.34), V(x, y, z0 + 0.6), 0.022, 0.022, COL.woodDark, 9, true); B.rod(V(x, y, z0 + 0.6), V(x, y, z0 + 0.66), 0.026, 0.026, COL.brass, 9, true);
    for (const z of [z0 + 0.08, z0 + 0.52]) box(0.075, 0.07, 0.02, COL.wood, x, y + 0.02, z);
    const gz = za + 0.75, gx = xh(gz, ysh) - 0.13, gy = ysh + 0.15;   // the globe on the shelf at the foot of it
    B.geo(new THREE.SphereGeometry(0.075, 14, 10), '#7fb0b4', B.at(gx, gy, gz), K.PAINT); B.geo(new THREE.TorusGeometry(0.086, 0.006, 5, 20), COL.brass, B.at(gx, gy, gz, 0, 0.5, 0.4), K.METAL);
    for (const [a, b2, r] of [[0.3, 2.2, 0.035], [-0.4, 3.4, 0.04], [0.1, 4.4, 0.03]]) B.geo(new THREE.SphereGeometry(r, 7, 5), '#c9b878', B.at(gx + Math.sin(b2) * 0.05, gy + a * 0.08, gz + Math.cos(b2) * 0.05), K.PAINT);
    B.geo(new THREE.CylinderGeometry(0.012, 0.05, 0.08, 10), COL.woodDark, B.at(gx, ysh + 0.035, gz), K.PANEL);
  }
  if (id === 'junk') {   // the trader's: red paper lanterns, a tea set, a scroll
    B.tag('cabin-homely');
    for (const [x, z] of [[xs + 0.12, za + 0.85], [-(xs + 0.1), zf - 0.45]]) {
      const y = yc - 0.27; B.rod(V(x, yc - 0.01, z), V(x, y + 0.1, z), 0.004, 0.004, COL.woodDark, 3);
      B.geo(new THREE.SphereGeometry(0.1, 12, 9), '#c8372d', B.at(x, y, z, 0, 0, 0, 1, 0.82, 1), K.PAPER);
      for (const k of [-1, 1]) B.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.022, 10), '#d8a93e', B.at(x, y + k * 0.083, z), K.METAL);
      B.rod(V(x, y - 0.09, z), V(x, y - 0.2, z), 0.006, 0.014, '#d8a93e', 5, true);
    }
    c.lamps.length < c.LAMPS && c.lamps.push({ local: V(xs - 0.08, yc - 0.42, za + 0.95), col: new THREE.Color('#ff7a4a'), power: 0.16, flicker: 0.4 });
    for (const sx of [1, -1]) for (let i = 0; i < 2; i++) { const z = lerp(za + 0.75, zf - 0.6, i) , y0 = (yd(z) + py - PR) / 2 + 0.03; picture({ sx, wall: true, y: y0, z }, 0.42, Math.min(0.3, (py - PR - yd(z)) * 0.62), i + (sx > 0 ? 0 : 2), '#6a2f1e'); }   // four painted boards along the house sides
    const y = sole + 1.32, z = za + 0.012, x = -(xs + 0.12);   // the scroll on the after bulkhead: a mountain and a sail in ink
    box(0.24, 0.44, 0.004, '#ece2c8', x, y, z, K.CLOTH); for (const k of [-1, 1]) B.rod(V(x - 0.14, y + k * 0.225, z + 0.008), V(x + 0.14, y + k * 0.225, z + 0.008), 0.011, 0.011, COL.woodDark, 6, true);
    for (const [px, py2, w, h, rz] of [[-0.03, 0.06, 0.012, 0.15, 0.6], [0.045, 0.05, 0.012, 0.17, -0.65], [0.0, -0.1, 0.13, 0.008, 0.05], [-0.02, -0.06, 0.05, 0.05, 0.78], [0.07, -0.16, 0.022, 0.022, 0]]) box(w, h, 0.003, px === 0.07 ? '#b5382c' : '#33322f', x + px, y + py2, z + 0.004, K.CLOTH, 0, 0, rz);
  }
  if (id === 'ketch') { curtains(['#31566b', '#dfe4da']); net(-(xs + 0.12), yc - 0.05, zm - 0.55, 0.5, ['#9db35a', '#d9b64a', '#c65b2e']); }
  if (id === 'brig') { for (const [z, k] of [[zm - 0.45, 1], [zm + 0.45, 0]]) picture({ sx: 1, y: ysh + 0.52, z }, 0.44, 0.3, k, '#8a5a2a'); picture({ sx: -1, y: ysh + 0.66, z: za + 0.8 }, 0.4, 0.3, 2, '#8a5a2a'); picture({ face: 1, x: -(xs + 0.3), y: sole + 1.62, z: za }, 0.36, 0.28, 3, '#8a5a2a');
    net(-(xs + 0.14), slung - 0.05, zm - 0.1, 0.6, ['#d98f33', '#c9a15a', '#b9672f']); net(-(xs + 0.36), slung - 0.05, zm + 0.1, 0.55, ['#b6c07a', '#d9c98e']); }
  if (id === 'barque') {
    for (const [z, k] of [[za + 1.2, 0], [za + 2.7, 1], [za + 4.2, 2]]) picture({ sx: 1, y: ysh + 0.68, z }, 0.66, 0.44, k, '#b48a3e'); picture({ sx: -1, y: ysh + 1.02, z: zf - 0.9 }, 0.6, 0.42, 3, '#b48a3e');
    for (const [x, k] of [[-1.25, 1], [1.45, 3]]) picture({ face: 1, x, y: sole + 1.66, z: za }, 0.7, 0.5, k, '#b48a3e'); picture({ face: -1, x: 1.7, y: sole + 1.66, z: zf }, 0.7, 0.5, 2, '#b48a3e');
    t.chest(0.98, za + 0.24, sole, '#4f6b57'); t.chest(-1.05, za + 0.24, sole, '#8a4a32');   // two sea chests against the after bulkhead, either side of the ladder
    // the saloon table on turned legs before the starboard settee, a bench inboard of it, laid with a chart, mugs and a brass lamp; nets of stores over the galley
    B.tag('cabin-homely');
    const x = -1.12, z0 = 3.0, z1 = 4.3, zc = (z0 + z1) / 2, y = sole + 0.76, hw = 0.33;
    box(2 * hw, 0.04, z1 - z0, COL.wood, x, y - 0.02, zc); for (const k of [-1, 1]) { box(0.018, 0.05, z1 - z0, COL.woodDark, x + k * hw, y - 0.005, zc); box(2 * hw, 0.05, 0.018, COL.woodDark, x, y - 0.005, zc + k * (z1 - z0) / 2); }
    for (const k of [-1, 1]) { const z = zc + k * 0.42; B.rod(V(x, sole + 0.05, z), V(x, sole + 0.36, z), 0.055, 0.04, COL.woodDark, 9); B.rod(V(x, sole + 0.36, z), V(x, y - 0.04, z), 0.04, 0.06, COL.woodDark, 9); box(0.46, 0.05, 0.1, COL.woodDark, x, sole + 0.025, z); }
    box(0.03, 0.05, 0.84, COL.woodDark, x, sole + 0.2, zc);
    const xb = x + hw + 0.24; box(0.26, 0.035, z1 - z0 - 0.1, COL.wood, xb, sole + 0.44, zc); for (const k of [-1, 1]) box(0.2, 0.42, 0.04, COL.woodDark, xb, sole + 0.21, zc + k * 0.45);
    box(0.42, 0.004, 0.54, COL.sheet, x - 0.05, y + 0.003, zc - 0.12, K.CLOTH, 0, 0.06, 0); box(0.05, 0.05, 0.05, COL.iron, x - 0.2, y + 0.025, zc - 0.33, K.METAL); B.rod(V(x + 0.02, y + 0.012, zc - 0.2), V(x + 0.1, y + 0.012, zc), 0.004, 0.004, COL.brass, 4, true);
    for (const [mx, mz, col] of [[0.18, 0.3, '#3f6f93'], [-0.14, 0.38, '#e4ddca']]) B.geo(new THREE.CylinderGeometry(0.036, 0.032, 0.08, 9), col, B.at(x + mx, y + 0.04, zc + mz), K.PAINT);
    B.geo(new THREE.CylinderGeometry(0.05, 0.065, 0.06, 10), COL.brass, B.at(x, y + 0.03, zc + 0.24), K.METAL); B.geo(new THREE.CylinderGeometry(0.03, 0.036, 0.13, 10, 1, true), COL.glowLamp, B.at(x, y + 0.125, zc + 0.24), K.GLOW); B.geo(new THREE.CylinderGeometry(0.02, 0.04, 0.03, 10), COL.brass, B.at(x, y + 0.205, zc + 0.24), K.METAL);
    c.lamps.length < c.LAMPS && c.lamps.push({ local: V(x, y + 0.2, zc + 0.24), col: new THREE.Color('#ffc274'), power: 0.22, flicker: 0.4 });
    seatAt(out, c, 'sit', xb, zc, sole + 0.458, -Math.PI / 2, y);
    out.blocks.push({ x0: x - hw - 0.12, x1: xb + 0.25, z0: z0 - 0.14, z1: z1 + 0.14 });
    net(-(xs + 0.3), slung - 0.05, 0.6, 0.7, ['#d98f33', '#c9a15a', '#b9672f']); net(-(xs + 0.3), slung - 0.05, 1.45, 0.6, ['#b6c07a', '#d9c98e']);
  }
  if (id === 'yacht') {   // her season's pennants and a silver cup, the crew's oilskins by the door, her half model over the stove
    t.oilskin(0.43, yd(zf) - 0.13, zf - 0.004, -1, FIT.oilskin, { s: 0.74, hat: false }); t.oilskin(0.68, yd(zf) - 0.13, zf - 0.004, -1, '#b8382f', { s: 0.68, hat: false });
    B.tag('cabin-homely');
    { const x = -0.56, y = yd(zf) - 0.26, z = zf - 0.012, m = (px, py, pz) => B.at(x + px, y + py, z + pz);
      B.geo(rbox(0.5, 0.17, 0.018, 0.007), '#6e3d22', m(0, 0, 0), K.PANEL);
      const hull = (yt, yb, col) => { const n = 14; for (let i = 0; i < n; i++) { const S2 = (q) => { const u = q / n * 2 - 1, w = Math.max(0, 1 - Math.abs(u) ** 2.2), sh = 0.012 * u * u; return { x: u * 0.215, w, sh }; }, a = S2(i), b = S2(i + 1), P = (q, f) => V(x + q.x, y + 0.03 + q.sh + lerp(0, -0.052, f) * (0.25 + 0.75 * q.w), z - 0.009 - 0.034 * q.w * Math.cos(f * 1.35)); const nn = (f) => V(0, -0.7 * f, -1).normalize(); B.quad(P(a, yt), P(b, yt), P(b, yb), P(a, yb), col, nn(yt), nn(yt), nn(yb), nn(yb), K.PAINT); if (yt === 0) B.quad(P(a, 0), P(b, 0), V(x + b.x, y + 0.03 + b.sh, z - 0.008), V(x + a.x, y + 0.03 + a.sh, z - 0.008), '#c9a26c', V(0, 1, 0), V(0, 1, 0), V(0, 1, 0), V(0, 1, 0), K.PAINT); } };
      hull(0, 0.55, '#22456b'); hull(0.55, 0.64, '#f0ead8'); hull(0.64, 1, '#8c2f2a'); B.geo(rbox(0.075, 0.045, 0.016, 0.006), '#8c2f2a', m(-0.005, -0.036, -0.012), K.PAINT);
      B.box(0.16, 0.014, 0.003, COL.brass, x, y - 0.07, z - 0.0105, 0, 0, 0, K.METAL); }
    B.tag('cabin-homely');
    const y = Math.min(yd(zf - 0.2), yc) - 0.12, z0 = za + 1.25, z1 = zf - 0.12, sx = 1, x = (z) => sx * (xh(z, y - 0.05) - 0.05);
    let a = V(x(z0), yd(z0) - 0.09, z0); for (let i = 1; i <= 8; i++) { const z = z0 + (z1 - z0) * i / 8, b = V(x(z), yd(z) - 0.09 - 0.02 * Math.sin(Math.PI * i / 8), z); B.rod(a, b, 0.004, 0.004, FIT.rope, 3); const m = a.clone().lerp(b, 0.5), h = 0.1, w = 0.075, n = V(-sx, 0, 0); B.tri ? B.tri(V(m.x, m.y, m.z - w / 2), V(m.x, m.y, m.z + w / 2), V(m.x + 0.01, m.y - h, m.z), ['#c8372d', '#e9dfc2', '#2f5f86', '#e0ae3a'][i % 4], n, n, n) : box(0.004, h, w, ['#c8372d', '#e9dfc2', '#2f5f86', '#e0ae3a'][i % 4], m.x, m.y - h / 2, m.z, K.CLOTH); a = b; }
    const cz = za + 0.95, cx = xh(cz, ysh) - 0.11, m2 = '#d5d9dc', yc2 = S.shelf + (c.bunk ? 0.06 : 0);
    B.geo(new THREE.CylinderGeometry(0.035, 0.045, 0.03, 10), COL.woodDark, B.at(cx, yc2 + 0.015, cz), K.PANEL); B.geo(new THREE.CylinderGeometry(0.008, 0.026, 0.05, 8), m2, B.at(cx, yc2 + 0.055, cz), K.METAL);
    B.geo(new THREE.CylinderGeometry(0.048, 0.022, 0.08, 12, 1, true), m2, B.at(cx, yc2 + 0.12, cz), K.METAL); for (const k of [-1, 1]) B.geo(new THREE.TorusGeometry(0.026, 0.005, 4, 10), m2, B.at(cx, yc2 + 0.125, cz + k * 0.055, 0, Math.PI / 2, 0), K.METAL);
  }
}

// ───────── shared pieces ─────────
// a place to sit at a table (cabins.js tableSeat), looked at to use it
function seatAt(out, c, id, x, z, y, f, top) { const seat = tableSeat(c, x, z, y, f, top); if (seat) out.spots.push({ id, x, z, r: 1.3, at: [x, z], y, label: SIT_LABEL, seat }); }
// blocks: what stands on the sole of the second compartment (you walk round it: cabins.js walkForward)
function mk(c, blocks = []) {
  const { B, codes: K, xh, COL } = c;
  const box = (w, h, d, col, x, y, z, code = K.PANEL, rx = 0, ry = 0, rz = 0) => B.box(w, h, d, col, x, y, z, rx, ry, rz, code);
  // a berth on the sx side from its front (x = xin) to the hull, z0..z1, its mattress top at y: front board, mattress, blanket,
  // pillow, and (lee) a lee cloth laced up to the deckhead
  const block = (x0, x1, z0, z1, y) => { if (z1 > c.zf && (y == null || y < c.sole2 + 0.75)) blocks.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0, z1 }); };
  const berth = (sx, xin, z0, z1, y, { lee = true, blanket = FIT.blanket, under = true, yb = null, xMax = FIT.berthW } = {}) => {
    const xo = (z, yy) => Math.min(xh(z, yy) - 0.01, xin + xMax);
    const zc = (z0 + z1) / 2, len = z1 - z0; block(sx * (xin - 0.02), sx * 9, z0, z1, y);
    box(0.025, 0.16, len, c.PAL.beam, sx * (xin - 0.012), y - 0.04, zc);   // the berth's front board
    if (under) box(0.02, Math.max(0.02, y - 0.12 - (yb ?? c.soleAt(zc))), len, c.PAL.wall[0], sx * (xin - 0.01), (y - 0.12 + (yb ?? c.soleAt(zc))) / 2, zc, c.PAL.wall[1]);
    c.run(z0, z1, (a, b) => {
      const n = V(0, 1, 0);
      B.quad(V(sx * xin, y, a), V(sx * xin, y, b), V(sx * xo(b, y), y, b), V(sx * xo(a, y), y, a), FIT.ticking, n, n, n, n, K.CLOTH);
      const yq = y + 0.03, a2 = a, b2 = Math.min(b, z1 - 0.42);
      if (b2 > a2) {   // the blanket, over whoever slept here last: plump down the middle, turned back at the neck
        const Xq = (z, u) => lerp(xin + 0.012, xo(z, yq) - 0.012, u), H4 = [-0.02, 0.022, 0.034, 0.022, -0.01], U4 = [0, 0.14, 0.45, 0.8, 1], N4 = [-1, -0.35, 0, 0.35, 0.9].map((q) => V(sx * q, 1, 0).normalize());
        for (let k = 0; k < 4; k++) B.quad(V(sx * Xq(a2, U4[k]), yq + H4[k], a2), V(sx * Xq(b2, U4[k]), yq + H4[k], b2), V(sx * Xq(b2, U4[k + 1]), yq + H4[k + 1], b2), V(sx * Xq(a2, U4[k + 1]), yq + H4[k + 1], a2), blanket, N4[k], N4[k], N4[k + 1], N4[k + 1], K.CLOTH);
        if (b2 > z1 - 0.421) for (const [d, w, col] of [[0, 0.09, '#eeeae0'], [-0.16, 0.025, '#e2d6b8'], [-0.21, 0.025, '#e2d6b8']]) for (let k = 0; k < 4; k++) B.quad(V(sx * Xq(b2, U4[k]), yq + H4[k] + 0.006, b2 + d - w), V(sx * Xq(b2, U4[k]), yq + H4[k] + 0.006, b2 + d), V(sx * Xq(b2, U4[k + 1]), yq + H4[k + 1] + 0.006, b2 + d), V(sx * Xq(b2, U4[k + 1]), yq + H4[k + 1] + 0.006, b2 + d - w), col, N4[k], N4[k], N4[k + 1], N4[k + 1], K.CLOTH);
      }
    });
    { const w = Math.max(0.16, Math.min(0.46, xo(z1 - 0.2, y) - xin - 0.06)); B.geo(squareCushion(0.11, w, 0.29).rotateZ(Math.PI / 2), '#eeeae0', B.at(sx * (xin + xo(z1 - 0.2, y)) / 2, y + 0.055, z1 - 0.2, 0, sx * 0.05, 0), K.CLOTH); }   // the pillow
    if (lee) {   // the lee cloth: canvas up from the front board, its lanyards to the deckhead
      const f = V(-sx, 0, 0), za2 = z0 + 0.15, zb2 = z1 - 0.5, m = Math.max(3, Math.round((zb2 - za2) / 0.3)), top = (u) => y + FIT.leeH - 0.05 * Math.abs(Math.sin(u * m * Math.PI)) , n = m * 4, P = (u, up) => V(sx * (xin + (up ? 0.02 : 0.01) + (up ? 0 : 0.0)), up ? top(u) : y + 0.02, lerp(za2, zb2, u));
      for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, mid = (u) => { const q = P(u, 0).lerp(P(u, 1), 0.5); q.x -= sx * 0.018; return q; };   // canvas that bellies a little into the walk, its hem dipping between the lanyards
        const n0 = V(-sx, -0.25, 0).normalize(), n1 = V(-sx, 0.25, 0).normalize(); B.quad(P(a, 0), P(b, 0), mid(b), mid(a), FIT.canvas, n0, n0, f, f, K.CLOTH); B.quad(mid(a), mid(b), P(b, 1), P(a, 1), FIT.canvas, f, f, n1, n1, K.CLOTH); B.rod(P(a, 1), P(b, 1), 0.006, 0.006, FIT.rope, 4); }
      for (let k = 0; k <= m; k++) { const p = P(k / m, 1); B.rod(p, V(p.x + sx * 0.04, c.yd(p.z) - 0.05, p.z), 0.0045, 0.0045, FIT.rope, 4); }
    }
  };
  // an oilskin jacket and a sou'wester on a hook on a surface facing dir (+1 forward, -1 aft) at (x, y, z)
  const oilskin = (x, y, z, dir = 1, col = FIT.oilskin, o = {}) => {   // (it swings along the wall as she heels, and a little off it as she pitches)
    const s = o.s || 0.86, pitch = dir > 0 ? [-0.35, 0.02] : [-0.02, 0.35];
    if (dir > 0 && z > c.zf - 0.05) blocks.push({ x0: x - 0.27 * s, x1: x + 0.27 * s, z0: z - 0.02, z1: z + 0.2 * s + 0.07, eyes: true });
    c.hang(x, y, z + dir * 0.04, { lz: [-0.45, 0.45], lx: pitch, len: 0.6, ...o.hang }, () => oilskinCoat(B, x, y, z, dir > 0 ? 0 : Math.PI, col, { s, hatSide: 0.9, ...o }));
  };
  // a lantern hung from the deckhead at (x, z), lit after dark like the cabin's other lamps
  const lantern = (x, z, power = FIT.lampPower) => {
    const y = c.yd(z) - (z < c.zx - 0.2 ? 0.06 : 0.03);
    if (z > c.zf) blocks.push({ x0: x - 0.13, x1: x + 0.13, z0: z - 0.13, z1: z + 0.13, eyes: true });
    c.hang(x, y, z, { len: 0.22, lx: z > c.zx - 0.2 ? [-0.05, 0.5] : [-0.7, 0.7] }, () => hangLantern(B, x, y, z, { glow: COL.glowLamp }));   // (hung close by a bulkhead it swings off it only)
    if (c.lamps.length < c.LAMPS) c.lamps.push({ local: V(x, y - 0.165, z), col: new THREE.Color('#ffb868'), power, flicker: 0.9 });
  };
  const chest = (x, z, y, col = FIT.chest, ry = 0) => {   // a sea chest with rope beckets
    { const l = Math.abs(Math.sin(ry)) > 0.7; block(x - (l ? 0.2 : 0.33), x + (l ? 0.2 : 0.33), z - (l ? 0.33 : 0.2), z + (l ? 0.33 : 0.2)); }
    box(0.62, 0.36, 0.36, col, x, y + 0.18, z, K.PBOARD, 0, ry, 0);
    box(0.65, 0.04, 0.39, c.PAL.beam, x, y + 0.37, z, K.PANEL, 0, ry, 0);
    for (const s of [1, -1]) B.geo(new THREE.TorusGeometry(0.05, 0.012, 4, 8, Math.PI), FIT.rope, B.at(x + Math.cos(ry) * s * 0.33, y + 0.28, z - Math.sin(ry) * s * 0.33, 0, ry + Math.PI / 2, 0));
  };
  const sailbag = (x, y, z, s = 1, col = FIT.bag, rz = 0, binned = false) => {   // (binned: one of many behind boards, only its top seen: fewer triangles, no neck)
    block(x - 0.2 * s, x + 0.2 * s, z - 0.32 * s, z + 0.34 * s, y);
    if (binned) { const g = new THREE.SphereGeometry(0.2 * s, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.62), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const yy = p.getY(i); p.setY(i, yy * (yy > 0 ? 0.75 : 0.55)); p.setX(i, p.getX(i) * (1 + 0.08 * Math.sin(i * 1.7))); } g.computeVertexNormals(); B.geo(g, col, B.at(x, y + 0.1 * s, z, 0, 0.4, rz, 1, 1, 1.6), K.CLOTH); return; }
    // a stuffed bag lying on its side, lumpy, settled where it lies, its neck drawn up with a line, a band round it
    const g = loft([[-0.312, 0.001, 0.001], [-0.31, 0.03, 0.028], [-0.3, 0.1, 0.09], [-0.25, 0.145, 0.125], [-0.12, 0.158, 0.135], [0.02, 0.15, 0.13], [0.14, 0.152, 0.128], [0.22, 0.11, 0.095], [0.255, 0.035, 0.033], [0.27, 0.03, 0.028], [0.3, 0.055, 0.045], [0.304, 0.05, 0.04], [0.296, 0.001, 0.001]], 13), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), k = 1 + 0.045 * Math.sin(a * 3 + p.getY(i) * 11) + 0.03 * Math.sin(a * 5 - p.getY(i) * 23); let q = p.getZ(i) * k; if (q > 0.08) q = 0.08 + (q - 0.08) * 0.35; p.setX(i, p.getX(i) * k); p.setZ(i, q); }   // (z: down when it lies)
    g.computeVertexNormals(); g.rotateX(Math.PI / 2); g.scale(s, s, s);
    const m = B.at(x, y + 0.092 * s, z, 0, 0.35, 0); B.geo(g, col, m, K.CLOTH);
    B.geo(new THREE.TorusGeometry(0.036 * s, 0.007, 5, 10), FIT.rope, m.clone().multiply(B.at(0, 0, 0.262 * s)), 0); B.geo(new THREE.CylinderGeometry(0.153 * s, 0.153 * s, 0.03 * s, 16, 1, true, -Math.PI * 0.5, Math.PI), '#2f5f86', m.clone().multiply(B.at(0, 0.0, 0.03 * s, -Math.PI / 2, 0, 0, 1.02, 1, 0.9)), K.CLOTH);
  };
  const cask = (x, y, z, r = 0.16, h = 0.42, lying = false) => {
    block(x - r * 1.12, x + r * 1.12, z - (lying ? h / 2 : r * 1.12), z + (lying ? h / 2 : r * 1.12), y - r);
    const g = new THREE.CylinderGeometry(r, r, h, 12, 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + 0.12 * Math.cos(p.getY(i) / h * Math.PI); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    g.computeVertexNormals();
    B.geo(g, FIT.cask, B.at(x, y, z, lying ? Math.PI / 2 : 0, 0, 0), K.PANEL);
    for (const f of [-0.32, 0.32]) { const R = (q) => r * (1 + 0.12 * Math.cos((f + q) * Math.PI)) + 0.006; B.geo(new THREE.CylinderGeometry(R(0.03), R(-0.03), 0.024, 12, 1, true), FIT.hoop, B.at(x, y + (lying ? 0 : f * h), z + (lying ? f * h : 0), lying ? Math.PI / 2 : 0, 0, 0), K.METAL); }
  };
  const crate = (x, y, z, w, h, d, ry = 0, col = FIT.crate) => {   // a slatted case: boards with gaps between them on corner battens, a lid with two ledges
    const m = B.at(x, y + h / 2, z, 0, ry, 0), put = (g, cl, dx, dy, dz, cd) => B.geo(g, cl, m.clone().multiply(B.at(dx, dy, dz)), cd), n = Math.max(2, Math.round(h / 0.13)), dk = '#7a5230';
    put(new THREE.BoxGeometry(w - 0.03, h - 0.02, d - 0.03), '#4a3524', 0, 0, 0, K.PAINT);
    for (let k = 0; k < n; k++) { const yy = -h / 2 + (k + 0.5) * h / n, hh = h / n - 0.014; put(new THREE.BoxGeometry(w, hh, 0.012), col, 0, yy, d / 2 - 0.009, 12); put(new THREE.BoxGeometry(w, hh, 0.012), col, 0, yy, -d / 2 + 0.009, 12); for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.012, hh, d), col, s * (w / 2 - 0.006), yy, 0, WOODZ); }
    for (const a of [-1, 1]) { for (const b of [-1, 1]) put(new THREE.BoxGeometry(0.05, h, 0.014), dk, a * (w / 2 - 0.03), 0, b * (d / 2 + 0.003), 13); put(new THREE.BoxGeometry(0.05, 0.016, d - 0.02), dk, a * w * 0.28, h / 2 + 0.014, 0, WOODZ); }
    put(new THREE.BoxGeometry(w + 0.01, 0.014, d + 0.01), col, 0, h / 2 + 0.002, 0, K.PANEL);
  };
  return { blocks, crate, box, berth, oilskin, lantern, chest, sailbag, cask, block };
}

// Where on the forward face of the saloon's bulkhead an oilskin hangs clear of the doorway (k: the next hook along).
function besideDoor(c, k = 0) {
  const d = c.door; if (!d) return 0.4;
  return d.dx > 0.05 ? d.x0 - 0.36 - k * 0.48 : d.x1 + 0.2 + k * 0.48;
}
// ───────── per boat ─────────
// The cutter: a V berth forward of the mast (two berths that meet in the bow), sail bags on it, oilskins on the bulkhead.
function forepeak(c, t) {
  const { zf, zx, sole2, xh } = c, mz = (c.masts[0] || { z: zf + 0.5 }).z, z0 = mz + 0.25, y = sole2 + FIT.berthTop;
  if (zx - z0 > 0.6) for (const sx of [1, -1]) {
    const xin = 0.06;   // the V: both berths' fronts meet on the centre line, an infill between them
    t.berth(sx, xin, z0, zx - 0.02, y, { lee: false, blanket: sx > 0 ? FIT.blanket : FIT.blanketB, xMax: 0.9 });
  }
  t.sailbag(0.34, y + 0.03, z0 + 0.5, 0.75, FIT.bag); t.sailbag(-0.3, y + 0.03, z0 + 0.62, 0.7, '#c8443a', 0.3);
  t.oilskin(besideDoor(c), Math.min(sole2 + 1.0, c.yd(zf) - 0.12), zf + 0.014, 1);
  t.lantern(-0.46, (zf + mz) / 2 + 0.05);
}
// The schooner: a pilot berth each side, high and outboard, lee cloths, lockers under; a sea chest; a lantern.
function pilotBerths(c, t) {
  const { zf, zx, sole2, xh, masts } = c, mz = (masts[0] || { z: zf }).z, z0 = Math.max(zf + 0.12, mz + 0.22), z1 = zx - 0.08, y = sole2 + 0.62;
  for (const sx of [1, -1]) {
    const xin = Math.max(0.36, xh((z0 + z1) / 2, y) - 0.6);
    t.berth(sx, xin, z0, z1, y, { blanket: sx > 0 ? FIT.blanket : FIT.blanketB });
    const xl = xin, n = Math.max(2, Math.round((z1 - z0) / 0.5));   // the lockers under: doors in the berth's face
    for (let i = 0; i < n; i++) { const zc = lerp(z0, z1, (i + 0.5) / n); t.box(0.012, 0.3, (z1 - z0) / n - 0.08, c.PAL.trim, sx * (xl - 0.02), sole2 + 0.3, zc); }
  }
  t.chest(0, zx - 0.3, sole2, FIT.chest, 0);
  t.oilskin(besideDoor(c), c.yd(zf) - 0.12, zf + 0.014, 1);
  t.lantern(0, zx - 0.13);
}
// The three-master: crew's bunks, two tiers each side with lee cloths, sea chests on the sole between them.
// out.blocks (a walk forward, S.walkFwd): the sea chests stand at the berths' fronts, where you can walk round them.
function crewBunks(c, t, out = null) {
  const { zf, zx, sole2, xh, masts } = c, mz = (masts[0] || { z: zf }).z, z0 = Math.max(zf + 0.12, mz + 0.25), z1 = zx - 0.06, walk = !!(out && c.S.walkFwd);
  let xin0 = 9;
  for (const sx of [1, -1]) for (const [k, y] of [[0, sole2 + 0.32], [1, sole2 + 0.86]]) {
    const xin = Math.max(0.34, xh((z0 + z1) / 2, y) - 0.62); xin0 = Math.min(xin0, xin);
    t.berth(sx, xin, z0, z1, y, { blanket: (k + (sx > 0 ? 1 : 0)) % 2 ? FIT.blanket : FIT.blanketB, under: k === 0, lee: k === 1 || sx < 0 });
  }
  if (walk) {   // the chests lengthwise at the berths' fronts
    const xc = xin0 - 0.24, cz = [z0 + 0.8, z1 - 0.9];
    t.chest(xc, cz[0], sole2, FIT.chest, Math.PI / 2); t.chest(-xc, cz[1], sole2, FIT.chestB, Math.PI / 2);
    out.blocks.push({ x0: xc - 0.2, x1: xin0 + 0.1, z0: cz[0] - 0.33, z1: cz[0] + 0.33 }, { x0: -xin0 - 0.1, x1: -xc + 0.2, z0: cz[1] - 0.33, z1: cz[1] + 0.33 });
    if (xin0 > 1.35) {   // the barque's wide half deck: the apprentices' mess table down the middle, a bench each side, a game of draughts left on it
      const { B, COL, codes: K } = c, zc = (z0 + z1) / 2 + 0.35, y = sole2 + 0.74, L = 1.5;
      t.box(0.62, 0.04, L, COL.wood, 0, y, zc, K.PANEL); for (const k of [-1, 1]) t.box(0.02, 0.05, L, COL.woodDark, k * 0.31, y + 0.015, zc, K.PANEL);
      for (const k of [-1, 1]) { t.box(0.5, 0.05, 0.09, COL.woodDark, 0, sole2 + 0.03, zc + k * 0.52, K.PANEL); t.box(0.09, 0.66, 0.07, COL.woodDark, 0, sole2 + 0.38, zc + k * 0.52, K.PANEL);
        t.box(0.24, 0.035, L - 0.1, COL.wood, k * 0.56, sole2 + 0.44, zc, K.PANEL); for (const q of [-1, 1]) t.box(0.2, 0.42, 0.04, COL.woodDark, k * 0.56, sole2 + 0.21, zc + q * 0.55, K.PANEL); }
      t.box(0.03, 0.05, 1.04, COL.woodDark, 0, sole2 + 0.2, zc, K.PANEL);
      t.box(0.32, 0.012, 0.32, '#e2d2a8', 0.02, y + 0.027, zc - 0.1, K.PAINT, 0, 0.12, 0); for (let i = 0; i < 4; i++) for (let j = i % 2; j < 4; j += 2) t.box(0.07, 0.003, 0.07, '#5a3a26', -0.09 + i * 0.074, y + 0.034, zc - 0.21 + j * 0.074, K.PAINT, 0, 0, 0);
      for (const [mx, mz, col] of [[0.2, 0.32, '#3f6f93'], [-0.19, 0.42, '#e4ddca'], [-0.2, -0.5, '#8c2f2a']]) B.geo(new THREE.CylinderGeometry(0.036, 0.032, 0.08, 8), col, B.at(mx, y + 0.06, zc + mz), K.PAINT);
      for (const k of [-1, 1]) seatAt(out, { ...c, sole: sole2 }, k < 0 ? 'sit2' : 'sit3', k * 0.56, zc, sole2 + 0.458, -k * Math.PI / 2, y);
      out.blocks.push({ x0: -0.7, x1: 0.7, z0: zc - L / 2 - 0.05, z1: zc + L / 2 + 0.05 });
    }
  } else t.chest(0, z1 - 0.3, sole2, FIT.chest, 0.05);   // (one at the forward end, the way between the bunks kept clear)
  for (const [k, col] of [[0, FIT.oilskin], [1, '#2f3a42']]) t.oilskin(besideDoor(c, k), c.yd(zf) - 0.12, zf + 0.014, 1, col);
  t.lantern(0, zx - 0.13, 0.11);
}
// The smack's fish hold: pounds of loose boards in their stanchions, fish boxes stacked, ice, baskets, a shovel.
function fishHold(c, t) {
  const { zf, zx, sole2, xh, codes: K } = c, y = sole2;
  for (const z of [zf + 0.7, zf + 1.4]) {   // the pound boards across the hold, on stanchions
    for (const sx of [1, -1]) t.box(0.06, 0.62, 0.06, FIT.fishbox, sx * 0.5, y + 0.31, z, K.PANEL);
    for (let k = 0; k < 3; k++) t.box(Math.min(1.6, 2 * xh(z, y + 0.15 + k * 0.2) - 0.1), 0.16, 0.025, FIT.fishbox, 0, y + 0.1 + k * 0.19, z, K.PANEL);
  }
  for (const [x, z, k] of [[0.55, zf + 0.35, 3], [-0.55, zf + 0.3, 2], [0.5, zf + 1.05, 2], [-0.45, zf + 1.8, 3]]) for (let i = 0; i < k; i++) {
    t.box(0.5, 0.14, 0.34, FIT.fishbox, x, y + 0.07 + i * 0.145, z + (i % 2) * 0.03, K.PANEL, 0, (i % 2) * 0.08, 0);
    t.box(0.44, 0.02, 0.28, FIT.ice, x, y + 0.13 + i * 0.145, z + (i % 2) * 0.03, K.PAINT);
  }
  for (const [x, z] of [[-0.15, zf + 1.05], [0.15, zf + 1.85]]) t.box(0.42, 0.2, 0.42, FIT.ice, x, y + 0.1, z, K.PAINT, 0, 0.3, 0);   // blocks of ice under sacking
  for (const [x, z] of [[0.6, zx - 0.6], [-0.15, zx - 0.45]]) {   // baskets
    c.B.geo(new THREE.CylinderGeometry(0.2, 0.15, 0.3, 12, 1, true), FIT.sack, c.B.at(x, y + 0.15, z), K.CLOTH);
    c.B.geo(new THREE.TorusGeometry(0.2, 0.015, 4, 12), FIT.crate, c.B.at(x, y + 0.3, z, Math.PI / 2, 0, 0), K.PANEL);
  }
  c.B.rod(V(-0.6, y + 0.02, zf + 2.3), V(-0.55, y + 0.95, zf + 2.15), 0.016, 0.016, FIT.crate, 5, true);   // a shovel
  t.box(0.24, 0.02, 0.28, c.COL.iron, -0.6, y + 0.03, zf + 2.42, K.METAL, 0.3, 0, 0);
}
// The ketch's store room: casks, sacks and crates; the lab's specimen jars on racks with fiddles.
function storeRoom(c, t) {
  const { zf, zx, sole2, xh, codes: K, masts } = c, y = sole2, mz = (masts[0] || { z: zf + 0.8 }).z;
  t.cask(-0.62, y + 0.21, zf + 0.35); t.cask(-0.62, y + 0.63, zf + 0.35, 0.14, 0.38); t.cask(-0.64, y + 0.17, zf + 0.85, 0.17, 0.42, true);   // (to starboard: the way forward is to port of the mast)
  for (const [x, z, s] of [[-0.55, mz + 0.5, 1], [-0.3, mz + 0.62, 0.8], [-0.5, mz + 0.55, 0.7]]) t.sailbag(x, y, z, s, FIT.sack, 0.2);
  for (const [x, z, h] of [[0.4, zx - 0.55, 0.32], [0.38, zx - 0.55, 0.3]]) { t.crate(x, y + (h < 0.31 ? 0.35 : 0), z, 0.42, h, 0.36, h < 0.31 ? 0.12 : 0); t.block(x - 0.21, x + 0.21, z - 0.18, z + 0.18); }
  // the jar racks: two shelves each side on the hull, a fiddle rail, rows of glass jars with brass lids
  for (const sx of [1, -1]) for (const ys of [y + 0.95, y + 1.22]) {
    const z0 = zf + 0.15, z1 = Math.min(zx - 0.2, mz - 0.25); if (z1 - z0 < 0.3 || ys > c.yd(z1) - 0.12) continue;
    const xi = xh((z0 + z1) / 2, ys) - 0.2;
    t.box(0.2, 0.02, z1 - z0, c.PAL.beam, sx * (xi + 0.09), ys, (z0 + z1) / 2, K.PANEL);
    t.box(0.012, 0.04, z1 - z0, c.PAL.beam, sx * xi, ys + 0.05, (z0 + z1) / 2, K.PANEL);
    for (let z = z0 + 0.06; z < z1 - 0.04; z += 0.09) {
      const hh = 0.1 + 0.04 * Math.abs(Math.sin(z * 17));
      c.B.geo(new THREE.CylinderGeometry(0.034, 0.034, hh, 10), FIT.jar, c.B.at(sx * (xi + 0.08), ys + 0.01 + hh / 2, z), K.PAINT);
      c.B.geo(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 10), c.COL.brass, c.B.at(sx * (xi + 0.08), ys + 0.018 + hh, z), K.METAL);
    }
  }
  // forward: a rack across the bulkhead behind battens, tins and boxes and coils of line in it, sacks on the sole beside the cases
  { const B = c.B, z = zx - 0.13; for (const ys of [y + 0.42, y + 0.8]) { const w = Math.min(xh(zx - 0.05, ys), xh(zx - 0.25, ys)) - 0.03; if (w < 0.3) continue; B.box(2 * w, 0.02, 0.24, c.PAL.beam, 0, ys, z, 0, 0, 0, K.PANEL); B.box(2 * w, 0.045, 0.012, c.PAL.beam, 0, ys + 0.07, z - 0.12, 0, 0, 0, K.PANEL);
      const col = ['#b5483a', '#3f6f93', '#d9c07a', '#5f8a5a', '#d8d2bc']; for (let k = 0, x = -w + 0.08; x < w - 0.07; k++) { const q = (k * 3 + (ys > y + 0.6 ? 1 : 0)) % 5; if (q < 3) { B.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 12), col[(k + q) % 5], B.at(x, ys + 0.075, z), K.PAINT); B.geo(new THREE.CylinderGeometry(0.0515, 0.0515, 0.05, 12, 1, true), '#efe6cf', B.at(x, ys + 0.075, z), K.PAINT); x += 0.118; } else if (q === 3) { B.geo(rbox(0.16, 0.15, 0.18, 0.006), '#a8814f', B.at(x + 0.035, ys + 0.085, z), K.PANEL); x += 0.2; } else { for (let r = 0; r < 3; r++) B.geo(new THREE.TorusGeometry(0.06 - 0.004 * r, 0.014, 5, 12), FIT.rope, B.at(x + 0.02, ys + 0.025 + r * 0.025, z, Math.PI / 2, 0, 0), K.CLOTH); x += 0.17; } } }
    t.sailbag(-0.32, y, zx - 0.62, 0.9, FIT.sack); }
  t.lantern(-0.5, (zf + mz) / 2);
}
// The brigantine's hold (forward of the great cabin, to the bulkhead of the crew's fo'c'sle at c.partDoor.z): casks chocked
// along each side, crates and sacks amidships clear of the walk to the doorway, a hawser coiled by the mast, a lantern.
// out.blocks (a walk forward, S.walkFwd, the barque's wide hold): the cargo stowed out by the casks, clear of the walk, each
// piece's extent a block.
function shipHold(c, t, out = null) {
  const { zf, sole2, xh, codes: K, masts } = c, y = sole2, zp = c.partDoor ? c.partDoor.z : c.zx, mz = (masts[0] || { z: (zf + zp) / 2 }).z;
  const walk = !!(out && c.S.walkFwd), wx = walk ? 1.25 : 0, blk = (x, z, hx, hz) => { if (walk) out.blocks.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz }); };
  for (const sx of [1, -1]) for (let z = zf + 0.45; z < zp - 0.4; z += 0.62) {   // casks lying fore and aft on their chocks, a second tier on the first
    const x = sx * (xh(z, y + 0.25) - 0.3);
    if (Math.abs(z - mz) < 0.45) continue;
    t.cask(x, y + 0.2, z, 0.19, 0.5, true);
    if ((z - zf) % 1.24 < 0.62) t.cask(x * 0.92, y + 0.56, z + 0.2, 0.17, 0.46, true);
  }
  for (const [x0, z, h] of [[-0.35, mz - 1.1, 0.4], [-0.35, mz - 1.1, 0.34], [0.05, zp - 0.9, 0.38]]) {
    const x = x0 + Math.sign(x0 || 1) * wx; blk(x, z, 0.3, 0.26);
    t.crate(x, y + (h === 0.34 ? 0.43 : 0), z, 0.5, h, 0.42, h === 0.34 ? 0.2 : 0);
  }
  for (const [x0, z, s] of [[0.3, mz + 0.8, 1.1], [0.05, mz + 1.05, 0.9], [-0.3, zf + 0.7, 1]]) { const x = x0 + Math.sign(x0) * wx; blk(x, z, 0.24 * s, 0.24 * s); t.sailbag(x, y, z, s, FIT.sack, 0.2); }
  if (walk && zp - zf > 6) for (const sx of [1, -1]) for (let z = mz + 1.9; z < zp - 1.2; z += 1.5) {   // (a big hold: crates and bales in tiers each side of the way)
    const x = sx * 1.45, w = 0.62; blk(x, z, 0.36, 0.48);
    t.box(w, 0.46, 0.84, FIT.crate, x, y + 0.23, z, K.PANEL, 0, 0.03 * sx, 0); t.box(w * 0.92, 0.4, 0.56, sx > 0 ? '#b08a5a' : FIT.crate, x, y + 0.66, z - 0.1, K.PANEL, 0, -0.08 * sx, 0);
    for (const k of [-0.28, 0.28]) t.box(w + 0.02, 0.05, 0.05, '#86663f', x, y + 0.4, z + k, K.PANEL, 0, 0.03 * sx, 0);
  }
  const hx = 0.45 + wx; blk(hx, mz - 0.55, 0.38, 0.38);
  c.B.geo(new THREE.TorusGeometry(0.32, 0.06, 6, 16), FIT.rope, c.B.at(hx, y + 0.06, mz - 0.55, Math.PI / 2, 0, 0), K.CLOTH);   // the hawser, coiled down
  c.B.geo(new THREE.TorusGeometry(0.24, 0.055, 6, 14), FIT.rope, c.B.at(hx, y + 0.17, mz - 0.55, Math.PI / 2, 0, 0), K.CLOTH);
  t.lantern(-0.9, (zf + mz) / 2);
}
// The junk's hold: two bins of loose cargo behind boards each side of the way forward, sacks and jars of oil in them, casks by
// the mainmast, a coil of hawser and a lantern under the hatch.
function junkHold(c, t) {
  const { B, zf, zx, sole2: y, xh, codes: K, masts } = c, mz = (masts[masts.length - 1] || { z: zx - 1 }).z, x0 = 0.52;
  for (const sx of [1, -1]) for (const [a, b] of [[zf + 0.75, zf + 2.3], [zf + 2.45, mz - 0.7]]) {
    for (let k = 0; k < 3; k++) t.box(0.03, 0.15, b - a, FIT.crate, sx * x0, y + 0.09 + k * 0.17, (a + b) / 2);   // the bin boards, on their stanchions
    for (const z of [a, (a + b) / 2, b]) t.box(0.07, 0.62, 0.07, c.PAL.beam, sx * (x0 + 0.045), y + 0.31, z);
    for (const z of [a, b]) for (let k = 0; k < 3; k++) { const x1 = xh(z, y + 0.09 + k * 0.17) - 0.03; if (x1 > x0 + 0.1) t.box(x1 - x0, 0.15, 0.03, FIT.crate, sx * (x0 + x1) / 2, y + 0.09 + k * 0.17, z); }
    t.block(sx * x0, sx * 9, a, b);
    for (let i = 0, z = a + 0.32; z < b - 0.25; z += 0.42, i++) {
      if ((i + (sx > 0 ? 0 : 1)) % 3 === 2) { for (const dx of [0.22, 0.48]) { const g = new THREE.LatheGeometry([[0.09, 0], [0.16, 0.14], [0.17, 0.28], [0.1, 0.42], [0.07, 0.45], [0.09, 0.48]].map((q) => new THREE.Vector2(q[0], q[1])), 9); B.geo(g, i % 2 ? '#6d4a34' : '#4f5b45', B.at(sx * (x0 + dx), y, z), K.PAINT); B.geo(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 10), FIT.canvas, B.at(sx * (x0 + dx), y + 0.485, z), K.CLOTH); } }   // glazed oil jars, tied down with cloth
      else for (const [dx, dy, s] of [[0.24, 0, 0.95], [0.56, 0.02, 0.95], [0.38, 0.24, 0.85]]) t.sailbag(sx * (x0 + dx), y + dy, z, s, i % 2 ? FIT.sack : '#b9a273', 0.15, true);
    }
  }
  for (const [x, z] of [[0.62, mz - 0.28], [0.62, mz + 0.24], [-0.62, mz - 0.28]]) t.cask(x, y + 0.24, z, 0.18, 0.48);
  B.geo(new THREE.TorusGeometry(0.26, 0.055, 6, 14), FIT.rope, B.at(-0.66, y + 0.06, mz + 0.3, Math.PI / 2, 0, 0), K.CLOTH); B.geo(new THREE.TorusGeometry(0.2, 0.05, 6, 12), FIT.rope, B.at(-0.66, y + 0.16, mz + 0.3, Math.PI / 2, 0, 0), K.CLOTH);
  t.block(-0.98, -0.34, mz - 0.02, mz + 0.62);
  t.lantern(0.72, zf + 1.3); t.lantern(-0.72, mz - 0.6);
}
// The racing yacht: a pipe cot each side in the forepeak, its canvas laced in the frame, from the bulkhead to the bow, over her sail bags. Hauled
// up against the deck they are out of the way; with the bunk part the port one is let down and made up, and you can sleep in it.
function yachtPeak(c, t, out) {
  const { B, zf, zx, sole2, xh, codes: K, masts, COL } = c, mz = (masts[0] || { z: zf + 0.8 }).z, z0 = zf + 0.1, z1 = zx - 0.12, y0 = sole2 + 0.72, n = 8;
  for (const sx of [1, -1]) {
    const down = c.bunk && sx > 0, zAt = (k) => lerp(z0, z1, k / n), out1 = (z, y) => xh(z, y) - 0.045;
    // o: the hinged side by the hull, i: the side you get in at (up: hauled up under the deck)
    const O = [], I = [];
    for (let k = 0; k <= n; k++) { const z = zAt(k), w = Math.min(0.5, out1(z, y0) - 0.25), yu = c.yd(z) - 0.15; O.push(V(sx * out1(z, y0), y0, z)); if (down) I.push(V(sx * (out1(z, y0) - w), y0, z)); else { const a = Math.min(1.25, Math.acos(Math.max(-1, Math.min(1, (out1(z, y0) - out1(z, y0 + w * 0.9) + 0.02) / w)))), b = Math.min(a, Math.asin(Math.min(1, (yu - y0) / w))); I.push(V(sx * (out1(z, y0) - w * Math.cos(b)), y0 + w * Math.sin(b), z)); } }
    const pipe = (a, b, r = 0.013) => B.rod(a, b, r, r, FIT.pipe, 7, true), nn = V(-sx * (down ? 0 : 0.8), 1, 0).normalize(), dip = (p, q, u, k) => p.clone().lerp(q, u).addScaledVector(nn, down ? -0.03 * Math.sin(Math.PI * u) : 0);
    for (let k = 0; k < n; k++) { pipe(O[k], O[k + 1]); pipe(I[k], I[k + 1]); }
    pipe(O[0], I[0]); pipe(O[n], I[n]);
    for (let k = 0; k < n; k++) for (let q = 0; q < 3; q++) { const u = [0.05, 0.35, 0.65, 0.95]; B.quad(dip(I[k], O[k], u[q], k), dip(I[k + 1], O[k + 1], u[q], k), dip(I[k + 1], O[k + 1], u[q + 1], k), dip(I[k], O[k], u[q + 1], k), FIT.canvas, nn, nn, nn, nn, K.CLOTH); }
    for (let k = 0; k <= n * 2; k++) { const p = k / 2, a = I[Math.floor(p)].clone().lerp(I[Math.min(n, Math.ceil(p))], p % 1), b = O[Math.floor(p)].clone().lerp(O[Math.min(n, Math.ceil(p))], p % 1); B.rod(a, a.clone().lerp(b, 0.07), 0.003, 0.003, '#f3ead2', 3); }   // the lacing
    for (const k of [1, n - 1]) { const a = I[k], z = a.z, top = V(a.x + sx * (down ? 0.03 : 0.02), c.yd(z) - 0.02, z); if (top.y > a.y + 0.03) B.rod(a, top, 0.005, 0.005, FIT.rope, 5); if (down) { B.geo(rbox(0.022, 0.05, 0.03, 0.005), COL.wood, B.at(a.x + sx * 0.012, (a.y + top.y) / 2, z), K.PANEL); } }   // hung by its tackles
    if (down) {   // made up: a sleeping bag turned back at the neck, a pillow in the bow
      const zq = z1 - 0.42, m = 10, ring = (k) => { const z = lerp(z0 + 0.05, zq, k / m), kk = (z - z0) / (z1 - z0) * n, i = Math.min(n - 1, Math.floor(kk)), a = I[i].clone().lerp(I[i + 1], kk - i), b = O[i].clone().lerp(O[i + 1], kk - i), e = Math.min(1, k / 1.5 + 0.25); return [[0.08, 0], [0.2, 0.075], [0.45, 0.105], [0.7, 0.085], [0.9, 0.01]].map(([u, h]) => a.clone().lerp(b, u).add(V(0, h * e - 0.01, 0))); };
      const N = [-0.9, -0.5, 0, 0.45, 0.9].map((q) => V(sx * q, 1, 0).normalize());
      for (let k = 0; k < m; k++) { const p = ring(k), r = ring(k + 1); for (let q = 0; q < 4; q++) B.quad(p[q], r[q], r[q + 1], p[q + 1], c.PAL.bag || FIT.blanket, N[q], N[q], N[q + 1], N[q + 1], BAG); }
      const p = ring(m); for (let q = 0; q < 4; q++) B.quad(p[q].clone().add(V(0, 0.012, 0)), p[q + 1].clone().add(V(0, 0.012, 0)), p[q + 1].clone().add(V(0, 0.014, -0.13)), p[q].clone().add(V(0, 0.014, -0.13)), '#d98b3a', N[q], N[q + 1], N[q + 1], N[q], K.CLOTH);   // its lining, turned back
      const zp = z1 - 0.2, xp = sx * (out1(zp, y0) + 0.25) / 2, w = Math.max(0.16, out1(zp, y0) - 0.25);
      B.geo(squareCushion(0.11, Math.min(0.36, w), 0.27).rotateZ(Math.PI / 2), COL.sheet, B.at(xp, y0 + 0.045, zp), K.CLOTH);
      const zb = zp - 0.7, xb = sx * (out1(zb, y0) + 0.27) / 2;
      out.spots.push({ id: 'bunk', x: c.walkX, z: zf + 0.3, r: 0.5, at: [sx * 0.34, zf + 0.65], zr: 0.4, y: y0 + 0.08, reach: 1.1, label: 'E sleep until morning', bed: { x: xb, z: zb, y: y0 + 0.07, px: xp, pz: zp, py: Math.min(y0 + 0.24, c.yd(zp) - 0.14) } });
    }
  }
  for (const [x, z, s, col] of [[0.14, mz + 0.38, 0.9, FIT.bag], [-0.12, mz + 0.66, 0.8, '#c8443a'], [0.02, zx - 0.3, 0.7, FIT.bagB], [0.3, zf + 0.55, 0.62, '#3f6f93']]) if (z < zx - 0.1 && Math.abs(x) + 0.12 < xh(z, sole2 + 0.1)) t.sailbag(x, sole2, z, s, col, 0.2);
}
/** A coil of line hung on a wooden pin in a bulkhead whose face is at z, facing aft; r: how big. */
function coilOn(c, x, y, z, r, col = FIT.rope) {
  const B = c.B;
  c.hang(x, y, z, { lx: [-0.02, 0.3], lz: [-0.5, 0.5], len: 0.3 }, () => { for (let k = 0; k < 4; k++) B.geo(new THREE.TorusGeometry(r - 0.006 * (k % 2), 0.0085, 6, 18), col, B.at(x + 0.004 * (k - 1.5), y - r * 1.25 - 0.003 * k, z - 0.012 - k * 0.012, 0, 0, 0, 0.8, 1.3, 1), c.codes.CLOTH); B.geo(new THREE.TorusGeometry(0.03, 0.0085, 6, 12), col, B.at(x, y - r * 0.55, z - 0.034, 0, Math.PI / 2, 0, 1, 0.7, 1), c.codes.CLOTH); });
  B.rod(V(x, y - 0.004, z + 0.01), V(x, y + 0.008, z - 0.075), 0.009, 0.007, c.PAL.trim, 8, true);
}
// The sloop's cuddy: a locker forward on the bulkhead, a bucket and a primus on the sole, an oilskin aft.
function sloopCuddy(c, t) {
  const { zf, za, sole, xh, codes: K } = c, yl = sole + 0.42, xl = Math.min(0.24, xh(zf, yl) - 0.08);
  t.box(2 * xl, 0.36, 0.2, c.PAL.wall[0], 0, yl + 0.18, zf - 0.1, K.PBOARD);   // the locker on the forward bulkhead, its door and catch
  t.box(2 * xl - 0.08, 0.28, 0.012, c.PAL.trim, 0, yl + 0.18, zf - 0.205, K.PANEL);
  c.B.geo(new THREE.SphereGeometry(0.014, 6, 4), c.COL.brass, c.B.at(0.08, yl + 0.18, zf - 0.215), K.METAL);
  // a galvanised bucket with a lanyard, and a primus stove beside it, under it, out of the way
  c.B.geo(new THREE.CylinderGeometry(0.12, 0.09, 0.2, 12, 1, true), '#9aa2a6', c.B.at(0.1, sole + 0.1, zf - 0.14), K.METAL);
  c.B.geo(new THREE.CircleGeometry(0.09, 12), '#7f888c', c.B.at(0.1, sole + 0.003, zf - 0.14, -Math.PI / 2, 0, 0), K.METAL);
  c.B.geo(new THREE.TorusGeometry(0.12, 0.006, 4, 12, Math.PI), '#6f777b', c.B.at(0.1, sole + 0.2, zf - 0.14, 0, 0, 0), K.METAL);
  c.B.geo(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 12), '#b8893c', c.B.at(-0.12, sole + 0.035, zf - 0.13), K.METAL);   // the primus: a brass tank,
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; c.B.rod(V(-0.12, sole + 0.07, zf - 0.13), V(-0.12 + Math.cos(a) * 0.07, sole + 0.14, zf - 0.13 + Math.sin(a) * 0.07), 0.005, 0.005, c.COL.iron, 4); }   // its pot legs
  c.B.geo(new THREE.TorusGeometry(0.03, 0.006, 4, 10), c.COL.iron, c.B.at(-0.12, sole + 0.1, zf - 0.13, Math.PI / 2, 0, 0), K.METAL);
  t.oilskin(-0.42, sole + 0.85, za + 0.012, 1);
  coilOn(c, -0.36, sole + 1.2, zf - 0.012, 0.085, '#c8443a');
}
// The pearl lugger: the divers' gear on the forward bulkhead and a shell box under the table end.
function luggerGear(c, t) {
  const { zf, za, sole, codes: K } = c, y = sole + 0.62;
  t.blocks.push({ x0: -0.52, x1: 0.52, z0: zf - 0.29, z1: zf + 0.05, eyes: true });
  {   // forward, over the chart: a shelf with a diver's helmet on it, tins of shell buttons either side, coils of line on their pins under its ends
    const B = c.B, ys = sole + 1.36, z = zf - 0.11, W = 0.44;
    B.geo(rbox(2 * W, 0.022, 0.2, 0.006), c.PAL.trim, B.at(0, ys, z), 12); B.geo(rbox(2 * W, 0.04, 0.012, 0.004), c.PAL.trim, B.at(0, ys + 0.03, z - 0.097), 12);
    for (const k of [-1, 1]) { B.box(0.018, 0.1, 0.14, c.PAL.trim, k * (W - 0.08), ys - 0.06, zf - 0.075, 0, 0, 0, K.PANEL); }
    coilOn(c, -(W - 0.17), ys - 0.13, zf - 0.012, 0.075, '#c8443a');
    const cu = '#c07a42', at = (x, y, z2, ...r) => B.at(0.14 + x, ys + 0.012 + y, z + z2, ...r);
    B.geo(loft([[0, 0.105, 0.085], [0.012, 0.108, 0.088], [0.03, 0.085, 0.076], [0.05, 0.058, 0.058], [0.062, 0.06, 0.06], [0.075, 0.074, 0.074], [0.11, 0.086, 0.086], [0.15, 0.08, 0.08], [0.18, 0.055, 0.055], [0.195, 0.022, 0.022], [0.198, 0.001, 0.001]], 18), cu, at(0, 0, 0), K.METAL);
    for (const [a, r] of [[Math.PI, 0.036], [Math.PI - 1.35, 0.026], [Math.PI + 1.35, 0.026]]) { const n = V(Math.sin(a), 0, Math.cos(a)), p = n.clone().multiplyScalar(0.088); B.geo(new THREE.TorusGeometry(r, 0.007, 6, 14), c.COL.brass, at(p.x, 0.12, p.z, 0, a, 0), K.METAL); B.geo(new THREE.CircleGeometry(r, 14), '#274049', at(p.x, 0.12, p.z, 0, a, 0), K.PAINT); if (r > 0.03) for (const q of [-1, 0, 1]) B.box(0.003, 2 * r, 0.004, c.COL.brass, 0.14 + p.x + q * 0.016, ys + 0.132, z + p.z - 0.004, 0, 0, 0, K.METAL); }
    for (const [x, col] of [[-0.34, '#b5483a'], [-0.24, '#e9dfc6'], [-0.13, '#3f6f93'], [0.33, '#d9a441']]) { B.geo(new THREE.CylinderGeometry(0.042, 0.042, 0.11, 14), col, B.at(x, ys + 0.066, z), K.PAINT); B.geo(new THREE.CylinderGeometry(0.044, 0.044, 0.018, 14), c.COL.brass, B.at(x, ys + 0.127, z), K.METAL); }
  }
  const gx = -0.5;   // aft to starboard (the fleet's pictures are aft to port)
  c.B.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 14), c.COL.brass, c.B.at(gx, y + 0.05, za + 0.03, Math.PI / 2, 0, 0), K.METAL);   // a diver's face glass on the after bulkhead
  c.B.geo(new THREE.CircleGeometry(0.06, 14), '#bfe0e6', c.B.at(gx, y + 0.05, za + 0.047), K.PAINT);
  c.B.rod(V(gx - 0.07, y + 0.05, za + 0.02), V(gx + 0.07, y + 0.05, za + 0.02), 0.006, 0.006, '#2a2a2a', 4);
  c.B.geo(new THREE.SphereGeometry(0.11, 8, 6), '#c9b98a', c.B.at(gx - 0.2, y - 0.05, za + 0.08, 0, 0, 0, 1, 1.4, 0.6), K.CLOTH);   // a net bag on its hook
  t.box(0.36, 0.16, 0.24, '#7a4a2e', -0.05, sole + 0.09, zf - 0.16, K.PANEL);   // the shell box, its lid open on mother-of-pearl
  for (let i = 0; i < 5; i++) c.B.geo(new THREE.SphereGeometry(0.05, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#f0ebe2', c.B.at(-0.17 + i * 0.06, sole + 0.16, zf - 0.18 + (i % 2) * 0.04, 0, i, 0, 1, 0.35, 1), K.PAINT);
}
// The catamaran's saloon: a dinette forward to port, the long port settee, a cross seat along the forward wall and a stool,
// round a fixed table with fiddles (the fleet's own table, when fitted, stands aft of it by the seat).
function catDinette(c, t, out) {
  const { zf, sole, S, codes: K, COL } = c, ys = S.seat, zg = zf - (S.galley || 0);
  const x0 = -0.12, x1 = S.xs - 0.01, zc0 = zf - 0.42, z1 = zf - 0.02;   // the cross seat, from the galley's side to the port settee
  t.box(x1 - x0, ys - 0.06 - sole, 0.02, c.PAL.beam, (x0 + x1) / 2, (sole + ys - 0.06) / 2, zc0, K.PANEL);
  for (let i = 0, w = (x1 - x0) / 2; i < 2; i++) {   // two seat pads and two back pads
    const x = x0 + w * (i + 0.5);
    c.B.geo(softPad(w - 0.008, 0.1, z1 - zc0), COL.cushion, c.B.at(x, ys - 0.045, (zc0 + z1) / 2), K.CLOTH);
    c.B.geo(softPad(w - 0.012, 0.3, 0.1, 5), COL.cushionB, c.B.at(x, ys + 0.15, z1 - 0.055, -0.12, 0, 0), K.CLOTH);
  }
  // the table: a teak top with fiddles on a post, between the port settee and the stool
  const ty = sole + 0.62, tz0 = Math.max(zg - 0.05, zc0 - 0.72), tz1 = zc0 - 0.08, tx0 = -0.05, tx1 = S.xs - 0.06, tc = (tz0 + tz1) / 2;
  if (tz1 - tz0 > 0.3) {
    t.box(tx1 - tx0, 0.03, tz1 - tz0, COL.teak, (tx0 + tx1) / 2, ty, tc, K.PANEL);
    for (const [w, d, x, z] of [[tx1 - tx0, 0.015, (tx0 + tx1) / 2, tz0], [tx1 - tx0, 0.015, (tx0 + tx1) / 2, tz1], [0.015, tz1 - tz0, tx0, tc], [0.015, tz1 - tz0, tx1, tc]]) t.box(w, 0.03, d, COL.wood, x, ty + 0.03, z, K.PANEL);
    c.B.rod(V((tx0 + tx1) / 2, sole, tc), V((tx0 + tx1) / 2, ty - 0.015, tc), 0.035, 0.035, COL.brass, 8, true);
    c.B.geo(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 14), COL.brass, c.B.at((tx0 + tx1) / 2, sole + 0.01, tc), K.METAL);
    seatAt(out, c, 'sit', (tx0 + tx1) / 2, (zc0 + z1) / 2, ys + 0.005, Math.PI, ty + 0.015);   // on the cross seat, looking aft over the table
    // the stool on the table's starboard side (not where you move about: it stood in the way to the stove)
    if (S.roam) return;
    c.B.rod(V(-0.3, sole, tc), V(-0.3, ys - 0.05, tc), 0.025, 0.025, COL.brass, 6, true);
    c.B.geo(new THREE.CylinderGeometry(0.15, 0.15, 0.07, 14), COL.cushion, c.B.at(-0.3, ys - 0.02, tc), K.CLOTH);
  }
}

/** An upholstered shape w x h x d about its middle: rounded all over, boxy with a high p (a seat pad about 7), plump with a low one
 *  (a loose cushion about 3). Its normals are its own, so it shades softly with few triangles. */
// hide: [axis 0 x, 1 y; sign; from]: the side that lies against the seat or the hull, never seen, is left out beyond `from` of its half thickness
export function softPad(w, h, d, p = 7, seg = 18, hide = null) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.6)), P = g.attributes.position, N = g.attributes.normal, half = [w / 2, h / 2, d / 2], q = [0, 0, 0], m = [0, 0, 0];
  for (let i = 0; i < P.count; i++) {
    q[0] = P.getX(i); q[1] = P.getY(i); q[2] = P.getZ(i);
    for (let k = 0; k < 3; k++) q[k] = Math.sign(q[k]) * Math.abs(q[k]) ** 0.7;   // (more of the points go to the rounded edges)
    const r = (Math.abs(q[0]) ** p + Math.abs(q[1]) ** p + Math.abs(q[2]) ** p) ** (-1 / p); let l = 0;
    for (let k = 0; k < 3; k++) { q[k] *= r; m[k] = Math.sign(q[k]) * Math.abs(q[k]) ** (p - 1) / half[k]; l += m[k] * m[k]; }
    l = Math.sqrt(l) || 1; P.setXYZ(i, q[0] * half[0], q[1] * half[1], q[2] * half[2]); N.setXYZ(i, m[0] / l, m[1] / l, m[2] / l);
  }
  if (hide) { const [k, sg, f] = hide, I = g.index, get = k ? (i) => P.getY(i) : (i) => P.getX(i), keep = []; for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (t.some((v) => get(v) * sg < f * half[k])) keep.push(...t); } g.setIndex(keep); }
  return g;
}

/** A square loose cushion or pillow (t thick along x, h x d across): full in the middle, thin at the seam, its corners drawn out. */
export function squareCushion(t, h, d) {
  const n = 9, pos = [], idx = [];
  for (const s of [1, -1]) {
    const v0 = pos.length / 3;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = Math.sin((i / (n - 1) - 0.5) * Math.PI), v = Math.sin((j / (n - 1) - 0.5) * Math.PI), e = Math.max(0, (1 - u * u) * (1 - v * v)), k = 1 - 0.07 * (1 - v * v) * u * u, l = 1 - 0.07 * (1 - u * u) * v * v;
      pos.push(s * t / 2 * (0.06 + 0.94 * e ** 0.42), v * h / 2 * l, u * d / 2 * k);
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = v0 + j * n + i, b = a + 1, c = a + n, e = c + 1; if (s > 0) idx.push(a, c, b, b, c, e); else idx.push(a, b, c, b, e, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
