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
// who may start one (opensea.js asks before the far blows become the whales): not a co-op guest near the host, nor anyone in the guided first hour
const { setGuided } = await import('../../hour-flag.js'); enc.update(0.1, 10);
ok('alone, a game may start one', enc.mayStart());
enc.follow({ x: 5100, z: 5000, e: [] }); ok('a co-op guest beside the host may not', !enc.mayStart());
enc.follow({ x: 9000, z: 5000, e: [] }); ok('one far from the host may', enc.mayStart());
setGuided(true, 'sail'); ok('nobody may in the guided hour', !enc.mayStart()); setGuided(false);
process.exit(fails ? 1 : 0);
