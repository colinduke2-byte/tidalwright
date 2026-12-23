// Fenders, swim ladder and boarding platform (stow.js): out as built, in under way, out again, on every keelboat.
//   node --import ./tests/zone/on-index.mjs tests/ship/stow-node.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js'), { refitBoatModel, RIG } = await import('../../ship.js'), Y = await import('../../shipyard.js'), W = await import('../../stow.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
for (let tier = 0; tier < RIG.length; tier++) for (let lv = 1; lv <= 3; lv++) {
  if (lv > 1 && !Y.partFits(tier, 'platform')) continue;
  refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier, owned: [tier], up: { platform: lv, vane: 1 }, name: 'x' }), 3));
  const S = model.extra.stow, tag = `tier ${tier} platform ${lv}`; if (!S) { ok(RIG[tier].small || RIG[tier].cat, `${tag}: nothing to stow`); continue; }
  const lowest = () => Math.min(...S.P.filter((h) => h.kind === 'ladder').map((h) => { let m = 9; for (let i = h.n0; i < h.n1; i++) m = Math.min(m, h.p.getY(i)); return m; }));
  const wide = () => Math.max(0, ...S.P.filter((h) => h.kind === 'fender').map((h) => { let m = 0; for (let i = h.n0; i < h.n1; i++) m = Math.max(m, Math.abs(h.p.getX(i)) - Math.abs(h.at[0])); return m; }));
  const base = S.P.map((h) => h.p.array.slice(h.n0 * 3, h.n1 * 3)), L = S.P.some((h) => h.kind === 'ladder'), F = S.P.some((h) => h.kind === 'fender');
  if (L) ok(lowest() < -0.7, `${tag}: the ladder is built down (${lowest().toFixed(2)})`);
  W.stepStow(S, 0.016, false);
  if (L) ok(lowest() > 0.15, `${tag}: under way it is up clear of the water (${lowest().toFixed(2)})`);
  if (F) ok(wide() < 0.01, `${tag}: under way no fender is over the side`);
  let worst = 0; for (let k = 0; k < 120; k++) { W.stepStow(S, 0.016, true); for (const h of S.P) for (let i = h.n0 * 3; i < h.n1 * 3; i++) if (!Number.isFinite(h.p.array[i])) worst = 1; }
  ok(!worst && S.P.every((h, j) => base[j].every((v, i) => Math.abs(v - h.p.array[h.n0 * 3 + i]) < 1e-5)), `${tag}: lying still, everything is back exactly as built`);
}
const sig = (...a) => JSON.stringify(W.stowSignals(...a));
ok(sig(5, 1, false, false, 40) === '[false,false]', 'under sail: all in'); ok(sig(0, 0, true, false, 40) === '[true,true]', 'moored: all out');
ok(sig(0.1, 0, false, false, 5) === '[true,true]', 'lying in a harbour: all out'); ok(sig(0.1, 0, false, false, 60) === '[true,false]', 'drifting at sea: the ladder down, the fenders in');
// nobody climbs a ladder that is being taken in: it stays out for a swimmer by it and for whoever is on it
ok(W.atLadder({ mode: 'swim', near: { boat: true } }), 'a swimmer with the prompt to board: out'); ok(W.atLadder({ mode: 'walk', animState: { transit: 'ladder' } }), 'on the ladder: out');
ok(!W.atLadder({ mode: 'swim', near: { boat: false } }) && !W.atLadder({ mode: 'helm', near: {} }) && !W.atLadder(null), 'nobody at it: as she goes');
process.exit(fails ? 1 : 0);
