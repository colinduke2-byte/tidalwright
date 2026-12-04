// node tests/wreck/shots.mjs [names] : screenshots of the wreck interiors, each with the dive light off and on
// (p4shots/wreck/<name>-dark.png, <name>-light.png); outside views once.
import { open, ROOT } from '../zone/harness.mjs';
const only = process.argv[2] || '';
const h = await open('index-wreck.html', 'play=1&hour=11&dl=1&dlon=0');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const WZ = { x: 3100, z: -3200 };
const near = { galleon: [WZ.x + 150, WZ.z - 40], schooner: [WZ.x - 60, WZ.z - 250], 'steamer-bow': [WZ.x - 230, WZ.z + 110], 'steamer-stern': [WZ.x - 230, WZ.z + 110], ancient: [WZ.x + 40, WZ.z + 320] };
// [name, section, local x, y, z, local yaw (0 = toward the bow), pitch, both lights?]
const VIEWS = [
  ['galleon-hold', 'galleon', 0.3, 1.9, -4.5, 0, -0.15, true],
  ['galleon-gundeck', 'galleon', -0.6, 3.75, 2.0, 0, -0.1, true],
  ['galleon-cabin', 'galleon', 0.1, 3.75, -9.0, Math.PI, -0.2, true],
  ['galleon-outside', 'galleon', 9, 4.5, -2, -Math.PI / 2 - 0.4, -0.25, false],
  ['schooner-hold', 'schooner', 0, 1.9, -3.5, 0, -0.1, true],
  ['schooner-locker', 'schooner', 0.3, 1.6, 5.0, 0, -0.2, true],
  ['steamer-hold', 'steamer-bow', 0, 3.2, 5.0, 0, 0.1, true],
  ['steamer-engine', 'steamer-stern', 1.6, 3.6, -1.8, Math.PI, -0.15, true],
  ['steamer-tunnel', 'steamer-stern', 0, 2.7, -12.2, Math.PI, -0.05, true],
  ['ancient-outside', 'ancient', 5, 3.6, -5, -0.8, -0.35, false],
  ['home-swimthrough', 'home', 0, 1.4, -6.5, 0, -0.05, false],
  ['plane-outside', 'plane', 7, 2.6, -7, -0.6, -0.15, false],
  ['plane-cockpit', 'plane', 0, 1.9, -1.0, 0, -0.1, true],
  ['sub-outside', 'sub', 9, 5, 8, -2.2, -0.2, false],
  ['sub-control', 'sub', -0.6, 1.9, 5.0, 0, -0.1, true],
  ['sub-torpedo', 'sub', 0, 1.9, 13.5, 0, -0.05, true],
  ['sub-tower', 'sub', 0, 6.9, 5.0, Math.PI, 0.3, true],
];
for (const [name, id, x, y, z, yaw, pitch, both] of VIEWS) {
  if (only && !only.split(',').some((o) => name.includes(o))) continue;
  const info = await h.ev(async ([name, id, x, y, z, yaw, pitch, C]) => {
    const W = __tw.wrecks; let s = W.sections.find((q) => q.id === id);
    if (!s && C) { __twTeleport(C[0] + 25, C[1], 'dive', -8); __tw.advance(3); s = W.sections.find((q) => q.id === id); }
    if (!s) return { err: 'no section' };
    if (s.state !== 'live') { __twTeleport(s.cx + 20, s.cz, 'dive', s.cy + 3); __tw.advance(1); W.buildNow(s.cx, s.cz, 5); }
    const V = __tw.player.position.constructor, w = new V(x, y, z).applyMatrix4(s.M), hd = Math.atan2(s.M.elements[8], s.M.elements[10]), wy = yaw + hd;
    __twTeleport(w.x, w.z, 'dive', w.y, wy, pitch); __tw.boat.position.set(w.x + 80, 0, w.z + 80);
    __tw.life.reset?.(__tw.player.position);
    __tw.advance(1.5); __tw.player.position.copy(w); __tw.player.velocity.set(0, 0, 0); __tw.cam.reset(wy, pitch); __tw.cam.settle(); __tw.advance(0.3);
    const l = __tw.player.position.clone().applyMatrix4(s.Mi);
    return { dark: +W.darkness.toFixed(2), local: [l.x, l.y, l.z].map((v) => +v.toFixed(2)), depth: +(-__tw.player.position.y).toFixed(1) };
  }, [name, id, x, y, z, yaw, pitch, near[id] || null]);
  const stat = async () => h.ev(() => { const i = __tw.renderer.info.render; return `${i.calls} calls ${i.triangles} tris`; });
  if (both) {
    await h.ev(() => { __tw.dive.light.on = false; __tw.advance(0.4); });
    await h.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: ROOT + `p4shots/wreck/${name}-dark.png` });
    const a = await stat();
    await h.ev(() => { __tw.dive.light.on = true; __tw.advance(0.4); });
    await h.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: ROOT + `p4shots/wreck/${name}-light.png` });
    await h.ev(() => { __tw.dive.light.on = false; });
    console.log(name, JSON.stringify(info), a);
  } else {
    await h.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: ROOT + `p4shots/wreck/${name}.png` });
    console.log(name, JSON.stringify(info), await stat());
  }
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
