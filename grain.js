// grain.js: the rooms' wood grain (room-kit.js) on toon meshes that are built of plain triangles: the outposts' huts and what stands on the
// owner's Key. Which way a board lies is read off its triangles (the longer side of each face), once, when the mesh is made.
//   grainOf(pos, x0, z0, col, palette) -> Int16Array: (along, across) for each corner, 1/400 m; x0, z0: near the middle of the mesh. With the mesh's
//                                colours and { colour: is it wood }, what is nearer to a colour that is not wood gets OFF: a hut's boards are often too grey to know by eye
//   grainMaterial(front) -> the shore kit's solid2 with that grain on what is brown; front: its solid, on all that is not OFF; the attribute is aGr
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { GRAIN } from './room-kit.js';

const Q = 400, OFF = 32767;
export function grainOf(P, x0 = 0, z0 = 0, col = null, palette = null) {
  const n = P.length / 9, out = new Int16Array(n * 6), e = [0, 0, 0]; let pr = -1, pg = -1, pb = -1, on = true;
  const wood = (r, g, b) => { let d0 = 9, w0 = false; for (const [c, w] of palette) { const k = (r + g + b) / (c.r + c.g + c.b), d = Math.abs(r - c.r * k) + Math.abs(g - c.g * k) + Math.abs(b - c.b * k) + 0.02 * Math.abs(Math.log(k + 1e-6)); if (d < d0) { d0 = d; w0 = w; } } return w0; };
  for (let t = 0, i = 0, j = 0; t < n; t++, i += 9, j += 6) {
    if (palette) { const r = col[i], g = col[i + 1], b = col[i + 2]; if (r !== pr || g !== pg || b !== pb) on = wood(pr = r, pg = g, pb = b); if (!on) { for (let c = 0; c < 3; c++) out[j + c * 2 + 1] = OFF; continue; } }
    let len = [0, 0, 0], k = 0; for (k = 0; k < 3; k++) { const a = i + k * 3, b = i + ((k + 1) % 3) * 3; len[k] = (P[b] - P[a]) ** 2 + (P[b + 1] - P[a + 1]) ** 2 + (P[b + 2] - P[a + 2]) ** 2; }
    // the longest side of a half of a rectangle is its diagonal: the board lies along the next one down
    let h = len[0] > len[1] ? (len[0] > len[2] ? 0 : 2) : len[1] > len[2] ? 1 : 2; const p = (h + 1) % 3, q = (h + 2) % 3, sq = Math.abs(len[h] - len[p] - len[q]) < 0.08 * len[h], m = sq ? (len[p] > len[q] ? p : q) : h, a = i + m * 3, b = i + ((m + 1) % 3) * 3;
    let ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]; const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l; if (ux + uy * 1.01 + uz * 1.02 < 0) { ux = -ux; uy = -uy; uz = -uz; }
    // across it, in the face
    const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2], bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2]; e[0] = ay * bz - az * by; e[1] = az * bx - ax * bz; e[2] = ax * by - ay * bx; const w = Math.hypot(e[0], e[1], e[2]) || 1;
    let vx = (e[1] * uz - e[2] * uy) / w, vy = (e[2] * ux - e[0] * uz) / w, vz = (e[0] * uy - e[1] * ux) / w; if (vx + vy * 1.03 + vz * 1.04 < 0) { vx = -vx; vy = -vy; vz = -vz; }
    for (let c = 0; c < 3; c++) { const o = i + c * 3, x = P[o] - x0, y = P[o + 1], z = P[o + 2] - z0; out[j + c * 2] = Math.max(-32767, Math.min(32767, Math.round((x * ux + y * uy + z * uz) * Q))); out[j + c * 2 + 1] = Math.max(-32767, Math.min(32000, Math.round((x * vx + y * vy + z * vz) * Q))); }
  }
  return out;
}
const MAT = [];
export function grainMaterial(front = false) {
  return (MAT[+front] ??= makeToonMaterial({ vertexColors: true, side: front ? THREE.FrontSide : THREE.DoubleSide, key: front ? 'isle-solid2-grain-all' : 'isle-solid2-grain', onShader: (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGr; varying vec2 vGr;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvGr = aGr / ${Q}.;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vGr;\n${GRAIN}`).replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 gc = diffuseColor.rgb; ${front ? 'float gk = 1. - step(80.5, vGr.y);' : `float gr = gc.r / max(gc.g, .004), gb = gc.g / max(gc.b, .004), gk = smoothstep(1.04, 1.3, gr) * (1. - smoothstep(2.6, 3.4, gr)) * smoothstep(1.06, 1.35, gb) * (1. - smoothstep(.5, .68, gc.r));`}   // wood is brown: not grey, not red, not limewash
        vec2 gw = fwidth(vGr); if (gk > .02) diffuseColor.rgb *= mix(1., grain(vGr, floor(fract(gc.r * 91.7) * 5.), max(gw.x, gw.y) + 1e-5), gk); }`);
  } }));
}
