// Glowing bays in the game: node --import ./tests/zone/on-index.mjs tests/glow/play.mjs [shots]
// Drives index.html: Oar bay by day (no glow) and at night (moonless and full moon), rowing and swimming light the water,
// anchoring is refused in the bay away from a ring and works at one (and as before outside the bays), the fringe of Sand bowl
// stops a swimmer finding their feet and walking ashore, the marked sand steps let them, the find goes in the save and the journal,
// an old save without the record loads. `shots` also writes night screenshots to p4shots/glow/ (moonless, full moon, both bays).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = process.argv.includes('shots'), OUT = ROOT + 'p4shots/glow/';
if (SHOTS) mkdirSync(OUT, { recursive: true });
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
const h = await open('index.html', 'play=1', { width: 960, height: 600 });
const ev = (fn, a) => h.page.evaluate(fn, a);
await ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.weather.force('calm', { instant: true }); });
// a moonless and a full-moon night (stars.js calendar: day 21 and day 6 at 22:00)
const NEW = 21, FULL = 6;
const goBay = (id, day, hour, dx = 8, dz = -6, hd = -0.9) => ev(async ([id, day, hour, dx, dz, hd]) => {
  const tw = window.__tw, B = tw.glow.bays.find((b) => b.id === id);
  tw.state.g.day = day; tw.state.g.time = hour * 50;
  if (tw.rowing.out) { tw.rowing.toggle(0); tw.advance(1.5); }
  if (tw.boat.anchorState !== 'up') { tw.boat.restoreRig({ anchor: 0 }); }
  tw.keys.clear(); tw.player.setMode('helm'); tw.boat.position.set(B.wx + dx, 0, B.wz + dz); tw.boat.heading = hd; tw.boat.speed = 0;
  for (let i = 0; i < 30; i++) { tw.advance(0.5); await new Promise((r) => setTimeout(r, 20)); }   // the island streams in
  return { k: tw.glow.level, bay: tw.glow.bay && tw.glow.bay.id, g: tw.world.groundAt(B.wx, B.wz) };
}, [id, day, hour, dx, dz, hd]);
const shot = async (name, zoom = 0.7, yawOff = 0.5, pitch = 0.22) => {
  if (!SHOTS) return;
  await ev(([zoom, yawOff, pitch]) => { const tw = window.__tw; tw.cam.zoom = zoom; tw.cam.reset(tw.boat.heading + yawOff, pitch); tw.advance(1.2); tw.noRender = false; }, [zoom, yawOff, pitch]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: OUT + name + '.png', timeout: 600000 });
  await ev(() => { window.__tw.noRender = true; });
  console.log('     wrote p4shots/glow/' + name + '.png');
};

// 1. by day: the bay is there, nothing glows
let r = await goBay('oar', NEW, 12);
check(r.bay === 'oar' && r.k === 0 && r.g < -1.5, `Oar bay by day: no glow (level ${r.k}), ${(-r.g).toFixed(1)} m of water in the middle`);
const live0 = await ev(() => { const tw = window.__tw; tw.rowing.toggle(0); tw.advance(1.2); tw.keys.add('KeyW'); tw.advance(5); tw.keys.clear(); return tw.glow.live; });
check(live0 === 0, `rowing by day lights nothing (${live0} points)`);
// 2. a moonless night: rowing lights the water
r = await goBay('oar', NEW, 22);
const row = await ev(() => { const tw = window.__tw; tw.rowing.toggle(0); tw.advance(1.2); tw.keys.add('KeyW'); tw.advance(7);
  const n = tw.glow.live, sp = tw.boat.speed; return { n, sp, k: tw.glow.level, found: tw.state.g.glow && tw.state.g.glow.found.oar, msg: tw.player.message }; });
check(r.k > 0.5, `moonless night: level ${r.k.toFixed(2)}`);
check(row.n > 250, `rowing at ${row.sp.toFixed(1)} m/s lights ${row.n} points round the hull and oars`);
check(row.found === NEW, `the find is saved on day ${row.found}`);
await shot('oar-moonless-rowing');
await shot('oar-moonless-oars', 0.45, 1.4, 0.18);
// oars alone: stop and let the hull's points die away, then a stroke at rest lights blades only
const oarsOnly = await ev(() => { const tw = window.__tw; tw.keys.clear(); tw.advance(6); tw.boat.speed = 0; tw.advance(4); const a = tw.glow.live; tw.keys.add('KeyW'); tw.advance(1.0); tw.keys.clear(); return { a, b: tw.glow.live }; });
check(oarsOnly.b > oarsOnly.a + 20, `a stroke lights the water at the blades (${oarsOnly.a} > ${oarsOnly.b} points)`);
// 3. the anchor: refused away from a ring, fast at a ring
const anc = await ev(() => { const tw = window.__tw, B = tw.glow.bays.find((b) => b.id === 'oar');
  if (tw.rowing.out) { tw.rowing.toggle(0); tw.advance(1.5); }
  tw.boat.position.set(B.wx + 8, 0, B.wz + 4); tw.boat.speed = 0; tw.advance(0.2);
  const a = tw.boat.setAnchor(true), stA = tw.boat.anchorState;
  const R = B.ringsW[0]; tw.boat.position.set(R.x - Math.sin(tw.boat.heading) * 4, 0, R.z - Math.cos(tw.boat.heading) * 4); tw.boat.speed = 0; tw.advance(0.2);
  const b = tw.boat.setAnchor(true), stB = tw.boat.anchorState;
  tw.boat.restoreRig({ anchor: 0 }); tw.advance(0.2);
  tw.boat.position.set(160, 0, -260); tw.advance(0.2);   // off Driftwood Key, as the rowing tests use
  const c = tw.boat.setAnchor(true); tw.boat.restoreRig({ anchor: 0 });
  return { a, stA, b, stB, c }; });
check(!anc.a.ok && anc.stA === 'up' && /^No anchoring in Oar bay: the chain tears up the bottom\. Use a mooring ring\.$/.test(anc.a.text), `in the bay: "${anc.a.text}"`);
check(anc.b.ok && anc.stB !== 'up' && /mooring ring in Oar bay/.test(anc.b.text), `at a ring: "${anc.b.text}"`);
check(anc.c.ok && /^Anchor down in/.test(anc.c.text), `outside the bays as before: "${anc.c.text}"`);
// 4. full moon: the same bay is much dimmer
r = await goBay('oar', FULL, 22);
const full = await ev(() => { const tw = window.__tw; tw.rowing.toggle(0); tw.advance(1.2); tw.keys.add('KeyW'); tw.advance(7); return { k: tw.glow.level, n: tw.glow.live }; });
check(full.k < 0.45 * row.k && full.k > 0.05, `full moon: level ${full.k.toFixed(2)}, against ${row.k.toFixed(2)} moonless`);
await shot('oar-fullmoon-rowing');
await ev(() => { window.__tw.keys.clear(); });
// 5. swimming in the bay
const swim = await ev(() => { const tw = window.__tw, B = tw.glow.bays.find((b) => b.id === 'oar');
  tw.state.g.day = 21; tw.state.g.time = 22 * 50; if (tw.rowing.out) { tw.rowing.toggle(0); tw.advance(1.5); }
  tw.boat.position.set(B.wx + 14, 0, B.wz + 10); tw.boat.speed = 0; tw.advance(6);
  tw.player.setMode('swim', { x: B.wx - 6, z: B.wz - 4, facing: 0.3 }); tw.cam.reset(0.3); tw.advance(4);
  const a = tw.glow.live; tw.keys.add('KeyW'); tw.advance(3); const b = tw.glow.live; return { a, b, m: tw.player.mode }; });
check(swim.m === 'swim' && swim.b > swim.a && swim.b > 60, `a swimmer lights the water (${swim.a} treading water, ${swim.b} swimming)`);
if (SHOTS) {
  await ev(() => { const tw = window.__tw; tw.cam.reset(tw.player.facing + Math.PI * 0.85, 0.3); tw.advance(0.8); });
  await shot('oar-moonless-swim', 0.7, Math.PI * 0.85 - 0.3 + 0.3, 0.3);
}
await ev(() => { window.__tw.keys.clear(); });
// 6. Sand bowl: the fringe and the steps
await goBay('sand', NEW, 22, 0, -20, 0.5);
if (SHOTS) {
  await ev(() => { const tw = window.__tw, B = tw.glow.bays.find((b) => b.id === 'sand'); tw.state.g.day = 21; tw.state.g.time = 22 * 50;
    tw.player.setMode('helm'); tw.boat.position.set(B.wx - 4, 0, B.wz - 6); tw.boat.heading = 0.6; tw.boat.speed = 0; tw.advance(3); tw.boat.speed = 0;
    if (!tw.rowing.out) tw.rowing.toggle(0); tw.advance(1.2); tw.keys.add('KeyW'); tw.advance(7); return tw.rowing.out; });
  await shot('sand-moonless-rowing');
  await ev(() => { window.__tw.keys.clear(); });
}
const walk = (sx, sz, tx, tz, secs) => ev(([sx, sz, tx, tz, secs]) => { const tw = window.__tw, B = tw.glow.bays.find((b) => b.id === 'sand'), I = B.I;
  const yaw = Math.atan2(tx - sx, tz - sz); tw.keys.clear();
  tw.player.setMode('swim', { x: I.x + sx, z: I.z + sz, facing: yaw }); tw.cam.reset(yaw); tw.advance(1);
  tw.keys.add('KeyW'); let gMax = -99, modes = new Set();
  for (let i = 0; i < secs * 10; i++) { tw.cam.reset(yaw); tw.advance(0.1); const p = tw.player.position; gMax = Math.max(gMax, tw.world.groundAt(p.x, p.z)); modes.add(tw.player.mode); }
  tw.keys.clear(); const p = tw.player.position;
  return { gMax, modes: [...modes], msg: tw.player.message, end: [p.x - I.x, p.z - I.z].map((v) => +v.toFixed(1)) }; }, [sx, sz, tx, tz, secs]);
const shore = await walk(176, 160, 200, 160, 25);
check(shore.gMax < -0.85 && /closed to wading and landing/.test(shore.msg), `swimming for the closed edge: stopped in ${(-shore.gMax).toFixed(2)} m of water, "${shore.msg}"`);
const back = await walk(shore.end[0], shore.end[1], 150, 172, 6);
check(back.end[0] < shore.end[0] - 2, `and free to swim back out (${shore.end} to ${back.end})`);
const steps = await walk(184, 149.5, 203, 153.2, 25);
check(steps.gMax > 1.2 && steps.modes.includes('walk'), `up the marked sand steps onto dry sand (${steps.gMax.toFixed(2)} m), modes ${steps.modes.join(', ')}`);
// 7. rain on Sand bowl
const rain = await ev(() => { const tw = window.__tw, B = tw.glow.bays.find((b) => b.id === 'sand');
  tw.player.setMode('helm'); tw.boat.position.set(B.wx, 0, B.wz); tw.boat.speed = 0; tw.advance(4); const C = tw.glow.debug.count, a = C.rain;
  tw.weather.force('squall', { instant: true }); tw.advance(3); const b = C.rain, rr = tw.weather.state.rain; tw.weather.force('calm', { instant: true }); tw.advance(1); return { a, b, rr }; });
check(rain.rr > 0.2 && rain.a === 0 && rain.b > 300, `rain (${rain.rr.toFixed(2)}) sparks on the bay: ${rain.b - rain.a} drops lit in 3 s, none before it`);
// 8. the journal, the map, old saves
const jr = await ev(() => { const tw = window.__tw; const pg = tw.journal && tw.glow;
  const html = document.body ? (tw.glow && tw.glow.outlook('oar').text) : '';
  const map = (tw.world.mapPlaces || []).filter((p) => p.glowBay).map((p) => p.name);
  const g = tw.state.g; delete g.glow; const d = tw.glow.data(); return { html, map, fresh: JSON.stringify(d) }; });
check(/^Tonight the glow should be /.test(jr.html), `journal outlook: "${jr.html}"`);
check(jr.map.includes('Oar bay') && jr.map.includes('Sand bowl'), `both bays on the map once found (${jr.map.join(', ')})`);
check(jr.fresh === '{"found":{},"settle":0.5}', `an old save without the record gets a default (${jr.fresh})`);
check(h.errors.length === 0, `console errors: ${h.errors.length}${h.errors.length ? ' ' + h.errors.slice(0, 3).join(' | ') : ''}`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
process.exit(fails ? 1 : 0);
