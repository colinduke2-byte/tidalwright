// The shared array uniforms held flat (horizon.js flatUniform): lampPos, lampCol, uwFog, HAZE.isle and isleTint keep a Float32Array
// as their value, which three sends as it is, and a Vector4 / Vector3 / Color per element in .vec that writes through to it.
// Checks, headless: the arrays are what the shaders declare; a view reads back exactly what plain three vectors would hold after
// the same writes (doubles, not rounded); and after every write the array holds the very bytes three's own copy of the plain
// vectors (flatten: toArray into a Float32Array) would have sent.
//   node --import ./tests/zone/on-index.mjs tests/perf/flat-uniforms-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED, FlatVector4, FlatVector3, FlatColor, flatUniform } = await import('../../shared.js');
const { HAZE } = await import('../../horizon.js');
let fails = 0;
const check = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); if (!c) fails++; };

// 1. the shared uniforms
const shapes = [['lampPos', SHARED.lampPos, 6, 4], ['lampCol', SHARED.lampCol, 6, 3], ['uwFog', SHARED.uwFog, 3, 3], ['HAZE.isle', HAZE.isle, 8, 4], ['HAZE.isleTint', HAZE.isleTint, 8, 4]];
for (const [name, U, n, size] of shapes) {
  const plainBytes = new Float32Array(n * size); U.vec.forEach((v, i) => v.toArray(plainBytes, i * size));
  check(U.value instanceof Float32Array && U.value.length === n * size && U.vec.length === n && typeof U.value[0] === 'number',
    `${name}: a Float32Array of ${n} x ${size} (three passes it to uniform${size}fv as it is) with ${n} views`);
  check(Buffer.compare(Buffer.from(U.value.buffer), Buffer.from(plainBytes.buffer)) === 0, `${name}: holds what its views hold`);
}
check(SHARED.uwFog.vec[1].getHexString() === new THREE.Color('#1b8fb2').getHexString(), 'uwFog starts at the palette\'s colours');
check(SHARED.lampPos.vec.every((p) => p.y === -999 && p.w === 0), 'every lamp slot starts off');

// 2. random writes: a view against a plain three object, after every step
let seed = 99; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const num = () => { const k = rnd(); return k < 0.1 ? 0 : k < 0.2 ? -999 : (rnd() - 0.5) * 10 ** Math.floor(rnd() * 8 - 3); };
const kinds = [
  ['Vector4', () => new THREE.Vector4(), (x) => new FlatVector4(x.x, x.y, x.z, x.w), ['x', 'y', 'z', 'w'], [
    (a) => a.set(num(), num(), num(), num()), (a) => { a.w = 0; }, (a, p) => { if (a.w > 0) { a.x -= p; a.z -= p; } },
    (a, p) => a.multiplyScalar(p), (a) => a.setComponent(Math.floor(rnd() * 4), num()), (a, p, q) => a.lerp(q, rnd())]],
  ['Vector3', () => new THREE.Vector3(), (x) => new FlatVector3(x.x, x.y, x.z), ['x', 'y', 'z'], [
    (a) => a.set(num(), num(), num()), (a, p) => a.multiplyScalar(p), (a, p, q) => a.copy(q), (a, p, q) => a.add(q),
    (a) => a.applyEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)), (a, p, q) => a.lerp(q, rnd())]],
  ['Color', () => new THREE.Color(), (x) => new FlatColor(x.r, x.g, x.b), ['r', 'g', 'b'], [
    (a) => a.set(num(), num(), num()), (a) => a.set('#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0')), (a) => a.setRGB(rnd(), rnd(), rnd()),
    (a, p) => a.multiplyScalar(p), (a, p, q) => a.lerp(q, rnd()), (a, p, q) => a.copy(q)]],
];
for (const [name, make, makeFlat, keys, ops] of kinds) {
  const N = 5, size = name === 'Vector4' ? 4 : 3;
  const plain = Array.from({ length: N }, make), U = flatUniform(plain.map(makeFlat)), sent = new Float32Array(N * size);
  let same = true, exact = true, steps = 0;
  for (let s = 0; s < 4000; s++) {
    const i = Math.floor(rnd() * N), op = ops[Math.floor(rnd() * ops.length)], p = num(), other = make(); for (const k of keys) other[k] = num();
    const s0 = seed; op(plain[i], p, other); seed = s0; op(U.vec[i], p, other); steps++;   // (the same random arguments for both)
    for (let j = 0; j < N; j++) for (const k of keys) if (!Object.is(plain[j][k], U.vec[j][k])) exact = false;
    plain.forEach((v, j) => v.toArray(sent, j * size));   // three's flatten of the plain vectors
    if (Buffer.compare(Buffer.from(sent.buffer), Buffer.from(U.value.buffer)) !== 0) same = false;
  }
  check(exact, `${name}: after ${steps} random writes each view reads back exactly what a plain ${name} holds`);
  check(same, `${name}: and the flat array holds, byte for byte, what three would have sent for the plain ones`);
}
// 3. a copy of a view is an ordinary vector (it writes nowhere)
{ const U = flatUniform([new FlatVector4(1, 2, 3, 4)]), c = U.vec[0].clone(); c.set(9, 9, 9, 9);
  check(c.x === 9 && U.value[0] === 1 && U.vec[0].x === 1, 'a clone of a view leaves the array alone'); }

console.log(fails ? `${fails} check(s) failed` : 'flat uniforms: all checks pass');
process.exit(fails ? 1 : 0);
