// WebKitGTK, the nearest thing to Safari that runs on Linux, with the same face as firefox.mjs. webkit-host.py holds the window.
//   WEBKIT_PYTHON=<a python with gi and WebKit2 4.1>, an X display (xvfb-run) xdotool for the real key presses and ImageMagick's import for pictures.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
const ROOT = new URL('../../', import.meta.url).pathname;
const XK = { Space: 'space', Escape: 'Escape', Enter: 'Return', ShiftLeft: 'Shift_L', ControlLeft: 'Control_L', Tab: 'Tab', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
export async function open({ page = 'index.html', query = '', width = 960, height = 540, downloads = '' } = {}) {
  const dir = mkdtempSync(join(process.env.TW_TMP || tmpdir(), 'tw-wk-')), base = 'tw://game/';
  const url = (q) => base + page + (q ? '?' + q : '');
  const proc = spawn(process.env.WEBKIT_PYTHON || 'python3', [new URL('webkit-host.py', import.meta.url).pathname, ROOT, url(query), String(width), String(height), dir, downloads], { stdio: ['pipe', 'pipe', 'pipe'] });
  let log = '', version = ''; proc.stderr.on('data', (d) => { log = (log + d).slice(-4000); });
  let n = 0; const wait = new Map(), errors = [], warnings = [];
  createInterface({ input: proc.stdout }).on('line', (l) => {
    let d; try { d = JSON.parse(l); } catch (e) { log += l; return; }
    if (d.version) version = d.version;
    else if (d.log) (d.log.startsWith('warn') ? warnings : errors).push(d.log);
    else { const w = wait.get(d.id); wait.delete(d.id); if (w) d.error ? w[1](new Error(d.error)) : w[0](d.value); }
  });
  proc.on('exit', () => { for (const w of wait.values()) w[1](new Error('WebKit ended: ' + log.slice(-800))); wait.clear(); });
  const send = (o) => new Promise((res, rej) => { if (proc.exitCode !== null) return rej(new Error('WebKit ended: ' + log.slice(-800))); const id = ++n; wait.set(id, [res, rej]); proc.stdin.write(JSON.stringify({ id, ...o }) + '\n'); });
  for (let i = 0; i < 60 && !version; i++) { if (proc.exitCode !== null) throw new Error('WebKit did not start: ' + log); await new Promise((r) => setTimeout(r, 500)); }
  const x = (...a) => { const r = spawnSync('xdotool', a.map(String), { encoding: 'utf8' }); if (r.status) throw new Error('xdotool: ' + r.stderr); };
  return {
    name: 'webkit', version, errors, warnings, stderr: () => log,
    ev: async (fn, arg) => JSON.parse(await send({ do: 'js', body: `return JSON.stringify((await (${fn})(${JSON.stringify(arg) ?? ''})) ?? null)` })),
    nav: (q = query) => send({ do: 'go', url: url(q) }),
    key: async (code, down) => { x(down ? 'keydown' : 'keyup', XK[code] ?? code.replace(/^Key|^Digit/, '').toLowerCase()); await new Promise((r) => setTimeout(r, 150)); },   // key-ok: test keys (the press reaches the page a moment later)
    click: async (px, py) => { x('mousemove', Math.round(px), Math.round(py)); await new Promise((r) => setTimeout(r, 100)); x('mousedown', 1); await new Promise((r) => setTimeout(r, 60)); x('mouseup', 1); },
    /** The next file the page asks for is this one (WebKit's own request, answered by webkit-host.py in place of the dialog). */
    pick: async (path, press) => { await send({ do: 'pick', path }); await press(); },
    move: async (dx, dy) => x('mousemove_relative', '--', dx, dy),
    shot: async (file) => { const r = spawnSync('import', ['-window', 'root', '-crop', `${width}x${height}+0+0`, '-quality', '80', file], { encoding: 'utf8' }); if (r.status) throw new Error('import: ' + r.stderr); },   // (the X screen itself, with ImageMagick)
    close: async () => { try { proc.stdin.write('{"do":"quit"}\n'); } catch (e) { /* gone already */ } await new Promise((r) => setTimeout(r, 800)); proc.kill('SIGKILL'); try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { /* its own folder */ } },
  };
}
