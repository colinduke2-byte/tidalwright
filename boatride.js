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
