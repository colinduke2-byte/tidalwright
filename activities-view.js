// What activities.js shows: pots and buoys, finds on the sand, floating debris, the bird on the rail, falling coconuts and the
// beach fire. Everything is built from parts the game already has (town-kit's pot, shore.js's driftwood, shell, coconut and gull,
// islands-extra/camp.js's flame, sealife's species meshes), merged into few meshes and only shown near the camera.
// createActivityView({ scene, world, ocean, camera, boat }) -> the view object createActivities drives (see its calls below).
import * as THREE from 'three';
import * as S from './shore.js';
import * as Kit from './town-kit.js';
import { flameMesh, beachFireGeometry } from './islands-extra/camp.js';
import { speciesById, buildSpeciesMesh } from './sealife.js';
import { RIG } from './ship.js';
import { potPlace } from './pothaul.js';
import { SHARED } from './shared.js';
import { floatOn } from './boatride.js';
import { touch } from './watertouch.js';   // the line cutting the sea, the pot breaking it and running off
const LOG_FLOAT = { half: 1.5, beam: 0.35, sink: 0.12, share: 0.85, lag: 0.25 }, LOG_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);   // (its geometry lies along x)
const POT_FLOAT = { half: 0.25, beam: 0.25, sink: -0.05, share: 0.9, lag: 0.05, wind: 0.16 };
// Upload only the used part of an instance buffer (three r160 update ranges); nothing when none is used.
const upTo = (a, n) => { if (n > 0) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } };

const C = (h) => new THREE.Color(h);
const mat = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));

export const DRAW = { pot: 420 };   // m from the camera: further pots are hidden

export function createActivityView({ scene, world, ocean = null, camera = null, boat = null } = {}) {
  const root = new THREE.Group(); root.name = 'activities'; scene.add(root);
  const view = { root };
  const resets = [], updates = [];
  const _focus = new THREE.Vector3();

  // ---- 1. pots: the town's lobster pot on the bottom, a buoy on the surface, a line between them
  let potGeo = null, buoyGeo = null;
  const potGeoOf = () => {
    if (!potGeo) { const K = Kit.makeKit(() => 0); K.P.at(0, 0, 0); Kit.prop.pot(K.P, 2); potGeo = K.solid.geometry(); }
    return potGeo;
  };
  const buoyGeoOf = () => {
    if (!buoyGeo) {
      const b = new S.Builder(5);
      b.add(new THREE.SphereGeometry(0.2, 8, 6), mat(0, 0.02, 0, 0, 0, 0, 1, 0.9, 1), C('#e2452f'));
      b.add(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 4).translate(0, 0.55, 0), null, C('#cdb88a'));
      b.add(new THREE.BoxGeometry(0.3, 0.18, 0.02).translate(0.16, 0.8, 0), null, C('#f4ead8'), { double: true });
      buoyGeo = b.geometry();
    }
    return buoyGeo;
  };
  const pots = new Map();   // id -> { grp, pot, buoy, line, p }
  view.potAdded = (p) => {
    if (pots.has(p.id)) return;
    const pot = new THREE.Mesh(potGeoOf(), S.mats().solid2), buoy = new THREE.Mesh(buoyGeoOf(), S.mats().solid2);
    pot.name = 'activity-pot'; buoy.name = 'activity-buoy'; pot.castShadow = false; buoy.castShadow = false;
    pot.position.set(p.x, world.groundAt(p.x, p.z) + 0.02, p.z); pot.rotation.y = (p.id * 2.399) % 6.283;
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(6, 3));
    const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xcdb88a })); line.frustumCulled = false;
    root.add(pot, buoy, line); pots.set(p.id, { pot, buoy, line, p });
  };
  const spent = [], place = { x: 0, y: 0, z: 0 };   // spent: a pot just hauled stands on deck a moment before it is stowed
  view.potHeld = (id, h, at) => { const e = pots.get(id); if (!e) return; e.h = h; e.at = at; if (!h) { e.pot.position.set(e.p.x, world.groundAt(e.p.x, e.p.z) + 0.02, e.p.z); e.pot.rotation.z = 0; } };
  view.potDone = (id) => { const e = pots.get(id); if (!e || !boat) return; e.keep = true; e.pot.userData.at = boat.group.worldToLocal(e.pot.position.clone()); };
  view.potCast = (id) => { const e = pots.get(id); if (e) e.sink = -1; };   // just put over the side: it goes in with a plunge and sinks, bubbling
  view.potPlace = (id) => { const e = pots.get(id); return e ? e.pot.position : null; };
  view.potRemoved = (id) => {
    const e = pots.get(id); if (!e) return; root.remove(e.pot, e.buoy, e.line); if (e.keep) { spent.push(e.pot); root.add(e.pot); e.pot.userData.t = 1.6; } e.line.geometry.dispose(); e.line.material.dispose(); pots.delete(id);
  };


  // ---- 2. finds on the beach: the wrack line's driftwood, shells and a few lumps, one instanced mesh each, only those near you
  const FINDS_MAX = 64;
  const lump = () => { const g = new THREE.IcosahedronGeometry(0.5, 0); const n = g.attributes.position.count, col = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g; };
  const LOOK = { wood: ['driftwood', '#b8a68e'], shell: ['shell', '#f4e4d0'], glass: ['lump', '#7fbf9a'], cork: ['lump', '#c9a46a'], metal: ['lump', '#8a7a52'], bone: ['lump', '#e8e2cc'], plant: ['lump', '#8a6a3a'], stone: ['lump', '#aeb0a8'], clay: ['lump', '#b4705a'] };
  const SCALE = { driftwood: 0.7, shell: 1.0, lump: 0.16 };
  const findMeshes = {};
  const findMesh = (kind) => {
    if (findMeshes[kind]) return findMeshes[kind];
    const geo = kind === 'lump' ? lump() : S.libGeo(kind).geo, im = new THREE.InstancedMesh(geo, S.mats().solid2, FINDS_MAX);
    im.name = 'activity-finds-' + kind; im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; root.add(im); return (findMeshes[kind] = im);
  };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  view.setFinds = (list) => {
    const counts = { driftwood: 0, shell: 0, lump: 0 };
    for (const f of list) {
      const look = LOOK[f.look] || LOOK.stone, kind = look[0], im = findMesh(kind), i = counts[kind]++; if (i >= FINDS_MAX) { counts[kind]--; continue; }
      const y = world.groundAt(f.x, f.z), sc = SCALE[kind] * (kind === 'lump' ? (0.7 + (f.i % 4) * 0.12) : 0.8 + (f.i % 3) * 0.15);
      _e.set(0, f.ry || 0, 0); _q.setFromEuler(_e); _p.set(f.x, y + (kind === 'lump' ? 0.05 : 0.0), f.z); _s.set(sc, kind === 'lump' ? sc * 0.6 : sc, sc * (kind === 'lump' ? 1.3 : 1));
      _m.compose(_p, _q, _s); im.setMatrixAt(i, _m); im.setColorAt(i, _c.set(kind === 'lump' ? look[1] : '#ffffff'));
    }
    for (const k of Object.keys(counts)) { const im = findMesh(k); im.count = counts[k]; im.visible = counts[k] > 0; upTo(im.instanceMatrix, counts[k]); if (im.instanceColor) upTo(im.instanceColor, counts[k]); }
  };

  // ---- 3. floating logs: a log, a mat of weed and what lives under them (pilotfish, mahi-mahi, a turtle; sealife's own meshes)
  let logGeo = null, weedGeo = null;
  const logGeoOf = () => {
    if (!logGeo) {
      const b = new S.Builder(11), bark = C('#7d6244'), bark2 = C('#6a5238'), pale = C('#c9b08a');
      b.add(new THREE.CylinderGeometry(0.2, 0.23, 3.2, 7).rotateZ(Math.PI / 2), null, (p) => (Math.sin(p.x * 5) > 0.6 ? bark2 : bark), { jitter: 0.12 });
      b.add(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 7).rotateZ(Math.PI / 2).translate(1.62, 0, 0), null, pale);
      b.add(new THREE.CylinderGeometry(0.06, 0.09, 0.9, 5).rotateZ(1.0).translate(-0.7, 0.35, 0.08), null, bark2);
      b.add(new THREE.CylinderGeometry(0.04, 0.07, 0.6, 5).rotateZ(-0.9).translate(0.5, 0.28, -0.05), null, bark2);
      logGeo = b.geometry();
    }
    return logGeo;
  };
  const weedGeoOf = () => {
    if (!weedGeo) {
      const b = new S.Builder(12), w1 = C('#6f6a2c'), w2 = C('#8a8236'), w3 = C('#566b2a');
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.3 + (i % 4) * 0.28; b.add(new THREE.SphereGeometry(0.34, 6, 4), mat(Math.cos(a) * r - 1.0, -0.04, Math.sin(a) * r, 0, a, 0, 1.4, 0.22, 1), [w1, w2, w3][i % 3], { jitter: 0.2 }); }
      weedGeo = b.geometry();
    }
    return weedGeo;
  };
  const DEB_MAX = 4, DEB_FISH = { small: ['pilotfish', 6], mahi: ['mahi', 3], turtle: ['turtle', 1] };
  const debris = []; for (let i = 0; i < DEB_MAX; i++) { const log = new THREE.Mesh(logGeoOf(), S.mats().solid2), weed = new THREE.Mesh(weedGeoOf(), S.mats().solid2); log.name = 'activity-log'; weed.name = 'activity-weed'; log.castShadow = false; log.visible = weed.visible = false; log.add(weed); root.add(log); debris.push(log); }
  const herds = {};   // kind -> { mesh, n, swim, sp }
  const herdOf = (kind) => {
    if (herds[kind]) return herds[kind];
    const [id, per] = DEB_FISH[kind], sp = speciesById(id); if (!sp) return (herds[kind] = null);
    const mesh = buildSpeciesMesh(sp, per * DEB_MAX); mesh.name = 'activity-under-' + id; mesh.castShadow = false;
    const m = mesh.instanceMatrix.array; for (let i = 0; i < per * DEB_MAX; i++) { m.fill(0, i * 16, i * 16 + 16); m[i * 16 + 15] = 1; m[i * 16 + 13] = -9999; }
    root.add(mesh); return (herds[kind] = { mesh, per, swim: mesh.geometry.getAttribute('aSwim'), sp, free: [] });
  };
  let deb = [], lastDeb = 0, herdWas = true;
  view.setDebris = (list) => { deb = list; lastDeb = 0; };
  const hideSlot = (a, i) => { a.fill(0, i * 16, i * 16 + 16); a[i * 16 + 15] = 1; a[i * 16 + 13] = -9999; };
  const drawDebris = (dt, t, focus) => {
    for (const k of Object.keys(herds)) { const H = herds[k]; if (H) for (let i = 0; i < DEB_MAX * H.per; i++) hideSlot(H.mesh.instanceMatrix.array, i); }
    let n = 0;
    for (const d of deb) {
      if (n >= DEB_MAX) break; const m = debris[n], dist = Math.hypot(d.x - focus.x, d.z - focus.z); if (dist > 320) continue;
      const hy = ocean ? ocean.feelAt || ocean.heightAt : null, y0 = hy ? hy(d.x, d.z, t) : 0, ca = Math.cos(d.ry), sa = Math.sin(d.ry);
      m.visible = m.children[0].visible = true; m.position.set(d.x, 0, d.z); floatOn(m, ocean, t, d.x, d.z, d.ry + Math.PI / 2, LOG_FLOAT); m.quaternion.multiply(LOG_TURN); m.scale.setScalar(0.4 + 0.6 * d.fade);
      const H = herdOf(d.kind);
      if (H) {
        const a = H.mesh.instanceMatrix.array, sw = H.swim.array, rate = H.sp.swim ? H.sp.swim.freq : 1, slot = (H.used = (H.used | 0));
        for (let k = 0; k < H.per; k++) {
          const i = n * H.per + k; let x, y, z, yaw;
          if (d.kind === 'turtle') { x = d.x + 2.1 * ca - 0.7 * sa; z = d.z - 2.1 * sa - 0.7 * ca; y = y0 - 0.22; yaw = d.ry + 2.2 + Math.sin(t * 0.3) * 0.2; }
          else { const R = 1.3 + (k % 3) * 0.55, w = (d.kind === 'mahi' ? 0.55 : 0.8) * (k % 2 ? -1 : 1), th = t * w + k * 2.1 + d.ry; x = d.x + Math.sin(th) * R; z = d.z + Math.cos(th) * R; y = y0 - 0.9 - (k % 3) * 0.5; yaw = th + (w > 0 ? Math.PI / 2 : -Math.PI / 2); }
          _e.set(0, yaw, 0); _q.setFromEuler(_e); _p.set(x, y, z); _s.setScalar(d.fade); _m.compose(_p, _q, _s); _m.toArray(a, i * 16);
          sw[i * 2] = (t * rate * 6.283 + k * 1.7) % 6283.18; sw[i * 2 + 1] = d.kind === 'turtle' ? 0.5 : 1;
        }
      }
      n++;
    }
    for (let i = n; i < DEB_MAX; i++) debris[i].visible = debris[i].children[0].visible = false;
    if (n > 0 || herdWas) for (const k of Object.keys(herds)) { const H = herds[k]; if (H) { H.mesh.instanceMatrix.needsUpdate = true; H.swim.needsUpdate = true; } }   // all hidden twice running: the GPU copy is already that
    herdWas = n > 0;
  };
  updates.push(drawDebris);

  // ---- 5. the tired seabird on the rail: the island gull of shore.js flies in and out (raised wings, 0.4 of its size: about half a
  // metre nose to tail), and a folded one stands on the rail. A child of the boat so it rides with her. The rail comes from the
  // boat's deck data (ship.js railTable: boat.deck.rail, or the sloop's), so its feet are on the top wire or the cap rail of every hull.
  const FLY = 0.4, PERCH = 0.76;   // flying: the gull of shore.js at 0.4; perched: foldedGull below (0.62 m with bill and tail) at 0.76, so 0.47 m, a herring gull
  let birdMesh = null, perchMesh = null;
  const foldedGull = () => {   // a perched gull standing on its feet at y = 0, bill to +z, wings folded along the body
    const b = new S.Builder(62), w = C('#f4f4f0'), g = C('#9aa4ac'), k = C('#2c2c2c'), y = C('#f2b33d'), f = C('#d98a6a');
    b.add(new THREE.IcosahedronGeometry(1, 1), mat(0, 0.145, -0.01, 0.12, 0, 0, 0.08, 0.075, 0.21), w);
    b.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.215, 0.14, 0, 0, 0, 0.05, 0.055, 0.07), w);
    b.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.255, 0.185, 0, 0, 0, 0.04, 0.04, 0.05), w);
    b.add(new THREE.ConeGeometry(0.013, 0.07, 4).rotateX(Math.PI / 2), mat(0, 0.25, 0.25), y);
    const tri = (a, bb, c, col) => b.add(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...bb), new THREE.Vector3(...c)]), null, col, { double: true });
    tri([-0.05, 0.15, -0.18], [0.05, 0.15, -0.18], [0, 0.14, -0.31], w);   // tail
    for (const sd of [-1, 1]) {
      tri([sd * 0.075, 0.2, 0.1], [sd * 0.088, 0.13, 0.04], [sd * 0.07, 0.17, -0.2], g);   // folded wing along the flank
      tri([sd * 0.088, 0.13, 0.04], [sd * 0.07, 0.12, -0.2], [sd * 0.07, 0.17, -0.2], g);
      tri([sd * 0.07, 0.17, -0.18], [sd * 0.08, 0.13, -0.2], [sd * 0.035, 0.15, -0.34], k);   // black wing tips crossing over the tail
      b.add(new THREE.CylinderGeometry(0.007, 0.007, 0.11, 4).translate(0, 0.055, 0), mat(sd * 0.032, 0, 0.0), f);   // legs
      b.add(new THREE.BoxGeometry(0.03, 0.006, 0.05).translate(0, 0.003, 0.015), mat(sd * 0.032, 0, 0.0), f);   // feet
    }
    return b.geometry();
  };
  const railRows = () => (boat && boat.deck && boat.deck.rail) || RIG[0].deck.rail;   // boat.deck is null for the sloop
  /** Where a gull's feet stand on the rail at side (+1 port, -1 starboard) and z, boat space, written to out. */
  const perchOf = (side, z, out) => {
    const R = railRows(); let i = 0; z = Math.max(R[0][0], Math.min(R[R.length - 1][0], z));
    while (i < R.length - 2 && z > R[i + 1][0]) i++;
    const u = Math.max(0, Math.min(1, (z - R[i][0]) / (R[i + 1][0] - R[i][0] || 1)));
    return out.set(side * (R[i][1] + (R[i + 1][1] - R[i][1]) * u), R[i][2] + (R[i + 1][2] - R[i][2]) * u, z);
  };
  view.perchLocal = (side, z) => perchOf(side, z, new THREE.Vector3());
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  view.setBird = (bd) => {
    if (!boat) return;
    if (!birdMesh) {
      birdMesh = new THREE.Mesh(S.libGeo('gull').geo, S.mats().flap); birdMesh.name = 'activity-bird-flying'; birdMesh.frustumCulled = false; birdMesh.castShadow = false;
      perchMesh = new THREE.Mesh(foldedGull(), S.mats().solid2); perchMesh.name = 'activity-bird'; perchMesh.frustumCulled = false; perchMesh.castShadow = false;
      boat.group.add(birdMesh, perchMesh);
    }
    birdMesh.visible = perchMesh.visible = false; if (!bd.on) return;
    perchOf(bd.side, bd.z, _a);
    const ease = (u) => u * u * (3 - 2 * u), perch = bd.ph === 'perch';
    if (perch) {
      perchMesh.visible = true; perchMesh.position.copy(_a); perchMesh.position.y += Math.sin(bd.t * 1.6) * 0.002;
      perchMesh.rotation.set(0, (bd.side > 0 ? 0.35 : -0.35) + Math.sin(bd.t * 0.35) * 0.5 * (Math.sin(bd.t * 0.11) > 0.5 ? 1 : 0), 0); perchMesh.scale.setScalar(PERCH);
      return;
    }
    birdMesh.visible = true; birdMesh.scale.setScalar(FLY);
    if (bd.ph === 'arrive') { const u = ease(Math.min(1, bd.t / 2.6)); _b.set(_a.x + bd.side * 13, _a.y + 3.2, _a.z - 7); birdMesh.position.lerpVectors(_b, _a, u); birdMesh.position.y += Math.sin(u * 9) * 0.1 * (1 - u) + 0.05 * u; birdMesh.rotation.set(0.25 * (1 - u), (bd.side > 0 ? 1.1 : -1.1) * (1 - u) + (bd.side > 0 ? 0.35 : -0.35) * u, 0); }
    else { const u = ease(Math.min(1, bd.t / 3)); _b.set(_a.x + bd.side * 10, _a.y + 6, _a.z + 16); birdMesh.position.lerpVectors(_a, _b, u); birdMesh.position.y += 0.05 * (1 - u); birdMesh.rotation.set(-0.3 * u, bd.side > 0 ? 0.35 : -0.35, 0); }
  };

  // ---- 6. coconuts falling from a shaken palm (shore.js's coconut, one instanced mesh, a short fall)
  const NUTS = 8, nutGeo = S.libGeo('coconut').geo, nuts = new THREE.InstancedMesh(nutGeo, S.mats().solid2, NUTS); nuts.name = 'activity-nuts'; nuts.frustumCulled = false; nuts.count = 0; root.add(nuts);
  const fall = []; let nutsHid = false;   // { x, z, y0, y1, t, k }
  view.dropFruit = (x, groundY, z, n) => { for (let k = 0; k < n && fall.length < NUTS; k++) fall.push({ x: x + (k - (n - 1) / 2) * 0.5 + 0.25, z: z + 0.4 * (k % 2) - 0.2, y0: groundY + 5.8 + k * 0.3, y1: groundY + 0.06, t: -k * 0.12 }); };
  const drawNuts = (dt) => {
    for (let i = fall.length - 1; i >= 0; i--) { const f = fall[i]; f.t += dt; if (f.t > 0.9) fall.splice(i, 1); }
    nuts.count = fall.length;
    // empty: not drawn. Only the hide done here is undone here (coophome.js may have hidden the nuts for good).
    if (!fall.length) { if (nuts.visible) { nuts.visible = false; nutsHid = true; } } else if (nutsHid) { nuts.visible = true; nutsHid = false; }
    fall.forEach((f, i) => { const u = Math.max(0, Math.min(1, f.t / 0.75)), y = f.y1 + (f.y0 - f.y1) * (1 - u * u) + (f.t > 0.75 ? Math.abs(Math.sin((f.t - 0.75) * 20)) * 0.12 : 0); _p.set(f.x, y, f.z); _q.identity(); _s.setScalar(1.1); _m.compose(_p, _q, _s); nuts.setMatrixAt(i, _m); });
    upTo(nuts.instanceMatrix, fall.length);
  };
  updates.push(drawNuts);

  // ---- 7. a beach fire: stones, logs, the flame from camp.js and a glow disc on the sand, and a warm flickering pool of light on everything near it
  // (one of the shared lamp slots, SHARED.lampPos: no real light source, which would change every shader; no extra draw call)
  let fireGroup = null, fireGeo = null, glow = null;
  // The camp fire's slot (3, sky.js SLOT.fire) is the free one by a beach: while this fire burns and is the nearer to the camera it
  // takes the slot (SHARED.lampHold keeps sky.js from rewriting it); otherwise sky.js has it back. Gone when the fire goes out.
  const FIRE_SLOT = 3, FIRE_REACH = 7, FIRE_COL = new THREE.Color('#ff8a3a');
  const fireLamp = (on, t = 0) => {
    const P = SHARED.lampPos.vec[FIRE_SLOT], Cc = SHARED.lampCol.vec[FIRE_SLOT], hold = SHARED.lampHold || (SHARED.lampHold = []);
    if (on && fireGroup) {
      const c = camera ? camera.position : null, hf = world.fire, g = fireGroup.position;
      if (!c || !hf || (g.x - c.x) ** 2 + (g.z - c.z) ** 2 <= (hf.x - c.x) ** 2 + (hf.z - c.z) ** 2) {
        const night = SHARED.lamp.value, ff = 0.8 + 0.12 * Math.sin(t * 13) + 0.08 * Math.sin(t * 7.3 + 1) + 0.04 * Math.sin(t * 31 + 2);
        hold[FIRE_SLOT] = true; P.set(g.x, g.y + 0.7, g.z, FIRE_REACH); Cc.set(FIRE_COL.r * 1.6 * night * ff, FIRE_COL.g * 1.6 * night * ff, FIRE_COL.b * 1.6 * night * ff);
        return;
      }
    }
    if (hold[FIRE_SLOT]) { hold[FIRE_SLOT] = false; P.w = 0; Cc.set(0, 0, 0); }
  };
  view.setFire = (f) => {
    if (!f) { if (fireGroup) fireGroup.visible = false; fireLamp(false); return; }
    if (!fireGroup) {
      fireGeo = beachFireGeometry(); const m = new THREE.Mesh(fireGeo, S.mats().solid2); m.name = 'activity-fire'; m.castShadow = false;
      const fl = flameMesh(); fl.name = 'activity-flame';
      glow = new THREE.Mesh(new THREE.CircleGeometry(3.4, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); glow.position.y = 0.06; glow.name = 'activity-glow'; glow.renderOrder = 1;
      fireGroup = new THREE.Group(); fireGroup.name = 'activity-campfire'; fl.position.y = 0.1; fireGroup.add(m, fl, glow); root.add(fireGroup);
    }
    fireGroup.position.set(f.x, world.groundAt(f.x, f.z), f.z); fireGroup.visible = true;
  };
  updates.push((dt, t) => { if (fireGroup && fireGroup.visible) { const fl = fireGroup.children[1]; fl.scale.set(0.9 + 0.1 * Math.sin(t * 9), 0.9 + 0.2 * Math.sin(t * 13 + 1) * Math.sin(t * 5), 0.9 + 0.1 * Math.sin(t * 11)); glow.material.opacity = 0.16 + 0.05 * Math.sin(t * 7); fireLamp(true, t); } });

  view.reset = () => { for (const id of [...pots.keys()]) view.potRemoved(id); view.setFinds([]); deb = []; fall.length = 0; if (fireGroup) fireGroup.visible = false; fireLamp(false); if (birdMesh) birdMesh.visible = perchMesh.visible = false; for (const f of resets) f(); };
  view.railRows = () => (boat && boat.deck && boat.deck.rail) || RIG[0].deck.rail;
  view.addReset = (f) => resets.push(f);
  view.addUpdate = (f) => updates.push(f);
  view.THREE = THREE; view.S = S; view.Kit = Kit;

  /** What a pot coming up does to the sea: its line cuts it, it boils up under the surface, breaks it, and hangs there running off. */
  function potWater(e, A, sea, dt) {
    const q = e.pot.position, u = e.h.u, up = Math.max(0, u - (e.lu ?? u)) / Math.max(dt, 1e-3); e.lu = u;
    if (q.y + 0.3 < sea) { const k = Math.min(1, Math.max(0, (A.rail.y - sea) / Math.max(0.2, A.rail.y - q.y - 0.3))); touch.line(e.cut || (e.cut = {}), A.rail.x + (q.x - A.rail.x) * k, A.rail.z + (q.z - A.rail.z) * k, A.rail.x, A.rail.y, A.rail.z, Math.min(1, 0.3 + up * 5), dt); }
    else if (e.cut) e.cut.on = false;
    const dep = sea - q.y - 0.4;
    if (dep > 0 && dep < 1.6) { e.boil = (e.boil || 0) + dt * (1.6 - dep) * (1 + 14 * up); for (; e.boil > 1; e.boil--) { touch.foam(1, q.x, q.z, 0.3, 0.12 + 0.12 * (1.6 - dep), 1.5, 0.5); touch.bubbles(2, q.x, q.y + 0.35, q.z, 0.25); } }
    if (dep <= 0 && !e.out) { e.out = true; e.wet = 1; touch.foam(4, q.x, q.z, 0.35, 0.28, 2.6, 0.65); touch.drops(14, q.x, sea, q.z, 0.3, 1.3, 0.5, 0.014); touch.ring(q.x, q.z, 1.5, 1.8, 0.9); } else if (dep > 0.2) e.out = false;
    if (e.wet > 0 && dep <= 0) { e.wet = Math.max(0, e.wet - dt / 5); touch.stream(e, q.x, q.y - 0.02, q.z, 1, 0, 0.55, e.wet, dt); }
  }

  view.update = (dt, t, focus, info) => {
    _focus.set(focus.x, focus.y ?? 0, focus.z);
    for (const e of pots.values()) {
      const p = e.p, d = Math.hypot(p.x - focus.x, p.z - focus.z), vis = d < DRAW.pot;
      e.pot.visible = e.buoy.visible = e.line.visible = vis; if (!vis) continue;
      if (e.h) {   // on its way up: the line runs over the rail to the hands, the buoy is already aboard
        const A = e.at, sea = ocean ? ocean.heightAt(A.rail.x + A.side.x * 0.55, A.rail.z + A.side.z * 0.55, t) : 0;
        place.y = world.groundAt(p.x, p.z) + 0.02; place.x = p.x; place.z = p.z; potPlace(e.h, place, A.rail, A.side, A.deck, sea, e.pot.position);
        e.pot.rotation.z = 0.12 * Math.sin(t * 2.3) * Math.min(1, e.h.u * 4) * (1 - e.h.u); e.buoy.position.set(A.deck.x, A.deck.y + 0.15, A.deck.z); e.buoy.rotation.set(0, 0, 1.4); e.buoy.visible = e.h.u < 0.9;
        const a = e.line.geometry.attributes.position; a.setXYZ(0, A.rail.x, A.rail.y + 0.05, A.rail.z); a.setXYZ(1, e.pot.position.x, e.pot.position.y + 0.3, e.pot.position.z); a.needsUpdate = true;
        potWater(e, A, sea, dt);
        continue;
      }
      if (e.sink !== undefined) {
        const s = ocean ? ocean.heightAt(p.x, p.z, t) : 0, y0 = world.groundAt(p.x, p.z) + 0.02;
        if (e.sink < 0) { e.sink = 0; touch.entry(p.x, p.z, 3.2, 0.25); }
        e.sink += dt; const y = s - 0.2 - 1.6 * e.sink, air = Math.max(0, 1 - e.sink / 5); if (air > 0 && y < s - 0.3) { e.air = (e.air || 0) + dt * 5 * air; for (; e.air > 1; e.air--) touch.bubbles(2, p.x, y + 0.4, p.z, 0.25); if (e.sink < 2.4 && Math.random() < dt * 3 * air) touch.foam(1, p.x, p.z, 0.25, 0.14, 1.6, 0.5); }
        e.pot.position.y = Math.max(y0, y); if (y <= y0) { e.sink = undefined; touch.silt(6, p.x, y0, p.z, 0.4, 0.6); }
      }
      if (d < 40) touch.cut(e.lap || (e.lap = {}), p.x, p.z, dt, 0.06);   // the sea laps at its buoy
      const ready = info && info.ready(p); e.buoy.position.set(p.x, 0, p.z); floatOn(e.buoy, ocean, t, p.x, p.z, p.id, POT_FLOAT); const by = e.buoy.position.y;   // a light buoy: flat on the water, leaning downwind
      e.buoy.scale.setScalar(ready ? 1.12 : 1);
      const a = e.line.geometry.attributes.position; a.setXYZ(0, p.x, by, p.z); a.setXYZ(1, p.x, e.pot.position.y + 0.3, p.z); a.needsUpdate = true;
    }
    for (let i = spent.length - 1; i >= 0; i--) { const m = spent[i]; if ((m.userData.t -= dt) <= 0) { root.remove(m); spent.splice(i, 1); } else boat.group.localToWorld(m.position.copy(m.userData.at)); }
    for (const f of updates) f(dt, t, focus, info);
  };
  return view;
}
