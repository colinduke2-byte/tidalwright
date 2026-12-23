// Tidewright: what people, their gear and small things do to the water, and what it does to them. One place, so that a swimmer, an
// oar, a hooked fish and an anchor all move the same sea in the same way. It owns no particles of its own:
//   drops, foam, mist, thrown sheets, bubbles   animalwater.js (SEA, the pool the big animals use: one draw call for all)
//   small waves running out                     ripples.js soft() (the pool pelagic.js keeps: one draw call for all)
// and both take the light of the hour, so nothing here glows at dusk. Looks only: no game rule, save or random draw of the game's reads it.
//
//   touch.init({ scene, ocean, camera, ripples })   once (index.html); before that, and in tests without it, every call does nothing
//   touch.update(dt, t)                             once a frame, after everything that called it
//   touch.ring(x, z, r, life, k)                    small waves running out to r m
//   touch.drops(n, x, y, z, rad, up, out, size, vx, vz)   drops thrown from a circle of rad m, up and out m/s
//   touch.foam(n, x, z, rad, size, life, a)         n small torn patches of foam within rad m
//   touch.entry(x, z, V, clean, vx, vz)             a person going in at V m/s: clean 1 head first in a line .. 0 flat on the water
//   touch.splash(x, y, z, n, v, spread, r0)         the rod's and the nets' own measure: n drops at v m/s; a big one also throws a sheet and leaves foam
//   touch.hoop(x, z, R)                             a round thing laid on the water all at once (a cast net's leads)
//   touch.drip(x, y, z, floor, vx, vz, ring)        one drop falling from (x, y, z) to `floor` (none: the sea, with its small ring)
//   touch.bubbles(n, x, y, z, rad)                  bubbles under water
//   touch.cut(o, x, z, dt)                          a line, a chain or a leg standing in moving water: o is a small object the caller keeps
//   touch.squeeze(id, x, z, nx, nz, v)              two hulls, or a hull and a quay or ice, closing at v m/s: the water between them is thrown up
//   touch.boat(boat, dt)                            the boat you sail, once a frame: the sea over her deck and out of her scuppers, her anchor and chain, a touch of the ground
//   touch.silt(n, x, y, z, v, size)                sand lifted off the bottom by a fin, a hand or a landing (critters.js puffs)
//   touch.source({ x, z, dx, dz, w, kind }) -> off  where fresh water comes into the sea: a 'run' over a beach, or the foot of a 'fall'
//   touch.body(o, m, x, y, z, yaw, speed, dt, opts)     a whole person from the outside (a co-op friend): goes in, swims, wades, comes out dripping
import { SEA, WK, createAnimalWater } from './animalwater.js';
import { HULL } from './ocean.js';
import { WET, stepWash } from './wet.js';
import { SHARED } from './shared.js';
import { onShift } from './origin.js';
import * as THREE from 'three';

const TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
let D = null, own = null, late = null, T = 0, seed = 7177;
const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, rr = (a, b) => a + (b - a) * r();
const sources = [];   // stream mouths and the feet of falls that stand built now
const NF = 40, falls = Array.from({ length: NF }, () => ({ t: 0, x: 0, z: 0, r: 0 })); let fallI = 0;   // drops on their way down to the sea: each leaves a ring where it lands
/** The pool: the animals' own when it is there (encounters.js makes it), else one made here at the first splash. */
const water = () => SEA || own || (D ? (own = createAnimalWater({ scene: D.scene, ocean: D.ocean, camera: D.camera, n: 1400 })) : null);
const far = (x, z, d) => { const c = D.camera.position; return Math.abs(x - c.x) > d || Math.abs(z - c.z) > d; };
const surf = (x, z) => D.ocean.heightAt(x, z, T);

export const touch = {
  stats: { calls: 0 },
  get on() { return !!D; },
  /** footmarks.js, made by player.js: a friend's feet mark the same sand. */
  set marks(m) { if (D) D.marks = m; else late = m; },
  init(d) {
    D = d; if (late) D.marks = late; onShift((dx, dz) => { for (const f of falls) { f.x -= dx; f.z -= dz; } for (const q of sources) { q.x -= dx; q.z -= dz; } if (own) own.shift(dx, dz); }, 'watertouch');
    return touch;
  },
  update(dt, t) {
    T = t; if (!D || !(dt > 0)) return;
    for (const f of falls) if (f.t > 0 && (f.t -= dt) <= 0) touch.ring(f.x, f.z, f.r, 0.8, 0.8);
    for (const q of sources) {
      if (far(q.x, q.z, q.kind === 'fall' ? 200 : 110)) continue; const W = water(); if (!W) break; const fall = q.kind === 'fall';
      for (q.acc += dt * (fall ? 7 : 2.6); q.acc > 1; q.acc--) {
        q.n++; const side = rr(-1, 1);
        if (fall) {
          const a = r() * TAU, d = q.w * Math.sqrt(r()), x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d; W.fx.spawn(WK.foam, x, surf(x, z) + 0.07, z, Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5, rr(0.5, 1.1), rr(2.5, 5), 0.7, 0, 0.25, -1e9, r());
          if (q.n % 3 === 0) touch.drops(5, x, surf(x, z), z, 0.4, rr(1.5, 3.2), 0.9, 0.022); if (q.n % 5 === 0) W.mist(1, x, surf(x, z) + 0.3, z, q.w * 0.4, 1.1, 1.1, 2.4, 0.2); if (q.n % 9 === 0) touch.ring(q.x, q.z, q.w * 1.8, 2.6, 0.7);
        } else {
          const front = q.n % 3 === 0, out = front ? rr(0.7, 1) * q.w * 3 : rr(0, 1) * q.w, spread = side * (q.w * 0.8 + out * 0.35), x = q.x + q.dx * out + q.dz * spread, z = q.z + q.dz * out - q.dx * spread, v = (front ? 0.22 : 0.7) * rr(0.7, 1.2);
          W.fx.spawn(WK.foam, x, surf(x, z) + 0.07, z, q.dx * v + q.dz * side * v * 0.35, 0, q.dz * v - q.dx * side * v * 0.35, rr(0.12, front ? 0.42 : 0.24), rr(2, front ? 5 : 3), front ? 0.6 : 0.5, 0, 0.12, -1e9, r());
          if (q.n % 4 === 0) touch.ring(q.x + q.dx * q.w + q.dz * spread, q.z + q.dz * q.w - q.dx * spread, q.w * rr(0.5, 0.9), 1.6, 0.6);
        }
      }
    }
    if (own && SEA === own) own.update(dt, t);
  },
  ring(x, z, rad, life = 1.3, k = 1, y = NaN) { if (!D || far(x, z, 120)) return; const R = D.ripples && D.ripples(); if (R && R.soft) { touch.stats.calls++; R.soft(x, z, rad, life, k, y); } },
  silt(n, x, y, z, v = 0.5, size = 0.4) { if (!D || !D.silt || far(x, z, 40)) return; touch.stats.calls++; D.silt(x, y, z, n, v, size); },
  /** (dx, dz): the way the water runs, unit; w: half its width, m. The stream pushes out over the sea in tongues, with lace where the two meet; a fall beats it white. */
  source(o) { const q = { w: 1.5, dx: 0, dz: 0, kind: 'run', acc: 0, n: 0, ...o }; sources.push(q); return () => { const i = sources.indexOf(q); if (i >= 0) sources.splice(i, 1); }; },
  drops(n, x, y, z, rad, up, out, size = 0.018, vx = 0, vz = 0) { if (!D || far(x, z, 160)) return; const W = water(); if (W && n > 0) { touch.stats.calls++; W.crown(Math.round(n), x, y, z, rad, up, out, size, vx, vz); } },
  foam(n, x, z, rad, size, life, a = 0.7, drift = 0.25) { if (!D || far(x, z, 160)) return; const W = water(); if (W) { touch.stats.calls++; for (let i = 0; i < n; i++) W.foamAt(x, z, rad, size, life, a, drift); } },
  bubbles(n, x, y, z, rad, size = 0.03) { if (!D || far(x, z, 40)) return; const W = water(); if (W) W.bubbles(n, x, y, z, rad, size); },
  entry(x, z, V, clean = 0.6, vx = 0, vz = 0) {
    if (!D || far(x, z, 200)) return; const W = water(); if (!W) return; touch.stats.calls++;
    V = clamp(V, 1, 12); W.plunge(x, z, 0.2 + 0.12 * (1 - clean), V, vx, vz, clean);
    touch.ring(x, z, 1.1 + 0.3 * V, 2.2, 0.9); touch.foam(2 + Math.round((1 - clean) * 4), x + vx * 0.15, z + vz * 0.15, 0.35 + 0.35 * (1 - clean), 0.3, 3.4, 0.75);
  },
  splash(x, y, z, n, v, spread = 0.5, r0 = 0.1) {
    if (!D || far(x, z, 160)) return; const s = surf(x, z), up = 0.8 + 0.85 * v, big = clamp((n - 12) / 40, 0, 1);
    if (y > s + 0.25) { for (let i = 0; i < Math.min(n, 8); i++) touch.drip(x + rr(-r0, r0), y, z + rr(-r0, r0)); return; }   // water running off a thing held up
    if (n >= 24) { const W = water(); if (W) W.plunge(x, z, 0.07 + 0.16 * big, 2 + v, 0, 0, 0.25); n *= 0.5; }
    touch.drops(Math.min(n * 0.7, 40), x, s, z, r0 + 0.04, up, 0.35 + v * spread * 0.5, 0.011 + 0.011 * big);
    if (n >= 5) touch.foam(n >= 14 ? 3 : 1, x, z, r0 + 0.08, 0.12 + 0.2 * big, 1.6 + 1.6 * big, 0.7);
  },
  /** Water running off a big thing lifted out of the sea: a body len long lying along (ux, uz), its underside at y. k: how wet it still is (1 just out, 0 dry). */
  stream(o, x, y, z, ux, uz, len, k, dt) {
    if (!D || !(k > 0) || far(x, z, 60)) return; for (o.run = (o.run || 0) + dt * 34 * k * Math.min(2, 0.5 + len); o.run > 1; o.run--) { const a = rr(-0.5, 0.5); touch.drip(x + ux * len * a + rr(-0.05, 0.05), y, z + uz * len * a + rr(-0.05, 0.05), null, 0, 0, r() < 0.3 ? 0.2 : 0); }
  },
  hoop(x, z, R) {
    if (!D || far(x, z, 120)) return; const n = Math.min(30, Math.round(8 + R * 9));
    for (let i = 0; i < n; i++) { const a = i / n * TAU + rr(-0.1, 0.1), px = x + Math.sin(a) * R, pz = z + Math.cos(a) * R; touch.drops(2, px, surf(px, pz), pz, 0.05, rr(0.7, 1.5), 0.4, 0.012); if (i % 2) touch.foam(1, px, pz, 0.08, rr(0.1, 0.2), 1.8, 0.6); if (i % 4 === 0) touch.ring(px, pz, 0.45, 1, 0.7); }
    touch.ring(x, z, R * 1.4, 1.6, 0.8);
  },
  drip(x, y, z, floor = null, vx = 0, vz = 0, ring = 0.16) {
    if (!D || far(x, z, 45)) return; const W = water(); if (!W) return; const s = floor ?? surf(x, z), h = y - s; if (h < 0.03) return;
    const vy = rr(-0.25, 0), ft = (vy + Math.sqrt(vy * vy + 19.6 * h)) / 9.8;
    W.fx.spawn(WK.drop, x, y, z, vx, vy, vz, rr(0.008, 0.013), ft + 0.4, rr(0.55, 0.85), 9.8, 0.05, s);
    if (floor === null && ring > 0) { const f = falls[fallI]; fallI = (fallI + 1) % NF; f.t = ft; f.x = x + vx * ft; f.z = z + vz * ft; f.r = ring * rr(0.8, 1.3); }
  },
  cut(o, x, z, dt, w = 0.03) {
    if (!D || !(dt > 0) || far(x, z, 70)) { o.on = false; return; }
    if (!o.on || Math.hypot(x - o.x, z - o.z) > 3) { o.on = true; o.x = x; o.z = z; o.v = 0; o.acc = r(); return; }
    const vx = (x - o.x) / dt, vz = (z - o.z) / dt; o.x = x; o.z = z; o.v += (Math.hypot(vx, vz) - o.v) * Math.min(1, dt * 6);
    o.acc += dt * (0.25 + 2.6 * Math.min(o.v, 4)); if (o.acc < 1) return; o.acc = 0;
    if (o.v > 0.7) { const W = water(); if (W) W.vee(x, z, Math.atan2(vx, vz), Math.min(o.v, 4), w, 0.12 + 0.05 * Math.min(o.v, 4), 0.4); if (o.v > 2) touch.drops(1, x, surf(x, z), z, w, 0.9, 0.5, 0.009); }
    else touch.ring(x, z, 0.22 + w * 2, 1.1, 0.55);
  },
  squeeze(id, x, z, nx, nz, v) {
    if (!D || v < 0.3 || far(x, z, 140)) return; const key = squeezed; if (key.id === id && T - key.t < 0.9 && T >= key.t) return; key.id = id; key.t = T;
    const W = water(); if (!W) return; const tx = nz, tz = -nx, s = surf(x, z), k = clamp(v / 3, 0.15, 1);
    for (let i = 0; i < 3 + Math.round(5 * k); i++) { const e = rr(-1, 1) * (0.8 + 1.6 * k), px = x + tx * e, pz = z + tz * e; touch.drops(2 + 5 * k, px, s, pz, 0.12, 1.2 + 2.6 * k, 0.3, 0.014 + 0.012 * k, tx * e * 0.4, tz * e * 0.4); touch.foam(1, px, pz, 0.25, 0.25 + 0.35 * k, 2.5 + 2.5 * k, 0.75); }
    if (k > 0.35) W.plunge(x, z, 0.3 * k, 2 + v, 0, 0, 0.3);
    touch.ring(x, z, 1.4 + 1.6 * k, 2, 0.8);
  },
  body(o, m, x, y, z, yaw, speed, dt, wade = 0) {
    if (!D || !(dt > 0) || far(x, z, 90)) { o.on = false; return; }
    const wet = m === 'swim' || m === 'dive', first = !o.on; o.vy = first ? 0 : (o.vy || 0) + ((y - o.y) / dt - (o.vy || 0)) * Math.min(1, dt * 12);
    if (!first && m === 'swim' && o.m !== 'swim' && o.m !== 'dive' && o.vy < -2.5) touch.entry(x, z, -o.vy, 0.6, Math.sin(yaw) * speed * 0.5, Math.cos(yaw) * speed * 0.5);
    else if (!first && m !== o.m && wet) touch.ring(x, z, 1.4, 1.5);
    if (!first && m === 'swim' && o.m === 'dive') { touch.ring(x, z, 1.6, 1.5, 0.9); touch.drops(10, x, surf(x, z), z, 0.2, 1.3, 0.5, 0.012); touch.foam(2, x, z, 0.25, 0.2, 1.8, 0.55); }   // up again
    if (!first && m === 'dive' && o.m === 'swim') { touch.drops(10, x - Math.sin(yaw) * 0.5, surf(x, z), z - Math.cos(yaw) * 0.5, 0.15, 1.7, 0.5, 0.012); touch.foam(2, x, z, 0.15, 0.2, 1.8, 0.6); }   // the fins flick under
    if (m === 'dive') { o.air = (o.air ?? 2) - dt; if (o.air <= 0) { o.air = rr(2.6, 4); touch.bubbles(5, x + Math.sin(yaw) * 0.4, y + 0.15, z + Math.cos(yaw) * 0.4, 0.1); } }
    if (m === 'dive' && speed > 0.5 && D.marks) { o.fin = (o.fin || 0) + dt * 1.6; if (o.fin > 1) { o.fin = 0; const gx = x - Math.sin(yaw) * 1.1, gz = z - Math.cos(yaw) * 1.1, g = D.marks.ground(gx, gz), k = 1 - (y - g - 0.25) / 1.3; if (k > 0) touch.silt(2 + Math.round(4 * Math.min(1, k)), gx, g, gz, 0.25 + 0.35 * k, 0.35 + 0.4 * k); } }
    if (m === 'swim' && speed > 0.5) touch.cut(o.vee || (o.vee = {}), x + Math.sin(yaw) * 0.5, z + Math.cos(yaw) * 0.5, dt, 0.16);
    else if (m === 'walk' && wade > 0.15) touch.cut(o.vee || (o.vee = {}), x, z, dt, 0.12); else if (o.vee) o.vee.on = false;
    if (m === 'walk' && D.marks && wade < 0.03) { o.foot = (o.foot || 0) + speed * dt; if (o.foot > 0.72) { o.foot = 0; o.fs = -(o.fs || 1); D.marks.walk(x, y, z, yaw, o.fs, o.soak || 0); } }
    if (m === 'swim' && speed > 2.4) { o.beat = (o.beat || 0) + dt * 9; if (o.beat > 1) { o.beat = 0; const bx = x - Math.sin(yaw) * 1.25, bz = z - Math.cos(yaw) * 1.25; touch.drops(3, bx, surf(bx, bz), bz, 0.16, 1.5, 0.45, 0.012); if (r() < 0.45) touch.foam(1, bx, bz, 0.16, 0.2, 1.7, 0.6); } }
    if (wet) o.soak = 1; o.on = true; o.m = m; o.y = y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw); o.acc = (o.acc || 0) + dt * (m === 'swim' ? 0.7 + speed * 0.7 : wade > 0.12 ? speed * 0.9 : 0);
    if (o.acc > 1) { o.acc = 0; o.side = -(o.side || 1); if (m === 'swim' && speed > 0.8) touch.stroke(x + fx * 0.85 + fz * 0.3 * o.side, z + fz * 0.85 - fx * 0.3 * o.side, fx, fz, speed > 2.4); else touch.ring(x + fx * 0.3, z + fz * 0.3, 0.6 + 0.6 * wade, 1.2, 0.8); }
    if (!wet) touch.runoff(o, x, y, z, dt);
  },
  boat(boat, dt) {
    const G = boat && boat.group, dbg = boat && boat.debug; if (!G || !(dt > 0)) return;
    const heel = HULL.uHullM.value.x, U = HULL.uHull.value, Z = HULL.uHullZ.value, V = WET.wash.value;
    stepWash(V, dt, boat.wetness, heel, SHARED.indoors.value > 0.5);
    if (!D || !dbg || far(G.position.x, G.position.z, 140)) return;
    const st = dbg.st, at = (x, y, z) => G.localToWorld(P0.set(x, y, z));
    // out of the scuppers and over the low rail: water falls in strings down her side and leaves a line of lace along it
    if (V.y > 0.12 && Z.z > 0.5) {
      B.out += dt * V.y * V.y * 60 * (0.5 + (Z.y - Z.x) / 14);
      for (; B.out > 1; B.out--) {
        const u = 0.12 + 0.76 * (Math.floor(r() * 6) + 0.5) / 6, S = U[Math.round(u * (U.length - 1))], sd = r() < 0.5 + clamp(heel * 5, -0.5, 0.5) ? 1 : -1, z = Z.x + (Z.y - Z.x) * u; if (!(S.x > 0.1)) continue;
        const p = at(sd * (S.x + 0.04), S.y - 0.06, z + rr(-0.14, 0.14)), sea = surf(p.x, p.z), c = Math.cos(boat.heading) * sd, s = -Math.sin(boat.heading) * sd, v = boat.speed, fx = Math.sin(boat.heading) * v * 0.9, fz = Math.cos(boat.heading) * v * 0.9;
        if (p.y - sea > 0.1) { const W = water(), o = rr(0.35, 0.8), ft = Math.sqrt(2 * (p.y - sea) / 9.8); if (W) W.fx.spawn(WK.drop, p.x, p.y, p.z, c * o + fx, 0, s * o + fz, rr(0.012, 0.024), ft + 0.3, 0.85, 9.8, 0.05, sea); if (r() < 0.16) touch.foam(1, p.x + (c * o + fx) * ft, p.z + (s * o + fz) * ft, 0.1, rr(0.14, 0.26), 1.8, 0.55); }
      }
    } else B.out = 0;
    // the anchor: it goes in with a plunge, the chain cuts the sea, and it all comes home dripping
    const a = dbg.anc; if (a) {
      const R0 = dbg.roller ? dbg.roller() : null, rx = R0 ? R0.x : a.x, ry = R0 ? R0.y : 1, rz = R0 ? R0.z : a.z, s = surf(rx, rz);
      if (a.state === 'dropping' && B.ancY > surf(a.x, a.z) && a.y <= surf(a.x, a.z)) { touch.entry(a.x, a.z, 5, 0.45); touch.foam(3, a.x, a.z, 0.3, 0.3, 3.5, 0.7); }
      if (a.state === 'raising' && B.ancY < surf(a.x, a.z) && a.y >= surf(a.x, a.z)) { touch.ring(a.x, a.z, 1.4, 1.6, 0.9); touch.drops(12, a.x, surf(a.x, a.z), a.z, 0.25, 1.2, 0.4, 0.014); touch.foam(2, a.x, a.z, 0.2, 0.25, 2.4, 0.6); }
      B.ancY = a.state === 'up' ? 1e3 : a.y;
      if (a.state !== 'up' && ry > s) {
        const k = clamp((ry - s) / Math.max(0.3, ry - a.y), 0, 1), cx = rx + (a.x - rx) * k, cz = rz + (a.z - rz) * k;   // where it goes under
        if (a.y < s) touch.cut(B.chain, cx, cz, dt, 0.05);
        // she surges back on a wave: the chain lifts out of the sea and lets its water go
        const run = Math.hypot(rx - a.x, rz - a.z), pull = dt > 0 ? (run - B.run) / dt : 0; B.run = run; B.tight += (clamp(pull * 1.6, 0, 1) - B.tight) * Math.min(1, dt * (pull > 0.1 ? 5 : 0.8));
        if (a.state === 'set' && B.tight > 0.12 && far(rx, rz, 45) === false) { B.drip += dt * 16 * B.tight; for (; B.drip > 1; B.drip--) { const q = k * (0.35 + 0.65 * r()); touch.drip(rx + (a.x - rx) * q, ry + (a.y - ry) * q, rz + (a.z - rz) * q, null, 0, 0, 0.13); } }
        if (a.state === 'raising') { B.drip += dt * 14; for (; B.drip > 1; B.drip--) { const q = r() * k; touch.drip(rx + (a.x - rx) * q, ry + (a.y - ry) * q, rz + (a.z - rz) * q); } }
      } else B.chain.on = false;
    }
    // she touches the ground: the water under her is pushed out to both sides, and each lift of the swell works it while she sits there
    if (st && st.bump > 0) {
      if (st.bump > B.bump + 0.2 && Math.abs(B.v) > 0.4) { const e = B.v > 0 ? Z.y - 0.7 : Z.x + 0.5, k = clamp(Math.abs(B.v) / 4, 0.2, 1); for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) { const p = at(sd * (0.35 + i * 0.3), 0, e - Math.sign(B.v) * i * 0.7), x = p.x, z = p.z; touch.foam(1, x, z, 0.25, 0.3 + 0.35 * k, 2.5 + 2 * k, 0.75, 0.6); if (i < 2) touch.drops(3 + 9 * k, x, surf(x, z), z, 0.2, 0.9 + 1.8 * k, 0.6, 0.015, Math.cos(boat.heading) * sd * 0.8, -Math.sin(boat.heading) * sd * 0.8); } const p = at(0, 0, e); touch.ring(p.x, p.z, 2.4 + 2 * k, 2.4, 0.9); }
      B.work -= dt; if (B.work <= 0) { B.work = rr(0.5, 0.9); const sd = r() < 0.5 ? -1 : 1, S = U[Math.floor((0.2 + 0.7 * r()) * (U.length - 1))], p = at(sd * (S.x + 0.1), 0, rr(Z.x, Z.y) * 0.7); touch.foam(1, p.x, p.z, 0.2, rr(0.2, 0.4), 2.2, 0.6); }
    }
    B.bump = st ? st.bump : 0; B.v = boat.speed;
  },
  /** A hand going in ahead of a swimmer going (fx, fz). hard: a sprint. */
  stroke(x, z, fx, fz, hard) {
    const s = D ? surf(x, z) : 0; touch.ring(x, z, hard ? 0.7 : 0.55, 0.9, 0.7);
    touch.drops(hard ? 5 : 2, x, s, z, 0.05, hard ? 1.7 : 1.0, 0.5, 0.012, fx * 0.7, fz * 0.7); if (hard) touch.foam(1, x, z, 0.06, 0.16, 1.4, 0.6);
  },
  /** Water running off someone who has just come out: o.soak (1 when in the water) runs down. Feet at (x, y, z); over water the drops ring. */
  runoff(o, x, y, z, dt, over = false) {
    if (!(o.soak > 0)) return; o.soak = Math.max(0, o.soak - dt / 26); const k = o.soak * o.soak * o.soak;
    let n = dt * (1.2 + 26 * k); n = Math.floor(n) + (r() < n % 1 ? 1 : 0);
    for (; n > 0; n--) { const a = r() * TAU, h = rr(0.35, 1.35), q = h > 0.9 ? 0.24 : 0.14; touch.drip(x + Math.sin(a) * q, y + h, z + Math.cos(a) * q, over ? null : y + 0.01); }
  },
};
const P0 = new THREE.Vector3(), B = { out: 0, ancY: 1e3, chain: {}, drip: 0, run: 0, tight: 0, bump: 0, v: 0, work: 0 };
const squeezed = { id: null, t: -9 };
