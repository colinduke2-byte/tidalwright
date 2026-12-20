// The sailor's picture is warmed on the loading card (perf review 2, P2-14), node only:
//   node --import ./tests/zone/on-index.mjs tests/perf/portrait-warm-node.mjs
// On New game char-ui.js draws the character into an off-screen buffer in a scene of its own (a hemisphere light, two
// directional lights, no shadows): a program variant the game's main pass never links, so it linked in play, after the card.
// prewarm.js portraitWarm() (index.html's prewarm extra list) draws a rig that way once. On three's real WebGLRenderer over a
// context that draws nothing (mock-gl.mjs): the picture drawn as char-ui.js draws it (a new rig, its lights, an sRGB target)
// links no program after the warm; the control (no warm) links at least one; the warm leaves the render target as it was.
import * as THREE from 'three';
import { mockGL } from './mock-gl.mjs';
const { portraitWarm } = await import('../../prewarm.js');
const { buildCharacter } = await import('../../character.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
function game() {
  const { gl, canvas } = mockGL(64, 36);
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;   // as index.html
  return renderer;
}
// char-ui.js's picture, step for step (lights(), previewInit(), renderTo())
function picture(R) {
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight('#cfe6f5', '#4a5a60', 1.05));
  const sun = new THREE.DirectionalLight('#fff2dc', 1.8); sun.position.set(3, 4, 3); s.add(sun);
  const rim = new THREE.DirectionalLight('#bfdcf0', 0.7); rim.position.set(-3, 2.5, -3); s.add(rim);
  const cam = new THREE.PerspectiveCamera(22, 0.6, 0.1, 30); cam.position.set(0, 1.02, 5.4); cam.lookAt(0, 0.93, 0);
  const rt = new THREE.WebGLRenderTarget(96, 160); rt.texture.colorSpace = THREE.SRGBColorSpace;
  const rig = buildCharacter({ hair: 'bob', hat: false }); s.add(rig.root); rig.root.updateMatrixWorld(true);
  const prev = R.getRenderTarget(); R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.clear(); R.render(s, cam); R.setRenderTarget(prev);
}
{
  const R = game(); const n0 = R.info.programs.length; picture(R);
  ok('control: without the warm the picture links programs of its own', R.info.programs.length > n0, `${R.info.programs.length - n0} linked`);
}
{
  const R = game(); const target = new THREE.WebGLRenderTarget(8, 8); R.setRenderTarget(target);
  await portraitWarm(R);
  ok('the warm puts the render target back', R.getRenderTarget() === target);
  R.setRenderTarget(null);
  const keys = new Set(R.info.programs.map((p) => p.cacheKey)), n1 = R.info.programs.length; picture(R);
  const fresh = R.info.programs.filter((p) => !keys.has(p.cacheKey));
  ok('after the warm the picture links no program', fresh.length === 0, `${n1} warmed, ${fresh.length} new${fresh.length ? ': ' + fresh.map((p) => p.cacheKey.slice(-40)).join(' | ') : ''}`);
}
console.log(fails ? `${fails} check(s) failed` : 'ALL PASS'); process.exit(fails ? 1 : 0);
