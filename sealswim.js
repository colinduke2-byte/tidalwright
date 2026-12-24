// Tidewright: how seals and sea lions live in the water. One small mind and body per animal, shared by the seals of the open kelp (sealife.js), the
// colony at Stillwater Rock and the seals off the northern ledges (encounters.js):
//   swim    a few strokes, then a long glide, now and then turning over and gliding on its back;
//   circle  round a diver who keeps still, a few metres off, head turned to look at them;
//   bottle  hanging upright in the water, sculling, to watch (or, with nobody near, dozing with its eyes shut at the surface);
//   breath  up to put its nose out, a breath or two, and down again tail first;
//   bolt    a hard turn and a burst away when someone comes at it fast, bubbles behind it;
//   loop    a sea lion's somersault.
// It always goes where it points, turns through a smoothed, limited rate, and never needs the clock: the same seed and the same surroundings give the
// same life. Pose numbers for the shader (sealrig.js) are written by poseSwim. Metres, seconds, radians; +pitch is nose up; roll is about its length.
import { beatHz } from './swimpose.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrap = (a) => a - TAU * Math.round(a / TAU);
const near = (k, dt) => 1 - Math.exp(-k * dt);
/** Where their bubbles go: fn(n, x, y, z, spread, size, rise). dive.js sets it; without it they breathe out unseen. */
export const SEALFX = { bubbles: null };

/** One animal: L its length (m), cruise and top speed (m/s), eared: a sea lion. seed: any number. */
export function newSwimmer(seed, L, cruise, top, eared) {
  const b = { s: ((seed * 7919) ^ 0x5bd1e995) >>> 0 || 1, L, cruise, top, eared, x: 0, y: -2, z: 0, yaw: 0, pitch: 0, roll: 0, v: cruise, yr: 0, pr: 0, act: 'swim', at: 0, t: 0, tx: 0, ty: -2, tz: 0, rt: 0, side: 1, air: 0, cool: 0, pow: 1, burst: 1,
    ph: 0, amp: 0.6, fp: 0, fa: 0, head: 0, nod: 0, st: 0, jaw: 0, shut: 0, bub: 0, blow: false, dvx: 0, dvz: 0, lx: NaN, ly: 0, lz: 0, spd: 0 };
  b.air = 8 + 30 * rnd(b); b.at = 1 + 4 * rnd(b); b.ph = TAU * rnd(b); b.side = rnd(b) < 0.5 ? 1 : -1; return b;
}
export function rnd(b) { b.s = (Math.imul(b.s, 1664525) + 1013904223) >>> 0; return b.s / 4294967296; }
function begin(b, act, at) { b.act = act; b.at = at; b.t = 0; }

/**
 * One frame. E: { hx, hz, R (it keeps within about R of there), hy (its usual depth), floor(x, z) (the seabed there), who: { x, y, z } | null (a diver or
 * swimmer near), goal: { x, y, z, v } | null (go there, nothing else), fear: { x, z } | null (away from that heading, now), deep (metres it needs) }.
 * Moves b; b.blow is true on the frame it breathes out at the surface.
 */
export function swimStep(b, dt, E) {
  if (!(dt > 0)) return b;
  dt = Math.min(dt, 0.1); b.blow = false; b.t += dt; b.at -= dt; b.air -= dt; b.cool -= dt;
  const L = b.L, W = E.who, top = -0.55 - 0.1 * L, who = W ? Math.hypot(W.x - b.x, W.y - b.y, W.z - b.z) : 1e9;
  // whoever it watches: how fast they come at it (their own speed, smoothed)
  let closing = 0;
  if (W) { if (b.lx === b.lx) { const k = near(6, dt), vx = (W.x - b.lx) / dt, vz = (W.z - b.lz) / dt, vy = (W.y - b.ly) / dt; if (Math.hypot(vx, vz) < 30) { b.spd += (((b.x - W.x) * vx + (b.y - W.y) * vy + (b.z - W.z) * vz) / Math.max(who, 0.3) - b.spd) * k; } } b.lx = W.x; b.ly = W.y; b.lz = W.z; closing = b.spd; } else { b.lx = NaN; b.spd = 0; }
  if (E.fear && b.act !== 'bolt') { begin(b, 'bolt', 1.5); b.tx = E.fear.x; b.tz = E.fear.z; b.cool = 6; }
  else if (!E.goal && W && b.act !== 'bolt' && ((closing > 1.7 && who < 4.5) || (who < 1.1 + 0.3 * L && closing > 0.3))) {   // turned away from, to whichever side is nearer its own heading
    const a = Math.atan2(b.x - W.x, b.z - W.z) + 0.6 * Math.sign(wrap(b.yaw - Math.atan2(b.x - W.x, b.z - W.z)) || b.side); begin(b, 'bolt', 1.1 + 0.6 * rnd(b)); b.tx = Math.sin(a); b.tz = Math.cos(a); b.cool = 7; b.bub = 0;
  }
  if (E.goal && b.act !== 'bolt') { if (b.act !== 'go') begin(b, 'go', 0); } else if (b.act === 'go') b.at = 0;
  else if (b.air <= 0 && b.act !== 'breath' && b.act !== 'bolt' && b.act !== 'loop') begin(b, 'breath', 30);
  if (b.at <= 0 && !(b.act === 'go' && E.goal)) {   // what next (also when the goal it was going to is gone)
    const r = rnd(b), curious = W && who < 14 && b.cool <= 0;
    if (b.act === 'bolt') begin(b, 'swim', 2 + 2 * rnd(b));
    else if (curious) {
      if (b.act !== 'circle' && (r < 0.5 || who > 7)) { begin(b, 'circle', 5 + 5 * rnd(b)); b.rad = (2.3 + 1.6 * rnd(b)) * (0.6 + 0.24 * L); if (rnd(b) < 0.3) b.side = -b.side; }
      else if (r < 0.62 && who < 7) { begin(b, 'bottle', 4 + 5 * rnd(b)); b.shy = 0; } else if (b.eared && r < 0.8) begin(b, 'loop', 3.4); else { begin(b, 'back', 3.6 + 2 * rnd(b)); }
    } else if (r < 0.2 && b.act !== 'back') begin(b, 'back', 4 + 3 * rnd(b));
    else if (b.eared && r < 0.26) begin(b, 'loop', 3.4);
    else if (r < 0.3 && !W && !b.eared && b.act === 'swim') { begin(b, 'bottle', 12 + 14 * rnd(b)); b.shy = 1; }   // a doze, upright under the surface
    else begin(b, 'swim', 4 + 5 * rnd(b));
    if (b.act === 'swim' || b.act === 'back') { const a = TAU * rnd(b), q = E.R * Math.sqrt(rnd(b)); b.tx = E.hx + Math.sin(a) * q; b.tz = E.hz + Math.cos(a) * q; b.ty = E.hy + (rnd(b) - 0.5) * 2.4; }
  }
  // where it would head, how fast, and how it is turned
  let gx = b.tx, gy = b.ty, gz = b.tz, v = b.cruise, pmax = 0.7, rate = 1.5, roll = 0, hang = false, pt = NaN, look = W && who < 16 && b.act !== 'bolt' ? 1 : 0, st = 0.12, open = 0, shut = 0;
  const act = b.act, up = act === 'bottle' && b.up, S = up ? b.see : null;   // (up: its head out, watching S from a way off)
  if (act === 'go') { gx = E.goal.x; gy = E.goal.y; gz = E.goal.z; v = E.goal.v ?? b.cruise * 1.3; }
  else if (act === 'swim') { if (Math.hypot(gx - b.x, gz - b.z) < 1.5 + 0.6 * L) b.at = Math.min(b.at, 0.3); if (Math.hypot(b.x - E.hx, b.z - E.hz) > E.R * 1.6) { gx = E.hx; gz = E.hz; v *= 1.35; } }
  else if (act === 'circle') {
    if (!W || who > 18) b.at = 0; else {
      const a = Math.atan2(b.x - W.x, b.z - W.z) + b.side * 0.75, r = b.rad; gx = W.x + Math.sin(a) * r; gz = W.z + Math.cos(a) * r; gy = W.y + 0.5 * Math.sin(b.t * 0.6 + b.s % 7) + 0.3; v = b.cruise * (who > r * 2 ? 1.3 : 0.85); rate = 2.4; st = 0.35; roll = -b.side * 0.25; }
  } else if (act === 'bottle') {
    hang = true; st = b.shy ? 0 : 0.75; open = 0.8; shut = b.shy && !up ? sm(1.5, 3.5, b.t) : 0; look = b.shy ? 0 : look; pt = 1.32; gy = up ? -0.24 * L : b.shy ? -0.27 * L : clamp(W ? W.y + 0.25 * L : b.y, -30, -0.55 * L);
    if (!b.shy && (!W || who > 9)) b.at = 0; if (b.shy && W && who < 10) b.at = 0;
  } else if (act === 'back') { const s = sm(0.2, 1.5, b.t) - (b.at < 1.4 ? 0 : 0), q = sm(0, 1.3, 1.3 - b.at); roll = b.side * Math.PI * (s + q); open = 0.25 * s * (1 - q); rate = 0.7; v = b.cruise * 0.9; st = 0.25; if (b.at <= dt) { b.roll -= b.side * TAU; roll = 0; } }
  else if (act === 'loop') { pt = NaN; v = b.cruise * 1.5; rate = 0.6; }
  else if (act === 'breath') {
    const up = 0.42 * L; v = b.cruise * 1.1; pmax = 1.15;
    if (b.st2 !== 1) { b.st2 = 0; gx = b.x + Math.sin(b.yaw) * 1.6; gz = b.z + Math.cos(b.yaw) * 1.6; gy = 0.4; if (b.y > -up * 0.95 - 0.12) { b.st2 = 1; b.t = 0; b.blow = true; } }
    if (b.st2 === 1) { hang = true; pt = 1.18; open = 0.55; st = 0.6; gy = -up * Math.sin(1.18) + 0.13 + 0.11 * L - 0.55 * sm(3.0, 3.9, b.t); if (b.t > 1.7 && b.t - dt <= 1.7) b.blow = true; if (b.t > 3.9) { b.st2 = 0; b.air = 26 + 34 * rnd(b); begin(b, 'swim', 4); b.ty = Math.min(E.hy, b.y - 1.5); b.pow = 1; b.burst = 1.5; b.tx = b.x + Math.sin(b.yaw) * 7; b.tz = b.z + Math.cos(b.yaw) * 7; } }
  } else if (act === 'bolt') { gx = b.x + b.tx * 6; gz = b.z + b.tz * 6; gy = b.y - 0.6; v = b.top * 0.95; rate = 5.2; if ((b.bub -= dt) <= 0) { b.bub = 0.12; puff(b, 2, -0.25); } }
  const fl = E.floor(b.x, b.z), lo = fl + 0.35 + 0.2 * L; gy = Math.max(gy, lo + 0.3); if (act !== 'breath' && !hang) gy = Math.min(gy, top);
  // strokes and glides: it works for a second or two, then lets itself run
  b.burst -= dt; if (b.burst <= 0) { b.pow = b.pow ? 0 : 1; b.burst = b.pow ? 1.3 + 1.6 * rnd(b) : (b.eared ? 1.2 : 1.6) + 2.2 * rnd(b); }
  const work = act === 'bolt' || act === 'loop' || act === 'go' ? 1 : act === 'back' ? 0.25 : hang ? 0.2 : Math.max(b.pow, v > b.v * 1.6 ? 1 : 0);
  if (hang) {   // it stands in the water: drifts, sinks or rises, and turns to face whoever it watches
    b.v += (0 - b.v) * near(1.6, dt);
    const ty = act === 'bolt' ? 0 : clamp((gy - b.y) * 1.6, -0.9, 0.9); b.y += (ty + 0.05 * Math.sin(b.t * 1.3)) * dt * near(3, Math.min(b.t, 1) + 0.05);
    const f = b.v * Math.cos(b.pitch); b.x += Math.sin(b.yaw) * f * dt; b.z += Math.cos(b.yaw) * f * dt;
    if (W && !b.shy && act === 'bottle') { const d = who - (2.4 + 0.3 * L); b.x += (W.x - b.x) / Math.max(who, 0.5) * clamp(d * 0.4, -0.5, 0.35) * dt; b.z += (W.z - b.z) / Math.max(who, 0.5) * clamp(d * 0.4, -0.5, 0.35) * dt; }
    const wy = S ? clamp(wrap(Math.atan2(S.x - b.x, S.z - b.z) - b.yaw), -0.8, 0.8) : W && look ? clamp(wrap(Math.atan2(W.x - b.x, W.z - b.z) - b.yaw) * 1.4, -1, 1) : 0.12 * b.side; b.yr += (wy - b.yr) * near(4, dt);
  } else {
    const ex = gx - b.x, ez = gz - b.z, eh = Math.hypot(ex, ez); b.yr += (clamp(wrap(Math.atan2(ex, ez) - b.yaw) * 2.6, -rate, rate) - b.yr) * near(act === 'bolt' ? 12 : 4.5, dt);
    pt = clamp(Math.atan2(gy - b.y, Math.max(eh, 1.2)), -pmax, pmax);
    b.v += (v * (0.62 + 0.38 * work) - b.v) * near(v > b.v ? (act === 'bolt' ? 6 : 1.6) * (0.3 + 0.7 * work) : 0.45, dt);
  }
  b.yaw = wrap(b.yaw + b.yr * dt);
  if (act === 'loop') { b.pr += (TAU / 3.1 - b.pr) * near(5, dt); b.pitch += b.pr * dt; if (b.at <= 0.05 || b.pitch > TAU - 0.15) { b.pitch -= TAU; b.at = 0; } }
  else { b.pr += (clamp((pt - b.pitch) * 3, -2.4, 2.4) - b.pr) * near(6, dt); b.pitch += b.pr * dt; }
  roll += clamp(-b.yr * 0.32 * (hang ? 0 : 1), -0.85, 0.85); b.roll += clamp((roll - b.roll) * near(5, dt), -4.5 * dt, 4.5 * dt);
  if (!hang) { const c = Math.cos(b.pitch); b.x += Math.sin(b.yaw) * c * b.v * dt; b.z += Math.cos(b.yaw) * c * b.v * dt; b.y += Math.sin(b.pitch) * b.v * dt; }
  if (b.y < lo) b.y += (lo - b.y) * near(8, dt); if (act !== 'breath' && b.y > -0.3) b.y = Math.max(-0.3, b.y - 1.5 * dt);
  // the look: where whoever it watches lies from its own body, as far as the neck will go
  let hy = 0, hn = 0;
  if (look) {
    const dx = W.x - b.x, dy = W.y - b.y, dz = W.z - b.z, cy = Math.cos(b.yaw), sy = Math.sin(b.yaw), cp = Math.cos(b.pitch), sp = Math.sin(b.pitch), cr = Math.cos(b.roll), sr = Math.sin(b.roll), x0 = dx * cy - dz * sy, z0 = dx * sy + dz * cy, z = z0 * cp + dy * sp, y0 = dy * cp - z0 * sp, x = x0 * cr + y0 * sr, y = y0 * cr - x0 * sr;
    const a = Math.atan2(x, z); if (Math.abs(a) < 2.3 || hang) { hy = clamp(a, -1.15, 1.15); hn = clamp(Math.atan2(y, Math.hypot(x, z)), -1.0, 0.7); if (hang) { hn = clamp(Math.atan2(y, z), -1.25, 0.4); hy = clamp(x / who * 1.4, -1, 1); } }
  } else if (hang && act === 'breath') { hn = -0.35 - 0.5 * sm(1, 2, b.t); hy = 0.7 * Math.sin(b.t * 1.4) * sm(1, 1.6, b.t); }
  else if (up) { hn = -0.95; hy = 0.5 * Math.sin(b.t * 0.37 + b.L) * (S ? 0.4 : 1); }
  else if (hang) hn = -0.5; else { hn = clamp(b.pr * 0.25, -0.35, 0.35); hy = clamp(b.yr * 0.3, -0.5, 0.5); }   // it leads with its head
  const kh = near(4, dt); b.head += (hy - b.head) * kh; b.nod += (hn - b.nod) * kh; b.st += (st - b.st) * near(2.5, dt); b.shut += (shut - b.shut) * near(3, dt);
  // tail and flippers
  const U = Math.max(b.v, hang ? 0.35 : 0.5); b.ph = (b.ph + dt * TAU * beatHz(L, U) * (0.45 + 0.55 * work)) % 6283.1853; b.amp += ((b.eared ? 0.4 + 0.5 * work : 0.12 + (act === 'bolt' ? 1.25 : 0.95) * work) - b.amp) * near(2.4, dt);
  if (b.eared && !hang) { const c = b.fp % TAU, on = work > 0.5 && act !== 'back'; if (on || c > 0.25) b.fp = (b.fp + dt * TAU * (act === 'bolt' ? 1.15 : 0.62)) % 6283.1853; b.fa += ((on || c > 0.25 ? 1 : 0) - b.fa) * near(5, dt); }
  else { b.fp = (b.fp + dt * 3.4) % 6283.1853; b.fa += (open * (b.eared ? 0.5 : 1) - b.fa) * near(3, dt); }
  if (W && who < 12 && act !== 'breath' && (b.puff = (b.puff ?? 3) - dt) <= 0) { b.puff = 4 + 8 * rnd(b); puff(b, 4, 0.42); b.jaw = 0.25; } b.jaw *= Math.exp(-2.2 * dt);
  return b;
}
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** A few bubbles, at `at` body lengths ahead of its middle. */
function puff(b, n, at) { if (!SEALFX.bubbles) return; const c = Math.cos(b.pitch) * at * b.L; SEALFX.bubbles(n, b.x + Math.sin(b.yaw) * c, b.y + Math.sin(b.pitch) * at * b.L + 0.04, b.z + Math.cos(b.yaw) * c, 0.1, 0.6, 0.8); }
/** b's pose into the shader's aLand (A) and aGait (B) at k (sealrig.js), leaving how far it is on land alone. */
export function poseSwim(b, A, B, k) { A[k + 1] = b.head; A[k + 2] = b.st; A[k + 3] = b.jaw; B[k] = b.fp; B[k + 1] = b.fa; B[k + 2] = b.nod; B[k + 3] = b.shut; }
