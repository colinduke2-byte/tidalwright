// Pictures of the cold north's pack ice (Phase 13 task 3.3) -> p13shots/pack/. One headless browser, a few minutes on software GL, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-pack-shots.mjs [names,comma]
// pack-mouth (from the fjord boat's helm at the lead's mouth, looking up the lead), pack-air (the field from 300 m up, looking up the
// fjord to the Ice Wall), pack-lead (the fjord boat in the lead, seen from above her quarter), pack-off (pack-mouth with the ice
// hidden). Prints each picture's draw calls and triangles, the pack's tiles drawn near and far, and any console errors.
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p13shots/pack/';
mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || '';
const want = (n) => !only || only.split(',').some((o) => n.includes(o));
const { default: P } = await import('../../regions/north/region.js');
const S = P.sites;
const h = await open('index.html', `region=north&hour=11&mute=1&yard=fjordboat&x=${S.packIce.x.toFixed(1)}&z=${S.packIce.z.toFixed(1)}`, { width: 1280, height: 720 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 }).catch(() => {});
await h.ev(() => { const tw = window.__tw; tw.weather.force && tw.weather.force('calm', { instant: true }); });
const ice = 'window.__tw.regionLoader.regions.get("north").sys.ice';
const info = () => h.ev((ice) => { const I = eval(ice), p = I.pack, i = window.__tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, near: p.tiles.filter((t) => t.nearOn).length, far: p.tiles.filter((t) => t.visible && !t.nearOn).length, packTris: p.tiles.reduce((a, t) => a + (t.visible ? (t.nearOn ? t.tris[0] : t.tris[1]) : 0), 0), drag: +p.drag.toFixed(2) }; }, ice);
const shot = async (name) => {
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: OUT + name + '.png' });
  console.log(`${OUT}${name}.png  ${JSON.stringify(await info())}`);
};
// the pack's plan and the tiles near the place, built (the ledger's slices, as in play)
const ready = async (x, z) => {
  for (let i = 0; i < 400; i++) {
    const done = await h.ev(([ice, x, z]) => { const tw = window.__tw, I = eval(ice), p = I.pack; tw.advance(0.1); return !!p.floes && p.tiles.every((t) => t.far || t.d > 9000) && p.tiles.filter((t) => t.d < 420).every((t) => t.near); }, [ice, x, z]);
    if (done) return true;
  }
  return false;
};
const PL = await h.ev(async () => { const I = window.__tw.regionLoader.regions.get('north').sys.ice, K = I.pack.plan; const s0 = K.edgeS(K.leadU(K.K.s)) - 60, s1 = 5600; const a = K.F.at(s0, K.leadU(s0)), b = K.F.at(s0 + 60, K.leadU(s0 + 60)), c = K.F.at(s1, K.leadU(s1)), c2 = K.F.at(s1 + 30, K.leadU(s1 + 30)); return { s0, a, b, c, c2, air: K.F.at(5250, -420), look: K.F.at(6300, 0) }; });
const helm = async (p, q, pitch = 0.06, secs = 3) => {
  await h.ev(([p, q, pitch]) => { const tw = window.__tw, yaw = Math.atan2(q.x - p.x, q.z - p.z); __twTeleport(p.x, p.z, 'helm', null, yaw, pitch); tw.boat.position.set(p.x, 0, p.z); tw.boat.heading = yaw; tw.boat.speed = 0; tw.advance(0.5); tw.cam.reset(yaw, pitch); tw.cam.settle(); }, [p, q, pitch]);
  await ready(p.x, p.z);
  await h.ev(([p, q, pitch, secs]) => { const tw = window.__tw, yaw = Math.atan2(q.x - p.x, q.z - p.z); tw.boat.position.set(p.x, 0, p.z); tw.boat.heading = yaw; tw.boat.speed = 0; tw.cam.reset(yaw, pitch); tw.cam.settle(); tw.advance(secs); }, [p, q, pitch, secs]);
};
if (want('pack-mouth')) { await helm(PL.a, PL.b, 0.08); await shot('pack-mouth'); }
if (want('pack-off')) { await h.ev((ice) => eval(ice).hide(true), ice); await h.adv(0.2); await shot('pack-off'); await h.ev((ice) => eval(ice).hide(false), ice); }
if (want('pack-lead')) {
  await helm(PL.c, PL.c2, 0.06);
  await h.ev(([ice, p, q]) => { const tw = window.__tw, yaw = Math.atan2(q.x - p.x, q.z - p.z) + 2.3; tw.cam.reset(yaw, 0.5); tw.cam.settle(); tw.advance(0.3); }, [ice, PL.c, PL.c2]);
  await shot('pack-lead');
}
if (want('pack-air')) {
  await helm(PL.c, PL.c2, 0.06, 1);
  await h.ev(([ice, a, l]) => { const tw = window.__tw, I = eval(ice); tw.camera.position.set(a.x, 300, a.z); tw.camera.lookAt(l.x, 0, l.z); tw.camera.updateMatrixWorld(); for (let i = 0; i < 3; i++) I.update(0); }, [ice, PL.air, PL.look]);
  for (let i = 0; i < 80; i++) { const n = await h.ev(([ice, a, l]) => { const tw = window.__tw, I = eval(ice); tw.camera.position.set(a.x, 300, a.z); tw.camera.lookAt(l.x, 0, l.z); I.update(0.05); return I.pack.tiles.filter((t) => t.d < 420 && !t.near).length; }, [ice, PL.air, PL.look]); if (!n) break; }
  await h.ev(([ice, a, l]) => { const tw = window.__tw; tw.camera.position.set(a.x, 300, a.z); tw.camera.lookAt(l.x, 0, l.z); }, [ice, PL.air, PL.look]);
  await shot('pack-air');
}
await h.close();
