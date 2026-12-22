// Heights of the far regions as made (each in its own metres), at given places: node tests/oneworld/made-at.mjs '{"coral":[[x,z],…],"north":[…]}' prints JSON.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
globalThis.TW_ONEWORLD = 0;
const T = await import('../../terrain.js'), want = JSON.parse(process.argv[2]), out = {};
for (const r of Object.keys(want)) {
  const lay = await import(`../../regions/${r}/layout.js`), sb = await import(`../../regions/${r}/seabed.js`), ks = {};
  for (const I of lay.ISLANDS) ks[I.kind] = await import(`../../regions/${r}/islands/${I.kind}.js`);
  const f = T.createField({ kinds: ks, islands: lay.ISLANDS, seabed: sb.seabed, zones: lay.ZONES, mods: false });
  out[r] = want[r].map(([x, z]) => f.meshHeight(x, z));
}
process.stdout.write(JSON.stringify(out));
