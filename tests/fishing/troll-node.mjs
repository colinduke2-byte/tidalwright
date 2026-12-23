// Node test: a fish on a rod in its holder is drawn in and counted once, on every boat, over her stern rail and not through it.
//   node --import ./tests/zone/on-index.mjs tests/fishing/troll-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three'), { RIG } = await import('../../ship.js'), C = await import('../../crew.js'), T = await import('../../trollstrike.js'), P = await import('../../pothaul.js'), { speciesById } = await import('../../sealife.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const bad = [], n = [], sp = speciesById('mahi');
RIG.forEach((G, tier) => {
  const scene = new THREE.Scene(), group = new THREE.Group(); scene.add(group); group.position.set(100, 0.1, -40); group.rotation.y = 1.1; group.updateMatrixWorld(true); C.setDeck(tier ? G.deck : null);
  const boat = { group, deck: tier ? G.deck : null, heading: 1.1 }, s = T.createTrollStrike({ boat }), D = tier ? G.deck : C.SLOOP_DECK; let count = 0, at = 0, t = 0, thru = '';
  if (!s.show(sp, 0.9, tier % 2, tier, () => { count++; at = t; })) { bad.push(tier + ' not shown'); return; }
  if (s.show(sp, 0.9, 0, tier, () => {})) bad.push(tier + ' two at once');
  const q = new THREE.Vector3(), M = new THREE.Matrix4(), rail = P.railAt(G.deck.rail, D.zmin);
  while (s.busy && t < 12) { s.update(1 / 30, t); t += 1 / 30; const m = scene.children.find((o) => o.name === 'troll-fish'); m.getMatrixAt(0, M); q.setFromMatrixPosition(M); group.worldToLocal(q); if (!count && q.z > D.zmin - 0.35 && q.z < D.zmin && q.y < rail.y - 0.02 && !thru) thru = `z ${q.z.toFixed(2)} y ${q.y.toFixed(2)} rail ${rail.y.toFixed(2)}`; }
  if (thru) bad.push(tier + ' through the stern ' + thru); if (count !== 1) bad.push(`${tier} counted ${count}`); if (Math.abs(q.x) > rail.x || q.z < D.zmin - 0.01) bad.push(tier + ' not aboard'); n.push(at);
});
C.setDeck(null);
ok('drawn in, over the stern and counted once on all 16 boats', !bad.length, bad.join(' | ')); ok('it takes about five seconds', n.every((v) => v > 4 && v < 5.5), n[0]?.toFixed(1));
// closed, or another save loaded, between the strike and the deck: the fish is in the save and is counted once when that game is played again
{
  const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const { createGameState } = await import('../../state.js'), state = createGameState(), got = () => ({ speciesId: 'mahi', name: sp.name, length: 0.9, weight: 6, method: 'rod', prefer: 'hold' });
  const strike = { busy: false, show(s, l, r, t, done) { this.busy = true; this.done = done; return true; }, land() { this.busy = false; this.done(); }, drop() { this.busy = false; this.done = null; } };
  state.on('load', () => strike.drop()); const log = { add: (f) => state.addCatch(f, { nearBoat: true }) }, keep = T.createTrollKeep({ state, log, strike }), held = () => state.g.hold.length + state.g.bag.length;
  state.newGame(); keep.catchOne(got(), sp, 0, 3); keep.update(); const mid = held(); strike.land(); keep.update(); keep.update(); ok('played on, it is counted once, on deck', mid === 0 && held() === 1 && !('trolled' in state.g), `${mid} then ${held()}`);
  keep.catchOne(got(), sp, 0, 3); state.save({ now: true }); state.newGame(); keep.update(); const other = held(); state.load(); keep.update(false); const early = held(); keep.update(); keep.update(); ok('closed on the way in: a new game has none of it, the saved one gets it once', other === 0 && early === 1 && held() === 2 && !('trolled' in state.g), `${other}, ${early} then ${held()}`);
  state.g.trolled = { speciesId: 'mahi', name: 'x', length: null, weight: 2 }; keep.update(); ok('an unreadable one is dropped', held() === 2 && !('trolled' in state.g));
}
// the rod in its holder, on the real boats: it bends with the fish, only it moves, and it stands as it was built when all is over
{
  const { createOcean, createBoat } = await import('../../ocean.js'), { refitBoatModel } = await import('../../ship.js'), Y = await import('../../shipyard.js');
  const scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0.4 } }), model = boat.debug.model, bent = [], bad = []; let clips = 0;
  for (let tier = 0; tier < Y.TIERS.length; tier++) for (const lv of [2, 3]) {
    if (!Y.partFits(tier, 'rods')) continue; const rec = Y.cleanYard({ tier, owned: [0, tier], up: { rods: lv }, look: {} }); refitBoatModel(model, ocean.look, Y.specOf(rec, 3)); boat.group.updateMatrixWorld(true);
    const all = []; boat.group.traverse((o) => { if (o.isMesh && o.userData.parts && o.geometry.attributes.position) all.push([o, o.geometry.attributes.position.array.slice()]); });
    const s = T.createTrollStrike({ boat, ocean });
    for (let k = 0; k < 4; k++) {
      const a = RIG[tier].rodButts?.[k], b = RIG[tier].rodTips?.[k], id = `${tier}/${lv}/${k}`; if (!a || !b) { bad.push(id + ' no rod known'); continue; }
      if (lv === 3) { if (RIG[tier].outTips?.[k % 2 ? -1 : 1]) clips++; else bad.push(id + ' no outrigger clip'); }
      s.idle(0.1, 0, 4, tier, true, lv === 3); s.show(sp, 0.9, k, tier, () => {}); let most = 0, other = '';
      for (let t = 0; s.busy && t < 12; t += 1 / 30) { s.update(1 / 30, t); s.idle(1 / 30, t, 4, tier, true, lv === 3); if (Math.abs(t - 1) > 0.02) continue;
        for (const [o, was] of all) { const P = o.geometry.attributes.position.array, ps = o.userData.parts; for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] - was[i], P[i + 1] - was[i + 1], P[i + 2] - was[i + 2]); if (d < 1e-6) continue; most = Math.max(most, d);
          let n = 0; while (n + 1 < ps.length && ps[n + 1][1] <= i / 3) n++; if (ps[n][0] !== 'rods') other = ps[n][0]; } } }
      const L = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); bent.push(most / L); if (most < 0.15 * L || most > 0.45 * L) bad.push(`${id} gave ${most.toFixed(2)} of ${L.toFixed(2)} m`); if (other) bad.push(id + ' moved ' + other);
      for (const [o, was] of all) { const P = o.geometry.attributes.position.array; for (let i = 0; i < P.length; i++) if (P[i] !== was[i]) { bad.push(id + ' not put back'); break; } }
    }
  }
  ok('the rod bends under the fish, nothing else moves, and it is put back exactly', bent.length > 60 && !bad.length, bad.slice(0, 6).join(' | ') || `${bent.length} rods, ${Math.min(...bent).toFixed(2)} to ${Math.max(...bent).toFixed(2)} of their length`); ok('the best holders have a clip for the line on both outriggers', clips > 20, clips);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
