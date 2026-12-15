// Static module check: node --experimental-vm-modules tests/lint/modules-lint.mjs [files...]   (tests-lint.mjs runs it for you)
// Why: a merge auto-resolved two branches that each added `import { REGION } from './region.js'` to index.html's module script.
// The page died with "Identifier 'REGION' has already been declared", and only a browser test noticed, after a 120 s timeout.
// This parses every game module (every .js outside tests/, vendor/, node_modules/) and every inline <script type="module"> in the
// .html pages, with the engine's own module parser, without running any code. A duplicate import or top-level declaration and
// any syntax error are early errors, so they fail here in about a second. A message names the file (and the line) and the cause.
// Files that are CommonJS (they use require or module.exports, like the Electron main process) are parsed as scripts instead.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { createRequire } from 'node:module';

// Duplicate object-literal keys need a real parser, and the repo has no package.json for tests, so this uses the acorn that ships
// inside node itself (reachable with --expose-internals; no new dependency). If the flag is missing it re-runs itself with it.
let acorn = null;
try { acorn = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn'); } catch { /* handled below */ }
if (!acorn && !process.env.MODLINT_RESPAWNED) {
  const r = spawnSync(process.execPath, ['--expose-internals', '--experimental-vm-modules', '--no-warnings', new URL(import.meta.url).pathname, ...process.argv.slice(2)],
    { stdio: 'inherit', env: { ...process.env, MODLINT_RESPAWNED: '1' } });
  process.exit(r.status ?? 1);
}
if (!acorn) { console.log("FAIL modules-lint: node's bundled acorn is not available (needs --expose-internals); cannot check duplicate object keys"); process.exit(1); }

const ROOT = new URL('../../', import.meta.url).pathname;
const SKIP = new Set(['node_modules', 'vendor', 'tests', '.git', 'docs']);
const SKIP_PATHS = new Set([join(ROOT, 'desktop/build')]); // a staged copy of the game (desktop/stage.js), not source

function walk(dir, acc = []) {
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = join(dir, e.name);
    if (e.name.startsWith('.') || SKIP.has(e.name) || SKIP_PATHS.has(p)) continue;
    if (e.isDirectory()) walk(p, acc); else if (/\.(js|mjs|html)$/.test(e.name)) acc.push(p);
  }
  return acc;
}

// inline <script type="module"> blocks of an html page, with the 1-based line each body starts on
export function moduleScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (let m; (m = re.exec(html));) {
    if (!/\btype\s*=\s*["']?module["']?/i.test(m[1]) || /\bsrc\s*=/i.test(m[1])) continue;
    const bodyAt = m.index + m[0].indexOf('>') + 1;
    out.push({ code: m[2], line: html.slice(0, bodyAt).split('\n').length });
  }
  return out;
}

// one parse; returns null if clean, else { line, msg }. The engine gives no line for an early error, so on a failure only:
// a duplicate name is located by the lines that import or declare it, anything else by `node --check` on a temp .mjs.
export function parseProblem(code, label, cjs = false) {
  try {
    if (cjs) new vm.Script('(function (exports, require, module, __filename, __dirname) {' + code + '\n})', { filename: label });
    else new vm.SourceTextModule(code, { identifier: label });
    return null;
  } catch (e) {
    const msg = `${e.name}: ${e.message}`;
    const dup = /Identifier '([^']+)' has already been declared/.exec(e.message);
    if (dup) {
      const name = dup[1].replace(/[$]/g, '\\$&');
      const re = new RegExp('^\\s*(import|export|const|let|var|function|async\\s+function|class)\\b.*(?<![\\w$])' + name + '(?![\\w$])');
      const lines = []; code.split('\n').forEach((ln, k) => { if (re.test(ln)) lines.push(k + 1); });
      return { line: lines[1] || lines[0] || 0, msg: msg + (lines.length > 1 ? ` (${dup[1]} is imported or declared on lines ${lines.join(' and ')} of the script)` : '') };
    }
    let line = 0;
    try {
      const dir = mkdtempSync(join(tmpdir(), 'modlint-')); const f = join(dir, 'm.mjs');
      writeFileSync(f, code);
      const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
      const m = /m\.mjs:(\d+)/.exec(r.stderr || ''); if (m) line = +m[1];
      rmSync(dir, { recursive: true, force: true });
    } catch { /* line stays 0 */ }
    return { line, msg };
  }
}

// Duplicate property names in one object literal. JS silently keeps the last one, so an earlier method or value is dropped (the
// merge that left two `update` keys in createVoyage's return). Plain, shorthand and method keys all count; a get and a set of the
// same name are a pair and allowed; computed keys and spreads are skipped. Returns [{ line, msg }] (line relative to the code).
export function duplicateKeys(code, cjs = false) {
  const out = [];
  let ast;
  try { ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: cjs ? 'script' : 'module', allowReturnOutsideFunction: cjs, allowHashBang: true, locations: true }); }
  catch { return out; } // syntax errors are reported by parseProblem
  const visit = (n) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'ObjectExpression') {
      const seen = new Map();
      for (const p of n.properties) {
        if (p.type !== 'Property' || p.computed) continue;
        const name = p.key.type === 'Identifier' ? p.key.name : String(p.key.value);
        if (name === '__proto__' && !p.shorthand && !p.method && p.kind === 'init') continue;
        const kind = p.kind === 'init' ? 'value' : p.kind;
        const prev = seen.get(name) || [];
        const clash = prev.find((k) => k === kind || k === 'value' || kind === 'value');
        if (clash) out.push({ line: p.loc.start.line, msg: `duplicate key '${name}' in an object literal (the earlier ${clash === 'value' ? 'one' : clash} is silently dropped)` });
        prev.push(kind); seen.set(name, prev);
      }
    }
    for (const k in n) {
      if (k === 'loc') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object') visit(v);
    }
  };
  visit(ast);
  return out;
}

export function checkFile(file, src, rel = file) {
  const found = [];
  const add = (line, msg) => found.push(`${rel}:${line}  ${msg}`);
  if (/\.html$/.test(file)) {
    moduleScripts(src).forEach((s, k) => {
      const p = parseProblem(s.code, `${rel}#module${k + 1}`);
      if (p) add(s.line + Math.max(0, p.line - 1), `inline module script ${k + 1}: ${p.msg}`);
      else for (const d of duplicateKeys(s.code)) add(s.line + d.line - 1, `inline module script ${k + 1}: ${d.msg}`);
    });
  } else {
    const cjs = /\bmodule\.exports\b|\brequire\s*\(/.test(src) && !/^\s*(import|export)\b/m.test(src);
    const p = parseProblem(src, rel, cjs);
    if (p) add(p.line, p.msg);
    else for (const d of duplicateKeys(src, cjs)) add(d.line, d.msg);
  }
  return found;
}

// self-test: must catch the incident, must stay quiet on a clean page (a few ms)
function selfTest() {
  const bad = [];
  const page = (body) => `<html><script type="importmap">{}</script>\n<script type="module">\n${body}\n</script></html>`;
  const clean = "import { REGION } from './region.js';\nimport { A } from './a.js';\nconst x = 1;";
  const dup = "import { REGION } from './region.js';\nimport { A } from './a.js';\nimport { REGION } from './region.js';";
  if (checkFile('t.html', page(clean)).length) bad.push('clean page was flagged');
  const d = checkFile('t.html', page(dup));
  if (!d.some((x) => /REGION/.test(x) && /already been declared/.test(x))) bad.push('duplicate import was not caught');
  if (!checkFile('t.html', page('const = ;')).length) bad.push('syntax error was not caught');
  if (!checkFile('t.js', 'const a = 1;\nlet a = 2;').length) bad.push('duplicate declaration in a .js file was not caught');
  const dk = (c) => checkFile('t.js', c).filter((x) => /duplicate key/.test(x));
  if (dk('const o = { update(){}, update(){} };').length !== 1) bad.push('duplicate method key was not caught');
  if (dk('const start = 1, stop = 2; const o = { start, stop, start };').length !== 1) bad.push('duplicated shorthand was not caught');
  if (dk('const o = { a: 1, "a": 2 };').length !== 1) bad.push('duplicate plain key was not caught');
  if (!checkFile('t.html', page('const o = { f(){}, f: 1 };')).some((x) => /duplicate key 'f'/.test(x))) bad.push('duplicate key in an inline script was not caught');
  if (dk('const k = "x"; const o = { get a(){return 1}, set a(v){}, [k]: 1, [k]: 2, b: 1, ...o, c(){} };').length) bad.push('get/set pair, computed keys or distinct keys were flagged');
  if (dk('const o = { get a(){return 1}, get a(){return 2} };').length !== 1) bad.push('duplicate getter was not caught');
  return bad;
}

if (typeof vm.SourceTextModule !== 'function') { console.log('FAIL modules-lint: run with node --experimental-vm-modules'); process.exit(1); }
const bad = selfTest();
if (bad.length) { for (const b of bad) console.log('FAIL modules-lint self-test: ' + b); process.exit(1); }

const t0 = Date.now();
const args = process.argv.slice(2);
const files = args.length ? args : walk(ROOT);
const findings = [];
for (const f of files) findings.push(...checkFile(f, readFileSync(f, 'utf8'), relative(ROOT, resolve(f))));
for (const x of findings) console.log(x);
console.log(findings.length ? `FAIL modules-lint: ${findings.length} problem(s) in ${files.length} files` : `PASS modules-lint: ${files.length} files parsed (${Date.now() - t0} ms), no duplicate bindings or syntax errors`);
process.exit(findings.length ? 1 : 0);
