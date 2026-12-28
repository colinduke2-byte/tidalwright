// Tidewright: surf on the reef crests (Phase 9, workstream C). The swell stands up and breaks where it meets a reef
// crest just under the surface: the face steepens, a white lip pitches forward, and a bore of whitewater runs in over
// the reef flat and fades. Each break is timed by the main swell running (ocean.js uWaveA[0]), so a set
// rolls along the reef the way the water itself moves, and it grows and dies with the sea state: the quietest weather leaves a
// faint line of foam, a fair-weather swell a clear white line you can see from a mile off, a storm a wide band of white.
// Gaps in the crest (surge channels) do not break. The beach surf and the swash are drawn by the water itself (ocean.js
// WATER_FRAG shoreline block) and the shore's swash ribbons (shore.js); this module only adds the breakers on the reefs.
//
// const surf = createSurf({ scene, ocean, world, corals });   (index.html makes it once, after the reefs)
//   surf.lines        the crest lines in use: [{ id, island, mesh, along0, pts: [{ x, z, nx, nz, depth, k }] }] (k: 0..1 break strength)
//   surf.meshes       one mesh per island group (at most SURF.maxMeshes draw calls, each culled on its own)
//   surf.stats        { lines, stations, triangles, meshes }
//   surfRing(lines, H, opts)   the same breakers round a rock that stands in the sea (an island's own build adds it, through SURF_RING in foamtex.js)
//   surf.strengthAt(l, i, t) tests: the break strength the shader gives station i of line l (CPU copy of the shader's rule)
// Look only: nothing here touches heightAt, the boat or the sailing. Nothing is updated per frame on the CPU: the time
// and the swell come from the ocean's own uniforms.
import { cutMesh } from './hullcut.js';   // nothing of the sea inside a hull
import * as THREE from 'three';
import { SHARED } from './shared.js';
import { WAVEFIELD_GLSL, FIELD_WAVES } from './wavefield.js';
import { FOAM_GLSL, FOAM_U, SURF_RING } from './foamtex.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ───────────────────────── Every number, in one table ─────────────────────────
export const SURF = {
  step: 2,                 // spacing of the breaker stations along a crest (m)
  // Rows of the ribbon across the crest: metres seaward (+) of the crest line, landward (-). The lip stands on the first
  // rows, the bore of whitewater runs in over the rest.
  rows: [3.2, 1.6, 0.6, -0.6, -2.4, -5, -8.5, -12.5, -17],
  lift: 0.05,              // the ribbon rides this far above the water it sits on (m), so it never dips under the surface
  // Breaking. hs is the swell height (m, from the waves running); a crest at depth d breaks with strength
  // sstep(breakK[0], breakK[1], hs / d) (a wave breaks at about 0.8 of the depth).
  breakK: [0.2, 0.9],
  depthMin: 0.35,          // depth floor for that ratio (m)
  lipH: 0.42,              // the lip at its highest, per metre of swell height (m)
  splashH: 0.16,           // the plunge throws the whitewater up this much per metre of swell height (m)
  boreH: 0.07,             // the running bore's hump, per metre of swell height (m)
  boreRun: 16,             // how far in the whitewater runs over one swell period (m); keep it within the last row
  exposure: 0.3,           // a crest the swell runs along or away from still breaks this much (refraction wraps it round)
  set: 7,                  // swell periods from one set to the next: the waves of a set break harder than those of a lull
  setLow: 0.55,            // strength in the lull between sets (of the set's)
  jitter: 0.18,            // the break moves this share of a period along the reef, so the whole crest never breaks at once
  ends: 3,                 // stations at each end of a line that fade in and out
  // the ring round a rock that stands in the sea (surfRing) also keeps a wash at its foot in fair weather, when the breakers are low and lie flat under a boat's
  // eye: from calm[1] m of swell and more there is none (the breakers are all there is), under calm[0] all of it. wash: how much of the water is white at
  // the rock, and farther out; climb: how far up the rock the surge heaps, out: how far
  // the ribbon stands farther off then (the drawn rock bulges past its contour) (m)
  calm: [1.4, 2.3], wash: [0.62, 0.3], climb: 0.6, out: 2.4,
  dive: 0.75,              // seen from under water the surf is this much fainter (the surface hides most of it)
  maxTris: 20000, maxMeshes: 3,   // the budget: triangles and draw calls in any view (docs/SHOWCASE-REVIEW.md, agent C)
  // Crest lines of the coral reef sites (corals.js REEF_SPOTS), in each site's own frame (s seaward of the spot, u along):
  // fringing reefs carry their crest band s = 12.5 to 20 m, a barrier reef along the edge of its reef flat (s = 2 to 4 m).
  // top: the crest's highest rock (m below the surface), which is what the swell breaks on. gap: noise level above which
  // the crest has a surge channel (the fringing reef's own rule: N(u * 0.09, 5.5) > 0.3).
  spots: {
    fringing: { s: 16, L: 50, top: 1.7, gap: 0.3, gapF: 0.09 },
    barrier: { s: 3, L: 54, top: 1.3, gap: 0.42, gapF: 0.05 },
  },
  seabed: [-7, -0.15],     // a station is kept only where the seabed lies between these heights (m): not on land, not in deep water
  // The beach surf, drawn by the water itself (ocean.js WATER_FRAG shoreline block, as #defines):
  water: {
    breakAt: 1.25,         // the swell breaks where the depth is this many times its height (m per m)
    dbMin: 0.35, dbMax: 4.2,   // but never in less or more water than this (m)
    shelter: 0.35,         // a beach in a wide shallow lagoon (blurred depth under 1.5 m) gets this share of the surf
    probe: 3,              // the seabed slope is measured over +/- this far (m, one cell of the near depth map)
    slope: [0.012, 0.04],  // bores run only where the seabed rises at least this steeply (fading in): not across a flat
    farSlope: 0.05,        // outside the near depth map the slope is taken as this
    space: 1.9,            // bores per unit of sqrt(depth in m): how close they follow one another (they bunch up as they shoal)
    set: 7, setLow: 0.6,   // a set every this many swell periods; the lull's bores are this share of the set's
    face: 0.16,            // how much darker the face stands just before it breaks
  },
};
// ocean.js reads the beach surf's numbers as #defines.
export function surfWaterGlsl(W = SURF.water) {
  const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
  return [`#define SF_BREAK ${f(W.breakAt)}`, `#define SF_DB_MIN ${f(W.dbMin)}`, `#define SF_DB_MAX ${f(W.dbMax)}`, `#define SF_SHELTER ${f(W.shelter)}`,
    `#define SF_PROBE ${f(W.probe)}`, `#define SF_SLOPE vec2(${f(W.slope[0])}, ${f(W.slope[1])})`, `#define SF_FAR_SLOPE ${f(W.farSlope)}`,
    `#define SF_SPACE ${f(W.space)}`, `#define SF_SET ${f(W.set)}`, `#define SF_SET_LOW ${f(W.setLow)}`, `#define SF_FACE ${f(W.face)}`].join('\n  ');
}

// ───────────────────────── Crest lines ─────────────────────────
// A small deterministic value noise for the surge channels of the coral sites (corals.js keeps its own noise private).
function hash(i, j) { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;   // -1..1
}

/** The crest lines: the home reef's (reef.js crestLine, when the reef has one) and the coral sites' fringing and barrier crests. */
export function crestLines({ world, corals } = {}) {
  const out = [], groundAt = (x, z) => (world?.groundAt ? world.groundAt(x, z) : -2);
  const home = world?.reefApi?.crestLine?.(SURF.step);
  if (Array.isArray(home) && home.length > 1) {
    const pts = [];
    for (const p of home) {
      if (![p.x, p.z, p.nx, p.nz].every(Number.isFinite)) continue;
      const y = Number.isFinite(p.y) ? p.y : groundAt(p.x, p.z);
      if (y < SURF.seabed[0] || y > SURF.seabed[1]) { pts.push(null); continue; }
      pts.push({ x: p.x, z: p.z, nx: p.nx, nz: p.nz, depth: -y, k: 1 - clamp(+p.gap || 0, 0, 1) });
    }
    for (const seg of splitRuns(pts)) out.push({ id: 'home-reef', island: 'home', pts: seg });
  }
  let sites = [];
  try { sites = corals?.sites ?? []; } catch (e) { sites = []; }   // (planning the spots only reads the seabed)
  for (const s of sites) {
    const S = SURF.spots[s?.type]; if (!S || ![s.x, s.z, s.nx, s.nz].every(Number.isFinite)) continue;
    const nx = s.nx, nz = s.nz, tx = nz, tz = -nx, pts = [];
    for (let u = -S.L; u <= S.L + 1e-6; u += SURF.step) {
      const x = s.x + nx * S.s + tx * u, z = s.z + nz * S.s + tz * u, y = groundAt(x, z);
      if (y < SURF.seabed[0] || y > SURF.seabed[1]) { pts.push(null); continue; }
      const gap = sstep(S.gap - 0.12, S.gap + 0.12, vnoise(u * S.gapF + (s.seed || 0) * 0.37, 5.5));
      pts.push({ x, z, nx, nz, depth: Math.min(-y, S.top), k: 1 - gap });
    }
    for (const seg of splitRuns(pts)) out.push({ id: s.id, island: islandOf(s), pts: seg });
  }
  return out;
}
const islandOf = (s) => String(s.id || '').split('-')[0] || 'sea';
// Runs of kept stations (null breaks a run); a run shorter than four stations is dropped.
function splitRuns(pts) {
  const runs = []; let cur = [];
  for (const p of pts) { if (p) cur.push(p); else { if (cur.length >= 4) runs.push(cur); cur = []; } }
  if (cur.length >= 4) runs.push(cur);
  return runs;
}

// ───────────────────────── The breaker ribbons ─────────────────────────
// Per vertex: position = the crest station moved s along its seaward normal, at sea level (the shader puts it on the
// water); aSurf = (s, metres along the crest, break strength 0..1, crest depth m, negative on a ring: the calm wash); aSurfN = the station's seaward normal.
function ribbonGeometry(lines) {
  const R = SURF.rows.length, pos = [], att = [], nrm = [], idx = [];
  let along = 0, stations = 0;
  for (const L of lines) {
    const n = L.pts.length, base0 = pos.length / 3;
    L.along0 = along;   // where this line starts along its mesh (strengthAt reads it)
    for (let i = 0; i < n; i++) {
      const p = L.pts[i], e = Math.min(i, n - 1 - i), taper = sstep(-0.5, SURF.ends, e);
      for (const s of SURF.rows) { pos.push(p.x + p.nx * s, 0, p.z + p.nz * s); att.push(s, along, p.k * taper, p.depth); nrm.push(p.nx, p.nz); }
      if (i > 0) { const a = base0 + (i - 1) * R, b = base0 + i * R; for (let r = 0; r < R - 1; r++) idx.push(a + r, a + r + 1, b + r, a + r + 1, b + r + 1, b + r); }
      if (i < n - 1) along += Math.hypot(L.pts[i + 1].x - p.x, L.pts[i + 1].z - p.z);
      stations++;
    }
    along += 37;   // a new line starts its own lace pattern
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSurf', new THREE.Float32BufferAttribute(att, 4));
  g.setAttribute('aSurfN', new THREE.Float32BufferAttribute(nrm, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 6;   // the swell moves the ribbon about; never cull a piece still in view
  return { g, stations, tris: idx.length / 3 };
}

// The shader. The vertex stage rides the swell (the same Gerstner set as the water: ocean.js WATER_VERT) and shapes the
// break; the fragment stage draws the foam. One break per swell period:
//   x = 0 .. 0.16   the swell crest arrives and the face stands up: the lip rises along the first rows
//   x = 0.16 .. 0.3 the lip pitches over and explodes in white across the crest
//   x = 0.25 .. 1   a bore of whitewater runs in over the reef flat, thinning to lace, and fades
const SURF_GLSL = /* glsl */`
  uniform vec4 uWaveA[NWS]; uniform vec2 uWaveB[NWS]; uniform float uWavePh[NWS]; uniform int uWaveN; uniform float uT; uniform vec3 uFocus;
  uniform vec4 uSurfA;   // breakK0, breakK1, depthMin, exposure
  uniform vec4 uSurfB;   // set periods, setLow, jitter, boreRun
  float twSurfHs() {   // swell height (m) from the waves running: 2.8 x the rms amplitude of the set
    float a2 = 0.0;
    for (int i = 0; i < ${FIELD_WAVES}; i++) { if (i >= uWaveN) break; a2 += uWaveA[i].w * uWaveA[i].w; }
    return 2.8 * sqrt(a2);
  }
  // the break cycle at a station: x (0..1 within the period, 0 = the crest arrives), and its strength
  vec2 twSurfCycle(vec2 pc, vec2 n, float along, float k, float depth) {
    vec4 A = uWaveA[0]; vec2 B = uWaveB[0];
    float j = sin(along * 0.031) * 0.6 + sin(along * 0.0127 + 1.7) * 0.4;
    float ph = (A.z * dot(A.xy, pc) - B.x * uT + uWavePh[0]) / 6.2831853 - j * uSurfB.z;   // (uWavePh: the moving origin, ocean.js)
    float x = fract(0.25 - ph);
    float hs = twSurfHs();
    float br = smoothstep(uSurfA.x, uSurfA.y, hs / max(depth, uSurfA.z));
    float expo = mix(uSurfA.w, 1.0, smoothstep(-0.2, 0.6, -dot(A.xy, n)));
    float setK = mix(uSurfB.y, 1.0, smoothstep(-0.35, 0.55, sin((B.x * uT) / uSurfB.x + along * 0.004)));
    return vec2(x, k * br * expo * setK);
  }
`;

function surfMaterial(ocean) {
  const U = ocean.uniforms, NWS = U.uWaveA.value.length;
  const uSurfA = { value: new THREE.Vector4(SURF.breakK[0], SURF.breakK[1], SURF.depthMin, SURF.exposure) };
  const uSurfB = { value: new THREE.Vector4(SURF.set, SURF.setLow, SURF.jitter, SURF.boreRun) };
  const uSurfC = { value: new THREE.Vector4(SURF.lipH, SURF.splashH, SURF.boreH, SURF.lift) };
  const uSurfD = { value: new THREE.Vector4(0, 0, SURF.dive, SURF.rows[SURF.rows.length - 1]) };
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uWaveA: U.uWaveA, uWaveB: U.uWaveB, uWavePh: U.uWavePh ?? { value: new Array(NWS).fill(0) }, uWaveN: U.uWaveN, uT: U.uT, uFocus: U.uFocus, uFldA: U.uFldA, uFldB: U.uFldB, uFldC: U.uFldC, uFldR: U.uFldR, uFldS: U.uFldS, uTwSea: U.uTwSea, uTwFlow: U.uTwFlow, uFldLee: U.uFldLee, uSurfA, uSurfB, uSurfC, uSurfD,
      uFoamS: ocean.look?.foam ?? { value: new THREE.Color('#f4fbff') }, uDiveS: SHARED.diveMix,
      uNightS: SHARED.night, uFoamTex: FOAM_U.uFoamTex });
    const head = `#define NWS ${NWS}\n${WAVEFIELD_GLSL}\n${SURF_GLSL}\nuniform vec4 uSurfC, uSurfD;\nvarying vec4 vSurf;\nvarying float vSurfX;\nvarying float vSurfHs;\n`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aSurf;\nattribute vec2 aSurfN;\n${head}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 p0 = (modelMatrix * vec4(transformed, 1.0)).xz;
          float s = aSurf.x; twField(p0);
          vec2 cyc = twSurfCycle(p0 - aSurfN * s, aSurfN, aSurf.y, aSurf.z, abs(aSurf.w));
          float x = cyc.x, K = cyc.y, hs = twSurfHs();
          vec3 d = vec3(0.0);
          for (int i = 0; i < NWS; i++) {   // ride the swell as the water does
            if (i >= uWaveN) break;
            vec4 a = uWaveA[i]; vec2 b = uWaveB[i];
            float dist = length(p0 - uFocus.xz);   // (the water's own fade: short waves leave its coarse far grid)
            float fade = (1.0 - smoothstep(10.0, 22.0, dist * a.z / 6.2832)) * (1.0 - smoothstep(2600.0, 4200.0, dist));
            float f = a.z * dot(a.xy, p0) - b.x * uT + uWavePh[i] + twPh(i); fade *= twAm(i);
            d.xz += a.xy * (b.y * cos(f) * fade); d.y += a.w * sin(f) * fade;
          }
          // the lip stands up on the seaward rows as the crest arrives, then pitches over
          float lip = smoothstep(0.0, 0.16, x) * (1.0 - smoothstep(0.16, 0.26, x)) * exp(-(s - 0.9) * (s - 0.9) / 2.2);
          // the plunge throws white water up across the crest
          float spl = smoothstep(0.14, 0.2, x) * (1.0 - smoothstep(0.2, 0.42, x)) * exp(-(s + 0.6) * (s + 0.6) / 4.0);
          // the bore: a low hump that runs in over the flat
          float sF = mix(0.6, -uSurfB.w, pow(smoothstep(0.2, 1.0, x), 0.75));
          float bore = exp(-(s - sF) * (s - sF) / 2.0) * (1.0 - smoothstep(0.4, 1.0, x)) * step(0.2, x);
          d.y += K * hs * (uSurfC.x * lip + uSurfC.y * spl + uSurfC.z * bore) + uSurfC.w;
          d.xz -= aSurfN * (K * hs * uSurfC.x * lip * 0.5);   // the lip leans landward as it pitches
          float cw = (1.0 - smoothstep(${SURF.calm[0].toFixed(2)}, ${SURF.calm[1].toFixed(2)}, hs)) * step(aSurf.w, 0.0);   // the wash of a fair day (a negative depth marks a ring)
          d.y += cw * ${SURF.climb.toFixed(2)} * (0.62 + 0.38 * sin(6.2831853 * x + 0.9 * sin(aSurf.y * 0.09))) * (1.0 - smoothstep(-5.0, -2.2, s));   // it heaps against the rock and sinks again
          d.xz += aSurfN * (cw * ${SURF.out.toFixed(2)});
          transformed += d;
          vSurf = vec4(s, aSurf.y, K, cw); vSurfX = x; vSurfHs = hs;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uSurfB, uSurfC, uSurfD; uniform vec3 uFoamS; uniform float uDiveS, uNightS;
        varying vec4 vSurf; varying float vSurfX; varying float vSurfHs;
${FOAM_GLSL}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        float s = vSurf.x, along = vSurf.y, K = vSurf.z, x = vSurfX;
        // the foam is the sea's own (foamtex.js), streaming landward with the bore; what follows is how much of the water is white
        float sF = mix(0.6, -uSurfB.w, pow(smoothstep(0.2, 1.0, x), 0.75)), fp = max(fwidth(along), fwidth(s)) * 0.7;
        float cw = vSurf.w, br = sin(6.2831853 * x);   // the calm wash: it does not run in, it rises and sinks against the rock
        vec4 ft = twFoamTex(mix(vec2(along, s * 1.3 - x * 6.0), vec2(along, s * 1.15 - 0.45 * br), cw)); float fc0 = ft.x;
        // the lip and the plunge: white across the crest
        float lipW = smoothstep(0.08, 0.17, x) * (1.0 - smoothstep(0.3, 0.46, x)) * (1.0 - smoothstep(1.0, 3.0, abs(s - 0.4)));
        // the bore's leading roll, solid at first and breaking up as it runs in
        float front = (1.0 - smoothstep(0.2, 1.8 + 1.5 * x, abs(s - sF))) * smoothstep(0.16, 0.22, x) * (1.0 - smoothstep(0.55, 1.0, x)) * (1.0 - 0.35 * smoothstep(0.3, 0.8, x));
        // behind it, back toward the crest: a trail that opens into threads with time
        float trail = smoothstep(-0.3, 0.3, s - sF) * (1.0 - smoothstep(0.2, 1.8, s)) * (1.0 - smoothstep(0.25, 1.0, x)) * 0.6;
        // a little foam always lies on a working crest (from the last break), more in a big sea
        float rest = (1.0 - smoothstep(0.0, 2.6, abs(s + 1.2))) * 0.28 * smoothstep(0.1, 0.6, K);
        float a = max(max(lipW, front), max(trail, rest)) * min(K * 1.15, 1.0);
        if (cw > 0.0) {   // a skirt of foam at the waterline, its rim wandering and breathing with the swell, and loose lace beyond it
          float rim = -0.7 + 0.8 * br + 2.2 * (ft.z - 0.5);
          float skirt = 1.0 - smoothstep(-1.1, 1.1, s - rim), lace = (1.0 - smoothstep(-0.5, 2.6, s)) * smoothstep(0.35, 0.75, ft.w);
          a = max(a, cw * max(skirt * mix(${SURF.wash[1].toFixed(2)}, ${SURF.wash[0].toFixed(2)}, 1.0 - smoothstep(-4.2, -1.2, s)), lace * ${(SURF.wash[1] * 0.8).toFixed(2)})) * mix(1.0, smoothstep(-6.2, -4.6, s), cw);   // (thin at its upper rim, and nothing inside the rock)
        }
        a *= smoothstep(uSurfD.w, uSurfD.w + 3.0, s) * (1.0 - smoothstep(1.6, 3.2, s));   // both ends of the ribbon fray out
        a = twFoam(fc0, min(a, 0.96), 0.18, fp);
        a *= 1.0 - uSurfD.z * uDiveS;
        vec3 fc = mix(uFoamS * 0.86, uFoamS, max(lipW, front)) * (1.0 - 0.6 * uNightS);   // dims at night as the water's foam does
        vec4 diffuseColor = vec4(fc, clamp(a, 0.0, 1.0));`);
  };
  mat.customProgramCacheKey = () => 'tw-surf';
  mat.userData.uniforms = { uSurfA, uSurfB, uSurfC, uSurfD };
  return cutMesh(mat);
}

let live = null;   // the surf's material once the game has made it (createSurf), for the rings below: no second program
/** Surge round a rock that stands straight up out of the sea (Puffin Stack): the same breakers in a ring `off` m outside each closed
 *  waterline (lines: traceContours, x and z in turn; H: the land's height), so the swell throws white against its foot and drains off it as lace; more
 *  on the side the sea comes from. One mesh, or null where there is no surf (a page without it). opts: { off, step, depth, k } */
export function surfRing(lines, H, { off = 4, step = 2.4, depth = 0.5, k = 1.9 } = {}) {
  if (!live) return null;
  const out = [], e = 1.5;
  for (const L of lines) {
    const n = L.pts.length / 2, P = Array.from({ length: n }, (_, i) => [L.pts[i * 2], L.pts[i * 2 + 1]]), cum = [0]; if (n < 6) continue;
    for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(P[i % n][0] - P[i - 1][0], P[i % n][1] - P[i - 1][1]));
    const m = Math.round(cum[n] / step), raw = []; if (m < 8) continue;
    for (let i = 0, j = 0; i < m; i++) { const s = i / m * cum[n]; while (cum[j + 1] < s) j++; const f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1), a = P[j], b = P[(j + 1) % n]; raw.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
    const mean = (A, i) => { let x = 0, z = 0; for (let q = -2; q <= 2; q++) { const p = A[(i + q + m) % m]; x += p[0]; z += p[1]; } return [x / 5, z / 5]; };   // (the ring runs smoothly past the small notches)
    const nrm = raw.map(([x, z]) => { const gx = H(x - e, z) - H(x + e, z), gz = H(x, z - e) - H(x, z + e), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; }), pts = [];
    for (let i = 0; i < m + 6; i++) {   // (its two ends fade over one another, so it closes)
      const c = mean(raw, i % m), v = mean(nrm, i % m), l = Math.hypot(v[0], v[1]) || 1, nx = v[0] / l, nz = v[1] / l; pts.push({ x: c[0] + nx * off, z: c[1] + nz * off, nx, nz, depth: -depth, k: k * (0.75 + 0.25 * vnoise(i % m * 0.31, 2.5)) });
    }
    out.push({ pts });
  }
  if (!out.length) return null;
  const mesh = new THREE.Mesh(ribbonGeometry(out).g, live); mesh.name = 'tw-surf-ring'; mesh.renderOrder = 2; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
  return mesh;
}

/** The surf: breaker ribbons on every known reef crest. */
export function createSurf({ scene, ocean, world, corals } = {}) {
  const root = new THREE.Group(); root.name = 'tw-surf';
  if (scene) scene.add(root);
  const lines = crestLines({ world, corals });
  // group by island: one mesh (one draw call) each, so a crest out of view costs nothing; at most SURF.maxMeshes
  const groups = new Map();
  for (const L of lines) { const k = groups.has(L.island) || groups.size < SURF.maxMeshes ? L.island : [...groups.keys()].pop(); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(L); }
  const mat = ocean ? surfMaterial(ocean) : null, meshes = []; live = mat; SURF_RING.make = surfRing;
  let stations = 0, tris = 0;
  for (const [island, ls] of groups) {
    const { g, stations: n, tris: t } = ribbonGeometry(ls);
    if (!t) { g.dispose(); continue; }
    if (tris + t > SURF.maxTris) { g.dispose(); continue; }   // over budget: leave the rest out (never happens with today's reefs)
    const m = new THREE.Mesh(g, mat ?? new THREE.MeshBasicMaterial()); m.name = 'tw-surf-' + island; m.renderOrder = 2;
    m.matrixAutoUpdate = false; m.updateMatrix();
    for (const L of ls) L.mesh = m.name;
    root.add(m); meshes.push(m); stations += n; tris += t;
  }
  const stats = { lines: lines.length, stations, triangles: tris, meshes: meshes.length };
  return {
    root, lines, meshes, stats, material: mat,
    // CPU copy of the shader's break rule (twSurfCycle) for station i of line l at time t: { x, k }
    strengthAt(l, i, t = ocean?.uniforms?.uT?.value ?? 0) {
      const p = lines[l]?.pts?.[i]; if (!p || !ocean) return null;
      const A = ocean.uniforms.uWaveA.value, B = ocean.uniforms.uWaveB.value, N = ocean.uniforms.uWaveN.value ?? A.length;
      let a2 = 0; for (let w = 0; w < Math.min(N, FIELD_WAVES); w++) a2 += A[w].w * A[w].w;
      const hs = 2.8 * Math.sqrt(a2);
      let along = lines[l].along0 ?? 0;
      for (let r = 1; r <= i; r++) along += Math.hypot(lines[l].pts[r].x - lines[l].pts[r - 1].x, lines[l].pts[r].z - lines[l].pts[r - 1].z);
      const j = Math.sin(along * 0.031) * 0.6 + Math.sin(along * 0.0127 + 1.7) * 0.4;
      const ph = (A[0].z * (A[0].x * p.x + A[0].y * p.z) - B[0].x * t + (ocean.uniforms.uWavePh?.value[0] ?? 0)) / TAU - j * SURF.jitter;
      const x = ((0.25 - ph) % 1 + 1) % 1;
      const br = sstep(SURF.breakK[0], SURF.breakK[1], hs / Math.max(p.depth, SURF.depthMin));
      const expo = SURF.exposure + (1 - SURF.exposure) * sstep(-0.2, 0.6, -(A[0].x * p.nx + A[0].y * p.nz));
      const setK = SURF.setLow + (1 - SURF.setLow) * sstep(-0.35, 0.55, Math.sin(B[0].x * t / SURF.set + along * 0.004));
      return { x, k: p.k * br * expo * setK, hs, along };
    },
    dispose() { for (const m of meshes) m.geometry.dispose(); mat?.dispose(); if (live === mat) live = null; root.parent?.remove(root); },
  };
}
