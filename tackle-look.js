// Tidewright tackle looks and helpers (Phase 4, agent R). The data and bite maths are in tackle.js (pure).
//   buildTackleGeo(id)                    one small merged, vertex-coloured mesh per bait or lure (+z is the nose)
//   createLureLooks(scene)                -> { get(id) -> Mesh, hideAll(), pose(it, mesh, s), glow(mesh, on, t) }
//                                         meshes are built the first time an item is used
//   createChum({ scene, ocean })          -> { throw(x, z, t), update(dt, t), at(x, z) 0..1, active, onScent }
//   createTeaser({ scene, ocean })        -> { update(dt, t, on, boat) }   the flasher chain dragged from the stern
//   createTackleBox()                     -> the picker (hold T): { open(items, cur), close(), move(d), pick, isOpen }
//   createBaitGathering({ player, state, world, ocean?, say? })  E on wet sand at the water's edge: dig worms and hermit crabs
// Nothing here allocates per frame once built.
import { cutMesh } from './hullcut.js';   // nothing of the sea inside a hull
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { TACKLE, TACKLE_BY, GROUPS, normalizeTackle, tackleOk, addItem, countOf } from './tackle.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const hash = (x) => { const s = Math.sin(x * 127.1) * 43758.5453; return s - Math.floor(s); };
const _c = new THREE.Color();
const alongZ = (g) => g.rotateX(Math.PI / 2);

/** Merge simple parts into one vertex-coloured, non-indexed geometry. parts: [{ g, color, fn?(x, y, z, out Color) }] */
export function mergeColored(parts) {
  const pieces = parts.map((p) => (p.g.index ? p.g.toNonIndexed() : p.g));
  let total = 0; for (const g of pieces) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  pieces.forEach((g, i) => {
    const p = g.attributes.position, n = g.attributes.normal, part = parts[i];
    _c.set(part.color ?? '#ffffff');
    for (let k = 0; k < p.count; k++, o++) {
      pos[o * 3] = p.getX(k); pos[o * 3 + 1] = p.getY(k); pos[o * 3 + 2] = p.getZ(k);
      nor[o * 3] = n.getX(k); nor[o * 3 + 1] = n.getY(k); nor[o * 3 + 2] = n.getZ(k);
      if (part.fn) { _c.set(part.color ?? '#ffffff'); part.fn(p.getX(k), p.getY(k), p.getZ(k), _c); }
      col[o * 3] = _c.r; col[o * 3 + 1] = _c.g; col[o * 3 + 2] = _c.b;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ models
const S = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
const Cyl = (r0, r1, h, n = 10, segs = 1, open = false) => new THREE.CylinderGeometry(r0, r1, h, n, segs, open);
/** Geometry for one bait or lure, about 0.1 to 0.45 m long, nose toward +z. */
export function buildTackleGeo(id) {
  const P = [];
  const add = (g, color, fn) => P.push({ g, color, fn });
  const hook = (z, s = 1, col = '#c9b06a', y = -0.03) => {
    add(new THREE.TorusGeometry(0.03 * s, 0.006 * s, 4, 10, Math.PI * 1.35).rotateY(Math.PI / 2).translate(0, y * s, z), col);
    add(new THREE.TorusGeometry(0.03 * s, 0.006 * s, 4, 10, Math.PI * 1.35).rotateY(Math.PI / 2).rotateZ(2.1).translate(0, y * s, z), col);
  };
  const single = (z, s = 1, y = -0.02, col = '#b8bcc0') => add(new THREE.TorusGeometry(0.035 * s, 0.006 * s, 4, 10, Math.PI * 1.4).rotateY(Math.PI / 2).rotateX(0.6).translate(0, y, z), col);
  const eyes = (z, x, y, r = 0.012, iris = '#ffd33a') => {
    for (const sx of [1, -1]) { add(S(r, 8, 6).translate(sx * x, y, z), iris); add(S(r * 0.55, 6, 4).translate(sx * (x + r * 0.5), y, z + r * 0.2), '#111111'); }
  };
  const ring = (z, r = 0.016) => add(new THREE.TorusGeometry(r, 0.0035, 4, 10).rotateY(Math.PI / 2).translate(0, 0, z), '#b9c2c8');
  const fishBody = (len, h, w, back, flank, belly, stripe) => {
    add(S(1, 16, 10).scale(w, h, len), flank, (x, y, z, c) => { c.set(y > h * 0.25 ? back : y < -h * 0.35 ? belly : flank); if (stripe && Math.abs(y - h * 0.15) < h * 0.08) c.set(stripe); });
    add(new THREE.ConeGeometry(h * 0.9, len * 0.55, 3).scale(0.25, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, -len * 1.1), flank);   // tail fin
  };
  switch (id) {
    // ---- bait and live bait
    case 'bait': {   // a chunk of cut fish on a hook
      add(new THREE.BoxGeometry(0.05, 0.035, 0.08, 2, 2, 2), '#c95a4e', (x, y, z, c) => { c.set(y > 0.012 ? '#c8d2d8' : '#c95a4e'); });
      single(0.0, 1.1); ring(0.07); break;
    }
    case 'live-sardine':
      fishBody(0.15, 0.04, 0.026, '#2f6f8f', '#cfdde4', '#f5f8fa', '#9fd4e6'); eyes(0.12, 0.018, 0.01, 0.01, '#f0f0e0');
      single(0.06, 1, 0.045); break;
    case 'sand-eel':
      add(alongZ(Cyl(0.012, 0.004, 0.36, 8, 8)).translate(0, 0, -0.02), '#cfd8da', (x, y, z, c) => { c.set(y > 0.004 ? '#7d8a4a' : '#e8eef0'); });
      add(alongZ(new THREE.ConeGeometry(0.012, 0.035, 8)).translate(0, 0, 0.175), '#cfd8da');
      add(new THREE.ConeGeometry(0.02, 0.04, 3).scale(0.2, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.21), '#cfd8da');
      eyes(0.165, 0.009, 0.004, 0.005, '#ffffff'); single(0.13, 0.8, 0.02); break;
    case 'live-squid': {
      add(alongZ(new THREE.ConeGeometry(0.035, 0.2, 10, 4)).translate(0, 0, 0.08), '#f2d6d0', (x, y, z, c) => { if (hash(Math.round(x * 300) * 7 + Math.round(z * 300)) > 0.8) c.set('#c2554c'); });
      add(new THREE.ConeGeometry(0.05, 0.06, 3).scale(0.08, 1, 1).rotateY(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0, 0.15), '#f2d6d0');
      add(S(0.03, 10, 8).scale(1, 0.9, 1.1).translate(0, 0, -0.03), '#ecc9c2'); eyes(-0.02, 0.026, 0.006, 0.01, '#20262a');
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, r = 0.014; add(alongZ(Cyl(0.004, 0.002, 0.1 + (i % 2) * 0.05, 4)).translate(Math.cos(a) * r, Math.sin(a) * r, -0.1 - (i % 2) * 0.025), '#e6bfb8'); }
      single(0.12, 1, 0.03); break;
    }
    case 'live-shrimp': {
      for (let i = 0; i < 6; i++) { const u = i / 5, a = u * 1.4; add(S(0.022 - u * 0.009, 8, 6).scale(1, 0.9, 1.3).translate(0, -Math.sin(a) * 0.05, 0.06 - Math.sin(a + 0.2) * 0.04 - u * 0.06), '#d9c7a8', (x, y, z, c) => { if (y > -Math.sin(a) * 0.05 + 0.008) c.set('#b8a07c'); }); }
      add(new THREE.ConeGeometry(0.025, 0.035, 5).scale(1, 0.25, 1).rotateX(Math.PI).translate(0, -0.075, -0.035), '#c4ab86');
      for (const sx of [1, -1]) add(alongZ(Cyl(0.0015, 0.0015, 0.16, 3)).rotateY(sx * 0.35).translate(sx * 0.03, 0.01, 0.15), '#a08a6a');
      for (let i = 0; i < 4; i++) for (const sx of [1, -1]) add(Cyl(0.002, 0.002, 0.035, 3).rotateZ(sx * 0.4).translate(sx * 0.012, -0.022, 0.05 - i * 0.015), '#c9b08c');
      eyes(0.085, 0.014, 0.008, 0.006, '#1a1a1a'); single(0.06, 0.8, 0.03); break;
    }
    case 'live-crab': {
      add(S(1, 14, 8).scale(0.06, 0.022, 0.048), '#4f7a86', (x, y, z, c) => { c.set(y > 0.005 ? '#3f6874' : '#d9d2bb'); });
      for (let i = 0; i < 3; i++) for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.06, 0.007, 0.007).rotateZ(sx * -0.35).rotateY(sx * (i - 1) * 0.45).translate(sx * 0.075, -0.012, (1 - i) * 0.025 - 0.005), '#4f7a86');
      for (const sx of [1, -1]) { add(S(0.016, 8, 6).scale(1.4, 0.8, 1).translate(sx * 0.05, 0, 0.065), '#4f7a86'); add(S(0.006, 6, 4).translate(sx * 0.06, 0.004, 0.082), '#d8a24a'); }
      eyes(0.045, 0.012, 0.022, 0.005, '#111111'); single(-0.01, 0.9, 0.015); break;
    }
    case 'hermit-crab': {
      add(new THREE.ConeGeometry(0.045, 0.11, 10, 6).rotateX(-Math.PI / 2 - 0.3).translate(0, 0.02, -0.04), '#e8d7b8', (x, y, z, c) => { c.set(hash(Math.round((z + y) * 70)) > 0.5 ? '#c99f6c' : '#efe2c8'); });
      add(S(0.03, 10, 8).scale(1, 0.8, 1.1).translate(0, 0, 0.03), '#d8582f');
      for (const sx of [1, -1]) add(S(0.018, 8, 6).scale(1.2, 0.8, 1.3).translate(sx * 0.025, -0.005, 0.065), sx > 0 ? '#e4642f' : '#c8502a');
      for (let i = 0; i < 2; i++) for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.045, 0.006, 0.006).rotateZ(sx * -0.4).translate(sx * 0.04, -0.015, 0.03 - i * 0.02), '#d8582f');
      eyes(0.055, 0.01, 0.02, 0.005, '#111111'); single(0.0, 0.8, 0.02); break;
    }
    case 'sandworm': {
      const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(new THREE.Vector3(Math.sin(u * 7) * 0.025, Math.cos(u * 5) * 0.012, 0.16 - u * 0.33)); }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.009, 6), '#c86a6a', (x, y, z, c) => { c.set(Math.sin(z * 190) > 0.2 ? '#b95a64' : '#d8847a'); });
      single(0.14, 0.8, 0.02); break;
    }
    case 'chum-strip':
      add(new THREE.BoxGeometry(0.03, 0.012, 0.2, 1, 1, 8).translate(0, 0, -0.03), '#b94a48', (x, y, z, c) => { c.set(y > 0.003 ? '#c9d3da' : '#b94a48'); if (y > 0.003 && hash(Math.round(z * 80)) > 0.6) c.set('#7f96a8'); });
      single(0.06, 1); break;
    case 'fish-head':
      add(S(1, 14, 10).scale(0.055, 0.075, 0.08), '#b8c4cc', (x, y, z, c) => { if (z < -0.035) c.set('#b5484a'); else if (y > 0.035) c.set('#6a7f8f'); });
      add(new THREE.BoxGeometry(0.06, 0.02, 0.03).translate(0, -0.03, 0.07), '#c9b4a4'); eyes(0.03, 0.045, 0.025, 0.018, '#e8e0c0');
      hook(-0.02, 1.4, '#b8bcc0'); break;

    // ---- the sabiki: a string of tiny flies with a sinker, hanging down (along -y)
    case 'sabiki': {
      add(Cyl(0.003, 0.003, 0.72, 4).translate(0, -0.36, 0), '#e6eef2');
      for (let i = 0; i < 6; i++) {
        const y = -0.08 - i * 0.1, sx = i % 2 ? -1 : 1;
        add(Cyl(0.002, 0.002, 0.05, 3).rotateZ(Math.PI / 2).translate(sx * 0.025, y, 0), '#e6eef2');
        add(new THREE.ConeGeometry(0.02, 0.065, 6).rotateZ(-sx * Math.PI / 2).translate(sx * 0.075, y - 0.01, 0), i % 2 ? '#ff7ab0' : '#f6f2e0', (x, yy, z, c) => { if (hash(Math.round(yy * 500) + i) > 0.6) c.set('#9fe0ff'); });
        add(S(0.011, 8, 6).translate(sx * 0.045, y, 0), '#ffd33a');
        add(new THREE.TorusGeometry(0.014, 0.003, 4, 8, Math.PI * 1.3).translate(sx * 0.1, y - 0.02, 0), '#c9b06a');
      }
      add(S(0.03, 10, 8).scale(1, 1.4, 1).translate(0, -0.76, 0), '#6c7276'); break;
    }

    // ---- soft plastics
    case 'paddle-tail':
      add(S(1, 14, 10).scale(0.026, 0.036, 0.13), '#7fae3a', (x, y, z, c) => { c.set(y > 0.01 ? '#4b6b24' : '#b8d45a'); if (hash(Math.round(x * 400) + Math.round(z * 400) * 3) > 0.9) c.set('#d9a53a'); });
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 14).rotateX(Math.PI / 2).translate(0, -0.005, -0.15), '#b8d45a');
      add(S(0.03, 10, 8).translate(0, 0, 0.13), '#9aa2a8'); eyes(0.15, 0.022, 0.012, 0.009); single(0.05, 1.1, 0.04); break;
    case 'grub': {
      add(S(0.024, 10, 8).translate(0, 0, 0.1), '#e04a6a'); eyes(0.115, 0.017, 0.01, 0.008);
      add(S(1, 12, 8).scale(0.018, 0.02, 0.07).translate(0, 0, 0.03), '#c8e64a', (x, y, z, c) => { if (Math.sin(z * 200) > 0.6) c.set('#a9c43a'); });
      add(new THREE.TorusGeometry(0.035, 0.008, 5, 14, Math.PI * 1.5).scale(1, 1, 0.3).rotateY(Math.PI / 2).translate(0, 0.02, -0.06), '#c8e64a');
      single(0.06, 0.9, 0.025); break;
    }

    // ---- hard lures
    case 'popper':
      add(alongZ(Cyl(0.062, 0.03, 0.26, 12, 3)), '#f6f3ea', (x, y, z, c) => { c.set(z > 0.07 ? '#e2343c' : y > 0.03 ? '#2f6fb0' : '#f6f3ea'); });
      add(new THREE.CircleGeometry(0.052, 12).translate(0, 0, 0.131), '#5a1a1e');
      add(S(0.012, 6, 4).translate(0.05, 0.022, 0.09), '#ffd33a'); add(S(0.012, 6, 4).translate(-0.05, 0.022, 0.09), '#ffd33a');
      hook(-0.02, 1); hook(-0.15, 1); break;
    case 'stickbait':
      add(S(1, 16, 10).scale(0.035, 0.042, 0.22), '#f3dbe4', (x, y, z, c) => { c.set(y > 0.012 ? '#c23a6e' : y > -0.012 ? '#f6e8ee' : '#ffffff'); if (y > 0 && y < 0.014 && Math.sin(z * 120) > 0.5) c.set('#8e2a52'); });
      eyes(0.16, 0.03, 0.012, 0.011); ring(0.225); hook(0.05, 1.1); hook(-0.12, 1.1); hook(-0.22, 1.1); break;
    case 'minnow':
      add(S(1, 16, 10).scale(0.034, 0.044, 0.15), '#d9b448', (x, y, z, c) => { c.set(y > 0.014 ? '#26231c' : y > -0.012 ? '#e6c25a' : '#f8f0d8'); });
      add(new THREE.BoxGeometry(0.05, 0.004, 0.05).rotateX(0.5).translate(0, -0.018, 0.165), '#e6f2f6');
      eyes(0.11, 0.028, 0.012, 0.01, '#ff5030'); hook(0.02, 0.9); hook(-0.11, 0.9); break;
    case 'deep-diver':
      add(S(1, 16, 10).scale(0.05, 0.06, 0.15), '#8fd14a', (x, y, z, c) => { c.set(y < -0.02 ? '#ff8a2a' : '#8fd14a'); if (y > -0.02 && Math.sin(z * 75) > 0.55) c.set('#1c2b14'); });
      add(new THREE.BoxGeometry(0.085, 0.006, 0.15).rotateX(0.35).translate(0, -0.04, 0.2), '#e6f2f6');
      eyes(0.1, 0.04, 0.018, 0.013, '#ffef8a'); hook(0.0, 1.15); hook(-0.13, 1.15); break;
    case 'rattler':
      add(S(1, 16, 10).scale(0.02, 0.065, 0.12), '#c4402e', (x, y, z, c) => { c.set(y > 0.02 ? '#7a2418' : y < -0.03 ? '#f0b080' : '#c4402e'); if (hash(Math.round(y * 200) * 5 + Math.round(z * 200)) > 0.85) c.set('#ffcf6a'); });
      add(new THREE.TorusGeometry(0.012, 0.003, 4, 8).translate(0, 0.07, 0.06), '#b9c2c8');
      eyes(0.09, 0.019, 0.02, 0.01); hook(0.02, 0.9, '#c9b06a', -0.06); hook(-0.08, 0.9, '#c9b06a', -0.06); break;
    case 'plug':
      add(S(1, 16, 10).scale(0.05, 0.058, 0.19), '#1f6fb2', (x, y, z, c) => { c.set(y > 0.012 ? '#1d5fa3' : y > -0.02 ? '#bfe3ee' : '#f2f6f8'); if (Math.abs(y - 0.012) < 0.006) c.set('#9be0ef'); });
      add(new THREE.BoxGeometry(0.075, 0.006, 0.085).rotateX(0.55).translate(0, -0.03, 0.21), '#d7eef5');
      add(S(0.016, 8, 6).translate(0.04, 0.016, 0.12), '#ffd33a'); add(S(0.016, 8, 6).translate(-0.04, 0.016, 0.12), '#ffd33a');
      hook(0.03, 1.1); hook(-0.15, 1.1); break;

    // ---- metals
    case 'spoon':
      add(S(1, 14, 6).scale(0.075, 0.018, 0.17), '#dfe7ec', (x, y, z, c) => { if (y > 0.008) c.set(z > 0.02 ? '#f4c84a' : '#e6b23a'); else c.set('#e8eef2').offsetHSL(0, 0, (hash(x * 9 + z * 5) - 0.5) * 0.08); });
      add(S(0.02, 8, 6).translate(0, 0, 0.18), '#e0353d'); ring(0.205); hook(-0.2, 1.1); break;
    case 'jig':
      add(S(1, 14, 8).scale(0.028, 0.045, 0.2), '#d8e2ea', (x, y, z, c) => { c.set(y > 0.015 ? '#2a6ad0' : y < -0.018 ? '#ff6aa8' : '#e8f0f6'); if (Math.abs(y) < 0.015 && Math.sin(z * 160) > 0.3) c.set('#b8f0ff'); });
      eyes(0.15, 0.022, 0.012, 0.009); ring(0.205); single(0.21, 1.2, 0.03, '#d8d0b0'); break;
    case 'slow-pitch':
      add(S(1, 14, 8).scale(0.06, 0.016, 0.15).translate(0, 0, 0), '#f0a838', (x, y, z, c) => { c.set(y > 0.004 ? (z > 0 ? '#ffb040' : '#ff8a2a') : '#f4f0e0'); if (y > 0.004 && hash(Math.round(x * 120) * 3 + Math.round(z * 120)) > 0.86) c.set('#ecffd8'); });
      eyes(0.1, 0.03, 0.01, 0.009, '#ecffd8'); ring(0.16); single(0.17, 1.1, 0.03, '#d8d0b0'); single(-0.16, 1.1, -0.03, '#d8d0b0'); break;
    case 'casting-metal':
      add(new THREE.BoxGeometry(0.018, 0.03, 0.17, 1, 1, 4), '#dfe7ec', (x, y, z, c) => { c.set(y > 0.006 ? '#2a90d0' : '#eef4f8'); if (y <= 0.006 && Math.sin(z * 200) > 0.4) c.set('#b8f0ff'); });
      add(alongZ(new THREE.ConeGeometry(0.012, 0.03, 6)).translate(0, 0, 0.1), '#dfe7ec'); ring(0.12, 0.012); hook(-0.11, 0.9); break;

    // ---- trolling
    case 'skirt': {
      add(alongZ(Cyl(0.03, 0.04, 0.09, 12)).translate(0, 0, 0.05), '#f2eee0', (x, y, z, c) => { c.set(z > 0.07 ? '#e8f2f0' : '#7fc8d8'); if (Math.abs(x) > 0.03 && z > 0.02 && z < 0.06) c.set('#ff6ab0'); });
      add(new THREE.CircleGeometry(0.03, 12).translate(0, 0, 0.095), '#2a3a40');
      add(alongZ(new THREE.ConeGeometry(0.06, 0.3, 16, 4, true)).rotateY(Math.PI).translate(0, 0, -0.14), '#ff4f9a', (x, y, z, c) => { const a = Math.atan2(y, x); c.set(Math.sin(a * 8) > 0 ? '#ff4f9a' : '#2a5fd0'); if (z < -0.24) c.set('#ffd0e8'); });
      add(alongZ(new THREE.ConeGeometry(0.035, 0.22, 12, 2, true)).rotateY(Math.PI).translate(0, 0, -0.1), '#ffe066');
      eyes(0.06, 0.04, 0.01, 0.012, '#ffd33a'); single(-0.24, 1.6, -0.02, '#c8d0d6'); break;
    }
    case 'feather':
      add(S(0.026, 10, 8).scale(1, 1, 1.3).translate(0, 0, 0.06), '#e8eef2'); eyes(0.075, 0.02, 0.008, 0.008, '#ff3030');
      add(alongZ(new THREE.ConeGeometry(0.045, 0.2, 12, 3, true)).rotateY(Math.PI).translate(0, 0, -0.05), '#ffffff', (x, y, z, c) => { const a = Math.atan2(y, x); c.set(Math.sin(a * 6) > 0.3 ? '#e2343c' : '#fdfdf6'); });
      single(-0.14, 1.1, -0.02, '#c8d0d6'); break;
    case 'teaser': {   // a chain of mirror flashers on a bar
      add(alongZ(Cyl(0.003, 0.003, 1.0, 3)).translate(0, 0.02, -0.4), '#d0d6da');
      for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.12, 0.006, 0.16).rotateZ(i % 2 ? 0.5 : -0.5).translate(0, 0, -i * 0.2), '#e6eef4', (x, y, z, c) => { c.set(hash(Math.round(x * 60) + Math.round(z * 60) * 7 + i) > 0.5 ? '#f4fbff' : '#9fd6ff'); if (Math.abs(x) < 0.012) c.set('#ffd0f0'); });
      add(S(0.05, 10, 8).scale(1, 0.8, 1.6).translate(0, 0, -0.95), '#cfdde4', (x, y, z, c) => { c.set(y > 0.012 ? '#2f6f8f' : '#e8f2f6'); });
      break;
    }
    case 'octopus-skirt': {
      add(S(0.04, 12, 10).scale(1, 1, 1.25).translate(0, 0, 0.05), '#b04ac8', (x, y, z, c) => { if (hash(Math.round(x * 300) + Math.round(y * 300) * 7) > 0.85) c.set('#ffd0ff'); });
      eyes(0.075, 0.03, 0.012, 0.011, '#fff6a0');
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, r = 0.028; add(alongZ(Cyl(0.006, 0.002, 0.18, 4, 3)).rotateY(Math.cos(a) * 0.18).rotateX(-Math.sin(a) * 0.18).translate(Math.cos(a) * r, Math.sin(a) * r, -0.1), '#c460dc', (x, y, z, c) => { if (Math.sin(z * 120) > 0.5) c.set('#ff8ae0'); }); }
      single(-0.09, 1.2, 0, '#c8d0d6'); break;
    }
    case 'bucktail':
      add(S(0.058, 12, 8).scale(1, 0.95, 1.15).translate(0, 0, 0.06), '#f6f3ea', (x, y, z, c) => { if (y > 0.03) c.set('#e2343c'); });
      eyes(0.09, 0.045, 0.02, 0.018, '#ffffff');
      add(alongZ(new THREE.ConeGeometry(0.075, 0.22, 12, 2, true)).rotateY(Math.PI).translate(0, 0, -0.09), '#fbf8ee', (x, y, z, c) => { c.set(hash(Math.atan2(y, x) * 3.1) > 0.75 ? '#e2343c' : '#fbf8ee'); });
      hook(-0.12, 1.3, '#d8d0b0'); break;
    case 'glow': {
      add(alongZ(Cyl(0.022, 0.026, 0.16, 10, 4)).translate(0, 0, 0.02), '#c8ffd8', (x, y, z, c) => { c.set(Math.sin(z * 90) > 0.2 ? '#b8ffcc' : '#effff4'); });
      add(alongZ(new THREE.ConeGeometry(0.022, 0.04, 10)).translate(0, 0, 0.12), '#d8ffe0'); eyes(0.07, 0.022, 0.008, 0.008, '#30d070');
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; add(Cyl(0.0025, 0.0015, 0.04, 3).rotateZ(Math.PI / 2).rotateZ(a).translate(Math.cos(a) * 0.03, Math.sin(a) * 0.03, -0.065), '#d0d6da'); }
      ring(0.145, 0.012); break;
    }
    case 'fly':
      add(alongZ(Cyl(0.012, 0.01, 0.08, 8, 3)), '#e8c890', (x, y, z, c) => { if (Math.sin(z * 260) > 0.6) c.set('#c8a070'); });
      add(alongZ(new THREE.ConeGeometry(0.03, 0.09, 8, 1, true)).rotateY(Math.PI).translate(0, 0.012, -0.06), '#f0e0c0', (x, y, z, c) => { if (hash(Math.atan2(y, x) * 5) > 0.7) c.set('#e0a860'); });
      for (const sx of [1, -1]) add(S(0.01, 8, 6).translate(sx * 0.012, -0.006, 0.045), '#d8dde0');
      single(0.04, 0.7, -0.02, '#c9b06a'); break;
    case 'chum':
      add(Cyl(0.11, 0.09, 0.2, 14).translate(0, 0.1, 0), '#d8dde0', (x, y, z, c) => { if (y > 0.19) c.set('#8a4a3a'); });
      add(new THREE.TorusGeometry(0.11, 0.006, 4, 16, Math.PI).translate(0, 0.2, 0), '#888e92'); break;
    default:
      add(S(0.03), '#ffd27a'); single(-0.02); break;
  }
  return mergeColored(P);
}

// display scale per item: very small baits are drawn larger so they read from the third-person camera
const DRAW_K = { fly: 1.7, sandworm: 1.15, 'live-shrimp': 1.2, grub: 1.2, bait: 1.2, 'hermit-crab': 1.15, sabiki: 0.8, teaser: 0.6 };

/** The meshes on the line (one per item, built the first time it is used) and their in-water action. */
export function createLureLooks(scene) {
  const mat = makeToonMaterial({ vertexColors: true, key: 'fx-lure' });
  const meshes = {};
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
  const glowGeo = new THREE.SphereGeometry(0.11, 10, 8);
  function get(id) {
    let m = meshes[id];
    if (!m) {
      m = new THREE.Mesh(buildTackleGeo(id), mat); m.visible = false; m.castShadow = true; m.frustumCulled = false; m.name = 'lure-' + id;
      if (TACKLE_BY[id]?.glow) { const h = new THREE.Mesh(glowGeo, glowMat); h.name = 'glow'; h.renderOrder = 4; m.add(h); }
      scene.add(m); meshes[id] = m;
    }
    return m;
  }
  function hideAll() { for (const k in meshes) meshes[k].visible = false; }
  /** In-water action. s: { state ('flight'|'wait'|'bite'|'retract'), moving, t, st, spin, pop, hop, dart, zig, sinking }.
   *  Writes out.pitch, out.yaw (added to the heading), out.roll, out.side (m, sideways), out.pulse (scale along z). */
  function pose(it, s, out) {
    out.pitch = 0; out.yaw = 0; out.roll = 0; out.side = 0; out.pulse = 1;
    if (s.state === 'flight' || s.state === 'retract') { out.roll = s.st * 6; return out; }
    if (s.state === 'bite') { out.roll = Math.sin(s.st * 30) * 0.5; out.yaw = Math.sin(s.st * 22) * 0.4; return out; }
    const t = s.t, mv = s.moving, a = it.action ?? (it.mode === 'jig' ? 'jig' : it.mode === 'float' || it.mode === 'bottom' ? 'swim' : 'wobble');
    switch (a) {
      case 'flutter': out.roll = mv ? s.spin : Math.sin(t * 2) * 0.3; out.yaw = mv ? Math.sin(t * 14) * 0.25 : 0;
        if (it.mode === 'jig') { out.pitch = s.hop > 0 ? 0.6 : Math.sin(t * 5) * 0.5; out.roll = Math.sin(t * 7) * 0.9; out.side = Math.sin(t * 3.5) * 0.15; }
        break;
      case 'wobble': out.roll = mv ? Math.sin(t * 16) * 0.35 : 0; out.pitch = mv ? -0.25 : 0.1; out.yaw = mv ? Math.sin(t * 16) * 0.08 : 0; break;
      case 'shimmy': out.roll = mv ? Math.sin(t * 30) * 0.22 : 0; out.pitch = mv ? -0.1 : 0.4; break;
      case 'pop': out.pitch = 0.35 + (mv || s.dart > 0 ? Math.max(0, Math.sin(s.pop * Math.PI * 2)) * 0.3 + s.dart * 0.3 : 0); out.roll = Math.sin(t * 2.3) * 0.15; break;
      case 'walk': out.yaw = s.zig * 0.7 * Math.min(1, s.dart * 2 + (mv ? 0.5 : 0)); out.side = s.zig * 0.25; out.pitch = 0.15; out.roll = s.zig * 0.2; break;
      case 'dart': out.roll = mv ? Math.sin(t * 22) * 0.3 : Math.sin(t * 3) * 0.3; out.yaw = mv ? Math.sin(t * 11) * 0.12 : 0; break;
      case 'strip': out.pitch = s.dart > 0 ? -0.5 * s.dart : 0.45 + Math.sin(t * 3) * 0.1; out.roll = Math.sin(t * 2) * 0.2; break;
      case 'pulse': out.pulse = 1 + 0.12 * Math.sin(t * (mv ? 11 : 3)); out.roll = Math.sin(t * (mv ? 7 : 2)) * 0.2; out.pitch = mv ? -0.05 : 0; break;
      case 'jig': out.pitch = s.hop > 0 ? 0.7 : -0.6; out.roll = Math.sin(t * 3) * 0.2; break;
      default:   // live and cut bait: a live one swims in small circles; a dead one turns slowly
        if (it.group === 'live' || it.group === 'gathered') {
          const f = s.scared ?? 0;   // 0..1: a fish is closing in, and the bait darts about on its hook
          out.yaw = Math.sin(t * (1.7 + 7 * f)) * 0.9 + Math.sin(t * 5.3) * 0.2; out.roll = Math.sin(t * (9 + 14 * f)) * (0.25 + 0.3 * f); out.side = Math.sin(t * (1.7 + 5 * f)) * (0.12 + 0.3 * f); out.pitch = f * 0.4 * Math.sin(t * 6.1);
        }
        else { out.yaw = Math.sin(t * 0.6) * 0.5; out.roll = Math.sin(t * 1.1) * 0.2; }
    }
    return out;
  }
  function glow(m, on, t) { const h = m.children[0]; if (!h) return; h.visible = on; if (on) h.material.opacity = 0.28 + 0.1 * Math.sin(t * 3); }
  return { get, hideAll, pose, glow, meshes, drawK: (id) => DRAW_K[id] ?? 1 };
}

// ------------------------------------------------------------------ chum: a slick of oily bits that draws fish for a while
export const CHUM_SECONDS = 120, CHUM_R = 22;
export function createChum({ scene, ocean }) {
  const N = 48;
  const bits = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 0).scale(1, 0.5, 1), makeToonMaterial({ color: 0x9a5a44, key: 'fx-chum' }), N);
  bits.frustumCulled = false; bits.visible = false; bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bits.name = 'chum-bits'; scene.add(bits);
  const slick = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8a6a4a, transparent: true, opacity: 0.0, depthWrite: false }));
  cutMesh(slick.material); slick.renderOrder = 2; slick.visible = false; slick.name = 'chum-slick'; scene.add(slick);
  const P = new Float32Array(N * 4);   // x, z offsets, depth, phase
  const C = { x: 0, z: 0, t0: -1e9, age: 1e9, onScent: null, thrown: 0 };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
  return {
    get active() { return C.age < CHUM_SECONDS; },
    /** The origin moved (origin.js, called by fishing.js): the slick and its bits move by (-dx, -dz). */
    shift(dx, dz) {
      C.x -= dx; C.z -= dz; slick.position.x -= dx; slick.position.z -= dz;
      const m = bits.instanceMatrix.array; for (let i = 0; i < N; i++) { m[i * 16 + 12] -= dx; m[i * 16 + 14] -= dz; } bits.instanceMatrix.needsUpdate = true;
    },
    get pos() { return C; },
    set onScent(f) { C.onScent = f; },
    throw(x, z) {
      C.x = x; C.z = z; C.age = 0; C.thrown++;
      for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 2.5; P[i * 4] = Math.cos(a) * r; P[i * 4 + 1] = Math.sin(a) * r; P[i * 4 + 2] = Math.random() * 0.4; P[i * 4 + 3] = Math.random() * 6.283; }
      if (C.onScent) C.onScent(x, z, 1);
    },
    /** 0..1 at (x, z): full near the slick while it is fresh, fading with distance and age. */
    at(x, z) {
      if (C.age >= CHUM_SECONDS) return 0;
      const d = Math.hypot(x - C.x, z - C.z), spread = 6 + C.age * 0.15;
      if (d > CHUM_R + spread) return 0;
      return clamp(1 - Math.max(0, d - spread) / CHUM_R, 0, 1) * (1 - C.age / CHUM_SECONDS * 0.6);
    },
    update(dt, t) {
      if (C.age >= CHUM_SECONDS) { if (bits.visible) { bits.visible = false; slick.visible = false; } return; }
      C.age += dt;
      if (C.onScent && Math.floor(C.age / 15) !== Math.floor((C.age - dt) / 15)) C.onScent(C.x, C.z, 1 - C.age / CHUM_SECONDS);
      const fade = 1 - C.age / CHUM_SECONDS, spread = 1 + C.age * 0.05;
      bits.visible = true; slick.visible = true;
      const sy = ocean.heightAt(C.x, C.z, t);
      slick.position.set(C.x, sy + 0.03, C.z); slick.scale.setScalar(3 + C.age * 0.12); slick.material.opacity = 0.32 * fade;
      for (let i = 0; i < N; i++) {
        // bits sink slowly and drift, then come back up near the slick (a steady trickle from the bucket)
        let d = P[i * 4 + 2] + dt * (0.12 + 0.1 * hash(i));
        if (d > 3.5) d = 0;
        P[i * 4 + 2] = d;
        const x = C.x + P[i * 4] * spread + Math.sin(t * 0.4 + P[i * 4 + 3]) * 0.4, z = C.z + P[i * 4 + 1] * spread + Math.cos(t * 0.33 + P[i * 4 + 3]) * 0.4;
        _p.set(x, ocean.heightAt(x, z, t) - 0.05 - d, z);
        _e.set(t * 0.7 + i, t * 0.5 + i * 2, 0); _q.setFromEuler(_e);
        _s.setScalar((0.6 + hash(i * 3) * 0.8) * (d > 3 ? (3.5 - d) * 2 : 1) * Math.min(1, fade * 2));
        _m.compose(_p, _q, _s); bits.setMatrixAt(i, _m);
      }
      bits.instanceMatrix.needsUpdate = true;
    },
    debug: { C, bits, slick },
  };
}

// ------------------------------------------------------------------ the flasher teaser dragged from the stern while trolling
export function createTeaser({ scene, ocean }) {
  const mesh = new THREE.Mesh(buildTackleGeo('teaser'), makeToonMaterial({ vertexColors: true, key: 'fx-teaser' }));
  mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = true; mesh.name = 'teaser'; scene.add(mesh);
  const lineGeo = new THREE.BufferGeometry(); const lp = new Float32Array(6);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xeaf4ff, transparent: true, opacity: 0.8 }));
  line.frustumCulled = false; line.visible = false; scene.add(line);
  const T = { x: 0, z: 0, out: 0, on: false };
  const _e = new THREE.Euler();
  return {
    mesh, line, get out() { return T.out; },
    shift(dx, dz) {   // the origin moved (origin.js, called by fishing.js)
      T.x -= dx; T.z -= dz; mesh.position.x -= dx; mesh.position.z -= dz;
      lp[0] -= dx; lp[2] -= dz; lp[3] -= dx; lp[5] -= dz; lineGeo.attributes.position.needsUpdate = true;
    },
    update(dt, t, on, boat) {
      T.out = on ? Math.min(1, T.out + dt * 0.5) : Math.max(0, T.out - dt * 0.8);
      const vis = T.out > 0.01 && !!boat;
      mesh.visible = line.visible = vis; if (!vis) return;
      const h = boat.heading, fx = Math.sin(h), fz = Math.cos(h), side = 1.1;
      const sx = boat.position.x - fx * 2.6 + fz * side, sz = boat.position.z - fz * 2.6 - fx * side;   // stern quarter
      const dist = 4 + 10 * T.out, tx = sx - fx * dist, tz = sz - fz * dist;
      if (!T.on) { T.x = tx; T.z = tz; T.on = true; }
      const k = Math.min(1, dt * 2); T.x = lerp(T.x, tx, k); T.z = lerp(T.z, tz, k);
      const y = ocean.heightAt(T.x, T.z, t) - 0.05;
      mesh.position.set(T.x, y, T.z); _e.set(0, h, Math.sin(t * 9) * 0.5, 'YXZ'); mesh.quaternion.setFromEuler(_e);
      mesh.scale.setScalar(1.8);
      lp[0] = sx; lp[1] = boat.position.y + 1.2; lp[2] = sz; lp[3] = T.x + fx * 0.2; lp[4] = y + 0.02; lp[5] = T.z + fz * 0.2;
      lineGeo.attributes.position.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ the tackle box picker (hold T)
const BOX_CSS = `
.tk-box { position: fixed; left: 50%; bottom: calc(150px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 12;
  width: min(640px, calc(100vw - 32px)); max-height: calc(100vh - 200px); overflow: auto; padding: 10px 12px 12px; background: rgba(8, 30, 46, 0.9);
  color: #eaf7ff; border-radius: 10px; font: 12.5px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; display: none;
  box-shadow: 0 6px 24px rgba(0,0,0,0.35); backdrop-filter: blur(5px); }
.tk-box.open { display: block; }
.tk-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 6px; }
.tk-head b { font-size: 14px; font-weight: 600; } .tk-head span { color: #a9cbe0; font-size: 11.5px; }
.tk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 5px; }
.tk-item { all: unset; box-sizing: border-box; cursor: pointer; padding: 6px 8px; border-radius: 7px; background: rgba(255,255,255,0.06); border: 1px solid transparent; }
.tk-item:hover { background: rgba(255,255,255,0.12); }
.tk-item.sel { border-color: #ffd27a; background: rgba(255, 210, 122, 0.2); }
.tk-item.cur b::after { content: ' (on the line)'; color: #8ff0b8; font-weight: 400; font-size: 11px; }
.tk-item.on b::after { content: ' (out)'; color: #8ff0b8; font-weight: 400; font-size: 11px; }
.tk-item b { display: block; font-weight: 600; } .tk-item small { display: block; color: #a9cbe0; font-size: 11px; }
.tk-item i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 5px; vertical-align: 0; }
.tk-desc { margin-top: 8px; color: #cfe4f2; min-height: 2.6em; }
`;
const SWATCH = { live: '#7fd0ff', cut: '#e08a7a', gathered: '#d8b880', soft: '#b8e05a', hard: '#ff8a5a', metal: '#dfe7ec', troll: '#ff6ab0', special: '#9dffbf', basic: '#ffd27a', nets: '#c9b48a' };
const BEST_WORD = { still: 'wait', steady: 'steady', twitch: 'twitch', jig: 'jig', troll: 'troll', net: 'a net, in place of the rod' };
export function createTackleBox() {
  const st = document.createElement('style'); st.textContent = BOX_CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.className = 'tk-box'; el.setAttribute('role', 'listbox'); el.setAttribute('aria-label', 'Tackle box');
  document.body.appendChild(el);
  const B = { isOpen: false, items: [], sel: 0, onPick: null, html: '' };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function render(cur, count, teaserOn) {
    let h = '<div class="tk-head"><b>Tackle box</b><span>Mouse wheel or click to choose, let go of T to use it</span></div><div class="tk-grid">';
    B.items.forEach((it, i) => {
      const n = count(it.id), cls = (i === B.sel ? ' sel' : '') + (it.id === cur ? ' cur' : '') + (it.mode === 'teaser' && teaserOn ? ' on' : '');
      const sub = it.mode === 'chum' ? `${n} left · throw it` : it.mode === 'teaser' ? (teaserOn ? 'Out · choose to bring it in' : 'Choose to put it out') : Number.isFinite(n) && (it.uses || it.pack) ? `${n} left · ${BEST_WORD[it.best]}` : `Best: ${BEST_WORD[it.best]}`;
      h += `<button class="tk-item${cls}" data-i="${i}" role="option" aria-selected="${i === B.sel}"><b><i style="background:${SWATCH[it.group] ?? '#fff'}"></i>${esc(it.name)}</b><small>${esc(sub)}</small></button>`;
    });
    const it = B.items[B.sel];
    h += `</div><div class="tk-desc">${it ? esc(it.desc) + ' ' + esc(it.how) : ''}</div>`;
    if (h !== B.html) { B.html = h; el.innerHTML = h; }
  }
  el.addEventListener('pointerdown', (e) => { const b = e.target.closest('.tk-item'); if (!b) return; e.preventDefault(); B.sel = +b.dataset.i; if (B.onPick) B.onPick(B.items[B.sel], true); });
  window.addEventListener('wheel', (e) => { if (!B.isOpen) return; e.preventDefault(); e.stopImmediatePropagation(); B.move(e.deltaY > 0 ? 1 : -1); }, { capture: true, passive: false });
  let last = null;
  Object.assign(B, {
    /** items: the owned items to show; cur: id on the line; count(id); teaserOn. */
    open(items, cur, count, teaserOn) {
      B.items = items; B.sel = Math.max(0, items.findIndex((x) => x.id === cur)); B.isOpen = true; last = [cur, count, teaserOn];
      el.classList.add('open'); render(cur, count, teaserOn);
    },
    refresh() { if (B.isOpen && last) render(...last); },
    move(d) { if (!B.items.length) return; B.sel = (B.sel + d + B.items.length) % B.items.length; B.refresh(); },
    close() { B.isOpen = false; el.classList.remove('open'); },
    el,
  });
  Object.defineProperty(B, 'selected', { get: () => B.items[B.sel] ?? null });
  return B;
}

// ------------------------------------------------------------------ gathering bait: dig on wet sand at the water's edge (E)
const DIG_CELL = 5, DIG_MAX = { sandworm: 24, 'hermit-crab': 10 };
export function createBaitGathering({ player, state, world, say = null }) {
  const dug = new Map();   // cell -> day dug (a dug patch refills overnight)
  const G = { can: false, cool: 0, last: null, digs: 0 };
  const tk = () => { const g = state.g; if (!tackleOk(g.tackle)) g.tackle = normalizeTackle(g.tackle); return g.tackle; };
  const toast = (t) => { if (say) say(t); else state.emit('message', t); };
  function spot() {
    const p = player.position, m = player.mode;
    if (m !== 'walk' || !world.groundAt) return false;
    const g = world.groundAt(p.x, p.z);
    if (g < -0.5 || g > 0.3) return false;                               // wet sand only: the strip the waves wash
    if (player.near?.boat || player.near?.dock || player.near?.use) return false;
    const sl = Math.abs(world.groundAt(p.x + 1, p.z) - world.groundAt(p.x - 1, p.z)) + Math.abs(world.groundAt(p.x, p.z + 1) - world.groundAt(p.x, p.z - 1));
    return sl < 0.9;                                                     // not a rocky shelf or a cliff foot
  }
  function dig() {
    const p = player.position, key = Math.round(p.x / DIG_CELL) + ',' + Math.round(p.z / DIG_CELL), day = state.g.day;
    G.cool = 1.2; G.digs++;
    const t = tk();
    if (dug.get(key) === day) { G.last = 'empty'; toast('You already dug here today. Try further along the beach.'); return; }
    dug.set(key, day);
    const r = Math.random(), worms = r < 0.15 ? 0 : 1 + Math.floor(Math.random() * 3), crab = Math.random() < 0.3;
    const got = [];
    if (worms && countOf(t, 'sandworm') < DIG_MAX.sandworm) { addItem(t, 'sandworm', Math.min(worms, DIG_MAX.sandworm - countOf(t, 'sandworm'))); got.push(worms === 1 ? 'a sandworm' : `${worms} sandworms`); }
    if (crab && countOf(t, 'hermit-crab') < DIG_MAX['hermit-crab']) { addItem(t, 'hermit-crab', 1); got.push('a hermit crab'); }
    G.last = got.length ? got.join(' and ') : 'nothing';
    if (got.length) { toast(`You dug up ${G.last}. ${got.length > 1 || worms ? 'They are in your tackle box (hold T).' : ''}`.trim()); state.emit('change'); state.save?.(); }
    else toast(worms || crab ? 'Your tackle box is full of that bait already.' : 'Only sand here. Try a little way along the beach.');
  }
  // wrap player.onInteract / onNear like discoveries.js and crew.js do; a later assignment goes to whoever was there before
  const wrap = (name, mine) => {
    const prev = Object.getOwnPropertyDescriptor(player, name);
    let stored = prev && !prev.get ? prev.value : null;
    const other = () => (prev && prev.get ? prev.get() : stored);
    const fn = (a) => mine(other(), a);
    Object.defineProperty(player, name, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else stored = f; } });
  };
  const DIG = 'E dig for bait';
  wrap('onNear', (other) => { if (other) other(); G.can = spot(); if (G.can && !player.prompt) player.prompt = DIG; });
  wrap('onInteract', (other, t) => {
    if (G.can && player.prompt === DIG && spot()) { if (G.cool <= 0) dig(); return true; }
    return other ? other(t) : false;
  });
  return {
    update(dt) { G.cool = Math.max(0, G.cool - dt); },
    get canDig() { return G.can; },
    dig, spot, G, dug,
  };
}

export { TACKLE, GROUPS };
