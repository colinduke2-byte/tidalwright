// node --import ./tests/zone/on-index.mjs tests/achievements/hooks.mjs      (browser; owed on Colin's PC, not run in the cloud)
// The achievements in the real game: the journal lists all 61, the rules read the real modules through window.__tw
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
    // #3: anchor 3 to 15 m down, clear of the zones the rule counts as bad (achievements.js TUNING.anchorBadZones: reef and kelp) and of every coral
    // site. The water round Driftwood Key is reef or flats under 3 m for the first 1.7 km, so the search walks a 50 m grid out to 2.4 km
    // and takes the nearest point that qualifies (the 'open' sea, 12 m down at about 1,450, 1,000).
    let spot = null;
    const cands = [];
    for (let x = -2400; x <= 2400; x += 50) for (let z = -2400; z <= 2400; z += 50) {
      const r = Math.hypot(x, z); if (r > 2400) continue;
      const depth = -T.world.groundAt(x, z); if (!(depth > 3 && depth < 15)) continue;
      if (['reef', 'kelp'].includes(atlas.zoneAt(x, z).kind)) continue;
      cands.push({ x, z, depth, r });
    }
    cands.sort((a, b) => a.r - b.r);
    for (const c of cands) if (!T.corals.sites.some((k) => Math.hypot(k.x - c.x, k.z - c.z) <= k.r + 20)) { spot = { x: c.x, z: c.z, depth: c.depth }; break; }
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
    out.tier = T.tierId(T.yard.record); out.region = T.regionLoader.current.id;   // #51 to #61 read these (the region and the boat's id)
    return out;
  });
  assert.equal(r.total, 61);
  assert.ok(r.spot, 'found a spot clear of reef and kelp, 3 to 15 m deep');
  assert.equal(r.set, 'set', 'the anchor holds');
  assert.ok(r.held > 0, 'holding ground unlocks after 20 s');
  assert.ok(r.fish > 0);
  assert.deepEqual(r.methods, ['rod']);
  assert.ok(r.released > 0);
  assert.equal(r.region, 'home');
  assert.equal(typeof r.tier, 'string', 'window.__tw.tierId names the boat for the voyage and boat achievements');
  assert.deepEqual(h.errors, []);
  console.log('PASS: the achievements read the real game: anchor, catch and quest rules fire, 61 in the journal.', JSON.stringify(r.spot));
} finally {
  await h.browser.close();
}
