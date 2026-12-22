// node --import ./tests/zone/on-index.mjs tests/wayfinder/milestones-node.mjs : the four Phase 9 Wayfinder milestones that are not
// star paths (wayfinder.js MILESTONES, noteReading, mileStep) and Gullhaven's leading marks (leadmarks.js), on the game's real
// ground (tests/layout/world-node.mjs). No browser. Prints ok / FAIL per check, ALL PASS at the end, exits 1 on a failure.
import { readFileSync } from 'node:fs';
const { W: WORLD } = await import('../layout/world-node.mjs');
const W = await import('../../wayfinder.js');
const LM = await import('../../leadmarks.js');
const { ISLANDS } = await import('../../atlas.js');
const { keyDirAt, nightAt } = await import('../../sky.js');
const { TOWER } = await import('../../lighthouse.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const I = Object.fromEntries(ISLANDS.map((i) => [i.id, i]));
const T = W.WAYFINDER, { LEAD, leadOffset } = LM;
const G = (x, z) => WORLD.groundAt(x, z);
const layout = JSON.parse(readFileSync(new URL('../../layout.json', import.meta.url), 'utf8'));
const v = () => ({ x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } });
const sun = (hr) => { const L = v(); keyDirAt(hr, L); return L; };
const segDist = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L2)); return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t); };
const near = (p, minD) => {   // what of the town stands within minD of p (streets and trails as lines, buildings by their footprint, places as points)
  const hits = [];
  for (const ln of layout.lines) for (let i = 1; i < ln.pts.length; i++) { const d = segDist(p.x, p.z, ln.pts[i - 1], ln.pts[i]); if (d < minD) hits.push(`${ln.name} ${d.toFixed(1)}`); }
  for (const b of layout.buildings) { const d = Math.hypot(b.x - p.x, b.z - p.z) - Math.hypot(b.w, b.d) / 2; if (d < minD) hits.push(`${b.id} ${d.toFixed(1)}`); }
  for (const q of layout.places) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < minD) hits.push(`${q.name} ${d.toFixed(1)}`); }
  return hits;
};

// ── the leading marks
const S = LEAD.stack, N = LEAD.notch, GULL = I.cliffs;
const th = Math.atan2(-GULL.x, -GULL.z);   // islands/cliffs.js: the harbour faces home
const across = (p) => Math.abs((p.x - GULL.x) * Math.cos(th) - (p.z - GULL.z) * Math.sin(th));
ok('both marks stand on Gullhaven\'s bay axis (the harbour\'s centre line)', across(S) < 0.05 && across(N) < 0.05, { stack: across(S), notch: across(N) });
ok('the line runs out to sea toward Driftwood Key', Math.abs(Math.atan2(LEAD.ux, LEAD.uz) - Math.atan2(-GULL.x, -GULL.z)) < 1e-9);
ok('the stack stands on the shingle, its foot no lower than the low-water beach', G(S.x, S.z) > -0.2 && G(S.x, S.z) < 2, G(S.x, S.z).toFixed(2));
ok('the notch board stands on the hill well above the town', G(N.x, N.z) > 15, G(N.x, N.z).toFixed(2));
ok('the stack is clear of streets, lamps and houses (4 m)', near(S, 4).length === 0, near(S, 4));
ok('the notch board is clear of the school, streets and houses (6 m)', near(N, 6).length === 0, near(N, 6));
{
  let worst = -99, at = 0;
  for (let s = 70; s <= 1800; s += 10) for (const o of [-25, 0, 25]) {
    const x = S.x + LEAD.ux * s + LEAD.uz * o, z = S.z + LEAD.uz * s - LEAD.ux * o, g = G(x, z);
    if (g > worst) { worst = g; at = s; }
  }
  ok('the leading line has water at least 2.5 m deep, 25 m either side, from 70 m off the beach out to 1.8 km', worst < -2.5, { shallowest: worst.toFixed(2), at });
}
{
  const on = leadOffset(S.x + LEAD.ux * 900, S.z + LEAD.uz * 900), side = leadOffset(S.x + LEAD.ux * 900 + LEAD.uz * 60, S.z + LEAD.uz * 900 - LEAD.ux * 60);
  ok('leadOffset: on the line the stack stands in the notch; off it the angle opens', Math.abs(on.s - 900) < 1e-6 && Math.abs(on.off) < 1e-6 && on.deg < 1e-9 && side.deg > 0.3 && Math.abs(side.off - 60) < 1e-6, { on, side });
  ok('the angle is what you see: wider close in for the same offset', leadOffset(S.x + LEAD.ux * 300 + LEAD.uz * 20, S.z + LEAD.uz * 300 - LEAD.ux * 20).deg > leadOffset(S.x + LEAD.ux * 1200 + LEAD.uz * 20, S.z + LEAD.uz * 1200 - LEAD.ux * 20).deg);
}
{
  const sb = LM.stackBatch(), nb = LM.notchBatch(), tris = (b) => b.idx.length / 3;
  ok('each mark is a small merged mesh (under 600 triangles)', tris(sb) > 20 && tris(sb) < 600 && tris(nb) > 10 && tris(nb) < 600, { stack: tris(sb), notch: tris(nb) });
  const fake = { boxes: [], groundAt: G }, scene = { kids: [], add(m) { this.kids.push(m); } };
  const lm = LM.createLeadMarks({ scene, world: fake, player: { position: { x: S.x + 3000 * LEAD.ux, z: S.z + 3000 * LEAD.uz } } });
  lm.update(1);
  const far = lm.sites().every((s) => s.visible);
  const lm2 = LM.createLeadMarks({ scene, world: fake, player: { position: { x: 2300, z: 2500 } } }); lm2.update(1);
  ok('the marks are drawn within 4 km and not from across the sea (the Tangle Isles); both are solid, once', far && lm2.sites().every((s) => !s.visible) && fake.boxes.filter((b) => b.lead).length === 2 && scene.kids.length === 4);
  ok('the marks sit on the ground', lm.sites().every((s) => Math.abs(s.y - G(s.x, s.z)) < 1.2), lm.sites().map((s) => [s.y.toFixed(2), G(s.x, s.z).toFixed(2)]));
}

// ── Home by the sun
const day = 5.4, H = I.home;
const offHome = (d) => ({ x: H.x, z: H.z + H.r + d });   // south of the Key, out to sea
{
  const g = W.migrateWayfind(null), run = W.newRun();
  W.mileStep(g, run, { ...offHome(2500), now: day });
  ok('sun: 2.5 km off the Key is far enough to count', run.sun.away === 1);
  const r10 = W.readSigns({ ...offHome(2500), heading: 0, hour: 10, light: sun(10), known: (id) => id === 'home' });
  ok('sun: a morning reading off the Key gives a sun direction and shows the Key', r10.some((l) => l.kind === 'sun' && l.dir) && r10.some((l) => l.kind === 'land' && l.id === 'home'), r10.map((l) => l.text));
  W.noteReading(g, run, r10, { now: day });
  ok('sun: that reading takes the sun\'s line but not yet the Key (the Key must be read again after)', run.sun.sun === 1 && run.sun.home === 0);
  W.noteReading(g, run, W.readSigns({ ...offHome(1800), heading: Math.PI, hour: 10.2, light: sun(10.2), known: (id) => id === 'home' }), { now: day + 0.01 });
  ok('sun: a second reading with the Key in sight takes the Key', run.sun.home === 1);
  const home = (from, to, step, now) => { let out = []; for (let d = from; d >= to; d -= step) out = out.concat(W.mileStep(g, run, { ...offHome(d), now })); return out; };
  let r = home(1700, 30, 1670, day + 0.05);
  ok('sun: a jump home (fast travel) is no landfall: nothing earned and the trip ends', !r.length && !g.miles && run.sun.away === 0 && run.sun.sun === 0);
  W.mileStep(g, run, { ...offHome(2500), now: day + 0.07 });
  W.noteReading(g, run, r10, { now: day + 0.07 });
  W.noteReading(g, run, W.readSigns({ ...offHome(1800), heading: Math.PI, hour: 10.4, light: sun(10.4), known: (id) => id === 'home' }), { now: day + 0.08 });
  r = home(2500, 0, 40, day + 0.1);
  ok('sun: sailed home on her own keel to landfall at the Key earns Home by the sun', r.some((e) => e.kind === 'mile' && e.id === 'sun') && g.miles.sun === 5, r);
  r = W.mileStep(g, W.newRun(), { ...offHome(30), now: day + 2 });
  ok('sun: earned once only', !r.length && g.miles.sun === 5);
}
{
  const g = W.migrateWayfind(null), run = W.newRun();
  W.mileStep(g, run, { ...offHome(2500), now: day });
  const noon = W.readSigns({ ...offHome(2500), heading: 0, hour: 12.9, light: { x: 0, y: 0.99, z: 0.1 } });
  W.noteReading(g, run, noon, { now: day });
  ok('sun: a sun nearly overhead gives no line', run.sun.sun === 0);
  const cloudy = W.readSigns({ ...offHome(2500), heading: 0, hour: 10, cloud: 0.9, light: sun(10) });
  W.noteReading(g, run, cloudy, { now: day });
  ok('sun: nor does a hidden sun', run.sun.sun === 0);
  W.mileStep(g, run, { ...offHome(20), now: day + 0.1 });
  ok('sun: home without the readings earns nothing and the trip ends', !g.miles && run.sun.away === 0);
  const g2 = W.migrateWayfind(null), run2 = W.newRun();
  W.noteReading(g2, run2, W.readSigns({ ...offHome(1000), heading: 0, hour: 10, light: sun(10), known: (id) => id === 'home' }), { now: day });
  W.mileStep(g2, run2, { ...offHome(20), now: day });
  ok('sun: readings taken close to the Key do not count', !g2.miles);
}

// ── Swell under cloud
const SEA = { x: 3000, z: 3500 };   // open water between the Tangle Isles and Whalebone
const sailTo = (g, run, from, hd, metres, at) => { const out = []; let x = from.x, z = from.z; for (let m = 0; m < metres; m += 2) { x += Math.sin(hd) * 2; z += Math.cos(hd) * 2; out.push(...W.mileStep(g, run, { x, z, heading: hd, ...at })); } return { out, x, z }; };
{
  const g = W.migrateWayfind(null), run = W.newRun(), wind = 4.3, hd = 2.0;
  const dark = W.readSigns({ ...SEA, heading: hd, hour: 11, windDir: wind, wave: 1.4, cloud: 0.95, light: sun(11) });
  ok('swell: under full cloud the reading hides the sun and gives the swell on the hull', dark.some((l) => l.kind === 'sun' && l.hidden) && dark.some((l) => l.kind === 'swell' && Number.isFinite(l.rel)), dark.map((l) => l.text));
  W.noteReading(g, run, dark, { now: day });
  ok('swell: the line is taken', run.swell && Number.isFinite(run.swell.rel) && !run.swell.held);
  W.mileStep(g, run, { ...SEA, heading: hd, hour: 11, windDir: wind, wave: 1.4, cloud: 0.95, now: day });
  let s = sailTo(g, run, SEA, hd, 600, { hour: 11, windDir: wind, wave: 1.4, cloud: 0.95, now: day });
  ok('swell: 600 m on the line is not yet enough', run.swell && !run.swell.held && run.swell.d > 550, run.swell);
  W.noteReading(g, run, W.readSigns({ x: s.x, z: s.z, heading: hd, hour: 11, windDir: wind, wave: 1.4, cloud: 0.95, light: sun(11) }), { now: day });
  ok('swell: reading the swell again to check it keeps the way made', run.swell && run.swell.d > 550, run.swell);
  const clear = sailTo(g, run, { x: s.x, z: s.z }, hd, 300, { hour: 11, windDir: wind, wave: 1.4, cloud: 0.3, now: day });
  ok('swell: way made under an open sky does not count', run.swell.d < 620, run.swell.d);
  s = sailTo(g, run, { x: clear.x, z: clear.z }, hd + 0.3, 500, { hour: 11, windDir: wind, wave: 1.4, cloud: 0.95, now: day });   // 17 degrees off: still the line
  ok('swell: a kilometre held under cloud (within the tolerance) holds it, and says so', run.swell.held && s.out.some((e) => e.kind === 'hint' && e.text === W.SWELL_HELD), run.swell);
  const still = W.readSigns({ x: s.x, z: s.z, heading: hd, hour: 11.2, windDir: wind, wave: 1.4, cloud: 0.9, light: sun(11.2) });
  W.noteReading(g, run, still, { now: day + 0.01 });
  ok('swell: a reading still under cloud keeps the held line and earns nothing yet', run.swell && run.swell.held && !g.miles);
  const open = W.readSigns({ x: s.x, z: s.z, heading: hd, hour: 12, windDir: wind, wave: 1.4, cloud: 0.2, light: sun(12), known: () => true });
  const r = W.noteReading(g, run, open, { now: day + 0.05 });
  ok('swell: the sky opens and the reading names land: Swell under cloud is earned', open.some((l) => l.kind === 'land' && l.id) && r.some((e) => e.kind === 'mile' && e.id === 'swell') && g.miles.swell === 5, open.map((l) => l.text));
}
{
  const g = W.migrateWayfind(null), run = W.newRun(), wind = 4.3, hd = 2.0;
  W.noteReading(g, run, W.readSigns({ ...SEA, heading: hd, hour: 23, windDir: wind, wave: 1.2, cloud: 0.7, light: null }), { now: day });
  ok('swell: at night, cloud over the stars is a hidden sky too', run.swell && !run.swell.held);
  W.mileStep(g, run, { ...SEA, heading: hd, hour: 23, windDir: wind, wave: 1.2, cloud: 0.7, now: day });
  const turned = sailTo(g, run, SEA, hd + 1.2, 200, { hour: 23, windDir: wind, wave: 1.2, cloud: 0.7, now: day });   // 69 degrees off
  ok('swell: turning well off the line for 20 s loses it, and says so', run.swell === null && turned.out.some((e) => e.text === W.SWELL_LOST));
  const run2 = W.newRun();
  W.noteReading(g, run2, W.readSigns({ ...SEA, heading: hd, hour: 23, windDir: wind, wave: 1.2, cloud: 0.7, light: null }), { now: day });
  W.mileStep(g, run2, { ...SEA, heading: hd, hour: 23, windDir: wind, wave: 1.2, cloud: 0.7, now: day });
  W.mileStep(g, run2, { x: SEA.x + 900, z: SEA.z, heading: hd, hour: 23, windDir: wind, wave: 1.2, cloud: 0.7, now: day });
  ok('swell: a jump (a load, fast travel) is not way made', run2.swell.d === 0);
  const flat = W.readSigns({ ...SEA, heading: hd, hour: 11, windDir: wind, wave: 0.2, cloud: 0.95, light: sun(11) });
  const run3 = W.newRun(); W.noteReading(g, run3, flat, { now: day });
  ok('swell: a sea too flat to read gives no line', run3.swell === null);
}

// ── Stack in the notch
const P = (s, off) => ({ x: S.x + LEAD.ux * s + LEAD.uz * off, z: S.z + LEAD.uz * s - LEAD.ux * off });
const step = (g, run, s, off, hour = 10) => W.mileStep(g, run, { ...P(s, off), heading: 0, hour, now: day });
const approach = (g, run, path, hour) => { const out = []; for (const [s, off] of path) out.push(...step(g, run, s, off, hour)); return out; };
// a path in 4 m steps: a list of [s, off] from s0 to s1 with off given by f(s)
const glide = (s0, s1, f) => { const pts = []; for (let s = s0; s >= s1; s -= 4) pts.push([s, f(s)]); return pts; };
{
  const g = W.migrateWayfind(null), run = W.newRun();
  // in line from 1400 m; a cross set pushes her 80 m to starboard by 900 m; she steers back onto the line by 600 m and comes in on it
  const path = glide(1400, 200, (s) => (s > 1100 ? 0 : s > 900 ? (1100 - s) * 0.6 : s > 600 ? 120 * (s - 600) / 300 : 0));
  const out = approach(g, run, path, 10);
  ok('notch: in line, slid out, brought back and in to the harbour earns Stack in the notch', out.some((e) => e.kind === 'mile' && e.id === 'notch') && g.miles.notch === 5, out);
  ok('notch: the slide is pointed out once', out.filter((e) => e.text === W.STACK_HINT).length === 1);
}
{
  const g = W.migrateWayfind(null), run = W.newRun();
  const out = approach(g, run, glide(1400, 200, () => 0), 10);
  ok('notch: in line all the way, with no drift to correct, does not earn it', !out.some((e) => e.kind === 'mile') && !g.miles);
  const run2 = W.newRun();
  const out2 = approach(g, run2, glide(1400, 200, (s) => (s > 900 ? 0 : s > 700 ? (900 - s) * 0.6 : 120)), 10);
  ok('notch: drifting out and coming in still off the line does not earn it', !out2.some((e) => e.kind === 'mile') && !g.miles);
  const run3 = W.newRun();
  const out3 = approach(g, run3, glide(1400, 200, (s) => (s > 1100 ? 0 : s > 900 ? (1100 - s) * 0.6 : s > 600 ? 120 * (s - 600) / 300 : 0)), 22);
  ok('notch: at night the marks cannot be seen and nothing counts', !out3.length && !g.miles);
  const run4 = W.newRun();
  approach(g, run4, glide(1400, 900, (s) => (s > 1100 ? 0 : (1100 - s) * 0.6)), 10);
  W.mileStep(g, run4, { ...P(600, 0), heading: 0, hour: 10, now: day });   // a jump back onto the line
  const out4 = approach(g, run4, glide(596, 200, () => 0), 10);
  ok('notch: a jump onto the line is not a correction', !out4.some((e) => e.kind === 'mile') && !g.miles);
}

// ── Two signs agree
const C = I.cays, offCays = (d) => ({ x: C.x + 0.25 * (C.r + d), z: C.z - 0.968 * (C.r + d) });   // north of the cays, out at sea (to the west the Key's and Palm Ring's birds are nearer, and Ringwater lies to the east)
const BACK = Math.atan2(-0.25, 0.968);   // heading back toward them
{
  const dusk = 17.6, far = W.readSigns({ ...offCays(3000), heading: BACK, hour: dusk, light: sun(dusk), known: () => true });
  ok('agree: 3 km off the cays at dusk the birds fly home to them and the cays are not yet in sight',
    far.some((l) => l.kind === 'birds' && l.home && l.id === 'cays') && !far.some((l) => l.kind === 'land' && l.id === 'cays'), far.map((l) => l.text));
  const g = W.migrateWayfind(null), run = W.newRun();
  W.noteReading(g, run, far, { now: day });
  ok('agree: the birds are a sign', run.agree && run.agree.t === day);
  const close = W.readSigns({ ...offCays(1500), heading: BACK, hour: dusk + 0.3, light: sun(dusk + 0.3), known: () => true });
  const r = W.noteReading(g, run, close, { now: day + 0.012 });
  ok('agree: then the cays show: Two signs agree is earned', close.some((l) => l.kind === 'land' && l.id === 'cays') && r.some((e) => e.kind === 'mile' && e.id === 'agree') && g.miles.agree === 5, close.map((l) => l.text));
}
{
  const g = W.migrateWayfind(null), run = W.newRun();
  const inSight = W.readSigns({ ...offCays(1500), heading: BACK, hour: 17.6, light: sun(17.6), known: () => true });
  W.noteReading(g, run, inSight, { now: day });
  ok('agree: birds seen with the cays already in sight are no second sign', run.agree === null);
  const far = W.readSigns({ ...offCays(3000), heading: BACK, hour: 17.6, light: sun(17.6) });
  W.noteReading(g, run, far, { now: day });
  W.mileStep(g, run, { ...offCays(3000), now: day + T.agreeDays + 0.01 });
  ok('agree: the birds stop counting after half a day', run.agree === null);
  // the light: after dark, once relit, it names the cays
  const night = 21, L = offCays(6000);
  const dark = W.readSigns({ ...L, heading: BACK, hour: night, light: null, lit: true });
  const unlit = W.readSigns({ ...L, heading: BACK, hour: night, light: null, lit: false });
  ok('agree: the relit light shows from 6 km after dark, ahead, and names itself; an unlit one does not',
    dark.some((l) => l.kind === 'light' && l.id === 'cays' && /right ahead/.test(l.text) && /Lantern Cays light/.test(l.text)) && !unlit.some((l) => l.kind === 'light'), dark.map((l) => l.text));
  ok('agree: the light line names no compass point or number', dark.filter((l) => l.kind === 'light').every((l) => !/\b(north|south|east|west)\w*\b|°|\d/i.test(l.text) && /\.$/.test(l.text)));
  ok('agree: the light is drawn where lighthouse.js puts the tower', Math.hypot(T.light.x - TOWER.X, T.light.z - TOWER.Z) < 1, { table: T.light, tower: [TOWER.X, TOWER.Z] });
  const g2 = W.migrateWayfind(null), run2 = W.newRun();
  W.noteReading(g2, run2, W.readSigns({ ...offCays(3000), heading: BACK, hour: 17.6, light: sun(17.6) }), { now: day });
  const r = W.noteReading(g2, run2, dark, { now: day + 0.15 });
  ok('agree: the birds at dusk and then the light earn it too', r.some((e) => e.kind === 'mile' && e.id === 'agree'));
  ok('the hour model: 21:00 is night', nightAt(night) > 0.5);
}

// ── all four, saves, the game side
{
  const g = { land: {}, miles: { sun: 3, swell: 4, notch: 6 } }, run = W.newRun();
  run.agree = { t: 7 };
  const r = W.noteReading(g, run, [{ kind: 'land', id: 'cays', text: 'x.' }], { now: 7.1 });
  ok('the fourth milestone says all four are earned', r.length === 1 && r[0].all === true && g.miles.agree === 7);
}
ok('an old save has no milestones and loads as before', JSON.stringify(W.migrateWayfind(null)) === '{"land":{}}' && JSON.stringify(W.migrateWayfind({ land: { atoll: 3 } })) === '{"land":{"atoll":3}}');
ok('saved milestones load; damaged ones are dropped', JSON.stringify(W.migrateWayfind({ land: {}, miles: { sun: 4, notch: 'x', fly: 2, agree: 9.7, swell: -3 } }).miles) === '{"sun":4,"agree":9}'
  && W.migrateWayfind({ land: {}, miles: { sun: 1e12 } }).miles === undefined);
ok('the numbers sit in WAYFINDER', ['sunAway', 'swellTol', 'swellRun', 'swellLose', 'hopJump', 'lead', 'light', 'agreeDays'].every((k) => T[k] != null));
ok('each milestone has a name, a how-to and an old fisher line ending in a full stop', W.MILESTONES.length === 4 && W.MILESTONES.every((M) => M.name && /\.$/.test(M.how) && /\.$/.test(M.line)));
// the game side: createWayfinder with stand-ins for the game (no window, so no timer: update() is called here)
{
  const toasts = [], ev = {};
  let hour = 10, page = null;
  const state = { g: { day: 5 }, paused: false, hour: () => hour, on: (e, f) => (ev[e] || (ev[e] = [])).push(f), emit: (e) => (ev[e] || []).forEach((f) => f()) };
  const modes = { isWayfinder: true }, boat = { position: { x: 0, y: 0, z: 0 }, heading: 0 };
  const journal = { toast: (h) => toasts.push(h), addPage: (p) => { page = p; } };
  const weather = { state: { wind: { dir: 4.3 }, wave: 1, cloud: 0, fog: 0 } }, lighthouse = { isLit: true };
  const wf = W.createWayfinder({ state, modes, boat, journal, weather, lighthouse });
  modes.isWayfinder = false;
  for (const [s, off] of glide(1400, 200, (q) => (q > 1100 ? 0 : q > 900 ? (1100 - q) * 0.6 : q > 600 ? 120 * (q - 600) / 300 : 0))) { const p = P(s, off); boat.position.x = p.x; boat.position.z = p.z; wf.update(); }
  ok('game: outside Wayfinder mode the same approach earns nothing', !state.g.wayfind || !state.g.wayfind.miles);
  modes.isWayfinder = true;
  for (const [s, off] of glide(1400, 200, (q) => (q > 1100 ? 0 : q > 900 ? (1100 - q) * 0.6 : q > 600 ? 120 * (q - 600) / 300 : 0))) { const p = P(s, off); boat.position.x = p.x; boat.position.z = p.z; wf.update(); }
  ok('game: in Wayfinder mode the approach earns Stack in the notch, saved as the day, with the hint and the fisher\'s toast',
    state.g.wayfind.miles.notch === 5 && toasts.some((h) => h.includes(W.STACK_HINT)) && toasts.some((h) => h.includes('Wayfinder: Stack in the notch') && h.includes('Old fisher, Gullhaven')), toasts);
  ok('game: the journal page counts it', page && /Milestones: 1 of 4/.test(page.html()) && page.html().includes('Stack in the notch</b>, day 5.'));
  hour = 21; boat.position.x = offCays(6000).x; boat.position.z = offCays(6000).z; boat.heading = BACK;
  const lines = wf.show();
  ok('game: U at night off the cays reads the light that lighthouse.js says is lit (the host\'s, for a guest)', Array.isArray(lines) && lines.some((l) => l.kind === 'light'));
  lighthouse.isLit = false;
  ok('game: and no light when it is not', !wf.read().some((l) => l.kind === 'light'));
  state.emit('load');
  ok('game: a load starts the tries again and keeps what is earned', wf.run.notch.stage === null && state.g.wayfind.miles.notch === 5);
}
const wf = readFileSync(new URL('../../wayfinder.js', import.meta.url), 'utf8'), html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
ok('U readings feed the milestones, the half-second timer steps them, both only in Wayfinder mode', /if \(on\(\)\) said\(noteReading\(W\(\), run, lines/.test(wf) && /said\(mileStep\(g, run, \{ x: boat\.position\.x/.test(wf) && /function update\(\) \{\n\s+if \(!on\(\)/.test(wf));
ok('the journal page lists the milestones', /Milestones: \$\{MILESTONES\.filter/.test(wf));
ok('index.html builds the leading marks and updates them each frame', /createLeadMarks\(\{ scene, world, player \}\)/.test(html) && /leadMarks\.update\(dt\)/.test(html) && /carvings, leadMarks,/.test(html));

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
