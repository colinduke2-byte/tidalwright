// Shark test helpers: open index-shark.html through the zone harness (no web server needed), screenshots to p4shots/shark/.
import { open as zopen, ROOT } from '../zone/harness.mjs';
import { join } from 'path';
export const OUT = join(ROOT, 'p4shots/shark/');
export async function open(query = 'play=1&hour=11&mute=1', page = process.env.PAGE || 'index-shark.html', size = { width: 1280, height: 720 }) {
  const h = await zopen(page, query, size);
  h.adv = (s) => h.page.evaluate((s) => __tw.advance(s), s);
  h.shot = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + name + '.png' }); };
  /** Find water of about `depth` metres near (x, z): returns { x, z, g }. */
  h.findWater = (x, z, depth, r = 400) => h.page.evaluate(([x, z, depth, r]) => {
    let best = null, bd = 1e9;
    for (let d = 0; d <= r; d += 20) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = __tw.world.groundAt(px, pz); const e = Math.abs(-g - depth) + d * 0.002; if (e < bd) { bd = e; best = { x: px, z: pz, g }; } }
    return best;
  }, [x, z, depth, r]);
  return h;
}
