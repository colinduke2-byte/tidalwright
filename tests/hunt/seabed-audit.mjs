// Fish and seabed audit (bug hunt): at several dive sites and hours, list animals that sit below the seabed (sunk) or float well above it
// while resting. node --import ./tests/zone/on-index.mjs tests/hunt/seabed-audit.mjs
import { open } from '../dive/harness.mjs';
const h = await open('index-dive.html', 'play=1&hour=11&mute=1');
h.page.setDefaultTimeout(180000);
await h.ev(() => { __tw.noRender = true; });
const sites = await h.ev(() => { const w = __tw.world, S = [{ n: 'reef', x: w.reef.x, z: w.reef.z, y: -4 }, { n: 'wreck', x: w.wreck.x, z: w.wreck.z, y: -9 }, { n: 'galleon', x: 3228, z: -3244, y: -14 }, { n: 'deep', x: -1200, z: 5585, y: -34 }];
  for (const k of (__tw.kelp.sites ?? [])) S.push({ n: k.id, x: k.x, z: k.z, y: -6 });
  return S; });
console.log(JSON.stringify(sites.map((s) => s.n)));
for (const hour of [6, 11, 18, 23]) {
  await h.ev((hr) => { __tw.state.g.time = hr / 24 * 1200; }, hour);
  for (const s of sites) {
    const r = await h.ev((s) => {
      __twTeleport(s.x, s.z, 'dive', s.y, 0, 0.2); __tw.life.reset?.(__tw.player.position); __tw.advance(4);
      const P = __tw.player.position, g = __tw.world.groundAt, out = { n: 0, sunk: [], low: [] };
      for (const f of __tw.life.fishNear(P.x, P.y, P.z, 45)) { out.n++; const d = f.y - g(f.x, f.z);
        if (d < -0.08) out.sunk.push(`${f.species.name} ${f.species.family} len ${f.length.toFixed(2)} d ${d.toFixed(2)}`);
      }
      out.sunk = out.sunk.slice(0, 8); return out; }, s);
    console.log(hour, s.n, 'fish', r.n, 'sunk', r.sunk.length, JSON.stringify(r.sunk));
  }
}
await h.close();
