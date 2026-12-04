// node tests/zone/budget.mjs : at each zone spot, renders one frame and splits renderer.info by top-level scene group
// (rendering each group alone), so the zones' share of triangles and draw calls is known.
import { open } from './harness.mjs';
const h = await open('index-zone.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const SPOTS = [
  ['kelp dive', -3924, -1640, 'dive', -6, 0.4], ['galleon dive', 3224, -3244, 'dive', -14, 1.6], ['trawler dive', 3386, -2978, 'dive', -15, -1.2],
  ['flats swim', 1916, 2200, 'dive', -1.2, 0.5], ['open helm', 1200, 1500, 'helm', null, 0.6], ['atoll dive', 2456, -1180, 'dive', -5, 0.6],
];
for (const [name, x, z, mode, y, yaw] of SPOTS) {
  const r = await h.ev(([x, z, mode, y, yaw]) => {
    __twTeleport(x, z, mode, y, yaw); __tw.life.reset(__tw.player.position); __tw.advance(5);
    __tw.cam.reset(yaw, null); __tw.cam.settle(); __tw.advance(0.5);
    const R = __tw.renderer, S = __tw.scene, C = __tw.camera;
    R.info.autoReset = false;
    R.info.reset(); R.render(S, C); const all = [R.info.render.calls, R.info.render.triangles], per = {};
    const kids = S.children.filter((o) => o.visible);
    for (const o of kids) {
      if (o.isLight) continue;
      for (const k of kids) k.visible = (k === o) || !!k.isLight;
      R.info.reset(); R.render(S, C);
      const c = R.info.render.calls, t = R.info.render.triangles, key = o.name || o.type;
      if (c) { per[key] = per[key] || [0, 0]; per[key][0] += c; per[key][1] += t; }
    }
    for (const k of kids) k.visible = true;
    R.info.autoReset = true;
    const top = Object.entries(per).sort((a, b) => b[1][1] - a[1][1]).slice(0, 8).map(([k, v]) => `${k}:${v[0]}c/${Math.round(v[1] / 1000)}k`);
    return { all: `${all[0]} calls, ${Math.round(all[1] / 1000)}k tris`, zones: per['tw-zones'] ?? [0, 0], top: top.join(' ') };
  }, [x, z, mode, y, yaw]);
  console.log(name, JSON.stringify(r));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
