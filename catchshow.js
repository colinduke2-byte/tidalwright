// The catch, held up for as long as its name and size are on the screen, however it was caught.
//   import { catchShow } from './catchshow.js'     one for the page; without attach() every call does nothing
//   catchShow.attach({ scene, camera, player, boat, world })        index.html
//   catchShow.from(x, y, z, o)   before the catch is told: where the fish is now, and o: { sea: it came out of the water there and goes
//                                back there, lie: it is on her deck and stays there (too big to hold), side: it lies alongside in the
//                                water until it is let go, own: something else shows it (trollstrike.js), by: 'spear' }
//   catchShow.fish(entry, secs, after)   entry: { speciesId, length (m), weight }; secs its text stays; after: 'bag' | 'free'. The same
//                                fish told twice (the notice, then the photograph) is one show, as long as the longer text
//   catchShow.photo(secs)        the photograph card is up (the fish keeps out from behind it)
//   catchShow.done(secs, after)  the text goes in secs from now (0: now). catchShow.onEnd(fn): it has gone early, take the text down
//   catchShow.update(dt, t)      after the camera, once a frame: picks the hold, poses the left arm, draws the fish
//   catchShow.seen               { id, cm, x, y, z, yaw, pitch, roll } while a fish is shown, for friends (remote-players.js)
// The hold is chosen by looking: of the places the left hand can reach, the one where the camera (which is never moved) sees the whole
// fish best, not behind the diver, the photograph or the edge of the screen, and clear of his body and the ground.
import * as THREE from 'three';
import { buildSpeciesMesh, speciesById } from './sealife.js';
import { onShift } from './origin.js';
import { armTo } from './spearhold.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, ss = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, damp = (r, dt) => 1 - Math.exp(-r * dt);
export const SHOW = {
  rise: 0.35,        // s from where it was to the hand
  bag: 0.3,          // s down to the hip and out of sight
  air: 0.5,          // s through the air, let go over the side
  swim: 1.6,         // s it is seen swimming off
  reach: 0.52,       // m from the shoulder to the fish
  least: 0.055,      // a fish is drawn no smaller than this share of the picture's height, from however far it is seen,
  most: 3,           // and at most this many times its size
  x: 0.8, top: 0.7, low: -0.72,   // the part of the screen it is kept in
  card: { x: 0.3, y0: 0.1, y1: 0.62 },   // the photograph
};
// where the hand can go: round from straight ahead to the left (rad), and up (rad)
const DIRS = []; for (const el of [0.05, 0.5, 0.95, 1.3]) for (const az of [-0.35, 0.15, 0.6, 1.1, 1.65, 2.1]) if (el < 1.2 || az === 0.6) DIRS.push([Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]);
const PREF = [Math.sin(0.75) * Math.cos(0.5), Math.sin(0.5), Math.cos(0.75) * Math.cos(0.5)];

/** How badly the camera sees a fish from nose to tail (0: perfectly). body: [{ p, r }] what may stand in front of it or in its way. */
export function viewCost(camera, nose, tail, body, card, W = VW) {
  let cost = 0; const cam = W.c.setFromMatrixPosition(camera.matrixWorld);
  for (let i = 0; i <= 4; i++) {
    const u = i / 4, w = i === 2 ? 2 : 1, p = W.p.copy(nose).lerp(tail, u), far = p.distanceTo(cam), q = W.q.copy(p).applyMatrix4(camera.matrixWorldInverse); let bad = 0;
    if (q.z > -0.35) bad += 5; else { q.applyMatrix4(camera.projectionMatrix); bad += 4 * (Math.max(0, Math.abs(q.x) - SHOW.x) + Math.max(0, q.y - SHOW.top) + Math.max(0, SHOW.low - q.y)); if (bad > 0) bad += 0.25; if (card && Math.abs(q.x) < SHOW.card.x && q.y > SHOW.card.y0 && q.y < SHOW.card.y1) bad += 0.8; }
    W.d.copy(p).sub(cam).divideScalar(far || 1);
    for (const b of body) {
      const along = W.e.copy(b.p).sub(cam).dot(W.d); if (along > 0 && along < far - 0.02) { const off = W.e.addScaledVector(W.d, -along).length(), r = b.r + 0.03; if (off < r) bad += 0.5 + (1 - off / r); }
      if (i > 0) { const near = W.e.copy(b.p).distanceTo(p); if (near < b.r + 0.05) bad += 1.5 * (1 - near / (b.r + 0.05)) + 0.2; }
    }
    cost += bad * w;
  }
  return cost / 6;
}
const V = () => new THREE.Vector3(), VW = { c: V(), p: V(), q: V(), d: V(), e: V() };

export function createCatchShow() {
  let E = null, card = 0; const ends = [], meshes = new Map(), pre = { on: false, p: V(), o: null };
  const S = { on: false, id: '', sp: null, len: 0, key: '', t: 0, left: 0, after: 'bag', o: null, from: V(), sea: V(), k: 0, pick: -1, armW: 0, scale: 1, amp: 1 };
  const go = { on: false, sp: null, len: 0, t: 0, a: V(), b: V(), dir: 0, scale: 1, bag: false, water: false, q: new THREE.Quaternion(), wet: false };   // the one before, on its way back or into the bag
  const hold = V(), off = V(), tail = new THREE.Vector3(0, -1, 0), nose = V(), mid = V(), a = V(), b = V(), c = V(), d = V(), sh = V(), end = V(), camP = V(), palm = V();
  const body = [{ p: V(), r: 0.2 }, { p: V(), r: 0.24 }, { p: V(), r: 0.2 }], m = new THREE.Matrix4(), q = new THREE.Quaternion(), qe = new THREE.Euler(), one = V(), tm = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const seen = { id: '', cm: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, held: false };
  let armW = 0, rigWas = null, clock = 0;
  const fx = { splash() {}, ring() {}, surface: () => 0, wet: () => true };   // fishing.js: the drops, the rings, the sea's height, is there water here
  function meshOf(sp) {
    let M = meshes.get(sp.id); if (M) return M; const mesh = buildSpeciesMesh(sp, 2); mesh.name = 'catch-' + sp.id; mesh.frustumCulled = false; mesh.userData.held = true; mesh.visible = false; mesh.setMatrixAt(0, ZERO); mesh.setMatrixAt(1, ZERO);
    const g = mesh.geometry; if (!g.boundingBox) g.computeBoundingBox(); E.scene.add(mesh); M = { mesh, swim: g.getAttribute('aSwim'), nose: g.boundingBox.max.z, tail: -g.boundingBox.min.z, ph: 0 }; meshes.set(sp.id, M); return M;
  }
  const put = (M, slot, pos, quat, k, amp, dt, hz) => { M.mesh.setMatrixAt(slot, m.compose(pos, quat, one.setScalar(Math.max(1e-4, k)))); M.mesh.instanceMatrix.needsUpdate = true; M.mesh.visible = true; if (slot === 0) M.ph += dt * 6.283 * hz; const s = M.swim.array; s[slot * 2] = M.ph + slot * 2; s[slot * 2 + 1] = amp; M.swim.needsUpdate = true; };
  const hide = (sp, slot) => { const M = sp && meshes.get(sp.id); if (!M) return; M.mesh.setMatrixAt(slot, ZERO); M.mesh.instanceMatrix.needsUpdate = true; M.mesh.visible = (S.on && S.sp === sp) || (go.on && go.sp === sp); };
  const rigNow = () => { const P = E.player; return P.mode === 'helm' ? P.debug.helmAnim?.rig ?? null : P.debug.anim.rig; };
  const drawn = () => (S.len / S.sp.length) * (S.sp.show ?? 1) * S.scale;
  /** The one that is shown leaves: into the bag, or back into the sea. */
  function leave() {
    if (!S.on) return; if (go.on) { const g = go.sp; go.on = false; hide(g, 1); }
    S.on = false; card = 0;
    if (!(S.o && S.o.lie && S.after === 'bag')) {
      Object.assign(go, { on: true, sp: S.sp, len: S.len, t: 0, bag: S.after === 'bag', wet: false, scale: S.scale, water: E.player.mode === 'dive' || E.player.mode === 'swim' || !!(S.o && S.o.side) }); go.a.copy(mid); go.q.copy(q);
      const P = E.player.position; go.b.copy(S.sea); if (go.water) go.b.copy(mid); go.dir = Math.atan2(go.b.x - P.x, go.b.z - P.z); const M = meshOf(S.sp); M.swim.array[2] = M.swim.array[0];
    }
    hide(S.sp, 0); seen.id = '';
  }
  const api = {
    SHOW, seen, fx, get on() { return S.on; }, get left() { return S.on ? S.left : 0; }, get by() { return S.on && S.o ? S.o.by ?? '' : ''; }, get state() { return S; }, get going() { return go; }, get hold() { return hold; }, get arm() { return armW; },
    attach(o) { E = o; return api; },
    onEnd(fn) { ends.push(fn); },
    from(x, y, z, o = null) { if (E) { pre.on = true; pre.p.set(x, y, z); pre.o = o; } },
    fish(entry, secs = 2.8, after = 'bag') {
      if (!E || !entry) return false; const sp = speciesById(entry.speciesId); if (!sp || !(entry.length > 0)) return false;
      const key = sp.id + '|' + entry.length;
      if (S.on && S.key === key && !pre.on) { S.left = Math.max(S.left, secs); if (after === 'free') S.after = after; return true; }
      if (pre.on && pre.o && pre.o.own) { pre.on = false; leave(); return false; }
      leave(); S.on = true; S.sp = sp; S.id = sp.id; S.len = entry.length; S.key = key; S.t = 0; S.left = secs; S.after = after; S.o = pre.on ? pre.o : null; S.pick = -1; S.scale = 1;
      if (pre.on) S.from.copy(pre.p); else { E.player.hand.getWorldPosition(S.from); S.from.y -= 0.4; }
      S.sea.copy(S.from); if (S.o && S.o.back) { S.sea.x = S.o.back[0]; S.sea.z = S.o.back[1]; } pre.on = false; if (S.o && S.o.lie) { S.from.sub(E.boat.group.position).applyQuaternion(b4.copy(E.boat.group.quaternion).invert()); }
      if (S.o && S.o.side && E.boat) { S.from.sub(E.boat.group.position).applyQuaternion(b4.copy(E.boat.group.quaternion).invert()); }
      return true;
    },
    photo(secs) { card = secs; },
    done(secs = 0, after = null) { if (!S.on) return; if (after) S.after = after; if (secs > 0) S.left = secs; else { S.left = 0; finish(); } },
    clear() { S.on = go.on = false; for (const M of meshes.values()) M.mesh.visible = false; card = 0; seen.id = ''; },
    update,
  };
  const b4 = new THREE.Quaternion();
  function finish() { leave(); for (const f of ends) { try { f(); } catch (e) { console.error(e); } } }
  function update(dt, t) {
    if (!E) return; clock = t; pre.on = false; if (card > 0) card -= dt;
    const P = E.player, rig = rigNow(), wet = P.mode === 'dive' || P.mode === 'swim', busy = P.debug.st.transit && P.debug.st.transit.kind !== 'hop';
    if (S.on) { S.t += dt; S.left -= dt; if (S.left <= 0 || (busy && !S.o?.lie && !S.o?.side)) finish(); }
    if (rig !== rigWas) { rigWas = rig; armW = 0; }
    const inHand = S.on && rig && !(S.o && (S.o.lie || S.o.side)); armW = inHand ? Math.min(1, armW + dt / 0.22) : Math.max(0, armW - dt / 0.3);
    if (S.on) draw(dt, t, P, rig, wet);
    if (rig && armW > 0) pose(rig);
    if (S.on) hang(dt, t, P, rig, wet);
    if (go.on) away(dt, t, rig, P);
  }
  function pose(rig) {
    { rig.chest.updateWorldMatrix(true, false); const T = rig.chest.worldToLocal(a.copy(hold)), sq = c4.copy(rig.L.sh.quaternion), e0 = rig.L.el.rotation.x, k = ss(armW); armTo(rig, rig.L, T); d4.copy(rig.L.sh.quaternion); rig.L.sh.quaternion.copy(sq).slerp(d4, k); rig.L.el.rotation.x = lerp(e0, rig.L.el.rotation.x, k); rig.setGrip('L', Math.max(0.15, k)); }
  }
  const c4 = new THREE.Quaternion(), d4 = new THREE.Quaternion();
  const floorAt = (x, z, P) => (P.mode === 'helm' || P.mode === 'crew' ? (P.mode === 'crew' ? P.position.y : E.boat.position.y + 0.4) : P.mode === 'walk' ? Math.max(E.world.groundAt(x, z), Math.min(P.position.y - 0.02, 1e9) - 0.6) : E.world.groundAt(x, z));
  function draw(dt, t, P, rig, wet) {
    const cam = E.camera, M = meshOf(S.sp); camP.setFromMatrixPosition(cam.matrixWorld); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const L0 = S.len * (S.sp.show ?? 1);
    // too big to hold: on the deck where it lies, or alongside in the water, far enough off her side to be seen over the rail
    if (S.o && (S.o.lie || S.o.side)) {
      const B = E.boat.group; mid.copy(S.from); q.setFromEuler(qe.set(0, S.o.yaw ?? 0, S.o.roll ?? 1.5, 'YXZ'));
      if (S.o.side) { const s = Math.sign(S.from.x) || 1, cl = a.copy(camP).sub(B.position).applyQuaternion(b4.copy(B.quaternion).invert()); let x = S.from.x; for (let i = 0; i < 12; i++) { const rx = Math.abs(S.o.rail?.[0] ?? 1.4), ry = S.o.rail?.[1] ?? 1, cx = cl.x * s; if (cx >= rx) break; const u = (rx - cx) / Math.max(0.01, Math.abs(x) - cx), y = cl.y + (S.from.y - cl.y) * u; if (y > ry + 0.05) break; x += s * 0.35; } S.k = S.k ? lerp(S.k, x, damp(3, dt)) : S.from.x; mid.x = S.k; }
      else { S.k = 0; }
      mid.applyQuaternion(B.quaternion).add(B.position); q.premultiply(B.quaternion); if (S.o.side) mid.y = fx.surface(mid.x, mid.z, t) - 0.02;
      put(M, 0, mid, q, drawn(), S.o.lie ? 0.5 * Math.exp(-S.t) : 0.25, dt, 1); told(L0); return;
    }
    // his body, as the camera meets it
    if (rig) { rig.root.updateWorldMatrix(true, true); rig.head.getWorldPosition(body[0].p); rig.chest.getWorldPosition(body[1].p); rig.pelvis.getWorldPosition(body[2].p); rig.L.sh.getWorldPosition(sh); } else P.hand.getWorldPosition(sh);
    const yaw = P.mode === 'helm' ? E.boat.heading : P.facing, sy = Math.sin(yaw), cy = Math.cos(yaw);
    const farC = camP.distanceTo(sh), H = 2 * farC * Math.tan((cam.fov * Math.PI) / 360); S.scale = clamp((SHOW.least * H) / L0, 1, SHOW.most);
    const L = L0 * S.scale, fl = floorAt(sh.x, sh.z, P); let best = 1e9, bi = -1;
    if (S.t > SHOW.rise * 0 && (S.pick < 0 || (S.look = (S.look ?? 0) - dt) <= 0)) {   // (looked for a few times a second: he does not fidget)
      S.look = 0.12;
      for (let i = 0; i < DIRS.length; i++) for (let k = 0; k < 3; k++) {
        spot(i, k, sy, cy, L, fl, wet, a, tail2); b.copy(a).addScaledVector(tail2, L);
        const D = DIRS[i]; c.copy(a).addScaledVector(tail2, L / 2).sub(camP).normalize(); const end_ = Math.abs(c.dot(tail2)); let co = 1.2 * Math.max(0, 1 - Math.sqrt(1 - end_ * end_) - 0.12) + viewCost(cam, a, b, body, card > 0) + 0.22 * (1 - (D[0] * PREF[0] + D[1] * PREF[1] + D[2] * PREF[2])) + (k ? wet ? 0 : 0.03 : wet ? 0.1 : 0); const id = i * 3 + k; if (id === S.pick) co -= 0.12;
        if (co < best) { best = co; bi = id; }
      }
      S.pick = bi; S.cost = best;
    }
    spot((S.pick / 3) | 0, S.pick % 3, sy, cy, L, fl, wet, a, tail2); a.sub(sh);
    if (S.t <= dt || S.first !== S.key) { S.first = S.key; off.copy(a); tail.copy(tail2); } else { off.lerp(a, damp(7, dt)); off.setLength(clamp(off.length(), 0.3, SHOW.reach)); tail.lerp(tail2, damp(7, dt)); if (tail.lengthSq() < 0.01) tail.copy(tail2); tail.normalize(); }
    hold.copy(sh).add(off); hold.y += 0.008 * Math.sin(t * 9);
  }
  function hang(dt, t, P, rig, wet) {
    if (S.o && (S.o.lie || S.o.side)) return; const M = meshOf(S.sp), L0 = S.len * (S.sp.show ?? 1), yaw = P.facing, sy = Math.sin(yaw), cy = Math.cos(yaw);
    // it hangs by the jaw from the hand, a flank to the camera, giving a flap now and then that dies away
    const u = ss(S.t / SHOW.rise), M2 = M.nose * drawn(); nose.copy(hold); if (rig) { rig.handL.updateWorldMatrix(true, false); rig.handL.getWorldPosition(palm); nose.lerp(palm, ss(armW)); }
    const sw = (0.16 * Math.exp(-S.t * 1.1) + 0.02) * Math.sin(t * 11); c.copy(tail).negate(); a.copy(camP).sub(nose); a.addScaledVector(c, -a.dot(c)); if (a.lengthSq() < 1e-6) a.set(cy, 0, -sy); a.normalize(); b.crossVectors(c, a); d.copy(a).multiplyScalar(Math.cos(sw)).addScaledVector(b, Math.sin(sw)); b.crossVectors(c, d); q.setFromRotationMatrix(tm.makeBasis(d, b, c));
    mid.copy(nose).addScaledVector(c, -(M2 - 0.035)); if (u < 1) { mid.lerp(end.copy(S.from), 1 - u); mid.y += 1.2 * u * (1 - u) * (wet ? 0.15 : 0.5); }
    put(M, 0, mid, q, drawn(), wet ? 0.6 : 0.35 + 0.5 * Math.exp(-S.t), dt, 2 + 5 * Math.exp(-S.t * 1.5)); told(L0);
  }
  const tail2 = V(), f1 = V();
  /** Hold i with the tail hanging (k 0), or out to one side of the view or the other (1, 2): the jaw's place, and the way the tail lies. */
  function spot(i, k, sy, cy, L, fl, wet, at, tl) {
    const D = DIRS[i]; at.set(D[0] * cy + D[2] * sy, D[1], -D[0] * sy + D[2] * cy).multiplyScalar(SHOW.reach).add(sh);
    f1.copy(at).sub(camP); f1.y = 0; if (f1.lengthSq() < 1e-6) f1.set(sy, 0, cy); f1.normalize(); const s = k === 2 ? -1 : 1, h = at.y - fl - 0.03;
    if (wet) { if (k === 0) tl.set(0, -1, 0); else tl.set(-f1.z * s, -0.25, f1.x * s).normalize(); return; }
    const steep = Math.abs(at.y - camP.y) / Math.max(0.1, at.distanceTo(camP)), lean = Math.min(k ? lerp(0.85, 0.2, ss((steep - 0.35) / 0.45)) : 1, L > h ? Math.max(0.12, h) / L : 1), w = Math.sqrt(Math.max(0, 1 - lean * lean)); tl.set(-f1.z * s * w, -lean, f1.x * s * w).normalize();   // (longer than he can lift clear: its tail rests on the ground)
  }
  function told(L0) { qe.setFromQuaternion(q, 'YXZ'); seen.id = S.sp.id; seen.cm = L0 * 100; c.set(0, 0, 1).applyQuaternion(q).multiplyScalar(meshOf(S.sp).nose * (drawn() - drawn() / S.scale)); seen.x = mid.x + c.x; seen.y = mid.y + c.y; seen.z = mid.z + c.z; seen.yaw = qe.y; seen.pitch = -qe.x; seen.roll = qe.z; seen.held = !(S.o && (S.o.lie || S.o.side)); }
  function away(dt, t, rig, P) {
    go.t += dt; const M = meshOf(go.sp), k0 = (go.len / go.sp.length) * (go.sp.show ?? 1);
    if (go.bag) { const u = go.t / SHOW.bag; if (u >= 1 || !rig) { go.on = false; hide(go.sp, 1); return; } rig.pelvis.getWorldPosition(a); mid2.copy(go.a).lerp(a, ss(u)); put(M, 1, mid2, go.q, k0 * lerp(go.scale, 0.35, ss(u)), 0.2, dt, 1); return; }
    const air = go.water ? 0 : SHOW.air, u = go.t - air;
    if (u < 0) { const v = go.t / air, y1 = fx.surface(go.b.x, go.b.z, t) - 0.1; mid2.set(lerp(go.a.x, go.b.x, v), lerp(go.a.y, y1, v) + 1.1 * v * (1 - v), lerp(go.a.z, go.b.z, v)); e4.setFromEuler(qe.set(0.9 * v, go.dir, 0, 'YXZ')); f4.copy(go.q).slerp(e4, ss(v * 1.4)); put(M, 1, mid2, f4, k0 * lerp(go.scale, 1, v), 1.1, dt, 5); return; }
    if (!go.wet) { go.wet = true; if (!go.water) { fx.ring(go.b.x, go.b.z, 1.2 + go.len); fx.splash(go.b.x, go.b.z, go.len); } }
    // under again: a still moment, a kick of the tail, and away into the deep
    const g = Math.max(0, u - 0.15), run = 0.4 * u + 3.2 * g * g, x = go.b.x + Math.sin(go.dir) * run, z = go.b.z + Math.cos(go.dir) * run, y = Math.max((go.water ? go.b.y : fx.surface(x, z, t) - 0.3 - 0.12 * go.len) - 0.9 * g * g, E.world.groundAt(x, z) + 0.12);
    if (g > SHOW.swim || !fx.wet(x, z)) { go.on = false; hide(go.sp, 1); return; }
    e4.setFromEuler(qe.set(0.25 * Math.min(1, g * 2), go.dir + 0.35 * Math.sin(u * 9) * Math.exp(-u * 2), 0, 'YXZ')); if (go.water) { f4.copy(go.q).slerp(e4, ss(u / 0.4)); put(M, 1, mid2.set(x, y, z), f4, k0 * lerp(go.scale, 1, ss(u / 0.4)), 1.2, dt, 6); } else put(M, 1, mid2.set(x, y, z), e4, k0, 1.2, dt, 6);
  }
  const mid2 = V(), e4 = new THREE.Quaternion(), f4 = new THREE.Quaternion();
  onShift((dx, dz) => { for (const v of [go.a, go.b, S.sea, mid]) { v.x -= dx; v.z -= dz; } if (!(S.o && (S.o.lie || S.o.side))) { S.from.x -= dx; S.from.z -= dz; } }, 'catchshow');
  return api;
}
export const catchShow = createCatchShow();
