// Underwater look shots (Phase 5, light and water). node --import ./tests/zone/on-index.mjs tests/dive/under5-shots.mjs <label> [--only=reef,sand] [--times=noon,dusk,night] [--depths=3,10]
// Saves p4shots/under5/<place>-<depth>m-<time>-<label>.png: the diver at 3, 10, 25 and 45 m (or just above the seabed when it is
// shallower), looking a little down, at noon, dusk and night, over the home reef, open sand and the Blue Hole.
import { open, ROOT } from './harness.mjs';
import { mkdirSync, readFileSync } from 'fs';
const OUT = ROOT + 'p4shots/under5/'; mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const opt = (k) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const only = opt('only'), times = opt('times'), depths = opt('depths');
// the reef: its crest (3 m) and the fore-reef wall below it, looking back at the reef; open sand at 50 m; the Blue Hole's eye
const PLACES = [['reef', 180, -84, -1.57], ['sand', 300, 600, 2.4], ['bluehole', -1900, -500, 0.5]];
const TIMES = [['noon', 12], ['dusk', 19.6], ['night', 23]];
const DEPTHS = [3, 10, 25, 45];
// TW_BEFORE=<dir>: serve dive.js and shared.js from that directory instead (for before/after pairs)
const B = process.env.TW_BEFORE, override = B ? { 'dive.js': readFileSync(B + '/dive.js', 'utf8'), 'shared.js': readFileSync(B + '/shared.js', 'utf8') } : {};
const h = await open('index.html', 'play=1&mute=1', { override });
h.page.setDefaultTimeout(240000);
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); });
for (const [name, px, pz, yaw] of PLACES) {
  if (only && !only.split(',').includes(name)) continue;
  for (const [tn, hour] of TIMES) {
    if (times && !times.split(',').includes(tn)) continue;
    for (const dm of DEPTHS) {
      if (depths && !depths.split(',').includes(String(dm))) continue;
      const info = await h.ev(([px, pz, yaw, dm, hour]) => {
        const tw = window.__tw, W = tw.world, P = tw.player;
        const x = px, z = pz;
        tw.weather.force('calm', { instant: true });
        const g = W.groundAt(x, z), y = Math.max(-dm, g + 1.6);
        __twTeleport(x, z, 'dive', y, yaw, 0.28);
        const put = () => { P.position.set(x, y, z); P.velocity.set(0, 0, 0); tw.state.g.time = hour / 24 * 1200; };
        for (let k = 0, calm = 0; k < 40 && calm < 3; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; put(); tw.advance(0.4); }
        put(); tw.cam.reset(yaw, 0.28); tw.cam.settle(); tw.advance(0.5); put(); tw.cam.reset(yaw, 0.28); tw.cam.settle(); tw.advance(0.1);
        return { ground: +g.toFixed(1), y: +P.position.y.toFixed(1), cam: +tw.camera.position.y.toFixed(1), under: tw.dive.under };
      }, [px, pz, yaw, dm, hour]);
      await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await h.page.screenshot({ path: `${OUT}${name}-${String(dm).padStart(2, '0')}m-${tn}-${label}.png`, timeout: 240000 });
      const st = await h.ev(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, dive: { ...__tw.dive.stats } }; });
      console.log(name, dm, tn, JSON.stringify(info), JSON.stringify(st));
    }
  }
}
await h.close();
