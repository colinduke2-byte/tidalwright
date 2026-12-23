// The waves round a place she is about to be put down at (wavefield.js expect): worked out beforehand in the frame's share, the
// jump then finds them done, and the numbers are the ones a jump without it works out.
//   node --import ./tests/zone/on-index.mjs tests/perf2/expect-node.mjs
const { createWaveField, FIELD } = await import('../../wavefield.js');
const { ORIGIN } = await import('../../origin.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const isles = [{ id: 'here', x: 0, z: 0, r: 200 }, { id: 'there', x: 30000, z: 9000, r: 300 }, { id: 'by', x: 31200, z: 9400, r: 150 }];
const depth = (x, z) => { let g = -60; for (const I of isles) g = Math.max(g, (I.r - Math.hypot(x - I.x, z - I.z)) / 25); return Math.min(g, 20); };
let calls = 0; const world = { groundAt: (x, z) => { calls++; return depth(x + ORIGIN.x, z + ORIGIN.z); } };
const WAVES = [58, 37, 21, 12, 6.5, 150, 96, 70].map((L, i) => ({ k: 2 * Math.PI / L, dx: Math.cos(0.8 + i * 0.1), dz: Math.sin(0.8 + i * 0.1) }));
const make = () => { const F = createWaveField({ waves: WAVES, islands: () => isles }); F.attach(world); F.update({ x: 0, z: 0 }); return F; };
const A = make(), B = make(), to = { x: 30300, z: 9000 };
A.expect(to.x, to.z); let n = 0; for (; n < 20000 && (n < 40 || A.busy()); n++) A.update({ x: 0, z: 0 });
const done = [...A.patches.values()].filter((P) => P.data).map((P) => P.id).sort().join();
ok('the patches at the expected place are worked out from afar', done === 'by,here,there', `${done} in ${n} frames`);
calls = 0; A.update(to); ok('the jump there works out nothing', calls === 0, `${calls} depth calls`);
B.update(to); for (let i = 0; i < 20000 && (i < 40 || B.busy()); i++) B.update(to); for (let i = 0; i < 100; i++) A.update(to);
const T = (F) => ['uFldA', 'uFldB', 'uFldC'].map((k) => F.uniforms[k].value.image.data);
let bad = 0; T(A).forEach((a, t) => { const b = T(B)[t]; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) bad++; });
ok('the same numbers as without it', bad === 0 && A.any, `${bad} differ`);
const C = make(); C.expect(to.x, to.z); C.expect(null); for (let i = 0; i < 200; i++) C.update({ x: 0, z: 0 });
ok('a new game: nothing is worked out for the saved place', C.patches.size === 1);
ok('a place that is no number is no place', (() => { C.expect(NaN, 3); for (let i = 0; i < 40; i++) C.update({ x: 0, z: 0 }); return C.patches.size === 1; })());
process.exit(fails ? 1 : 0);
