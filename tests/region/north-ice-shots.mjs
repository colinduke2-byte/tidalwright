// Pictures of the cold north's ice (Phase 13 task 2.2) -> p13shots/ice/. One headless browser, a few minutes on software GL, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-ice-shots.mjs [names,comma]
// berg-near (a big berg from the water, 90 m off), berg-under (its keel from a diver at 14 m), berg-boat (from the helm of a boat
// lying off it), bergs-fjord (up the fjord from 700 m below a berg, with bergs-fjord-off: the same with the ice hidden),
// calving-fall, calving-wave and calving-wave-off (at the Ice Wall, the wave 12 s on, then the same with the ice hidden).
// Prints each picture's draw calls and triangles, the near models built, and any console errors.
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p13shots/ice/';
mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || '';
const want = (n) => !only || only.split(',').some((o) => n.includes(o));
const { default: P } = await import('../../regions/north/region.js');
const S = P.sites;
const h = await open('index.html', `region=north&hour=11&mute=1&x=${S.harbour.x.toFixed(1)}&z=${S.harbour.z.toFixed(1)}`, { width: 1280, height: 720 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 }).catch(() => {});
const shot = async (name) => {
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: OUT + name + '.png' });
  const r = await h.ev(() => { const I = __tw.regionLoader.regions.get('north').sys.ice, c = __tw.camera.position; return { near: I.bergs.filter((b) => b.near).length, nearest: Math.round(Math.min(...I.bergs.map((b) => Math.hypot(b.x - c.x, b.z - c.z)))), show: I.show }; });
  console.log(`${OUT}${name}.png  ${JSON.stringify(r)}`);
};
// the biggest berg out in the fjord, not on the Sill
const pick = () => h.ev(() => { const I = __tw.regionLoader.regions.get('north').sys.ice; return I.bergs.filter((b) => !b.grounded && b.s > 1200 && b.s < 5500 && b.m > 0.5).map((b) => ({ ...b, L: I.clock.spec(b.k).L, H: I.clock.spec(b.k).H })).sort((a, b) => b.L * b.m - a.L * a.m)[0]; });
await h.adv(1);
console.log('state', JSON.stringify(await h.ev(() => { const R = __tw.regionLoader.regions.get('north'), I = R && R.sys && R.sys.ice; return { st: __tw.regionLoader.state, sys: !!(R && R.sys), parts: R && R.sys ? Object.keys(R.sys.parts) : null, n: I ? I.bergs.length : null, ss: I ? I.bergs.map((b) => [b.k, Math.round(b.s), +b.m.toFixed(2), b.grounded]) : null }; })), h.errors.slice(0, 5));
let b = await pick();
console.log('berg', JSON.stringify(b));
const toward = (x, z) => Math.atan2(b.x - x, b.z - z);
const settle = async (x, z, mode, y, yaw, pitch) => { for (let i = 0; i < 6; i++) await h.go(x, y, z, yaw, pitch, 1.2, mode); };   // (its near model builds over a few frames)
if (want('berg-near')) { const x = b.x + 90, z = b.z + 25; await settle(x, z, 'swim', 0, toward(x, z), 0.02); await shot('berg-near'); }
if (want('berg-under')) { b = await pick(); const x = b.x - 26 - b.L * b.m * 0.6, z = b.z + 8; await settle(x, z, 'dive', -14, toward(x, z), -0.32); await shot('berg-under'); }
if (want('berg-boat')) {
  b = await pick();
  await h.ev(([bx, bz, L]) => { const tw = __tw, x = bx - 70 - L * 0.5, z = bz - 40; __twTeleport(x, z, 'helm', null, Math.atan2(bx - x, bz - z), 0.05); tw.boat.position.set(x, 0, z); tw.boat.heading = Math.atan2(bx - x, bz - z) - 0.5; tw.boat.speed = 0; for (let i = 0; i < 8; i++) tw.advance(0.5); }, [b.x, b.z, b.L]);
  await shot('berg-boat');
}
const hideIce = (on) => h.ev((on) => __tw.regionLoader.regions.get('north').sys.ice.hide(on), on);
if (want('bergs-fjord')) {
  b = await pick(); const F = P.ice.fjord, at = F.at(Math.max(300, b.s - 700), 0), x = at.x, z = at.z;
  await settle(x, z, 'swim', 0, toward(x, z), 0.0); await shot('bergs-fjord');
  await hideIce(true); await h.go(x, 0, z, toward(x, z), 0.0, 0.2, 'swim'); await shot('bergs-fjord-off'); await hideIce(false);
}
if (want('calving')) {
  const F = P.ice.fjord, front = F.at(F.len - 12, 0), x = front.x - F.d.x * 420, z = front.z - F.d.z * 420, yaw = Math.atan2(F.d.x, F.d.z);
  const c = await h.ev(() => { const tw = __tw, I = tw.regionLoader.regions.get('north').sys.ice, now = (tw.state.g.day - 1) * 1200 + tw.state.g.time; let j = Math.ceil(now / I.clock.every); while (I.clock.calving(j).t < now + 10) j++; return I.clock.calving(j); });
  await settle(x, z, 'swim', 0, yaw + 0.25 * Math.sign(c.u || 1) * 0, 0.02);
  await h.ev(([t]) => { const tw = __tw; tw.state.g.time = t - (tw.state.g.day - 1) * 1200; }, [c.t + 3.2]);
  await h.go(x, 0, z, yaw, 0.02, 0.4, 'swim'); await shot('calving-fall');
  await h.ev(([t]) => { const tw = __tw; tw.state.g.time = t - (tw.state.g.day - 1) * 1200; }, [c.t + 5 + 12]);
  await h.go(x, 0, z, yaw, 0.06, 0.2, 'swim'); await shot('calving-wave');
  await hideIce(true); await h.go(x, 0, z, yaw, 0.06, 0.05, 'swim'); await shot('calving-wave-off'); await hideIce(false);
}
await h.close();
