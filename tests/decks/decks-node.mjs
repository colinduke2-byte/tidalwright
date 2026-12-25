// The cockpits, deck houses and deck furniture (cockpits.js, deckhouse.js) on every boat, headless in node:
//   node tests/decks/decks-node.mjs
// Per boat (shipyard.js tierOf), as built and with every part at its best:
//   draws    the boat's own draw calls and shadow casters are what they were before this work (docs/BOATS-REVIEW.md section 7:
//            no new draw calls on deck)
//   budget   triangles near and far with every part within the section 7 caps
//   well     the cockpit's parts stay inside the coamings' footprint (|x| <= 0.805 m, the winch handles: the side decks belong to the livewell, the
//            ice chest, the smoker and the signal gun) and no higher than the winches; under the tiller's swing (|x| < 0.2,
//            z < -2.55) nothing comes within 3 cm of the tiller's underside
//   house    each house's parts stay within its box (G.houses: the cabin's walls and the camera's cut-out) plus the roof's
//            overhang, the companionway's frame and what stands on the roof
// Exit code 1 on any failure.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const { cockpitPlan } = await import('../../cockpits.js');

// Before this work (tests/review/boat-cost-node.mjs on 159aca6): draw calls and shadow casters, as built and with every part.
// Since wip/p9-calls every sail of a boat is drawn by one batch (ship.js makeSailBatch): a boat with n sails has n - 1 fewer
// draw calls and shadow casters than the numbers of 159aca6 (the classic three-master's nine sails: 29 (+16) became 21 (+8)).
// The sails themselves are still meshes, on no layer: the count skips what no camera draws.
const DRAWS = { sloop: [16, 9], cutter: [14, 9], schooner: [15, 10], classic: [21, 8], dinghy: [15, 10], skiff: [14, 9], smack: [15, 8],
  lugger: [20, 8], catamaran: [15, 9], ketch: [20, 10], yacht: [15, 9], junk: [22, 8] };
// The ketch was [21, 11]: her rowable tender (wip/p9-tender, Colin's choice 14 December 2026) is the ship's boat of ship.js,
// two meshes of its own (hull and fittings) so it can leave its chocks when lowered: 2 draw calls and 2 shadow casters.
const CAPS = { dinghy: [14000, 9000], skiff: [14000, 9000], sloop: [28000, 16000], cutter: [36000, 20000], yacht: [36000, 20000], lugger: [40000, 24000],
  smack: [44000, 26000], schooner: [44000, 26000], catamaran: [48000, 26000], junk: [52000, 30000], ketch: [56000, 32000], classic: [60000, 34000] };
const TILLER = { y: 0.9 + 0.02 - 0.04, gap: 0.03 };   // the tiller's underside at its heel (ship.js: pivot 0.9, rod from 0.02 up, radius 0.04)

const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model;
const count = (root) => { let calls = 0, shadow = 0; root.traverseVisible((o) => { if (!o.isMesh && !o.isLine && !o.isPoints || !o.layers.mask) return; calls++; if (o.castShadow) shadow++; }); return { calls, shadow }; };
// The bounding box of every part named `name` (or starting with it, for 'house'), from the batch meshes' part lists.
function partBox(name) {
  const b = new THREE.Box3(), v = new THREE.Vector3();
  for (const m of [model.root.getObjectByName('ship-hull'), model.root.getObjectByName('ship-detail')]) {
    if (!m) continue;
    const ps = m.userData.parts || [], P = m.geometry.attributes.position;
    ps.forEach(([n, s], i) => { if (n !== name) return; const e = i + 1 < ps.length ? ps[i + 1][1] : P.count; for (let k = s; k < e; k++) b.expandByPoint(v.fromBufferAttribute(P, k)); });
  }
  return b;
}
function partTris(name, f) {
  const v = new THREE.Vector3();
  for (const m of [model.root.getObjectByName('ship-hull'), model.root.getObjectByName('ship-detail')]) {
    if (!m) continue;
    const ps = m.userData.parts || [], P = m.geometry.attributes.position;
    ps.forEach(([n, s], i) => { if (n !== name) return; const e = i + 1 < ps.length ? ps[i + 1][1] : P.count; for (let k = s; k < e; k++) f(v.fromBufferAttribute(P, k)); });
  }
}

// The deck's height at z on rig G (G.deck, what the crew walks on: the same deck the houses stand on).
const breadthOf = (G, z) => { const d = G.deck, n = d.Z.length; if (z <= d.Z[0]) return d.W[0]; for (let i = 1; i < n; i++) if (z <= d.Z[i]) return d.W[i - 1] + (d.W[i] - d.W[i - 1]) * (z - d.Z[i - 1]) / (d.Z[i] - d.Z[i - 1]); return d.W[n - 1]; };   // the deck's half breadth inside the rail
const deckAt = (G, z) => { const d = G.deck, n = d.Z.length; if (z <= d.Z[0]) return d.Y[0]; for (let i = 1; i < n; i++) if (z <= d.Z[i]) return d.Y[i - 1] + (d.Y[i] - d.Y[i - 1]) * (z - d.Z[i - 1]) / (d.Z[i] - d.Z[i - 1]); return d.Y[n - 1]; };
let fails = 0;
const fail = (id, msg) => { fails++; console.log('FAIL', id.padEnd(10), msg); };
for (const t of Y.TIERS) {
  const tier = Y.tierOf(t.id), id = t.id, G = RIG[tier];
  for (const full of [false, true]) {
    const up = {}; if (full) for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier, owned: [tier], up, look: {}, name: full ? 'Sea Otter' : '' }), 3));
    const c = count(model.root), want = DRAWS[id];
    if (want && (c.calls !== want[0] || c.shadow !== want[1])) fail(id, `${full ? 'full' : 'plain'} draws ${c.calls} (+${c.shadow}), was ${want[0]} (+${want[1]})`);
    if (full && CAPS[id] && (model.triangles.near > CAPS[id][0] || model.triangles.far > CAPS[id][1])) fail(id, `triangles ${model.triangles.near} / ${model.triangles.far} over the cap ${CAPS[id].join(' / ')}`);
    model.root.traverse((o) => { const a = o.geometry && o.geometry.attributes.position; if (a && a.array.some((v) => !Number.isFinite(v))) fail(id, `${o.name || o.type}: a vertex is not a number${full ? ' (every part)' : ''}`); });   // (one such corner and the part is not drawn)
    if (!full) continue;
    const pl = cockpitPlan(G, { deckHeight: (z) => deckAt(G, z), deckEdge: () => 9 });
    if (pl) {
      const b = partBox('cockpit');
      const L = G.lift || 0;   // (the brigantine's deck, cockpit and tiller stand G.lift higher: brig.js)
      if (!pl.P.bench) {
        if (Math.max(-b.min.x, b.max.x) > 0.805) fail(id, `cockpit reaches x ${Math.max(-b.min.x, b.max.x).toFixed(3)} (the side decks are the parts' from 0.8; the winch handles reach 0.8)`);
        if (b.max.y > 1.0 + L) fail(id, `cockpit reaches y ${b.max.y.toFixed(3)} (over the winches)`);
      } else {   // the bigger boats' cockpit seats (cockpits.js bench): inboard of 0.8 the same limits; outboard the seats' backrests
        // stay under their cap height, inside the side deck the hull leaves (0.3 m clear of the deck edge) and the bench's limit
        let over = 0, wide = 0, side = 9;
        partTris('cockpit', (p) => { const ax = Math.abs(p.x);
          if (ax <= 0.805 && p.y > over) over = p.y; if (ax > 0.805 && p.y > 1.12) wide = Math.max(wide, p.y);
          if (ax > 0.805) side = Math.min(side, breadthOf(G, p.z) - ax); });
        if (over > 1.0) fail(id, `cockpit reaches y ${over.toFixed(3)} inboard of 0.8 (over the winches)`);
        if (wide > 0) fail(id, `cockpit seat backrests reach y ${wide.toFixed(3)} (cap 1.12)`);
        if (side < 0.28) fail(id, `cockpit seats come within ${side.toFixed(3)} m of the deck edge (0.3 kept clear, less the cap's lip)`);
        if (Math.max(-b.min.x, b.max.x) > pl.P.bench + 0.013) fail(id, `cockpit reaches x ${Math.max(-b.min.x, b.max.x).toFixed(3)} past its seats (${pl.P.bench})`);
      }
      let worst = -9; partTris('cockpit', (p) => { if (Math.abs(p.x) < 0.2 && p.z < -2.55) worst = Math.max(worst, p.y); });
      if (worst > TILLER.y + L - TILLER.gap) fail(id, `cockpit at ${worst.toFixed(3)} under the tiller (its underside ${(TILLER.y + L).toFixed(3)})`);
    }
    if (!G.cat && !G.junk) G.houses.forEach((h, i) => {
      const b = partBox('house' + i), top = deckAt(G, (h.z0 + h.z1) / 2) + h.h, roof = top + 0.02 + (h.low ? 0.03 : 0.065);
      const lim = { x: h.w + 0.13, z0: h.z0 - 0.09, z1: h.z1 + 0.1, y: roof + 0.26 };
      if (h === G.houses[0] && tier === 0) lim.y += 0.05;   // (the sloop's grab rails are in her house's part)
      if (id === 'barque') { if (h.low) { lim.x += 0.1; lim.z0 -= 0.05; lim.z1 += 0.05; } else if (i === 0) { lim.z0 -= 0.33; lim.y += 0.05; } else { lim.z0 -= 0.1; lim.y += 0.55; } }   // her tarpaulins' cleats and rings, the chart house's door hood and vents, the midship house's door lamps and vents (barquehouse.js); what comes near them is in tests/ship/clip and big-clip
      if (Math.max(-b.min.x, b.max.x) > lim.x || b.min.z < lim.z0 || b.max.z > lim.z1 || b.max.y > lim.y)
        fail(id, `house${i} box x ${b.min.x.toFixed(2)}..${b.max.x.toFixed(2)} z ${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)} y to ${b.max.y.toFixed(2)}: outside its house (x ${lim.x.toFixed(2)}, z ${lim.z0.toFixed(2)}..${lim.z1.toFixed(2)}, y ${lim.y.toFixed(2)})`);
    });
  }
  console.log('ok  ', id.padEnd(10), `near / far ${model.triangles.near} / ${model.triangles.far}`);
}
console.log(fails ? `${fails} failures` : 'every boat: draws unchanged, within the caps, cockpit and houses in their places');
process.exit(fails ? 1 : 0);
