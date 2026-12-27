// Tidewright: the racing yacht's spinnaker (yacht.js, RIG_ENTRY.yacht). A big, light, three-cornered sail in radial panels,
// flown from the masthead ahead of the forestay, its windward corner at the end of the pole, a line from each lower corner
// through a block on the rail to the sheet winch on that side.
//
// Nobody handles it: the crew set it when she runs or broad reaches in light to fresh wind under full sail, and hand it when
// she turns up, reefs, lowers sail, anchors, lies alongside, or the wind gets up (stepSpin). It never appears or goes at once:
// the jib rolls up, the pole leaves its chocks for the mast, the sail goes up in a bunch out of its bag, is drawn out by its
// corners and fills; handing it is the same backwards.
//
//   shipyard.js createSailPlan  plan.spin = makeSpin(), stepped with the sails' forces; its pull is plan.spin.pull (SPIN.gain).
//                               It reads only the apparent wind, the speed, the reefs and the hoist, all of which a co-op guest
//                               is sent, so a friend's boat sets hers at the same time with nothing more to send.
//   ship.js refitBoatModel      buildSpin(): only where the yacht asked for it (spec.spin: the player's), never on other boats.
//   ship.js drawExtraRig        drawSpin(): the cloth is one more part of her sails' one mesh (makeSailBatch), the pole and the bag
//                               stay in her hull's mesh (their own vertices are moved) and the lines are in her ropes' mesh, so it
//                               costs no draw call, flying or stowed.
// Boat space: +z bow, +x port, y up. windward: +1 with the wind from port.
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils, D2R = Math.PI / 180;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ───────────────────────────── When it flies ─────────────────────────────
export const SPIN = {
  gain: 0.19,                                    // how much more drive her sails give with it full and drawing in a fresh wind (half of it in light air): 7 % more speed at the most
  set: { twa: 116, awa: 66, wind: [2.4, 10.5], wait: 2.5 },      // set it: true and apparent wind angle (deg) freer than this, true wind (m/s), for this long (s)
  keep: { twa: 106, awa: 57, wind: [1.5, 12.2], wait: 1.6 },     // hand it once she is outside this for that long
  up: 11, down: 9, hurry: 6.5,                   // s: setting it, handing it, and handing it when it is urgent
  curl: [54, 68],                                // deg: apparent wind angles between which it lifts and collapses
  gybe: 2.8,                                     // s: the pole across the foredeck
  pole: [28, 52],                                // deg off the bow: how far forward and how far aft the pole goes
};
// What happens in which part of setting it (S.p, 0 stowed to 1 flying).
const PART = { jib: [0, 0.22], pole: [0.16, 0.42], hoist: [0.36, 0.72], spread: [0.66, 0.88], fill: 0.84 };

export const makeSpin = () => ({ p: 0, want: false, t: 0, fast: false, f: 0, v: 0, w: 1, side: 1, sideT: 0, al: 0.6, awa: 2.5, aws: 0, tws: -1, clock: 0, pull: 0, pop: 0 });

/** One step of it. full: every sail is set with no reef in; st: ocean.js's state (hoist 0..1, broach). Returns what it multiplies the drive by. */
export function stepSpin(S, dt, aws, awa, speed, full, st) {
  if (!(dt > 0)) return 1 + SPIN.gain * S.pull;
  const fwd = Math.cos(awa) * aws - speed, port = Math.sin(awa) * aws, tws = Math.hypot(fwd, port), A = Math.abs(Math.atan2(port, fwd)) / D2R, a = Math.abs(awa) / D2R;
  S.clock += dt; S.tws = S.tws < 0 ? tws : S.tws + (tws - S.tws) * Math.min(1, dt / 2.5);
  const up = full && st.hoist > (S.want ? 0.9 : 0.98) && !(st.broach > 0.4), L = S.want ? SPIN.keep : SPIN.set;
  const ok = up && A > L.twa && a > L.awa && S.tws > L.wind[0] && S.tws < L.wind[1];
  S.t = ok === S.want ? 0 : S.t + dt;
  if (S.want && !ok && (S.t > L.wait || !up || A < 88)) { S.want = false; S.t = 0; S.fast = !up || A < 88; }
  else if (!S.want && ok && S.t > L.wait) { S.want = true; S.t = 0; S.fast = false; }
  if (!S.want && !S.p) { S.pull = S.f = S.v = 0; S.w = S.side = awa >= 0 ? 1 : -1; S.awa = Math.abs(awa); S.aws = aws; return 1; }
  S.p = clamp(S.p + (S.want ? dt / SPIN.up : -dt / (S.fast ? SPIN.hurry : SPIN.down)), 0, 1);
  // which side the pole is on: across once she has gybed, not at every flicker of the wind from dead astern
  const side = awa >= 0 ? 1 : -1;
  if (side !== S.side) { S.sideT += dt; if (S.sideT > (a > 170 ? 1.3 : 0.2)) { S.side = side; S.sideT = 0; } } else S.sideT = 0;
  S.w += clamp(S.side - S.w, -dt * 2 / SPIN.gybe, dt * 2 / SPIN.gybe);
  S.awa += (Math.abs(awa) - S.awa) * Math.min(1, dt * 1.6); S.aws += (aws - S.aws) * Math.min(1, dt * 1.2);
  S.al += (clamp(a - 90, SPIN.pole[0], SPIN.pole[1]) * D2R - S.al) * Math.min(1, dt * 0.9);
  // how full it is: it wants some wind, lifts when she points too high, is half blanketed by the mainsail dead before the wind (more in light air)
  const lee = sstep(166, 178, a) * (0.14 + 0.3 * (1 - sstep(2, 4.5, aws)) * (0.5 + 0.5 * Math.sin(S.clock * 0.83) * Math.sin(S.clock * 0.31 + 1)));
  const to = S.want && S.p > PART.fill ? sstep(0.4, 2.1, aws) * sstep(SPIN.curl[0], SPIN.curl[1], a) * (1 - lee) * (0.62 + 0.38 * S.w * S.w) : 0, f0 = S.f;
  for (let n = Math.ceil(dt / 0.02), h = dt / n; n > 0; n--) { S.v += (15 * (to - S.f) - 4.2 * S.v) * h; S.f = clamp(S.f + S.v * h, 0, 1.2); }   // (a light spring: it overshoots a little as it fills)
  if (f0 < 0.72 && S.f >= 0.72 && S.v > 0.35) S.pop = clamp(0.35 + aws / 14, 0.4, 0.8);   // (boatsound.js: the soft clap of it filling; it puts this back to 0)
  S.pull = sstep(PART.fill, 1, S.p) * clamp(S.f, 0, 1) * (0.5 + 0.5 * sstep(3, 9, S.tws)) * (0.7 + 0.3 * sstep(72, 95, a));
  return 1 + SPIN.gain * S.pull;
}
/** How much of the jib is left out while it is set (1: all of it). */
export const jibLeft = (S) => (S && S.p > 0 ? 1 - sstep(PART.jib[0], PART.jib[1], S.p) : 1);

// ───────────────────────────── The sail and its gear ─────────────────────────────
const ROWS = 24, COLS = 20, W = COLS + 1, NV = (ROWS + 1) * W;
export const SPIN_ROPES = 15;
const GIRTH = 8.5, HEAD_DOWN = 0.32, OFF_STAY = 0.2;   // m: her foot measured round the cloth; its head under the masthead; how far off the forestay it is kept
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LUM = (c) => 0.3 * c.r + 0.55 * c.g + 0.15 * c.b;
/** Its three colours: the cloth between the panels, the panels in her topsides' colour (or her trim's, if she is painted pale), and a gilt or trim accent. */
export function spinColours(C, look, bands) {
  const c = (x) => new THREE.Color(x), base = c(look.sail || '#fbf4e4'), hull = c(C.hull), trim = c(bands), pale = (q) => Math.abs(LUM(q) - LUM(base)) < 0.16;
  const panel = !pale(hull) ? hull : !pale(trim) ? trim : c(LUM(base) > 0.4 ? '#7a2430' : '#fbf4e4'), accent = pale(trim) || trim.equals(panel) ? c('#d8b056') : trim;
  return [base, panel, accent];
}
/**
 * o: { m: her mast (RIG), top: its head (boat y), stay: [foot, head] of the forestay, blocks: [port block on the rail, port winch], colours }.
 * hull: her hull's mesh, with the pole and the bag in it (yacht.js tags 'yachtpole', 'yachtbag'); detail: her small gear's (the bag's neck).
 * Returns { sail (for makeSailBatch), ... } for drawSpin.
 */
export function buildSpin(o, hull, detail) {
  const g = new THREE.BufferGeometry(), sr = new Float32Array(NV * 2), idx = [];
  for (let i = 0, k = 0; i <= ROWS; i++) for (let j = 0; j <= COLS; j++, k += 2) { sr[k] = i / ROWS; sr[k + 1] = j / COLS; }
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) { const a = i * W + j; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NV * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
  g.setAttribute('aSail', new THREE.BufferAttribute(sr, 2)); g.setIndex(idx); g.userData.gridV = NV;
  const [base, panel, acc] = o.colours;
  // (the accent travels in numbers this cloth has no use for: its ties, its reef marks (under 0.5: none) and the part of the pattern's number after 4: SAIL_FRAG_GLSL)
  const sail = { geometry: g, material: { color: base }, userData: { band: panel, sailK: [8, acc.r, acc.g * 0.49, 2, 4 + acc.b * 0.9] }, visible: false, layers: new THREE.Layers(), tail: true };
  const range = (mesh, name) => { const P = mesh.userData.parts || [], i = P.findIndex((q) => q[0] === name); if (i < 0) return null;
    const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, a = P[i][1] * 3, b = (i + 1 < P.length ? P[i + 1][1] : p.count) * 3;
    return { p, n, o: a, p0: p.array.slice(a, b), q0: n.array.slice(a, b) }; };
  const pole = range(hull, 'yachtpole'), bag = range(hull, 'yachtbag'), neck = range(detail, 'yachtbag');
  // the pole as it lies in its chocks: its after end and which way it points
  const P = pole.p0; let lo = 1e9, hi = -1e9; const a = v3(), b = v3();
  for (let i = 2; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
  let na = 0, nb = 0; for (let i = 0; i < P.length; i += 3) { if (P[i + 2] < lo + 0.05) { a.x += P[i]; a.y += P[i + 1]; a.z += P[i + 2]; na++; } if (P[i + 2] > hi - 0.05) { b.x += P[i]; b.y += P[i + 1]; b.z += P[i + 2]; nb++; } }
  a.divideScalar(na); b.divideScalar(nb);
  let by = 1e9, bx = 0, bz = 0; for (let i = 0; i < bag.p0.length; i += 3) { bx += bag.p0[i]; by = Math.min(by, bag.p0[i + 1]); bz += bag.p0[i + 2]; } bx /= bag.p0.length / 3; bz /= bag.p0.length / 3;
  let bt = -1e9; for (let i = 1; i < bag.p0.length; i += 3) bt = Math.max(bt, bag.p0[i]);
  const len = a.distanceTo(b), ring = v3(0, o.m.y + 0.72, o.m.z + 0.23), [sa, sb] = o.stay, k = (sb.z - sa.z) / (sb.y - sa.y), face = o.m.z + 0.1, stayZ = (y) => Math.max(face, sa.z + (y - sa.y) * k);   // (her forestay ends at the hounds: above it the sail keeps ahead of the mast)
  const yH = o.top - HEAD_DOWN, head = v3(0, yH, stayZ(yH) + 0.17);
  const way = [v3(bx, bt - 0.05, bz), v3(bx + 0.22, bt + 0.3, bz + 0.9), v3(bx + 0.24, bt + 0.85, stayZ(bt + 0.85) + 0.45), v3(0.3, 3.7, stayZ(3.7) + 0.7), head];
  // her hull's mesh reaches as far as the pole does now, so it is not left out of the picture while the pole is in it
  hull.geometry.computeBoundingSphere(); { const s = hull.geometry.boundingSphere, r = ring.z + len; for (const x of [-len, len]) s.radius = Math.max(s.radius, s.center.distanceTo(v3(x * 0.8, ring.y + 0.3, ring.z + len * 0.62)), s.center.distanceTo(v3(0, ring.y + 0.3, r))); }
  return { sail, pole, bag, neck, a, len, d: b.sub(a).normalize(), ring, head, stayZ, way, blocks: o.blocks, masthead: v3(0, o.top - 0.08, o.m.z + 0.12), down: v3(0, o.deckY(6.25) + 0.03, 6.25),
    end: v3(), P: v3(), S: v3(), is: -1, bagIs: 0 };
}
const touch = (r) => { for (const q of [r.p, r.n]) { if (!q.updateRanges.some((k) => k.start === r.o)) q.addUpdateRange(r.o, r.p0.length); q.needsUpdate = true; } };   // (once until it is sent, however many frames pass before she is drawn)
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qI = new THREE.Quaternion(), vA = v3(), vB = v3(), vC = v3(), eU = v3(), eA = v3(), eN = v3(), mid = v3(), row = v3(), chord = v3(), qPt = v3(), qP2 = v3();
const ease = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };

// The pole, moved whole: from its chocks up and forward to the ring on the mast, then out to windward (w: 1 to port, -1 to starboard).
function setPole(X, e, w, al) {
  const e1 = ease(e / 0.3), e2 = ease((e - 0.22) / 0.78), an = w * al;
  vB.set(Math.sin(an), 0.045 + 0.02 * Math.abs(w), Math.cos(an)).normalize();
  qB.setFromUnitVectors(X.d, vB); qA.copy(qI).slerp(qB, e2);
  vA.copy(X.a); vA.y += 0.5 * e1; vA.lerp(X.ring, e2);
  X.end.copy(X.d).applyQuaternion(qA).multiplyScalar(X.len).add(vA);
  const key = e <= 0 ? 0 : 1 + X.end.x * 91.7 + X.end.y * 37.1 + X.end.z * 13.3 + vA.x * 7.7 + vA.y * 3.1;
  if (Math.abs(key - X.is) < 1e-3) return; X.is = key;
  const { p, n, o, p0, q0 } = X.pole, A = p.array, N = n.array;
  for (let i = 0; i < p0.length; i += 3) {
    if (e <= 0) { for (let c = 0; c < 3; c++) { A[o + i + c] = p0[i + c]; N[o + i + c] = q0[i + c]; } continue; }
    vC.set(p0[i], p0[i + 1], p0[i + 2]).sub(X.a).applyQuaternion(qA).add(vA); A[o + i] = vC.x; A[o + i + 1] = vC.y; A[o + i + 2] = vC.z;
    vC.set(q0[i], q0[i + 1], q0[i + 2]).applyQuaternion(qA); N[o + i] = vC.x; N[o + i + 1] = vC.y; N[o + i + 2] = vC.z;
  }
  touch(X.pole);
}
// The bag, emptied as the sail goes up (e: 0 full, 1 empty and flat), its neck open.
function setBag(X, e) {
  if (Math.abs(e - X.bagIs) < 1e-3 && (e > 0 || !X.bagIs)) return; X.bagIs = e;
  const y0 = X.way[0].y - 0.3, k = 1 - 0.62 * e;
  for (const r of [X.bag, X.neck]) { if (!r) continue; const A = r.p.array, { o, p0 } = r, s = r === X.neck ? 1 - e : 1;   // (the lashing round its neck comes off)
    for (let i = 0; i < p0.length; i += 3) { A[o + i] = X.way[0].x + (p0[i] - X.way[0].x) * s; A[o + i + 1] = y0 + (p0[i + 1] - y0) * k; A[o + i + 2] = X.way[0].z + (p0[i + 2] - X.way[0].z) * s; }
    touch(r); }
}
// The way it goes up: out of the bag, round outside the forestay to port, and up ahead of it to the masthead. s: 0 in the bag, 1 at the masthead.
const KN = [0, 0.07, 0.14, 0.22, 1];
function wayAt(X, s, out) {
  let i = 0; while (i < 3 && s > KN[i + 1]) i++;
  const u = clamp((s - KN[i]) / (KN[i + 1] - KN[i]), 0, 1); out.lerpVectors(X.way[i], X.way[i + 1], u);
  if (i === 3) { const b = Math.sin(Math.PI * u); out.z += 0.45 * b; out.x += 0.12 * Math.min(1, 5 * (1 - u)) * b; }
  return out;
}

/** Every frame, after her other sails are shaped. S: plan.spin (or null: stowed). R: her ropes, or null (too far off). Moves the cloth, the pole and the bag. */
export function drawSpin(X, S, t, R) {
  const p = S ? S.p : 0;
  if (!(p > 0)) { if (X.sail.visible || X.is) { X.sail.visible = false; setPole(X, 0, 1, 0.6); setBag(X, 0); } return; }
  const out = clamp((p - PART.pole[0]) / (PART.pole[1] - PART.pole[0]), 0, 1), hoist = clamp((p - PART.hoist[0]) / (PART.hoist[1] - PART.hoist[0]), 0, 1), up = ease(hoist), sp = clamp((p - PART.spread[0]) / (PART.spread[1] - PART.spread[0]), 0, 1);
  const a = S.awa / D2R, w = S.w, att = sstep(0.55, 0.96, Math.abs(w)), f = Math.max(S.f, 0.32), gust = clamp(S.aws / 6, 0.35, 1.2);
  setPole(X, out, w, S.al); setBag(X, ease(hoist * 2.2));
  X.sail.visible = hoist > 0;
  if (R && out > 0) {   // the pole's lift, led down the mast and out to it, and its downhaul from the deck: made fast to it in its chocks, then they go with it
    const k = 0.86, s = ease(out / 0.24), z = X.ring.z - 0.06, top = X.ring.y + 5.4; vA.copy(X.a); vA.y += 0.5 * ease(out / 0.3); vA.lerp(X.ring, ease((out - 0.22) / 0.78)).lerp(X.end, k);
    R.seg(lerp(0, vA.x, s), lerp(X.ring.y + 0.4, vA.y + 0.035, s), lerp(z, vA.z, s), 0, top, z, 0.007); R.seg(lerp(X.down.x, vA.x, s), lerp(X.down.y, vA.y - 0.035, s), lerp(X.down.z, vA.z, s), X.down.x, X.down.y, X.down.z, 0.007);
  }
  if (!X.sail.visible) return;
  // The two lower corners: the windward one at the pole's end, the leeward one flying free on its sheet; both free while the pole crosses.
  const full = sstep(0.3, 1, S.f), br = 0.06 * gust * Math.sin(t * 0.9) + 0.03 * Math.sin(t * 2.3 + 1);
  for (const s of [1, -1]) {
    const c = s > 0 ? X.P : X.S, reach = 1 - sstep(80, 165, a);
    c.set(s * 2.9, 3.05, 6.7);
    if (s * w > 0) c.lerp(vA.copy(X.end).setY(X.end.y + 0.1), att);
    else c.lerp(vA.set(s * (3.25 - 0.3 * reach) * (0.86 + 0.14 * full), 3.05 - 0.35 * (1 - full) + br, lerp(6.35, 5.15, reach) + 0.4 * br), att);
  }
  const arr = X.sail.geometry.attributes.position.array;
  eA.subVectors(X.S, X.P); const c0 = eA.length(); eA.divideScalar(c0); mid.addVectors(X.P, X.S).multiplyScalar(0.5); eU.subVectors(X.head, mid).normalize(); eN.crossVectors(eU, eA).normalize();
  // half the turn of the foot round its arc, from its girth and how far apart its corners are: sin(phi) / phi = chord / girth
  let ph = 1.4; const q = clamp(c0 / GIRTH, 0.3, 0.97); for (let i = 0; i < 6; i++) ph = clamp(ph - (Math.sin(ph) - q * ph) / (Math.cos(ph) - q), 0.25, 2.2);
  const slack = 1 - clamp(S.f, 0, 1), curl = (0.35 + 1.5 * (1 - sstep(60, 82, a))) * gust * att;
  for (let i = 0, o = 0; i <= ROWS; i++) {
    const v = i / ROWS, hw = 0.5 * c0 * Math.pow(Math.max(0, 1 - Math.pow(v, 2.5)), 0.62) * (1 + 0.12 * Math.sin(Math.PI * v)), phi = lerp(ph, 1.28, sstep(0, 0.75, v)), sn = Math.sin(phi), cs = Math.cos(phi);
    row.lerpVectors(mid, X.head, v); const bow = 1.25 * Math.sin(Math.PI * Math.pow(v, 0.85)) * f;
    const spv = ease((sp - 0.35 * v) / 0.65), sPath = clamp(up * 1.0 - (1 - v) * 0.78 * Math.min(1, up * 1.3), 0, 1), clear = sstep(0.1, 0.2, sPath);
    wayAt(X, sPath, qPt); const rb = 0.05 + 0.13 * sstep(0, 0.12, sPath) * (1 - 0.6 * v);
    qPt.x += 0.1 * sstep(0.2, 0.5, sPath) * (1 - v) * (0.5 + 0.5 * Math.sin(t * 5 - v * 7)) * gust;
    for (let j = 0; j <= COLS; j++, o += 3) {
      const u = j / COLS, th = (2 * u - 1) * phi, x = hw * Math.sin(th) / sn, wu = w >= 0 ? u : 1 - u;   // (wu: 0 at the windward edge)
      let d = hw * (Math.cos(th) - cs) / sn * f + bow;
      // it breathes; the luff curls over at the shoulder and rolls back out; with the wind gone out of it the cloth hangs in folds
      const edge = Math.max(0, 1 - wu / 0.24), sh = Math.sin(Math.PI * clamp((v - 0.12) / 0.8, 0, 1));
      d += 0.1 * gust * f * Math.sin(t * 1.35 - 2.2 * v) * Math.sin(Math.PI * u) * sh;
      const c = edge * edge * sh * curl * (0.32 + 0.3 * Math.sin(t * 1.1 + 2.6 * v) + 0.12 * Math.sin(t * 3.7 - 5 * v));
      let ex = x + (w >= 0 ? 1 : -1) * 0.55 * Math.max(0, c);
      d -= 0.35 * c;
      if (slack > 0.01) { const fold = slack * sh * Math.sin(Math.PI * u); d += fold * (0.3 * Math.sin(u * 19 + 3 * v - t * 3.1) + 0.16 * Math.sin(u * 31 - v * 9 + t * 6.7)); ex *= 1 - 0.1 * slack * sh; }
      const dy = -0.55 * (1 - Math.pow(2 * u - 1, 2)) * Math.pow(1 - v, 5) - 0.5 * slack * sh * Math.sin(Math.PI * u);
      let px = row.x + eA.x * ex + eN.x * d, py = row.y + eA.y * ex + eN.y * d + dy, pz = row.z + eA.z * ex + eN.z * d;
      if (spv < 1) {   // still a bunch: folded on itself, going up
        const g = u * Math.PI * 7, bx = qPt.x + rb * (1.6 * (0.5 - u) + 0.35 * Math.cos(g)), bz = qPt.z + rb * 0.9 * Math.sin(g + v * 9), by = qPt.y;
        px = lerp(bx, px, spv); py = lerp(by, py, spv); pz = lerp(bz, pz, spv);
      }
      // never through the forestay and the jib rolled round it: where the wind goes out of it, it lies against them
      const need = X.stayZ(py) + OFF_STAY - 0.9 * Math.max(0, Math.abs(px) - 0.45), g = pz - need;
      if (g < 0.25 && clear > 0) pz += clear * ((g < -0.25 ? 0 : (g + 0.25) * (g + 0.25)) - g);
      arr[o] = px; arr[o + 1] = py; arr[o + 2] = pz;
    }
  }
  normals(X.sail.geometry);
  if (!R) return;
  // A line from each lower corner to its block on the rail, and on to the winch; the halyard down to the head of it while it goes up.
  const slackR = 0.05 + 0.35 * (1 - full);
  for (const s of [1, -1]) {
    const k = s > 0 ? 0 : COLS * 3, [b, h] = X.blocks, wind = s * w > 0;
    R.sag(arr[k], arr[k + 1], arr[k + 2], s * b.x, b.y, b.z, wind ? 0.04 : slackR, 0.009, 4); R.seg(s * b.x, b.y - 0.01, b.z - 0.02, s * h.x, h.y, h.z, 0.009);
  }
  const top = (ROWS * W + (COLS >> 1)) * 3; if (up < 0.995) R.seg(arr[top], arr[top + 1], arr[top + 2], X.masthead.x, X.masthead.y, X.masthead.z + 0.05, 0.007);
}
function normals(g) {
  const P = g.attributes.position.array, N = g.attributes.normal.array;
  for (let i = 0; i <= ROWS; i++) { const i0 = Math.max(0, i - 1) * W, i1 = Math.min(ROWS, i + 1) * W;
    for (let j = 0; j <= COLS; j++) {
      const o = (i * W + j) * 3, l = (i * W + Math.max(0, j - 1)) * 3, r = (i * W + Math.min(COLS, j + 1)) * 3, d = (i0 + j) * 3, u = (i1 + j) * 3;
      const ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[u] - P[d], by = P[u + 1] - P[d + 1], bz = P[u + 2] - P[d + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, L = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (L > 1e-9) { N[o] = nx / L; N[o + 1] = ny / L; N[o + 2] = nz / L; } else if (i) { N[o] = N[o - W * 3]; N[o + 1] = N[o + 1 - W * 3]; N[o + 2] = N[o + 2 - W * 3]; } else { N[o] = 0; N[o + 1] = 0; N[o + 2] = -1; }
    } }
}
