// Tidewright: running water. The one material every stream and waterfall is drawn with (streams.js at home, regions/north/islands/
// fjordland.js for Longfjord's falls), and where the falls stand that are to be heard. Reads no island and no region.
//   aFlow (x along in m, y across -1..1, z speed in m/s): streaks run down it, white where it drops (over 1.6 m/s), a fall proper at 8.
import * as THREE from 'three';
import { makeToonMaterial, SHARED } from './shared.js';

export const FLOW_SPEED = 1.4;   // m/s the streaks run down a stream (times 6 over a fall)
let WMAT = null;
/** Where the waterfalls stand that are to be heard [{ x, z }] (soundwire.js): filled by the island that builds them. */
export const FALLS = [];
export function waterMaterial() {   // (the north's falls run in it too: regions/north/islands/fjordland.js)
  if (WMAT) return WMAT;
  WMAT = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'stream-water', onShader: (sh) => {
    sh.uniforms.uStreamT = SHARED.time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFlow;\nvarying vec3 vFlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uStreamT; varying vec3 vFlow; float stFall = 0.0;
      float stH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float stN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(stH(i), stH(i + vec2(1, 0)), f.x), mix(stH(i + vec2(0, 1)), stH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float along = vFlow.x, across = vFlow.y, sp = vFlow.z;
          float t = uStreamT * ${FLOW_SPEED.toFixed(2)};
          float still = 1.0 - step(0.01, sp);
          vec2 q = vec2(across * 2.2, along * 0.9 - t * max(sp, 0.08));
          float streak = smoothstep(0.62, 0.9, stN(q * vec2(1.0, 0.45)) * 0.6 + stN(q * 2.3 + 5.0) * 0.4);
          float ring = still * smoothstep(0.8, 0.95, sin(length(vTwWorld.xz - floor(vTwWorld.xz / 6.0) * 6.0 - 3.0) * 4.0 - uStreamT * 1.5)) * 0.12;
          float foam = clamp((sp - 1.6) / 3.0, 0.0, 1.0);
          float churn = smoothstep(0.35, 0.75, stN(vec2(across * 3.0, along * 0.6 - t * 6.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0) * (1.0 + 0.75 * smoothstep(7.2, 7.9, sp)), clamp(streak * 0.45 * (1.0 - still) + foam * (0.55 + 0.45 * churn) + ring, 0.0, 1.0));
          if (sp > 7.2) stFall = 0.40 + 0.34 * churn + 0.22 * smoothstep(0.35, 0.8, stN(vec2(across * 7.0, along * 0.35 - t * 7.0)));
          float edge = 1.0 - smoothstep(0.7, 1.0, abs(across));
          diffuseColor.a = mix(0.78, 0.95, foam) * edge * mix(1.0, 0.92, still);
        }`)
      .replace('#include <opaque_fragment>', 'if (stFall > 0.0) outgoingLight = max(outgoingLight, uHzCol * stFall);   // (a fall in the shade of its wall is white water still, lit by the sky: it stood there as a slate-blue sheet)\n#include <opaque_fragment>');
  } });
  WMAT.transparent = true; WMAT.depthWrite = false; WMAT.polygonOffset = true; WMAT.polygonOffsetFactor = -1; WMAT.polygonOffsetUnits = -2;
  return WMAT;
}
