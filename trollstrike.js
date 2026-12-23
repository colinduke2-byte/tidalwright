// A fish on one of the lines in the rod holders (shipyard.js stepLines): the reel runs, the fish breaks the surface astern, it is drawn in over the wake and
// comes over the stern on to the deck, and only then is it counted. A fish too big for an unwatched line runs, and the line parts.
//   const T = createTrollStrike({ boat, ocean, wet(x, y, z, n) })
//   T.show(species, length, rod 0..3, tier, done) -> true if shown (false: one is already coming in, or nothing to draw with; the caller counts it itself)
//   createTrollKeep({ state, log, strike }): counts it, and keeps it in the save until it is counted
//   T.part(rod, tier) a line that breaks        T.update(dt, t)
//   T.idle(dt, t, n, tier, out, wide): the n lines fished from the holders, out astern while she trolls; wide: the after two run out through the outriggers
// The rod in its holder bends under the fish and throbs with it, and springs back when the line parts; the other lines are wound in clear of the fish.
import * as THREE from 'three';
import { buildSpeciesMesh } from './sealife.js';
import { sfx } from './sfx.js';
import { catchShow } from './catchshow.js';   // (this fish is shown here, on the deck, for as long as its notice)
import { RIG } from './ship.js';
import { railAt } from './pothaul.js';
import { deckY, SLOOP_DECK } from './crew.js';
export const TS = { run: 0.9, tow: 3, over: 0.75, lie: 2.9, out: 15 };   // s the reel runs, drawn in, over the rail, on deck; m astern where it takes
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
// ───────── the rod itself: its corners in the boat's own mesh (ship.js tags them 'rods'), moved while there is a fish on it ─────────
const BEND = { near: 0.1, from: 0.2, most: 0.34 };   // m off the rod's line that still belongs to it; share of its length below which it stays straight; the most the tip gives, in rod lengths
/** The corners of rod k in the meshes under root: [{ P attribute, i first..last, list [index, u, x, y, z] }]. a, b: butt and tip in boat space. */
export function rodCorners(root, a, b) {
  const out = [], v = new THREE.Vector3(), d = new THREE.Vector3().subVectors(b, a), L = d.length(), M = new THREE.Matrix4(), I = new THREE.Matrix4(); d.normalize(); root.updateMatrixWorld(true); I.copy(root.matrixWorld).invert();
  root.traverse((o) => { const ps = o.isMesh && o.userData.parts, P = o.isMesh && o.geometry.attributes.position; if (!ps || !P || !P.array || !ps.some((q) => q[0] === 'rods')) return; M.multiplyMatrices(I, o.matrixWorld);
    const e = M.elements; for (let k = 0; k < 16; k++) if (Math.abs(e[k] - (k % 5 ? 0 : 1)) > 1e-5) return;   // (only what is drawn in the boat's own frame)
    const list = []; let lo = 1e9, hi = -1;
    ps.forEach(([name, i0], n) => { if (name !== 'rods') return; const i1 = n + 1 < ps.length ? ps[n + 1][1] : P.count;
      for (let i = i0; i < i1; i++) { v.set(P.array[i * 3], P.array[i * 3 + 1], P.array[i * 3 + 2]).sub(a); const m = v.dot(d), off = Math.sqrt(Math.max(0, v.lengthSq() - m * m)); if (m < L * BEND.from || m > L * 1.03 || off > BEND.near + 0.05 * m) continue; list.push([i, m / L, P.array[i * 3], P.array[i * 3 + 1], P.array[i * 3 + 2]]); lo = Math.min(lo, i); hi = Math.max(hi, i); } });
    if (list.length) out.push({ P, lo, hi, list }); });
  return out;
}
/** How far the rod gives at share u of its length under load k (0..1), in rod lengths: nothing in the butt, most at the tip. */
export const rodGive = (u, k) => { const w = Math.min(1.05, Math.max(0, (u - BEND.from) / (1 - BEND.from))); return k * BEND.most * w * w * (0.55 + 0.45 * w); };
export function createTrollStrike({ boat, ocean = null, wet = null } = {}) {
  const meshes = new Map(), S = { on: false, t: 0, m: null, k: 1, tip: null, done: null, clicks: 0, wetT: 0, part: false, gone: false, o: {} }, P = {}, w = new THREE.Vector3(), T = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), M = new THREE.Matrix4(), sc = new THREE.Vector3(); let line = null, rod = null; const pull = new THREE.Vector3(), ax = new THREE.Vector3(), tipNow = new THREE.Vector3();
  const sound = (f, k) => { try { sfx[f](k); } catch (x) { /* sound is a nicety */ } };
  // the rod the fish is on: found once for each strike, put back exactly when it is over
  function holdRod(tier, k) {
    dropRod(); const R = RIG[tier | 0], a = R && R.rodButts && R.rodButts[k], b = R && R.rodTips && R.rodTips[k]; if (!a || !b) return;
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); rod = { a: A, b: B, d: B.clone().sub(A).normalize(), L: B.distanceTo(A), sets: rodCorners(boat.group, A, B), k: 0 };
  }
  const flush = (q) => { if (q.P.clearUpdateRanges) { q.P.clearUpdateRanges(); q.P.addUpdateRange(q.lo * 3, (q.hi - q.lo + 1) * 3); } q.P.needsUpdate = true; };
  function dropRod() { if (!rod) return; for (const q of rod.sets) { for (const [i, , x, y, z] of q.list) q.P.setXYZ(i, x, y, z); flush(q); } rod = null; }
  /** Bend it by k toward `to` (boat space); tipNow is where its tip ring is then. */
  function bendRod(k, to) {
    if (!rod) { tipNow.set(S.tip[0], S.tip[1], S.tip[2]); return; }
    ax.copy(to).sub(rod.b); pull.copy(ax).addScaledVector(rod.d, -ax.dot(rod.d)); if (pull.lengthSq() < 1e-4) pull.set(0, -1, 0); pull.normalize();
    const at = (u, x, y, z, out) => { const g = rodGive(u, k) * rod.L, back = -g * g * 0.62 / rod.L; return out.set(x + pull.x * g + rod.d.x * back, y + pull.y * g + rod.d.y * back, z + pull.z * g + rod.d.z * back); };
    if (Math.abs(k - rod.k) > 0.004) { rod.k = k; for (const q of rod.sets) { for (const [i, u, x, y, z] of q.list) { at(u, x, y, z, ax); q.P.setXYZ(i, ax.x, ax.y, ax.z); } flush(q); } }
    at(1, rod.b.x, rod.b.y, rod.b.z, tipNow);
  }
  // the lines that are out: each trails from its rod's tip (or through the clip on an outrigger) to where it goes in, dragged along her track
  const N = 7, trail = []; let web = null;
  function idle(dt, t, n, tier, out, wide) {
    const scene = boat && boat.group && boat.group.parent, R = RIG[tier | 0]; S.wide = !!wide; if (!scene || !R) return; let any = false;
    for (let i = 0; i < n; i++) { const L = trail[i] || (trail[i] = { out: 0, x: 0, z: 0, set: false }); const want = !out ? 0 : S.on && i !== S.rod ? 0.16 : 1; L.out += Math.max(-dt * 0.55, Math.min(dt * 0.22, want - L.out)); if (L.out > 0.02) any = true; }
    if (!any || !R.rodTips) { if (web) web.visible = false; for (const L of trail) L.set = false; return; }
    if (!web) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * N * 6), 3).setUsage(THREE.DynamicDrawUsage)); web = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#e9eef2', transparent: true, opacity: 0.34 })); web.frustumCulled = false; web.name = 'troll-lines'; }
    if (web.parent !== scene) scene.add(web); web.visible = true;
    const G = boat.group, A = web.geometry.attributes.position; let k = 0; const seg = (a, b) => { A.setXYZ(k++, a.x, a.y, a.z); A.setXYZ(k++, b.x, b.y, b.z); };
    for (let i = 0; i < n; i++) {
      const L = trail[i], tp = R.rodTips[i]; if (!tp || L.out <= 0.02 || (S.on && i === S.rod)) continue;
      const clip = wide && i > 1 && R.outTips && R.outTips[i % 2 ? -1 : 1]; T.set(tp[0], tp[1], tp[2]).applyQuaternion(G.quaternion).add(G.position); if (clip && L.out > 0.5) { w.set(clip.x, clip.y, clip.z).applyQuaternion(G.quaternion).add(G.position); seg(T, w); T.copy(w); }
      const len = (i > 1 ? 17 : 12.5) * L.out; let dx = L.x - T.x, dz = L.z - T.z, d = Math.hypot(dx, dz);
      if (!L.set || d > 60) { L.set = true; dx = -Math.sin(boat.heading); dz = -Math.cos(boat.heading); d = 1; }
      L.x = T.x + dx / (d || 1) * len; L.z = T.z + dz / (d || 1) * len; const y = ocean ? ocean.heightAt(L.x, L.z, t) : 0, sag = 0.05 * len;
      let q = w.copy(T); const r = sc; for (let j = 1; j < N; j++) { const u = j / (N - 1); r.set(T.x + (L.x - T.x) * u, T.y + (y - T.y) * u - sag * 4 * u * (1 - u) * 0.5, T.z + (L.z - T.z) * u); seg(q, r); q.copy(r); }
      if (wet && L.out > 0.9 && (L.w = (L.w || 0) - dt) <= 0) { L.w = 0.35 + 0.3 * Math.random(); wet(L.x, y, L.z, 1); }   // where it cuts the water
    }
    web.geometry.setDrawRange(0, k); A.needsUpdate = true;
  }
  function start(rod_, tier) {
    const scene = boat && boat.group && boat.group.parent, tips = RIG[tier | 0]?.rodTips; if (!scene || (S.on && !resting())) return null; if (S.on) { S.on = false; if (S.m) S.m.visible = false; dropRod(); }   // (the one before lies on deck while its size is read: it makes room for the next)
    if (!line) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)); line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#e9eef2', transparent: true, opacity: 0.6 })); line.frustumCulled = false; line.name = 'troll-line'; }
    if (line.parent !== scene) scene.add(line);
    const D = boat.deck || SLOOP_DECK, rows = (boat.deck && boat.deck.rail) || RIG[0].deck.rail, side = rod_ % 2 ? -1 : 1, R = railAt(rows, D.zmin), o = S.o;
    S.tip = tips && tips[rod_] ? tips[rod_] : [side * (R.x + 0.4), R.y + 1.1, D.zmin - 0.6];
    o.zs = Math.min(D.zmin, S.tip[2]) - 0.1; o.x0 = side * (R.x + 1.6); o.xe = side * Math.max(0, R.x - 0.35); o.rail = R.y; o.ze = D.zmin + 0.25; o.r = 0.1;
    S.on = true; S.t = 0; S.clicks = 0; S.wetT = 0; S.part = S.gone = false; S.m = null; S.load = 0; S.lv = 0; S.rod = rod_; S.tier = tier | 0; holdRod(tier, rod_); return scene;
  }
  const resting = () => !!S.m && !S.done && S.t >= TS.run + TS.tow + TS.over + 1.1;   // (the rod is still again)
  const api = {
    get busy() { return S.on && !resting(); }, get load() { return S.on ? S.load : 0; }, get linesOut() { return trail.some((L) => L.out > 0.02); }, idle,
    show(sp, len, rod, tier, done) {
      const scene = start(rod, tier); if (!scene) return false;
      let m = meshes.get(sp.id); if (!m) { m = buildSpeciesMesh(sp, 1); m.castShadow = false; m.frustumCulled = false; m.name = 'troll-fish'; meshes.set(sp.id, m); }
      if (m.parent !== scene) scene.add(m);
      S.m = m; S.k = (len / sp.length) * (sp.show ?? 1); { const o = S.o, in_ = Math.max(0, len / 2 + 0.25 - 0.35); o.xe = Math.sign(o.xe) * Math.max(0, Math.abs(o.xe) - in_); }   // (laid down across her, all of it inboard)
      S.o.r = Math.min(0.3, 0.08 + 0.12 * len); S.o.deck = deckY(S.o.ze, S.o.xe) + S.o.r * 0.5; S.done = done; S.big = Math.min(1, 0.5 + 0.55 * len); sound('creak', 0.7); return true;
    },
    part(rod, tier) { if (!start(rod, tier)) return false; S.part = true; S.big = 1.05; sound('creak', 1); return true; },
    update(dt, t) {
      if (!S.on) return; S.t += dt;
      const G = boat.group, end = TS.run + TS.tow + TS.over, o = S.o;
      // the ratchet: fast as it takes, slower as it tires
      const cps = S.t < TS.run ? 26 * (1 - 0.5 * S.t / TS.run) : S.part || S.t > TS.run + TS.tow ? 0 : 9; S.clicks += cps * dt; if (S.clicks >= 1) { S.clicks -= Math.floor(S.clicks); sound('drag', S.t < TS.run); }
      w.set(o.x0, 0, o.zs - 6).applyQuaternion(G.quaternion).add(G.position); const sea = (ocean ? ocean.heightAt(w.x, w.z, t) : 0) - G.position.y;
      trollPath(o, S.t, sea, P);
      const wx = w.set(P.x, P.y, P.z).applyQuaternion(G.quaternion).add(G.position);
      if ((S.wetT -= dt) <= 0 && !P.air) { S.wetT = 0.22; if (wet) wet(wx.x, wx.y + 0.2, wx.z, S.t < TS.run ? 9 : 3); }
      const broken = S.part && S.t >= TS.run; if (broken && !S.gone) { S.gone = true; line.visible = false; sound('lineSnap'); }
      // the load on the rod: hard over as it runs, nodding while it is drawn in, heavy as it is lifted; free, it whips back and settles
      const on = S.t < end - 0.12 && !broken, nod = Math.sin(S.t * 13) * 0.5 + Math.sin(S.t * 7.3 + 1) * 0.5, want = !on ? 0 : S.t < TS.run ? 0.95 * ss(S.t / 0.18) + 0.06 * nod : S.t < TS.run + TS.tow ? 0.62 + 0.15 * nod : 0.85;
      { const h = Math.min(dt, 0.05), st = on ? 260 : 420, dm = on ? 22 : 7; for (let i = 0; i < 2; i++) { S.lv += ((want * S.big - S.load) * st - S.lv * dm) * h / 2; S.load += S.lv * h / 2; } S.load = Math.max(-0.45, Math.min(1.1, S.load)); }
      bendRod(S.load, ax.set(P.x, P.y, P.z)); if (broken) { if (S.t > TS.run + 1.2) { S.on = false; dropRod(); } return; }
      { const c = S.wide && S.rod > 1 && S.t < 0.35 && RIG[S.tier].outTips; if (c && c[S.rod % 2 ? -1 : 1]) tipNow.copy(c[S.rod % 2 ? -1 : 1]); }   // (still in the outrigger's clip, till the fish pulls it out)
      T.copy(tipNow).applyQuaternion(G.quaternion).add(G.position); const A = line.geometry.attributes.position; A.setXYZ(0, T.x, T.y, T.z); A.setXYZ(1, wx.x, wx.y, wx.z); A.needsUpdate = true; line.visible = S.t < end;
      if (S.m) {
        const lie = ss((S.t - TS.run - TS.tow - TS.over * 0.5) / 0.4), flap = S.t > end ? Math.exp(-(S.t - end) * 3) : 1;
        e.set(P.air && lie < 1 ? -0.5 * (1 - lie) : 0, lie * Math.PI / 2 + 0.25 * flap * Math.sin(S.t * 21), 1.5 * lie, 'YXZ'); q.setFromEuler(e).premultiply(G.quaternion);
        S.m.setMatrixAt(0, M.compose(wx, q, sc.setScalar(S.k))); S.m.instanceMatrix.needsUpdate = true; S.m.visible = true;
        const sw = S.m.geometry.getAttribute('aSwim'); if (sw) { sw.array[0] += dt * 22 * flap; sw.array[1] = 1.4 * flap; sw.needsUpdate = true; }
      }
      if (S.t >= end && S.done) { sound('step', 'wood'); const d = S.done; S.done = null; catchShow.from(wx.x, wx.y, wx.z, { own: true }); d(); }
      if (resting()) dropRod();
      if (S.t >= end + TS.lie) { S.on = false; if (S.m) S.m.visible = false; line.visible = false; dropRod(); }
    },
    /** Another save was loaded: whatever was coming in belonged to the old one. */
    drop() { if (!S.on) return; S.done = null; S.on = false; dropRod(); if (S.m) S.m.visible = false; if (line) line.visible = false; },
  };
  return api;
}
