// Tidewright: gear a crew takes in when she gets under way and puts out again when she lies still: the fenders over her side
// and the swim ladder on her boarding platform; the platform itself is hoisted a step clear of her wash.
// The pieces stay in the meshes they were built in (no draw call and no shader of their own). hang() marks which vertices belong to a
// piece and how it moves; while it moves (about a second) those vertices alone are written again and sent to the card.
// As built everything is out, which is what the tests and the plans of her sides (ladders.js, partboxes.js) are made from: stowRest().
import * as THREE from 'three';

const { clamp } = THREE.MathUtils, ease = (x) => x * x * (3 - 2 * x);
const TIME = { fender: 1.3, ladder: 1.1, lift: 1.1 };
export const STOW = { in: 1.3, out: 0.7, lift: 0.17, short: 0.42 };   // under way above `in` m/s, lying still below `out` (between them she stays as she is)

/** What build() adds to batch B is one piece. fender: at = its place on the rail. ladder: at = the hinge at its head (y, z).
 *  lift: at = a function of a vertex, 0..1, how much of the hoist it takes
 *  (a strut's foot stays on the hull); at.up: how high, m (else STOW.lift); at.dz: how far aft it goes as it rises (a raked transom). */
export function hang(B, kind, at, build) { const n0 = B.triangles * 3; build(); if (B.triangles * 3 > n0) (B.hung || (B.hung = [])).push({ kind, at, n0, n1: B.triangles * 3 }); }

/** The boat's stowable pieces, from the batches they were built in: [[batch, mesh], …]. null when she has none. */
export function stowOf(pairs) {
  const P = [];
  for (const [B, mesh] of pairs) for (const h of B.hung || []) {
    const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, a = h.n0 * 3, b = h.n1 * 3;
    P.push({ ...h, p, n, p0: p.array.slice(a, b), q0: n.array.slice(a, b), is: 0 });
  }
  return P.length ? { P, t: { fender: 0, ladder: 0, lift: 0 }, set: false } : null;
}

// Piece h drawn at u (0 out, 1 stowed).
function place(h, u) {
  if (h.is === u) return; h.is = u;
  const A = h.p.array, N = h.n.array, { p0, q0, at } = h, o = h.n0 * 3, e = ease(u);
  if (h.kind === 'fender') {   // hauled up hand over hand to the rail, in over it, and away below the bulwark
    const up = ease(clamp(u / 0.65, 0, 1)), s = 1 - ease(clamp((u - 0.55) / 0.45, 0, 1)), dy = up * 0.42;
    for (let i = 0; i < p0.length; i += 3) for (let k = 0; k < 3; k++) A[o + i + k] = at[k] + (p0[i + k] + (k === 1 ? dy : 0) - at[k]) * s;
  } else if (h.kind === 'ladder') {   // its sections slide up into each other, then it swings up and over to stand on the platform's edge
    const k = 1 - (1 - STOW.short) * ease(clamp(u / 0.45, 0, 1)), a = 3.32 * ease(clamp((u - 0.35) / 0.65, 0, 1)), c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < p0.length; i += 3) {
      const y = (p0[i + 1] - at[1]) * k, z = p0[i + 2] - at[2];
      A[o + i] = p0[i]; A[o + i + 1] = at[1] + y * c - z * s + (at[3] || 0) * e; A[o + i + 2] = at[2] + y * s + z * c + (at[4] || 0) * e;
      N[o + i] = q0[i]; N[o + i + 1] = q0[i + 1] * c - q0[i + 2] * s; N[o + i + 2] = q0[i + 1] * s + q0[i + 2] * c;
    }
    h.n.addUpdateRange(o, p0.length); h.n.needsUpdate = true;
  } else for (let i = 0; i < p0.length; i += 3) { const w = e * at(p0[i], p0[i + 1], p0[i + 2]); A[o + i + 1] = p0[i + 1] + (at.up || STOW.lift) * w; A[o + i + 2] = p0[i + 2] + (at.dz || 0) * w; }
  h.p.addUpdateRange(o, p0.length); h.p.needsUpdate = true;
}

/** Each frame. still: she lies still (true), is under way (false) or neither (null: as she was). fenders: out when lying still too?
 *  The first call after she is built puts everything straight to its place. */
export function stepStow(S, dt, still, fenders = still) {
  if (!S) return;
  const T = S.t, snap = !S.set; S.set = true;
  if (S.want === undefined) S.want = { fender: 1, ladder: 1, lift: 1 };
  if (still !== null) S.want.ladder = S.want.lift = still ? 0 : 1;
  if (fenders !== null) S.want.fender = fenders ? 0 : 1;
  for (const k in T) T[k] = snap ? S.want[k] : T[k] < S.want[k] ? Math.min(S.want[k], T[k] + dt / TIME[k]) : Math.max(S.want[k], T[k] - dt / TIME[k]);
  for (const h of S.P) place(h, T[h.kind]);
}
/** Is somebody at her ladder (player.js's player)? On it, or in the water with the prompt to board: it stays out, or goes out, for him, under way or not. */
export const atLadder = (P) => { const T = P && P.animState && P.animState.transit; return T === 'ladder' || T === 'climb' || !!(P && P.mode === 'swim' && P.near && P.near.boat); };
/** Everything out, as built, for whoever measures her (the next stepStow puts it back). */
export function stowRest(S) { if (S) for (const h of S.P) place(h, 0); }
/** The two signals from her speed, her sails and her berth. depth: the water under her (m; 99 unknown). */
export function stowSignals(speed, hoist, moored, rowing, depth = 0) {
  const v = Math.abs(speed), still = moored || (v < STOW.out && !rowing) ? true : v > STOW.in || rowing ? false : null;
  const harbour = depth < 9 && hoist < 0.05;
  return [still, moored || (still === true && harbour) ? true : still === false || !harbour ? false : null];
}

// Her own boarding ladders (ladders.js buildLadders: a tube ladder over her stern, rope ladders over her sides): under way the tube
// ladder's sections slide up into each other clear of the wash; a rope ladder is hauled up to the rail and taken in (nothing drawn).
/** g: the ladders' group, points: the plan's points (each with its ladder: x, z, top, foot). */
export function ladderRig(g, points) {
  const L = points.filter((p) => p.ladder && !p.ladder.none).map((p) => ({ rope: p.kind !== 'transom', s: Math.sign(p.ladder.x) || 1, x: p.ladder.x, z: p.ladder.z, top: p.ladder.top,
    k: Math.min(1, Math.max(0.2, (p.ladder.top - (p.platform ? 0.72 : 0.58)) / Math.max(0.05, p.ladder.top - p.ladder.foot + 0.12))) }));
  const M = g.children.map((m) => { const p = m.geometry.attributes.position, of = new Uint8Array(p.count);
    for (let i = 0; i < p.count; i++) { let b = 0, bd = 1e9; L.forEach((q, j) => { const d = Math.abs(p.getZ(i) - q.z) + (Math.sign(p.getX(i)) === q.s || !q.rope ? 0 : 5); if (d < bd) { bd = d; b = j; } }); of[i] = b; }
    return { m, p, p0: p.array.slice(), of }; });
  return L.length ? { L, M, g, t: 0, is: 0, want: 1, set: false } : null;
}
export function stepLadders(R, dt, still) {
  if (!R) return;
  if (still !== null) R.want = still ? 0 : 1;
  R.t = !R.set ? R.want : R.t < R.want ? Math.min(R.want, R.t + dt / TIME.ladder) : Math.max(R.want, R.t - dt / TIME.ladder); R.set = true;
  if (R.t === R.is) return; R.is = R.t;
  const e = ease(R.t), gone = R.t === 1 && R.L.every((q) => q.rope); R.g.visible = !gone; if (gone) return;
  for (const { p, p0, of } of R.M) {
    const A = p.array;
    for (let i = 0, j = 0; i < p0.length; i += 3, j++) {
      const q = R.L[of[j]], y = p0[i + 1]; if (!q.rope && y >= q.top - 0.02) continue;
      if (q.rope) { const k = 1 - 0.94 * e; A[i] = q.x + (p0[i] - q.x) * k; A[i + 1] = q.top + (y - q.top) * k; } else A[i + 1] = q.top + (y - q.top) * (1 - (1 - q.k) * e);
    }
    p.needsUpdate = true;
  }
}
