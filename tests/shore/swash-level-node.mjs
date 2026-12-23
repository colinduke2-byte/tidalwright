// The foam ribbon on a beach follows the tide (shore.js swashMesh): at every level it knows, what is drawn of it lies near that level, never up the sand. Node only:
//   node --import ./tests/zone/on-index.mjs tests/shore/swash-level-node.mjs
const { W } = await import('../layout/world-node.mjs'); const { swashMesh, traceLines, runToEnd } = await import('../../shore.js');
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${i ? '  (' + i + ')' : ''}`); if (!c) fails++; };
for (const id of ['atoll', 'cays', 'cliffs', 'home']) {
  const I = W.islands.find((i) => i.id === id), H = (x, z) => W.groundAt(I.x + x, I.z + z), L = runToEnd(traceLines(H, { x: 0, z: 0 }, Math.min(I.r, 400), 4, null, 0)).lines, m = runToEnd(swashMesh(L, H)); if (!m) { ok(id + ': has a ribbon', false); continue; }
  const X = m.geometry.attributes.aSwX.array, Y = m.geometry.attributes.aSwY.array, S = m.geometry.attributes.aSw.array, V = [-0.27, -0.54, 0.27, 0.54]; let hi = -9, high = 0, n = 0;
  for (let i = 0; i < X.length / 4; i++) if (S[i * 3] <= S[i * 3 + 2] && S[i * 3] >= 0) for (let q = 0; q < 4; q++) if (X[i * 4 + q] < 500) { const h = Y[i * 4 + q] - V[q]; n++; hi = Math.max(hi, h); if (h > 0.62) high++; }
  ok(`${id}: the ribbon lies within a wave's run-up of the sea at all four levels`, n > 200 && high / n < 0.002, `${n} points, highest ${hi.toFixed(2)} m over it, ${high} above 0.62`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
