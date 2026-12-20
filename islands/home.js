// Driftwood Key (home): the land shape is world.js's own (keyplan.js plans it). This only dresses the shore: swash and lace along the
// waterline, wet sand rocks with weed, tide pools, a wrack line of seaweed, shells and driftwood, dune grass behind the
// beach and a few more plants, all kept clear of the dock, the market, the hut, the camp fire and the rowboat.
// No shape(): world.js draws the home terrain. The result has no animated parts, because world.js does not call the
// home result's update.
import { TAU, sm } from './common.js';
import * as S from '../shore.js';
import { seaBias, HOME_CLEAR } from '../veg-kit.js';
import * as KEY from '../keyplan.js';
import { farMarks, markAir } from '../farmarks.js';   // Phase 14 (I-06): what shows of the Key from afar

export function* build(I, ctx) {
  const H = ctx.groundAt;
  // the same dock root world.js finds, so the keep-clear areas line up with the dock, market, hut and fire
  const dockX = 0.5; let zroot = -8; while (H(dockX, zroot) > 0.7 && zroot > -80) zroot -= 0.5; zroot += 1.2;
  const C = KEY.CAMP, clear = [
    { x: dockX, z: zroot + 4, r: 8 },            // the head of the landing
    { x: C.hut.x, z: C.hut.z, r: 8 }, { x: C.fire.x, z: C.fire.z, r: 6 }, { x: C.boat.x, z: C.boat.z, r: 6.5 },   // the camp and the rowboat
  ];
  const nearDock = (x, z) => Math.abs(x - dockX) < 7 && z < zroot + 4 && z > zroot - 40;
  // nothing on the footpaths, the terraces (keyplan.js PADS: every building, the hut, the market stall) or the camp
  const keep = (x, z) => nearDock(x, z) || clear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r) || KEY.pathDist(x, z) < 2.6 || KEY.zoneAt(x, z, 3) === 'clearing';
  // shrubs and ferns also keep off the building plots and their yards (veg-kit.js HOME_CLEAR, as flora.js does; S-10, Phase 14)
  const keepLand = (x, z) => keep(x, z) || HOME_CLEAR.some(([px, pz, pr]) => Math.hypot(x - px, z - pz) < pr);
  // the wrack and driftwood come ashore on the lee and in the cove; the weather shore is rock (rocks: more of them there)
  const lee = (x, z) => KEY.weather(x, z) < 0.35;
  const shp = { height: H };
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 80, cell: 1.25 });
  const { sc, rng, obstacles } = K;
  const sw = yield* S.swashMesh(K.lines, H, { skip: nearDock, pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, skip: keep, rocks: 0.7, rockBias: 0.1, wrack: 1, pools: 2, coconuts: 0.5,
    rockKit: ['coralA', 'coralB', 'coralA'], rockSize: 0.75, rockCols: ['#fffaf0', '#f2ebdd', '#e8dfcf', '#f7efe4'], shellCols: ['#fff0e0', '#ffc9b0', '#f7a8c0', '#ffd9a0', '#e6d8ff'], grass: 'dunegrass', grassH: 1.3, grassK: 0.8, seed: 1 });
  yield 'shore';
  // the upper beach and the grass: driftwood, more dune grass, ferns and flowers in the shade of the palms
  const box = { x0: -75, x1: 75, z0: -75, z1: 75 };
  yield* S.scatterLand(sc, rng, box, 14, 3000, H, (x, z, h) => {
    if (h < 0.7 || h > 1.6 || keep(x, z) || !lee(x, z) || S.slopeAt(H, x, z) > 0.3) return null; const s = 0.8 + rng() * 0.8; obstacles.push({ x, z, r: 0.35 * s });
    return { key: 'driftwood', ry: rng() * TAU, s, dy: -0.05 };
  });
  yield* S.scatterLand(sc, rng, box, 160, 6000, H, (x, z, h) => (h < 1.0 || h > 2.6 || keep(x, z) ? null : { key: 'dunegrass', ry: rng() * TAU, s: 0.7 + rng() * 0.6 }));
  yield* S.scatterLand(sc, rng, box, 140, 6000, H, (x, z, h) => {
    if (h < 2.2 || keepLand(x, z) || S.slopeAt(H, x, z) > 0.7) return null; const r = rng();
    return { key: r < 0.4 ? 'fern' : r < 0.7 ? 'flowers' : r < 0.85 ? 'grass' : 'shrubA', ry: rng() * TAU, s: 0.6 + rng() * 0.5 * sm(2, 5, h) + 0.2 };
  });
  // dune scrub and tufts, thicker on the low rim and the sea-facing slopes (what you see from the boat), thin in the middle; the same keys as
  // above, so it adds instances and no draw calls
  yield* S.scatterLand(sc, rng, box, 70, 6000, H, (x, z, h) => (h < 1.1 || h > 3.4 || keepLand(x, z) || S.slopeAt(H, x, z) > 0.55 ? null
    : { key: rng() < 0.65 ? 'shrubA' : 'dunegrass', ry: rng() * TAU, s: 0.55 + rng() * 0.8 }), K.pace, { bias: (x, z) => 0.2 + 0.8 * seaBias(I, H, x, z) });
  yield 'land';
  return yield* S.finishIsland(K, null);
}

/** Phase 14 (I-06): the Key from afar. world.js builds it once you sail away and shows it past the range where the near island takes
 *  over: the Key's own palms (ctx.palms, world.js's list) in the landmark air, the surf at the reef's edge and a pale band along the
 *  beach (farmarks.js). */
export function buildFar(I, ctx) {
  // (the Key has no reef crest awash: its shelf drops from 3 to 20 m deep 100 to 250 m out, so the surf is the shore break on its beaches;
  // no far-surf ring either, the near swash stays drawn out to 3 km)
  const H = ctx.groundAt, { lines } = S.runToEnd(S.traceLines(H, I, 120, 4));
  const palms = (ctx.palms || []).map(([x, z]) => ({ x, z, y: H(x, z), s: 1.5 }));
  const marks = farMarks(I, H, { coast: lines, band: { h: 4, color: '#f6efdc' }, reef: lines, surf: { deep: -2, h: 0.9 } });
  const g = S.runToEnd(S.farIsland(I, { height: H }, { fur: false, extra: [...(palms.length ? [S.farProps(palms, 'palm')] : []), ...(marks ? [marks] : [])] }));
  markAir(g); return g;
}
