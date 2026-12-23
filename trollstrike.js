// A fish on one of the lines in the rod holders (shipyard.js stepLines): the reel runs, the fish breaks the surface astern, it is drawn in over the wake and
// comes over the stern on to the deck, and only then is it counted. A fish too big for an unwatched line runs, and the line parts.
//   const T = createTrollStrike({ boat, ocean, wet(x, y, z, n) })
//   T.show(species, length, rod 0..3, tier, done) -> true if shown (false: one is already coming in, or nothing to draw with; the caller counts it itself)
//   createTrollKeep({ state, log, strike }): counts it, and keeps it in the save until it is counted
//   T.part(rod, tier) a line that breaks        T.update(dt, t)
import * as THREE from 'three';
import { buildSpeciesMesh } from './sealife.js';
import { sfx } from './sfx.js';
import { RIG } from './ship.js';
import { railAt } from './pothaul.js';
import { deckY, SLOOP_DECK } from './crew.js';
export const TS = { run: 0.9, tow: 3, over: 0.75, lie: 1.1, out: 15 };   // s the reel runs, drawn in, over the rail, on deck; m astern where it takes
const ss = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
/** Where the fish is t s after the strike, in the boat's frame. o: { zs stern, x0, xe, rail, deck, r }, sea: the water there. */
export function trollPath(o, t, sea, out) {
  const { run, tow, over } = TS;
  if (t < run) { out.x = o.x0; out.z = o.zs - TS.out - 4 * ss(t / run); out.y = sea - 0.35; out.air = false; return out; }
  const u = Math.min(1, (t - run) / tow), v = Math.min(1, Math.max(0, (t - run - tow) / over)), e = u * (0.35 + 0.65 * u);
  out.x = o.x0 + (o.xe - o.x0) * ss(u); out.z = o.zs - (TS.out + 4) + (TS.out + 4 - 0.9 - o.r) * e; out.y = sea - 0.12 + 0.1 * Math.abs(Math.sin(t * 7)); out.air = v > 0;
  if (v > 0) { const up = ss(v / 0.5), inb = ss((v - 0.4) / 0.4), dn = ss((v - 0.65) / 0.35), top = Math.max(o.rail + o.r + 0.12, sea + 0.4); out.y += (top - out.y) * up; out.z += (o.ze - out.z) * inb; out.y += (o.deck - out.y) * dn; }
  return out;
}
/** The fish on its way in belongs to the game from the strike, not from the deck: it is written in the save (g.trolled) until it is counted. A game closed, or left for
 *  another save, in those seconds counts it when it is played again. catchOne: a fish has taken; update(ready): once a frame, ready when the boat is where the save says. */
export function createTrollKeep({ state, log, strike }) {
  const sound = (f) => f && typeof f === 'object' && typeof f.speciesId === 'string' && typeof f.name === 'string' && f.length > 0 && f.weight > 0 && Number.isFinite(f.length + f.weight);
  const count = (f) => { if (state.g.trolled === f) delete state.g.trolled; log.add(f); };
  return {
    catchOne(f, sp, rod, tier) { if (sp && strike.show(sp, f.length, rod, tier, () => count(f))) state.g.trolled = f; else log.add(f); },
    update(ready = true) { const f = state.g.trolled; if (f === undefined || strike.busy || !ready) return; if (sound(f)) count(f); else delete state.g.trolled; },
  };
}
export function createTrollStrike({ boat, ocean = null, wet = null } = {}) {
  const meshes = new Map(), S = { on: false, t: 0, m: null, k: 1, tip: null, done: null, clicks: 0, wetT: 0, part: false, gone: false, o: {} }, P = {}, w = new THREE.Vector3(), T = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), M = new THREE.Matrix4(), sc = new THREE.Vector3(); let line = null;
  const sound = (f, k) => { try { sfx[f](k); } catch (x) { /* sound is a nicety */ } };
  function start(rod, tier) {
    const scene = boat && boat.group && boat.group.parent, tips = RIG[tier | 0]?.rodTips; if (!scene || S.on) return null;
    if (!line) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)); line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#e9eef2', transparent: true, opacity: 0.6 })); line.frustumCulled = false; line.name = 'troll-line'; }
    if (line.parent !== scene) scene.add(line);
    const D = boat.deck || SLOOP_DECK, rows = (boat.deck && boat.deck.rail) || RIG[0].deck.rail, side = rod % 2 ? -1 : 1, R = railAt(rows, D.zmin), o = S.o;
    S.tip = tips && tips[rod] ? tips[rod] : [side * (R.x + 0.4), R.y + 1.1, D.zmin - 0.6];
    o.zs = Math.min(D.zmin, S.tip[2]) - 0.1; o.x0 = side * (R.x + 1.6); o.xe = side * Math.max(0, R.x - 0.35); o.rail = R.y; o.ze = D.zmin + 0.25; o.r = 0.1;
    S.on = true; S.t = 0; S.clicks = 0; S.wetT = 0; S.part = S.gone = false; S.m = null; return scene;
  }
  const api = {
    get busy() { return S.on; },
    show(sp, len, rod, tier, done) {
      const scene = start(rod, tier); if (!scene) return false;
      let m = meshes.get(sp.id); if (!m) { m = buildSpeciesMesh(sp, 1); m.castShadow = false; m.frustumCulled = false; m.name = 'troll-fish'; meshes.set(sp.id, m); }
      if (m.parent !== scene) scene.add(m);
      S.m = m; S.k = (len / sp.length) * (sp.show ?? 1); S.o.r = Math.min(0.3, 0.08 + 0.12 * len); S.o.deck = deckY(S.o.ze, S.o.xe) + S.o.r * 0.5; S.done = done; sound('creak', 0.7); return true;
    },
    part(rod, tier) { if (!start(rod, tier)) return false; S.part = true; sound('creak', 1); return true; },
    update(dt, t) {
      if (!S.on) return; S.t += dt;
      const G = boat.group, end = TS.run + TS.tow + TS.over, o = S.o;
      // the ratchet: fast as it takes, slower as it tires
      const cps = S.t < TS.run ? 26 * (1 - 0.5 * S.t / TS.run) : S.part || S.t > TS.run + TS.tow ? 0 : 9; S.clicks += cps * dt; if (S.clicks >= 1) { S.clicks -= Math.floor(S.clicks); sound('drag', S.t < TS.run); }
      w.set(o.x0, 0, o.zs - 6).applyQuaternion(G.quaternion).add(G.position); const sea = (ocean ? ocean.heightAt(w.x, w.z, t) : 0) - G.position.y;
      trollPath(o, S.t, sea, P);
      const wx = w.set(P.x, P.y, P.z).applyQuaternion(G.quaternion).add(G.position);
      if ((S.wetT -= dt) <= 0 && !P.air) { S.wetT = 0.22; if (wet) wet(wx.x, wx.y + 0.2, wx.z, S.t < TS.run ? 9 : 3); }
      if (S.part && S.t >= TS.run) { S.on = false; line.visible = false; sound('lineSnap'); return; }
      T.set(S.tip[0], S.tip[1], S.tip[2]).applyQuaternion(G.quaternion).add(G.position); const A = line.geometry.attributes.position; A.setXYZ(0, T.x, T.y, T.z); A.setXYZ(1, wx.x, wx.y, wx.z); A.needsUpdate = true; line.visible = S.t < end;
      if (S.m) {
        const lie = ss((S.t - TS.run - TS.tow - TS.over * 0.5) / 0.4), flap = S.t > end ? Math.exp(-(S.t - end) * 3) : 1;
        e.set(P.air && lie < 1 ? -0.5 * (1 - lie) : 0, lie * Math.PI / 2 + 0.25 * flap * Math.sin(S.t * 21), 1.5 * lie, 'YXZ'); q.setFromEuler(e).premultiply(G.quaternion);
        S.m.setMatrixAt(0, M.compose(wx, q, sc.setScalar(S.k))); S.m.instanceMatrix.needsUpdate = true; S.m.visible = true;
        const sw = S.m.geometry.getAttribute('aSwim'); if (sw) { sw.array[0] += dt * 22 * flap; sw.array[1] = 1.4 * flap; sw.needsUpdate = true; }
      }
      if (S.t >= end && S.done) { sound('step', 'wood'); const d = S.done; S.done = null; d(); }
      if (S.t >= end + TS.lie) { S.on = false; if (S.m) S.m.visible = false; line.visible = false; }
    },
    /** Another save was loaded: whatever was coming in belonged to the old one. */
    drop() { if (!S.on) return; S.done = null; S.on = false; if (S.m) S.m.visible = false; if (line) line.visible = false; },
  };
  return api;
}
