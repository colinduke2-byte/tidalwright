// The storm dangers in the real game (browser): node --import ./tests/zone/on-index.mjs tests/wx/storms-play.mjs
// Fair weather is untouched; a wall of water met bow-on is ridden, the same wall on the beam knocks her down; a waterspout
// that runs over the boat throws her and marks the sea, and leaves it clean; the barometer notes both; no console errors.
import assert from 'node:assert/strict';
import { open } from '../zone/harness.mjs';
const T = await open('index.html', 'play=1', { width: 960, height: 540 });
let n = 0; const ok = (name) => { n++; console.log('ok  ' + name); };
try {
  await T.ev(() => { const tw = __tw; tw.freeze = true; tw.noRender = true; tw.advance(2); });
  // 1. fair weather: nothing exists, nothing is set
  const calm = await T.ev(() => { const tw = __tw, u = tw.ocean.uniforms; tw.advance(20);
    return { spouts: tw.weather.spouts.list.length, rogue: tw.weather.rogueActive, amp: tw.ocean.rogue.amp, spout: u.uSpout.value.w, ring: u.uSpoutB.value.z, risk: tw.weather.rogues.risk, note: tw.weather.glassNote(0, 0),
      drawn: tw.weather.spouts.drawn.map((d) => d.group.visible), spume: tw.scene.getObjectByName('tw-rogue-spume').visible }; });
  assert.deepEqual(calm, { spouts: 0, rogue: false, amp: 0, spout: 0, ring: 0, risk: 0, note: '', drawn: [false, false], spume: false }); ok('fair weather: no wave, no spout, nothing drawn, nothing set on the sea');

  // 2. a wall of water: bow-on, then beam-on (the same wave, the same boat), on open water
  const spot = await T.ev(async () => { const tw = __tw, { islandNear } = await import('./atlas.js'); let spot = null;
    for (let a = 0; a < 6.28 && !spot; a += 0.3) for (const r of [1500, 2500, 3500]) { const x = Math.sin(a) * r, z = Math.cos(a) * r; if (islandNear(x, z).dist > 1000 && tw.world.groundAt(x, z) < -30) { spot = [x, z]; break; } }
    window.__spot = spot; return spot; });
  assert.ok(spot, 'open water found'); console.log('    open water at', spot.map(Math.round).join(', '));
  const wall = (lie) => T.ev((lie) => { const tw = __tw, b = tw.boat, wx = tw.weather;
    if (tw.player.mode !== 'helm') tw.player.setMode('helm');
    b.position.set(window.__spot[0], 0, window.__spot[1]); b.speed = 0; wx.autoRogues = false; wx.force('storm', { instant: true }); tw.advance(6);
    // hold her course (and, head to wind, her way: nobody sails straight into a gale, a helmsman luffs up for the crest)
    const hold = wx.state.wind.dir + Math.PI + lie, keep = () => { b.heading = hold; if (!lie) b.speed = 3; };
    for (let i = 0; i < 60; i++) { keep(); tw.advance(0.1); }
    const w0 = { ...tw.yard.wear(tw.yard.tier ?? 0) }, said = []; let last = '', peak = { roll: 0, pitch: 0, heave: -9, wave: 0 };
    wx.rogue({ kind: 'wall', offset: 0, angle: 0, amp: 7 });
    const t0 = tw.ocean.rogue.t0, shape = { ...tw.ocean.rogue };
    for (let i = 0; i < 520; i++) { keep(); tw.advance(0.1);
      if (tw.player.message && tw.player.message !== last) { last = tw.player.message; said.push([+(tw.clock.t - t0).toFixed(1), last]); }
      peak.roll = Math.max(peak.roll, Math.abs(b.group.rotation.z)); peak.pitch = Math.max(peak.pitch, Math.abs(b.group.rotation.x)); peak.heave = Math.max(peak.heave, b.position.y);
      peak.wave = Math.max(peak.wave, tw.ocean.rogueAt(b.position.x, b.position.z, tw.clock.t)); }
    const w1 = tw.yard.wear(tw.yard.tier ?? 0);
    return { said, hit: wx.rogues.lastHit, mode: tw.player.mode, peak, hull: +(w1.hull - w0.hull).toFixed(1), sail: +(w1.sail - w0.sail).toFixed(1), shape, active: wx.rogueActive }; }, lie);
  const bow = await wall(0);
  console.log('    bow-on :', JSON.stringify({ said: bow.said, hit: bow.hit, mode: bow.mode, peak: bow.peak, hull: bow.hull, sail: bow.sail }));
  assert.equal(bow.shape.width, 170); assert.ok(bow.shape.trough > 0);
  const lines = bow.said.map((s) => s[1]);
  assert.ok(lines.includes('A steep crest is rising ahead.') && lines.includes('Keep steerage and brace for the crest.'));
  const at = (l) => bow.said.find((s) => s[1] === l)[0];
  assert.ok(at('A steep crest is rising ahead.') < 15 && bow.hit && at('Keep steerage and brace for the crest.') > at('A steep crest is rising ahead.') + 8, 'seen coming well before it arrives');
  assert.equal(bow.hit.kind, 'wall'); assert.equal(bow.hit.how, 'bow'); assert.ok(bow.hit.height > 5); assert.equal(bow.hit.overboard, false);
  assert.equal(bow.mode, 'helm', 'still at the helm'); assert.equal(bow.hull, 0); assert.equal(bow.sail, 0);
  assert.ok(bow.peak.wave > 5 && bow.peak.heave > 2.5, 'she climbed it');
  ok('a wall of water met bow-on: warned twice, climbed, no damage, still at the helm');
  const beam = await wall(Math.PI / 2);
  console.log('    beam-on:', JSON.stringify({ said: beam.said, hit: beam.hit, mode: beam.mode, peak: beam.peak, hull: beam.hull, sail: beam.sail }));
  assert.equal(beam.hit.how, 'beam'); assert.ok(beam.hit.strength >= 1); assert.equal(beam.hit.overboard, true);
  assert.notEqual(beam.mode, 'helm', 'washed off the helm'); assert.ok(beam.hull > 0 && beam.sail > 0, 'and the boat is damaged');
  assert.ok(beam.peak.roll > bow.peak.roll + 0.3, 'knocked down: ' + beam.peak.roll + ' against ' + bow.peak.roll);
  assert.equal(beam.active, false); assert.equal(await T.ev(() => __tw.ocean.rogue.amp), 0);
  ok('the same wall taken beam-on: knocked down, damaged, washed overboard; the sea is left clean');

  // 3. a waterspout: first watched from 480 m as it forms, then one that runs over the boat (she is held still for it)
  const sp = await T.ev(() => { const tw = __tw, b = tw.boat, wx = tw.weather, S = wx.spouts, HAND = 9000000;
    tw.player.setMode('helm'); b.position.set(window.__spot[0], 0, window.__spot[1]); b.speed = 0; b.heading = 0; wx.force('squall', { instant: true }); tw.advance(10);
    const said = []; let last = tw.player.message, marks = 0, drawn = 0, steps = 0;
    const hand = () => S.list.find((s) => s.id >= HAND) || null;
    let still = true; const step = () => { if (still) b.speed = 0; tw.advance(0.1); steps++; if (tw.player.message && tw.player.message !== last) { last = tw.player.message; said.push(last); }
      if (tw.ocean.uniforms.uSpout.value.w > 0) marks++; if (S.drawn[0].group.visible) drawn++; };
    // forming, dead astern, standing still
    S.spawn({ x: b.position.x, z: b.position.z - 480, speed: 0 });
    const stages = []; let far = 1e9;
    for (let i = 0; i < 800; i++) { step(); const s = hand(); if (s) far = Math.min(far, Math.hypot(s.x - b.position.x, s.z - b.position.z)); if (s && i % 100 === 0) stages.push([+s.age.toFixed(0), +s.dark.toFixed(2), +s.streaks.toFixed(2), +s.ring.toFixed(2), +s.grow.toFixed(2)]); }
    const felt = { throws: S.throws, far: Math.round(far), roll: +Math.abs(b.group.rotation.z).toFixed(2) };
    // full grown, 170 m astern and coming up at 6 m/s
    S.clear(); tw.advance(0.5); tw.player.setMode('helm');
    const w0 = { ...tw.yard.wear(tw.yard.tier ?? 0) }, p0 = b.position.clone(), h0 = b.heading; let near = 1e9, moved = 0, turned = 0, maxRoll = 0, first = null;
    S.spawn({ x: b.position.x, z: b.position.z - 170 - 75 * 6, dir: 0, speed: 6, age: 75 });   // (x, z) is where it was born
    for (let i = 0; i < 600 && (i < 5 || hand()); i++) { const q = hand(); if (q && S.throws === 0 && Math.hypot(q.x - b.position.x, q.z - b.position.z) > 45) { b.position.x = q.x; p0.x = q.x; }   // held in its track until it has her
      step(); if (S.throws > 0 && !first) { first = { ...S.lastThrow }; still = false; } const s = hand(); if (s) near = Math.min(near, Math.hypot(s.x - b.position.x, s.z - b.position.z));
      moved = Math.max(moved, Math.hypot(b.position.x - p0.x, b.position.z - p0.z)); turned = Math.max(turned, Math.abs(b.heading - h0)); maxRoll = Math.max(maxRoll, Math.abs(b.group.rotation.z)); }
    S.clear(); tw.advance(6);
    const w1 = tw.yard.wear(tw.yard.tier ?? 0), u = tw.ocean.uniforms, others = S.list.length;
    return { said, stages, felt, throws: S.throws, last: first, mode: tw.player.mode, near: +near.toFixed(1), moved: +moved.toFixed(1), turned: +turned.toFixed(2), maxRoll: +maxRoll.toFixed(2), marks, drawn, steps,
      hull: +(w1.hull - w0.hull).toFixed(1), sail: +(w1.sail - w0.sail).toFixed(1), others, left: others ? null : [u.uSpout.value.w, S.drawn[0].group.visible], roll: +b.group.rotation.z.toFixed(2) }; });
  console.log('    spout  :', JSON.stringify(sp));
  const calls = sp.said.filter((s) => /spray|aterspout/.test(s));
  assert.deepEqual(calls.slice(0, 2), ['A ring of spray is forming astern.', 'Waterspout sighted. Keep clear of its track.']);
  assert.ok(sp.felt.throws === 0 && sp.felt.far > 300 && sp.felt.roll < 0.5, 'at 480 m it is seen and not felt');
  assert.ok(sp.stages.some((g) => g[1] > 0.5 && g[3] === 0) && sp.stages.some((g) => g[3] === 1 && g[4] > 0.9), 'it went through its stages');
  ok('a waterspout 480 m off: the ring of spray and the funnel are called out, the sea is marked, the boat is not touched');
  assert.ok(calls.includes('The waterspout caught her and threw her aside.'));
  assert.ok(sp.throws >= 1 && sp.throws <= 3, 'thrown, and let go');
  assert.ok(calls.indexOf('The waterspout caught her and threw her aside.') < sp.said.indexOf('Washed overboard. Swim back to the boat and press E to climb aboard.'), 'the spout is named, then the way back aboard'); assert.equal(sp.last.overboard, true); assert.notEqual(sp.mode, 'helm');
  assert.ok(sp.moved > 5 && sp.turned > 0.3 && sp.maxRoll > 0.5, 'carried, turned and laid over');
  assert.ok(sp.hull > 0 && sp.hull < 30, 'damaged, not wrecked'); assert.ok(sp.marks > 300 && sp.drawn > 300);
  if (sp.left) assert.deepEqual(sp.left, [0, false], 'gone, and the sea is left clean');
  assert.ok(Math.abs(sp.roll) < 0.6, 'she came back up');
  ok('a waterspout over the boat: she is carried round, thrown and laid over, her crew go over the side; she survives');

  // 4. the barometer
  const glass = await T.ev(() => { const tw = __tw, b = tw.boat, wx = tw.weather; tw.player.setMode('helm'); b.position.set(window.__spot[0], 0, window.__spot[1]);
    tw.yard.record.up.chart = 1; wx.force('storm', { instant: true }); tw.advance(6);
    const a = document.querySelector('.twy-glass')?.textContent;
    wx.spouts.spawn({ x: b.position.x + 900, z: b.position.z, speed: 0 }); tw.advance(4);
    const c = document.querySelector('.twy-glass')?.textContent;
    wx.spouts.clear(); wx.force('calm', { instant: true }); tw.advance(6);
    return { storm: a, spout: c, calm: document.querySelector('.twy-glass')?.textContent }; });
  console.log('    glass  :', JSON.stringify(glass));
  assert.equal(glass.storm, 'The glass is very low. Watch for a steep crest.'); assert.equal(glass.spout, 'The glass is dipping sharply. Watch the cloud base.');
  assert.match(glass.calm, /^The glass is (steady|falling|rising)/);
  ok('the barometer: a low glass in rogue-wave water, a sharp dip with a spout near, the plain forecast otherwise');

  assert.deepEqual(T.errors, []); ok('no console errors');
  console.log(`${n} checks passed`);
} finally { await T.close(); }
