// Four-sided sails through shapeSail (a gaff sail and a lug sail): node tests/ship/four-sail.mjs   (headless)
// Checks, for both shapes, flat and drawing, at every reef: the corners land where they are asked to, the head lies
// straight from throat to peak with no belly, the reef band rows run parallel to the foot, the cloth bellies to the side
// it is asked to, and nothing is NaN. Exit code 1 on any failure.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { makeSail, shapeSail, SAIL_ROWS, SAIL_COLS, REEF_LUFF } = await import('../../ship.js');
const V = (x, y, z) => new THREE.Vector3(x, y, z), W = SAIL_COLS + 1;
const LOOK = { sailGlow: { value: 0.6 } };
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('FAIL', msg); } };
const shapes = {
  // tack, throat on a raked mast, clew at the boom end, peak at the end of a gaff
  gaff: [V(0, 0.16, -0.13), V(0, 5.6, -0.13 - 0.5), V(0, 0.3, -3.2), V(0, 7.1, -2.4)],
  // a standing lug: tack at the mast, throat at the fore end of the yard ahead of the mast, clew aft, peak high aft
  lug: [V(0, 0.1, 0.2), V(0, 2.4, 0.45), V(0, 0.15, -2.1), V(0, 3.9, -1.5)],
};
for (const [name, [A, B, C, D]] of Object.entries(shapes)) {
  const mesh = makeSail('#ffffff', '#ff0000', LOOK, true);
  const P = mesh.geometry.attributes.position.array, at = (i, j) => V(P[(i * W + j) * 3], P[(i * W + j) * 3 + 1], P[(i * W + j) * 3 + 2]);
  for (const reef of [0, REEF_LUFF[1], REEF_LUFF[2], REEF_LUFF[3]]) for (const belly of [0, 0.14, -0.14]) {
    shapeSail(mesh, A, B, C, belly, 0, 1.3, 0.4, 0, reef, 0, D);
    ok(P.every(Number.isFinite), `${name} reef ${reef} belly ${belly}: NaN in the cloth`);
    const drop = B.clone().sub(A).multiplyScalar(reef);
    const want = [[0, 0, reef ? null : A], [0, SAIL_COLS, reef ? null : C], [SAIL_ROWS, 0, B.clone().sub(drop)], [SAIL_ROWS, SAIL_COLS, D.clone().sub(drop)]];
    for (const [i, j, w] of want) if (w) ok(at(i, j).distanceTo(w) < 1e-4, `${name} reef ${reef} belly ${belly}: corner ${i},${j} at ${at(i, j).toArray().map((v) => v.toFixed(3))} not ${w.toArray().map((v) => v.toFixed(3))}`);
    // the head: straight from throat to peak (no belly on the laced head)
    const h0 = at(SAIL_ROWS, 0), h1 = at(SAIL_ROWS, SAIL_COLS);
    for (let j = 1; j < SAIL_COLS; j++) { const p = at(SAIL_ROWS, j), d = new THREE.Line3(h0, h1).closestPointToPoint(p, true, V(0, 0, 0)).distanceTo(p); ok(d < 0.03, `${name} reef ${reef} belly ${belly}: head bellies ${d.toFixed(3)} m at column ${j}`); }
    // the rows up to the top reef band run parallel to the foot (flat sail): each band ties down square on the boom
    if (!belly) for (let i = Math.ceil(reef * SAIL_ROWS + 1e-9); i / SAIL_ROWS < 0.45; i++) {
      const foot = C.clone().sub(A).normalize(), row = at(i, SAIL_COLS).sub(at(i, 0)).normalize();
      ok(Math.abs(foot.dot(row)) > 0.999, `${name} reef ${reef}: row ${i} is ${(Math.acos(Math.min(1, Math.abs(foot.dot(row)))) * 57.3).toFixed(1)} deg off the foot`);
    }
    // belly goes to the side asked: along +n = (B-A) x (C-A) for belly > 0
    if (belly) { const n = B.clone().sub(A).cross(C.clone().sub(A)).normalize(), mid = at(SAIL_ROWS >> 1, SAIL_COLS >> 1), base = at(SAIL_ROWS >> 1, 0).lerp(at(SAIL_ROWS >> 1, SAIL_COLS), 0.5);
      ok(Math.sign(mid.sub(base).dot(n)) === Math.sign(belly), `${name} reef ${reef}: belly ${belly} went the wrong way`); }
  }
  console.log(`${name}: checked`);
}
// The three-cornered path is unchanged: with no peak the head row collapses to the head point B.
{ const mesh = makeSail('#ffffff', '#ff0000', LOOK); const P = mesh.geometry.attributes.position.array, A = V(0, 0.1, 0), B = V(0, 6, 0), C = V(0, 0.2, -3);
  shapeSail(mesh, A, B, C, 0, 0, 0, 0); const o = SAIL_ROWS * W * 3 + SAIL_COLS * 3;
  ok(V(P[o], P[o + 1], P[o + 2]).distanceTo(B) < 1e-5, 'three-cornered sail: the head is not at B'); }
console.log(fails ? `${fails} failure(s)` : 'four-sided sails: all checks pass');
process.exitCode = fails ? 1 : 0;
