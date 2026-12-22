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
  rust: 0.72,        // rust weeps under the sheer
  scuff: 0.3,        // scuffs where fenders and quays rub: pale bare primer on a dark hull, grey-brown dirt on a light one
  wearAge: 0.6,      // how much hull wear counts as age
  // Dark paint (navy, black, dark green) keeps its colour in shade: under the toon light the shaded side of a dark hull is lit
  // mostly by the warm sun's lowest band and the sea-coloured sky below, which turns a dark blue or green murky olive. Dark
  // topsides get a little of their own colour as self-light and a little more saturation, fading out as the paint gets lighter.
  darkLift: 0.3,     // self-light, as a share of the paint's own colour, on the darkest paint
  darkCurve: 0.5,    // how much each plank rounds the gloss on dark paint
  darkGloss: 0.055,  // the sky's gloss on dark paint (linear, before the light)
  darkEdge: 0.03,    // the lit edge of each plank above its seam
  darkSat: 0.45,     // extra saturation on the darkest paint
  darkLum: [0.02, 0.16],   // the paint's linear luminance over which the help fades out (a mid blue gets none)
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
    float prw = (1.0 - smoothstep(0.0, 0.03 + 0.025 * pa, abs(prx - 0.5 - 0.3 * (prh - 0.5)))) * step(0.5, prh);
    float prs = wl + 0.4 + 0.6 * shipHash(vec2(prc, 9.0)), prlen = 0.12 + 0.45 * pa;
    float prl = step(py, prs) * (1.0 - smoothstep(0.0, prlen, prs - py));
    float prust = ptop * prw * prl * (0.35 + 0.65 * pn) * smoothstep(0.15, 0.75, pa + 0.6 * pw);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.27, 0.13), ${N(PATINA.rust)} * prust);
    // scuffs: pale rubbed patches along the topsides at fender height, from wear first, age second
    vec2 psq = vec2(pz * 2.6, py * 11.0), psi = floor(psq), psf = fract(psq); psf = psf * psf * (3.0 - 2.0 * psf);
    float psn = mix(mix(shipHash(psi + 11.0), shipHash(psi + vec2(12.0, 11.0)), psf.x), mix(shipHash(psi + vec2(11.0, 12.0)), shipHash(psi + vec2(12.0, 12.0)), psf.x), psf.y);
    float pscuff = ptop * smoothstep(0.74, 0.86, psn) * step(wl + 0.2, py) * (1.0 - smoothstep(wl + 0.6, wl + 0.85, py)) * clamp(1.2 * pw + 0.08 * pa, 0.0, 1.0);   // (in the band the fenders and quays reach)
    float plum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.62, 0.6, 0.55), vec3(0.42, 0.39, 0.34), smoothstep(0.25, 0.6, plum)) * (0.9 + 0.2 * psn), ${N(PATINA.scuff)} * pscuff);
    // dark paint keeps its colour in shade (the painted topsides of a larger hull only: not varnish, the bottom or the gear)
    float pdl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), pdk = ptop * step(-99.5, vDeck.w) * (1.0 - smoothstep(${N(PATINA.darkLum[0])}, ${N(PATINA.darkLum[1])}, pdl));
    if (pdk > 0.0) {   // dark paint is not flat: every plank its own tone, a lit edge above each seam, and the sky's gloss lying along them
      float qs = -vDeck.w - 1.0, qa = fwidth(qs), qn = clamp(1.15 - qa * 2.0, 0.0, 1.0), qf = fract(qs), qi = floor(qs);
      float qt = shipHash(vec2(qi, floor(pz / 2.6 + 5.0 * shipHash(vec2(qi, 2.0))) + 20.0));
      vec3 qnv = normalize(vNormal), qv = normalize(vViewPosition), qup = viewMatrix[1].xyz; if (dot(qnv, qv) < 0.0) qnv = -qnv;
      qnv = normalize(qnv + qup * (qf - 0.45) * ${N(PATINA.darkCurve)} * qn);
      vec3 qr = reflect(-qv, qnv); float qy = dot(qr, qup), qg = smoothstep(-0.35, 0.45, qy), qe = 1.0 - max(dot(qnv, qv), 0.0);
      float qlit = smoothstep(0.02 + qa, 0.05 + qa, qf) * (1.0 - smoothstep(0.1 + qa, 0.2 + qa, qf));
      diffuseColor.rgb *= 1.0 + qn * (0.5 * (qt - 0.5));
      diffuseColor.rgb += pdk * vec3(0.86, 1.0, 1.12) * (${N(PATINA.darkGloss)} * qg * (0.45 + 1.1 * qe * qe) + qn * ${N(PATINA.darkEdge)} * qlit * (0.5 + qt));
      diffuseColor.rgb *= 1.0 - 0.45 * pdk * qn * (1.0 - smoothstep(0.0, 0.035 + qa, min(qf, 1.0 - qf)));
    }
    float pdmx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), pdch = (pdmx - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) / max(pdmx, 1e-4);
    diffuseColor.rgb = max(vec3(0.0), vec3(pdl) + (diffuseColor.rgb - vec3(pdl)) * (1.0 + ${N(PATINA.darkSat)} * pdk * smoothstep(0.2, 0.5, pdch)));   // (a black stays black)
    totalEmissiveRadiance += diffuseColor.rgb * ${N(PATINA.darkLift)} * pdk;
  }`;
