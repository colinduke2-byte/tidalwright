// node tests/wreck/probe.mjs <section> x y z : which collider part is nearest a local point (debugging)
import { open } from '../zone/harness.mjs';
const [id, x, y, z] = [process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5]];
const h = await open('index-wreck.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const r = await h.ev(([id, x, y, z]) => {
  const W = __tw.wrecks; let s = W.sections.find((q) => q.id === id);
  const WZ = { x: 3100, z: -3200 }, C = { galleon: [WZ.x + 150, WZ.z - 40], schooner: [WZ.x - 60, WZ.z - 250], 'steamer-bow': [WZ.x - 230, WZ.z + 110], 'steamer-stern': [WZ.x - 230, WZ.z + 110] }[id];
  if (!s && C) { __twTeleport(C[0] + 25, C[1], 'dive', -8); __tw.advance(3); s = W.sections.find((q) => q.id === id); }
  __twTeleport(s.cx + 25, s.cz, 'dive', s.cy + 4); __tw.advance(1); W.buildNow(s.cx, s.cz, 5);
  return W._probe(s, x, y, z);
}, [id, x, y, z]);
console.log(JSON.stringify(r, null, 1));
await h.close();
