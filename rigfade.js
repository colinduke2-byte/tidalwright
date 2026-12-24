// What hangs on a mast fades with the mast (ocean.js boat.viewFade). On deck, a mast or sail between you and the camera is drawn see-through; the
// ladder rungs in her shrouds, the lanterns, the halyards' falls and coils and the crow's nest are built into the hull's and the detail's meshes
// (they must not cost a draw call of their own), so they stayed solid and hung in the air.
//
//   const rf = createRigFade(model);   rf.set(k)   whenever the rig's opacity changes (1 = solid)      rf.hold()   every frame while it is not 1
//
// While the rig is solid nothing is different: no mesh, no draw call. The first time it fades, the triangles of those parts are copied into one
// mesh with the rig's own material, and the meshes they came from get an index that leaves them out; both are kept until she is refitted. So a
// faded rig costs one draw call more, and the same triangles. The line of flags and the string of lamps are hidden while it is faded.
import * as THREE from 'three';

const WHOLE = /^(mast\d|shrouds\d|mastcleats|nest)$/;                  // named parts (ship.js B.tag) that are on a mast from end to end
const LINES = new Set(['flags-signal', 'own-string', 'own-stringlamps', 'own-glow']);   // hung between the mastheads (flags.js, ownership.js)
const OFF = 0.55;                                                       // these go when the rig is this far gone
const pane = new THREE.Color('#27475a'), offC = new THREE.Color('#5a4a32'), tmp = new THREE.Color();

// Is there cloth between the camera and you? ocean.js knows where the first mast, its sail and the jib are; a second headsail, the sails of the
// other masts and square sails hung solid in front of you as you looked aft from the foredeck. Here the line of sight is tried against the sails
// themselves (ship.js makeSailBatch: every fore-and-aft sail in one mesh; brig.js: the square ones in another).
const inv = new THREE.Matrix4(), A = new THREE.Vector3(), D = new THREE.Vector3(), head = new THREE.Vector3(), square = new WeakMap();
function hits(mesh, cam, target) {
  mesh.updateWorldMatrix(true, false); inv.copy(mesh.matrixWorld).invert(); A.copy(cam).applyMatrix4(inv); D.copy(target).applyMatrix4(inv).sub(A);
  const g = mesh.geometry, P = g.attributes.position.array, I = g.index.array, r = g.drawRange, i0 = r.start, i1 = Math.min(I.length, r.start + r.count), dx = D.x, dy = D.y, dz = D.z;
  for (let i = i0; i < i1; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz; if (det < 1e-9 && det > -1e-9) continue;
    const tx = A.x - ax, ty = A.y - ay, tz = A.z - az, u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
    const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) / det; if (t > 0.02 && t < 0.98) return true;
  }
  return false;
}
const UP = [0, 0.8, 1.5];   // (the camera looks at your knees: your belt, and your eyes, which the foot of a sail may hide alone)
export function clothBetween(model, cam, target) {
  const B = model.sailBatch, M = model.main, J = model.jib;
  if (B && !square.has(B)) square.set(B, model.root.getObjectByName('ship-square-sails') || null);
  const q = B ? square.get(B) : null, up1 = (m) => !!m && m.visible && m.parent !== model.hidden;   // (the sloop's two sails are meshes of their own)
  const see = (t) => (B ? hits(B, cam, t) : (up1(M) && hits(M, cam, t)) || (up1(J) && hits(J, cam, t))) || (!!q && q.visible && hits(q, cam, t));
  for (const up of UP) if (see(head.set(target.x, target.y + up, target.z))) return true;
  return false;
}

/** The triangles (first vertex of each) of her hull, detail and glass meshes that are on a mast: [[mesh, Uint32Array], ...]. */
export function aloftOf(model) {
  const G = model.geom, out = [], bowLamp = G && G.tier !== 0 && G.bow ? (G.lampZ ?? G.bow) - 0.3 : 3.68, lamps = [];
  for (const mesh of [model.hull, model.detail]) {
    const parts = mesh.userData.parts || [], P = mesh.geometry.attributes.position.array, n = P.length / 3, t = [];
    for (let i = 0; i < parts.length; i++) {
      const [name, a] = parts[i], b = i + 1 < parts.length ? parts[i + 1][1] : n;
      if (WHOLE.test(name)) for (let v = a; v < b; v += 3) t.push(v);
      else if (name === 'lights') for (let v = a; v < b; v += 3) if (P[v * 3 + 2] < bowLamp) { t.push(v); lamps.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }   // (all but the bow lantern)
    }
    out.push([mesh, t]);
  }
  const glass = model.root.children.find((c) => c.isMesh && c.name === 'ship-glass');
  if (glass) {
    model.rig.geometry.computeBoundingBox(); const half = model.rig.geometry.boundingBox.max.y * 0.5;
    const P = glass.geometry.attributes.position.array, n = P.length / 3, t = [];
    for (let v = 0; v < n; v += 3) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; let on = y > half;   // (a masthead light)
      for (let i = 0; i < lamps.length && !on; i += 3) on = Math.abs(lamps[i] - x) < 0.24 && Math.abs(lamps[i + 1] - y) < 0.24 && Math.abs(lamps[i + 2] - z) < 0.24;
      if (on) t.push(v);
    }
    out.push([glass, t]);
  }
  return out;
}

export function createRigFade(model) {
  let cur = null, on = false;   // cur: { hull, mesh, from: [[mesh, index]], glass: [first, end) }

  function build() {
    const A = aloftOf(model), n = A.reduce((k, q) => k + q[1].length, 0) * 3, g = new THREE.BufferGeometry();
    if (!n) return { hull: model.hull, mesh: null, from: [] };
    const from = []; let o = 0, gl = [0, 0];
    const arr = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), aDeck: new Float32Array(n) };
    for (const [mesh, t] of A) {
      const at = mesh.geometry.attributes, N = at.position.count, o0 = o;
      for (const v of t) for (let k = 0; k < 3; k++, o++) {
        for (const q of ['position', 'normal', 'color']) for (let c = 0; c < 3; c++) arr[q][o * 3 + c] = at[q].array[(v + k) * 3 + c];
        arr.aDeck[o] = at.aDeck.array[v + k];
      }
      if (mesh.name === 'ship-glass') gl = [o0, o];
      if (!t.length || mesh.geometry.index) continue;
      const ix = new (N > 65535 ? Uint32Array : Uint16Array)(N - t.length * 3); let w = 0, j = 0;
      for (let v = 0; v < N; v += 3) { if (t[j] === v) { j++; continue; } ix[w++] = v; ix[w++] = v + 1; ix[w++] = v + 2; }
      from.push([mesh, new THREE.BufferAttribute(ix, 1)]);
    }
    for (const q of ['position', 'normal', 'color']) g.setAttribute(q, new THREE.BufferAttribute(arr[q], 3));
    g.setAttribute('aDeck', new THREE.BufferAttribute(arr.aDeck, 1));
    const mesh = new THREE.Mesh(g, model.rig.material); mesh.name = 'ship-aloft'; mesh.castShadow = false; mesh.receiveShadow = true;
    return { hull: model.hull, mesh, from, glass: gl, lit: '' };
  }
  const drop = () => { if (!cur) return; if (cur.mesh) { model.root.remove(cur.mesh); cur.mesh.geometry.dispose(); } cur = null; };
  function lamps() {   // the lanterns' glass in the colour it has now: dark by day, lit at night
    const [a, b] = cur.glass, c = model.lanternMat.color; if (a === b) return;
    tmp.copy(c.r > offC.r + 0.02 ? c : pane); const key = tmp.getHexString(); if (key === cur.lit) return; cur.lit = key;
    const C = cur.mesh.geometry.attributes.color; for (let i = a; i < b; i++) C.setXYZ(i, tmp.r, tmp.g, tmp.b); C.needsUpdate = true;
  }
  function show() {
    if (cur && cur.hull !== model.hull) drop();
    if (!cur) cur = build();
    if (!cur.mesh) return;
    for (const [m, ix] of cur.from) m.geometry.setIndex(ix);
    lamps(); cur.mesh.visible = true; if (cur.mesh.parent !== model.root) model.root.add(cur.mesh);
  }
  function solid() {
    if (!cur) return;
    if (cur.hull !== model.hull) { drop(); return; }
    for (const [m] of cur.from) m.geometry.setIndex(null);
    if (cur.mesh) model.root.remove(cur.mesh);
  }
  let linesOff = false;
  function lines(off) { if (off === linesOff) return; linesOff = off; model.root.traverse((o) => { if (LINES.has(o.name)) o.layers.mask = off ? 0 : 1; }); }
  return {
    set(k) { const f = k !== 1; lines(k < OFF); if (f === on) return; on = f; if (f) show(); else solid(); },
    /** She was refitted while the rig was faded: her new meshes. True when there is a new one to draw over the sea. */
    hold() { if (on && cur && cur.hull !== model.hull) { show(); return !!cur.mesh; } return false; },   // (a rowing boat has nothing aloft)
    get mesh() { return on && cur ? cur.mesh : null; },
  };
}
