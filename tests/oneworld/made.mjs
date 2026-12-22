// The far islands as made, in their packages' own metres (places.js with the regions apart): heights over each island's disc, for layout-node.mjs.
//   node tests/oneworld/made.mjs   writes Float32 heights to stdout, island after island (coral, north), a grid of 193 by 193 at r / 60
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
globalThis.TW_ONEWORLD = 0;
const T = await import('../../terrain.js'), out = [];
for (const r of ['coral', 'north']) {
  const lay = await import(`../../regions/${r}/layout.js`), sb = await import(`../../regions/${r}/seabed.js`), ks = {};
  for (const I of lay.ISLANDS) ks[I.kind] = await import(`../../regions/${r}/islands/${I.kind}.js`);
  const f = T.createField({ kinds: ks, islands: lay.ISLANDS, seabed: sb.seabed, zones: lay.ZONES, mods: false });
  for (const I of lay.ISLANDS) for (let i = -96; i <= 96; i++) for (let j = -96; j <= 96; j++) out.push(f.meshHeight(I.x + i * I.r / 60, I.z + j * I.r / 60));
}
process.stdout.write(Buffer.from(new Float32Array(out).buffer), () => process.exit(0));
