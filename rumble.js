// What the hands feel: short, soft shakes of a controller, and of a phone that can. Only on the device being played with, never two at once.
//   rumble('nibble' | 'take' | 'hook' | 'run' | 'shake' | 'lift' | 'snap' | 'hit' | 'pull', k = 1)
import { getDevice, vibrationOn } from './controls-settings.js';
// [slow heavy motor 0..1, quick light motor 0..1, ms, a phone's ms (0: none)]
export const FEEL = {
  nibble: [0, 0.22, 45, 0], take: [0.25, 0.4, 110, 35], hook: [0.5, 0.35, 150, 45], run: [0.16, 0.3, 260, 0], shake: [0.3, 0.12, 90, 0],
  lift: [0.45, 0.1, 160, 30], snap: [0.6, 0.7, 120, 60], hit: [0.55, 0.3, 110, 40], pull: [0.25, 0.05, 120, 20],
};
let last = 0, lastK = 0;
export function rumble(kind, k = 1) {
  const F = FEEL[kind]; if (!F || !vibrationOn() || typeof navigator === 'undefined') return false;
  const now = typeof performance !== 'undefined' ? performance.now() : 0, w = F[0] + F[1];
  if (now - last < 60 && w <= lastK) return false;   // a stronger one may cut in
  last = now; lastK = w; k = Math.min(1, Math.max(0, k));
  try {
    if (getDevice() === 'pad' && navigator.getGamepads) {
      for (const p of navigator.getGamepads()) { const a = p && p.connected && p.vibrationActuator; if (a && a.playEffect) { const r = a.playEffect('dual-rumble', { duration: F[2], strongMagnitude: F[0] * k, weakMagnitude: F[1] * k }); if (r && r.catch) r.catch(() => {}); return true; } }
    } else if (F[3] && navigator.vibrate && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return navigator.vibrate(F[3]);
  } catch (e) { /* a nicety */ }
  return false;
}
