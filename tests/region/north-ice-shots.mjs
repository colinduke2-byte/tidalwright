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
if (want('berg-near')) {   // 60 m off its side, at about 11:00, the next berg up or down the fjord standing beyond it a little to one side
  const o2 = await h.ev(([k]) => { const I = __tw.regionLoader.regions.get('north').sys.ice; return I.bergs.filter((q) => q.k !== k && q.m > 0.3).map((q) => ({ x: q.x, z: q.z, k: q.k })); }, [b.k]);
  const other = o2.sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
  const ux = b.x - other.x, uz = b.z - other.z, ul = Math.hypot(ux, uz), a = 0.3, dx = (ux * Math.cos(a) - uz * Math.sin(a)) / ul, dz = (ux * Math.sin(a) + uz * Math.cos(a)) / ul, d = 60 + b.L * b.m * 0.5;
  const x = b.x + dx * d, z = b.z + dz * d;
  console.log('near', JSON.stringify({ k: b.k, type: await h.ev(([k]) => __tw.regionLoader.regions.get('north').sys.ice.clock.spec(k).type, [b.k]), other: other.k, otherD: Math.round(ul), d: Math.round(d) }));
  await settle(x, z, 'swim', 0, toward(x, z), 0.0); await shot('berg-near');
}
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
  // the next fall, seen from 320 m out in front of where it comes down (a little in toward the fjord's middle), looking at its foot
  const F = P.ice.fjord;
  const c = await h.ev(() => { const tw = __tw, I = tw.regionLoader.regions.get('north').sys.ice, now = (tw.state.g.day - 1) * 1200 + tw.state.g.time; let j = Math.ceil(now / I.clock.every); while (I.clock.calving(j).t < now + 10) j++; return I.clock.calving(j); });
  const faceS = F.len - P.ice.front.out(c.u), foot = F.at(faceS - 2, c.u), cp = F.at(faceS - 320, c.u * 0.6), x = cp.x, z = cp.z, yaw = Math.atan2(foot.x - x, foot.z - z);
  console.log('fall', JSON.stringify({ j: c.j, u: +c.u.toFixed(0), out: +P.ice.front.out(c.u).toFixed(1) }));
  await settle(x, z, 'swim', 0, yaw, 0.02);
  await h.ev(([t]) => { const tw = __tw; tw.state.g.time = t - (tw.state.g.day - 1) * 1200; }, [c.t + 3.2]);
  await h.go(x, 0, z, yaw, 0.02, 0.4, 'swim'); await shot('calving-fall');
  await h.ev(([t]) => { const tw = __tw; tw.state.g.time = t - (tw.state.g.day - 1) * 1200; }, [c.t + 5 + 9]);
  await h.go(x, 0, z, yaw, 0.06, 0.2, 'swim'); await shot('calving-wave');
  console.log('ring', JSON.stringify(await h.ev(() => { const tw = __tw, g = tw.regionLoader.regions.get('north').sys.ice.group, m = g.getObjectByName('north-ice-wave'), p = m.geometry.attributes.position, c = tw.camera;
    let lo = 1e9, hi = -1e9, clip = 0, near = null; const v = new tw.camera.position.constructor();
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < -30) { clip++; continue; } lo = Math.min(lo, y); hi = Math.max(hi, y); v.set(p.getX(i), y, p.getZ(i)); const d = v.distanceTo(c.position); if (!near || d < near.d) { v.project(c); near = { d: Math.round(d), sx: Math.round((v.x + 1) * 640), sy: Math.round((1 - v.y) * 360), y: +y.toFixed(2) }; } }
    return { visible: m.visible, parent: !!m.parent, groupVisible: g.visible, n: p.count, clip, lo: +lo.toFixed(2), hi: +hi.toFixed(2), near, mat: m.material.type, sea: tw.ocean && tw.ocean.heightAt ? +tw.ocean.heightAt(c.position.x, c.position.z, tw.clock ? tw.clock.t : 0).toFixed(2) : null }; })));
  await hideIce(true); await h.go(x, 0, z, yaw, 0.06, 0.05, 'swim'); await shot('calving-wave-off'); await hideIce(false);
}
await h.close();
