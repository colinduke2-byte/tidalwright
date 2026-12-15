// Helper for the region tests (not a test): the modules the page loads, found by following imports from index.html.
// Static imports, import('./x.js') calls, and the island generators index.html loads in a loop (islands/<kind>.js).
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';

export const ROOT = new URL('../../', import.meta.url).pathname;
const IMPORT = /(?:import|export)\s[^'"`;]*?from\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)|import\s*['"](\.[^'"]+)['"]/g;

export function importsOf(file) {
  const src = readFileSync(join(ROOT, file), 'utf8'), out = [];
  for (const m of src.matchAll(IMPORT)) {
    const t = relative(ROOT, resolve(ROOT, dirname(file), m[1] || m[2] || m[3]));
    if (t.endsWith('.js') && existsSync(join(ROOT, t))) out.push(t);
  }
  return out;
}

/** The island kinds index.html loads: the list in `for (const k of [...]) ... import(`./islands/${k}.js`)`. */
export function pageKinds() {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const m = html.match(/for \(const k of \[([^\]]+)\]\) \{\s*try \{ isleKinds\[k\] = await import\(`\.\/islands\/\$\{k\}\.js`\)/);
  if (!m) throw new Error('index.html no longer loads the island kinds in the loop this test knows; update tests/region/graph.mjs');
  return [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
}

/** Every .js file the page reaches: { files: Set of paths from the repo root, deps: Map file -> imported files }. */
export function runtimeModules() {
  const deps = new Map(), todo = [...pageKinds().map((k) => `islands/${k}.js`)];
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:from\s*|import\(\s*|import\s*)['"]\.\/([^'"]+\.js)['"]/g)) todo.push(m[1]);
  while (todo.length) {
    const f = todo.pop(); if (deps.has(f)) continue;
    const d = importsOf(f); deps.set(f, d); todo.push(...d);
  }
  return { files: new Set(deps.keys()), deps };
}
