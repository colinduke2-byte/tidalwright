// Desktop app checks (docs/DESKTOP.md): node tests/desktop/check.mjs   (node only: no browser, no Electron, no display;
// it runs stage.js, so it rewrites the git-ignored desktop/build/game)
// What it proves without running the app:
//   - every desktop/ file parses, and the main process only requires files that the build packs (electron-builder.yml)
//   - the app:// protocol serves the game's files with the right types and never a file outside the game folder
//   - preload.js and ipc.js name the same channels
//   - the staged game (stage.js) holds every file the game imports or fetches: static imports, import(), the three.js import
//     map, the island generators and the recordings in sounds/
//   - nothing from tests/, docs/ or desktop/ ships, and the Steam test app ID is not left in
//   - the title screen's "Quit to desktop" shows only in the desktop app
// What it cannot prove (launch, frame rate, look, sound, full screen): the PC checks in docs/BACKLOG.md.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const DESK = join(ROOT, 'desktop');
const require = createRequire(join(DESK, 'package.json'));
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };

// ---- 1. the shell's own files parse, and what main.js requires is packed -----------------------------------------------
const SHELL = ['main.js', 'preload.js', 'protocol.js', 'ipc.js', 'steam.js', 'steam-names.js', 'saves.js', 'reports.js', 'stage.js', 'game-files.js'];
for (const f of SHELL) {
  const r = spawnSync(process.execPath, ['--check', join(DESK, f)], { encoding: 'utf8' });
  ok(`desktop/${f} parses`, r.status === 0, (r.stderr || '').split('\n')[0]);
}
const yml = readFileSync(join(DESK, 'electron-builder.yml'), 'utf8');
const packed = new Set([...yml.matchAll(/^\s+-\s+([\w.-]+\.(?:js|json))\s*$/gm)].map((m) => m[1]));
const mainSrc = readFileSync(join(DESK, 'main.js'), 'utf8');
const localReq = [...mainSrc.matchAll(/require\('\.\/([\w.-]+)'\)/g)].map((m) => m[1]);
ok('main.js requires only files that electron-builder packs', localReq.length > 0 && localReq.every((f) => packed.has(f)), `requires ${localReq.join(', ')}; packed ${[...packed].join(', ')}`);
ok('preload.js and package.json are packed', packed.has('preload.js') && packed.has('package.json'));
ok('the staged game ships as resources/game', /from:\s*build\/game\s*\n\s*to:\s*game/.test(yml));
ok('the window is sandboxed with context isolation and no Node', /contextIsolation: true, sandbox: true, nodeIntegration: false/.test(mainSrc));
const pkg = JSON.parse(readFileSync(join(DESK, 'package.json'), 'utf8'));
ok('Electron and electron-builder are pinned to exact versions', ['electron', 'electron-builder'].every((d) => /^\d+\.\d+\.\d+$/.test(pkg.devDependencies?.[d] || '')), JSON.stringify(pkg.devDependencies));
ok('steamworks.js is pinned to an exact version', /^\d+\.\d+\.\d+$/.test(pkg.dependencies?.['steamworks.js'] || ''), JSON.stringify(pkg.dependencies));
ok('steamworks.js native files are unpacked from app.asar', /asarUnpack:[^\n]*\n\s*-\s*node_modules\/steamworks\.js\/dist\/\*\*/.test(yml));
ok('package.json main is main.js and productName is Tidewright', pkg.main === 'main.js' && pkg.productName === 'Tidewright');

// ---- 2. the app:// protocol ---------------------------------------------------------------------------------------------
const P = require('./protocol.js');
const G = join(ROOT);   // the repository root stands in for the game folder (as in `npm start`)
const res = (u) => P.resolveGamePath(G, u);
ok('app://tidewright/ opens index.html', res('app://tidewright/') === join(G, 'index.html'));
ok('a query string does not change the file', res('app://tidewright/index.html?play=1&hour=21') === join(G, 'index.html'));
ok('a module in a sub-folder resolves', res('app://tidewright/islands/home.js') === join(G, 'islands', 'home.js'));
const escapes = ['app://tidewright/../../etc/passwd', 'app://tidewright/%2e%2e/%2e%2e/etc/passwd', 'app://tidewright/islands/..%2f..%2f..%2fetc%2fpasswd',
  'app://tidewright/..%5c..%5cwindows', 'app://tidewright/a%00b.js', 'app://elsewhere/index.html', 'https://tidewright/index.html', 'not a url'];
const leaked = escapes.filter((u) => { const f = res(u); return f && !f.startsWith(G); });
const accepted = escapes.filter((u) => res(u) && /elsewhere|https:|not a url|%00|%5c/.test(u));
ok('no request reaches a file outside the game folder', leaked.length === 0, leaked.join(' '));
ok('other hosts, other schemes, NUL and backslashes are refused', accepted.length === 0, accepted.join(' '));
{
  const r1 = await P.respond(G, 'app://tidewright/shared.js');
  ok('a module is served as JavaScript (module scripts need it)', r1.status === 200 && /^text\/javascript/.test(r1.headers.get('content-type')), `${r1.status} ${r1.headers.get('content-type')}`);
  const r2 = await P.respond(G, 'app://tidewright/index.html');
  const body = await r2.text();
  ok('index.html is served as HTML with its import map', r2.status === 200 && /^text\/html/.test(r2.headers.get('content-type')) && body.includes('"importmap"'));
  const r3 = await P.respond(G, 'app://tidewright/no-such-file.js');
  ok('a missing file is a 404', r3.status === 404);
  const r4 = await P.respond(G, 'app://tidewright/%2e%2e/%2e%2e/etc/passwd');
  ok('a path that leaves the folder is a 404', r4.status === 404);
  const r5 = await P.respond(G, 'app://tidewright/islands');
  ok('a folder is a 404', r5.status === 404);
}
ok('audio recordings get an audio type', P.mimeOf('a.ogg') === 'audio/ogg' && P.mimeOf('a.mp3') === 'audio/mpeg');

// ---- 3. preload and ipc agree ---------------------------------------------------------------------------------------------
const { CHANNELS } = require('./ipc.js');
const pre = readFileSync(join(DESK, 'preload.js'), 'utf8');
const preCh = Object.fromEntries([...((pre.match(/const CHANNELS = \{([^}]*)\}/) || [, ''])[1]).matchAll(/(\w+):\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
ok('preload.js repeats exactly the channels of ipc.js', JSON.stringify(preCh) === JSON.stringify(CHANNELS), `${JSON.stringify(preCh)} vs ${JSON.stringify(CHANNELS)}`);
ok('main.js answers every channel', Object.keys(CHANNELS).every((k) => mainSrc.includes(`CHANNELS.${k}`)));
ok('every saves channel the main process answers checks that the call comes from the game window',
  [...mainSrc.matchAll(/ipcMain\.(?:on|handle)\(CHANNELS\.(saves\w+)[^\n]*/g)].length === Object.keys(CHANNELS).filter((k) => k.startsWith('saves')).length
  && [...mainSrc.matchAll(/ipcMain\.(?:on|handle)\(CHANNELS\.(saves\w+)[^\n]*/g)].every((m) => m[0].includes('fromGameFrame(e)')));
ok('preload exposes the saves, and passes only text across', /saves: \{/.test(pre) && !/saves: null/.test(pre));
ok('preload exposes one object, window.tidewrightDesktop', (pre.match(/exposeInMainWorld\(/g) || []).length === 1 && pre.includes("exposeInMainWorld('tidewrightDesktop'"));

// Full screen is the window's own, so an accidental Esc never leaves it (settings.js uses it when the bridge is there).
ok('preload exposes the window\'s own full screen', /fullscreen: \{/.test(pre) && pre.includes('CHANNELS.fullscreenState'));
ok('main.js sets the window\'s full screen only for the game window, and tells the page when it changes',
  /ipcMain\.handle\(CHANNELS\.fullscreen,[\s\S]{0,300}fromGame\(/.test(mainSrc) && /win\.on\('leave-full-screen'/.test(mainSrc) && /win\.on\('enter-full-screen'/.test(mainSrc));
ok('nothing in main.js leaves full screen on Esc', !/Escape[\s\S]{0,200}setFullScreen\(false\)/.test(mainSrc));
{
  const set = readFileSync(join(ROOT, 'settings.js'), 'utf8');
  ok('settings.js uses the desktop window\'s full screen when it can', /tidewrightDesktop\.fullscreen/.test(set) && /deskFs\.toggle\(\)/.test(set));
  ok('settings.js locks Esc after entering the page\'s full screen in a browser', /requestFullscreen\(\);\s*lockEsc\(\)/.test(set) && /lock\(\['Escape'\]\)/.test(set));
}

// ---- 4. the staged game holds everything the game loads ---------------------------------------------------------------
const { listGameFiles } = require('./game-files.js');
const files = listGameFiles(ROOT);
const shipped = new Set(files);
ok(`the game list has index.html, the modules and three.js (${files.length} files)`, shipped.has('index.html') && shipped.has('vendor/three.module.js') && shipped.has('state.js'));
const outside = files.filter((f) => /^(tests|docs|desktop|p\d+shots|node_modules)\//.test(f) || f.endsWith('.md') || f.endsWith('.py'));
ok('nothing from tests/, docs/, desktop/ or the shots ships', outside.length === 0, outside.slice(0, 5).join(' '));
const missing = [], templated = []; let seen = 0;
const norm = (from, spec) => posix.normalize(posix.join(posix.dirname(from), spec));
const SPEC = [/\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]/g, /\bimport\s*['"](\.{1,2}\/[^'"]+)['"]/g, /\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g,
  /\bfetch\(\s*['"](\.{0,2}\/?[\w-]+\/[^'"]+)['"]/g];
for (const f of files.filter((x) => x.endsWith('.js') || x.endsWith('.html'))) {
  const src = readFileSync(join(ROOT, f), 'utf8');
  // a mention inside a // comment (the usage notes at the top of a module) is not a load
  const inComment = (i) => { const ls = src.lastIndexOf('\n', i) + 1, pre = src.slice(ls, i); return pre.includes('//') || /^\s*\*/.test(pre); };
  for (const re of SPEC) for (const m of src.matchAll(re)) { if (inComment(m.index)) continue; seen++; const t = norm(f, m[1]); if (!shipped.has(t)) missing.push(`${f} -> ${m[1]}`); }
  for (const m of src.matchAll(/\bimport\(\s*`(\.{1,2}\/[^`]+)`\s*\)/g)) {
    const pat = new RegExp('^' + norm(f, m[1]).replace(/[.+?^()|[\]\\]/g, '\\$&').replace(/\$\{[^}]*\}/g, '[^/]+') + '$');
    templated.push(m[1]); if (!files.some((x) => pat.test(x))) missing.push(`${f} -> ${m[1]} (matches nothing)`);
  }
}
ok(`every relative import and fetch in the shipped files finds a shipped file (${seen} checked, ${templated.length} by pattern)`, seen > 500 && missing.length === 0, missing.slice(0, 8).join('; '));
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const map = JSON.parse((html.match(/<script type="importmap">([\s\S]*?)<\/script>/) || [, '{}'])[1]);
const mapped = Object.values(map.imports || {}).map((v) => posix.normalize(v));
ok('the import map points at shipped files (three.js)', mapped.length > 0 && mapped.every((v) => shipped.has(v)), mapped.join(' '));
const islandKinds = ((html.match(/for \(const k of \[([^\]]+)\]\)\s*\{\s*\n?\s*try \{ isleKinds/) || [, ''])[1]).match(/'[\w-]+'/g) || [];
ok(`the island generators index.html loads by name are shipped (${islandKinds.length})`, islandKinds.length >= 8 && islandKinds.every((k) => shipped.has(`islands/${k.slice(1, -1)}.js`)), islandKinds.join(' '));
const recs = [...readFileSync(join(ROOT, 'recordings.js'), 'utf8').matchAll(/file:\s*'(sounds\/[^'<]+)'/g)].map((m) => m[1]);   // (the <id>/<name> in its usage note is not an entry)
ok(`every recording listed in recordings.js ships (${recs.length})`, recs.every((r) => shipped.has(r)), recs.filter((r) => !shipped.has(r)).join(' '));
{
  // stage.js copies exactly that list into desktop/build/game (the folder the build packs)
  const r = spawnSync(process.execPath, ['-e', `const s=require(${JSON.stringify(join(DESK, 'stage.js'))});console.log(JSON.stringify(s.stage()))`], { encoding: 'utf8' });
  const out = r.status === 0 ? JSON.parse(r.stdout.trim().split('\n').pop()) : null;
  const staged = out ? listGameFiles(out.out).length : 0;
  ok('stage.js copies the whole game list', !!out && out.files === files.length && staged === files.length, (r.stderr || '').split('\n')[0] || `${staged} of ${files.length}`);
}

// ---- 5. Steam placeholder, title screen ------------------------------------------------------------------------------------
const steam = require('./steam.js');
ok('no Steam app ID is set yet, and never the Spacewar test app (480)', steam.STEAM_APP_ID === null || (Number.isInteger(steam.STEAM_APP_ID) && steam.STEAM_APP_ID !== 480), String(steam.STEAM_APP_ID));
ok('without an app ID the game runs without Steam', steam.initSteam().available === false);
const menu = readFileSync(join(ROOT, 'menu.js'), 'utf8');
ok('the title screen shows "Quit to desktop" only in the desktop app', /\$\{DESKTOP \? btn\('exit', 'Quit to desktop'\) : ''\}/.test(menu) && /window\.tidewrightDesktop/.test(menu));
{
  // menu.js still loads in plain Node with no window (the web build is unchanged when tidewrightDesktop is missing)
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(join(ROOT, 'menu.js'))}).then(() => console.log('loaded'))`], { encoding: 'utf8' });
  ok('menu.js loads without a desktop bridge', r.status === 0 && r.stdout.includes('loaded'), (r.stderr || '').split('\n')[0]);
}

// ---- 6. saves as files (tests/desktop/saves.mjs: the file side, the game's store, state.js over both) ---------------------
{
  const r = spawnSync(process.execPath, [join(ROOT, 'tests', 'desktop', 'saves.mjs')], { encoding: 'utf8' });
  const lines = (r.stdout || '').split('\n').filter((l) => /^(ok|FAIL) /.test(l));
  ok(`saves as files: tests/desktop/saves.mjs (${lines.length} checks)`, r.status === 0 && lines.length > 30, lines.filter((l) => l.startsWith('FAIL')).join(' | ') || (r.stderr || '').split('\n')[0]);
}

// ---- 7. the closed beta (tests/beta/beta-node.mjs: one version, the error log, reports, desktop/reports.js) ---------------
{
  const r = spawnSync(process.execPath, [join(ROOT, 'tests', 'beta', 'beta-node.mjs')], { encoding: 'utf8' });
  const lines = (r.stdout || '').split('\n').filter((l) => /^(ok|FAIL) /.test(l));
  ok(`closed beta: tests/beta/beta-node.mjs (${lines.length} checks)`, r.status === 0 && lines.length > 30, lines.filter((l) => l.startsWith('FAIL')).join(' | ') || (r.stderr || '').split('\n')[0]);
  ok('the desktop app\'s version is the game\'s', pkg.version === (readFileSync(join(ROOT, 'beta-rules.js'), 'utf8').match(/export const VERSION = '([^']+)'/) || [])[1], pkg.version);
  ok('main.js answers the report channels only for the game window', /reportsSave, \(e, text\) => \{\s*if \(!fromGameFrame\(e\)\)/.test(mainSrc) && /reportsLogTail, \(e\) => \(fromGameFrame\(e\)/.test(mainSrc) && /reportsShow, \(e, file\) => \{ const f = fromGameFrame\(e\)/.test(mainSrc));
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exitCode = fails ? 1 : 0;
