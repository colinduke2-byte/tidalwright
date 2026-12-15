// A stand-in home-bound module for tests/region/loader.mjs (not a test): it adds a mesh straight to the scene and hands nothing
// back, like the ~30 home modules that have no group, root or hide() for the region gate. regions/home-hide.js must still hide it
// away from home, because this file is registered with regiongate.js homeBound().
export function createProbeModule(THREE, scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  m.name = 'loader-probe-mesh';
  scene.add(m);
  return { update() {}, mesh: m };
}
