// Co-op across regions (Phase 11 task 4.1), one browser with two pages over the local BroadcastChannel transport, about 3 minutes:
//   node --import ./tests/zone/on-index.mjs tests/coop/fleet-voyage.mjs
// The host sails out of the home sea into the open sea with the guest aboard (on deck). Both pages run their own region loader and
// moving origin (origin.js), so each shifts at its own moment and the two origins differ for a while. At every frame:
//   host -> guest  the newest boat snapshot the guest holds (crew.js buffer) is where the host's boat was when it sent it, in the
//                  same global place (guest local + guest ORIGIN = host local + host ORIGIN) within 0.05 m;
//   guest -> host  the guest's avatar (its pl, converted by net.js on the host) is where the guest stood when it published it,
//                  within 0.05 m; and what it publishes is where it stands.
// Checks: both pages leave home for the open sea, both shift at least twice, their origins differ at some frame, the guest never
// reads the host as away once both are at sea, and no console errors. Prints ALL PASS.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8752';
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index.html?net=local&play=1&hour=12`);
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.regionLoader, null, { timeout: 180000 });
  await p.evaluate(async () => { __tw.noRender = true; __tw.freeze = true; window.__O = await import('/origin.js'); window.__R = await import('/region.js'); window.__hist = []; window.__pub = []; window.__plOff = 0;
    // what this page says of itself (pl), when, in the one global place; and how far that is from where its player stands at that moment. (The wall
    // clock after a whole step will not do: a message sent inside the step carries an earlier time, and was held against the step before, 600 m back.)
    const sp = __tw.net.setPresence.bind(__tw.net);
    __tw.net.setPresence = (patch) => { if (patch && patch.pl) { const O = __O.ORIGIN, q = __tw.player.position; __pub.push([performance.timeOrigin + performance.now(), patch.pl.x + O.x, patch.pl.z + O.z]); if (__pub.length > 600) __pub.shift(); __plOff = Math.max(__plOff, Math.hypot(patch.pl.x - q.x, patch.pl.z - q.z)); } return sp(patch); }; });
  return p;
};
const A = await open('host'), B = await open('guest');
const pause = (ms) => A.waitForTimeout(ms);
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and guest are in one game', h.ok && j.ok, h.code);

// each page records, after every step, what it has just told the other: the host its boat (keyed by the snapshot clock), the guest
// itself (keyed by the wall clock, which net.js stamps as `sent`)
const hostStep = () => A.evaluate(() => { __tw.advance(1 / 30); const s = __tw.crew.debug.snap, O = __O.ORIGIN, b = __tw.boat.position;
  __hist.push([s.t, b.x + O.x, b.z + O.z]); if (__hist.length > 400) __hist.shift(); return { region: __R.REGION.id, ox: O.x, oz: O.z, seq: O.seq }; });
const guestStep = () => B.evaluate(() => { __tw.advance(1 / 30); const O = __O.ORIGIN, p = __tw.player.position;
  __hist.push([performance.timeOrigin + performance.now(), p.x + O.x, p.z + O.z]); if (__hist.length > 400) __hist.shift(); return { region: __R.REGION.id, ox: O.x, oz: O.z, seq: O.seq, mode: __tw.player.mode }; });
// host -> guest: the guest's newest snapshot against the host's record for that snapshot clock
const hostToGuest = async () => {
  const g = await B.evaluate(() => { const G = __tw.crew.debug.G, s = __tw.crew.debug.buf[G.head], O = __O.ORIGIN; return G.has ? { raw: G.lastRaw, x: s.x + O.x, z: s.z + O.z } : null; });
  if (!g) return null;
  const hh = await A.evaluate((raw) => __hist.find((e) => e[0] === raw) || null, g.raw);
  return hh ? Math.hypot(g.x - hh[1], g.z - hh[2]) : null;
};
// guest -> host: the guest's pl as the host holds it (host frame) against the guest's record at the time it was sent
const guestToHost = async () => {
  const hp = await A.evaluate(() => { const i = __tw.net.peers()[0], O = __O.ORIGIN; return i && i.p && i.p.pl ? { sent: i.sent, x: i.p.pl.x + O.x, z: i.p.pl.z + O.z, away: i.away, rg: i.rg } : null; });
  if (!hp) return null;
  const gg = await B.evaluate((sent) => { let best = null; for (const e of __pub) if (e[0] <= sent) best = e; return best; }, hp.sent);
  return gg ? { d: Math.hypot(hp.x - gg[1], hp.z - gg[2]), away: hp.away, rg: hp.rg } : null;
};

// settle: host at the helm, the guest on deck, calm water, heading east
await A.evaluate(() => { __tw.weather.force('calm', { instant: true }); __tw.player.setMode('helm'); __tw.boat.heading = Math.PI / 2; __tw.boat.speed = 4; });
for (let i = 0; i < 40; i++) { await hostStep(); await guestStep(); await pause(25); }
await B.evaluate(() => __tw.crew.standAt(0, 0));
for (let i = 0; i < 30; i++) { await hostStep(); await guestStep(); await pause(25); }
ok('the guest is aboard the host boat', (await B.evaluate(() => __tw.player.mode)) === 'crew');

// carry the boat east: 100 m a frame across the home ring, then 600 m a frame on the open sea (a shift every few frames)
const ring = await A.evaluate(async () => { const { ringOf } = await import('/regions/loader.js'); return ringOf((await import('/regions/home/region.js')).default); });
await A.evaluate((x) => { __tw.boat.position.x = x; __tw.boat.position.z = -1500; }, ring - 900);
let worstHG = 0, worstGH = 0, nHG = 0, nGH = 0, differ = 0, awayAtSea = 0, lastH = null, lastG = null;
const carry = async (frames, stepM) => {
  for (let i = 0; i < frames; i++) {
    await A.evaluate((d) => { __tw.boat.position.x += d; __tw.boat.speed = 4; }, stepM);
    lastH = await hostStep(); await pause(30); lastG = await guestStep(); await pause(30);
    if (lastH.ox !== lastG.ox || lastH.oz !== lastG.oz) differ++;
    const a = await hostToGuest(); if (a != null) { worstHG = Math.max(worstHG, a); nHG++; }
    const b = await guestToHost(); if (b) { worstGH = Math.max(worstGH, b.d); nGH++; if (lastH.region === 'open' && lastG.region === 'open' && b.away) awayAtSea++; }
  }
};
await carry(30, 100);
ok('the host has left home for the open sea', lastH.region === 'open', lastH.region);
await carry(60, 600);
ok('the guest followed the host out of home (the fleet rule lets it cross)', lastG.region === 'open', lastG.region);
ok('both pages shifted their origin at least twice', lastH.seq >= 2 && lastG.seq >= 2, `host ${lastH.seq} shifts, guest ${lastG.seq}`);
ok('the two origins differed at some frames (each page shifts at its own moment)', differ > 0, `${differ} frames`);
ok('host -> guest: the boat the guest holds is where the host had her (within 0.05 m)', nHG > 50 && worstHG <= 0.05, `worst ${worstHG.toFixed(4)} m over ${nHG} frames`);
ok('guest -> host: the guest the host holds is where the guest stood (within 0.05 m)', nGH > 50 && worstGH <= 0.05, `worst ${worstGH.toFixed(4)} m over ${nGH} frames`);
const plOff = await B.evaluate(() => __plOff); ok('and what the guest says of itself is where it stands (within 0.05 m)', plOff <= 0.05, `worst ${plOff.toFixed(4)} m`);
ok('at sea together the host never reads the guest as away', awayAtSea === 0);
const fin = await B.evaluate(() => ({ host: __tw.net.hostFrame(), me: __tw.net.frame() }));
ok('the guest reads the host frame: the open sea, its own origin', fin.host && fin.host.rg === 'sea' && fin.me.rg === 'sea', JSON.stringify(fin));
console.log(errs.length ? 'ERRORS\n' + errs.slice(0, 10).join('\n') : 'no console errors');
ok('no console errors', errs.length === 0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
