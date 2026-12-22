// New game (and a loaded save) leaves nothing running from the game before:
//   node --import ./tests/zone/on-index.mjs tests/saves/newgame-leaks-node.mjs
import * as THREE from 'three';
import { createGameState } from '../../state.js';
import { createCliffDive } from '../../cliffdive.js';
import { createEncounters } from '../../encounters.js';

let fails = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
globalThis.window = { __tw: {}, addEventListener() {} };
const state = createGameState(); state.newGame();
const scene = new THREE.Scene(), position = new THREE.Vector3();
const player = { mode: 'walk', position, puppet: null, prompt: '', say() {}, setMode(m, o = {}) { this.mode = m; if (o.x != null) position.set(o.x, o.y, o.z); } };

const cliffs = createCliffDive({ scene, state, player });
cliffs.debug.startDive(cliffs.marks[0].s.id, 'pencil');
if (!cliffs.flying) cliffs.debug.startDive(cliffs.marks[0].s.id, cliffs.debug.A.S?.id);
ok('a cliff dive is under way', cliffs.flying && !!player.puppet);
state.newGame();
ok('New game ends it: not flying, the body is the player\'s own again', !cliffs.flying && !player.puppet);

const boat = { position: new THREE.Vector3(5000, 0, 5000), speed: 0, heading: 0.3 };
position.copy(boat.position); player.mode = 'helm';
const enc = createEncounters({ scene, world: { groundAt: () => -200 }, ocean: { heightAt: () => 0 }, camera: new THREE.PerspectiveCamera(), player, boat, state });
ok('an encounter is running', enc.force('dolphins') && enc.active.length === 1);
state.newGame();
ok('New game ends it', enc.active.length === 0);
process.exit(fails ? 1 : 0);
