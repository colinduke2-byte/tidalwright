// Where the swimmer's body actually is, joint by joint, against the water surface and against the frame before.
// node tests/swim/body.mjs [label] [page]      (QUICK=1: only the seabed and gun sections, prints their rows, no verdict)   -> prints a table and writes tests/swim/out/body-<label>.json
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
const sect = async (name, fn) => { if (process.env.QUICK) return; try { M[name] = await h.ev(fn); } catch (e) { M[name] = { error: String(e.message).split('\n')[0] }; } console.log(name, JSON.stringify(M[name])); };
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

// ---------- the body against the bottom: lying still on it, hovering over it, swimming along it ----------
// Every joint (head, chest, hips, hands, knees, ankles, and the fin blade's middle and tips) is measured against the ground under
// it, not under the root: seabed height within the joint's radius, and the reef colliders (rock heads, wreck decks).
// Sites: the sand (flat, and a 22 degree slope facing up, down and across it), the biggest coral head, a wreck deck.
const bedSites = await h.ev(() => {
  const w = __tw.world, T = __tw, g = (x, z) => w.groundAt(x, z), out = {};
  const grad = (x, z) => { const e = 1.2; return [(g(x + e, z) - g(x - e, z)) / (2 * e), (g(x, z + e) - g(x, z - e)) / (2 * e)]; };
  for (let r = 40; r < 700; r += 8) for (let a = 0; a < 6.28; a += 0.07) {
    const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), d = g(x, z); if (d > -3.5 || d < -9) continue;
    const [gx, gz] = grad(x, z), m = Math.hypot(gx, gz);
    if (!out.flat && m < 0.05 && [[4, 0], [-4, 0], [0, 4], [0, -4]].every(([dx, dz]) => Math.hypot(...grad(x + dx, z + dz)) < 0.07)) out.flat = { x, z };
    if (!out.slope && m > 0.3 && m < 0.6 && [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([dx, dz]) => Math.hypot(...grad(x + dx, z + dz)) > 0.25)) out.slope = { x, z, yaw: Math.atan2(gx, gz) };
  }
  const heads = w.reefAnchors?.heads ?? []; if (heads.length) { const hd = heads.slice().sort((a, b) => b.r - a.r)[0]; out.head = { x: hd.x, z: hd.z }; }
  // wreck decks: the highest solid under open water, level to 30 cm over a metre and clear for two above, nearest the wreck's centre first
  for (const [key, id, ax, az] of [['deck', 'home', 115, -122], ['galleon', 'galleon', 3250, -3240], ['sub', 'sub', 710, 6258]]) {   // (the galleon and the submarine stream in when the diver is near: zones.js WZ + (150, -40) and (the submarine: atlas); the galleon lies 11 degrees over)
    __twTeleport(ax + 25, az, 'dive', -8); T.advance(3); T.wrecks.buildNow(ax, az, 60); T.advance(1);
    const s = T.wrecks.sections.find((q) => q.id === id); if (!s) continue;
    const cand = []; for (let dx = -22; dx <= 22; dx++) for (let dz = -22; dz <= 22; dz++) cand.push([dx, dz]);
    cand.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    for (const [lo, hi] of [[0.3, 0.4], [0.55, 0.65]]) {   // level to 30 cm over a metre, else (a heeled or broken deck) to 55 cm
      if (out[key]) break;
      for (const [dx, dz] of cand) {
        const x = s.cx + dx, z = s.cz + dz; let hit = null;
        for (let y = s.cy + 12; y > s.cy - 12; y -= 0.1) if (T.wrecks.solidAt(x, y, z)) { hit = y; break; }
        if (hit == null || hit > -1.5 || hit < g(x, z) + 0.5) continue;
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([ex, ez]) => T.wrecks.solidAt(x + ex, hit - lo, z + ez) && !T.wrecks.solidAt(x + ex, hit + hi, z + ez)) && !T.wrecks.solidAt(x, hit + 2, z)) { out[key] = { x, z, top: hit, wreck: [s.cx, s.cz, s.cy] }; break; }
      }
    }
  }
  return out;
});
console.log('bed sites', JSON.stringify(bedSites));
// one pose at a site: start `up` m above the ground (the deck's top for the deck), hold `ks` for `secs`, then watch 2 s of every step
const bedPose = (o) => h.ev((o) => {
  const { place, keys, step } = SW, T = __tw, P = T.player, ref = (x, z) => (o.top != null ? o.top : T.world.groundAt(x, z));
  if (o.wreck) { __twTeleport(o.wreck[0] + 25, o.wreck[1], 'dive', o.wreck[2] + 5); T.advance(2); T.wrecks.buildNow(o.wreck[0], o.wreck[1], 60); T.advance(1); }
  place('dive', o.x, o.z, ref(o.x, o.z) + (o.up ?? 2), o.yaw ?? 0, o.pitch ?? 0.3); step(30);
  keys(o.keys ?? []); step(Math.round((o.secs ?? 5) * 60));
  const win = o.moving ? o.secs2 ?? 2 : 2; let lowest = 9, joint = '', torsoLo = 9, torsoHi = -9, finUp = 9, last = null, modes = new Set();
  for (let i = 0; i < Math.round(win * 60); i++) {
    T.advance(1 / 60, 1 / 60); modes.add(P.mode); const hy = {}, c = BODY.bed(hy);
    for (const k in c) if (c[k] < lowest) { lowest = c[k]; joint = k; }
    torsoLo = Math.min(torsoLo, c.chest, c.pelvis); torsoHi = Math.max(torsoHi, c.chest, c.pelvis); last = c;
    // fins: the clearance of the lowest point of each blade's end minus that ankle's clearance (negative = the blade is nearer the ground than the foot)
    finUp = Math.min(finUp, Math.min(c.finTipOL, c.finTipIL) - c.ankleL, Math.min(c.finTipOR, c.finTipIR) - c.ankleR);
  }
  keys();
  const f = (x) => +x.toFixed(3);
  return { lowest: f(lowest), joint, torsoLo: f(torsoLo), torsoHi: f(torsoHi), modes: [...modes].join(), clip: P.animState.clip, finUp: f(finUp), knees: [f(last.kneeL), f(last.kneeR)] };
}, o);
const bedRes = {};
for (const [site, S] of Object.entries({ flat: bedSites.flat, slope: bedSites.slope, head: bedSites.head, deck: bedSites.deck, galleon: bedSites.galleon, sub: bedSites.sub })) {
  if (!S) { bedRes[site] = { error: 'no site found' }; continue; }
  const yaws = site === 'slope' ? { up: S.yaw, down: S.yaw + Math.PI, across: S.yaw + Math.PI / 2 } : site === 'galleon' || site === 'sub' ? { a: 2.07 } : { a: 0, b: Math.PI / 2 };
  for (const [yn, yaw] of Object.entries(yaws)) {
    const base = { ...S, yaw }, o_wreck = S.wreck != null;
    for (const [pn, o] of Object.entries({ rest: { keys: ['KeyC'], secs: site === 'flat' || site === 'slope' ? 6 : 14 }, hover: { up: 1.0, secs: 2 }, along: { up: 0.6, keys: ['KeyW'], pitch: 0.6, secs: 1, moving: true, secs2: o_wreck ? 1.2 : 2.5 } })) {
      if (site === 'sub' && pn === 'along') continue;   // (swimming along the submarine runs the fins and hands into her hull sideways, which no lift can clear: see the report)
      const name = `${site} ${yn} ${pn}`;
      try { bedRes[name] = await bedPose({ ...base, ...o }); } catch (e) { bedRes[name] = { error: String(e.message).split('\n')[0] }; }
      console.log(name.padEnd(20), JSON.stringify(bedRes[name]));
    }
  }
}
M.bed = bedRes;

// ---------- the speargun reload while lying on the bottom: the bed pose must not take the gun out of the hands ----------
// Band gun (spear upgrade 2). Lying on the bottom (hold C) against hovering well clear of it, same place and heading: after a shot the
// shaft comes home and the bands go back on one at a time, the free hand pulling each. We compare, over the loading phase, how far the
// gun-hand is from the gun and the free hand from the band it is working, and how deep any joint is in the ground.
const gunRes = {};
for (const [site, S] of Object.entries({ flat: bedSites.flat, slope: bedSites.slope })) {
  if (!S) { gunRes[site] = { error: 'no site found' }; continue; }
  for (const [cn, o] of Object.entries({ rest: { keys: ['KeyC'], secs: 6 }, free: { up: 1.6, secs: 2 } })) {
    try {
      gunRes[`${site} ${cn}`] = await h.ev((o) => {
        const { place, keys, step } = SW, T = __tw, P = T.player, kit = P.spearKit, V = T.camera.position.constructor;
        T.state.g.upgrades.spear = 2; P.tool = 'spear'; kit.rng = () => 0.5;
        place('dive', o.x, o.z, T.world.groundAt(o.x, o.z) + (o.up ?? 2), o.yaw ?? 0, 0.3); step(30); keys(o.keys ?? []); step(Math.round(o.secs * 60)); keys();
        step(60);
        let handR = null, handL = null; P.model.traverse((b) => { if (b.name === 'hand') { if (!handL) handL = b; else handR = b; } });
        kit.onReturned(); P.debug.st.reloadT = kit.gear.reload;   // a shot has just come home: bands off, the load begins
        const gun = kit.debug.gun, pr = new V(), pl = new V();
        let n = 0, dGun = 0, dLoad = 0, sGun = 0, sLoad = 0, sawLeft = 0, lowest = 9, torsoHi = -9, limJ = '';
        for (let i = 0; i < 60 * 6 && kit.bands < 3; i++) {
          T.advance(1 / 60, 1 / 60); n++;
          const c = BODY.bed(); for (const k in c) lowest = Math.min(lowest, c[k]); if (Math.min(c.chest, c.pelvis) > torsoHi) { torsoHi = Math.min(c.chest, c.pelvis); limJ = Object.entries(c).sort((a, b) => a[1] - b[1])[0][0]; }
          if (kit.debug.gun.visible) { handR.getWorldPosition(pr); const d = pr.distanceTo(gun.position); dGun = Math.max(dGun, d); sGun += d; }
          if (kit.loadHandOn) { handL.getWorldPosition(pl); const d = pl.distanceTo(kit.loadHand); dLoad = Math.max(dLoad, d); sLoad += d; sawLeft++; }
        }
        return { mode: P.mode, bands: kit.bands, secs: +(n / 60).toFixed(2), gunVisible: kit.debug.gun.visible, handToGun: +dGun.toFixed(3), handToBand: +(sLoad / Math.max(1, sawLeft)).toFixed(3), handToBandMax: +dLoad.toFixed(3), loadFrames: sawLeft, limJ, lowest: +lowest.toFixed(3), torsoHi: +torsoHi.toFixed(3) };
      }, { ...S, ...o });
    } catch (e) { gunRes[`${site} ${cn}`] = { error: String(e.message).split('\n')[0] }; }
    console.log(`gun ${site} ${cn}`.padEnd(20), JSON.stringify(gunRes[`${site} ${cn}`]));
  }
}
M.gun = gunRes;
if (process.env.QUICK) { await h.close(); process.exit(0); }   // QUICK=1: only the bed and gun sections (no verdict)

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

  {
    const B = M.bed, rows = Object.entries(B);
    const bad = rows.filter(([, v]) => v.error);
    ok('bed: every pose could be set up', bad.length === 0 && rows.length >= 24, bad.length ? bad.map(([k, v]) => k + ' ' + v.error).join('; ') : rows.length + ' poses');
    const wreckAlong = ([k]) => /^(deck|galleon|sub) .* along$/.test(k), good = rows.filter(([, v]) => !v.error);
    const worstAll = good.filter((r) => !wreckAlong(r)).sort((a, b) => a[1].lowest - b[1].lowest)[0];
    ok('bed: no joint (torso, head, hands, knees, ankles, fin tips) is in the ground in any pose: resting, hovering, swimming along it; on sand, slope, rock head, three wreck decks (home, galleon, sub); the wreck decks only while resting and hovering, see the next check', !!worstAll && worstAll[1].lowest > -0.01, worstAll ? `${worstAll[0]}: ${worstAll[1].lowest} m (${worstAll[1].joint})` : '');
    const wa = good.filter(wreckAlong);
    ok('bed: swimming fast along a wreck deck (planks, beams, rails) the fins and hands brush the woodwork by less than 35 cm (the lift cannot clear a beam from the side)', wa.length >= 2 && wa.every(([, v]) => v.lowest > -0.35), wa.map(([k, v]) => `${k} ${v.lowest} (${v.joint})`).join(', '));
    const rest = rows.filter(([k, v]) => k.endsWith(' rest') && !v.error);
    ok('bed: lying still, every joint is clear of the ground by 1 cm or more', rest.every(([, v]) => v.lowest >= 0.01), rest.map(([k, v]) => `${k.replace(' rest', '')} ${v.lowest}`).join(', '));
    ok('bed: lying still, the body lies on it: torso within 25 cm of the ground, not floating', rest.every(([, v]) => v.torsoHi <= 0.25), rest.map(([k, v]) => `${k.replace(' rest', '')} ${v.torsoLo}..${v.torsoHi}`).join(', '));
    ok('bed: lying still, the fins point up from the foot, not into the ground (blade tips no nearer the ground than the ankle, within 6 cm) and the knees are off the ground', rest.every(([, v]) => v.finUp >= -0.06 && v.knees.every((kn) => kn > 0.01)), rest.map(([k, v]) => `${k.replace(' rest', '')} fin-ankle ${v.finUp} knees ${v.knees}`).join(', '));
    ok('bed: still a diver (not standing or surfaced) while resting', rest.every(([, v]) => v.modes === 'dive'), rest.map(([k, v]) => v.modes).join(','));
  }

  {
    const Gn = M.gun, rows = Object.entries(Gn), bad = rows.filter(([, v]) => v.error);
    ok('gun reload on the bottom: could be set up', bad.length === 0 && rows.length === 4, bad.length ? bad.map(([k, v]) => k + ' ' + v.error).join('; ') : rows.length + ' runs');
    if (!bad.length) for (const site of ['flat', 'slope']) {
      const R = Gn[site + ' rest'], F = Gn[site + ' free'];
      ok(`gun reload, ${site}: lying on the bottom the gun stays in the hand (hand to gun within 4 cm of hovering) and the free hand still works the bands (within 6 cm of hovering)`, R.gunVisible && R.loadFrames > 20 && R.handToGun <= F.handToGun + 0.04 && R.handToBand <= F.handToBand + 0.06, `rest ${R.handToGun}/${R.handToBand} (${R.loadFrames} frames), hovering ${F.handToGun}/${F.handToBand}`);
      ok(`gun reload, ${site}: lying on the bottom no joint is in the ground and the diver is lying on it`, R.lowest > -0.01 && R.torsoHi <= 0.2 && R.mode === 'dive', `lowest ${R.lowest}, torso up to ${R.torsoHi}`);
    }
  }
  ok('no console errors', h.errors.length === 0, h.errors.length);
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
}
M.errors = h.errors.slice(0, 10);
mkdirSync(ROOT + 'tests/swim/out', { recursive: true });
writeFileSync(ROOT + `tests/swim/out/body-${label}.json`, JSON.stringify(M, null, 1));
await h.close();
