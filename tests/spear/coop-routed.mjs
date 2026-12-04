// Runs tests/coop/coop-main.mjs unchanged, but serves the repo through Playwright routing instead of a web server
// (PHASE4.md: "if starting a server is blocked, serve through Playwright routing"). node tests/spear/coop-routed.mjs <port>
import { readFileSync, writeFileSync, unlinkSync } from 'fs';
const dir = new URL('../coop/', import.meta.url).pathname, port = process.argv[2] || '8825';
let src = readFileSync(dir + 'coop-main.mjs', 'utf8');
const mark = "const errs = [];";
if (!src.includes(mark)) throw new Error('coop-main.mjs changed: cannot add routing');
src = src.replace(mark, mark + `
{ const fs = createRequire(import.meta.url)('fs'), path = createRequire(import.meta.url)('path'), ROOT = new URL('../../', import.meta.url).pathname;
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
  await ctx.route('http://127.0.0.1:' + port + '/**', (route) => { const u = new URL(route.request().url()), f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] ?? 'application/octet-stream', body: fs.readFileSync(f) }); }); }`);
const tmp = dir + 'coop-main.routed.tmp.mjs'; writeFileSync(tmp, src);
process.argv[2] = port;
try { await import(tmp); } finally { try { unlinkSync(tmp); } catch (e) {} }
