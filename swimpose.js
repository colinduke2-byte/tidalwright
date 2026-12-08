// Tidewright swim pose (Phase 5, natural animal movement): what the big swimmers' drawn pose adds on top of the script.
//
// The scripts (encounters.js, sealife.js, sharks.js) decide where an animal is and which way it points. Some of those
// decisions are sudden (a new target, a leap that starts, a phase of a script that sets pitch directly), and a rigid
// body that snaps to them reads as a toy. PoseFilter sits between the script and the instance matrix, render side only:
//
//   heading, pitch, roll  follow the script's values through a second-order filter with a per-species turn, pitch and
//                         roll rate cap (a whale cannot spin like a dolphin), so the drawn pose never pops;
//   banking               the body rolls into a turn, in proportion to the drawn turn rate;
//   arch                  the pitch rate, for the shader's vertical body curve (aArch: nose and tail rise in a pull-up);
//   beat                  a drawn stroke phase whose frequency and amplitude follow the measured speed (a whale idling
//                         at the surface beats slowly and gently, one sprinting toward a breach beats hard).
//
// Nothing here feeds back into the scripts: positions, RNG and the script's own phase are untouched, so the co-op replay
// and every script decision stay the same. No allocation per frame.
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrap = (a) => a - TAU * Math.round(a / TAU);

// Per body group: rate caps (rad/s) for yaw, pitch and roll, the filter's stiffness (1/s), banking (rad of roll per
// rad/s of turn, and its limit), the arch gain (per rad/s of pitch rate) and how far the beat follows speed.
export const POSE = {
  whale:    { yaw: 0.45, pitch: 0.9, roll: 2.2, k: 2.2, bank: 1.6, bankMax: 0.45, arch: 1.4, beat: 0.75 },
  dolphin:  { yaw: 2.4, pitch: 3.2, roll: 11, k: 7, bank: 0.55, bankMax: 0.7, arch: 0.5, beat: 0.55 },
  shark:    { yaw: 2.6, pitch: 1.6, roll: 2.5, k: 6, bank: 0.35, bankMax: 0.45, arch: 0.4, beat: 0.7 },
  bigshark: { yaw: 0.5, pitch: 0.4, roll: 1.0, k: 2.5, bank: 1.0, bankMax: 0.3, arch: 0.9, beat: 0.7 },
  manta:    { yaw: 1.0, pitch: 1.4, roll: 1.6, k: 3.5, bank: 1.2, bankMax: 0.6, arch: 0.25, beat: 0.6 },
  ray:      { yaw: 1.5, pitch: 1.2, roll: 2.0, k: 4, bank: 0.9, bankMax: 0.6, arch: 0.3, beat: 0.6 },
  seal:     { yaw: 3.0, pitch: 3.0, roll: 4.0, k: 6, bank: 0.3, bankMax: 0.5, arch: 0.4, beat: 0.5 },
  squid:    { yaw: 1.6, pitch: 1.2, roll: 1.5, k: 4, bank: 0.3, bankMax: 0.3, arch: 0, beat: 0.5 },
  turtle:   { yaw: 0.9, pitch: 0.8, roll: 1.4, k: 3.5, bank: 0.8, bankMax: 0.35, arch: 0, beat: 0.6 },
};
/** The pose group for a resolved species, or null for animals this module leaves alone. */
export function poseGroup(sp) {
  if (!sp) return null;
  const plan = sp.plan ?? sp.body?.plan ?? '';
  if (sp.family === 'cetacean') return sp.length > 6 ? 'whale' : 'dolphin';
  if (sp.family === 'ray') return plan === 'manta' || sp.length > 2.5 ? 'manta' : 'ray';
  if (sp.family === 'turtle') return 'turtle';
  if (sp.family === 'seal') return 'seal';
  if (sp.family === 'squid') return 'squid';
  if (sp.family === 'shark') return sp.length > 5 ? 'bigshark' : 'shark';
  return null;
}

export class PoseFilter {
  /** n animals of one species. sp: resolved species (its cruise speed sets the beat's reference). */
  constructor(n, sp, group = poseGroup(sp)) {
    this.n = n; this.C = POSE[group] ?? null; this.group = group;
    this.vref = sp?.speed ? Math.max(0.2, (sp.speed[0] + sp.speed[1]) / 2) : 1;
    this.freq = sp?.swim?.freq ?? 1;
    const f = () => new Float32Array(n);
    this.yaw = f(); this.pitch = f(); this.roll = f();       // drawn pose
    this.yr = f(); this.pr = f(); this.rr = f();             // drawn rates (rad/s)
    this.px = f(); this.py = f(); this.pz = f(); this.spd = f();   // last position, smoothed horizontal speed
    this.ph = f(); this.amp = f(); this.arch = f(); this.bank = f();
    this.seen = new Uint8Array(n);
  }
  reset(i) { this.seen[i] = 0; }
  /**
   * One frame for animal i: the script's pose in, the drawn pose out (this.yaw/pitch/roll[i], this.arch[i]).
   * Returns false when nothing is filtered (unknown group): the caller then draws the script's pose as it is.
   */
  step(i, dt, x, y, z, yaw, pitch, roll) {
    const C = this.C; if (!C) return false;
    if (!this.seen[i] || !(dt > 1e-4)) {
      if (!this.seen[i]) {
        this.seen[i] = 1; this.yaw[i] = yaw; this.pitch[i] = pitch; this.roll[i] = roll;
        this.yr[i] = this.pr[i] = this.rr[i] = 0; this.spd[i] = this.vref; this.arch[i] = 0; this.bank[i] = 0; this.amp[i] = 1;
        this.px[i] = x; this.py[i] = y; this.pz[i] = z;
      }
      return true;
    }
    const k = C.k, kk = Math.min(1, dt * k * 1.6);
    // heading: second order toward the script's heading, its rate capped
    const ey = wrap(yaw - this.yaw[i]);
    this.yr[i] += (clamp(ey * k, -C.yaw, C.yaw) - this.yr[i]) * kk;
    this.yaw[i] = wrap(this.yaw[i] + this.yr[i] * dt);
    const ep = wrap(pitch - this.pitch[i]);   // a loop that wraps keeps turning the same way
    this.pr[i] += (clamp(ep * k, -C.pitch, C.pitch) - this.pr[i]) * kk;
    this.pitch[i] += this.pr[i] * dt;
    if (Math.abs(this.pitch[i] - pitch) > Math.PI) this.pitch[i] += TAU * Math.round((pitch - this.pitch[i]) / TAU);   // a loop that wrapped
    // roll: the script's roll plus a bank into the turn, through one capped filter
    const bt = clamp(-this.yr[i] * C.bank, -C.bankMax, C.bankMax);
    this.bank[i] += (bt - this.bank[i]) * Math.min(1, dt * 3);
    const er = wrap(roll + this.bank[i] * Math.cos(this.pitch[i]) - this.roll[i]);
    this.rr[i] += (clamp(er * k * 1.5, -C.roll, C.roll) - this.rr[i]) * Math.min(1, dt * k * 2.4);
    this.roll[i] += this.rr[i] * dt;
    if (Math.abs(this.roll[i]) > 50) this.roll[i] = wrap(this.roll[i]);
    // arch: the drawn pitch rate, smoothed, as a -1..1 body curve
    this.arch[i] += (clamp(this.pr[i] * C.arch, -1, 1) - this.arch[i]) * Math.min(1, dt * 4);
    // speed over the ground (horizontal: a leap's fall is not swimming)
    const hs = Math.hypot(x - this.px[i], z - this.pz[i]) / dt;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    if (hs < 60) this.spd[i] += (hs - this.spd[i]) * Math.min(1, dt * 2);
    return true;
  }
  /** Advance the drawn stroke phase: rate is the script's own beat multiplier; the speed scales frequency and amplitude. */
  beat(i, dt, rate = 1, glide = 1) {
    const C = this.C, rel = this.spd[i] / this.vref, b = C ? C.beat : 0;
    const fk = clamp(1 - b + b * rel, 0.3, 2.2) * (0.4 + 0.6 * glide), ak = clamp(1 - 0.6 * b + 0.6 * b * rel, 0.35, 1.35) * glide;
    this.ph[i] = (this.ph[i] + dt * TAU * this.freq * rate * fk) % 6283.1853;
    this.amp[i] += (ak - this.amp[i]) * Math.min(1, dt * 1.5);
    return this.ph[i];
  }
}

/**
 * The same capped second-order follow for one animal kept in an object (sharks.js keeps its sharks in a list that is
 * reordered, so per-index arrays do not fit). Writes o.dYaw, o.dPitch, o.dRoll (the drawn pose); o needs no setup.
 */
export function followPose(o, dt, yaw, pitch, roll, C) {
  if (o.dYaw === undefined || !(dt > 1e-4) || !C) { if (o.dYaw === undefined || !C) { o.dYaw = yaw; o.dPitch = pitch; o.dRoll = roll; o.dYr = o.dPr = o.dRr = 0; } return; }
  const k = C.k, kk = Math.min(1, dt * k * 1.6);
  o.dYr += (clamp(wrap(yaw - o.dYaw) * k, -C.yaw, C.yaw) - o.dYr) * kk; o.dYaw = wrap(o.dYaw + o.dYr * dt);
  o.dPr += (clamp(wrap(pitch - o.dPitch) * k, -C.pitch, C.pitch) - o.dPr) * kk; o.dPitch += o.dPr * dt;
  if (Math.abs(o.dPitch - pitch) > Math.PI) o.dPitch += TAU * Math.round((pitch - o.dPitch) / TAU);
  o.dRr += (clamp(wrap(roll - o.dRoll) * k * 1.5, -C.roll, C.roll) - o.dRr) * Math.min(1, dt * k * 2.4); o.dRoll += o.dRr * dt;
}

/** Shared helper: the drawn yaw/pitch/roll of a TRS-composed matrix for tests (Euler YXZ, pitch = -x). */
export function poseOfMatrix(e) {
  const sx = Math.hypot(e[0], e[1], e[2]) || 1;
  const m02 = e[8] / sx, m12 = e[9] / sx, m22 = e[10] / sx, m10 = e[1] / sx, m11 = e[5] / sx;
  const rx = Math.asin(clamp(-m12, -1, 1));
  return { yaw: Math.atan2(m02, m22), pitch: -rx, roll: Math.atan2(m10, m11) };
}
