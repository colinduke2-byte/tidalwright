// node tests/zone/fdrive-routed.mjs <scenario.mjs> [page] : runs tests/fdrive-main.mjs unchanged, but serves
// http://127.0.0.1:8731/ straight from the repo through Playwright routing (no web server needed).
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const pw = createRequire(new URL('../fdrive-main.mjs', import.meta.url))('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const launch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (...a) => {
  const b = await launch(...a), newPage = b.newPage.bind(b);
  b.newPage = async (...o) => {
    const vw = process.env.FD_VIEW ? process.env.FD_VIEW.split('x').map(Number) : null;   // e.g. FD_VIEW=640x360 (lighter on memory)
    const p = await newPage(...(vw ? [{ ...(o[0] || {}), viewport: { width: vw[0], height: vw[1] } }] : o));
    await p.route('http://127.0.0.1:8731/**', (route) => {
      const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
      if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
      route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
    });
    return p;
  };
  return b;
};
process.argv.splice(2, 0);   // fdrive-main reads argv[2..]
await import('../fdrive-main.mjs');
