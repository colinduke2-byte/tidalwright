// Node loader for the game modules: maps 'three' to vendor/three.module.js. Usage: const M = await load('fishing.js').
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const THREE_URL = pathToFileURL(join(ROOT, 'vendor/three.module.js')).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(THREE_URL)}, shortCircuit: true }; return n(s, c); }`));
export const load = (f) => import(pathToFileURL(join(ROOT, f)).href);
