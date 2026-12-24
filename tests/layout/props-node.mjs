// The stones, pebbles and driftwood strewn over every island, against the ground the game walks on: nothing hangs over it by more than 0.25 m,
// nothing is out of sight under it by more than that, no log has an end in the air, and a log that stands proud is solid without closing a path or
// a landing. Every prop is measured by its own vertices where they stand, not by a ring round it.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/layout/props-node.mjs [island,...]
import * as THREE from 'three';
const S = await import('../../shore.js');
const got = new Map(), fin = S.Scatter.prototype.finishG;   // (before the world is made: the home island is built with it)
S.Scatter.prototype.finishG = function (group, ...a) { const l = got.get(group.name) || []; got.set(group.name, l); for (const [k, v] of this.items) l.push([k, v.slice()]); return fin.call(this, group, ...a); };
const { W, ISLANDS } = await import('./world-node.mjs');
let bad = 0; const ok = (c, t) => { console.log(`${c ? 'ok ' : 'BAD'} ${t}`); if (!c) bad++; };
const GAP = 0.25, e = new THREE.Euler(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), v = new THREE.Vector3(), p = new THREE.Vector3(), c3 = new THREE.Vector3();
const only = (process.argv[2] || '').split(',').filter(Boolean); let t = 0;
for (const rec of W.islands) {
  if (only.length && !only.includes(rec.id)) continue;
  const I = ISLANDS.find((o) => o.id === rec.id) || rec.I || rec;
  for (let k = 0; k < 30000 && !rec.loaded; k++) W.update((t += 0.016), { x: I.x, y: 0, z: I.z });
  const up = [], under = [], ends = [], soft = []; let n = 0, logs = 0;
  for (const [key, a] of got.get('isle-' + rec.id) || []) {
    const f = S.footOf(key), P = S.libGeo(key).geo.attributes.position, log = f.kind === 'log'; if (!log && f.kind !== 'rock' && key !== 'pebbles') continue;
    for (let i = 0; i < a.length; i += 13) {
      n++; const c = a[i + 4], at = `${key} ${a[i].toFixed(0)},${a[i + 2].toFixed(0)}`; m.compose(p.set(a[i], a[i + 1], a[i + 2]), q.setFromEuler(e.set(a[i + 8], a[i + 3], a[i + 9], 'YXZ')), c3.set(c * a[i + 5], c * a[i + 6], c * a[i + 7]));
      let lo = 9, hi = -9; const third = [9, 9, 9], step = log ? 1 : Math.max(1, Math.floor(P.count / 160));
      for (let j = 0; j < P.count; j += step) { const lx = P.getX(j), b = lx < -0.8 ? 0 : lx > 0.8 ? 2 : 1; v.fromBufferAttribute(P, j).applyMatrix4(m); const d = v.y - W.groundAt(v.x, v.z); lo = Math.min(lo, d); hi = Math.max(hi, d); third[b] = Math.min(third[b], d); }
      if (lo > GAP) up.push(`${at} ${lo.toFixed(2)}`); if (hi < -GAP) under.push(`${at} ${hi.toFixed(2)}`); if (log && Math.max(...third) > GAP) ends.push(`${at} ${Math.max(...third).toFixed(2)}`);
      if (log) { logs++; const posts = W.obstaclesNear(a[i], a[i + 2], 1.9 * c).filter((o) => o.log); if (!posts.length) soft.push(at); }
    }
  }
  const say = (l) => (l.length ? ': ' + l.slice(0, 5).join('; ') : '');
  ok(!up.length, `${rec.id}: ${n} stones and logs, ${up.length} in the air${say(up)}`); ok(!under.length, `${rec.id}: ${under.length} buried${say(under)}`); ok(!ends.length, `${rec.id}: ${ends.length} logs with an end in the air${say(ends)}`);
  if (logs) ok(soft.length <= Math.max(1, logs * 0.25), `${rec.id}: ${logs - soft.length} of ${logs} logs are solid (the others lie low, over a path or at a landing)${say(soft)}`);
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
