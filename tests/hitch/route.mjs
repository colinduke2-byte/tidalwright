// Long frames on the routes a player really travels (rec.mjs over page.mjs; node only, processor time).
//   node --expose-gc --import ./tests/zone/on-index.mjs tests/hitch/route.mjs <route> [--top=30] [--step=2] [--json=file]
import { writeFileSync } from 'fs';
import { openPage } from './page.mjs';
import { recorder, watchSteps } from './rec.mjs';
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const name = args[0] || 'gull', STEP = +arg('step', 2), MS = 1000 / 120;
const page = await openPage({ query: `play=1&hour=${arg('hour', 11)}&prewarm=1` }), { tw } = page;
for (let i = 0; i < 400 && !globalThis.__prewarm; i++) await page.settle(5);
await page.settle(20);
const HB = await import('../../oneworld.js'), W = tw.world;
if (args.some((a) => a.startsWith('--steps'))) watchSteps(+arg('steps', 4));
const R = await recorder(page, { profile: !args.includes('--noprofile') });
const wait = async (n) => { for (let i = 0; i < n; i++) await R.frame(MS); };
const at = (x, z, h = 0) => { tw.boat.position.set(x, 0, z); tw.boat.heading = h; tw.boat.speed = 6; if (tw.player.mode !== 'helm') tw.player.setMode('helm'); try { tw.boat.restoreRig({ reef: 0, anchor: 0 }); } catch { /* none */ } try { tw.docking.castOff?.(); } catch { /* free */ } };
const sail = async (leg, pts, step = STEP) => { R.leg(leg); let { x, z } = tw.boat.position; for (const p of pts) { const [tx, tz] = Array.isArray(p) ? p : [p.x, p.z]; for (;;) { const dx = tx - x, dz = tz - z, L = Math.hypot(dx, dz); if (L < step) break; x += dx / L * step; z += dz / L * step; tw.boat.position.x = x; tw.boat.position.z = z; tw.boat.heading = Math.atan2(dx, dz); tw.boat.speed = 6; await R.frame(MS); } } };
const ashore = async (leg, x, z, n = 60) => { R.leg(leg); globalThis.__twTeleport(x, z, 'walk', null, 0, 0.1); await wait(n); };
const walk = async (leg, pts, step = 0.12) => { R.leg(leg); const P = tw.player.position; for (const p of pts) { const [tx, tz] = Array.isArray(p) ? p : [p.x, p.z]; for (;;) { const dx = tx - P.x, dz = tz - P.z, L = Math.hypot(dx, dz); if (L < step * 2) break; P.x += dx / L * step; P.z += dz / L * step; P.y = W.walkHeight(P.x, P.z); await R.frame(MS); } } };
const dive = async (leg, x, z, y, n = 200) => { R.leg(leg); globalThis.__twTeleport(x, z, 'dive', y, 0.8); for (let i = 0; i < n; i++) { const P = tw.player.position; P.x += 0.03; await R.frame(MS); } };
const jump = async (x, z) => { R.leg('(jump)'); at(x, z); await wait(150); };
const H = HB.HARBOURS;
const ROUTES = {
  home: async () => { await sail('harbour', [[tw.boat.position.x, -100], [60, -220]], 0.5); await dive('reef', 60, -84, -5); await ashore('ashore', 0, 0, 100); },
  gull: async () => { await jump(-300, -1000); await sail('approach', [[-1000, -2400], H.gullhaven]); const L = tw.town.layout || tw.town.computeLayout(), s = L.spots; await wait(120); await ashore('quay', s.quayRoot.x, s.quayRoot.z, 120); await walk('street', [s.head, s.tavern], 0.2); R.leg('dusk'); tw.state.g.time = 19.4 / 24 * 1200; await wait(120); },
  palm: async () => { await jump(300, -500); await sail('approach', [[1500, -1000], [1830, -1160]]); await wait(60); await dive('reef', 1840, -1156, -6); },
  ember: async () => { await jump(-300, 300); await sail('approach', [[-1800, 900], [-2330, 1150]]); await wait(100); await ashore('ashore', -2400, 1215, 150); },
  still: async () => { await jump(-2300, -2000); await sail('approach', [H.stillwater]); await wait(60); await dive('kelp', -4080, -2300, -7); },
  cays: async () => { await jump(1900, 200); await sail('approach', [H.cays]); await wait(60); await dive('bommie', 4338, -182, -6); },
  tangle: async () => { await jump(800, 1500); await sail('approach', [H.tangle]); await wait(150); },
  whale: async () => { await jump(400, 2600); await sail('approach', [H.whalebone]); await wait(150); },
  coral: async () => { await jump(3600, 200); await sail('crossing', [[6500, 200]], 4); const C = tw.regionLoader.of('coral'); for (let i = 0; i < 200 && C.status !== 'ready'; i++) { await page.settle(10); await R.frame(MS); }
    const G = HB.FAR_ISLANDS.find((I) => I.id === 'coral-ringwater'), gx = G.x + Math.sin(G.gate) * (G.rim + 500), gz = G.z + Math.cos(G.gate) * (G.rim + 500);
    await sail('approach', [[gx, gz], [G.x + Math.sin(G.gate) * (G.rim - 600), G.z + Math.cos(G.gate) * (G.rim - 600)]], 4); const V = C.sys?.parts?.village; if (V?.plan) { const j = V.plan.jetty.end; await sail('lagoon', [[j.x + 12, j.z]], 3); await wait(60); await ashore('village', j.x, j.z, 500); } await dive('reef', gx, gz, -8); },
  north: async () => { await jump(-1200, -4700); await sail('crossing', [[-1000, -7000]], 4); const C = tw.regionLoader.of('north'); for (let i = 0; i < 200 && C.status !== 'ready'; i++) { await page.settle(10); await R.frame(MS); }
    const { FJORD } = await import('../../regions/north/layout.js'); const p = (s) => FJORD.at(s, 0); await sail('approach', [p(-1500), p(0)], 4); await sail('fjord', [FJORD.harbour], 3); await wait(100); const { ravenhithe } = await import('../../regions/north/town.js'), T = ravenhithe(); await ashore('town', T.centre.x, T.centre.z, 600); at(p(2500).x, p(2500).z); await sail('ice', [p(FJORD.iceFront.s - 350)], 4); },
  // four jumps, as fast travel makes them: the first frame at each place
  jumps: async () => { await wait(60); await jump(H.gullhaven.x, H.gullhaven.z); await wait(60); await jump(-1200, -4700); await wait(60); await jump(6000, 200); await wait(60); await jump(60, -400); await wait(60); },
  // the three long sails, home to the town, the town to the north, home to the coral islands: all the way under way, no jump
  sailgull: async () => { await sail('leave', [[60, -400]], 1); await sail('open', [[-1000, -2400]], 3); await sail('arrive', [H.gullhaven], 1.5); await wait(150); },
  sailnorth: async () => { await jump(H.gullhaven.x, H.gullhaven.z); await wait(200); const { FJORD } = await import('../../regions/north/layout.js'), p = (s) => FJORD.at(s, 0); await sail('leave', [[-1400, -4700]], 2); await sail('open', [[-1000, -7000]], 4); const C = tw.regionLoader.of('north'); R.leg('coming in'); for (let i = 0; i < 300 && C.status !== 'ready'; i++) { await page.settle(10); await R.frame(MS); } await sail('approach', [p(-1500), p(0)], 3); await sail('fjord', [FJORD.harbour], 2); await wait(200); },
  sailcoral: async () => { await sail('leave', [[60, -400]], 1); await sail('open', [[3600, 200], [6500, 200]], 4); const C = tw.regionLoader.of('coral'); R.leg('coming in'); for (let i = 0; i < 300 && C.status !== 'ready'; i++) { await page.settle(10); await R.frame(MS); }
    const G = HB.FAR_ISLANDS.find((I) => I.id === 'coral-ringwater'), gx = G.x + Math.sin(G.gate) * (G.rim + 500), gz = G.z + Math.cos(G.gate) * (G.rim + 500); await sail('approach', [[gx, gz], [G.x + Math.sin(G.gate) * (G.rim - 600), G.z + Math.cos(G.gate) * (G.rim - 600)]], 3); await wait(200); },
  sker: async () => { await jump(H.skerries.x + 3000, H.skerries.z + 3000); await sail('approach', [H.skerries], 3); await wait(150); },
  cabin: async () => { await wait(100); const n = (await import('../../shipyard.js')).TIERS.length; tw.state.g.money = 1e8; for (const i of [0, 1, 3, 6, 9, 13]) { if (i >= n) continue; tw.yard.preview({ tier: i, up: {}, look: {} }); R.leg('settle'); await wait(40); tw.player.setMode('helm'); tw.crew.standAt(0, 0); await wait(30); R.leg('below ' + i); tw.cabins.goBelow(); await wait(260); if (!tw.cabins.below) console.log('not below', i); R.leg('up ' + i); tw.cabins.goUp(); await wait(200); } },
  // the slip as a player uses it: the panel, a press (two for a dear boat), her parts built beside the old boat, put on in one frame, and the frames after
  slip: async () => { const Y = tw.yard; tw.state.g.money = 1e8; R.leg('settle'); await wait(150); const T = (await import('../../shipyard.js')).TIERS, h = tw.boat.position.clone(); const hold = async (n) => { for (let i = 0; i < n; i++) { tw.boat.position.copy(h); tw.boat.speed = 0; await R.frame(MS); } };
    Y.open(); await hold(20); for (let i = 1; i < T.length; i++) { R.leg('build ' + T[i].id); if (T[i].price >= 500) Y.debug.press('tier', { i }); if (!Y.debug.held) Y.debug.press('tier', { i }); let n = 0; while (Y.debug.held && n++ < 300) await hold(1); R.leg('sailed ' + T[i].id); if (Y.record.tier !== i) console.log('not changed', T[i].id); await hold(30); } },
  // on foot through both towns at a run, into every room (4.8 m/s)
  rooms: async () => { await jump(-1000, -2400); const L = tw.town.layout || tw.town.computeLayout(), s = L.spots; at(s.quayEnd.x + 20, s.quayEnd.z); globalThis.__twTeleport(s.quayRoot.x, s.quayRoot.z, 'walk', null, 0, 0.1); R.leg('building'); for (let i = 0; i < 4000 && !(tw.town.built ?? tw.town.parts); i++) await R.frame(MS); await wait(200);
    for (const r of [...tw.town.parts.rooms.rooms]) { const d = r.doorAt, i = { x: d.x + (r.f.x - d.x) * 0.5, z: d.z + (r.f.z - d.z) * 0.5 }, o = { x: d.x + (d.x - r.f.x) * 6, z: d.z + (d.z - r.f.z) * 6 }, P = tw.player.position; P.x = o.x; P.z = o.z; P.y = W.walkHeight(o.x, o.z); R.leg('to ' + r.key); await wait(2); await walk('to ' + r.key, [d, i], 0.04); R.leg('in ' + r.key); await wait(60); } },
  boats: async () => { const Y = tw.yard; tw.state.g.money = 1e8; R.leg('settle'); await wait(100); const n = (await import("../../shipyard.js")).TIERS.length; for (let i = 1; i < n; i++) { R.leg('boat ' + i); Y.preview({ tier: i, up: {}, look: {} }); await wait(25); } },
};
await wait(30);
await ROUTES[name]();
console.log(await R.report({ top: +arg('top', 30), tree: +arg('tree', 0) }));
const F = arg('json', ''); if (F) writeFileSync(F, JSON.stringify(R.rows.map((r) => ({ leg: r.leg, d: +r.d.toFixed(2), over: +r.over.toFixed(2), led: r.led, path: r.path }))));
{ const { GROUND_WAYS: G } = await import('../../ground-ways.js'); console.log('ways map: longest step', G.stats.maxStepMs.toFixed(1), 'ms of', G.stats.ms.toFixed(0), 'ms,', G.stats.bakes, 'maps', G.live ? `${G.live.M.nx} x ${G.live.M.nz}` : ''); }
console.log('heap', (globalThis.gc?.(), process.memoryUsage().heapUsed / 1048576).toFixed(0), 'MB; ', JSON.stringify(tw.renderer.info.memory), 'programs', tw.renderer.info.programs.length);
process.exit(0);
