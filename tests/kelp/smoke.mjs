import { open } from '../zone/harness.mjs';
const h = await open('index-kelp.html', 'play=1&hour=11');
const r = await h.ev(() => {
  const tw = window.__tw, K = tw.kelp; tw.freeze = true;
  const out = { clearings: K.clearings.map((c) => [c.id, Math.round(c.x), Math.round(c.z), Math.round(c.g), Math.round(c.r)]), items: K.items.map((i) => [i.id, Math.round(i.x), Math.round(i.y), Math.round(i.z)]),
    places: K.places.map((p) => [p.id, Math.round(p.x), Math.round(p.z)]), otter: K.otter.raft };
  const c = K.clearings[0];
  window.__twTeleport(c.x + 30, c.z, 'dive', -8, 0);
  const t0 = performance.now(); tw.advance(2); out.adv2 = performance.now() - t0;
  out.stats = JSON.parse(JSON.stringify(K.stats)); out.measure = K.measure();
  out.bw = JSON.parse(JSON.stringify(tw.bluewater.stats));
  out.dens = K.density(tw.player.position.x, tw.player.position.z);
  return out;
});
console.log(JSON.stringify(r, null, 1)); console.log(h.errors); await h.close();
