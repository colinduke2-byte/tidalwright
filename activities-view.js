// What activities.js shows: pots and buoys, finds on the sand, floating debris, the bird on the rail, falling coconuts and the
// beach fire. Everything is built from parts the game already has (town-kit's pot, shore.js's driftwood, shell, coconut and gull,
// islands-extra/camp.js's flame, sealife's species meshes), merged into few meshes and only shown near the camera.
// createActivityView({ scene, world, ocean, camera, boat }) -> the view object createActivities drives (see its calls below).
import * as THREE from 'three';
import * as S from './shore.js';
import * as Kit from './town-kit.js';
import { flameMesh, beachFireGeometry } from './islands-extra/camp.js';
import { speciesById, buildSpeciesMesh } from './sealife.js';
import { deckY, constrain } from './crew.js';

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
  view.potRemoved = (id) => {
    const e = pots.get(id); if (!e) return; root.remove(e.pot, e.buoy, e.line); e.line.geometry.dispose(); e.line.material.dispose(); pots.delete(id);
  };


  // ---- 2. finds on the beach: the wrack line's driftwood, shells and a few lumps, one instanced mesh each, only those near you
  const FINDS_MAX = 64;
  const lump = () => { const g = new THREE.IcosahedronGeometry(0.5, 0).toNonIndexed(); const n = g.attributes.position.count, col = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g; };
  const LOOK = { wood: ['driftwood', '#b8a68e'], shell: ['shell', '#f4e4d0'], glass: ['lump', '#7fbf9a'], cork: ['lump', '#c9a46a'], metal: ['lump', '#8a7a52'], bone: ['lump', '#e8e2cc'], plant: ['lump', '#8a6a3a'], stone: ['lump', '#aeb0a8'], clay: ['lump', '#b4705a'] };
  const SCALE = { driftwood: 0.7, shell: 1.0, lump: 0.16 };
  const findMeshes = {};
  const findMesh = (kind) => {
    if (findMeshes[kind]) return findMeshes[kind];
    const geo = kind === 'lump' ? lump() : S.libGeo(kind).geo, im = new THREE.InstancedMesh(geo, S.mats().solid2, FINDS_MAX);
    im.name = 'activity-finds-' + kind; im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; root.add(im); return (findMeshes[kind] = im);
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
    for (const k of Object.keys(counts)) { const im = findMesh(k); im.count = counts[k]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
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
  let deb = [], lastDeb = 0;
  view.setDebris = (list) => { deb = list; lastDeb = 0; };
  const hideSlot = (a, i) => { a.fill(0, i * 16, i * 16 + 16); a[i * 16 + 15] = 1; a[i * 16 + 13] = -9999; };
  const drawDebris = (dt, t, focus) => {
    for (const k of Object.keys(herds)) { const H = herds[k]; if (H) for (let i = 0; i < DEB_MAX * H.per; i++) hideSlot(H.mesh.instanceMatrix.array, i); }
    let n = 0;
    for (const d of deb) {
      if (n >= DEB_MAX) break; const m = debris[n], dist = Math.hypot(d.x - focus.x, d.z - focus.z); if (dist > 320) continue;
      const hy = ocean ? ocean.heightAt : null, y0 = hy ? hy(d.x, d.z, t) : 0, ca = Math.cos(d.ry), sa = Math.sin(d.ry), y1 = hy ? hy(d.x + ca * 1.6, d.z - sa * 1.6, t) : 0, y2 = hy ? hy(d.x - ca * 1.6, d.z + sa * 1.6, t) : 0;
      m.visible = m.children[0].visible = true; m.position.set(d.x, y0 - 0.12 + Math.sin(t * 0.8 + d.ry) * 0.03, d.z); m.rotation.set(0, d.ry, Math.atan2(y1 - y2, 3.2) * 0.9, 'YXZ'); m.scale.setScalar(0.4 + 0.6 * d.fade);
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
    for (const k of Object.keys(herds)) { const H = herds[k]; if (H) { H.mesh.instanceMatrix.needsUpdate = true; H.swim.needsUpdate = true; } }
  };
  updates.push(drawDebris);

  // ---- 5. the tired seabird on the rail: sealife-free, the island gull of shore.js, a child of the boat so it rides with her
  let birdMesh = null;
  const perchOf = (side, z, out) => { const p = constrain({ x: side * 9, z }); out.set(p.x + side * 0.02, deckY(z) + 0.52, p.z); return out; };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  view.setBird = (bd) => {
    if (!boat) return;
    if (!birdMesh) { birdMesh = new THREE.Mesh(S.libGeo('gull').geo, S.mats().flap); birdMesh.name = 'activity-bird'; birdMesh.frustumCulled = false; birdMesh.castShadow = false; boat.group.add(birdMesh); }
    birdMesh.visible = !!bd.on; if (!bd.on) return;
    perchOf(bd.side, bd.z, _a);
    const ease = (u) => u * u * (3 - 2 * u);
    if (bd.ph === 'arrive') { const u = ease(Math.min(1, bd.t / 2.6)); _b.set(_a.x + bd.side * 13, _a.y + 3.2, _a.z - 7); birdMesh.position.lerpVectors(_b, _a, u); birdMesh.position.y += Math.sin(u * 9) * 0.1 * (1 - u); birdMesh.rotation.set(0.25 * (1 - u), bd.side > 0 ? 1.1 * (1 - u) : -1.1 * (1 - u) + 0, 0); birdMesh.scale.set(1 - 0.55 * u, 1, 1); }
    else if (bd.ph === 'perch') { birdMesh.position.copy(_a); birdMesh.position.y += Math.sin(bd.t * 1.6) * 0.004; birdMesh.rotation.set(0, Math.sin(bd.t * 0.35) * 0.5 * (Math.sin(bd.t * 0.11) > 0.5 ? 1 : 0), 0); birdMesh.scale.set(0.45, 1, 1); }
    else { const u = ease(Math.min(1, bd.t / 3)); _b.set(_a.x + bd.side * 10, _a.y + 6, _a.z + 16); birdMesh.position.lerpVectors(_a, _b, u); birdMesh.rotation.set(-0.3 * u, 0, 0); birdMesh.scale.set(0.45 + 0.55 * Math.min(1, u * 3), 1, 1); }
  };

  // ---- 6. coconuts falling from a shaken palm (shore.js's coconut, one instanced mesh, a short fall)
  const NUTS = 8, nutGeo = S.libGeo('coconut').geo, nuts = new THREE.InstancedMesh(nutGeo, S.mats().solid2, NUTS); nuts.name = 'activity-nuts'; nuts.frustumCulled = false; nuts.count = 0; root.add(nuts);
  const fall = [];   // { x, z, y0, y1, t, k }
  view.dropFruit = (x, groundY, z, n) => { for (let k = 0; k < n && fall.length < NUTS; k++) fall.push({ x: x + (k - (n - 1) / 2) * 0.5 + 0.25, z: z + 0.4 * (k % 2) - 0.2, y0: groundY + 5.8 + k * 0.3, y1: groundY + 0.06, t: -k * 0.12 }); };
  const drawNuts = (dt) => {
    for (let i = fall.length - 1; i >= 0; i--) { const f = fall[i]; f.t += dt; if (f.t > 0.9) fall.splice(i, 1); }
    nuts.count = fall.length;
    fall.forEach((f, i) => { const u = Math.max(0, Math.min(1, f.t / 0.75)), y = f.y1 + (f.y0 - f.y1) * (1 - u * u) + (f.t > 0.75 ? Math.abs(Math.sin((f.t - 0.75) * 20)) * 0.12 : 0); _p.set(f.x, y, f.z); _q.identity(); _s.setScalar(1.1); _m.compose(_p, _q, _s); nuts.setMatrixAt(i, _m); });
    nuts.instanceMatrix.needsUpdate = true;
  };
  updates.push(drawNuts);

  // ---- 7. a beach fire: stones, logs, the flame from camp.js and a glow on the sand (no light source: it would change every shader)
  let fireGroup = null, fireGeo = null, glow = null;
  view.setFire = (f) => {
    if (!f) { if (fireGroup) fireGroup.visible = false; return; }
    if (!fireGroup) {
      fireGeo = beachFireGeometry(); const m = new THREE.Mesh(fireGeo, S.mats().solid2); m.name = 'activity-fire'; m.castShadow = false;
      const fl = flameMesh(); fl.name = 'activity-flame';
      glow = new THREE.Mesh(new THREE.CircleGeometry(3.4, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); glow.position.y = 0.06; glow.name = 'activity-glow'; glow.renderOrder = 1;
      fireGroup = new THREE.Group(); fireGroup.name = 'activity-campfire'; fl.position.y = 0.1; fireGroup.add(m, fl, glow); root.add(fireGroup);
    }
    fireGroup.position.set(f.x, world.groundAt(f.x, f.z), f.z); fireGroup.visible = true;
  };
  updates.push((dt, t) => { if (fireGroup && fireGroup.visible) { const fl = fireGroup.children[1]; fl.scale.set(0.9 + 0.1 * Math.sin(t * 9), 0.9 + 0.2 * Math.sin(t * 13 + 1) * Math.sin(t * 5), 0.9 + 0.1 * Math.sin(t * 11)); glow.material.opacity = 0.16 + 0.05 * Math.sin(t * 7); } });

  view.reset = () => { for (const id of [...pots.keys()]) view.potRemoved(id); view.setFinds([]); deb = []; fall.length = 0; if (fireGroup) fireGroup.visible = false; if (birdMesh) birdMesh.visible = false; for (const f of resets) f(); };
  view.addReset = (f) => resets.push(f);
  view.addUpdate = (f) => updates.push(f);
  view.THREE = THREE; view.S = S; view.Kit = Kit;

  view.update = (dt, t, focus, info) => {
    _focus.set(focus.x, focus.y ?? 0, focus.z);
    for (const e of pots.values()) {
      const p = e.p, d = Math.hypot(p.x - focus.x, p.z - focus.z), vis = d < DRAW.pot;
      e.pot.visible = e.buoy.visible = e.line.visible = vis; if (!vis) continue;
      const sy = ocean && ocean.heightAt ? ocean.heightAt(p.x, p.z, t) : 0, by = sy + 0.05, ready = info && info.ready(p);
      const bob = Math.sin(t * 1.3 + p.id) * 0.03; e.buoy.position.set(p.x, by + bob, p.z); e.buoy.rotation.z = Math.sin(t * 0.9 + p.id * 2) * 0.12; e.buoy.scale.setScalar(ready ? 1.12 : 1);
      const a = e.line.geometry.attributes.position; a.setXYZ(0, p.x, by, p.z); a.setXYZ(1, p.x, e.pot.position.y + 0.3, p.z); a.needsUpdate = true;
    }
    for (const f of updates) f(dt, t, focus, info);
  };
  return view;
}
