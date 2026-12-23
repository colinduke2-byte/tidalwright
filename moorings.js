// Moorings: the small boats of a harbour (npcboats.js) lying to their buoys. Each swings about its own buoy with her head to the wind,
// rides the swell and the tide, keeps clear of the berths and of the other boats, and shows more or less of herself by distance.
//   mooredSteps({ defs, spots, free, wind })   a generator: chooses a place for each boat, builds her at three distances, returns the list
//   updateMoored(list, dt, t, sea, eye, night) every frame while they are drawn
// A list entry is also her shape for the contact code: { id, name, x, z, h, z0, z1, half(z) }.
import * as THREE from 'three';
import { LAYER } from './shared.js';
import { createRide } from './boatride.js';
import { craftSteps, craftMaterial, litMaterial, setLit, craftSize, craftProfile, MOOR } from './npcboats.js';

/** What is drawn in the shadow map alone: no colour and no depth in the picture itself, and there none of its triangles are sent. */
let SHADE = null; const shadeMat = () => SHADE || (SHADE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));

const NEAR = 42, MID = 150, SLACK = 0.06;   // m: how near she is drawn in full, and in part (with a little slack, so she does not flicker between two)
const BIG = 5.5;                            // m: a boat longer than this has a wheelhouse: she casts a shadow, is mirrored and has lamps
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** How far from her buoy her stern reaches (m): the circle she needs. */
export const swingOf = (kind) => { const S = craftSize(kind); return S.len + (MOOR[kind] || 1); };

/** defs: [[kind, hull, seed, trim]]; spots: [{ x, z }] in order of preference; free(x, z, r): may a boat swing there? wind: the way it blows (rad). */
export function* mooredSteps({ defs, spots, free, wind = 0.6 }) {
  const out = [];
  for (let k = 0; k < defs.length; k++) {
    const [kind, hull, seed, trim] = defs[k], S = craftSize(kind), r = swingOf(kind);
    const at = spots.find((p) => free(p.x, p.z, r) && !out.some((q) => Math.hypot(q.bx - p.x, q.bz - p.z) < q.r + r + 0.5)); if (!at) continue;
    const look = { hull, trim, seed }, geo = []; let lit = null;
    for (const lod of [2, 1, 0]) { const o = yield* craftSteps(kind, look, lod); o.geo.computeBoundingSphere(); geo[lod] = o.geo; if (lod === 0) lit = o.lit; yield; }
    const m = new THREE.Mesh(geo[2], craftMaterial()), big = S.len > BIG; m.name = 'town-boat'; m.castShadow = false; m.receiveShadow = true; m.rotation.order = 'YXZ';
    let lamp = null; if (lit) { lit.computeBoundingSphere(); lamp = new THREE.Mesh(lit, litMaterial()); lamp.name = 'boat-lamps'; lamp.visible = false; m.add(lamp); }
    // her shadow and her picture in the water are drawn from the plainer version
    let shade = null, mirror = null;
    if (big) { const g = new THREE.BufferGeometry(); for (const n in geo[1].attributes) g.setAttribute(n, geo[1].attributes[n]); g.boundingSphere = geo[1].boundingSphere; const range = g.drawRange;
      shade = new THREE.Mesh(g, shadeMat()); shade.name = 'boat-shade'; shade.castShadow = true; shade.onBeforeShadow = () => { range.count = Infinity; }; shade.onBeforeRender = () => { range.count = 0; }; shade.visible = false;
      mirror = new THREE.Mesh(geo[1], craftMaterial()); mirror.name = 'boat-mirror'; mirror.layers.set(LAYER.reflect); mirror.visible = false; m.add(shade, mirror); }
    const q = { id: 'moored-' + k, name: '', kind, m, lamp, shade, mirror, geo, lod: 2, big, bx: at.x, bz: at.z, r, arm: S.len / 2 + (MOOR[kind] || 1), len: S.len, ph: k * 2.3 + 0.7, yaw: wrap(wind + Math.PI), light: S.lamp, ride: createRide(big ? 'smack' : 'dinghy', S.len / 2, S.beam / 2), x: 0, z: 0, h: 0, z0: S.z0, z1: S.z1, half: S.half };
    place(q, 0, 8); m.position.set(q.x, 0, q.z); m.rotation.y = q.h; out.push(q); yield;
  }
  return out;
}
/** Where she lies about her buoy: head to the wind, sheering a little from side to side (more in a light air). */
function place(q, t, ws) {
  const lazy = 0.2 - 0.11 * Math.min(1, ws / 14); q.h = q.yaw + Math.sin(t * 0.083 + q.ph) * lazy + Math.sin(t * 0.21 + q.ph * 1.7) * lazy * 0.3;
  q.x = q.bx - Math.sin(q.h) * q.arm; q.z = q.bz - Math.cos(q.h) * q.arm;
}
/** Which of the three versions to draw at distance d, keeping the one she has near the edge. */
export function lodAt(d, was) { const s = 1 + SLACK; return d < NEAR * (was === 0 ? s : 1) ? 0 : d < MID * (was <= 1 ? s : 1) ? 1 : 2; }

export function updateMoored(list, dt, t, sea, eye, night = 0) {
  const W = sea && sea.wind, ws = W ? W.speed ?? 8 : 8, on = setLit(night);
  for (const q of list) {
    if (W) { const d = wrap(W.dir + Math.PI - q.yaw), v = Math.min(0.05, 0.004 + ws * 0.003) * dt; q.yaw = wrap(q.yaw + Math.max(-v, Math.min(v, d))); }   // (she comes round to a new wind in her own time)
    place(q, t, ws);
    const R = q.ride.step(dt, sea, t, q.x, q.z, q.h), m = q.m; m.position.set(q.x, R.y, q.z); m.rotation.set(-R.pitch, q.h, R.roll + Math.sin(t * 0.55 + q.ph) * 0.012);
    const l = eye ? lodAt(Math.hypot(eye.x - q.x, eye.z - q.z, (eye.y || 0) * 0.5), q.lod) : q.lod;
    if (l !== q.lod || m.geometry !== q.geo[l]) { q.lod = l; m.geometry = q.geo[l]; if (q.big) q.shade.visible = q.mirror.visible = l === 0; }
    if (q.lamp) q.lamp.visible = on && l < 2;
    if (sea && sea.hulls) { if (!q.sea) { q.sea = sea.hulls.add({ object: m, profile: craftProfile(q.kind) }); q.sea.solid = false; } q.sea.on = l === 0; }   // near by the sea parts round her (she is solid through town.moored)
  }
}
export function disposeMoored(list) { for (const q of list) { if (q.sea) q.sea.remove(); q.geo.forEach((g) => g.dispose()); if (q.lamp) q.lamp.geometry.dispose(); if (q.shade) q.shade.geometry.dispose(); } }

/** A berth's keep-clear box: may a circle (x, z, r) lie beside it with a boat of `beam` alongside? B: a face of docking.js. */
export function clearOfBerth(B, x, z, r, beam, over) {
  const dx = x - B.ox, dz = z - B.oz, a = dx * B.ax + dz * B.az, n = dx * B.nx + dz * B.nz;
  const da = Math.max(B.a0 - 2 - a, a - (B.a1 + over), 0), dn = Math.max(-1 - n, n - (beam + 1.2), 0);
  return Math.hypot(da, dn) > r;
}
