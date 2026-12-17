// Pictures of the cold north's wreck, cairns and discs (Phase 13 task 2.6), for a look by eye. One headless browser, a few minutes on
// software GL, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-story-shots.mjs [dir] [names,comma]
// Writes to dir (default p13shots/story/): wreck-under (the Kenwyn from a diver about 15 m off her side), wreck-bow (her bow half from
// above and ahead), cairn-<id>-boat (each cairn on its shore from the helm of a boat lying about 60 m off), cairn-sky-near (the sky
// cairn from a swimmer below it), disc-ravenhithe (the hall door from a walker), disc-kenwyn and disc-kelpsound (from a diver above).
// Prints each picture's draw calls and triangles and any console errors.
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = (process.argv[2] || ROOT + 'p13shots/story').replace(/\/?$/, '/');
mkdirSync(OUT, { recursive: true });
const only = process.argv[3] || '';
const want = (n) => !only || only.split(',').some((o) => n.includes(o));
const { default: P } = await import('../../regions/north/region.js');
const { shoreAt } = await import('../../regions/north/story.js');
const S = P.sites, W = P.atlas.wrecks[0];
const h = await open('index.html', `region=north&hour=11&mute=1&x=${S.harbour.x.toFixed(1)}&z=${S.harbour.z.toFixed(1)}`, { width: 1280, height: 720 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 }).catch(() => {});
await h.adv(1);
const shot = async (name, at = null) => {
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: OUT + name + '.png' });
  const r = await h.ev((at) => { const i = __tw.renderer.info.render, c = __tw.camera.position; const v = at ? new __tw.camera.position.constructor(at[0], at[1], at[2]).project(__tw.camera) : null; return { see: v ? [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(3)] : null, calls: i.calls, tris: i.triangles, cam: [+c.x.toFixed(1), +c.y.toFixed(1), +c.z.toFixed(1)], mode: __tw.player.mode, prompt: __tw.player.prompt }; }, at);
  console.log(`${OUT}${name}.png  ${JSON.stringify(r)}`);
};
const yawTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const settle = async (x, y, z, yaw, pitch, mode, n = 6) => { for (let i = 0; i < n; i++) await h.go(x, y, z, yaw, pitch, 1.0, mode); };

if (want('wreck')) {
  // abeam on her starboard side, 15 m off her centre, a little above her deck, looking at her
  const sx = W.x + Math.cos(W.heading) * 15, sz = W.z - Math.sin(W.heading) * 15;
  await settle(sx, -22, sz, yawTo(sx, sz, W.x, W.z), 0.3, 'dive', 10); await shot('wreck-under');
  const bx = W.x + Math.sin(W.heading) * 30 + Math.cos(W.heading) * 6, bz = W.z + Math.cos(W.heading) * 30 - Math.sin(W.heading) * 6;
  await settle(bx, -20, bz, yawTo(bx, bz, W.x + Math.sin(W.heading) * 10, W.z + Math.cos(W.heading) * 10), 0.5, 'dive'); await shot('wreck-bow');
}
const boatAt = (x, z, yaw, tx, tz) => h.ev(([x, z, yaw, tx, tz]) => {   // the boat lies to her anchor: turn the helm view (cam.turn) until it looks at (tx, tz)
  const tw = __tw, d = new tw.camera.position.constructor();
  __twTeleport(x, z, 'helm', null, yaw, 0.04); tw.boat.position.set(x, 0, z); tw.boat.heading = yaw; tw.boat.speed = 0; for (let i = 0; i < 40; i++) tw.advance(0.1);
  for (let k = 0; k < 6; k++) {
    tw.camera.getWorldDirection(d); const c = tw.camera.position, want = Math.atan2(tx - c.x, tz - c.z), have = Math.atan2(d.x, d.z);
    tw.cam.turn(-Math.atan2(Math.sin(want - have), Math.cos(want - have)), 0); for (let i = 0; i < 4; i++) tw.advance(0.05);
  } }, [x, z, yaw, tx, tz]);
const top = (c) => h.ev(([id]) => { const C = __tw.regionLoader.regions.get('north').sys.cairns.sites.find((q) => q.id === id); return [C.x, C.top, C.z]; }, [c.id]);
for (const c of P.story.cairns) {
  if (!want('cairn')) break;
  const b = shoreAt(c.s, c.side, -45), y = yawTo(b.x, b.z, c.x, c.z);
  if (want('boat')) { await boatAt(b.x, b.z, y, c.x, c.z); await shot(`cairn-${c.id}-boat`, await top(c)); }
  if (c.id === 'sky' && want('near')) { const q = shoreAt(c.s, c.side, -14); await settle(q.x, 0, q.z, yawTo(q.x, q.z, c.x, c.z), -0.45, 'swim', 4); await h.ev(() => { __tw.cam.turn(0, -0.3); for (let i = 0; i < 6; i++) __tw.advance(0.05); }); await shot('cairn-sky-near', await top(c)); }
}
for (const d of P.discs) {
  if (!want('disc')) break;
  const s = d.site;
  if (s.land) {   // a walker 4 m off, beside the line from the door to the disc, the view turned a little so the walker does not hide it
    const door = P.town.hall.door, a = Math.atan2(s.x - door.x, s.z - door.z) + 0.7, x = s.x + Math.sin(a) * 4, z = s.z + Math.cos(a) * 4, yw = yawTo(x, z, s.x, s.z) + 0.35;
    await settle(x, 0, z, yw, 0.6, 'walk', 4);
    await h.ev(([y]) => { __tw.cam.reset(y, 0.6); for (let i = 0; i < 6; i++) __tw.advance(0.05); }, [yw]);
  } else {   // a diver 2.5 m above the floor and 4 m off, the view turned a little so the diver does not hide it
    const x = s.x + 4, z = s.z + 1, yw = yawTo(x, z, s.x, s.z) + 0.3, gy = await h.ev(([x, z]) => __tw.world.groundAt(x, z), [x, z]);
    for (let k = 0; k < 2; k++) { await settle(x, gy + 2.5, z, yw, 0.45, 'dive', 4); await new Promise((r) => setTimeout(r, 1500)); }
  }
  await new Promise((r) => setTimeout(r, 1500));   // discs.js places in frame(), the page's own frames
  const rec = await h.ev(([id]) => __tw.discs.sites().find((q) => q.id === id), [d.id]);
  console.log(`disc ${d.id}: ${JSON.stringify(rec)}`);
  await shot(`disc-${d.id}`, rec ? [rec.x, rec.y, rec.z] : null);
}
console.log(h.errors.length ? `console errors: ${h.errors.slice(0, 5).join(' | ')}` : 'no console errors');
await h.close();
