// The real player.js in node, on the game's whole ground (tests/layout/world-node.mjs), with a real sea and boat.
//   const R = await playerRig(); R.place('walk', x, z, yaw); R.step(keys, n)
import * as THREE from 'three';
const { W } = await import('../layout/world-node.mjs');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
// a 2D canvas that draws nothing (the key hint's texture)
const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const mk = document.createElement;
document.createElement = (tag) => { const e = mk(tag); e.getContext = () => ctx2d; e.width = e.width ?? 64; e.height = e.height ?? 64; return e; };
const { createPlayer } = await import('../../player.js');
export async function playerRig() {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windSpeed: 4, wave: 0.5, gust: 0 });
  const boat = createBoat(scene, ocean, { groundAt: (x, z) => W.groundAt(x, z), spawn: { x: 200, z: -300, heading: 0 } });
  const life = { scare() {}, fishNear: () => [], reset() {} };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000);
  const on = {}, dom = { on, addEventListener(n, f) { (on[n] ??= []).push(f); }, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }), style: { setProperty() {}, removeProperty() {} }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {} };
  const winOn = {}, wa = window.addEventListener; window.addEventListener = (n, f, o) => { (winOn[n] ??= []).push(f); return wa?.call(window, n, f, o); };   // (the button is let go anywhere on the page)
  const player = createPlayer(scene, ocean, W, boat, life, { add() {} }, camera, dom, null, {});
  document.addEventListener ??= () => {}; document.removeEventListener ??= () => {}; document.documentElement ??= dom; document.getElementById ??= () => null; document.querySelector ??= () => null; globalThis.innerWidth ??= 1280; globalThis.innerHeight ??= 720;
  const { createCamera } = await import('../../camera.js');
  const cam = createCamera({ camera, renderer: { domElement: dom }, player, boat, ocean, world: W, state: { paused: false, stat: (n) => ({ swimSpeed: 1 })[n] ?? 1 } });
  const crewM = await import('../../crew.js'), crew = crewM.createCrew({ boat, player });
  const { refitBoatModel, RIG } = await import('../../ship.js'), Y = await import('../../shipyard.js'), L = await import('../../ladders.js');
  const keys = new Set(), pressed = new Set();
  let t = 0;
  const R = {
    /** a mouse button on the game: R.mouse('down' | 'up', 0 left | 2 right) */
    mouse(way, button = 0) { const e = { button, pointerType: 'mouse', target: dom, clientX: 640, clientY: 360 }; for (const f of on['pointer' + way] ?? []) f(e); if (way === 'up') for (const f of winOn.pointerup ?? []) f(e); },
    THREE, scene, ocean, boat, player, world: W, camera, cam, keys, pressed, H: 1 / 60, get t() { return t; },
    /** one frame of h seconds: the sea, the boat (held still unless moving), the player, the camera, as index.html runs them */
    step(h = R.H) {
      t += h; SHARED.time.value = t; ocean.update(t, boat.position);
      crew.update(h, t, { keys, pressed });   // (solo: it moves her, as index.html's step does)
      if (R.hold) { boat.position.x = R.hold.x; boat.position.z = R.hold.z; boat.heading = R.hold.heading; boat.speed = 0; }
      player.update(h, t, { keys, pressed, camYaw: cam.yaw, locked: false, faceAim: !!R.faceAim });
      pressed.clear();
      cam.update(h);
    },
    crew, L, hold: null,
    /** moor her still at (x, z) heading h */
    moor(x, z, heading = 0) { R.hold = { x, z, heading }; boat.position.set(x, 0, z); boat.heading = heading; boat.speed = 0; for (let i = 0; i < 30; i++) R.step(); },
    /** fit her as shipyard.js does for a tier id (her model, helm height, reach, deck and boarding plan) */
    setTier(id, up = {}) {
      const tier = Y.TIERS.findIndex((T) => T.id === id), G = RIG[tier], model = boat.debug.model, small = !!G.small;
      if (tier) refitBoatModel(model, ocean.look, { tier, up, look: { name: 'Sea Otter' } });
      boat.group.traverse((o) => { if (o.name === 'tw-ladder') { o.visible = tier === 0; o.position.y = 0.78; } });
      boat.helmY = small || G.lift ? model.captain.position.y + 0.02 : undefined;
      boat.boardReach = Y.boardReachFor(tier, 0); boat.deck = tier ? G.deck : null; boat.deckSolid = G.deck; crewM.setDeck(boat.deck);
      boat.boarding = null;
      if (tier) L.fitBoarding(boat, model, { G, tierId: id, deck: boat.deck, up, helmY: boat.helmY ?? 0.8 }); else L.ensureBoarding(boat);
      return boat.boarding;
    },
    keysTo(arr = []) { keys.clear(); for (const k of arr) keys.add(k); },
    press(k) { pressed.add(k); },
    /** put the body somewhere, facing yaw, the camera behind it */
    place(mode, x, z, yaw = 0, y) {
      R.keysTo(); player.stopMoves(); player.setMode(mode, { x, z, y, facing: yaw }); player.velocity.set(0, 0, 0); player.debug.st.vy = 0; player.breath = 1;
      cam.reset?.(yaw, 0.3); cam.settle?.(); R.step();
    },
  };
  return R;
}
