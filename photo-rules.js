// Tidewright photo mode, the rules (Phase 8 fix, agent photo). Pure: no three.js, no DOM; node tests call these
// (tests/photo/rules.mjs). photocam.js is the first-person camera that uses them; wildlife.js still scores every animal.
//
//   PHOTO                    every number in one table (the key, the eye heights, the look limits, the landscape score)
//   eyeFor(mode, p, sea, yaw, out)   where the eyes are for a player mode ('helm', 'crew', 'walk', 'swim', 'dive')
//   moodAt(hour)             'dawn' | 'dusk' | 'night' | 'day': the light a landscape is taken in
//   sceneKey(id, mood)       the album key of a landscape: 'scene:<place>' or 'scene:<place>@<mood>'
//   sceneName(key, names)    its name in the album: "Gullhaven at sunset", "The open sea", "Under the sea"
//   scoreLandscape(s)        { total 0..100, stars 1..5, words } for a picture of a place, the sun or the sea
//   isSceneKey(key)          true for a landscape key
//   clampPitch(p)            the first-person look up and down, in radians (positive is up)
//   exposureFor(mood, under, zoom)   the viewfinder's readout: { shutter: '1/500', aperture: 'F8', focal: 35, ev: -2..2 }
//   photoData(g)             a valid state.g.photo ({ n: pictures taken }); an old save has none

export const PHOTO = {
  tool: 'camera', slot: 'Digit3', slotLabel: '3',   // key-ok: the default (the player can move it: controls-settings.js 'camera'). The third slot of the tool bar, after the spear (1) and the rod (2)
  // eyes above the player's position (m): seated at the helm (the position is the seat), standing (the position is the feet)
  eye: { helm: 0.86, stand: 1.6, swimAbove: 0.2, diveBelow: 0.35, diveAhead: 0.32 },
  pitch: [-1.35, 1.35],              // radians: nearly straight down to nearly straight up
  sens: 0.0023, dragSens: 0.005,     // radians per pixel (as camera.js): mouse look with the mouse captured, and right-drag
  light: { dawn: [5.2, 7.6], dusk: [17.0, 19.8], nightFrom: 20.4, nightTo: 4.8 },   // game hours
  scene: {
    reachAir: 3200, reachWater: 45,  // m: a place farther than this is lost in the haze, or in the water
    sunCone: 0.5,                    // the sun counts as in the picture within this many radians of the middle
    fill: [0.12, 0.9],               // the place's height as a share of the frame: inside this range is best
    weights: { place: 0.4, fill: 0.3, light: 0.3 },
    light: { dawn: 1, dusk: 1, day: 0.6, night: 0.55, under: 0.7 },
    stars: [30, 50, 70, 85],         // the same steps as the animal score (wildlife.js WILD.score.stars)
    min: 12,                         // an animal picture scoring under this is taken as a landscape instead
  },
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function clampPitch(p) { return clamp(Number(p) || 0, PHOTO.pitch[0], PHOTO.pitch[1]); }

/** Where the eyes are. p: the player's position, sea: the water height there, yaw: the view heading. Writes and returns out. */
export function eyeFor(mode, p, sea, yaw, out = { x: 0, y: 0, z: 0 }) {
  const E = PHOTO.eye;
  out.x = p.x; out.z = p.z;
  if (mode === 'helm') out.y = p.y + E.helm;
  else if (mode === 'swim') out.y = Math.max(p.y + E.swimAbove, sea + E.swimAbove);           // the head just clear of the water
  else if (mode === 'dive') {
    out.x = p.x + Math.sin(yaw) * E.diveAhead; out.z = p.z + Math.cos(yaw) * E.diveAhead;   // the mask is ahead of the body's middle
    out.y = Math.min(p.y + 0.12, sea - E.diveBelow);                                         // and always under the surface
  } else out.y = p.y + E.stand;                                                               // 'walk', 'crew': standing
  return out;
}

/** The light of the hour. */
export function moodAt(hour) {
  const L = PHOTO.light, h = ((Number(hour) % 24) + 24) % 24;
  if (h >= L.dawn[0] && h < L.dawn[1]) return 'dawn';
  if (h >= L.dusk[0] && h < L.dusk[1]) return 'dusk';
  if (h >= L.nightFrom || h < L.nightTo) return 'night';
  return 'day';
}

export const isSceneKey = (key) => typeof key === 'string' && key.startsWith('scene:');
export function sceneKey(id, mood = 'day') { return 'scene:' + id + (mood && mood !== 'day' ? '@' + mood : ''); }

const MOOD_WORD = { dawn: 'at sunrise', dusk: 'at sunset', night: 'at night' };
const OPEN = { sea: 'The open sea', sunrise: 'Sunrise at sea', sunset: 'Sunset at sea', night: 'The night sky', underwater: 'Under the sea' };
/** The album name of a landscape key. names: place id -> name (photocam.js builds it from the atlas). */
export function sceneName(key, names = {}) {
  if (!isSceneKey(key)) return '';
  const body = key.slice(6), at = body.indexOf('@'), id = at < 0 ? body : body.slice(0, at), mood = at < 0 ? '' : body.slice(at + 1);
  const base = names[id] || OPEN[id] || 'A view';
  return MOOD_WORD[mood] && !OPEN[id] ? `${base} ${MOOD_WORD[mood]}` : base;
}

/**
 * Score a landscape.
 *   s = { cx, cy: where the place (or the sun) is in the frame (-1..1, 0 the middle), size: its height as a share of the
 *         frame (0 for the open sea), mood: moodAt(), sun: the sun is in the picture, under: taken under water }
 * Returns { place, fill, light (each 0..1), total 0..100, stars 1..5, words }.
 */
export function scoreLandscape(s = {}) {
  const S = PHOTO.scene, words = [];
  const cx = Math.abs(s.cx ?? 0), cy = Math.abs(s.cy ?? 0);
  const centre = 1 - clamp(Math.hypot(cx, cy) / 0.75, 0, 1);
  const third = 1 - clamp(Math.hypot(cx - 1 / 3, cy - 1 / 3) / 0.35, 0, 1);
  const thirdX = 1 - clamp(Math.hypot(cx - 1 / 3, cy) / 0.3, 0, 1);
  const size = Math.max(0, s.size ?? 0), [f0, f1] = S.fill, empty = size <= 0 && !s.sun;   // empty: nothing to frame but sea and sky
  const place = empty ? 0.4 : Math.max(centre, Math.max(third, thirdX) * 0.95);
  const fill = size <= 0 ? 0.4 : size < f0 ? 0.3 + 0.7 * size / f0 : size <= f1 ? 1 : Math.max(0.3, 1 - (size - f1) / f1);
  const L = S.light, mood = s.mood || 'day';
  let light = s.under ? L.under : (L[mood] ?? L.day);
  if ((mood === 'dawn' || mood === 'dusk') && !s.sun && !(size > 0)) light *= 0.75;   // the golden hour with nothing in it but sea
  if (empty) words.push('just sea and sky'); else if (place > 0.8) words.push('well placed in the frame'); else if (place < 0.3) words.push('off to the edge');
  if (size > 0 && size < f0) words.push('small in the frame'); else if (size > f1) words.push('too close to take in');
  if (s.sun && (mood === 'dawn' || mood === 'dusk')) words.push('the sun low in the sky');
  else if (mood === 'dawn' || mood === 'dusk') words.push('in the warm light');
  else if (mood === 'night') words.push('taken by night');
  const w = S.weights;
  const total = Math.round(100 * clamp(w.place * place + w.fill * fill + w.light * light, 0, 1));
  let stars = 1; for (const k of S.stars) if (total >= k) stars++;
  return { place, fill, light, total, stars, words };
}

// ---- the viewfinder's readout: the light picks a sensible shutter speed and aperture (shown, not simulated)
const EXPO = { day: ['1/1000', 'F8', 0], dawn: ['1/125', 'F2.8', -0.7], dusk: ['1/125', 'F2.8', -0.7], night: ['1/8', 'F2', -2], under: ['1/250', 'F4', -1] };
export function exposureFor(mood = 'day', under = false, zoom = 1) {
  const e = under ? EXPO.under : EXPO[mood] || EXPO.day;
  return { shutter: e[0], aperture: e[1], ev: e[2], focal: Math.round(PHOTO.focal * clamp(Number(zoom) || 1, 1, 8)) };
}
PHOTO.focal = 35;   // mm: the lens at 1x (the wheel crops in up to 4x, as wildlife.js WILD.camera.zoomMax)

/** A valid state.g.photo from anything: { n } pictures taken (no limit: the counter only counts). Changes and returns g.photo. */
export function photoData(g) {
  let D = g.photo; if (!D || typeof D !== 'object' || Array.isArray(D)) D = g.photo = {};
  D.n = Number.isFinite(D.n) && D.n >= 0 ? Math.floor(D.n) : 0;
  return D;
}
