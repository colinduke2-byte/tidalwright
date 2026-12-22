// Comfort: gentler lightning and a steadier camera. The system's "reduce motion" asks for both; the two settings (controls-settings.js,
// Accessibility) add to it. Read each time it matters, so a change takes hold at once.
const MQ = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const COMFORT = { flash: false, motion: false };        // the player's own choices
export const softFlash = () => COMFORT.flash || !!(MQ && MQ.matches);      // lightning: one slow, faint brightening instead of three hard flashes
export const steadyCamera = () => COMFORT.motion || !!(MQ && MQ.matches);  // no float under water, no heave with the swell, no jolts
// The settings' words (an empty one is not drawn).
export const COMFORT_TEXT = { flash: 'Softer lightning', flashNote: 'One slow, faint glow instead of flashes.', motion: 'Steadier camera', motionNote: 'No sway with the swell, no float under water, no jolts.' };
