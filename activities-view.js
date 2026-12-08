// What activities.js shows: pots and buoys, finds on the sand, floating debris, the bird on the rail, falling coconuts and the
// beach fire. Everything is built from parts the game already has (town-kit's pot, shore.js's driftwood, shell, coconut and gull,
// islands-extra/camp.js's flame, sealife's species meshes), merged into few meshes and only shown near the camera.
// createActivityView({ scene, world, ocean, camera, boat }) -> the view object createActivities drives (see its calls below).
import * as THREE from 'three';
import * as S from './shore.js';
import * as Kit from './town-kit.js';

const C = (h) => new THREE.Color(h);
const mat = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));

export const DRAW = { pot: 420 };   // m from the camera: further pots are hidden

export function createActivityView({ scene, world, ocean = null, camera = null, boat = null } = {}) {
  const root = new THREE.Group(); root.name = 'activities'; scene.add(root);
  const view = { root };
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

  view.reset = () => { for (const id of [...pots.keys()]) view.potRemoved(id); for (const f of resets) f(); };
  const resets = [], updates = [];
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
