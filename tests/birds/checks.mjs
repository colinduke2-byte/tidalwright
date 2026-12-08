// Numeric checks for birds.js (agent S): flush and settle, flock cohesion, bait-ball birds, trolling dives,
// dusk flights toward land, seen-recording. Run: node tests/birds/checks.mjs   (exit code 1 on any failure)
import { openBirds, goIsland } from './lib.mjs';

const results = [];
const check = (name, ok, info) => { results.push({ name, ok: !!ok, info }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };

// ---------- day page
let h = await openBirds('play=1&hour=10');

// 0. real bait balls from schools.js: a working flock forms over a ball once it boils (> 0.3)
{
  const r = await h.ev(() => {
    const tw = window.__tw, S = tw.schools, T = tw.birds._test;
    if (!S || !S.baitBalls) return { err: 'schools.js not wired on the test page' };
    for (let k = 0; k < 240; k++) {
      tw.advance(1);
      const hot = S.baitBalls(tw.boat.position.x, tw.boat.position.z, 1700, []).filter((b) => b.boil > 0.3);
      for (const b of hot) { const G = T.groups.find((g) => g.kind === 'work' && Math.hypot(g.orbit.x - b.x, g.orbit.z - b.z) < 60); if (G) return { after: k + 1, ball: [Math.round(b.x), Math.round(b.z)], boil: +b.boil.toFixed(2), birds: G.members.length }; }
    }
    return { err: 'no working flock over a boiling ball in 240 s', groups: tw.birds.stats.groups };
  });
  check('working birds find a boiling schools.js bait ball', !r.err, r);
}

// 1. flush and settle: walk up to a perched gull on the dock, check it flies, walk away, check gulls come back
{
  const r = await h.ev(() => {
    const tw = window.__tw, D = tw.world.dock;
    tw.player.setMode('walk', { x: D.x, z: D.zroot - 40, facing: 0 }); tw.advance(20);
    const col = [...tw.birds._test.islandCols].find((c) => c.I.id === 'home');
    const gulls = col.agents.filter((a) => a.B.id === 'laughing' && a.brain.name === 'percher');   // the laughing gull is the dock gull now (agent birding)
    const idle0 = gulls.filter((a) => a.st === 'idle');
    const g = idle0[0]; if (!g) return { err: 'no perched gull', states: gulls.map((a) => a.st) };
    const f0 = tw.birds.stats.flushes;
    tw.player.setMode('walk', { x: g.x + 1.5, z: g.z + 1.5, facing: 0 }); tw.advance(1.5);
    const flushed = g.st !== 'idle', y1 = g.y, f1 = tw.birds.stats.flushes;
    tw.advance(3); const rose = g.y - g.perch.y;
    tw.player.setMode('walk', { x: D.x, z: D.zroot - 60, facing: 0 });
    let back = -1; for (let k = 0; k < 240; k++) { tw.advance(0.5); if (g.st === 'idle') { back = (k + 1) * 0.5; break; } }
    return { gulls: gulls.length, idleBefore: idle0.length, flushed, state: g.st, rose: +rose.toFixed(1), flushCount: f1 - f0, settledAfter: back, idleAfter: gulls.filter((a) => a.st === 'idle').length };
  });
  check('dock gull flushes when the player walks up', !r.err && r.flushed && r.flushCount > 0 && r.rose > 1.5, r);
  check('dock gull settles back after the player leaves', !r.err && r.settledAfter > 0 && r.settledAfter < 120, r);
}

// 2. seen-recording
{
  const r = await h.ev(() => {
    const tw = window.__tw, g = tw.state.g.birds || {};
    const bad = Object.entries(g).filter(([k, v]) => !Array.isArray(v) || v.length !== 2 || !(v[0] >= 1) || !(v[1] >= 1) || !tw.birds._test.BY[k]);
    return { ids: Object.keys(g), bytes: JSON.stringify(g).length, bad, statsSeen: tw.birds.stats.seen, page: tw.birds.journalPage().count() };
  });
  check('seen birds recorded in state.g.birds as [day, times]', r.ids.length >= 2 && r.bad.length === 0 && r.statsSeen === r.ids.length, r);
  const r2 = await h.ev(() => {
    const tw = window.__tw, T = tw.birds._test, B = T.BY.albatross, before = JSON.stringify(tw.state.g.birds[B.id] ?? null);
    T.markSeen(B); const first = JSON.stringify(tw.state.g.birds[B.id]);
    T.markSeen(B); const again = JSON.stringify(tw.state.g.birds[B.id]);   // within 20 s: no change
    const html = tw.birds.journalPage().html();
    return { before, first, again, inPage: html.includes('Wandering albatross') || html.includes('albatross') };
  });
  check('marking a new bird records it once and lists it on the journal page', r2.before === 'null' && r2.first === r2.again && r2.inPage, r2);
}

// 3. flock cohesion: swifts round Emberpeak and parrots
{
  await goIsland(h, 'volcano', 120);
  const r = await h.ev(() => {
    const tw = window.__tw, col = [...tw.birds._test.islandCols].find((c) => c.I.id === 'volcano');
    const flocks = [...new Set(col.agents.filter((a) => a.brain.name === 'flocker').map((a) => a.G))];
    for (const F of flocks) if (F.st === 'perch') F.flush = true;   // put perched parrots up so they can be measured too
    const out = [];
    for (const F of flocks) out.push({ id: F.members[0].B.id, n: F.members.length, spreadMax: 0, spreadMean: 0, travel: 0, sx: F.x, sz: F.z, samples: 0 });
    for (let k = 0; k < 40; k++) {
      tw.advance(0.5);
      flocks.forEach((F, i) => {
        const fl = F.members.filter((a) => a.st === 'fly'); if (fl.length < F.members.length * 0.8) return;
        let cx = 0, cy = 0, cz = 0; for (const a of fl) { cx += a.x; cy += a.y; cz += a.z; } cx /= fl.length; cy /= fl.length; cz /= fl.length;
        let m = 0; for (const a of fl) m = Math.max(m, Math.hypot(a.x - cx, a.y - cy, a.z - cz));
        const o = out[i]; o.spreadMax = Math.max(o.spreadMax, m); o.spreadMean += m; o.samples++;
      });
    }
    flocks.forEach((F, i) => { const o = out[i]; o.travel = Math.hypot(F.x - o.sx, F.z - o.sz); o.spreadMean = o.samples ? o.spreadMean / o.samples : 0; delete o.sx; delete o.sz; });
    return out.map((o) => ({ ...o, spreadMax: +o.spreadMax.toFixed(1), spreadMean: +o.spreadMean.toFixed(1), travel: +o.travel.toFixed(0) }));
  });
  const sw = r.find((o) => o.id === 'swift');
  check('swift flock wheels together (all within 40 m of the centre while it travels)', sw && sw.samples > 20 && sw.spreadMax < 40 && sw.travel > 30, r);
  const pr = r.filter((o) => o.id !== 'swift' && o.samples > 5);
  check('parrot flocks stay together in flight', pr.length > 0 && pr.every((o) => o.spreadMean < 25), r);
}

// 4. bait-ball birds: a ball 350 m from the boat at sea brings a working flock over it, and they dive
{
  const r = await h.ev(async () => {
    const tw = window.__tw, T = tw.birds._test, { ISLANDS } = await import('/atlas.js');
    let x = 0, z = 0;   // a spot of deep water far from land
    for (let k = 0; k < 400; k++) { x = (Math.random() - 0.5) * 6000; z = (Math.random() - 0.5) * 6000; if (tw.world.groundAt(x, z) < -30 && ISLANDS.every((I) => Math.hypot(I.x - x, I.z - z) > I.r + 600)) break; }
    // the ball goes in before the first step: with three boiling schools.js balls near the spot, their flocks filled the
    // four working-flock places in that first step and the test ball got none (a flaky FAIL that depended on the spot)
    T.clearBalls(); const b = T.addBall(x + 350, z);
    tw.boat.position.set(x, 0, z); tw.boat.speed = 0; tw.player.setMode('helm'); tw.advance(2);
    const d0 = tw.birds.stats.dives;
    tw.advance(40);
    const G = T.groups.find((g) => g.kind === 'work' && Math.hypot(g.orbit.x - b.x, g.orbit.z - b.z) < 30);
    if (!G) return { err: 'no working flock', groups: tw.birds.stats.groups };
    const ds = G.members.map((a) => Math.hypot(a.x - b.x, a.z - b.z)).sort((p, q) => p - q);
    const r = { members: G.members.length, species: [...new Set(G.members.map((a) => a.B.id))], medianDist: +ds[ds.length >> 1].toFixed(1), within40: ds.filter((d) => d < 40).length, dives: tw.birds.stats.dives - d0 };
    // the ball sinks: the flock leaves
    T.clearBalls(); tw.advance(30); r.leaving = !!G.leaving; r.afterDist = +Math.hypot(G.x - b.x, G.z - b.z).toFixed(0);
    r.real = tw.schools && tw.schools.baitBalls ? 'schools.js loaded' : 'schools.js missing';
    return r;
  });
  check('working birds gather over a bait ball and dive on it', !r.err && r.medianDist < 40 && r.within40 >= r.members * 0.6 && r.dives > 3, r);
  check('the flock leaves when the ball is gone', !r.err && r.leaving && r.afterDist > 60, r);
}

// 5. trolling: boobies following the boat dive on the lure
{
  const r = await h.ev(async () => {
    const tw = window.__tw, T = tw.birds._test;
    for (let k = 0; k < 40 && !tw.fishing; k++) await new Promise((res) => setTimeout(res, 100));
    if (!tw.fishing) return { err: 'fishing.js not loaded' };
    const L = { x: 0, y: 0, z: 0 }, desc = Object.getOwnPropertyDescriptor(tw.fishing, 'lookAt');
    Object.defineProperty(tw.fishing, 'lookAt', { configurable: true, get: () => L });
    const l0 = tw.birds.stats.lureDives; let fol = null;
    for (let k = 0; k < 120; k++) {
      tw.boat.speed = 3; tw.advance(0.5);
      const hd = tw.boat.heading; L.x = tw.boat.position.x - Math.sin(hd) * 25; L.z = tw.boat.position.z - Math.cos(hd) * 25;
      fol = fol || T.groups.find((g) => g.kind === 'follow');
    }
    Object.defineProperty(tw.fishing, 'lookAt', desc);
    tw.boat.speed = 0;
    return { follow: fol ? fol.members.map((a) => a.B.id) : null, lureDives: tw.birds.stats.lureDives - l0 };
  });
  check('followers dive on a trolled lure', !r.err && r.follow && r.lureDives > 0, r);
}
const errDay = h.errors.slice();
await h.close();

// ---------- dusk page: flights toward land
h = await openBirds('play=1&hour=18.3');
{
  const r = await h.ev(async () => {
    const tw = window.__tw, T = tw.birds._test, { ISLANDS } = await import('/atlas.js');
    const I = ISLANDS.find((q) => q.id === 'kelprock') || ISLANDS[1];
    const x = I.x + I.r + 700, z = I.z;
    tw.boat.position.set(x, 0, z); tw.boat.speed = 0; tw.player.setMode('helm'); tw.advance(3);
    for (const g of T.groups.filter((g) => g.kind === 'commute')) g.age = 1e9;   // clear naturally spawned ones
    tw.advance(1);
    T.spawnCommute(true);
    const G = T.groups.find((g) => g.kind === 'commute' && g.age < 2);
    if (!G) return { err: 'no commute', hour: tw.state.hour() };
    const d0 = Math.hypot(G.x - G.I.x, G.z - G.I.z); let ok = 0, n = 0;
    for (let k = 0; k < 20; k++) { const before = Math.hypot(G.x - G.I.x, G.z - G.I.z); tw.advance(1); const after = Math.hypot(G.x - G.I.x, G.z - G.I.z); n++; if (after < before) ok++; }
    let spread = 0; for (const a of G.members) spread = Math.max(spread, Math.hypot(a.x - G.x, a.z - G.z));
    return { island: G.I.id, species: G.members[0].B.id, n: G.members.length, d0: +d0.toFixed(0), d1: +Math.hypot(G.x - G.I.x, G.z - G.I.z).toFixed(0), closingSteps: `${ok}/${n}`, spread: +spread.toFixed(1), hour: +tw.state.hour().toFixed(2), auto: tw.birds.stats.commuteSpawned };
  });
  check('dusk flights head toward the nearest island in a line', !r.err && r.d1 < r.d0 - 100 && r.closingSteps === '20/20' && r.spread < 40, r);
}
const errDusk = h.errors.slice();
await h.close();

const errors = [...errDay, ...errDusk];
check('zero console errors', errors.length === 0, errors.slice(0, 5));
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
process.exit(bad.length ? 1 : 0);
