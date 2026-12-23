// Deck test: walking on deck in boat space while she sails and turns, the rod from the deck, the on-foot hand-over to walk/swim.
import { launch, run, press, hold, lift, sample, max, f, H } from './lib.mjs';
const L = await launch();
const A = await L.open('fnet=host&peer=A&name=Ana&lag=150&jit=40&seed=11', 'A');
const B = await L.open('fnet=guest&peer=B&name=Ben&pal=coral&lag=150&jit=40&seed=22', 'B');
const log = (...a) => console.log(...a);
let fails = 0; const ok = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };
await A.evaluate(() => { const tw = window.__tw, w = tw.ocean.wind; tw.boat.position.set(-60, 0, -260); tw.boat.heading = w.dir + Math.PI / 2; });
await run([A, B], 8);
// guest walks: forward to the cabin, port to the rail, forward along the side deck to the bow, while the host turns
const path = []; let stepMax = 0, yErr = 0, prev = null;
const rec = async () => { const l = await B.evaluate(() => { const tw = window.__tw, m = tw.crew.debug.my, l = tw.local(); return [m.lx, m.lz, l[0], l[1], l[2], tw.crew.deckY(m.lz), tw.player.facing - tw.boat.heading]; });
  if (prev) stepMax = Math.max(stepMax, Math.hypot(l[2] - prev[2], l[4] - prev[4])); prev = l;
  yErr = Math.max(yErr, Math.abs(l[3] - l[5]), Math.abs(l[2] - l[0]), Math.abs(l[4] - l[1])); return l; };
const walk = async (s, keys, tag) => { for (const k of keys) await hold(B, k); for (let i = 0; i < Math.round(s / H); i++) { await run([A, B], H); await rec(); } for (const k of keys) await lift(B, k);
  const l = await rec(); path.push(`${tag}: (${f(l[0], 2)}, ${f(l[1], 2)})`); };
await hold(A, 'KeyA');
await walk(1.5, ['KeyW'], 'W 1.5 s'); await walk(1.5, ['KeyA'], 'A 1.5 s'); await walk(3, ['KeyW'], 'W 3 s'); await walk(1.5, ['KeyD'], 'D 1.5 s'); await walk(2, ['KeyW'], 'W 2 s'); await walk(1, [], 'stand 1 s');
await lift(A, 'KeyA');
const a = await sample(A);
log('walk on deck (boat space x port, z bow), host turning at speed', f(a.spd, 2), 'm/s:', path.join(' -> '));
log(`  largest step in boat space ${f(stepMax * 100, 2)} cm per frame (walk speed 1.7 m/s = ${f(170 / 30, 2)} cm) | feet off the deck point by at most ${yErr.toExponential(2)} m`);
const l0 = await rec(); await hold(A, 'KeyD'); await run([A, B], 6); await lift(A, 'KeyD'); const l1 = await rec();
log(`  standing still for 6 s while she turns the other way: moved ${Math.hypot(l1[2] - l0[2], l1[3] - l0[3], l1[4] - l0[4]).toExponential(2)} m in boat space; facing relative to the boat changed ${f(l1[6] - l0[6], 5)} rad`);
log('  host sees Ben at', JSON.stringify(await A.evaluate(() => { const e = window.__tw.crew.debug.rigs.get('B'); return { seat: e.seat, x: +e.x.toFixed(2), z: +e.z.toFixed(2) }; })));

// rod from the deck: only when she is slow. Stop her (host leaves the helm and lets the anchor go: with someone aboard
// and nobody steering she now sails on, agent HC), then cast.
await press(A, 'KeyE'); await run([A, B], 0.3); await A.evaluate(() => window.__tw.boat.toggleAnchor()); await run([A, B], 10);
let b = await sample(B);
log('rod from the deck: boat speed on the guest', f(b.spd, 2), '| mode', b.mode);
await B.evaluate(() => { window.__tw.player.tool = 'rod'; });
await run([A, B], 0.5);
const box = await B.locator('canvas').first().boundingBox();
await B.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.3);
await B.mouse.down(); await run([A, B], 0.9);
const st1 = await B.evaluate(() => window.__tw.fishing.state);
await B.mouse.up(); await run([A, B], 2.5);
const st2 = await B.evaluate(() => ({ state: window.__tw.fishing.state, active: window.__tw.fishing.active }));
const loc = await B.evaluate(() => window.__tw.local());
await run([A, B], 4);
const loc2 = await B.evaluate(() => window.__tw.local());
log(`  hold the mouse: fishing state "${st1}" -> release: ${JSON.stringify(st2)} | angler still at the same deck point: moved ${Math.hypot(loc2[0] - loc[0], loc2[2] - loc[2]).toExponential(2)} m`);
ok('the rod is swung back and the line goes out, from the same place on deck', st1 === 'charge' && st2.active && Math.hypot(loc2[0] - loc[0], loc2[2] - loc[2]) < 0.05);
await B.evaluate(() => window.__tw.pressed.add('Escape')); await run([A, B], 1);
// spear from the deck: charge and throw without errors
await B.evaluate(() => { window.__tw.player.tool = 'spear'; }); await run([A, B], 0.3);
await B.mouse.down(); await run([A, B], 0.8); const ch = await B.evaluate(() => window.__tw.player.charge); await B.mouse.up(); await run([A, B], 2.5);
log(`  spear from the deck: charge ${f(ch, 2)} then thrown, spear out afterwards: ${await B.evaluate(() => window.__tw.player.spearOut)} | mode ${(await sample(B)).mode}`);
ok('the spear is drawn from the deck', ch > 0.2); ok('no console errors', !L.errors.length);
log('console errors:', L.errors.length, L.errors.slice(0, 5)); log(fails ? `${fails} FAILED` : 'ALL PASS');
await L.browser.close(); process.exit(fails ? 1 : 0);
