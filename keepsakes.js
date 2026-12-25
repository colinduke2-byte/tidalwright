// Tidewright: what the people aboard have put down. Every boat has two or three small things of her own, in a place where they
// would lie dry and out of the way, and they say who sails her: the sloop's shells and hand line, the dinghy's hand line, the
// smack's boots by the hatch, the junk's teapot. Near only (the detail batch, so no draw call), clear of every fit-out, of the
// helm, the seats and the walked deck, and lashed or in chocks where they would slide.
//   buildKeepsakes(D, tier, V)   D: ship.js makeBatch(); V: its vector
// Places: [what, x, y (the top of what it stands on), z, turn (rad), size, tilt (rad, to the camber of the roof it stands on)].
import * as THREE from 'three';

const WOOD = '#9a6a43', PALE = '#d9ad7a', BRASS = '#d0a548', ROPE = '#f1e6c8', DARK = '#3b3631', BLUE = '#2f5d8a', RED = '#c8452f', CREAM = '#f4eedc', STRAW = '#e2c27a', PINK = '#e8a58e', SHELL = '#ead9c0', GREEN = '#4f8a4a', TERRA = '#b8623c', STEEL = '#cfd6da';
const PUT = {
  0: [['spy', 0.26, 0.824, -2.73, 1.5708], ['line', -0.24, 1.278, 1.29, 1.3, 1, 0.076], ['conch', -0.2, 1.29, 0.88, 0.8, 1, 0.057]],
  1: [['box', -0.67, 1.333, 0.6, 0, 1, 0.117], ['spy', 0.68, 1.328, 0.62, 0, 1, -0.139], ['conch', 0.67, 1.339, 1.2, 0.5, 1, -0.139], ['cloth', -0.67, 1.333, 1.2, 0, 1, 0.117]],
  2: [['herbs', -0.75, 1.311, 0.3, 0, 1, 0.118], ['book', 0.76, 1.31, -0.3, 0.3, 1, -0.118], ['spy', 0.76, 1.31, 0.3, 0, 1, -0.118], ['mug', -0.72, 1.315, -0.32, 0.6, 1, 0.118]],
  3: [['spy', -0.72, 1.58, 0.02, 0, 1, 0.115], ['box', 0.76, 1.5755, 0.02, 0, 1, -0.115], ['herbs', 0.74, 1.578, 0.34, 0, 1, -0.115], ['book', -0.72, 1.58, 0.36, 0.3, 1, 0.115]],   // (the last number: tilted to the camber of a wide roof)
  4: [['line', 0.36, 0.33, -2.68, 1.2], ['conch', -0.24, 0.343, -2.95, 2.4, 0.9]],
  5: [['line', 0.3, 0.37, -2.69, 0.4], ['knife', -0.3, 0.376, -2.7, 0.2], ['conch', -0.6, 0.385, -2.86, 0.9]],
  6: [['boots', -0.74, 1.306, 0.02, 0.2, 1, 0.118], ['knife', 0.76, 1.298, 0.02, 0.1, 1, -0.118], ['mug', -0.72, 1.303, 0.6, 0.6, 1, 0.118], ['line', 0.76, 1.298, 0.6, 1.3, 1, -0.118]],
  7: [['mask', -0.7, 1.235, 1.2, 0.3, 1, 0.117], ['conch', 0.69, 1.242, 1.2, 0.5, 1, -0.131], ['cloth', -0.7, 1.232, 1.82, 0, 1, 0.131], ['mask', 0.69, 1.233, 1.82, -0.3, 1, -0.131]],
  8: [['mask', -0.5, 1.641, -0.02, 0.3], ['cloth', 0.48, 1.645, -0.02, 0], ['herbs', -2.32, 1.239, 0.3, 0], ['conch', 2.3, 1.246, 0.3, 0.5]],
  9: [['boots', -0.76, 1.625, 0.0, 0.2, 1, 0.119], ['box', 0.71, 1.629, 0.0, 0, 1, -0.119], ['mug', -0.72, 1.6245, 0.32, 0.6, 1, 0.119], ['book', 0.73, 1.626, 0.3, 0.3, 1, -0.119]],
  10: [['hat', -0.06, 1.251, -0.035, 0], ['cloth', 0.08, 1.251, -0.32, 1.5708]],
  11: [['tea', -0.92, 1.619, 0.02, 0, 1, 0.1], ['herbs', 0.92, 1.619, 0.02, 0, 1, -0.1], ['conch', -0.92, 1.628, 0.36, 0.6, 1, 0.1], ['hat', 0.9, 1.621, 0.47, 0, 1, -0.1]],
  12: [['spy', -0.5, 2.277, -0.26, 0, 1, 0.068], ['box', 0.5, 2.277, -0.28, 0, 1, -0.068]],
  13: [['shelf', 0.98, 4.375, -0.47], ['spy', 1.1, 4.392, -0.56, 1.5708], ['mug', 0.8, 4.392, -0.558, 0]],
  14: [['line', -0.22, 0.594, 1.31, 1.4], ['nuts', 0.2, 0.594, 1.31, 0.3]],
  15: [['cloth', -0.5, 0.414, 0.1, 1.57], ['knife', 0.5, 0.414, 0.1, 1.4], ['line', 0.24, 0.414, -2.13, 1.4]],
};

const MAKE = {
  // a hand line on its wooden frame, the hook stuck in its cork
  line(D, V, s) {
    for (const z of [-0.095, 0.095]) D.box(0.105 * s, 0.022, 0.022, WOOD, 0, 0.022, z);
    D.geo(new THREE.CylinderGeometry(0.036, 0.036, 0.15, 6, 1, true), '#5fa39a', D.at(0, 0.022, 0, Math.PI / 2, 0, 0, 1, 1, 0.55));
    D.rod(V(0.02, 0.05, -0.03), V(0.035, 0.05, 0.035), 0.013, 0.01, RED, 5, true);
    D.rod(V(0.035, 0.05, 0.03), V(0.06, 0.01, 0.12), 0.003, 0.003, ROPE, 3);
  },
  // a big pink conch
  conch(D, V, s) {
    const c = 0.045 * s, q = V(0, c * 0.9, 0);
    D.rod(q.clone().add(V(0, 0, -0.01 * s)), q.clone().add(V(0, -0.012 * s, 0.1 * s)), 0.05 * s, 0.008, SHELL, 7);
    D.rod(q.clone().add(V(0, 0, -0.01 * s)), q.clone().add(V(0, 0.008 * s, -0.045 * s)), 0.05 * s, 0.026 * s, SHELL, 7); D.rod(q.clone().add(V(0, 0.008 * s, -0.045 * s)), q.clone().add(V(0, 0.014 * s, -0.085 * s)), 0.03 * s, 0.002, '#d9bfa0', 6);
    D.quad(V(0.035 * s, 0.076 * s, -0.03 * s), V(0.085 * s, 0.05 * s, -0.02 * s), V(0.06 * s, 0.012 * s, 0.055 * s), V(0.02 * s, 0.05 * s, 0.075 * s), PINK);   // the flared lip
    for (const a of [-0.7, 0.1, 0.9]) D.rod(q.clone().add(V(Math.sin(a) * 0.04 * s, Math.cos(a) * 0.04 * s, -0.018 * s)), q.clone().add(V(Math.sin(a) * 0.066 * s, Math.cos(a) * 0.066 * s, -0.026 * s)), 0.011 * s, 0.001, '#d9bfa0', 3);
  },
  // a spyglass in two chocks
  spy(D, V) {
    const y = 0.047, r = (z0, z1, a, b, c, k) => D.rod(V(0, y, z0), V(0, y, z1), a, b, c, 7, k);
    for (const z of [-0.09, 0.1]) { D.box(0.075, 0.026, 0.022, WOOD, 0, 0.012, z); }
    r(-0.17, -0.06, 0.02, 0.02, BRASS, true); r(-0.06, 0.03, 0.025, 0.025, BRASS); r(0.03, 0.16, 0.031, 0.031, '#7a3a2a'); r(0.16, 0.185, 0.036, 0.036, BRASS, true);
  },
  // the sextant's box, with its brass corners and handle
  box(D, V) {
    D.box(0.2, 0.085, 0.18, '#8a5a34', 0, 0.042, 0); D.box(0.208, 0.03, 0.188, WOOD, 0, 0.098, 0); D.box(0.024, 0.034, 0.008, BRASS, 0, 0.082, -0.096); for (const x of [-0.094, 0.094]) D.box(0.026, 0.012, 0.194, BRASS, x, 0.108, 0);
    D.rod(V(-0.04, 0.122, 0), V(0.04, 0.122, 0), 0.008, 0.008, BRASS, 4); for (const x of [-0.04, 0.04]) D.rod(V(x, 0.108, 0), V(x, 0.122, 0), 0.007, 0.007, BRASS, 4);
  },
  // a striped blanket or towel, folded, a cord round it
  cloth(D) {
    D.box(0.2, 0.03, 0.27, BLUE, 0, 0.015, 0); D.box(0.194, 0.028, 0.262, CREAM, 0.002, 0.043, 0); D.box(0.196, 0.024, 0.05, RED, 0.002, 0.047, 0.07); D.box(0.206, 0.064, 0.012, ROPE, 0, 0.03, -0.04);
  },
  // a book left open, face up, a stone on the page
  book(D, V) {
    D.box(0.23, 0.01, 0.16, '#7a3a2a', 0, 0.006, 0); for (const k of [-1, 1]) D.box(0.106, 0.012, 0.148, CREAM, k * 0.054, 0.018, 0, 0, 0, k * -0.09);
    D.geo(new THREE.SphereGeometry(0.022, 6, 3), '#8d9296', D.at(0.055, 0.03, 0.03, 0, 0, 0, 1.3, 0.7, 1));
  },
  // an enamel mug in a small fiddled tray
  mug(D, V) {
    D.box(0.17, 0.012, 0.13, WOOD, 0, 0.006, 0); for (const k of [-1, 1]) { D.box(0.17, 0.03, 0.01, PALE, 0, 0.018, k * 0.062); D.box(0.01, 0.03, 0.13, PALE, k * 0.082, 0.018, 0); }
    D.geo(new THREE.CylinderGeometry(0.037, 0.034, 0.075, 8, 1, true), CREAM, D.at(-0.025, 0.05, 0)); D.geo(new THREE.CylinderGeometry(0.039, 0.039, 0.007, 8, 1, true), BLUE, D.at(-0.025, 0.086, 0)); D.geo(new THREE.CircleGeometry(0.035, 8), '#4a2f1c', D.at(-0.025, 0.07, 0, -Math.PI / 2, 0, 0));
    const h = [V(0.01, 0.072, 0), V(0.034, 0.064, 0), V(0.034, 0.038, 0), V(0.01, 0.03, 0)]; for (let i = 0; i < 3; i++) D.rod(h[i], h[i + 1], 0.005, 0.005, BLUE, 3);
  },
  // herbs in a trough, lashed down
  herbs(D, V) {
    D.box(0.13, 0.085, 0.4, TERRA, 0, 0.042, 0); D.box(0.142, 0.016, 0.412, WOOD, 0, 0.08, 0); D.box(0.112, 0.01, 0.38, '#4a3626', 0, 0.086, 0); for (const z of [-0.14, 0.14]) D.box(0.148, 0.05, 0.012, ROPE, 0, 0.025, z);
    for (let i = 0; i < 5; i++) { const z = (i - 2) * 0.078, c = i % 2 ? GREEN : '#6fa05a', H = 0.09 + 0.025 * ((i * 7) % 3); for (let k = 0; k < 4; k++) { const a = k * 1.57 + i, u = V(Math.cos(a), 0, Math.sin(a)), w = V(-u.z, 0, u.x); const b = V(0, 0.09, z); D.tri(b.clone().addScaledVector(w, 0.022), b.clone().addScaledVector(w, -0.022), b.clone().addScaledVector(u, 0.052).add(V(0, H, 0)), c); } }
  },
  // sea boots, one fallen over
  boots(D, V) {
    const leg = (a, b) => D.rod(a, b, 0.04, 0.05, '#4a3f38', 7); leg(V(-0.05, 0.04, 0), V(-0.05, 0.21, -0.01)); D.box(0.075, 0.05, 0.16, '#4a3f38', -0.05, 0.03, 0.04); D.box(0.08, 0.014, 0.17, '#8a5a34', -0.05, 0.007, 0.04);
    D.geo(new THREE.CircleGeometry(0.047, 7), '#1f1a17', D.at(-0.05, 0.2, -0.01, -Math.PI / 2, 0, 0));
    leg(V(0.05, 0.045, 0.06), V(0.075, 0.05, -0.11)); D.box(0.05, 0.16, 0.075, '#4a3f38', 0.052, 0.08, 0.085, 0.1, 0, 0.1);
  },
  // the bait board and the knife on it
  knife(D, V) {
    D.box(0.2, 0.02, 0.27, PALE, 0, 0.01, 0); D.box(0.02, 0.016, 0.1, DARK, 0.03, 0.027, -0.07, 0, 0.25, 0); D.tri(V(0.002, 0.024, -0.02), V(0.03, 0.024, -0.025), V(0.05, 0.024, 0.115), STEEL); D.box(0.012, 0.024, 0.27, WOOD, -0.095, 0.022, 0);
    for (const z of [0.03, 0.075]) D.box(0.05, 0.012, 0.028, '#d98a7a', -0.04, 0.026, z, 0, 0.3, 0);
  },
  // a diver's mask and its snorkel
  mask(D, V) {
    D.rod(V(0, 0.062, -0.03), V(0, 0.096, 0.02), 0.075, 0.08, '#2c2f33', 8); D.geo(new THREE.CircleGeometry(0.077, 8), '#8fd0d8', D.at(0, 0.095, 0.019, -Math.PI / 2 + 0.98, 0, 0)); D.rod(V(-0.08, 0.018, -0.12), V(-0.08, 0.018, 0.12), 0.013, 0.013, RED, 5, true); D.rod(V(-0.08, 0.018, 0.12), V(-0.03, 0.018, 0.16), 0.013, 0.015, '#2c2f33', 5, true);
    D.box(0.17, 0.012, 0.022, '#2c2f33', 0, 0.012, -0.075);
  },
  // a sun hat, its cord made fast
  hat(D, V) {
    D.geo(new THREE.CylinderGeometry(0.165, 0.175, 0.012, 11), STRAW, D.at(0, 0.008, 0)); D.geo(new THREE.CylinderGeometry(0.075, 0.09, 0.08, 9), STRAW, D.at(0, 0.052, 0)); D.geo(new THREE.CylinderGeometry(0.091, 0.094, 0.022, 9, 1, true), BLUE, D.at(0, 0.026, 0));
  },
  // the teapot and two cups on a tray
  tea(D, V) {
    D.box(0.2, 0.014, 0.28, '#6a2f24', 0, 0.007, 0); for (const k of [-1, 1]) D.box(0.2, 0.026, 0.01, BRASS, 0, 0.015, k * 0.137);
    D.geo(new THREE.SphereGeometry(0.058, 8, 5), '#5f8fa8', D.at(0, 0.062, -0.05, 0, 0, 0, 1, 0.82, 1)); D.geo(new THREE.CylinderGeometry(0.012, 0.03, 0.016, 7), CREAM, D.at(0, 0.112, -0.05)); D.rod(V(0, 0.055, 0.0), V(0, 0.095, 0.045), 0.014, 0.008, '#5f8fa8', 5);
    const h = [V(0, 0.1, -0.02), V(0, 0.15, -0.035), V(0, 0.15, -0.075), V(0, 0.1, -0.09)]; for (let i = 0; i < 3; i++) D.rod(h[i], h[i + 1], 0.005, 0.005, BRASS, 3);
    for (const x of [-0.05, 0.05]) D.geo(new THREE.CylinderGeometry(0.026, 0.017, 0.035, 7), CREAM, D.at(x, 0.031, 0.09));
  },
  // the mates' shelf by the door: a board on two brackets against the wall (z 0), a rail along its edge
  shelf(D, V) {
    D.box(0.66, 0.018, 0.17, WOOD, 0, 0.006, -0.088); D.box(0.66, 0.016, 0.012, BRASS, 0, 0.046, -0.168); for (const x of [-0.32, 0, 0.32]) D.box(0.012, 0.03, 0.012, BRASS, x, 0.03, -0.168);
    for (const x of [-0.24, 0.24]) { D.box(0.024, 0.15, 0.02, WOOD, x, -0.078, -0.012); D.rod(V(x, -0.14, -0.018), V(x, -0.004, -0.145), 0.011, 0.011, WOOD, 4); }
  },
  // two green coconuts, one opened to drink from
  nuts(D, V) {
    D.geo(new THREE.SphereGeometry(0.06, 6, 4), '#7f9a4a', D.at(-0.05, 0.055, 0, 0.3, 0, 0, 1, 1, 1.12)); D.geo(new THREE.CylinderGeometry(0.034, 0.055, 0.075, 7, 1, true), '#8a6a3a', D.at(0.075, 0.037, 0.02)); D.geo(new THREE.CircleGeometry(0.035, 7), CREAM, D.at(0.075, 0.073, 0.02, -Math.PI / 2, 0, 0));
  },
};
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4();
export function buildKeepsakes(D, tier, V) {
  for (const [what, x, y, z, ry = 0, s = 1, lean = 0] of PUT[tier] || []) { D.tag('keep-' + what); D.xform(_m.makeRotationZ(lean).multiply(_r.makeRotationY(ry)).setPosition(x, y, z).clone()); MAKE[what](D, V, s); D.xform(null); }
}
