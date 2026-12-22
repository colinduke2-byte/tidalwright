// Rogue waves, the rules (node): node --import ./tests/zone/on-index.mjs tests/wx/rogue-rules.mjs
// Bow-on she climbs it, beam-on she is knocked down; the controller warns, hits once, and goes over co-op as numbers.
import assert from 'node:assert/strict';
import { ROGUE, ROGUE_TEXT, lieTo, meetShare, meetWave, crestBearing, rogueRisk, rogueHeight, rogueGap, createRogue, roarLevel } from '../../rogue.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const words = (s) => s.trim().split(/\s+/).length;

ok('lieTo: bow into the wave is 0 degrees, beam 90, stern 180', () => {
  // the wave travels toward +z (dx 0, dz 1), so it comes from -z
  assert.ok(Math.abs(lieTo(Math.PI, 0, 1).angle) < 1e-6);            // heading -z: bow into it
  assert.ok(Math.abs(lieTo(0, 0, 1).angle - 180) < 1e-6);            // heading +z: running before it
  assert.ok(Math.abs(lieTo(Math.PI / 2, 0, 1).angle - 90) < 1e-6);   // heading +x: beam-on
});
ok('crestBearing names where it comes from', () => {
  assert.equal(crestBearing(Math.PI, 0, 1), 'ahead');
  assert.equal(crestBearing(0, 0, 1), 'astern');
  // heading +x: her port side faces +z (port = (cos h, -sin h) = (0, -1)?) check with lieTo instead of by hand
  const a = crestBearing(Math.PI / 2, 0, 1), b = crestBearing(-Math.PI / 2, 0, 1);
  assert.deepEqual([a, b].sort(), ['to port', 'to starboard']);
  // heading +x (forward (1,0)), port is (0,-1) in this game's frame (lx = fz, lz = -fx): a wave from -z comes from port
  assert.equal(a, 'to port');
});
ok('the share of the blow: least bow-on, all of it beam-on, in between astern', () => {
  const M = ROGUE.meet;
  assert.equal(meetShare(0).k, M.bowK); assert.equal(meetShare(M.bow).k, M.bowK);
  assert.equal(meetShare(90).k, 1); assert.equal(meetShare(180).k, M.sternK);
  let prev = -1;
  for (let a = 0; a <= 90; a += 5) { const k = meetShare(a).k; assert.ok(k >= prev - 1e-9, 'rises from bow to beam'); prev = k; }
  for (let a = 90; a <= 180; a += 5) { const k = meetShare(a).k; assert.ok(k <= prev + 1e-9, 'falls from beam to stern'); prev = k; }
  assert.ok(M.bowK < M.sternK && M.sternK < 1);
  assert.equal(meetShare(10).how, 'bow'); assert.equal(meetShare(90).how, 'beam'); assert.equal(meetShare(175).how, 'stern'); assert.equal(meetShare(135).how, 'quarter');
});
ok('a wall of water: bow-on she comes through, beam-on she is knocked down', () => {
  for (const sigma of [0.55, 0.8, 1]) {
    const h = rogueHeight('wall', sigma);
    const bow = meetWave(h, 0, 5, false, true), beam = meetWave(h, 90, 5, false, true), stern = meetWave(h, 180, 5, false, true);
    assert.ok(bow.strength < 0.5, 'bow-on is under the damage threshold (damage-rules stormHit: 0.5)');
    assert.equal(bow.overboard, false);
    assert.ok(beam.strength >= 1, 'beam-on lays her flat'); assert.equal(beam.overboard, true);
    assert.ok(beam.strength <= ROGUE.meet.max, 'never more than boat.knock allows: she always comes back up');
    assert.ok(stern.strength > bow.strength && stern.strength < beam.strength);
  }
  assert.equal(meetWave(7, 44, 5, false, true).overboard, false, 'nobody is washed off a boat that takes it on the bow');
});
ok('more than twice the seas around it (NOAA): a wall is over twice an ordinary big sea', () => {
  for (const s of [0.5, 0.75, 1]) assert.ok(rogueHeight('wall', s) >= 1.8 * rogueHeight('sea', s) && rogueHeight('wall', 0.5) > 2 * rogueHeight('sea', 0.5));
  assert.ok(ROGUE.wall.width > 3 * ROGUE.sea.width, 'a long crest: a wall, not a hump');
  assert.ok(ROGUE.wall.lead * ROGUE.wall.speed >= 300, 'seen coming from 300 m off');
});
ok('steerage: a boat with no way on takes more on the bow; one at anchor does not', () => {
  const sailing = meetShare(10, 5).k, stopped = meetShare(10, 0).k, anchored = meetShare(10, 0, true).k;
  assert.ok(stopped > sailing); assert.equal(stopped, ROGUE.meet.noWayK); assert.equal(anchored, sailing);
  assert.equal(meetShare(90, 0).k, 1, 'beam-on is the full blow either way');
});
ok('rare: walls come far less often than big seas, and only in a storm on open water', () => {
  for (const s of [0.5, 0.75, 1]) assert.ok(rogueGap('wall', s) >= 8 * rogueGap('sea', s));
  assert.equal(rogueRisk(0.3, 3, 1), 0); assert.equal(rogueRisk(1, 1.5, 1), 0); assert.equal(rogueRisk(1, 3.5, 0.5), 0);
  assert.ok(rogueRisk(0.9, 3.4, 1) > 0.9);
});
ok('the words: plain sentences under 12 words', () => {
  for (const t of [ROGUE_TEXT.sea, ROGUE_TEXT.rough, ROGUE_TEXT.crest('to starboard'), ROGUE_TEXT.brace, ROGUE_TEXT.bow, ROGUE_TEXT.beam, ROGUE_TEXT.quarter, ROGUE_TEXT.stern, ROGUE_TEXT.glass]) {
    assert.ok(words(t) < 12, t); assert.match(t, /^[A-Z].*[.!]$/);
  }
  assert.equal(ROGUE_TEXT.crest('ahead'), 'A steep crest is rising ahead.');   // the draft's line
  assert.equal(ROGUE_TEXT.brace, 'Keep steerage and brace for the crest.');
});

// ── the controller, with a stand-in sea and boat ──
function rig({ heading, mode = 'solo', sigma = 0.9 } = {}) {
  const said = [], knocks = [], over = [], set = [];
  let R = null;
  const ocean = { setRogue: (r) => { R = r; set.push(r ? { ...r } : null); },
    rogueAt: (x, z, t) => { if (!R) return 0; const tau = t - R.t0, s = (x - R.x) * R.dx + (z - R.z) * R.dz - R.speed * tau, l = (x - R.x) * R.dz - (z - R.z) * R.dx; return R.amp * Math.exp(-(s * s) / 100 - (l * l) / (R.width * R.width)); },
    heightAt: () => 0 };
  const boat = { position: { x: 0, y: 0, z: 0 }, heading, speed: 0.0001, crewed: true,   // (held still, so the wave arrives on time)
    knock: (dx, dz, s) => knocks.push(s) };
  const player = { mode: 'helm', position: { x: 0, y: 0, z: 0 }, say: (t) => { said.push(t); player.message = t; }, knockOverboard: () => { over.push(1); return true; } };
  let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const sea = { sigma: () => sigma, wave: () => 3.4, shelter: () => 1, windDir: () => 0, time: () => clock.t };
  const clock = { t: 0 };
  const rogue = createRogue({ ocean, boat, player, net: { mode }, rnd, sea });
  rogue.auto = false;
  const run = (secs) => { for (let i = 0; i < secs * 30; i++) { clock.t += 1 / 30; rogue.update(1 / 30, clock.t); } };
  return { rogue, boat, player, said, knocks, over, set, run, clock };
}
ok('controller: a wall met bow-on warns twice, hits once, knocks lightly and keeps the crew aboard', () => {
  const G = rig({ heading: Math.PI }), ev = [];
  G.rogue.onWave((e) => ev.push([e.phase, e.kind, e.how]));
  assert.equal(G.rogue.spawn(0, { kind: 'wall', offset: 0, angle: 0 }), true);
  assert.equal(G.rogue.kind, 'wall'); assert.equal(G.set.at(-1).width, ROGUE.wall.width); assert.ok(G.set.at(-1).trough > 0);
  G.boat.anchored = true;   // (steerage is tested above)
  G.run(ROGUE.wall.lead + 4);
  assert.deepEqual(G.said.slice(0, 2), ['A steep crest is rising ahead.', 'Keep steerage and brace for the crest.']);
  assert.equal(G.said.at(-1), ROGUE_TEXT.bow);
  assert.deepEqual(ev.map((e) => e[0]), ['warn', 'brace', 'hit']);
  assert.equal(G.knocks.length, 1); assert.ok(G.knocks[0] < 0.5); assert.equal(G.over.length, 0);
  G.run(ROGUE.wall.life); assert.equal(G.rogue.active, false); assert.equal(G.set.at(-1), null, 'the sea is left clean');
});
ok('controller: the same wall taken beam-on knocks her down and puts the crew over the side', () => {
  const G = rig({ heading: Math.PI / 2 });
  G.rogue.spawn(0, { kind: 'wall', offset: 0, angle: 0 });
  G.run(ROGUE.wall.lead + 4);
  assert.equal(G.said[0], 'A steep crest is rising to port.');
  assert.equal(G.knocks.length, 1); assert.ok(G.knocks[0] >= 1); assert.equal(G.over.length, 1);
  assert.equal(G.rogue.lastHit.how, 'beam'); assert.equal(G.rogue.lastHit.kind, 'wall');
});
ok('a wall of water roars, louder as it nears, and falls away once past; a big sea does not', () => {
  const G = rig({ heading: Math.PI }); G.rogue.spawn(0, { kind: 'wall', offset: 0, angle: 0 }); G.boat.anchored = true;
  const heard = [];
  for (let s = 0; s < ROGUE.wall.lead; s += 5) { G.run(5); heard.push(G.rogue.roar); }
  for (let i = 1; i < heard.length; i++) assert.ok(heard[i] >= heard[i - 1], 'grows: ' + heard.join(' '));
  assert.ok(heard[1] > 0 && heard.at(-1) > 0.9, heard.join(' '));
  G.run(ROGUE.wall.life); assert.equal(G.rogue.roar, 0);
  const S = rig({ heading: Math.PI }); S.rogue.spawn(0, { offset: 0, angle: 0 }); S.run(8); assert.equal(S.rogue.roar, 0);
  assert.equal(roarLevel(1, 500, 0, 10, 48), 0); assert.equal(roarLevel(1, 10, 500, 10, 48), 0);
  assert.ok(roarLevel(1, -60, 0, 30, 48) < roarLevel(1, 60, 0, 30, 48));
});
ok('controller: an ordinary big sea keeps its Phase 3 warning, and bow-on it no longer washes anyone off', () => {
  const G = rig({ heading: Math.PI });
  G.rogue.spawn(0, { offset: 0, angle: 0, amp: 4.4 }); G.boat.anchored = true;
  G.run(14);
  assert.deepEqual(G.said, ['Big wave coming. Hold on!']); assert.equal(G.knocks.length, 1); assert.equal(G.over.length, 0);
  const H = rig({ heading: Math.PI / 2 });
  H.rogue.spawn(0, { offset: 0, angle: 0, amp: 4.4 });
  H.run(14);
  assert.ok(H.knocks[0] >= 0.7); assert.equal(H.over.length, 1);
});
ok('controller: with the storm\'s own waves switched off, or in fair weather, nothing ever starts', () => {
  const G = rig({ heading: 0 }); G.run(600); assert.equal(G.set.length, 0); assert.equal(G.said.length, 0);
  const F = rig({ heading: 0, sigma: 0 }); F.rogue.auto = true; F.run(600); assert.equal(F.set.length, 0); assert.equal(F.said.length, 0);
});
ok('controller: left to itself a long storm throws big seas often and a wall rarely; the rough-water sign is said once', () => {
  const G = rig({ heading: Math.PI }); G.rogue.auto = true;
  let seas = 0, walls = 0, lastId = 0;
  for (let i = 0; i < 3600 * 30; i++) { G.clock.t += 1 / 30; G.rogue.update(1 / 30, G.clock.t); if (G.rogue.active && G.rogue.wave.id !== lastId) { lastId = G.rogue.wave.id; if (G.rogue.kind === 'wall') walls++; else seas++; } }
  console.log(`    an hour of full storm on open water: ${seas} big seas, ${walls} walls of water`);
  assert.ok(seas >= 30 && walls >= 1 && walls <= 12 && seas > 6 * walls);
  assert.equal(G.said.filter((s) => s === ROGUE_TEXT.rough).length, 1);
});
ok('co-op: the host\'s wave is 8 numbers; the guest gets the same wave, its warnings and its own soaking, never a second knock', () => {
  const H = rig({ heading: Math.PI / 2, mode: 'host' }), B = rig({ heading: Math.PI / 2, mode: 'guest' });
  H.rogue.spawn(0, { kind: 'wall', offset: 0, angle: 0 });
  for (let i = 0; i < (ROGUE.wall.lead + 4) * 30; i++) {
    H.clock.t += 1 / 30; B.clock.t += 1 / 30; H.rogue.update(1 / 30, H.clock.t);
    if (i % 6 === 0) B.rogue.apply(JSON.parse(JSON.stringify(H.rogue.snapshot())), B.clock.t, B.clock.t);
    B.rogue.update(1 / 30, B.clock.t);
  }
  const s = H.rogue.snapshot(); assert.equal(s.length, 8); assert.equal(s[7], 1); assert.ok(JSON.stringify(s).length < 60);
  assert.equal(B.rogue.kind, 'wall'); assert.equal(B.set.filter(Boolean).length, 1, 'started once');
  assert.deepEqual(B.said.slice(0, 2), H.said.slice(0, 2));
  assert.equal(H.knocks.length, 1); assert.equal(B.knocks.length, 0, 'only the host moves the shared boat'); assert.equal(B.over.length, 1);
  B.rogue.apply('junk', 0, 0); B.rogue.apply([1, 2, NaN, 4, 5, 6, 7], 0, 0); B.rogue.apply(null, 0, 0);   // bad data is ignored
});
console.log(`${n} checks passed`);
