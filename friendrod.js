// The reel on a friend's rod, and the hand that winds it. The reel, its handle and the butt behind the grip are part of the rod's own
// mesh (no draw call more); the handle's few points are turned here. His left hand goes to the knob with the code your own hand uses.
//   const F = friendRod(geo)            geo: the bending rod of remote-players.js (position, normal, color, index): it gets the reel's points after its own
//   F.turn(a)                           the handle a radians round
//   F.hand(dt, rig, o)                  after the rod is placed. o: { mesh, state, reel (turns a second), run, away, walk }
import * as THREE from 'three';
import { mergeColored } from './tackle-look.js';
import { createRodHold } from './rodhold.js';
const K = 1.35, HY = -0.088 * K, HZ = -0.012 * K, HX = 0.03 * K, KNOB = [0.056 * K, -0.06 * K];   // the size of it, the crank's axle in rod space, and the knob on the crank
const Z = (g) => g.rotateX(Math.PI / 2);
let parts = null;   // { body, crank }: the points, made once
function make() {
  const body = mergeColored([
    { g: Z(new THREE.CylinderGeometry(0.027, 0.03, 0.36, 7)).translate(0, 0, -0.18), color: '#4a3020' },
    { g: Z(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 7)).translate(0, 0, -0.37), color: '#262a2e' },
    { g: new THREE.BoxGeometry(0.016, 0.07, 0.05).translate(0, -0.04, 0), color: '#30363c' },
    { g: new THREE.SphereGeometry(1, 9, 6).scale(0.03 * K, 0.036 * K, 0.04 * K).translate(0, HY, HZ), color: '#2c3238' },
    { g: Z(new THREE.CylinderGeometry(0.036 * K, 0.031 * K, 0.034 * K, 10)).translate(0, HY, 0.042 * K), color: '#2c3238' },
    { g: Z(new THREE.CylinderGeometry(0.03 * K, 0.03 * K, 0.034 * K, 10)).translate(0, HY, 0.074 * K), color: '#f3ecd2' },
    { g: Z(new THREE.CylinderGeometry(0.034 * K, 0.034 * K, 0.007 * K, 10)).translate(0, HY, 0.093 * K), color: '#c8d0d6' }]);
  const crank = mergeColored([   // in its own space: the axle along x
    { g: new THREE.CylinderGeometry(0.005, 0.005, 0.036 * K, 5).rotateZ(Math.PI / 2).translate(0.018 * K, 0, 0), color: '#9aa4ab' },
    { g: new THREE.BoxGeometry(0.008, 0.068 * K, 0.013).translate(0.036 * K, -0.03 * K, 0), color: '#c3ccd2' },
    { g: new THREE.CylinderGeometry(0.012, 0.012, 0.032 * K, 7).rotateZ(Math.PI / 2).translate(0.054 * K, KNOB[1], 0), color: '#1f2226' }]);
  return { body: body.index ? body.toNonIndexed() : body, crank: crank.index ? crank.toNonIndexed() : crank };
}
/** The rod of a friend fishing on your deck (crew.js): a plain rod along its own z, bent towards what pulls on it, the more the nearer the tip,
 *  as remote-players.js bends the one he has ashore. */
export const DECKROD = { z0: -0.2, len: 2.1 };
/** How far it bends for what he is doing (rs his rod's state, rt the strain on it): the same as ashore. */
export const deckBend = (rs, rt, t) => (rs === 5 ? 0.5 + 0.2 * Math.sin(t * 40) : rs === 6 ? 0.25 + rt * 1.1 : rs === 7 ? 0.5 : rs === 2 ? 0.3 : 0.06) * 0.62;
/** base: the straight rod's points; (px, py): the way it is pulled, across the rod, in its own space (unit). -> [x, y, z] of the tip. */
export function bendDeckRod(geo, base, bend, px, py) {
  const p = geo.attributes.position.array, at = (z, k) => { const u = Math.max(0, (z - DECKROD.z0) / DECKROD.len - 0.12) / 0.88; return k ? bend * u * u : (z - DECKROD.z0) * 0.08 * bend * u; };
  for (let i = 0; i < p.length; i += 3) { const z = base[i + 2], d = at(z, 1); p[i] = base[i] + px * d; p[i + 1] = base[i + 1] + py * d; p[i + 2] = z - at(z, 0); }
  geo.attributes.position.needsUpdate = true; const z = DECKROD.z0 + DECKROD.len; return [px * bend, py * bend, z - at(z, 0)];
}
export function friendRod(geo) {
  parts ??= make(); const { body, crank } = parts, n0 = geo.attributes.position.count, nb = body.attributes.position.count, nc = crank.attributes.position.count;
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array((n0 + nb + nc) * 3); a.set(geo.attributes[k].array); a.set(body.attributes[k].array.subarray(0, nb * 3), n0 * 3); a.set(crank.attributes[k].array.subarray(0, nc * 3), (n0 + nb) * 3); const at = new THREE.BufferAttribute(a, 3); if (k !== 'color') at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, at); }
  const idx = Array.from(geo.index.array); for (let i = n0; i < n0 + nb + nc; i++) idx.push(i); geo.setIndex(idx);
  const P = crank.attributes.position.array, N = crank.attributes.normal.array, o = (n0 + nb) * 3; let ang = 0;
  const RS = { shown: true, reel: 0, reelHandle: new THREE.Vector3(), reelAxis: new THREE.Vector3(), fore: new THREE.Vector3(), dir: new THREE.Vector3(), gaffAt: null }, hold = createRodHold();
  const man = { mode: 'walk', tool: 'rod', indoors: false, debug: { st: {}, anim: { rig: null } } }, rod = { rodState: RS, debug: { state: 'idle', phase: '' } };
  const F = { state: RS, get w() { return hold.w; },
    turn(a) {
      ang = a; const s = Math.sin(a), c = Math.cos(a), p = geo.attributes.position.array, q = geo.attributes.normal.array;
      for (let i = 0; i < nc * 3; i += 3) { p[o + i] = P[i] + HX; p[o + i + 1] = P[i + 1] * c - P[i + 2] * s + HY; p[o + i + 2] = P[i + 1] * s + P[i + 2] * c + HZ; q[o + i] = N[i]; q[o + i + 1] = N[i + 1] * c - N[i + 2] * s; q[o + i + 2] = N[i + 1] * s + N[i + 2] * c; }
      geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    },
    hand(dt, rig, w) {
      const m = w.mesh; if (m) { m.updateMatrixWorld(true); const M = m.matrixWorld; RS.reelHandle.set(HX + KNOB[0], HY + KNOB[1] * Math.cos(ang), HZ + KNOB[1] * Math.sin(ang)).applyMatrix4(M); RS.fore.set(0, -0.004, 0.24).applyMatrix4(M); RS.reelAxis.set(1, 0, 0).transformDirection(M); RS.dir.set(0, 0, 1).transformDirection(M); }
      RS.shown = !!m; RS.reel = w.reel; rod.debug.state = w.state; rod.debug.phase = w.run ? 'run' : ''; man.debug.anim.rig = rig; man.mode = w.walk ? 'walk' : 'swim'; hold.update(dt, man, rod, w.away);
    } };
  F.turn(0); return F;
}
