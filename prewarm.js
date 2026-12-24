// Tidewright: the prewarm step. Runs once behind a small loading card before the first frame, so a game starts without the
// hitches of shaders compiling and geometry and textures being uploaded the first time something is drawn.
//
//   const done = prewarmGame({ renderer, scene, camera, post, fx, extra: [() => ...] });   // returns a promise
//
// What it does, in order (each step yields to the page so the card can paint and the page never freezes for long):
//   1. compileAsync (or compile) of the whole scene graph. Three compiles the material of every object in it, visible or
//      not, so the hidden far versions, the town, the reef and the sea life that already exist are all covered.
//   2. a dry draw of each top-level group into a 4 x 4 pixel target with every hidden object shown and frustum culling off.
//      That uploads their geometry and textures and links the shadow-pass programs, the things compile alone leaves for the
//      first frame that really draws them. Visibility and culling are put back before the next frame.
//   3. initTexture for the textures the materials carry, then one real frame of the mirrored water pass, the far shadow
//      layer and the post passes (bloom, grade), so those programs are linked too.
//   4. `extra`: functions other modules hand in for what is built on demand (they run last, each in a try block).
// `warm`: objects (or a function, sync or async, that returns them) standing in for things built only after the card: they join
// the scene as one group for steps 1 and 2 (so they are compiled and drawn, shadow pass included, exactly as the game draws them)
// and leave it after. homeWarm() below is the home list (performance package E).
// Skipped on its own for automated browsers (tests) unless the page address has prewarm=1; prewarm=0 skips it anywhere.
import * as THREE from 'three';

const CARD_CSS = `
.tw-loading { position: fixed; inset: 0; z-index: 200; display: grid; place-items: center; background: #082433; color: #eaf7ff; transition: opacity .5s; font: 16px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.tw-loading.off { opacity: 0; pointer-events: none; }
.tw-loading .box { width: min(360px, 70vw); text-align: center; }
.tw-loading h1 { margin: 0 0 14px; font-size: 22px; font-weight: 600; letter-spacing: .02em; }
.tw-loading .bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.14); overflow: hidden; }
.tw-loading .bar i { display: block; height: 100%; width: 0; background: #ffd27a; border-radius: 3px; transition: width .2s; }
.tw-loading p { margin: 10px 0 0; color: #a9cbe0; font-size: 14px; min-height: 1.4em; }
@media (prefers-reduced-motion: reduce) { .tw-loading, .tw-loading .bar i { transition: none; } }
`;
const frame = () => new Promise((r) => { requestAnimationFrame(() => r()); setTimeout(r, 300); });   // a painted frame, or 300 ms at most (a hidden tab does not run frames)
const tick = () => new Promise((r) => setTimeout(r, 0));

/** True when the prewarm should run for this page: always for a person, only with prewarm=1 for an automated browser. */
export function prewarmWanted(search = typeof location !== 'undefined' ? location.search : '') {
  const q = new URLSearchParams(search).get('prewarm');
  if (q === '0') return false;
  if (q === '1') return true;
  return !(typeof navigator !== 'undefined' && navigator.webdriver);
}

export async function prewarmGame({ renderer, scene, camera, post = null, fx = null, extra = [], warm = null, card = true, log = null } = {}) {
  const t0 = performance.now(), stats = { ms: 0, programs0: 0, programs1: 0, textures: 0, steps: [] };
  const programs = () => (renderer.info.programs ? renderer.info.programs.length : 0);
  stats.programs0 = programs();
  let root = null, fill = null, msg = null;
  if (card && typeof document !== 'undefined') {
    const st = document.createElement('style'); st.textContent = CARD_CSS; document.head.appendChild(st);
    root = document.createElement('div'); root.className = 'tw-loading'; root.setAttribute('role', 'status');
    root.innerHTML = '<div class="box"><h1>Tidewright</h1><div class="bar"><i></i></div><p>Preparing the sea</p></div>';
    document.body.appendChild(root); fill = root.querySelector('i'); msg = root.querySelector('p');
  }
  const progress = (k, text) => { if (fill) fill.style.width = Math.round(k * 100) + '%'; if (msg && text) msg.textContent = text; };
  const step = async (name, fn) => { const s = performance.now(); try { await fn(); } catch (e) { console.warn(`Prewarm step "${name}" failed (${e.message})`); } stats.steps.push([name, Math.round(performance.now() - s)]); await tick(); };
  const hold = { size: new THREE.Vector2(), autoClear: renderer.autoClear, target: renderer.getRenderTarget(), shadowAuto: renderer.shadowMap.autoUpdate };
  const warmGroup = new THREE.Group(); warmGroup.name = 'tw-prewarm-warm';
  try {
    const f0 = performance.now(); await frame();   // let the card paint before the first long task
    stats.steps.push(['card', Math.round(performance.now() - f0)]);
    if (warm) await step('warm list', async () => {
      const items = await (typeof warm === 'function' ? warm() : warm);
      for (const o of items || []) if (o && o.isObject3D) warmGroup.add(o);
      if (warmGroup.children.length) scene.add(warmGroup);
    });
    progress(0.05, 'Compiling shaders');
    await step('compile', async () => {
      if (typeof renderer.compileAsync === 'function') await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera);
    });
    progress(0.4, 'Uploading the world');
    // 2. a dry draw of each top-level group, everything hidden shown, nothing culled, into a tiny target
    await step('draw', async () => {
      // marked as an sRGB "XR" target like post.js's scene buffer and reflect.js's mirror: three then picks the very shader
      // variants the game draws with (a plain target would link a second, linear-output variant of every material, never used)
      const rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
      rt.texture.colorSpace = THREE.SRGBColorSpace; rt.isXRRenderTarget = true;
      const kids = scene.children.filter((c) => !c.isLight);
      const saved = [];
      const lights = []; scene.traverse((o) => { if (o.isLight) lights.push(o); });
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i], changed = [];
        // only this group is drawn (the lights stay on, they decide which program variants are needed)
        const was = kids.map((o) => o.visible); kids.forEach((o) => { o.visible = o === k; });
        k.traverse((o) => { if (o.visible === false && o !== k) { changed.push([o, 'v']); o.visible = true; } if (o.frustumCulled) { changed.push([o, 'f']); o.frustumCulled = false; } });
        try { renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera); } catch (e) { /* one odd group must not stop the others */ }
        for (const [o, w] of changed) { if (w === 'v') o.visible = false; else o.frustumCulled = true; }
        kids.forEach((o, j) => { o.visible = was[j]; });
        progress(0.4 + 0.4 * (i + 1) / kids.length);
        if (i % 3 === 2) await tick();
      }
      renderer.setRenderTarget(hold.target); rt.dispose(); saved.length = 0;
    });
    scene.remove(warmGroup); warmGroup.clear();   // the stand-ins leave before anything else is drawn (their programs stay linked)
    progress(0.8, 'Warming the water and the sky');
    await step('textures', async () => {
      const seen = new Set();
      scene.traverse((o) => {
        const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of mats) for (const key in m) { const v = m[key]; if (v && v.isTexture && !seen.has(v) && v.image && !v.isRenderTargetTexture) { seen.add(v); try { renderer.initTexture(v); } catch (e) { /* not uploadable yet */ } } }
      });
      stats.textures = seen.size;
    });
    await step('passes', async () => {
      if (fx && fx.prepass) fx.prepass(true);
      if (post && post.render) post.render(scene, camera);
      else renderer.render(scene, camera);
    });
    progress(0.92, 'Almost ready');
    for (const f of extra) { await step('extra', async () => { await f(); }); }
    renderer.setRenderTarget(hold.target);
  } finally {
    if (warmGroup.parent) { scene.remove(warmGroup); warmGroup.clear(); }
    stats.programs1 = programs(); stats.ms = Math.round(performance.now() - t0);
    progress(1, 'Ready');
    if (root) { root.classList.add('off'); setTimeout(() => root.remove(), 700); }
    if (log) log(stats);
  }
  return stats;
}

// ---------- the home warm list (performance package E) ----------
// Programs the home path linked after the loading card (hitch-path --check), each matched to its material by the 3.4b method
// (every frame that linked a program, the scene's materials whose program it was). The things that draw with them are built only
// after the card (on New game, on the way, at a dive site, in town), so they get stand-ins here, drawn as those things are drawn:
// the same material (or, where the material is a plain shared.js toon one with no shader of its own, a lookalike with its key, as
// in task 3.4b) on a plain or instanced mesh, with an instance colour where the real one has one. Made once and kept: a disposed
// material would release its program. The land proxies' two passes and the boat's worn sails are warmed by index.html's extra list.
//   poi-sdf.js rockMaterial (the landmarks and discoveries, plain and instanced), zones.js wreckMaterial (the home wreck), corals.js
//   coralWarm (the coral pools, instanced with instance colours), cliff-kit.js chalkMaterial (Gullhaven's cliffs), shore.js's leaf and its depth twin (palm crowns casting their
//   shadows near an island: the shadow pass of an instanced, coloured set),
//   lagoons.js 'lagoon-grass', encounters.js encounterWarm (spray), ruins.js's fish (a keyless toon), reef-life.js reefLifeWarm
//   (the cleaner wrasse), folk-acts.js 'folk-props' (the town folk's satchels, aprons and spectacles).
let HOME = null;
export async function homeWarm() {
  if (HOME) return HOME;
  const [{ makeToonMaterial }, { rockMaterial }, { wreckMaterial }, { coralWarm }, { mats: shoreMats, plume }, { encounterWarm }, { reefLifeWarm }] = await Promise.all([
    import('./shared.js'), import('./poi-sdf.js'), import('./zones.js'), import('./corals.js'), import('./shore.js'), import('./encounters.js'), import('./reef-life.js')]);
  const { chalkMaterial } = await import('./cliff-kit.js'), { roomMaterial } = await import('./room-kit.js'), { stoneMaterial, weedMaterial } = await import('./opensea-sunk.js');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9).fill(1), 3));
  // a stand-in: o = { inst, icol, recv, cast, depth }
  const stand = (mat, o = {}, name = '') => {
    const m = o.inst ? new THREE.InstancedMesh(g, mat, 1) : new THREE.Mesh(g, mat);
    if (o.icol) m.setColorAt(0, new THREE.Color(1, 1, 1));
    m.receiveShadow = !!o.recv; m.castShadow = !!o.cast; if (o.depth) m.customDepthMaterial = o.depth;
    m.name = 'prewarm-' + name; return m;
  };
  const corals = coralWarm(), leaf = shoreMats().leaf;
  HOME = [
    stand(rockMaterial(), { recv: true }, 'poi-rock'),
    stand(rockMaterial(), { inst: true, recv: true }, 'poi-rock-set'),
    stand(wreckMaterial(), { recv: true }, 'wreck-lit'),
    stand(stoneMaterial(), { recv: true }, 'sunk-stone'), stand(weedMaterial(), { recv: true }, 'sunk-weed'),   // (the drowned church and temple)
    stand(chalkMaterial(), { recv: true }, 'chalk-cliffs'),
    stand(roomMaterial(), {}, 'rooms'),   // the furnished rooms (town-rooms.js, the owner's house): the first door you go in at links nothing new
    ...corals,
    stand(leaf, { inst: true, icol: true, recv: true, cast: true, depth: leaf.userData.depth }, 'leaf-cast'),
    stand(makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'lagoon-grass' }), { inst: true }, 'lagoon-grass'),
    ...encounterWarm(),
    stand(makeToonMaterial({}), { inst: true, icol: true }, 'ruins-fish'),
    ...reefLifeWarm(),
    stand(makeToonMaterial({ vertexColors: true, key: 'folk-props' }), { inst: true }, 'folk-props'),
    plume(0, 0, 0, { count: 1 }).obj,   // smoke and steam: the wrecks', Emberpeak's, the falls'
  ];
  return HOME;
}

// ---------- the sailor's picture (perf review 2, P2-14) ----------
// New game opens the look panel (char-ui.js), whose picture draws the character material into an off-screen buffer in a scene
// of its own: a hemisphere light and two directional lights, no shadows, linear output. That variant of the program was the one
// program the home path still linked after the card. Drawn here once, the same way, into a 4 x 4 buffer; the rig is kept (a
// disposed material would release its program).
let PORTRAIT = null;
export async function portraitWarm(renderer) {
  if (!PORTRAIT) {
    const { buildCharacter } = await import('./character.js');
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight('#cfe6f5', '#4a5a60', 1.05));   // as char-ui.js lights()
    const sun = new THREE.DirectionalLight('#fff2dc', 1.8); sun.position.set(3, 4, 3); s.add(sun);
    const rim = new THREE.DirectionalLight('#bfdcf0', 0.7); rim.position.set(-3, 2.5, -3); s.add(rim);
    const rig = buildCharacter({}); rig.autoLOD = false; rig.autoWet = false; s.add(rig.root);
    rig.root.traverse((o) => { o.frustumCulled = false; });
    const cam = new THREE.PerspectiveCamera(22, 1, 0.1, 30); cam.position.set(0, 1.02, 5.4); cam.lookAt(0, 0.93, 0);
    const rt = new THREE.WebGLRenderTarget(4, 4); rt.texture.colorSpace = THREE.SRGBColorSpace;
    PORTRAIT = { s, rig, cam, rt };
  }
  const R = renderer, prev = R.getRenderTarget();
  try { R.setRenderTarget(PORTRAIT.rt); R.render(PORTRAIT.s, PORTRAIT.cam); } finally { R.setRenderTarget(prev); }
  return PORTRAIT;
}

// ---------- a region's materials, warmed at sea (Phase 11, task 2.1; docs/PHASE11.md section 2, "Warm") ----------
// A region package's warm() lists what the page has not drawn yet (three.js materials or meshes, or functions that make one).
// The region loader hands them to a warmer while the boat is still on the open sea, and the warmer compiles ONE a frame, with
// the scene's own lights and fog (so three links the very program variants the game will draw with), as a plain mesh and as an
// instanced one (the island kits scatter with InstancedMesh), and uploads its textures. Arrival then compiles nothing new.
//   const warmer = createWarmer({ renderer, scene, camera });
//   warmer.add(pkg.warm());   warmer.step()  (one item; returns true while more wait)   warmer.pending, warmer.stats
// An item with a slow() (boatkit.js kitWarm) is built over as many frames as it needs: slow() returns WARM_AGAIN until it is whole.
export const WARM_AGAIN = Symbol('warm again');
export function createWarmer({ renderer, scene, camera }) {
  const queue = [], geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  const stats = { added: 0, warmed: 0, failed: 0, programs: 0, textures: 0, maxMs: 0 };
  let lights = null, stage = null;
  const programs = () => (renderer.info && renderer.info.programs ? renderer.info.programs.length : 0);
  // the scene's lights, gathered once per batch: compile() then needs no walk over the whole scene for each item
  function stageScene() {
    lights = []; scene.traverse((o) => { if (o.isLight) lights.push(o); });
    stage = Object.create(scene);
    stage.traverseVisible = (fn) => { for (const l of lights) { let v = true; for (let p = l; p; p = p.parent) if (!p.visible) { v = false; break; } if (v) fn(l); } };
  }
  function warmOne(item) {
    const it = typeof item === 'function' ? (item.slow ? item.slow() : item()) : item;
    if (it === WARM_AGAIN) return true;
    if (!it) return false;
    const objs = [];
    if (it.isObject3D) objs.push(it);
    else if (it.isMaterial) { const m = new THREE.Mesh(geo, it), im = new THREE.InstancedMesh(geo, it, 1); m.receiveShadow = im.receiveShadow = true; objs.push(m, im); }
    for (const o of objs) {
      renderer.compile(o, camera, stage);
      o.traverse((q) => {
        for (const m of q.material ? (Array.isArray(q.material) ? q.material : [q.material]) : []) for (const k in m) {
          const v = m[k]; if (v && v.isTexture && v.image && !v.isRenderTargetTexture) { try { renderer.initTexture(v); stats.textures++; } catch (e) { /* not uploadable yet */ } }
        }
      });
      if (o.isInstancedMesh && o.geometry === geo) o.dispose();   // (its instance buffer only: the shared triangle stays)
    }
    return false;
  }
  return {
    stats,
    get pending() { return queue.length; },
    add(items) { if (!Array.isArray(items) || !items.length) return; if (!queue.length) stageScene(); queue.push(...items); stats.added += items.length; },
    step() {
      if (!queue.length) return false;
      const t0 = performance.now(), p0 = programs();
      const item = queue.shift();
      try { if (warmOne(item)) queue.unshift(item); else stats.warmed++; } catch (e) { stats.failed++; console.warn(`Warming a region material failed (${e.message})`); }
      stats.programs += programs() - p0;
      const ms = performance.now() - t0; if (ms > stats.maxMs) stats.maxMs = ms;
      if (!queue.length) { lights = null; stage = null; }
      return queue.length > 0;
    },
  };
}
