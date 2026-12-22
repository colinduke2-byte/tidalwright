// Seats on deck (crew.js seatAt, seatSpot; the deck record's `seats`), with every part fitted and with none: each is reached by walking, its zone
// clear, its height one the sitting pose takes (0.2 to 0.8 m over the feet), the feet on the deck in front of it. Any boat that has a list. No browser.
//   node --import ./tests/zone/on-index.mjs tests/crew/seats-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three'), { createOcean, createBoat } = await import('../../ocean.js'), { refitBoatModel, RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js'), PB = await import('../../partboxes.js'), CR = await import('../../crew.js');
let fails = 0, boats = 0; const ok = (c, m, i = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${!c && i ? ' ' + JSON.stringify(i) : ''}`); };
const ocean = createOcean(new THREE.Scene()), boat = createBoat(new THREE.Scene(), ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
for (let t = 0; t < RIG.length; t++) {
  if (!RIG[t].deck || !RIG[t].deck.seats) continue; boats++;
  for (const full of [0, 1]) {
    const up = {}; if (full) for (const k of Y.UP_KEYS) if (Y.partFits(t, k)) up[k] = Y.UPGRADES[k].levels.length;
    refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier: t, owned: [t], up }), 0));
    const D = PB.fitDeck(RIG[t].deck, model.root).deck, R = PB.reach(D), C = PB.BOX.cell, cols = 2 * R.nx + 1, o = {}; CR.setDeck(D);
    const seen = (x, z) => !!R.seen[Math.round((z - D.zmin) / C) * cols + Math.round(x / C) + R.nx];
    D.seats.forEach((s, i) => {
      const [x0, x1, z0, z1] = s.zone, name = `${Y.TIERS[t].id}${full ? ', every part' : ''}, seat ${i}`; let n = 0, bad = null;
      for (let x = x0 + 0.05; x < x1; x += 0.1) for (let z = z0 + 0.05; z < z1; z += 0.1) {
        if (!seen(x, z)) continue; n++;
        const q = CR.seatSpot(D, s, x, z, o), fx = q.x + 0.4 * Math.sin(q.f), fz = q.z + 0.4 * Math.cos(q.f), dy = q.y - (s.foot || 0) - PB.deckAt(D, fx, fz);
        if (!(q.seat >= 0.2 && q.seat <= 0.8) || Math.abs(dy) > 0.06 || Math.hypot(q.x - x, q.z - z) > 1) bad = bad || { x, z, q: { ...q }, dy };
      }
      ok(n >= 6, `${name}: walked up to (${n} places)`); ok(!bad, `${name}: a seat the pose fits, the feet on the deck`, bad);
    });
    CR.setDeck(null);
  }
}
ok(boats >= 1, `boats with seats: ${boats}`); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
