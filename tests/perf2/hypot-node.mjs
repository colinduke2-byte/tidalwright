// hypot.js gives the browser engine's own Math.hypot to the last bit: ordinary sizes, near-equal and far-apart pairs, any bit pattern.
//   node tests/perf2/hypot-node.mjs
const { hypot, nativeHypot, HY, hypot2In, hypot3In } = await import('../../hypot.js');
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); if (!c) fails++; };
let sd = 12345; const R = () => { sd = (sd + 0x6D2B79F5) >>> 0; let t = sd; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const f = new Float64Array(1), u = new Uint32Array(f.buffer), bits = () => { u[0] = R() * 4294967296; u[1] = R() * 4294967296; return f[0]; };
const size = () => (R() - 0.5) * 10 ** (R() * 9 - 4);
let bad = 0, n = 3e6;
for (let i = 0; i < n; i++) { const a = size(), b = i % 3 ? size() : a * (1 + R() * 1e-3); if (!Object.is(hypot(a, b), nativeHypot(a, b))) bad++; }
ok('two numbers', bad === 0, `${bad} of ${n} differ`); bad = 0;
for (let i = 0; i < n; i++) { const a = size(), b = i % 3 ? size() : a * R(), c = i % 5 ? size() : b; if (!Object.is(hypot(a, b, c), nativeHypot(a, b, c))) bad++; }
ok('three numbers', bad === 0, `${bad} of ${n} differ`); bad = 0;
for (let i = 0; i < 1e6; i++) { const a = bits(), b = bits(), c = bits(); if (!Object.is(hypot(a, b), nativeHypot(a, b)) || !Object.is(hypot(a, b, c), nativeHypot(a, b, c))) bad++; }
ok('any bit pattern', bad === 0, `${bad} differ`);
const odd = [0, -0, NaN, Infinity, -Infinity, 5e-324, 1.7e308, 1, undefined, null, '3']; bad = 0;
for (const a of odd) { if (!Object.is(hypot(a), nativeHypot(a))) bad++; for (const b of odd) { if (!Object.is(hypot(a, b), nativeHypot(a, b))) bad++; for (const c of odd) if (!Object.is(hypot(a, b, c), nativeHypot(a, b, c)) || !Object.is(hypot(a, b, c, 2), nativeHypot(a, b, c, 2))) bad++; } }
ok('odd values, one and four numbers', bad === 0 && hypot() === 0, `${bad} differ`);
bad = 0; const by = (a, b, c) => { HY[0] = a; HY[1] = b; HY[2] = c; hypot3In(); return HY[0]; };
for (let i = 0; i < 1e6; i++) { const a = size(), b = i % 3 ? size() : a * R(), c = i % 5 ? size() : b, d = bits(), e = bits(), g = bits(); if (!Object.is(by(a, b, c), nativeHypot(a, b, c)) || !Object.is(by(d, e, g), nativeHypot(d, e, g))) bad++; }
for (const a of odd) for (const b of odd) for (const c of odd) if (typeof a === 'number' && typeof b === 'number' && typeof c === 'number' && !Object.is(by(a, b, c), nativeHypot(a, b, c))) bad++;
ok('three numbers through the array', bad === 0, `${bad} differ`);
bad = 0; const by2 = (a, b) => { HY[0] = a; HY[1] = b; hypot2In(); return HY[0]; };
for (let i = 0; i < 1e6; i++) { const a = size(), b = i % 3 ? size() : a * R(), d = bits(), e = bits(); if (!Object.is(by2(a, b), nativeHypot(a, b)) || !Object.is(by2(d, e), nativeHypot(d, e))) bad++; }
for (const a of odd) for (const b of odd) if (typeof a === 'number' && typeof b === 'number' && !Object.is(by2(a, b), nativeHypot(a, b))) bad++;
ok('two numbers through the array', bad === 0, `${bad} differ`);
ok('installed', Math.hypot === hypot);
process.exit(fails ? 1 : 0);
