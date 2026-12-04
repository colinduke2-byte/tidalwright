// Seafloor test helpers: open index-geo.html through the zone harness, teleport, settle, shoot.
import { open as open0, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
import { join } from 'path';
export const OUT = join(ROOT, 'p4shots/geo/'); mkdirSync(OUT, { recursive: true });
export async function open(query = 'play=1', page = 'index-geo.html') {
  const h = await open0(page, query);
  h.go = async (x, z, y, yaw = 0, pitch = 0, mode = 'dive', settle = 2) => {
    await h.ev(async ([x, z, y, yaw, pitch, mode, settle]) => {
      const tw = window.__tw; tw.freeze = true;
      window.__twTeleport(x, z, mode, y, yaw, -pitch);
      if (tw.seafloor) tw.seafloor.buildNow(x, z, y);
      for (let i = 0; i < 40; i++) { tw.advance(settle / 40); await new Promise((r) => setTimeout(r, 30)); if (tw.seafloor) tw.seafloor.buildNow(x, z, y); }
      window.__twTeleport(x, z, mode, y, yaw, -pitch); tw.advance(0.05);
    }, [x, z, y, yaw, pitch, mode, settle]);
  };
  h.snap = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + name + '.png' }); };
  return h;
}
