// Preload for tests/perf/cost.mjs (node --import): every page it opens starts with the Ultra graphics setting saved (the
// preset settings.js itself writes: resolution scale 1, shadow map 4096, reflections and far shadows on), a fixed random
// stream so two runs build the same things, and a JS heap that can be read exactly after a garbage collection.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
if (process.env.TW_AS_MADE) globalThis.TW_ONEWORLD = 0;
const launch = chromium.launch.bind(chromium);
chromium.launch = async (o = {}) => {
  const b = await launch({ ...o, args: [...(o.args || []), '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const np = b.newPage.bind(b);
  b.newPage = async (...a) => {
    const p = await np(...a);
    p.setDefaultTimeout(900000);
    if (process.env.TW_AS_MADE) await p.addInitScript('globalThis.TW_ONEWORLD = 0');   // (places.js: the far regions as seas of their own)
    await p.addInitScript(() => {
      localStorage.setItem('tidewright.graphics.v1', JSON.stringify({ preset: 'ultra', scale: 1, shadows: true, shadowSize: 4096, reflections: true, farShadows: true, antialias: true, fps: true, open: false, res: null, limit: false, cap: 60 }));
      let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    });
    return p;
  };
  return b;
};
