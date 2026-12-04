// Headless height field (node): the same field the game builds, without the home island's exact terrain.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
export async function loadField() {
  const T = await import('../../terrain.js');
  const kinds = {};
  for (const k of ['atoll', 'volcano', 'mangrove', 'cliffs', 'cays', 'kelprock', 'whalebone']) { try { kinds[k] = await import(`../../islands/${k}.js`); } catch (e) { console.error('island', k, e.message); } }
  let D = null; try { D = await import('../../discoveries.js'); } catch (e) { console.error('discoveries', e.message); }
  const field = T.createField({ kinds: D ? D.withDiscoveries(kinds) : kinds });
  return { T, field };
}
