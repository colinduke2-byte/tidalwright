// Tidewright: the small things the side quests leave standing (quest-parts.js says which: a raised bed, a bench, a marker, a cork float).
// Each is one low mesh of the shared rock and wood material, made when you come within MAKE metres and shown within SHOW; what a finished
// quest leaves stays. Nothing here collides or can be used: the E beside it is the quest's.
//   createQuestProps({ scene, get }) -> { group, sync(list [{ key, k, x, z, ry }], dt), dispose() }      get(): { world, ocean, camera }
import * as THREE from 'three';
import { SHARED } from './shared.js';
import { Batch, boxG, cylG, sphG, coneG, rocks } from './poi-props.js';

export const PROPS = { make: 260, show: 220 };
const WOOD = '#8a6a4a', WOOD_D = '#5f4731', CLOTH = '#e6dcc2', OLD = '#b9a888', CORK = '#b98a55', RED = '#b8483a', WHITE = '#ece6d6', STONE = '#8f897c', LEAF = '#4f8f3a', SOIL = '#4a3526', IRON = '#4b5054', ROPE = '#c8b283';
const box = (b, x, y, z, sx, sy, sz, color, o = {}) => b.add(boxG(), x, y, z, { sx, sy, sz, color, ...o });
const pole = (b, x, y, z, r, h, color, o = {}) => b.add(cylG(), x, y, z, { sx: r, sy: h, sz: r, color, ...o });
const legs = (b, w, d, h, color = WOOD_D) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, sx * w, h / 2, sz * d, 0.08, h, 0.08, color); };
const post = (b, h, top) => { box(b, 0, h / 2 - 0.15, 0, 0.12, h + 0.3, 0.12, WOOD); box(b, 0, h - 0.12, 0, 0.15, 0.2, 0.15, top); };
/** The old cover: narrow strips of canvas, sewn side by side, worn through in the middle, split at one end and with a strip hanging off the front. */
function tornCover(b) {
  const T = 0.35, on = (x, z0, z1, w, col, rz = 0) => { const m = (z0 + z1) / 2; box(b, x, 1.92 - m * Math.sin(T), m * Math.cos(T), w, 0.03, z1 - z0, col, { rx: T, rz }); };
  const L = [[[-0.6, 0.6]], [[-0.6, 0.6]], [[-0.6, -0.12], [0.36, 0.6]], [[-0.6, -0.3], [0.12, 0.6]], [[-0.6, 0.02], [0.28, 0.6]], [[-0.6, 0.6]], [[-0.6, 0.12]]];   // each strip's pieces, back edge to front edge
  L.forEach((P, i) => { for (const [a, c] of P) on(-0.9 + i * 0.3, a, c, 0.295, i % 2 ? OLD : '#c9b999'); });
  on(-0.02, -0.14, 0.02, 0.13, '#c9b999', 0.2); on(-0.32, 0.27, 0.38, 0.12, '#c9b999', -0.2); on(0.05, -0.32, -0.2, 0.1, OLD);   // ragged ends into the hole
  box(b, 0.9, 1.5, 0.5, 0.28, 0.55, 0.03, '#c9b999', { rx: -0.12, rz: 0.08 }); box(b, -0.62, 1.55, 0.6, 0.12, 0.34, 0.02, OLD, { rz: -0.15 });   // what hangs off the front
}
function table(b, cloth, patch) {
  legs(b, 0.85, 0.4, 0.8); box(b, 0, 0.82, 0, 1.9, 0.06, 1.0, WOOD);
  for (const s of [-1, 1]) box(b, s * 0.9, 1.2, -0.42, 0.07, 1.7, 0.07, WOOD_D), box(b, s * 0.9, 1.05, 0.42, 0.07, 1.4, 0.07, WOOD_D);
  if (cloth === 'torn') tornCover(b);
  else { box(b, 0, 1.92, 0, 2.1, 0.03, 1.2, cloth, { rx: 0.35 }); if (patch) box(b, 0.25, 1.95, 0.05, 0.7, 0.02, 0.5, CLOTH, { rx: 0.35 }), box(b, 0, 1.94, 0, 0.03, 0.03, 1.2, ROPE, { rx: 0.35 }); }
}
function bed(b, col, tall) {
  box(b, 0, 0.18, 0, 2.2, 0.44, 1.1, WOOD); box(b, 0, 0.39, 0, 2.06, 0.06, 0.96, SOIL);
  for (let i = 0; i < 12; i++) { const x = -0.85 + (i % 6) * 0.34, z = i < 6 ? -0.25 : 0.25; b.add(coneG(), x, 0.42 + tall / 2, z, { sx: 0.1, sy: tall, sz: 0.1, color: LEAF, jitter: 0.2 }); if (col) b.add(sphG(), x + 0.07, 0.42 + tall * 0.6, z + 0.05, { sx: 0.05, sy: 0.09, sz: 0.05, color: col }); }
}
const floats = (b, color, split) => { b.add(sphG(), 0, 0.05, 0, { sx: 0.36, sy: 0.3, sz: 0.36, color }); if (split) box(b, 0, 0.17, 0, 0.05, 0.1, 0.4, WOOD_D); pole(b, 0, 0.35, 0, 0.035, 0.55, WOOD_D); };
const MAKE = {
  buoy: (b) => { pole(b, 0, 0.25, 0, 0.7, 0.8, RED); b.add(coneG(), 0, 1.0, 0, { sx: 0.55, sy: 0.9, sz: 0.55, color: RED }); pole(b, 0, 1.6, 0, 0.05, 0.6, WOOD_D); },
  stall: (b) => table(b, 'torn'), stallnew: (b) => table(b, WHITE), stallold: (b) => table(b, OLD, true),
  bed: (b) => bed(b, null, 0.3), bedpep: (b) => bed(b, RED, 0.42),
  bench: (b) => { legs(b, 0.9, 0.35, 0.8); box(b, 0, 0.83, 0, 2.1, 0.08, 0.9, WOOD); box(b, 0, 0.98, 0, 1.5, 0.22, 0.6, WHITE); for (const s of [-1, 1]) box(b, s * 0.98, 1.1, -0.4, 0.08, 2.2, 0.08, WOOD_D), box(b, s * 0.98, 0.95, 0.4, 0.08, 1.9, 0.08, WOOD_D); box(b, 0, 2.12, 0, 2.4, 0.06, 1.3, WOOD_D, { rx: 0.36 }); },
  rack: (b) => { for (const s of [-1, 1]) box(b, s * 1.0, 1.05, -0.35, 0.09, 2.1, 0.09, WOOD_D), box(b, s * 1.0, 0.95, 0.35, 0.09, 1.9, 0.09, WOOD_D); for (const z of [-0.3, 0, 0.3]) pole(b, 0, 1.65, z, 0.05, 2.1, WOOD, { rz: Math.PI / 2 }); for (let i = 0; i < 6; i++) b.add(sphG(), -0.8 + i * 0.32, 1.42, (i % 3 - 1) * 0.3, { sx: 0.1, sy: 0.4, sz: 0.05, color: '#a9a69a' }); box(b, 0, 2.08, 0, 2.4, 0.06, 1.2, WOOD_D, { rx: 0.28 }); },
  screen: (b) => { for (const x of [-1.0, 0, 1.0]) box(b, x, 0.9, 0, 0.09, 2.0, 0.09, WOOD_D); for (let i = 0; i < 9; i++) box(b, 0, 0.35 + i * 0.17, 0, 2.05, 0.12, 0.03, WOOD); },
  seat: (b) => { legs(b, 0.8, 0.18, 0.38); box(b, 0, 0.41, 0, 1.9, 0.07, 0.5, WOOD); },
  post: (b) => { post(b, 1.0, RED); box(b, 0, 0.62, 0.08, 0.34, 0.22, 0.03, WHITE); },
  sign: (b) => { post(b, 1.7, WOOD_D); box(b, 0.32, 1.4, 0.02, 0.85, 0.26, 0.04, WOOD); box(b, 0.8, 1.4, 0.02, 0.2, 0.2, 0.04, WOOD, { rz: Math.PI / 4 }); },
  awning: (b) => { for (const s of [-1, 1]) box(b, s * 0.9, 0.95, 0.5, 0.07, 1.9, 0.07, WOOD_D); box(b, 0, 2.0, 0, 2.1, 0.04, 1.3, CLOTH, { rx: 0.25 }); for (let i = 0; i < 4; i++) pole(b, -0.6 + i * 0.4, 0.22, -0.15, 0.15, 0.42, IRON); },
  lamp: (b) => { post(b, 1.8, IRON); box(b, 0, 1.98, 0, 0.26, 0.32, 0.26, '#d8c06a'); },
  lamphood: (b) => { post(b, 1.8, IRON); box(b, 0, 1.98, 0, 0.26, 0.32, 0.26, '#d8c06a'); b.add(coneG(), 0, 2.34, 0, { sx: 0.4, sy: 0.4, sz: 0.4, color: CLOTH }); },
  cans: (b) => { box(b, 0, 0.13, 0, 0.95, 0.26, 0.6, WOOD); box(b, 0, 0.27, 0, 1.0, 0.03, 0.64, WOOD_D);   // stoppered oil cans on a low crate
    for (const [x, z, r, h] of [[-0.28, -0.08, 0.17, 0.46], [0.13, 0.08, 0.17, 0.46], [0.36, -0.14, 0.13, 0.34]]) { pole(b, x, 0.28 + h / 2, z, r, h, IRON); pole(b, x, 0.28 + h * 0.62, z, r * 1.06, 0.05, '#d8a83a'); b.add(coneG(), x, 0.28 + h + 0.05, z, { sx: r * 0.9, sy: 0.12, sz: r * 0.9, color: IRON }); pole(b, x, 0.28 + h + 0.13, z, 0.045, 0.11, CORK); } },
  notch: (b) => { for (const s of [-1, 1]) box(b, s * 0.55, 0.7, 0, 0.6, 3.8, 0.55, STONE); box(b, 0, 0.2, 0, 0.7, 2.8, 0.5, STONE); rocks(b, 1.2, 0.1, 0.5, 0.5, Math.random, STONE); },
  float: (b) => floats(b, CORK), cork: (b) => floats(b, CORK, true), corknew: (b) => floats(b, '#d9b77e'),
  snag: (b) => { pole(b, 0, 0.1, 0, 0.32, 8.5, WOOD_D, { rz: 1.5, ry: 0.1 }); for (let i = 0; i < 9; i++) pole(b, -3.4 + i * 0.85, 0.45, (i % 2 ? 0.5 : -0.4), 0.09, 1.9 + (i % 3) * 0.4, WOOD_D, { rz: 0.5 - (i % 4) * 0.35, rx: (i % 2 ? 0.7 : -0.6) }); },
  stake: (b) => { box(b, 0, 0.3, 0, 0.14, 5.0, 0.14, WOOD); box(b, 0, 2.5, 0, 0.42, 0.42, 0.05, RED, { rz: Math.PI / 4 }); },
  pot: (b) => { box(b, 0, 0.05, 0, 0.8, 0.06, 0.6, WOOD_D); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) box(b, -0.36 + i * 0.24, 0.25, s * 0.28, 0.04, 0.4, 0.04, WOOD); for (let i = 0; i < 4; i++) box(b, -0.36 + i * 0.24, 0.45, 0, 0.04, 0.04, 0.6, WOOD); box(b, 0, 0.45, 0, 0.8, 0.03, 0.05, ROPE); box(b, 0, 0.25, 0.28, 0.8, 0.03, 0.03, ROPE); box(b, 0, 0.25, -0.28, 0.8, 0.03, 0.03, ROPE); },
  landmark: (b) => { post(b, 2.0, WHITE); box(b, 0, 1.6, 0.09, 0.5, 0.5, 0.04, WHITE, { rz: Math.PI / 4 }); },
  board: (b) => { legs(b, 0.7, 0.3, 0.82); box(b, 0, 0.86, 0, 1.6, 0.08, 0.8, WOOD); box(b, 0.1, 0.92, 0, 0.8, 0.04, 0.45, '#cdbb94'); },
};
const AFLOAT = new Set(['buoy', 'float', 'cork', 'corknew', 'snag', 'stake']);
export const PROP_KINDS = Object.keys(MAKE);
/** One prop's mesh (its foot, or its waterline, at 0). */
export function makeProp(k) { const b = new Batch(); MAKE[k](b); const m = b.mesh(); m.matrixAutoUpdate = true; m.name = 'quest-' + k; return m; }

export function createQuestProps({ scene, get }) {
  const group = new THREE.Group(); group.name = 'quest-props'; scene.add(group);
  const live = new Map(); let t = 0;
  return {
    group,
    sync(list, dt) {
      t += dt; const T = get() || {}, cam = T.camera && T.camera.position; if (!cam || !T.world) return;
      const want = new Set();
      for (const p of list) {
        want.add(p.key); const d = Math.hypot(cam.x - p.x, cam.z - p.z); let o = live.get(p.key);
        if (!o) { if (d > PROPS.make) continue; const m = makeProp(p.k); m.position.set(p.x, AFLOAT.has(p.k) ? 0 : T.world.groundAt(p.x, p.z), p.z); m.rotation.y = p.ry; group.add(m); live.set(p.key, o = { m, p }); }
        o.m.visible = d < PROPS.show;
        if (o.m.visible && AFLOAT.has(p.k) && p.k !== 'stake') { const h = T.ocean && T.ocean.heightAt ? T.ocean.heightAt(p.x, p.z, SHARED.time.value) : 0; o.m.position.y = Number.isFinite(h) ? h : 0; if (p.k !== 'snag') { o.m.rotation.x = Math.sin(t * 1.3 + p.x) * 0.1; o.m.rotation.z = Math.cos(t * 1.1 + p.z) * 0.1; } }
      }
      for (const [k, o] of live) if (!want.has(k)) { group.remove(o.m); o.m.geometry.dispose(); live.delete(k); }
    },
    dispose() { for (const o of live.values()) o.m.geometry.dispose(); live.clear(); scene.remove(group); },
  };
}
