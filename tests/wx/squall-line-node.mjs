// The squall line met at sea (encounters.js makeSquall) is a bank of cloud painted on the sky (squalls.js guest) with a soft sheet of rain under it.
// It was a plain box three kilometres long at 380 m, which hung over a fjord as a grey plank. No meeting may hang such a stand-in in the air. Node only.
//   node --import ./tests/zone/on-index.mjs tests/wx/squall-line-node.mjs
import * as THREE from 'three';
import { createEncounters, SQUALL_LINE, squallRain } from '../../encounters.js';
import { createSqualls } from '../../squalls.js';
import { CLOUDS } from '../../clouds.js';
import { createGameState } from '../../state.js';
import { setRegion } from '../../region.js';
import HOME from '../../regions/home/region.js';
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
let s0 = 7; Math.random = () => { s0 = (Math.imul(s0, 1664525) + 1013904223) >>> 0; return s0 / 4294967296; };
setRegion(HOME);
const u = { uCloudCell: { value: Array.from({ length: CLOUDS.cells }, () => new THREE.Vector4()) }, uCloudCellY: { value: new THREE.Vector3() }, uCloudCellF: { value: new THREE.Vector3() } };
const squalls = createSqualls(u); globalThis.window = { __tw: { weather: { squalls } } };
const state = createGameState(); state.newGame();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 5000), boat = { position: new THREE.Vector3(3000, 0, 3000), speed: 0, heading: 0, hullBow: 3.5 };
const player = { mode: 'helm', position: boat.position, prompt: '', say() {} };
const enc = createEncounters({ scene, world: { groundAt: () => -60, obstaclesNear: () => [] }, ocean: { heightAt: () => 0, wind: { dir: 0, speed: 6 } }, camera, player, boat, state });
/** Opaque meshes over 120 m across made of a few big faces: a stand-in, not a thing. */
const planks = () => { const out = []; scene.updateMatrixWorld(true); scene.traverse((o) => { if (!o.isMesh || !o.visible || !o.geometry) return; const g = o.geometry; g.computeBoundingSphere(); const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
  if (g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() > 60 && n < 100) out.push(o.name || o.parent?.name || o.type); }); return out; };
let t = 0; const step = (secs) => { for (let k = 0; k < secs * 10; k++) { t += 0.1; camera.position.set(boat.position.x, 5, boat.position.z); enc.update(0.1, t); squalls.update(0.1, boat.position.x, boat.position.z, t, () => 0, 0); } };
ok('it starts', enc.force('squall')); step(12);
const E = enc.get('squall'), d0 = Math.hypot(E.at.x - 3000, E.at.z - 3000), sl = squalls.slots.find((s) => s.id === SQUALL_LINE.id);
ok('it stands on the sky as a squall does', !!sl && sl.k > 0.5, sl && sl.k.toFixed(2));
ok('and lies where the line is', !!sl && sl.x * (E.at.x - 3000) / d0 + sl.z * (E.at.z - 3000) / d0 > 0.999, d0.toFixed(0) + ' m off');
ok('no plank hangs over the sea', planks().length === 0, planks().join(', '));
const rain = scene.getObjectByName('encounter-squall-rain'); let near = 1, most = 0, was = null, jump = 0;
for (let i = 0; i < 2600 && enc.get('squall'); i++) { const a = enc.get('squall').at; step(0.1); const o = rain.visible ? rain.material.opacity : 0; most = Math.max(most, o); if (was !== null) jump = Math.max(jump, Math.abs(o - was)); was = o;
  const r = Math.abs(rain.parent.worldToLocal(new THREE.Vector3(3000, 0, 3000)).z); if (r < 20) near = Math.min(near, 1 - o); }
ok('the rain sheet is seen on its way, never pops, and is no wall before the eye', most > 0.2 && jump < 0.02 && near > 0.99, `${most.toFixed(2)}, ${jump.toFixed(3)} a step, ${(1 - near).toFixed(3)} at the eye`);
ok('gone past, its place on the sky is given back', !enc.get('squall') && squalls.guest === null); step(20); ok('and the bank fades', squalls.slots.every((s) => s.k === 0));
{ const g = squallRain(), p = g.attributes.position, c = g.attributes.color; let edge = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) > SQUALL_LINE.high / 2 - 1 || i % 61 === 0 || i % 61 === 60) edge = Math.max(edge, c.getW(i)); ok('the sheet thins to nothing at its ends and top', edge < 0.001, edge); }
{ const bad = [], ran = []; for (const k of Object.keys(enc.kinds)) { let on = false; try { on = enc.force(k); } catch (e) { continue; } if (!on) continue; try { step(3); } catch (e) { /* (needs more of the game than there is here) */ } ran.push(k); const p = planks(); if (p.length) bad.push(k + ': ' + p.join(', ')); enc.stop?.(); }
  ok('no other meeting hangs one either', ran.length > 5 && !bad.length, bad.join('; ') || ran.length + ' kinds: ' + ran.join(' ')); }
{ // it is on you: the sky closes and it rains (the line said in the game says so), with no more wind or sea; then it clears
  globalThis.document ??= { createElement: () => ({ style: {}, getContext: () => new Proxy({}, { get: (q, k) => /ImageData/.test(String(k)) ? (w, h, a, b) => ({ data: new Uint8ClampedArray((a || w) * (b || h) * 4) }) : () => ({ addColorStop() {} }), set: () => true }), addEventListener() {} }), addEventListener() {} };
  const { createOcean } = await import('../../ocean.js'), { createWeather } = await import('../../weather.js');
  const sc = new THREE.Scene(), ocean = createOcean(sc), wx = createWeather({ scene: sc, camera, ocean, state }), at = new THREE.Vector3(); let q = 0; const go = (n) => { for (let i = 0; i < n * 10; i++) wx.update(0.1, q += 0.1, at); };
  wx.force('calm', { instant: true }); go(1); const wind = wx.state.wind.speed, wave = wx.state.wave; wx.squalls.guest = { id: 900, x: 0, z: 50, r: 700, sigma: 0.5, over: 1 }; go(40);
  ok('as it goes over it rains under a closed sky', wx.state.rain > 0.5 && wx.state.cloud > 0.45, `rain ${wx.state.rain.toFixed(2)}, cloud ${wx.state.cloud.toFixed(2)}`); ok('with the same wind and sea', Math.abs(wx.state.wind.speed - wind) < 0.6 && Math.abs(wx.state.wave - wave) < 0.02, `${wind.toFixed(1)} ${wx.state.wind.speed.toFixed(1)}`);
  wx.squalls.guest = null; go(180); ok('and clears after it', wx.state.rain < 0.02 && wx.state.cloud < 0.02); }
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
