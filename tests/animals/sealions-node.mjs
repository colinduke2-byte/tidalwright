// The sea lions on Stillwater Rock (encounters.js makeSeaLions): they lie on dry rock clear of its boulders, go down to the water one after another
// when someone swims close, by a way round the boulders and over no ridge, swim, and haul out again when left alone. No browser.
//   node --import ./tests/zone/on-index.mjs tests/animals/sealions-node.mjs   (at the mean sea, then at low and high springs)
import * as THREE from 'three';
import { createEncounters } from '../../encounters.js';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { setRegion } from '../../region.js';
import { TIDE_SEA, SEA } from '../../sealevel.js';
import HOME from '../../regions/home/region.js';
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }; globalThis.window ??= {};
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
setRegion(HOME);
for (const sea0 of TIDE_SEA.on ? [0, -0.52, 0.52] : [0]) { SEA.set(sea0); console.log('-- the sea at ' + sea0);
let s0 = 7; Math.random = () => { s0 = (Math.imul(s0, 1664525) + 1013904223) >>> 0; return s0 / 4294967296; };
const I = HOME.atlas.islands.find((i) => i.id === 'kelprock'), R = I.r;
const rocks = []; for (let k = 0; k < 26; k++) { const a = k * 0.7, d = R + 4 + (k % 3) * 4; rocks.push({ x: I.x + Math.sin(a) * d, z: I.z + Math.cos(a) * d, r: 1.2 + (k % 4) * 0.4 }); }
const ground = (x, z) => 2.6 - 0.16 * (Math.hypot(x - I.x, z - I.z) - R), sea = { heightAt: () => sea0, wind: { dir: 0, speed: 4 } };
const world = { groundAt: ground, obstaclesNear: (x, z, r) => rocks.filter((o) => Math.hypot(o.x - x, o.z - z) < o.r + r) };
const state = createGameState(); state.newGame(); state.g.time = DAY_SECONDS * 11 / 24;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 5000), boat = { position: new THREE.Vector3(I.x + R + 150, 0, I.z), speed: 0, heading: 0, hullBow: 3.5 };
const player = { mode: 'swim', position: new THREE.Vector3(I.x + R + 90, 0, I.z), prompt: '', say() {} };
const enc = createEncounters({ scene, world, ocean: sea, camera, player, boat, state }); let t = 0, nan = 0, inRock = 0, high = 0, jump = 0; const was = new Map();
const run = (secs, until) => { for (let k = 0; k < secs * 30; k++) { t += 1 / 30; state.g.time += 1 / 30; camera.position.set(player.position.x, 1, player.position.z); enc.update(1 / 30, t); const E = enc.get('sealions'); if (!E) return false;
  for (const s of E.spots) { if (![s.x, s.y, s.z].every(Number.isFinite)) nan++; if (s.st !== 'sea') { for (const o of rocks) if (Math.hypot(o.x - s.x, o.z - s.z) < o.r) inRock++; high = Math.max(high, ground(s.x, s.z) - ground(s.home.x, s.home.z)); const w = was.get(s); if (w && w[2] === s.st) jump = Math.max(jump, Math.hypot(w[0] - s.x, w[1] - s.z)); } was.set(s, [s.x, s.z, s.st]); }
  if (until && until(E)) return true; } return !until; };
enc.force('sealions'); run(4); const E = enc.get('sealions');
ok('a colony lies on the rock', E.spots.length >= 3 && E.spots.every((s) => s.st === 'out'), `${E.spots.length} of them, sizes ${E.spots.map((s) => s.k.toFixed(2)).join(' ')}`);
ok('a bull, cows and a pup', E.spots[0].k > 1.2 && E.spots[2].k < 0.6);
ok('all of it over the water', E.spots.every((s) => ground(s.x, s.z) > sea0 + 0.05));
const a = E.spots[1]; player.position.set(a.x + (a.x - I.x) / Math.hypot(a.x - I.x, a.z - I.z) * 5, 0, a.z + (a.z - I.z) / Math.hypot(a.x - I.x, a.z - I.z) * 5);
const order = []; ok('someone close: it goes down and in', run(40, () => { if (!order.includes(a.st)) order.push(a.st); return a.st === 'sea'; }), order.join(' > '));
run(6); player.position.set(I.x + R + 140, 0, I.z);
ok('left alone, it hauls out again', run(150, () => a.st === 'climb') && run(60, () => a.st === 'out'), a.st);
ok('and lies where it lay', Math.hypot(a.x - a.home.x, a.z - a.home.z) < 1, Math.hypot(a.x - a.home.x, a.z - a.home.z).toFixed(2) + ' m off');
ok('no broken numbers', nan === 0); ok('never inside a boulder', inRock === 0, `${inRock} frames`); ok('over no ridge', high < 0.45, high.toFixed(2) + ' m'); ok('no jumps', jump < 0.12, jump.toFixed(3) + ' m a frame');
if (enc.dispose) enc.dispose(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
