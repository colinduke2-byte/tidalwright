// Integration preload (agent Z): run any agent's test against index.html, with no web server.
//   node --import ./tests/zone/on-index.mjs tests/<dir>/<test>.mjs [args]
// It patches Playwright so that (1) every page.goto of .../index-<tag>.html goes to .../index.html instead, and
// (2) http://127.0.0.1:<any port>/ and http://tw.test/ are served straight from the repo. Set TW_KEEP_PAGE=1 to skip (1).
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const serve = (route) => {
  const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
};
const fixUrl = (u) => (process.env.TW_KEEP_PAGE ? u : String(u).replace(/\/index-[a-z0-9]+\.html/, '/index.html'));
const patchPage = (p) => { const g = p.goto.bind(p); p.goto = (u, o) => g(fixUrl(u), o); return p; };
const patchCtx = async (ctx) => {
  if (process.env.TW_AS_MADE) await ctx.addInitScript('globalThis.TW_ONEWORLD = 0');   // (4) the far packages as seas of their own (places.js): the tests that sail between them
  await ctx.route(/^http:\/\/127\.0\.0\.1:\d+\//, serve);
  const np = ctx.newPage.bind(ctx); ctx.newPage = async (...a) => patchPage(await np(...a));
  return ctx;
};
const launch = chromium.launch.bind(chromium);
chromium.launch = async (o) => {
  const b = await launch(o);
  const nc = b.newContext.bind(b); b.newContext = async (...a) => patchCtx(await nc(...a));
  b.newPage = async (o2) => { const ctx = await b.newContext(o2); return ctx.newPage(); };
  return b;
};
// (3) The bare 'three' import resolves to the vendored copy in node too, as the page's import map does in the browser, so a
// node-only test (world.js, reef.js, avoid.js ...) runs under this same command without its own --import loader.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
