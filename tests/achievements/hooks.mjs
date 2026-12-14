// node --import ./tests/zone/on-index.mjs tests/achievements/hooks.mjs      (browser; owed on Colin's PC, not run in the cloud)
// The achievements in the real game: the journal lists all 50, the rules read the real modules through window.__tw
// (the anchor rule #3 with the real boat and seabed), and a real catch and a real quest choice reach their rules.
// tests/achievements/unlocks.mjs checks every rule in node with fakes; this checks the wiring.
import assert from 'node:assert/strict';
import { open } from '../dive/harness.mjs';

const h = await open('index.html', 'play=1&mute=1');
try {
  const r = await h.ev(async () => {
    const T = window.__tw, A = await import('./achievements.js'), atlas = await import('./atlas.js');
    T.noRender = true; T.freeze = true;
    const out = { total: A.ACHIEVEMENTS.length };
    // #3: anchor over sand, clear of the reef, 3 to 15 m deep, near Driftwood Key
    let spot = null;
    for (let a = 0; a < 64 && !spot; a++) for (const d of [260, 340, 420]) {
      const x = Math.cos(a / 10) * d, z = Math.sin(a / 10) * d, depth = -T.world.groundAt(x, z), kind = atlas.zoneAt(x, z).kind;
      if (kind !== 'reef' && kind !== 'kelp' && depth > 3 && depth < 15 && !T.corals.sites.some((c) => Math.hypot(c.x - x, c.z - z) <= c.r)) { spot = { x, z, depth }; break; }
    }
    out.spot = spot;
    if (spot) {
      T.boat.position.set(spot.x, 0, spot.z); T.boat.speed = 0; T.player.setMode('helm');
      T.boat.setAnchor(true);
      for (let i = 0; i < 40 * 30 && T.boat.anchorState !== 'set'; i++) T.advance(1 / 30);
      out.set = T.boat.anchorState;
      for (let i = 0; i < 25 * 30; i++) T.advance(1 / 30);
      out.held = T.achievements.dayOf('holding-ground');
    }
    // #9 and #14 progress from a real catch; #15 from a real quest choice record
    T.state.addCatch({ speciesId: 'wahoo', name: 'Wahoo', length: 0.8, weight: 4, method: 'rod' });
    out.fish = T.achievements.dayOf('first-fish-aboard');
    out.methods = T.state.g.achProg && T.state.g.achProg.methods;
    T.state.emit('quest', 'q05', 'a');   // the event quests.js sends when "Log its length and let it go" is finished
    out.released = T.achievements.dayOf('measured-and-released');
    return out;
  });
  assert.equal(r.total, 50);
  assert.ok(r.spot, 'found a sandy spot near Driftwood Key');
  assert.equal(r.set, 'set', 'the anchor holds');
  assert.ok(r.held > 0, 'holding ground unlocks after 20 s');
  assert.ok(r.fish > 0);
  assert.deepEqual(r.methods, ['rod']);
  assert.ok(r.released > 0);
  assert.deepEqual(h.errors, []);
  console.log('PASS: the achievements read the real game: anchor, catch and quest rules fire, 50 in the journal.', JSON.stringify(r.spot));
} finally {
  await h.browser.close();
}
