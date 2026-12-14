// Closed beta checks (docs/BETA.md): node tests/beta/beta-node.mjs   (node only: no browser, no Electron)
//   - one version everywhere: beta-rules.js, desktop/package.json (and its lock file), index.html's title
//   - the error log: dedup, cap, uncaught count, scrubbing of paths, links and e-mail addresses
//   - the report: details only when the player keeps them, the summary and text limits, nothing from the user folder
//   - the GitHub issue link: off until a repository is set, well formed, never longer than the limit
//   - desktop/reports.js: saved reports, the newest 20 kept, refused text, the log tail with the user folder hidden
//   - beta.js loads without a window (the menus and the HUD are only touched in createBeta)
import { readFileSync, mkdtempSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('../../', import.meta.url).pathname;
const require = createRequire(join(ROOT, 'desktop', 'package.json'));
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };

const B = await import(join(ROOT, 'beta-rules.js'));

// ---- 1. one version -------------------------------------------------------------------------------------------------
const pkg = JSON.parse(readFileSync(join(ROOT, 'desktop', 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(join(ROOT, 'desktop', 'package-lock.json'), 'utf8'));
ok('desktop/package.json carries the game version', pkg.version === B.VERSION, `${pkg.version} vs ${B.VERSION}`);
ok('desktop/package-lock.json agrees', lock.version === B.VERSION && lock.packages[''].version === B.VERSION, lock.version);
ok('the version is semver (electron-builder reads it)', /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(B.VERSION));
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const short = B.VERSION.replace(/-.*/, '');
ok('the page title names the beta and its version', new RegExp(`<title>Tidewright · Closed beta ${short.replace(/\./g, '\\.')}</title>`).test(html), (html.match(/<title>[^<]*<\/title>/) || [''])[0]);
ok('the labels say the same version', B.VERSION_LABEL.includes(short) && B.SHORT_LABEL.includes(short));
ok('index.html creates the beta and runs it each frame', /createBeta\(\{ state, menu, renderer, settings/.test(html) && /beta\.update\(dt\)/.test(html) && /from '\.\/beta\.js'/.test(html));
ok('beta.js is imported before three.js and the game (its error log starts early)', html.indexOf("from './beta.js'") < html.indexOf("from 'three'"));
ok('the beta repository is named but off until Colin makes it', B.BETA_REPO.owner === 'colinduke2-byte' && B.BETA_REPO.repo === 'tidewright-beta' && B.BETA_REPO.ready === false && B.FEEDBACK.github === null && B.FEEDBACK.link === null);
ok('the beta repository name is one GitHub accepts', B.githubIssueUrl({ title: 't', body: 'b' }, B.BETA_REPO) !== null);

// ---- 2. the error log ---------------------------------------------------------------------------------------------
{
  let t = 0; const L = B.createErrorLog({ max: 3, now: () => t });
  L.add('console', 'islands/home.js failed'); t = 5; L.add('console', 'islands/home.js failed');
  ok('the same message again only counts up', L.entries.length === 1 && L.entries[0].count === 2 && L.entries[0].last === 5);
  L.add('error', 'TypeError: x is undefined', 'app://tidewright/ocean.js:120'); L.add('promise', 'load failed'); L.add('error', 'four');
  ok('the log keeps the newest few', L.entries.length === 3 && L.entries[0].msg === 'TypeError: x is undefined' && L.total === 5);
  ok('uncaught errors are counted apart from console lines', L.uncaught === 3);
  ok('a game file link becomes its file name', L.entries[0].at === 'ocean.js:120', L.entries[0].at);
  L.add('console', 'x'.repeat(2000));
  ok('a long message is cut', L.entries.at(-1).msg.length <= B.LIMITS.errorText);
  L.clear(); ok('clear empties it', L.entries.length === 0 && L.total === 0 && L.uncaught === 0);
}
{
  const s = B.scrub('at https://claude.ai/api/artifact/abc123/files/world.js?token=SECRET:44:9 and C:\\Users\\Colin Duke\\AppData\\Roaming\\Tidewright\\saves and /home/colin/x and /Users/colin/y mail me@example.com https://example.com/page?q=1 blob:app://tidewright/9f2a');
  ok('scrub keeps file names, drops tokens', s.includes('world.js:44:9') && !s.includes('SECRET') && !s.includes('abc123'), s);
  ok('scrub hides the Windows, Linux and Mac user folders', !/Colin|colin/.test(s) && s.includes('~\\AppData'), s);
  ok('scrub hides e-mail addresses and other links', s.includes('[email]') && !s.includes('example.com') && s.includes('[link]'), s);
  const ids = B.scrub('[steam] hosting lobby 109775241234567890 for tw-ab12; invite to tw-zz9q from 76561198012345678 at C:\\Users\\Jo Smith');
  ok('scrub masks co-op codes and Steam ids', !/ab12|zz9q|109775241234567890|76561198012345678/.test(ids) && ids.includes('tw-****') && ids.includes('[id]'), ids);
  ok('scrub hides a user folder with a space at the end of a line', !/Smith|Jo/.test(ids), ids);
  ok('scrub hides JSON-escaped user folders', !B.scrub('"C:\\\\Users\\\\Pat Lee\\\\x"').includes('Pat'), B.scrub('"C:\\\\Users\\\\Pat Lee\\\\x"'));
}
ok('errorText names the error and where it came from', /^TypeError: boom \(.*beta-node\.mjs/.test(B.errorText(new TypeError('boom'))), B.errorText(new TypeError('boom')));
ok('errorText takes strings and odd values', B.errorText('plain') === 'plain' && B.errorText({ a: 1 }) === '{"a":1}' && B.errorText(null) === '');

// ---- 3. the report --------------------------------------------------------------------------------------------------
{
  const details = { Version: B.VERSION_LABEL, Where: 'desktop app', Saves: 'C:\\Users\\Pat\\AppData\\Roaming\\Tidewright\\saves' };
  const errs = [{ kind: 'error', msg: 'boom', at: 'ocean.js:1', count: 3, first: 75, last: 80 }];
  const r = B.composeReport({ kind: 'bug', summary: '  The boat   sank ', text: 'At the jetty.', details, errors: errs, logTail: ['2026 start: game C:\\Users\\Pat\\x'] });
  ok('the title says the kind and the summary', r.title === '[Bug] The boat sank', r.title);
  ok('the body has the text, the details, the errors and the log', r.body.startsWith('At the jetty.') && r.body.includes('- Where: desktop app') && r.body.includes('- error x3 at 1 min 15 s: boom (ocean.js:1)') && r.body.includes('### Desktop log'));
  ok('nothing from the user folder', !r.text.includes('Pat'), r.text);
  const off = B.composeReport({ kind: 'idea', summary: 'Name my fish', text: 'Please', include: false, details, errors: errs, logTail: ['x'] });
  ok('with details off, only the words and the version', off.title === '[Idea] Name my fish' && !off.body.includes('Where') && !off.body.includes('boom') && !off.body.includes('Desktop log') && off.body.includes(B.VERSION));
  const long = B.composeReport({ summary: 'y'.repeat(500), text: 'z'.repeat(20000) });
  ok('the summary and the text are cut to their limits', long.title.length <= B.LIMITS.summary + 6 && long.body.split('\n')[0].length <= B.LIMITS.text);
  ok('an empty report still reads', B.composeReport({}).title === '[Bug] (no summary)');
  ok('a file name for a saved report', /^tidewright-report-\d{8}-\d{6}\.txt$/.test(B.reportFileName(new Date(2026, 11, 14, 9, 5, 7))) && B.reportFileName(new Date(2026, 11, 14, 9, 5, 7)) === 'tidewright-report-20261214-090507.txt');

  // ---- 4. the GitHub link
  ok('no repository set: no link', B.githubIssueUrl(r) === null);
  ok('a malformed repository name: no link', B.githubIssueUrl(r, { owner: 'a b', repo: 'x' }) === null && B.githubIssueUrl(r, { owner: 'me', repo: '../x' }) === null);
  const url = B.githubIssueUrl(r, { owner: 'someone', repo: 'tidewright-beta' });
  const u = new URL(url);
  ok('the link opens a new issue, filled in', u.origin === 'https://github.com' && u.pathname === '/someone/tidewright-beta/issues/new' && u.searchParams.get('title') === r.title && u.searchParams.get('labels') === 'beta,bug' && u.searchParams.get('body') === r.body && u.searchParams.get('template') === 'beta-report.md');
  const big = B.composeReport({ summary: 'big', text: 'w'.repeat(4000), details, errors: Array.from({ length: 30 }, (_, i) => ({ kind: 'console', msg: 'q'.repeat(380) + i, at: '', count: 1, first: i, last: i })), logTail: Array.from({ length: 60 }, () => 'l'.repeat(300)) });
  const bu = B.githubIssueUrl(big, { owner: 'someone', repo: 'tidewright-beta' });
  ok('a long report still fits the address limit, the log dropped first', bu.length <= B.LIMITS.url && !new URL(bu).searchParams.get('body').includes('lllll') && new URL(bu).searchParams.get('body').includes('saved or copied'), String(bu.length));
  ok('a feedback link must be https', B.feedbackLink('https://forms.example/x') === 'https://forms.example/x' && B.feedbackLink('http://x.example') === null && B.feedbackLink('javascript:alert(1)') === null && B.feedbackLink(null) === null);
}

// ---- 5. desktop/reports.js --------------------------------------------------------------------------------------------
{
  const { createReports, hideHome } = require('./reports.js');
  const dir = mkdtempSync(join(tmpdir(), 'tw-reports-'));
  const logFile = join(dir, 'tidewright.log');
  writeFileSync(logFile, Array.from({ length: 300 }, (_, i) => `line ${i} C:\\Users\\Pat\\AppData\\Roaming\\Tidewright\\saves /home/pat/x`).join('\n') + '\n');
  let tick = Date.UTC(2026, 11, 14, 12, 0, 0);
  const R = createReports({ dir: join(dir, 'reports'), logFile, home: 'C:\\Users\\Pat', now: () => new Date(tick) });
  const s1 = R.save('hello\nworld');
  ok('a report is saved as a text file', s1.ok && /^tidewright-report-\d{8}-\d{6}\.txt$/.test(s1.file) && readFileSync(join(dir, 'reports', s1.file), 'utf8') === 'hello\r\nworld', JSON.stringify(s1));
  const s2 = R.save('again');
  ok('a second report in the same second gets its own name', s2.ok && s2.file !== s1.file, s2.file);
  for (let i = 0; i < 25; i++) { tick += 1000; R.save(`r${i}`); }
  ok('only the newest 20 are kept', readdirSync(join(dir, 'reports')).length === 20);
  ok('empty and oversized reports are refused', R.save('  ').ok === false && R.save('x'.repeat(300 * 1024)).ok === false && R.save(42).ok === false);
  ok('pathOf answers only saved report names', R.pathOf(s1.file) === null /* pruned */ && R.pathOf('../../etc/passwd') === null && R.pathOf('tidewright.log') === null && R.pathOf(readdirSync(join(dir, 'reports'))[0]) !== null);
  const tail = R.logTail(60);
  ok('the log tail is the last lines', tail.length === 60 && tail.at(-1).startsWith('line 299'), String(tail.length));
  ok('the log tail hides the user folder', tail.every((l) => !/Pat|pat/.test(l)) && tail[0].includes('~\\AppData'), tail[0]);
  ok('no log: an empty tail', createReports({ dir, logFile: join(dir, 'none.log') }).logTail() .length === 0);
  ok('hideHome also takes forward slashes', hideHome('C:/Users/Pat/x', 'C:\\Users\\Pat') === '~/x');
  { const h = hideHome('steam: invite to tw-ab12 from 76561198012345678 lobby 109775241234567890', '');
    ok('hideHome masks co-op codes and Steam ids in the log tail', !/ab12|7656119801|1097752412/.test(h) && h.includes('tw-****'), h); }
  rmSync(dir, { recursive: true, force: true });
}

// ---- 6. beta.js without a window ----------------------------------------------------------------------------------------
{
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(join(ROOT, 'beta.js'))}).then((m) => console.log(typeof m.createBeta, m.errors.total))`], { encoding: 'utf8' });
  ok('beta.js loads in node and its error log is empty', r.status === 0 && r.stdout.trim() === 'function 0', (r.stderr || r.stdout).split('\n')[0]);
}

// ---- 7. the kit for the beta reports repository (docs/beta-repo) --------------------------------------------------------
{
  {
    const fs = await import('node:fs');
    const t = (f) => { try { return fs.readFileSync(new URL('../../docs/beta-repo/' + f, import.meta.url), 'utf8'); } catch (e) { return ''; } };
    ok('the beta repository kit has the template the game fills, and bug and idea templates', ['.github/ISSUE_TEMPLATE/' + B.ISSUE_TEMPLATE, '.github/ISSUE_TEMPLATE/bug.md', '.github/ISSUE_TEMPLATE/idea.md', '.github/ISSUE_TEMPLATE/config.yml', 'README.md'].every((f) => t(f).length > 20));
    ok('each issue template has front matter with a name and the beta label', ['beta-report.md', 'bug.md', 'idea.md'].every((f) => /^---\nname: .+\nabout: .+\n[\s\S]*labels: .*beta[\s\S]*?\n---\n/.test(t('.github/ISSUE_TEMPLATE/' + f))));
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exitCode = fails ? 1 : 0;
