// Agent T: numeric checks for the tide-gate cave, the hot springs, the crystals (saved), the crater lake line, the
// eruption night and warmCloudyAt, the tide clock, and a pillar collision. Prints one JSON line per check.
import { open } from '../zone/harness.mjs';
const T = await open('index-isle4.html', 'play=1');
await T.page.waitForTimeout(1500);
const out = await T.ev(async () => {
  const tw = __tw, I = tw.isle, E = I.ember, G = I.gull, st = tw.state, TD = await import('./tides.js'), EM = await import('./islands-extra/emberpeak.js');
  tw.freeze = true;
  const R = {};
  const setT = (Th) => { st.g.day = Math.floor(Th / 24) + 1; st.g.time = (Th - (st.g.day - 1) * 24) / 24 * 1200; };
  const findTide = (from, want) => { for (let h = from; h < from + 30; h += 0.05) { const y = TD.tideHeight(h); if (want === 'low' ? y < -0.5 : y > 0.5) return h; } return null; };
  const use = (id) => { const it = st.interactables.find((i) => i.id === id && (!i.enabled || i.enabled())); if (!it) return false; it.use(); return true; };
  const near = (id) => st.interactables.filter((i) => i.id === id);

  // ---- tides
  const tl = []; for (let h = 0; h < 48; h += 0.25) tl.push(TD.tideHeight(48 + h));
  let highs = 0; for (let i = 1; i < tl.length - 1; i++) if (tl[i] > tl[i - 1] && tl[i] >= tl[i + 1]) highs++;
  const ranges = []; for (let d = 1; d <= 9; d++) ranges.push(+TD.tideRange((d - 1) * 24 + 12).toFixed(2));
  R.tides = { highsIn48h: highs, minH: +Math.min(...tl).toFixed(2), maxH: +Math.max(...tl).toFixed(2), rangeByDay: ranges, hud: I.tides.el.textContent || I.tides.text(),
    biteNearLandAtTurn: +(() => { setT(findTide(50, 'low')); return I.tides.biteSpeed(G.C.mouthOut.x, G.C.mouthOut.z); })().toFixed(3), biteFarSea: +I.tides.biteSpeed(0, -9000).toFixed(3) };

  // ---- the tide-gate cave
  const C = G.C, mo = C.mouthOut, mi = C.mouthIn;
  const swimIn = async (Th) => {
    setT(Th);
    const yaw = Math.atan2(mi.x - mo.x, mi.z - mo.z);
    __twTeleport(mo.x + (mo.x - mi.x) * 0.25, mo.z + (mo.z - mi.z) * 0.25, 'swim', null, yaw);
    G.buildNow(); tw.advance(0.2);
    tw.keys.clear(); tw.keys.add('KeyW');
    let minToBeach = 1e9, t = 0;
    for (; t < 40; t += 0.2) {
      const p = tw.player.position; tw.cam.reset(Math.atan2(C.beach.x - p.x, C.beach.z - p.z));
      tw.advance(0.2);
      minToBeach = Math.min(minToBeach, Math.hypot(tw.player.position.x - C.beach.x, tw.player.position.z - C.beach.z));
      if (minToBeach < 3) break;
    }
    tw.keys.clear();
    return { tide: +TD.tideHeight(Th).toFixed(2), open: G.open, reachedBeach: minToBeach < 3, minToBeach: +minToBeach.toFixed(1), secs: +t.toFixed(1), mode: tw.player.mode, toast: I.ui.last && I.ui.last.title };
  };
  const lowT = findTide(30, 'low'), highT = findTide(30, 'high');
  const meter = () => { const r = tw.renderer; r.render(tw.scene, tw.camera); return { tris: r.info.render.triangles, calls: r.info.render.calls }; };
  R.caveLow = await swimIn(lowT);
  R.caveLow.render = meter();
  // now inside: let the tide rise -> trapped toast, air pocket, the way out is shut
  setT(highT); tw.advance(0.5);
  const p = tw.player.position;
  R.caveTrapped = { open: G.open, toast: I.ui.last && I.ui.last.title, airInChamber: G.airAt({ x: C.chamber.x, y: C.chamber.y + 1, z: C.chamber.z }), waitOffered: near('isx-gull-wait').some((i) => i.enabled()) };
  // try to swim out while shut
  tw.player.setMode('swim', { x: mi.x, z: mi.z }); const yawOut = Math.atan2(mo.x - mi.x, mo.z - mi.z); tw.keys.add('KeyW');
  let maxAlong = -1e9; for (let t = 0; t < 15; t += 0.2) { tw.cam.reset(yawOut); tw.advance(0.2); const q = tw.player.position; maxAlong = Math.max(maxAlong, (q.x - mi.x) * C.rx + (q.z - mi.z) * C.rz); }
  tw.keys.clear();
  R.caveShutSwimOut = { maxAlongMouth: +maxAlong.toFixed(1), mouthLength: +Math.hypot(mo.x - mi.x, mo.z - mi.z).toFixed(1), escaped: maxAlong > 15 };
  // wait it out on the beach
  tw.player.setMode('walk', { x: C.wait.x, z: C.wait.z }); tw.advance(0.2);
  const before = TD.tideHeight(TD.gameHours(st)); const waited = use('isx-gull-wait'); tw.advance(0.2);
  R.caveWait = { waited, tideBefore: +before.toFixed(2), tideAfter: +TD.tideHeight(TD.gameHours(st)).toFixed(2), open: G.open };
  // chest
  const money0 = st.g.money; tw.player.setMode('walk', { x: C.chest.x + 0.8, z: C.chest.z }); tw.advance(0.2);
  const chest = use('isx-gull-chest');
  R.caveChest = { opened: chest, coins: st.g.money - money0, moonstone: st.g.bag.some((b) => b.speciesId === 'loot-moonstone'), saved: !!st.g.found['isx:gull:chest'], again: near('isx-gull-chest').some((i) => i.enabled()) };
  R.caveHigh = await swimIn(highT);

  // ---- pillar collision (boat at 3 m/s straight at a pillar)
  { const A = G.plan.arches[0], q = A.p1, dir = { x: -A.tx, z: -A.tz };
    tw.player.setMode('helm'); tw.boat.position.set(q.x - dir.x * 30, 0, q.z - dir.z * 30); tw.boat.heading = Math.atan2(dir.x, dir.z);
    let minD = 1e9; for (let t = 0; t < 20; t += 0.1) { tw.boat.speed = Math.max(tw.boat.speed, 0) > 0 ? 3 : tw.boat.speed; tw.advance(0.1); minD = Math.min(minD, Math.hypot(tw.boat.position.x - q.x, tw.boat.position.z - q.z)); }
    R.pillar = { closestToPillarCentre: +minD.toFixed(1), pillarRadius: A.pr, stopped: minD > A.pr - 1 }; }

  // ---- hot spring
  { const P = E.plan.pools[0]; __twTeleport(P.x + 3.5, P.z, 'walk', null, 0); tw.advance(0.5);
    tw.danger.health = 0.4; const h0 = tw.danger.health; const used = use('isx-spring-0'); tw.advance(6);
    R.spring = { used, soaking: E.soaking, health0: h0, healthAfter6s: +tw.danger.health.toFixed(2), playerY: +tw.player.position.y.toFixed(2), poolY: +P.y.toFixed(2), dist: +Math.hypot(tw.player.position.x - P.x, tw.player.position.z - P.z).toFixed(2), toast: I.ui.last && I.ui.last.title };
    // walk out: soaking ends
    __twTeleport(P.x + 9, P.z, 'walk', null, 0); tw.advance(0.3); R.spring.soakingAfterLeaving = E.soaking; }

  // ---- crystals (picked, saved, regrow)
  { st.g.bag.length = 0; const S0 = E.picks.find((k) => k.kind === 'sulphurcrystal'), O0 = E.picks.find((k) => k.kind === 'snowobsidian');
    const take = (k) => { __twTeleport(k.x + 1, k.z, 'walk', null, 0); tw.advance(0.3); const it = st.nearestInteractable(tw.player.position.x, tw.player.position.z); const ok = !!it && it.id === 'isx-pick'; if (ok) it.use(); return { label: it && (typeof it.label === 'function' ? it.label() : it.label), ok }; };
    const day0 = st.g.day;
    const a = take(S0), b = take(O0);
    st.save(); st.load(); tw.advance(0.2);
    const saved = { sulphur: st.g.found['isx:ember:' + S0.id.split(':').pop()] ?? st.g.found[S0.id], obsidian: st.g.found[O0.id] };
    const afterLoad = { sulphurAvail: E.available(S0), obsidianAvail: E.available(O0) };
    st.g.day = day0 + 5; const regrow = { sulphurAvail: E.available(S0), obsidianAvail: E.available(O0) };
    R.crystals = { sulphur: a, obsidian: b, bag: st.g.bag.map((x) => x.speciesId), saved, afterLoad, after5days: regrow, meshes: E.picks.filter((k) => k.mesh).length }; st.g.day = day0; }

  // ---- crater lake hand line
  { const ang = 0.7, x = EM.LAKE ? 0 : 0; const L = EM.LAKE, ex = E.plan.trail.pts.at(-1);
    __twTeleport(ex[0], ex[1], 'walk', null, 0); tw.advance(0.3);
    const lab0 = (() => { const it = st.nearestInteractable(tw.player.position.x, tw.player.position.z); return it && it.label; })();
    let caught = null; const n0 = tw.log.entries.length; st.g.bag.length = 0;
    for (let k = 0; k < 4 && !caught; k++) {
      use('isx-lake'); for (let t = 0; t < 20 && E.lake.state !== 'bite'; t += 0.2) tw.advance(0.2);
      if (E.lake.state === 'bite') { use('isx-lake'); caught = tw.log.entries.at(-1); }
    }
    R.lake = { label: lab0, caught: caught && { id: caught.speciesId, name: caught.name, cm: Math.round(caught.length * 100), kg: +caught.weight.toFixed(3) }, newEntries: tw.log.entries.length - n0 }; }

  // ---- eruption night
  { let d = 3; while (!EM.eruptsOn(d) && d < 400) d++;
    const days = []; for (let k = 1; k <= 120; k++) if (EM.eruptsOn(k)) days.push(k);
    st.g.day = d; st.g.time = 22 / 24 * 1200;
    tw.player.setMode('helm'); tw.boat.position.set(EM.EMBER_POS ? 0 : E.plan.trail.pts[0][0] + 2500, 0, E.plan.trail.pts[0][1]); tw.advance(1);
    const vis = tw.scene.getObjectByName('isx-eruption').visible; R.eruptionRender = meter();
    const ex = E.plan.trail.pts.at(-1);
    const w = { atIsland: +EM.warmCloudyAt(ex[0] + 300, ex[1]).toFixed(2), at1km: +EM.warmCloudyAt(ex[0] + 1100, ex[1]).toFixed(2), at3km: +EM.warmCloudyAt(ex[0] + 3000, ex[1]).toFixed(2) };
    const next = EM.warmCloudyAtTime(ex[0] + 300, ex[1], d + 1, 12), gone = EM.warmCloudyAtTime(ex[0] + 300, ex[1], d + 1, 21.5), before = EM.warmCloudyAtTime(ex[0] + 300, ex[1], d, 12);
    R.eruption = { firstDay: d, nightsIn120Days: days.length, days: days.slice(0, 12), k: +E.k.toFixed(2), fxVisible: vis, toast: I.ui.last && I.ui.last.title, warm: w, nextNoon: +next.toFixed(2), nextNight: +gone.toFixed(2), dayBefore: +before.toFixed(2),
      bgR: +tw.scene.background.r.toFixed(3), bgG: +tw.scene.background.g.toFixed(3), bgB: +tw.scene.background.b.toFixed(3) };
    st.g.day = d + 1; st.g.time = 10 / 24 * 1200; tw.advance(0.5);
    const glass = E.picks.filter((k) => k.fresh != null).map((k) => E.available(k));
    R.eruption.freshGlassNextMorning = glass; R.eruption.kNextMorning = E.k; }
  return R;
});
for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v));
console.log('errors', T.errors.length, T.errors.slice(0, 5));
await T.close();
