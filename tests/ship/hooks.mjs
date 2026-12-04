// Node resolve hook: map the bare 'three' import to the vendored module (the browser uses an import map).
const THREE_URL = new URL('../../vendor/three.module.js', import.meta.url).href;
export async function resolve(spec, ctx, next) {
  if (spec === 'three') return { url: THREE_URL, shortCircuit: true };
  return next(spec, ctx);
}
