// Firefox, driven over WebDriver BiDi (its own remote port), with the game served from disk by request interception: no web server, no network.
//   FIREFOX=<path to the firefox program> needed, and an X display (xvfb-run).
// open({ page, query, width, height, store }) -> { ev(fn, arg), key(code, down), shot(file), errors, warnings, reload(), close() }
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
export const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const KEYS = { Space: ' ', Escape: '\uE00C', Enter: '\uE007', ShiftLeft: '\uE008', ControlLeft: '\uE009', Tab: '\uE004', ArrowUp: '\uE013', ArrowDown: '\uE015', ArrowLeft: '\uE012', ArrowRight: '\uE014' };
const keyValue = (code) => KEYS[code] ?? code.replace(/^Key|^Digit/, '').toLowerCase();   // key-ok: test keys

export async function open({ page = 'index.html', query = '', width = 960, height = 540, prefs = {}, downloads = '' } = {}) {
  const dir = mkdtempSync(join(process.env.TW_TMP || tmpdir(), 'tw-ff-')), port = 20000 + (process.pid % 20000);
  const P = { 'network.proxy.type': 0, 'browser.shell.checkDefaultBrowser': false, 'browser.startup.homepage_override.mstone': 'ignore', 'datareporting.policy.dataSubmissionEnabled': false, 'toolkit.telemetry.enabled': false,
    'app.update.enabled': false, 'webgl.force-enabled': true, 'webgl.disabled': false, 'gfx.webrender.software': true, 'dom.ipc.processCount': 1, 'browser.aboutwelcome.enabled': false, 'remote.active-protocols': 1,
    'network.captive-portal-service.enabled': false, 'network.connectivity-service.enabled': false, 'dom.max_script_run_time': 0, 'focusmanager.testmode': true,
    ...(downloads ? { 'browser.download.folderList': 2, 'browser.download.dir': downloads, 'browser.download.useDownloadDir': true, 'browser.download.always_ask_before_handling_new_types': false, 'browser.helperApps.neverAsk.saveToDisk': 'application/json' } : {}), ...prefs };
  writeFileSync(join(dir, 'user.js'), Object.entries(P).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
  const proc = spawn(process.env.FIREFOX, ['--profile', dir, '--no-remote', '--width', String(width), '--height', String(height + 90), `--remote-debugging-port=${port}`, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, MOZ_DISABLE_CONTENT_SANDBOX: '1', HOME: dir } });
  let log = ''; proc.stdout.on('data', (d) => { log += d; }); proc.stderr.on('data', (d) => { log += d; });
  let ws = null;
  for (let i = 0; i < 120 && !ws; i++) { await new Promise((r) => setTimeout(r, 500)); if (/WebDriver BiDi listening/.test(log)) ws = await new Promise((r) => { const w = new WebSocket(`ws://127.0.0.1:${port}/session`); w.onopen = () => r(w); w.onerror = () => r(null); }); }
  if (!ws) { proc.kill('SIGKILL'); throw new Error('Firefox did not open its remote port: ' + log.slice(-600)); }
  let id = 0; const wait = new Map(), errors = [], warnings = [];
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; wait.set(n, [res, rej, method]); ws.send(JSON.stringify({ id: n, method, params })); });
  const base = 'http://localhost:18999/';
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = wait.get(d.id); wait.delete(d.id); if (w) d.type === 'error' ? w[1](new Error(`${w[2]}: ${d.error}: ${d.message}`)) : w[0](d.result); return; }
    if (d.method === 'network.beforeRequestSent' && d.params.isBlocked) {
      const u = d.params.request.url, f = u.startsWith(base) ? join(ROOT, decodeURIComponent(new URL(u).pathname)) : '', r = d.params.request.request, there = f && existsSync(f) && extname(f);
      if (!f) { errors.push('outside request: ' + u.slice(0, 120)); send('network.failRequest', { request: r }).catch(() => {}); return; }
      send('network.provideResponse', { request: r, statusCode: there ? 200 : 404, reasonPhrase: there ? 'OK' : 'Not found', headers: [{ name: 'content-type', value: { type: 'string', value: TYPES[extname(f)] ?? 'application/octet-stream' } }], body: { type: 'base64', value: there ? readFileSync(f).toString('base64') : '' } }).catch((e) => errors.push('serve: ' + e.message));
    } else if (d.method === 'log.entryAdded') {
      const t = `${d.params.level}: ${d.params.text}${d.params.stackTrace?.callFrames?.[0] ? ` (${d.params.stackTrace.callFrames[0].url.split('/').pop()}:${d.params.stackTrace.callFrames[0].lineNumber})` : ''}`;
      if (d.params.level === 'error') errors.push(t); else if (d.params.level === 'warn') warnings.push(t);
    }
  };
  const cap = await send('session.new', { capabilities: {} });
  await send('session.subscribe', { events: ['network.beforeRequestSent', 'log.entryAdded'] });
  await send('network.addIntercept', { phases: ['beforeRequestSent'], urlPatterns: [{ type: 'pattern', protocol: 'http' }, { type: 'pattern', protocol: 'https' }] });
  const context = (await send('browsingContext.getTree')).contexts[0].context;
  await send('browsingContext.setViewport', { context, viewport: { width, height } }).catch(() => {});
  const nav = (q = query) => send('browsingContext.navigate', { context, url: base + page + (q ? '?' + q : ''), wait: 'none' });
  const ev = async (fn, arg) => {
    const r = await send('script.evaluate', { expression: `(async () => JSON.stringify((await (${fn})(${JSON.stringify(arg) ?? ''})) ?? null))()`, target: { context }, awaitPromise: true, userActivation: true });
    if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
    return JSON.parse(r.result.value ?? 'null');
  };
  const acts = (type, actions, o = {}) => send('input.performActions', { context, actions: [{ type, id: type, ...o, actions }] });
  await nav();
  return {
    name: 'firefox', version: cap.capabilities.browserVersion, errors, warnings, ev, nav,
    key: (code, down) => acts('key', [{ type: down ? 'keyDown' : 'keyUp', value: keyValue(code) }]),
    click: (x, y) => acts('pointer', [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y) }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 60 }, { type: 'pointerUp', button: 0 }], { parameters: { pointerType: 'mouse' } }),
    /** Give the game's own file input a file: its dialog is held back (a dialog of the desktop, which nothing here can answer), everything after it is real. frame: the game is in the page's frame. */
    pick: async (path, press, frame = false) => {
      const ctx = frame ? (await send('browsingContext.getTree')).contexts[0].children[0].context : context, run = (expression) => send('script.evaluate', { expression, target: { context: ctx }, awaitPromise: false });
      await run('{ const c = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== "file") c.call(this); }; }'); await press();
      const r = await run('document.querySelector("input[data-tw=save-file]")'); await send('input.setFiles', { context: ctx, element: { sharedId: r.result.sharedId }, files: [path] });
    },
    move: (dx, dy) => acts('pointer', [{ type: 'pointerMove', x: dx, y: dy, origin: 'pointer', duration: 80 }], { parameters: { pointerType: 'mouse' } }),
    shot: async (file) => { const r = await send('browsingContext.captureScreenshot', { context, format: { type: 'image/jpeg', quality: 0.8 } }); writeFileSync(file, Buffer.from(r.data, 'base64')); },
    close: async () => { await send('browser.close').catch(() => {}); proc.kill('SIGKILL'); await new Promise((r) => setTimeout(r, 500)); try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { /* its own folder */ } },
  };
}
