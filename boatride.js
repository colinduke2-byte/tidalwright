// Tidewright: how the other boats ride the sea (the sailing pass, 22 December 2026): the traders, the villages' and Ravenhithe's boats, the
// regatta's past boats and the committee boat. The player's boat has her own full ride in ocean.js; these have the same idea in small: the
// height and slope of the water at four places under her, reached at her own pace (heel.js FEEL_TABLE), so a big trader climbs a sea slowly
// and an outrigger skips over it. Pure of three.js. Pictures only: nothing here moves a boat over the ground.
import { heelTune } from './heel.js';

const RIDE = { heave: 5, pitch: 3.6, roll: 3, zeta: 0.6, pitchK: 0.8, rollK: 0.6, sub: 1 / 20 };
/** How far a boat under sail leans (rad, + her port side up) in a wind of ws m/s from angle a off her bow, making v m/s. */
export const leanOf = (a, ws, v) => (a >= 0 ? 1 : -1) * Math.min(0.13, 0.012 * ws) * Math.sin(Math.abs(a)) * Math.min(1, Math.max(0, v / 3));

/**
 * One boat's ride. id: a shipyard.js tier id; half: half her length on the water, beam: half her breadth (m).
 * step(dt, sea, t, x, z, yaw, lean, own) -> itself, with y (m), pitch (rad, + bow up), roll (rad, + port side up). sea: the
 * ocean (heightAt, feelAt); own: her own object, so she does not ride her own wake. After a gap (dt over a second, or reset()) she is
 * put straight on the water.
 */
export function createRide(id, half = 4, beam = 1.2) {
  const T = heelTune(id), hl = half * 0.7, b = Math.max(0.5, beam);
  const wh = RIDE.heave * T.heaveK, wp = RIDE.pitch * T.pitchK, wr = RIDE.roll * T.rollK, z = 2 * (RIDE.zeta + T.calmK);
  let fresh = true, vy = 0, vp = 0, vr = 0;
  const S = { y: 0, pitch: 0, roll: 0,
    reset() { fresh = true; },
    step(dt, sea, t, x, zz, yaw, lean = 0, own = null) {
      let y = 0, p = 0, r = lean;
      const f = sea && (sea.feelAt || sea.heightAt);
      if (f) {
        const sx = Math.sin(yaw), cx = Math.cos(yaw);
        const hb = f(x + sx * hl, zz + cx * hl, t, own), hs = f(x - sx * hl, zz - cx * hl, t, own), hp = f(x + cx * b, zz - sx * b, t, own), hq = f(x - cx * b, zz + sx * b, t, own);
        y = (hb + hs + hp + hq) / 4; p = Math.atan2(hb - hs, 2 * hl) * RIDE.pitchK * T.wavePitch; r += Math.atan2(hp - hq, 2 * b) * RIDE.rollK * T.waveRoll;
      }
      if (fresh || !(dt < 1)) { fresh = false; S.y = y; S.pitch = p; S.roll = r; vy = vp = vr = 0; return S; }
      for (let left = Math.max(0, dt); left > 1e-6; left -= RIDE.sub) {   // (in short steps: the same ride at any frame rate)
        const h = Math.min(left, RIDE.sub);
        vy += ((y - S.y) * wh * wh - z * wh * vy) * h; S.y += vy * h;
        vp += ((p - S.pitch) * wp * wp - z * wp * vp) * h; S.pitch += vp * h;
        vr += ((r - S.roll) * wr * wr - z * wr * vr) * h; S.roll += vr * h;
      }
      return S;
    } };
  return S;
}

/**
 * Anything else that floats (buoys, rafts, logs, a boat adrift), with nothing to remember from frame to frame: it lies on the water that is
 * there, tilted by its slope, and leans with the wind. o: { half, beam: half its size on the water (m); sink: m its origin lies under the
 * water; share: how much of the slope it takes (1: as flat on it as a plank); lag: s it is behind the water (its weight); wind: rad it leans
 * in 10 m/s of wind; list: rad it always lies over (a waterlogged hull) }. Writes obj.position.y and obj.quaternion (yaw: its heading); own:
 * its own object where it leaves a wake.
 */
const F0 = { half: 0.5, beam: 0.5, sink: 0, share: 0.8, lag: 0.1, wind: 0, list: 0 };
export function floatOn(obj, sea, t, x, z, yaw = 0, o = F0, own = null) {
  const f = sea && (sea.feelAt || sea.heightAt), l = o.half || F0.half, b = o.beam || l, T = t - (o.lag || 0), sx = Math.sin(yaw), cx = Math.cos(yaw);
  let y = 0, a = 0, c = 0;
  if (f) {
    const hb = f(x + sx * l, z + cx * l, T, own), hs = f(x - sx * l, z - cx * l, T, own), hp = f(x + cx * b, z - sx * b, T, own), hq = f(x - cx * b, z + sx * b, T, own), k = o.share ?? F0.share;
    y = (hb + hs + hp + hq) / 4; a = (hb - hs) / (2 * l) * k; c = (hp - hq) / (2 * b) * k;
  }
  let ux = -a * sx - c * cx, uz = -a * cx + c * sx;   // which way its top points, off upright
  const W = o.wind && sea && sea.wind; if (W) { const w = o.wind * W.speed / 10; ux += Math.sin(W.dir) * w; uz += Math.cos(W.dir) * w; }
  // the tilt (upright to that), then its heading, then its list
  const n = Math.hypot(ux, 1, uz), qw0 = 1 + 1 / n, m = Math.hypot(uz / n, ux / n, qw0), tx = uz / n / m, tz = -ux / n / m, tw = qw0 / m, sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
  const x1 = tx * cy - tz * sy, y1 = tw * sy, z1 = tz * cy + tx * sy, w1 = tw * cy, sl = Math.sin((o.list || 0) / 2), cl = Math.cos((o.list || 0) / 2);
  obj.quaternion.set(x1 * cl + y1 * sl, y1 * cl - x1 * sl, z1 * cl + w1 * sl, w1 * cl - z1 * sl);
  obj.position.y = y - (o.sink || 0);
  return obj;
}
