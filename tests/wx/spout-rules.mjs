// Waterspouts, the rules (node): node --import ./tests/zone/on-index.mjs tests/wx/spout-rules.mjs
// When and where they form (a pure function of the weather clock, under squall and storm cells, rare, weighted to the
// warm months), their stages, what one does to a boat, and the co-op and barometer hooks.
import assert from 'node:assert/strict';
import { SPOUT, SPOUT_TEXT, spoutOf, spoutStage, spoutPush, spoutParents, spoutChance, setSpoutSeason, bearingOf, createWaterspouts } from '../../waterspouts.js';
import { WET_CELLS, cellAt, weatherSample } from '../../weather.js';
import { islandNear } from '../../atlas.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const words = (s) => s.trim().split(/\s+/).length;
const P = { cells: WET_CELLS, cellAt, weatherAt: weatherSample }, NP = spoutParents(WET_CELLS);
const DAY = 1200;

ok('stages come in the order of the signs: dark spot, streaks, ring of spray, funnel', () => {
  const at = (age) => spoutStage(age, 1, {});
  assert.deepEqual(Object.values(at(0)).map((v) => +v.toFixed(3)), [0, 0, 0, 0, 0, 0]);
  const a = at(12), b = at(26), c = at(42), d = at(60), e = at(100);
  assert.ok(a.dark > 0.4 && a.streaks === 0 && a.ring === 0 && a.grow === 0);
  assert.ok(b.dark === 1 && b.streaks > 0.2 && b.ring === 0 && b.grow === 0);
  assert.ok(c.streaks === 1 && c.ring > 0.2 && c.grow === 0);
  assert.ok(d.ring === 1 && d.grow > 0.2 && d.grow < 1);
  assert.ok(e.grow === 1 && e.power === 1);
  const z = at(SPOUT.life - 0.01); assert.ok(z.grow === 0 && z.ring < 0.01 && z.power < 0.01, 'it lifts away at the end');
  assert.ok(at(50).power <= 0.31, 'before the funnel is down a boat feels little');
  for (let age = 0; age < SPOUT.life; age += 0.5) { const s = at(age); for (const k of ['dark', 'streaks', 'ring', 'grow', 'power', 'cloud']) assert.ok(s[k] >= 0 && s[k] <= 1); }
});

let census = null;
ok('where and when: only under squalls and storms, never on land, and the same for everyone', () => {
  const o = {}, seen = new Map();
  let secs = 0, top = 0, sum = 0, cnt = 0;
  for (let T = 0; T < 40 * DAY; T += 5) {
    for (let i = 0; i < NP; i++) {
      const sp = spoutOf(P, i, T, o);
      if (!sp) continue;
      secs += 5;
      assert.ok(weatherSample(sp.x, sp.z, T, {}).sigma >= SPOUT.minSigma, 'a squall or a storm overhead');
      assert.ok(islandNear(sp.x, sp.z).dist >= SPOUT.land[0], 'clear of the land');
      assert.ok(sp.age >= 0 && sp.age < SPOUT.life && sp.k > 0 && sp.k <= 1 && Math.abs(sp.spin) === 1);
      const speed = Math.hypot(sp.vx, sp.vz); assert.ok(speed < 10, 'it travels slower than its cell, at a speed a boat can sidestep: ' + speed); top = Math.max(top, speed); sum += speed; cnt++;
      if (!seen.has(sp.id)) seen.set(sp.id, { i, T, x: sp.x, z: sp.z, n: 0, far: 0 });
      const r = seen.get(sp.id); r.n++; r.far = Math.max(r.far, Math.hypot(sp.x - r.x, sp.z - r.z));
      // the same spout from a second call (another player, or after a load): bit for bit
      const again = spoutOf(P, i, T, {}); assert.equal(again.x, sp.x); assert.equal(again.z, sp.z); assert.equal(again.id, sp.id); assert.equal(again.grow, sp.grow);
    }
  }
  census = { spouts: seen.size, days: 40, secs };
  const far = [...seen.values()].map((r) => r.far);
  console.log(`    40 game days, whole sea: ${seen.size} spouts (${(seen.size / 40).toFixed(1)} a day), aloft ${(100 * secs / (40 * DAY)).toFixed(0)}% of the time somewhere; they travel ${Math.round(Math.min(...far))} to ${Math.round(Math.max(...far))} m at ${(sum / cnt).toFixed(1)} m/s (fastest ${top.toFixed(1)})`);
  assert.ok(seen.size >= 8, 'they do happen'); assert.ok(seen.size / 40 <= 6, 'and they are rare');
  assert.ok(Math.max(...far) > 200, 'they wander');
});
ok('rare where the player is: time with a spout within 1.5 km of a boat that stays put', () => {
  const o = {};
  for (const [name, x, z] of [['home waters', 600, -900], ['off Whalebone', 700, 5200]]) {
    let near = 0, total = 0;
    for (let T = 0; T < 40 * DAY; T += 10) { total++; for (let i = 0; i < NP; i++) { const sp = spoutOf(P, i, T, o); if (sp && Math.hypot(sp.x - x, sp.z - z) < 1500) { near++; break; } } }
    console.log(`    ${name}: ${(100 * near / total).toFixed(2)}% of the time`);
    assert.ok(near / total < 0.2);
  }
});
ok('weighted to the warm months: a cool season has far fewer', () => {
  const count = () => { const o = {}, ids = new Set(); for (let T = 0; T < 40 * DAY; T += 10) for (let i = 0; i < NP; i++) { const sp = spoutOf(P, i, T, o); if (sp) ids.add(sp.id); } return ids.size; };
  setSpoutSeason(() => 1); const warm = count(); assert.equal(spoutChance(0), SPOUT.chance.warm);
  setSpoutSeason(() => 0); const cool = count(); assert.equal(spoutChance(0), SPOUT.chance.cool);
  setSpoutSeason((T) => (Math.floor(T / DAY) % 2 ? 1 : 0)); const mixed = count();
  setSpoutSeason(null); assert.equal(spoutChance(0), SPOUT.chance.cool + (SPOUT.chance.warm - SPOUT.chance.cool) * SPOUT.warmth);
  console.log(`    40 days all warm: ${warm} spouts; all cool: ${cool}; alternate days: ${mixed}`);
  assert.ok(warm >= 2.5 * cool && mixed > cool && mixed < warm);
});

ok('what a boat feels: nothing beyond its reach, carried round and drawn in nearer, hardest at the edge of the foot', () => {
  const far = spoutPush(SPOUT.reach + 1, 0, 1, 1, false, {}); assert.deepEqual([far.vx, far.vz, far.yaw, far.wind], [0, 0, 0, 0]);
  assert.deepEqual(Object.values(spoutPush(30, 0, 0, 1, false, {})).slice(1), [0, 0, 0, 0], 'no power, no push');
  let prev = 0;
  for (let d = SPOUT.reach - 1; d >= SPOUT.core; d -= 3) { const p = spoutPush(d, 0, 1, 1, false, {}); assert.ok(p.wind >= prev - 1e-9); prev = p.wind; }
  assert.ok(Math.abs(spoutPush(SPOUT.core, 0, 1, 1, false, {}).wind - SPOUT.wind) < 1e-9);
  assert.ok(spoutPush(SPOUT.core / 2, 0, 1, 1, false, {}).wind < SPOUT.wind, 'calmer in the very middle');
  // the spout lies +x of the boat: she is drawn toward +x and carried sideways; the other spin carries her the other way
  const a = spoutPush(40, 0, 1, 1, false, {}), b = spoutPush(40, 0, 1, -1, false, {});
  assert.ok(a.vx > 0 && b.vx > 0 && a.vz * b.vz < 0 && a.yaw * b.yaw < 0);
  assert.ok(Math.hypot(a.vx, a.vz) < SPOUT.wind, 'a boat is never carried faster than the wind that carries her');
  const anch = spoutPush(40, 0, 1, 1, true, {}); assert.ok(Math.abs(anch.vx - a.vx * SPOUT.held) < 1e-9, 'an anchored boat is held');
  assert.equal(bearingOf(0, 0, 100), 'ahead'); assert.equal(bearingOf(0, 0, -100), 'astern'); assert.equal(bearingOf(0, 100, 0), 'to port'); assert.equal(bearingOf(0, -100, 0), 'to starboard');
});
ok('the words: plain sentences under 12 words, the draft\'s two lines as written', () => {
  assert.equal(SPOUT_TEXT.ring('ahead'), 'A ring of spray is forming ahead.');
  assert.equal(SPOUT_TEXT.sighted, 'Waterspout sighted. Keep clear of its track.');
  for (const t of [SPOUT_TEXT.ring('to starboard'), SPOUT_TEXT.sighted, SPOUT_TEXT.thrown, SPOUT_TEXT.glass]) { assert.ok(words(t) < 12, t); assert.match(t, /^[A-Z].*\.$/); }
});

// ── the controller, with a stand-in boat ──
function rig({ mode = 'solo', puppet = false } = {}) {
  const said = [], knocks = [], shoves = [], over = [], marks = [];
  const clock = { t: 0, T: 5000 };
  const boat = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0, puppet: puppet ? {} : null, anchored: false,
    knock: (dx, dz, s) => knocks.push(s), shove: (vx, vz, yaw) => { shoves.push([vx, vz, yaw]); boat.position.x += vx / 30; boat.position.z += vz / 30; boat.heading += yaw / 30; } };
  const player = { mode: 'helm', position: { x: 0, y: 0, z: 0 }, say: (t) => { said.push(t); player.message = t; }, knockOverboard: () => { over.push(1); return true; } };
  const ocean = { heightAt: () => 0, setSpout: (o) => marks.push(o ? { ...o } : null) };
  const none = { cells: 0, cellAt: () => ({ x: 1e7, z: 1e7, r: 1 }), weatherAt: (x, z, T, o) => { o.sigma = 0; return o; } };   // no weather of its own: only hand-made spouts
  const spouts = createWaterspouts({ ocean, boat, player, net: { mode }, time: () => clock.T, ...none, drift: 0 });
  const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { clock.t += 1 / 30; clock.T += 1 / 30; spouts.update(1 / 30, clock.t, boat.position); if (each) each(); } };
  return { spouts, boat, player, said, knocks, shoves, over, marks, run, clock };
}
ok('controller: no spout, nothing touched (no marks on the sea, no shove, no knock, no words)', () => {
  const G = rig(); G.run(120);
  assert.deepEqual([G.marks.length, G.shoves.length, G.knocks.length, G.said.length, G.spouts.list.length], [0, 0, 0, 0, 0]);
  assert.equal(G.spouts.glassNote(0, 0), ''); assert.equal(G.spouts.snapshot(), 0);
});
ok('controller: one that passes 300 m off is called out and marks the sea but never touches her', () => {
  const G = rig(); G.spouts.spawn({ x: 300, z: -400, dir: 0, speed: 6 });   // comes up from astern and passes 300 m to port
  G.run(SPOUT.life + 5);
  assert.deepEqual(G.said, ['A ring of spray is forming to port.', 'Waterspout sighted. Keep clear of its track.']);
  assert.deepEqual([G.shoves.length, G.knocks.length, G.over.length], [0, 0, 0]);
  assert.ok(G.marks.length > 100 && G.marks.at(-1) === null, 'the marks are cleared when it has gone');
  assert.equal(G.spouts.list.length, 0);
});
ok('controller: one that runs over her carries her round, throws her aside and puts the crew over the side; she survives', () => {
  const G = rig(); G.spouts.spawn({ x: 0, z: -640, dir: 0, speed: 8, age: 20 });   // 80 s away, dead astern, at full strength when it arrives
  let nearest = 1e9, maxShove = 0;
  G.run(110, () => { const sp = G.spouts.nearest; if (sp) nearest = Math.min(nearest, sp.dist); });
  for (const s of G.shoves) maxShove = Math.max(maxShove, Math.hypot(s[0], s[1]));
  console.log(`    nearest ${nearest.toFixed(1)} m, ${G.shoves.length} steps of shove (fastest ${maxShove.toFixed(1)} m/s), knocks ${G.knocks.map((k) => k.toFixed(2)).join(' ')}, thrown ${G.spouts.throws} time(s)`);
  assert.ok(G.spouts.throws >= 1 && G.over.length >= 1 && G.spouts.lastThrow.overboard === true);
  assert.ok(G.said.includes(SPOUT_TEXT.thrown));
  assert.ok(Math.max(...G.knocks) >= 1 && Math.max(...G.knocks) <= 1.5, 'a hard knock, within what boat.knock allows (she always comes back up)');
  assert.ok(G.knocks.filter((k) => k < 0.5).length >= 2, 'buffeted on the way in (under the damage threshold)');
  assert.ok(maxShove <= SPOUT.wind + SPOUT.throw.speed);
  assert.ok(G.spouts.throws <= 3, 'it passes on: she is not juggled for ever');
});
ok('controller: a guest riding the host\'s boat never moves her, but goes over the side with everyone else', () => {
  const G = rig({ mode: 'guest', puppet: true }); G.spouts.spawn({ x: 0, z: -640, dir: 0, speed: 8, age: 20 });
  G.run(110, () => { const sp = G.spouts.nearest; if (sp && sp.dist < 40) { G.boat.position.x = sp.x + 6; G.boat.position.z = sp.z; } });   // (the host's game draws the boat in; the guest's copy follows it)
  assert.deepEqual([G.shoves.length, G.knocks.length], [0, 0]); assert.ok(G.over.length >= 1);
});
ok('controller: a swimmer near one is carried round it, gently', () => {
  const G = rig(); G.player.mode = 'swim'; G.player.position.x = 30; G.spouts.spawn({ x: 0, z: 0, speed: 0, age: 90 });
  G.boat.position.x = 5000;   // the boat is elsewhere
  const x0 = G.player.position.x, z0 = G.player.position.z; G.run(2);
  const moved = Math.hypot(G.player.position.x - x0, G.player.position.z - z0);
  assert.ok(moved > 1 && moved <= SPOUT.swim * 2 + 0.01, 'moved ' + moved);
});
ok('co-op and the barometer: a hand-made spout is 7 numbers; the guest gets the same one; the glass notes one that is near', () => {
  const H = rig({ mode: 'host' }), B = rig({ mode: 'guest' });
  H.spouts.spawn({ x: 200, z: 0, dir: 1, speed: 5 });
  const s = JSON.parse(JSON.stringify(H.spouts.snapshot())); assert.equal(s.length, 7); assert.ok(JSON.stringify(s).length < 50);
  B.spouts.apply(s); H.run(60); B.run(60);
  assert.equal(B.spouts.nearest.id, H.spouts.nearest.id); assert.equal(B.spouts.nearest.x, H.spouts.nearest.x); assert.equal(B.spouts.nearest.grow, H.spouts.nearest.grow);
  assert.equal(H.spouts.glassNote(0, 0), SPOUT_TEXT.glass); assert.equal(H.spouts.glassNote(9000, 9000), '');
  B.spouts.apply('junk'); B.spouts.apply([1, 2, NaN, 4, 5, 6, 7]); B.spouts.apply(null); assert.ok(B.spouts.nearest);
  H.spouts.clear(); B.spouts.apply(H.spouts.snapshot()); B.run(1); assert.equal(B.spouts.nearest, null, 'and it goes when the host\'s goes');
});
ok('the glass sees the weather\'s own spouts a few minutes ahead', () => {
  // find a real spout in the pattern, then ask the barometer of a boat lying near where it will form, two minutes before
  const o = {}; let found = null;
  for (let T = 0; T < 40 * DAY && !found; T += 10) for (let i = 0; i < NP && !found; i++) { const sp = spoutOf(P, i, T, o); if (sp && sp.age < 10) found = { T: T - sp.age, x: sp.x, z: sp.z }; }
  assert.ok(found);
  const clock = { T: found.T - 120 };
  const spouts = createWaterspouts({ ocean: { heightAt: () => 0 }, time: () => clock.T, ...P });
  assert.equal(spouts.glassNote(found.x + 300, found.z), SPOUT_TEXT.glass);
  assert.equal(spouts.glassNote(found.x + 9000, found.z), '');
  clock.T = found.T - 2000; assert.equal(spouts.glassNote(found.x, found.z) === SPOUT_TEXT.glass, false, 'not half an hour ahead');
});
ok('forced fair weather, or auto off: none of the weather\'s own, and the glass is quiet; a hand-made one still comes', () => {
  const o = {}; let found = null;
  for (let T = 0; T < 40 * DAY && !found; T += 10) for (let i = 0; i < NP && !found; i++) { const sp = spoutOf(P, i, T, o); if (sp && sp.age > 60) found = { T, x: sp.x, z: sp.z }; }
  assert.ok(found);
  const clock = { T: found.T }, fair = { on: false };
  const spouts = createWaterspouts({ ocean: { heightAt: () => 0 }, time: () => clock.T, ...P, quiet: () => fair.on });
  spouts.update(0.1, 0, { x: found.x, z: found.z }); assert.ok(spouts.list.length >= 1, 'it is there while the weather is not forced');
  assert.equal(spouts.glassNote(found.x, found.z), SPOUT_TEXT.glass);
  fair.on = true; spouts.update(0.1, 0.1, { x: found.x, z: found.z });
  assert.equal(spouts.list.length, 0); assert.equal(spouts.glassNote(found.x, found.z), '');
  spouts.spawn({ x: found.x + 200, z: found.z, speed: 0, age: 60 }); spouts.update(0.1, 0.2, { x: found.x, z: found.z });
  assert.equal(spouts.list.length, 1); assert.ok(spouts.list[0].id >= 9000000, 'only the hand-made one');
  spouts.clear(); fair.on = false; spouts.auto = false; spouts.update(0.1, 0.3, { x: found.x, z: found.z });
  assert.equal(spouts.list.length, 0, 'auto off works the same'); spouts.auto = true;
});
console.log(`${n} checks passed`);
