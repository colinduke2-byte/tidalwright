// The warm-up draws with the game's own shader variants (node, no browser).
//   node --import ./tests/zone/on-index.mjs tests/perf/prewarm-node.mjs
// three picks a shader variant per render target: an sRGB "XR" target (post.js's scene buffer, reflect.js's mirror) or the
// canvas gives the variants the game draws with; a plain target gives linear-output variants the game never uses. So every
// draw prewarm.js makes must go to an sRGB XR target or the canvas, or its program links are wasted and the real variants of
// hidden things are left to link on first sight in play. Also checks that the dry draw puts visibility and culling back.
// The browser check over the whole first session is tests/perf/hitch-path.mjs --check.
import * as THREE from 'three';
import { prewarmGame } from '../../prewarm.js';
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
const sun = new THREE.DirectionalLight(); scene.add(sun);
const a = new THREE.Group(), b = new THREE.Group(), hidden = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial());
hidden.visible = false; const culled = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
a.add(hidden); b.add(culled); scene.add(a, b);
const draws = [];
let target = null;
const renderer = {
  info: { programs: [] }, autoClear: true, shadowMap: { autoUpdate: true },
  getRenderTarget: () => target, setRenderTarget: (t) => { target = t; },
  clear() {}, initTexture() {}, compile() {},
  render(sc) { const vis = []; sc.traverseVisible((o) => { if (o.isMesh) vis.push(o); }); draws.push({ target, vis, culledOff: culled.frustumCulled === false }); },
};
const stats = await prewarmGame({ renderer, scene, camera, card: false });
const off = draws.filter((d) => d.target);
ok('the dry draw ran', off.length >= 2, `${draws.length} draws, ${off.length} off screen`);
ok('every off-screen warm-up draw goes to an sRGB XR target (the game\'s own shader variants)', off.every((d) => d.target.isXRRenderTarget === true && d.target.texture.colorSpace === THREE.SRGBColorSpace),
  off.map((d) => `${!!d.target.isXRRenderTarget}/${d.target.texture.colorSpace}`).join(' '));
ok('hidden objects are drawn once in the warm-up', off.some((d) => d.vis.includes(hidden)));
ok('frustum culling is off for the dry draw', off.some((d) => d.culledOff));
ok('visibility is put back afterwards', hidden.visible === false && a.visible && b.visible);
ok('culling is put back afterwards', culled.frustumCulled === true);
ok('the render target is put back', target === null);
ok('stats are reported', stats && Array.isArray(stats.steps) && stats.steps.length >= 4, JSON.stringify(stats.steps));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
