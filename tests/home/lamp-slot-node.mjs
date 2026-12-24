// Who lights a player in a house by night, and that the lamp on the dock goes on burning meanwhile (town-rooms.js lampLit, sky.js SLOT). Node only:
//   node --import ./tests/zone/on-index.mjs tests/home/lamp-slot-node.mjs          prints PASS / FAIL, exits 1 on a failure
import { SHARED } from '../../shared.js';
const { oneRoom, openPlace } = await import('../../town-rooms.js');
let bad = 0; const ok = (c, m, info = '') => { if (!c) { bad++; process.exitCode = 1; } console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c || info === '' ? '' : ' : ' + JSON.stringify(info).slice(0, 400)}`); };
const DOCK = 2, MINE = 4, P = SHARED.lampPos.vec, L = SHARED.lampCol.vec, hold = SHARED.lampHold || (SHARED.lampHold = []), all = () => P.map((v, i) => [...v.toArray(), ...L[i].toArray(), !!hold[i]].join());
P[DOCK].set(3, 2, 30, 14); L[DOCK].set(1.2, 0.9, 0.5);   // the dock's lamp, as sky.js lights it at dusk
const others = () => all().filter((_, i) => i !== MINE).join('|'), before = others(), slot0 = all()[MINE];
const box = { X0: -2, X1: 2, Z0: -2, Z1: 2, fl: 0, h: 2.6 }, f = { x: 40, y: 3, z: 10, ry: 0.6 };
const place = (o = {}) => openPlace({ f, box, lamps: [[0, 1.6, 0, 1]], wins: [], lay() {}, show: 20, inside: (x, y, z) => Math.abs(x) < 2 && Math.abs(z) < 2 && y > -1 && y < 2.5, ...o }, 'test-place');
const { lampLit } = await import('../../town-rooms.js');
const A = lampLit(place()), IN = { x: 40, y: 3, z: 10 }, OUT = { x: 46, y: 3, z: 10 }, run = (a, p, dark, n = 60) => { for (let i = 0; i < n; i++) a.update(p, dark); };
run(A, IN, 0); ok(all()[MINE] === slot0 && !hold[MINE], 'by day nobody holds a slot');
run(A, OUT, 1); ok(!hold[MINE] && SHARED.roomLamp.value < 0.01, 'nor by night, outside the door');
run(A, IN, 1); const c = L[MINE]; ok(hold[MINE] === true && P[MINE].w > 0 && c.x > 1 && Math.hypot(P[MINE].x - 40, P[MINE].z - 10) < 0.5, 'in the room by night its lamp lights who is in', [...P[MINE].toArray(), ...c.toArray()]);
ok(c.x > c.y && c.y > c.z && c.y / c.x > 0.7, 'and is warm, not red'); ok(SHARED.roomLamp.value > 0.95, 'skin and wood take it as a room does (roomLamp)', SHARED.roomLamp.value);
ok(others() === before, 'the dock\'s lamp, the boat\'s and the rest are as they were: seen from the house the dock is lit');
const B = lampLit(place({ f: { x: 60, y: 3, z: 10, ry: 0 } })); run(B, { x: 60, y: 3, z: 10 }, 1); ok(Math.hypot(P[MINE].x - 40, P[MINE].z - 10) < 0.5, 'a second house does not take a slot that is held');
run(A, OUT, 1, 80); ok(!hold[MINE] && L[MINE].x === 0 && P[MINE].w === 0, 'gone out: the slot is free and dark'); run(A, IN, 1); A.dispose(); ok(!hold[MINE] && L[MINE].x === 0, 'so it is when the house is taken down with somebody in it');
run(B, { x: 60, y: 3, z: 10 }, 1); ok(hold[MINE] && Math.abs(P[MINE].x - 60) < 0.5, 'and the next house has it'); B.dispose();
hold[MINE] = true; const C = lampLit(place()), was = all()[MINE]; run(C, IN, 1); ok(all()[MINE] === was, 'a slot somebody else holds is left alone'); C.dispose(); ok(hold[MINE] === true, 'to the end'); hold[MINE] = false;
ok(typeof oneRoom === 'function' && SHARED.roomLamp.value < 0.01, 'with all of them gone nothing is lit as a room', SHARED.roomLamp.value);
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
