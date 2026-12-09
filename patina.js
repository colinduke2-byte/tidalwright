// Tidewright: wear on the hull, drawn by the hull's shader alone (no geometry, no draw calls): plank seams that show at a
// distance, waterline grime and a fringe of weed, rust weeping from the chainplates and fastenings, scuffs along the
// topsides where fenders and quays rub. Each is scaled by her wear (the shipyard's hull wear, 0..1, which damage and
// age raise) and her age as built (hulls.js PATINA_AGE: a working smack is older than a yacht-kept schooner).
// ship.js hullMaterial splices PATINA_GLSL in after the paint, for painted topsides and the bottom; it reads
//   vDeck   (boat-frame position, aDeck flag): flag > 0.5 deck planks (left alone), <= -0.5 a larger hull's topsides (seams,
//           rust and scuffs go only there; the deck gear in the same batch carries 0), anything low enough for grime and weed
//   uPatina (wear 0..1, age 0..1, waterline y, plank height m)
import * as THREE from 'three';

// Every number the look uses, in one place.
export const PATINA = {
  seam: 0.22,        // darkening of a plank seam at full age, seen from afar (the near strake lines are ship.js's own)
  grime: 0.32,       // brown-green grime just above the waterline, at full age
  grimeH: 0.16,      // how high it climbs (m) at full age and wear
  weed: 0.55,        // the weed fringe under the waterline
  rust: 0.65,        // rust weeps under the sheer
  scuff: 0.2,        // pale scuffs where fenders and quays rub
  wearAge: 0.6,      // how much hull wear counts as age
};
export const PATINA_AGE = { 0: 0.3, 1: 0.35, 2: 0.25, 3: 0.2, 6: 0.75, 7: 0.6 };

/** A new uPatina uniform for one hull material (age as built, wear 0). */
export function patinaUniform(age = 0.3) { return { value: new THREE.Vector4(0, age, 0.0, 0.15) }; }
/** Set a model's hull wear (0..1) on every hull material under root. Call it every frame: it writes on a change, and
 *  looks again about once a second (a refit builds new materials); no allocation. */
let wearNow = 0;
const writeWear = (o) => { const u = o.material && o.material.userData && o.material.userData.patina; if (u) u.value.x = wearNow; };
export function setHullWear(root, wear) {
  if (!root) return;
  const w = Math.max(0, Math.min(1, +wear || 0)), d = root.userData;
  d.patinaN = (d.patinaN | 0) + 1;
  if (d.patinaWear === w && d.patinaN < 60) return;
  d.patinaWear = w; d.patinaN = 0; wearNow = w;
  root.traverse(writeWear);
}
/** Set the age as built for her tier (refitBoatModel). */
export function setHullAge(mat, tier) { const u = mat && mat.userData.patina; if (u) u.value.y = PATINA_AGE[tier] ?? 0.3; }

// The fragment code. shipHash(vec2) is ship.js's hash; it runs after the paint and the wet line have set diffuseColor.
const N = (v) => v.toFixed(3);
export const PATINA_GLSL = `
  if (vDeck.w < 0.2 && vDeck.w > -150.0) {
    float pw = uPatina.x, pa = clamp(uPatina.y + ${N(PATINA.wearAge)} * pw, 0.0, 1.0);
    float pz = vDeck.z, py = vDeck.y, wl = uPatina.z, ptop = step(vDeck.w, -0.5);   // ptop: the topsides of a larger hull (they carry a strake number)
    vec2 pq = vec2(pz * 2.3, py * 9.0), pi0 = floor(pq), pf = fract(pq); pf = pf * pf * (3.0 - 2.0 * pf);
    float pn = mix(mix(shipHash(pi0), shipHash(pi0 + vec2(1.0, 0.0)), pf.x), mix(shipHash(pi0 + vec2(0.0, 1.0)), shipHash(pi0 + vec2(1.0, 1.0)), pf.x), pf.y);
    // plank seams: a soft line every plank, faint up close (the near lines are drawn already), plainer from afar
    float ps = py / uPatina.w, pas = fwidth(ps);
    float pseam = (1.0 - smoothstep(0.0, 0.08 + pas * 1.5, abs(fract(ps) - 0.5) - 0.42)) * step(wl + 0.12, py) * clamp(pas * 4.0, 0.25, 1.0) * ptop;
    diffuseColor.rgb *= 1.0 - ${N(PATINA.seam)} * pa * pseam;
    // grime above the waterline: a ragged brown-green band that climbs with age, thickest on the waterline
    float pgh = ${N(PATINA.grimeH)} * (0.35 + 0.65 * pa), pgu = (py - wl) / pgh;
    float pgrime = (1.0 - smoothstep(0.0, 1.0, pgu + 0.35 * (pn - 0.5))) * step(-0.02, pgu);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.31, 0.20) * (0.8 + 0.4 * pn), ${N(PATINA.grime)} * pa * pgrime);
    // weed under the waterline: green fringes hanging down, ragged at the bottom edge
    float pwd = (wl - py) / (0.05 + 0.25 * pa), pwf = shipHash(vec2(floor(pz * 14.0), 7.0));
    float pweed = step(0.0, pwd) * (1.0 - smoothstep(0.3 + 0.7 * pwf, 1.0 + 0.6 * pwf, pwd));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.36, 0.17) * (0.75 + 0.5 * pn), ${N(PATINA.weed)} * pa * pweed);
    // rust weeps: thin streaks running down from fastenings in a row under the sheer, longer and redder with age and wear
    float prc = floor(pz * 1.6), prx = fract(pz * 1.6), prh = shipHash(vec2(prc, sign(vDeck.x) + 3.0));
    float prw = (1.0 - smoothstep(0.0, 0.035, abs(prx - 0.5 - 0.3 * (prh - 0.5)))) * step(0.55, prh);
    float prs = wl + 0.4 + 0.6 * shipHash(vec2(prc, 9.0)), prlen = 0.12 + 0.45 * pa;
    float prl = step(py, prs) * (1.0 - smoothstep(0.0, prlen, prs - py));
    float prust = ptop * prw * prl * (0.25 + 0.75 * pn) * smoothstep(0.25, 0.9, pa + 0.5 * pw);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.27, 0.13), ${N(PATINA.rust)} * prust);
    // scuffs: pale rubbed patches along the topsides at fender height, from wear first, age second
    vec2 psq = vec2(pz * 2.6, py * 11.0), psi = floor(psq), psf = fract(psq); psf = psf * psf * (3.0 - 2.0 * psf);
    float psn = mix(mix(shipHash(psi + 11.0), shipHash(psi + vec2(12.0, 11.0)), psf.x), mix(shipHash(psi + vec2(11.0, 12.0)), shipHash(psi + vec2(12.0, 12.0)), psf.x), psf.y);
    float pscuff = ptop * smoothstep(0.74, 0.86, psn) * step(wl + 0.2, py) * (0.8 * pw + 0.2 * pa);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.74, 0.66), ${N(PATINA.scuff)} * pscuff);
  }`;
