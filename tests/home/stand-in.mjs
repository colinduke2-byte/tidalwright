// The real home.js on the game's own ground (tests/layout/world-node.mjs W) with stand-ins for the player, the net and the page. For node tests
// (place-node.mjs). mkHome(W, { net, sharedW, player, g }) -> { home, state, player, scene, frame }; frame(seconds, step) runs home.update.
import * as THREE from 'three';
globalThis.location ??= { search: '' };
{ const el = () => { const e = { style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, removeEventListener() {}, setAttribute() {}, appendChild() {}, remove() {}, getContext: () => null }; Object.defineProperty(e, 'firstChild', { get: () => (e._c ??= el()) }); return e; };
  globalThis.document = { ...(globalThis.document || {}), createElement: el, getElementById: () => null, head: el(), body: el(), addEventListener() {} }; }
export const { createHome, defaultHome, migrateHome, BUILDINGS, IDS, PLOTS, BUILD_SECONDS } = await import('../../home.js');
export function mkPlayer(x = 60, z = 60, y = 0, mode = 'walk') { const P = { mode, position: new THREE.Vector3(x, y, z), velocity: new THREE.Vector3(1, 0, 1), facing: 0, prompt: '', said: [], say(t) { P.said.push(t); }, setMode(m, o = {}) { P.mode = m; if (o.x != null) P.position.set(o.x, o.y ?? P.position.y, o.z); } }; return P; }
export function mkState(g = {}) {
  const L = new Map(), S = { g: { day: 3, money: 1e6, home: null, ...g }, interactables: [], worldHeld: false,
    on(ev, fn) { if (!L.has(ev)) L.set(ev, []); L.get(ev).push(fn); }, emit(ev, ...a) { for (const f of L.get(ev) || []) f(...a); },
    addInteractable(i) { S.interactables.push(i); return () => {}; }, addMoney(n) { S.g.money += n; }, save() {}, hour: () => 12, clockText: () => '' };
  return S;
}
export async function mkHome(W, o = {}) {
  const scene = new THREE.Scene(), state = o.state || mkState(o.g), player = o.player === undefined ? mkPlayer() : o.player;
  const home = createHome({ scene, world: W, state, player, camera: o.camera || null, net: o.net || null, sharedW: o.sharedW || null, clock: { t: 0 }, get: () => null });
  return { home, state, player, scene, camera: o.camera || null, frame(s = 0.1, step = 0.05, f = { x: 0, z: 0 }) { for (let t = 0; t < s - 1e-9; t += step) home.update(Math.min(step, s - t), t, f); } };
}
