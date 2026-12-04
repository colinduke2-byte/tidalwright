// Events: effects on bites and spawns, the co-op snapshot size. node tests/events/numbers.mjs
import { open } from '../zone/harness.mjs';
const T = await open('index-events.html', 'play=1');
try {
  await T.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
  await T.ev(() => new Promise((r) => { const w = () => (window.__tw.fishing ? r() : setTimeout(w, 100)); w(); }));
  const r = await T.ev(async () => {
    const tw = window.__tw, E = tw.events, F = await import('./fishing.js'), R = await import('./rarity.js'), M = await import('./events.js');
    const out = {};
    const tbl = (kind, lure, water, x, z, o = {}) => F.biteTable(kind, lure, water, { x, z, hour: tw.state.hour(), ...o }, { ids: [], w: [], W: 0, mean: Infinity });
    const share = (t, g) => { let s = 0; t.ids.forEach((id, i) => { if (M.GROUPS[g].test(id)) s += t.w[i]; }); return s / t.W; };
    const at = (x, z) => { tw.__twTeleport ? 0 : 0; tw.boat.position.set(x, 0, z); tw.player.setMode('helm'); tw.advance(0.5); };
    const wait = (x, z) => F.BITE_HOOKS.speed ? F.BITE_HOOKS.speed(x, z) : 1;
    tw.state.g.time = 8 / 24 * 1200;
    // a tuna run at the Seam: share of tuna in the troll table and the bite wait, before and during
    const S = M.SPOTS.find((s) => s.id === 'the-seam');
    at(S.x + 300, S.z + 300);
    E.force(null); tw.advance(0.5);
    const off = tbl('open', 'plug', 60, S.x + 300, S.z + 300, { trolling: true, speed: 3 });
    E.force('tunarun', { spot: 'the-seam', x: S.x + 300, z: S.z + 300 }); tw.advance(0.5);
    const on = tbl('open', 'plug', 60, S.x + 300, S.z + 300, { trolling: true, speed: 3 });
    out.tunarun = { tunaShareOff: +share(off, 'tuna').toFixed(3), tunaShareOn: +share(on, 'tuna').toFixed(3), meanOff: +off.mean.toFixed(1), meanOn: +on.mean.toFixed(1),
      waitMulOn: +wait(S.x + 300, S.z + 300).toFixed(2), waitMul2kmAway: +wait(S.x + 2300, S.z + 300).toFixed(2), status: E.status().active };
    // spawn weights (rarity.spawnWeight with the events hook): an uncommon and a common tuna, inside the run and 3 km off
    const ctx = (x, z) => ({ zone: 'open', depth: 60, hour: 8, weather: 'calm', storm: 0, fog: 0, moon: 0, x, z, place: null, baitBall: null });
    const sp = (id) => ({ id, rarity: 'uncommon', zones: ['open'] });
    out.spawn = { yellowfinUncommonIn: +R.spawnWeight(sp('yellowfin'), ctx(S.x + 300, S.z + 300)).toFixed(3), yellowfinUncommonOut: +R.spawnWeight(sp('yellowfin'), ctx(S.x + 3300, S.z)).toFixed(3),
      reefFishIn: +R.spawnWeight(sp('bluetang'), ctx(S.x + 300, S.z + 300)).toFixed(3) };
    // bait balls: schools.js chance multiplier inside a sardine run
    E.force('sardinerun', { spot: 'the-seam', x: S.x, z: S.z }); tw.advance(0.5);
    const gs = (tw.state.g.day - 1) * 1200 + tw.state.g.time;
    const SC = await import('./schools.js');
    out.balls = { inRun: SC.BALL_HOOKS.p ? +SC.BALL_HOOKS.p(S.x, S.z, gs).toFixed(2) : null, away: SC.BALL_HOOKS.p ? +SC.BALL_HOOKS.p(S.x + 5000, S.z, gs).toFixed(2) : null };
    // red tide: everything slows
    const V = M.SPOTS.find((s) => s.id === 'vent-reef');
    E.force(null); tw.advance(0.3);
    const rOff = tbl('reef', 'bait', 18, V.x, V.z), wOff = wait(V.x, V.z);
    E.force('redtide', { spot: 'vent-reef' }); tw.advance(0.5);
    const rOn = tbl('reef', 'bait', 18, V.x, V.z), wOn = wait(V.x, V.z);
    out.redtide = { meanOff: +rOff.mean.toFixed(1), meanOn: +rOn.mean.toFixed(1), waitOff: +wOff.toFixed(2), waitOn: +wOn.toFixed(2) };
    // squid night: squid bites on a jig at the boat at night, lantern lit
    E.force(null); tw.state.g.time = 22 / 24 * 1200; tw.advance(0.5);
    const P = M.SPOTS.find((s) => s.id === 'palm-pass');
    at(P.x, P.z);
    const sqOff = tbl('reef', 'jig', 18, P.x, P.z);
    E.force('squidnight', { spot: 'palm-pass' }); tw.advance(1);
    const sqOn = tbl('reef', 'jig', 18, P.x, P.z);
    out.squid = { squidShareOff: +share(sqOff, 'squid').toFixed(3), squidShareOn: +share(sqOn, 'squid').toFixed(3), lamp: +tw.sky.lamp.toFixed(2), squidLight: E.status().squidLight, glow: E.status().draws };
    // spawning aggregation: groupers at night, full moon
    E.force('spawning', { spot: 'gannet-ledge' }); tw.advance(0.5);
    const G = M.SPOTS.find((s) => s.id === 'gannet-ledge');
    const gr = tbl('reef', 'bait', 30, G.x, G.z);
    out.spawning = { grouperShare: +share(gr, 'grouper').toFixed(3) };
    E.force(null); tw.advance(0.3);
    out.spawning.grouperShareOff = +share(tbl('reef', 'bait', 30, G.x, G.z), 'grouper').toFixed(3);
    // a spot: quality over a day and the bite multiplier at it when on vs off
    const q = []; for (let h = 0; h < 24; h += 3) q.push(`${h}:${M.qualityWord(M.spotQuality(G, h))}`);
    out.spot = { gannetDay1: q.join(' '), bestText: M.bestText(G) };
    // co-op snapshot size
    E.force('tunarun', { spot: 'the-seam' }); E.forceSky('eclipse'); tw.advance(0.2);
    const snap = JSON.stringify(E.snapshot()); out.snapshot = { json: snap, bytes: snap.length };
    E.force(null); E.forceSky(null); const s0 = JSON.stringify(E.snapshot()); out.snapshotPlain = { json: s0, bytes: s0.length };
    // the Gullhaven contest: a catch in Gullhaven waters is entered; at sundown it beats the rival and pays a prize
    tw.state.g.day = 30; tw.state.g.time = 9 / 24 * 1200; at(-1600, -2600);
    E.force('contest'); tw.advance(0.5);
    const money0 = tw.state.g.money;
    tw.state.addCatch({ speciesId: 'amberjack', name: 'Amberjack', length: 1.6, weight: 38.4, method: 'rod' }, { nearBoat: true }); tw.advance(0.3);
    const during = E.contest();
    tw.state.g.time = 20.2 / 24 * 1200; tw.advance(0.6);
    out.contest = { entered: during.best, rival: during.rival, prize: tw.state.g.money - money0, result: tw.state.g.found['contest:30'] };
    E.force(null);
    out.rumours = E.rumours(4).map((r) => r.text);
    out.upcoming = E.upcoming(7).map((e) => `${e.kind} ${e.when ?? e.start.toFixed(1)}`);
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  console.log(T.errors.length ? 'ERRORS\n' + T.errors.join('\n') : 'no console errors');
} finally { await T.close(); }
