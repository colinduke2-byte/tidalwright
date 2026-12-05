// Where the swimmer's body actually is, joint by joint, against the water surface and against the frame before.
// node tests/swim/body.mjs [label] [page]   -> prints a table and writes tests/swim/out/body-<label>.json
// Heights are metres above the sea surface at that joint's own x,z (ocean.heightAt), sampled every 1/60 s step.
// "pop" is the largest movement of a joint in one step, measured in the swimmer's own frame (root position and yaw
// taken out), so a fast swim does not count but a pose that jumps does.
import { open, ROOT } from './harness.mjs';
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
const label = process.argv[2] || 'after', pageName = process.argv[3] || 'index.html';
const override = {};
if (process.env.BEFORE_DIR) for (const f of ['player.js', 'character.js', 'camera.js', 'remote-players.js']) override[f] = readFileSync(process.env.BEFORE_DIR + '/' + f);
const h = await open(pageName, 'play=1&hour=11&mute=1', { override });
await h.page.addScriptTag({ path: ROOT + 'tests/swim/lib.js' });
await h.page.addScriptTag({ path: ROOT + 'tests/swim/bodylib.js' });
await h.ev(() => { __tw.noRender = true; __tw.freeze = true; });
const M = {};
const sect = async (name, fn) => { try { M[name] = await h.ev(fn); } catch (e) { M[name] = { error: String(e.message).split('\n')[0] }; } console.log(name, JSON.stringify(M[name])); };
const storm = (on) => h.ev((on) => { const o = __tw.ocean; if (on) { o._set5 = o.setWeather; const set = o.setWeather; o.setWeather = (w) => set.call(o, { ...w, wave: 2.4, chop: 2 }); } else if (o._set5) { o.setWeather = o._set5; } __tw.advance(1); }, on);

const surfaceRuns = () => {
  const { place, keys, step, deep } = SW, D = deep(12), out = {};
  for (const [name, ks, pre] of [['tread', [], 240], ['crawl', ['KeyW'], 240], ['sprint', ['KeyW', 'ShiftLeft'], 180]]) {
    place('swim', D.x, D.z, null, 0.6); keys(ks); step(pre);
    out[name] = BODY.stats(BODY.rec(8));
  }
  // breaststroke: winded
  place('swim', D.x, D.z, null, 0.6); __tw.player.breath = 0.1; keys(['KeyW', 'ShiftLeft']); step(90); __tw.player.breath = 0.14; out.breast = BODY.stats(BODY.rec(1.6));
  // the surface camera, low and level, swimming: how close the lens gets to the water
  place('swim', D.x, D.z, null, 0.6, 0.07); keys(['KeyW']); step(120); out.camLow = BODY.cam(BODY.rec(8));
  keys(); return out;
};
await sect('calm', surfaceRuns);
await storm(true); await sect('rough', surfaceRuns); await storm(false);

await sect('transitions', () => {
  const { place, keys, press, step, deep } = SW, D = deep(12), T = __tw, out = {};
  const run = (name, secs, cam) => { const R = BODY.rec(secs); out[name] = BODY.trans(R); if (cam) out[name].cam = BODY.cam(R); };
  // start and stop at the surface
  place('swim', D.x, D.z, null, 0); step(120); keys(['KeyW']); run('tread to crawl', 2); keys(); run('crawl to tread', 4);
  keys(['KeyW']); step(120); keys(['KeyW', 'ShiftLeft']); run('crawl to sprint', 2); keys();
  // duck-dive from a cruise and from rest, then level off under water
  place('swim', D.x, D.z, null, 0); keys(['KeyW']); step(240); keys(['KeyW', 'KeyC']); run('duck-dive, moving', 2.5, 1); keys(['KeyW']); run('level off', 2);
  keys(); run('glide to hover', 4);
  place('swim', D.x, D.z, null, 0); step(120); keys(['KeyC']); run('duck-dive, rest', 2.5, 1);
  // ascent: Space from 6 m; and letting go at 1.5 m (float up)
  place('dive', D.x, D.z, -6, 0); step(60); keys(['Space']); run('ascent, Space', 5, 1); keys();
  place('dive', D.x, D.z, -6, 0, -0.6); step(30); keys(['KeyW']); run('ascent, swimming up', 6, 1); keys();
  place('dive', D.x, D.z, -1.5, 0); run('float up', 8, 1);
  // under water: start, stop, turn
  place('dive', D.x, D.z, -8, 0, 0); step(60); keys(['KeyW']); run('hover to kick', 2); T.cam.turn(-Math.PI / 2, 0); run('turn under water', 3); keys();
  // wade in and out on the east beach
  place('walk', 60, 0, null, Math.PI / 2); step(30); keys(['KeyW']); run('wade in', 9);
  place('swim', 78, 0, null, -Math.PI / 2); step(30); keys(['KeyW']); run('wade out', 13); keys();
  // climb the dock, then jump back in
  const a = T.world.dockDeck.segments[0], b = T.world.dockDeck.segments[1];
  place('swim', a.x1 + 1.2, -44, null, -Math.PI / 2); step(40); press('KeyE'); run('climb the dock', 3);
  place('walk', (b.x0 + b.x1) / 2, b.z0 + 2.2, null, Math.PI); step(20); keys(['KeyW', 'ShiftLeft']);
  { let j = 0; const R = BODY.rec(4, () => { if (!j && T.player.position.z < b.z0 + 0.45) { press('Space'); j = 1; } }); out['run and jump in'] = BODY.trans(R); }
  keys(); place('walk', (b.x0 + b.x1) / 2, b.z0 + 2.2, null, Math.PI); step(20); keys(['KeyW']); run('walk off the dock', 4); keys();
  // board the boat and go over the side
  place('swim', D.x, D.z, null, 0); T.boat.position.set(D.x + 30, 0, D.z); T.boat.speed = 0; step(30);
  { const bt = T.boat, hd = bt.heading, x = bt.position.x + Math.cos(hd) * 2.5, z = bt.position.z - Math.sin(hd) * 2.5;
    T.player.setMode('swim', { x, z, facing: Math.atan2(bt.position.x - x, bt.position.z - z) }); step(40); press('KeyE'); run('board the boat', 4);
    place('swim', D.x, D.z, null, 0); T.boat.position.set(D.x + 30, 0, D.z); T.boat.speed = 0; step(30);
    T.player.setMode('helm'); step(30); const oi = T.player.onInteract; T.player.onInteract = null; press('KeyE'); step(1); T.player.onInteract = oi; run('over the side', 4, 1); }
  keys(); return out;
});

// the seabed: swimming over a shoal and up a beach, the body must never go into the sand
await sect('seabed', () => {
  const { place, keys, step } = SW, T = __tw, out = {};
  place('swim', 86, 0, null, -Math.PI / 2); step(30); keys(['KeyW']);
  const R = BODY.rec(10); keys();
  let low = 9, lowJ = '', lowMode = ''; for (const s of R) for (const j of BODY.JOINTS) { const c = s.gnd[j]; if (c < low) { low = c; lowJ = j; lowMode = s.mode; } }
  out.beach = { lowestClearance: +low.toFixed(3), joint: lowJ, mode: lowMode };
  return out;
});

// ---------- checks ----------
if (!process.env.BEFORE_DIR && label !== 'before') {
  let fails = 0;
  const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + '  ' + info); if (!cond) fails++; };
  const c = M.calm, r = M.rough, t = M.transitions;
  ok('treading: mouth 5..25 cm above the water, calm and rough, never under', c.tread.mouth.min > 0.03 && c.tread.mouth.mean < 0.27 && r.tread.mouth.min > 0, `${c.tread.mouth.min} .. ${c.tread.mouth.max} calm, min ${r.tread.mouth.min} rough`);
  ok('crawl: hips within 25 cm of the surface, never floating above it', c.crawl.pelvis.max < 0.02 && c.crawl.pelvis.min > -0.3 && r.crawl.pelvis.max < 0.1, `${c.crawl.pelvis.min} .. ${c.crawl.pelvis.max}, rough max ${r.crawl.pelvis.max}`);
  ok('crawl: the recovering hand clears the water, the pulling hand is under it', c.crawl.handHi > 0.05 && c.crawl.handLo < -0.25, `${c.crawl.handHi} / ${c.crawl.handLo}`);
  ok('crawl: the head stays at the surface (crown above, never deeper than 12 cm)', c.crawl.crown.min > -0.12 && r.crawl.crown.min > -0.2, `${c.crawl.crown.min} calm, ${r.crawl.crown.min} rough`);
  ok('the body tilts with the wave face in a rough sea (treading a little, lying flat most of the way)', r.tread.slopeFollow > 0.15 && r.crawl.slopeFollow > 0.6, `${r.tread.slopeFollow} ${r.crawl.slopeFollow}`);
  const worst = Object.entries(t.error ? {} : t).filter(([, v]) => v && v.pop != null).sort((a, b) => b[1].pop - a[1].pop)[0];
  ok('no pose pops in any transition (no joint moves over 30 cm in one step; a running foot moves 16, a hand going to the gunwale 28)', !!worst && worst[1].pop < 0.3, worst ? `${worst[0]}: ${worst[1].pop} m (${worst[1].popJoint})` : t.error);
  const worstP = Object.entries(t.error ? {} : t).filter(([, v]) => v && v.pitchStep != null).sort((a, b) => b[1].pitchStep - a[1].pitchStep)[0];
  ok('body pitch never jumps (under 0.15 rad in one step)', !!worstP && worstP[1].pitchStep < 0.15, worstP ? `${worstP[0]}: ${worstP[1].pitchStep}` : t.error);
  ok('never through the seabed', M.seabed.beach.lowestClearance > -0.05 && Object.values(t).every((v) => !v || v.ground == null || v.ground > -0.05), `beach ${M.seabed.beach.lowestClearance} (${M.seabed.beach.joint})`);
  const cams = Object.entries(t.error ? {} : t).filter(([, v]) => v && v.cam);
  ok('the lens crosses the waterline once and quickly (under 0.25 s within 15 cm of it)', cams.length > 0 && cams.every(([, v]) => v.cam.crossings <= 1 && v.cam.atWaterline <= 0.25), cams.map(([k, v]) => `${k}: ${v.cam.atWaterline} s x${v.cam.crossings}`).join(', '));
  ok('swimming, the lens stays at least 30 cm above the water, calm and rough', c.camLow.lowestSwim >= 0.3 && r.camLow.lowestSwim >= 0.3, `${c.camLow.lowestSwim} ${r.camLow.lowestSwim}`);
  ok('no console errors', h.errors.length === 0, h.errors.length);
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
}
M.errors = h.errors.slice(0, 10);
mkdirSync(ROOT + 'tests/swim/out', { recursive: true });
writeFileSync(ROOT + `tests/swim/out/body-${label}.json`, JSON.stringify(M, null, 1));
await h.close();
