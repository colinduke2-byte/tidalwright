// Tidewright light damage: the rules, with no game objects in them (docs/BOATS.md section 5). Pure functions and numbers so
// tests/damage/rules.mjs can check them in node. damage.js applies them to the boat, the screen and the save.
//
// Light and never punishing: a gentle bump does nothing, nothing ever sinks, and the worst a damaged boat does is sail about
// 14% slower than new, so the player can always get home. All wear is 0..100 per part (hull and sail wear belong to the
// shipyard record; water and fray belong to damage.js).
export const KNOT = 1.944;                      // knots per m/s (the HUD uses the same number)
export const BUMP_MIN = 1.5;                    // m/s (2.9 kt): below this a touch on rock or reef does nothing
export const LEAK_MIN = 2.0;                    // m/s (3.9 kt): from here the hull is holed a little, not only scuffed
export const WATER_MAX = 100, FRAY_MAX = 100, KIT_CAP = 20;
export const LEAK_RATE = 0.22;                  // bilge water per second for one hole: about 7.5 minutes to fill
export const PUMP_RATE = 11;                    // bilge water per second while the pump key is held
export const HEAVY_WATER = 0.0008;              // top speed lost per point of bilge water (100 points: 8%)
export const FRAY_TRIM = 0.5;                   // a fully frayed sheet trims at half speed
export const MEND_SECONDS = 2.6;                // the short action at sea
export const BOAT_COOLDOWN = 4;                 // seconds between two scrapes with the same boat

/** What a touch on rock, reef or the quay at `speed` m/s does. null when it is only a bump. */
export function groundHit(speed, kind = 'aground') {
  const v = Math.abs(speed); if (!(v >= BUMP_MIN)) return null;
  const hull = Math.min(14, Math.round((2 + (v - BUMP_MIN) * 3.4) * 10) / 10);
  const sail = 0;
  let holes = v >= LEAK_MIN ? (v >= 4 ? 2 : 1) : 0;
  if (kind === 'bottom') return { cause: kind, hull: Math.round(hull * 0.7 * 10) / 10, sail, fray: 0, holes: Math.min(1, holes), knots: Math.round(v * KNOT) };   // the keel on sand or shingle: kinder than rock
  return { cause: kind, hull, sail, fray: 0, holes, knots: Math.round(v * KNOT) };
}
/** A breaking wave of strength 0..1.5 that knocks her down (or, with `from` 'waterspout', a spout that throws her). Under 0.5 it is only spray. */
export function stormHit(strength, from = 'wave') {
  if (!(strength >= 0.5)) return null;
  const k = Math.min(1.5, strength);
  return { cause: 'storm', hull: Math.round(k * 4 * 10) / 10, sail: Math.round(k * 7 * 10) / 10, fray: Math.round(k * 22), holes: k >= 1 ? 1 : 0, knots: 0, from: from === 'waterspout' ? 'waterspout' : 'wave' };
}
/** Scraping another boat at `rel` m/s (relative speed). */
export function boatHit(rel) {
  const v = Math.abs(rel); if (!(v >= BUMP_MIN)) return null;
  return { cause: 'boat', hull: Math.min(8, Math.round((1.5 + (v - BUMP_MIN) * 2.2) * 10) / 10), sail: 0, fray: 0, holes: 0, knots: Math.round(v * KNOT) };
}
/** Top speed multiplier from the bilge water: 1 with a dry bilge. */
export const waterSpeedK = (water) => (water > 0 ? 1 - HEAVY_WATER * Math.min(WATER_MAX, water) : 1);
/** Sheet trim rate multiplier from fray: 1 when sound. */
export const frayTrimK = (fray) => (fray > 0 ? 1 - FRAY_TRIM * Math.min(FRAY_MAX, fray) / FRAY_MAX : 1);

/** The kits the chandlery sells. points: wear taken off the part. */
export const KITS = {
  patch: { name: 'Hull patch kit', short: 'hull patch', price: 45, part: 'hull', points: 35, text: 'A tarred canvas patch, copper tacks and a mallet. Takes 35 points of wear off the hull and stops a slow leak.' },
  sail:  { name: 'Sail palm and twine', short: 'sail palm and twine', price: 35, part: 'sail', points: 35, text: 'A leather palm, needles and waxed twine. Takes 35 points of wear off the sails.' },
  rope:  { name: 'Rope and whipping twine', short: 'rope and twine', price: 20, part: 'rope', points: 100, text: 'A fathom of new sheet and twine to whip the ends. Makes a frayed sheet as good as new.' },
};
export const KIT_IDS = Object.keys(KITS);

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** A clean damage record for one boat. */
export function cleanBoatDmg(d) {
  const o = { water: 0, holes: 0, fray: 0 };
  if (d && typeof d === 'object') { o.water = clamp(Math.round(+d.water) || 0, 0, WATER_MAX); o.holes = clamp(Math.round(+d.holes) || 0, 0, 3); o.fray = clamp(Math.round(+d.fray) || 0, 0, FRAY_MAX); }
  return o;
}
/** A clean saved block: { boats: { tier: {water, holes, fray} }, kits: { patch, sail, rope } }. */
export function cleanSave(d) {
  const o = { boats: {}, kits: { patch: 0, sail: 0, rope: 0 } };
  if (d && typeof d === 'object') {
    if (d.boats && typeof d.boats === 'object') for (const k of Object.keys(d.boats)) { const t = +k; if (Number.isInteger(t) && t >= 0 && t < 16) { const b = cleanBoatDmg(d.boats[k]); if (b.water || b.holes || b.fray) o.boats[t] = b; } }
    if (d.kits && typeof d.kits === 'object') for (const k of KIT_IDS) o.kits[k] = clamp(Math.round(+d.kits[k]) || 0, 0, KIT_CAP);
  }
  return o;
}
/** Apply a hit to a boat's record. Returns the wear to add { hull, sail } and the new record. */
export function applyHit(rec, hit) {
  const r = cleanBoatDmg(rec);
  r.holes = Math.min(3, r.holes + hit.holes); r.fray = Math.min(FRAY_MAX, r.fray + hit.fray);
  return { rec: r, hull: hit.hull, sail: hit.sail };
}
/** One step of the bilge: leaks add water, the pump (held) removes it. A hole stops leaking once the hull is sound again (a patch kit or the shipwright). */
export function bilgeStep(rec, dt, hullWear, pumping) {
  const r = { water: clamp(+rec.water || 0, 0, WATER_MAX), holes: rec.holes | 0, fray: rec.fray | 0 };   // (not rounded: a step is a fraction of a point)
  if (r.holes > 0 && hullWear < 1) r.holes = 0;
  let w = r.water + r.holes * LEAK_RATE * dt;
  if (pumping) w -= PUMP_RATE * dt;
  r.water = clamp(w, 0, WATER_MAX);
  return r;
}
/** Using a kit on a record and the wear: returns { rec, hull, sail, used } where hull and sail are the new wear values, or null when there is nothing to mend. */
export function useKit(id, rec, wear) {
  const K = KITS[id]; if (!K) return null;
  const r = cleanBoatDmg(rec);
  if (K.part === 'hull') {
    if (!(wear.hull > 0 || r.holes > 0)) return null;
    let hull = Math.max(0, wear.hull - K.points); if (hull < 5) hull = 0;
    r.holes = 0; return { rec: r, hull, sail: wear.sail };
  }
  if (K.part === 'sail') { if (!(wear.sail > 0)) return null; return { rec: r, hull: wear.hull, sail: Math.max(0, wear.sail - K.points) }; }
  if (!(r.fray > 0)) return null; r.fray = 0; return { rec: r, hull: wear.hull, sail: wear.sail };
}
/** Which kit the mend key reaches for first: the one for the worst thing she has, among the kits aboard. */
export function pickKit(kits, rec, wear) {
  const r = cleanBoatDmg(rec), need = [];
  if (wear.hull > 0 || r.holes > 0) need.push(['patch', (wear.hull || 0) + r.holes * 20]);
  if (wear.sail > 0) need.push(['sail', wear.sail]);
  if (r.fray > 0) need.push(['rope', r.fray * 0.8]);
  need.sort((a, b) => b[1] - a[1]);
  const have = need.find(([id]) => (kits[id] | 0) > 0);
  return { id: have ? have[0] : null, needs: need.map((n) => n[0]) };
}
/** How much water a boat draws, metres: the tier's draught (which counts the deep keel), 80% of it without the keel; the small boats float in tune.ground with the board up. */
/** Squat: a hull at speed sits deeper, about 0.015 m per (m/s) squared (0.5 m at 12 knots). */
export const squat = (speed) => 0.015 * speed * speed;
/** Metres a keel can plough into a soft sandy bottom without harm (a sand flat, not a reef): she slows and is warned, but takes no damage. */
export const SAND_GIVE = 0.25;
export const draftOf = (tier, hasKeel) => (tier.tune && tier.tune.ground ? tier.tune.ground : tier.draught * (hasKeel ? 1 : 0.8));
/** Depth under the keel in metres -> what to say at this speed (m/s), or null. level 1 shallow, 2 very shallow. */
export function shallowWarning(clearance, speed) {
  if (!(Math.abs(speed) >= 0.8) || !(clearance > 0)) return null;
  const c = Math.max(0, clearance).toFixed(1);
  if (clearance < 0.4) return { level: 2, text: `Very shallow: only ${c} m under the keel. Slow down or turn away.` };
  if (clearance < 1.2) return { level: 1, text: `The water is shallow: ${c} m under the keel.` };
  return null;
}
/** The home jetty's plan (world.js addDock: a 2.3 m walkway from zroot out to zend, its last 3.6 m a head 3.9 m wide reaching
 *  east). True when any of `pts` ([{ x, z }], points on her centreline) lies within `pad` m of it: her side is against the
 *  jetty or its piles. A touch anywhere else near it is the seabed there (the sand of the landing beside the root). */
export function jettyTouch(dock, pts, pad = 1) {
  if (!dock || !Number.isFinite(dock.x)) return false;
  for (const p of pts) {
    if (p.z > dock.zroot + pad || p.z < dock.zend - 0.4 - pad) continue;
    const east = p.z < dock.zend + 3.6 + pad ? 2.75 : 1.15;
    if (p.x >= dock.x - 1.15 - pad && p.x <= dock.x + east + pad) return true;
  }
  return false;
}
/** Plain sentence for a hit, naming the real cause. `place`: 'reef' | 'rocks' | 'dock' | 'aground'; `other`: the other boat's name. */
export function hitText(hit, place = 'aground', other = 'another boat') {
  const kt = `${hit.knots} ${hit.knots === 1 ? 'knot' : 'knots'}`;
  let a;
  if (hit.cause === 'storm') {
    return `${hit.from === 'waterspout' ? 'A waterspout' : 'A breaking wave'} knocked her down.${hit.sail >= 4 ? ' The sails are chafed' : ' The hull took a knock'}${hit.fray >= 15 ? ' and a sheet is fraying.' : '.'}${hit.holes ? ' She is taking a little water.' : ''}`;
  }
  if (hit.cause === 'boat') a = `You scraped alongside ${other} at ${kt}.`;
  else if (place === 'reef') a = `You hit the reef at ${kt}.`;
  else if (place === 'rocks') a = `You hit the rocks at ${kt}.`;
  else if (place === 'bottom') a = `The keel touched the bottom at ${kt}.`;
  else if (place === 'dock') a = `You hit the dock hard at ${kt}.`;
  else a = `You ran aground at ${kt}.`;
  const b = hit.holes ? 'The hull is scraped and taking a little water.' : 'The hull is scuffed.';
  return `${a} ${b}`;
}
