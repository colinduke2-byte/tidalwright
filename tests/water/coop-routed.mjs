// Runs tests/coop/coop-main.mjs without a web server (agent Q): every browser context serves http://127.0.0.1:<port>/
// straight from the repo through Playwright routing. node tests/water/coop-routed.mjs [port]
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(new URL('../coop/coop-main.mjs', import.meta.url))('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, port = process.argv[2] || '8817';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const launch = chromium.launch.bind(chromium);
chromium.launch = async (o) => {
  const b = await launch(o), newContext = b.newContext.bind(b);
  b.newContext = async (c) => {
    const ctx = await newContext(c);
    await ctx.route(`http://127.0.0.1:${port}/**`, (route) => {
      const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
      if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
      route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
    });
    return ctx;
  };
  return b;
};
process.argv[2] = port;
await import('../coop/coop-main.mjs');
