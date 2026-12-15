// Shipyard smoke test: every tier, bare and with every upgrade, sailed for a few seconds. Prints triangles and errors.
import { open } from '../zone/harness.mjs';
const h = await open(process.env.PAGE || 'index-yard.html', 'play=1', {});
const rows = await h.ev(async () => {
  const tw = window.__tw, Y = await import('./shipyard.js');
  const out = [{ boats: Y.TIERS.length }];   // (the judge in tests/demo-check.mjs expects two runs, bare and full, of each)
  tw.freeze = true;
  const allUp = {}; for (const k of Y.UP_KEYS) allUp[k] = Y.UPGRADES[k].levels.length;
  for (let tier = 0; tier < Y.TIERS.length; tier++) for (const full of [false, true]) {
    try {
      const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = allUp[k];   // (every part made for her)
      tw.yard.preview({ tier, owned: [0, tier], up: full ? up : {}, look: full ? { hull: 2, stripe: 1, bottom: 1, sail: 2, pattern: 2, figure: 1, flag: 1 } : {}, paid: {}, name: full ? 'Sea Otter' : '', cloth: full ? 3 : 0 });
      tw.player.setMode('helm');
      for (let i = 0; i < 240; i++) { tw.keys.KeyW = i < 60; tw.advance(1 / 60); }
      const b = tw.boat, m = b.debug.model;
      out.push({ tier, full, far: b.triangles.far, near: b.triangles.near, kn: +(b.speed * 1.943844).toFixed(2), heel: +(b.debug.st.heel * 57.3).toFixed(1), y: +b.position.y.toFixed(2), kids: m.root.children.length });
    } catch (e) { out.push({ tier, full, err: String(e && e.stack || e).slice(0, 600) }); }
  }
  // the deck that crew walk on follows the hull (crew.js setDeck), and the swimmer's hull ellipse too
  for (const tier of [3, 0]) {
    tw.yard.preview(tier ? { tier, owned: [0, 1, 2, 3] } : null); tw.advance(0.1); await new Promise((r) => setTimeout(r, 300));
    const c = tw.crew, bow = c.constrain({ x: 0, z: 40 }), house = c.constrain({ x: 0, z: 3.5 }), side = c.constrain({ x: 9, z: 5 });
    out.push({ deck: tier, bowZ: +bow.z.toFixed(2), house: [+house.x.toFixed(2), +house.z.toFixed(2)], railX: +side.x.toFixed(2), deckYbow: +c.deckY(bow.z).toFixed(2), hullBow: tw.boat.hullBow ?? null, hullShape: tw.boat.hullShape ?? null });
  }
  return out;
});
for (const r of rows) console.log(JSON.stringify(r));
console.log('errors:', h.errors.length); for (const e of h.errors.slice(0, 12)) console.log('  ', e.slice(0, 400));
await h.close();
