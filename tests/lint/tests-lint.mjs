// Lint for the tests themselves: node tests/lint/tests-lint.mjs   (node only, no browser, no hook)
// Prints one line per finding (file:line  rule  text) and exits 1 if there is any, 0 if the tests are clean.
//
// Why: a check once sat inside a trailing comment (`await adv(1.5);   // note ... await A.waitForTimeout(3600); await adv(1);`),
// so the wait never ran and the check ran too early, and nothing said so. These are the patterns that hide a real failure:
//
//   swallowed-code   a trailing // comment (or a /* */ block) that holds statements: `; await ...`, `; ok(...)`, `await x(...)`
//   disabled-check   a comment that is only a check call, like `// ok('name', cond)` (a check switched off by hand)
//   always-true      a check that cannot fail: ok('name', true), ok(true, ...), `|| true`, `.length >= 0`, assert(true)
//   no-exit-code     the file prints FAIL lines but never sets an exit code (process.exit, process.exitCode or throw), so it exits 0 on failure
//   tight-wait       waitForTimeout(n) with n under 150 ms right before a check, outside a pacing loop (flaky on the shared machine)
//
// Allow-list for deliberate cases, two ways:
//   1. on the line itself, a comment `lint-allow <rule>: why`   (for example  `// lint-allow always-true: informational row`)
//   2. in ALLOW below, `'tests/path/file.mjs': { 'rule': 'why' }` for a whole file (for example a screenshot script that prints FAIL
//      for a page it could not load but is not a test). Give a reason, a bare entry is rejected.
//
// Options: --list-rules, --json, and any number of paths (files or folders) to lint instead of all of tests/.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('../../', import.meta.url).pathname;
const RULES = ['swallowed-code', 'disabled-check', 'always-true', 'no-exit-code', 'tight-wait'];

// Whole-file allow-list: path (from the repo root) -> { rule: reason }.
const ALLOW = {
  // (none yet: every finding was fixed in the test itself)
};

// ---- a small JS scanner: finds comments and blanks string contents, so the rules never fire inside a string or a regex ------
// Returns { code: per-line text with string/regex contents blanked and comments removed, comments: [{ line, text, block, trailing }],
//           strings: per-line text with comments removed but strings kept }.
function scan(src) {
  const n = src.length; let i = 0, line = 1;
  const code = [''], keep = [''], comments = [];
  let lastSig = '';   // last significant character, to tell a regex from a division
  const push = (c, k = c) => { if (c === '\n') { code.push(''); keep.push(''); line++; } else { code[code.length - 1] += c; keep[keep.length - 1] += k; } };
  const codeLineHasCode = () => /\S/.test(code[code.length - 1]);
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') {
      let j = i; while (j < n && src[j] !== '\n') j++;
      comments.push({ line, text: src.slice(i + 2, j), block: false, trailing: codeLineHasCode() });
      i = j; continue;
    }
    if (c === '/' && d === '*') {
      let j = src.indexOf('*/', i + 2); if (j < 0) j = n - 2;
      const text = src.slice(i + 2, j);
      comments.push({ line, text, block: true, trailing: codeLineHasCode() });
      for (const ch of text.slice(0)) if (ch === '\n') push('\n');
      push(' '); i = j + 2; continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; else if (c !== '`' && src[j] === '\n') break; j++; }
      const body = src.slice(i + 1, j);
      push(c); push(c === '`' ? '' : ''); // opening quote
      for (const ch of body) { if (ch === '\n') push('\n'); else { code[code.length - 1] += ' '; keep[keep.length - 1] += ch; } }
      push(c); i = j + 1; lastSig = c; continue;
    }
    if (c === '/' && /[(,=:[!&|?{};+\-*%<>~^]|^$/.test(lastSig)) {   // a regex literal
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n') { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; }
      if (src[j] === '/') { push('/'); for (const ch of src.slice(i + 1, j)) { code[code.length - 1] += ' '; keep[keep.length - 1] += ch; } push('/'); i = j + 1; lastSig = '/'; continue; }
    }
    push(c); if (!/\s/.test(c)) lastSig = c; i++;
  }
  return { code, keep, comments };
}

function lintSource(rel, src) {
  const out = [], { code, keep, comments } = scan(src), lines = src.split('\n');
  const allowFile = ALLOW[rel] || {};
  const lineAllows = (ln, rule) => new RegExp(`lint-allow\\s+${rule}\\b`).test(lines[ln - 1] || '');
  const add = (ln, rule, text) => { if (allowFile[rule] || lineAllows(ln, rule)) return; out.push({ file: rel, line: ln, rule, text: String(text).trim().slice(0, 170) }); };

  // swallowed-code and disabled-check
  for (const c of comments) {
    const t = c.text;
    if (/lint-allow/.test(t)) continue;
    if (c.trailing || c.block) {
      if (/;\s*(await\s|ok\(|check\(|chk\(|assert\w*\(|expect\(|process\.exit)/.test(t) || (c.trailing && !c.block && /\bawait\s+[\w$.]+\s*\(/.test(t)))
        add(c.line, 'swallowed-code', (c.block ? '/*' : '//') + t);
    }
    if (/^\s*(await\s+)?(ok|check|chk|assert\w*)\(/.test(t)) add(c.line, 'disabled-check', (c.block ? '/*' : '//') + t);
  }

  // always-true: on code with string contents blanked (so `ok('x', true)` shows as ok('' , true))
  const CHECK = '(?:ok|check|chk|assert\\w*|expect)';
  const alwaysTrue = [
    new RegExp(`\\b${CHECK}\\(\\s*(?:true|1)\\s*[,)]`),                  // the check call with a literal true first
    new RegExp(`\\b${CHECK}\\(\\s*[^,()\\[\\]{}]*,\\s*(?:true|1)\\s*[,)]`),     // the check call with a literal true second (string contents are blanked)
    /\|\|\s*true\b/, /\.length\s*>=\s*0(?![.\d])/, /\b(\d+)\s*===?\s*\1\b(?![.\d])/,
  ];
  code.forEach((ln, k) => {
    const lineNo = k + 1;
    if (/^\s*$/.test(ln)) return;
    for (const re of alwaysTrue) if (re.test(ln)) { add(lineNo, 'always-true', keep[k]); break; }
  });

  // no-exit-code: code that prints a FAIL row, and no way to set a non-zero exit anywhere in the file
  const printsFail = keep.some((ln, k) => /\bFAIL\b/.test(ln) && !/^\s*$/.test(code[k]) && /['"`]/.test(code[k]));
  const setsExit = code.some((ln) => /process\.exit(Code)?\b|\bthrow\b|\bexitCode\b/.test(ln));
  if (printsFail && !setsExit) {
    const k = keep.findIndex((ln, j) => /\bFAIL\b/.test(ln) && /['"`]/.test(code[j]));
    add(k + 1, 'no-exit-code', 'prints FAIL but the file never sets an exit code: ' + keep[k]);
  }

  // tight-wait: a short fixed wait in the same statement or the next line as a check, not in a pacing loop
  code.forEach((ln, k) => {
    const m = /waitForTimeout\(\s*(\d+)\s*\)/.exec(ln);
    if (!m || +m[1] >= 150 || +m[1] === 0) return;
    if (/\b(for|while)\s*\(/.test(ln)) return;
    const near = ln + ' ' + (code[k + 1] || '');
    if (/\b(ok|check|chk)\(/.test(near)) add(k + 1, 'tight-wait', `waitForTimeout(${m[1]}) right before a check: ` + keep[k]);
  });
  return out;
}

function walk(p, acc = []) {
  const st = statSync(p);
  if (st.isDirectory()) { for (const f of readdirSync(p).sort()) { if (f === 'node_modules' || f.startsWith('.')) continue; walk(join(p, f), acc); } }
  else if (/\.(mjs|js)$/.test(p)) acc.push(p);
  return acc;
}

// ---- self-test: the lint must find each pattern in a sample, and stay quiet on the fixed forms (runs every time, a few ms) ----
function selfTest() {
  const bad = [];
  const expect = (name, src, rule, want) => { const got = lintSource('sample.mjs', src).filter((x) => x.rule === rule).length > 0; if (got !== want) bad.push(`${name}: expected ${want ? 'a' : 'no'} ${rule} finding`); };
  expect('wait swallowed by a comment', "await adv(1.5);   // the guest presses Z; await A.waitForTimeout(3600); await adv(1);\n", 'swallowed-code', true);
  expect('await in a trailing comment', "const a = 1;   // then await page.click('x') later\n", 'swallowed-code', true);
  expect('comment that is only prose', "await adv(1.5);   // wait for the toast, then look\n", 'swallowed-code', false);
  expect('allowed on the line', "x();   // lint-allow swallowed-code: prose; await foo(1)\n", 'swallowed-code', false);
  expect('check switched off', "// ok('a thing', cond);\n", 'disabled-check', true);
  expect('ok(name, true)', "ok('a thing', true);\n", 'always-true', true);
  expect('ok(true, name)', "ok(true, 'a thing');\n", 'always-true', true);
  expect('|| true', "ok('a thing', x === 1 || true);\n", 'always-true', true);
  expect('a real condition', "ok('a thing', x === 1, 'info');\n", 'always-true', false);
  expect('true inside a string', "ok('a thing is true, 1', x > 0);\n", 'always-true', false);
  expect('FAIL without an exit code', "const ok = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); };\n", 'no-exit-code', true);
  expect('FAIL with exitCode', "const ok = (n, c) => { if (!c) process.exitCode = 1; console.log((c ? 'PASS ' : 'FAIL ') + n); };\n", 'no-exit-code', false);
  expect('short wait before a check', "await p.waitForTimeout(50); ok('a thing', await q());\n", 'tight-wait', true);
  expect('long wait before a check', "await p.waitForTimeout(400); ok('a thing', await q());\n", 'tight-wait', false);
  expect('short wait in a pacing loop', "for (let k = 0; k < 9; k++) { await p.waitForTimeout(15); }\nok('a thing', q());\n", 'tight-wait', false);
  return bad;
}
const selfBad = selfTest();
if (selfBad.length) { for (const b of selfBad) console.log('FAIL self-test ' + b); process.exit(1); }

const args = process.argv.slice(2);
if (args.includes('--list-rules')) { console.log(RULES.join('\n')); process.exit(0); }
const targets = args.filter((a) => !a.startsWith('--'));
const files = (targets.length ? targets : [join(ROOT, 'tests')]).flatMap((t) => walk(t.startsWith('/') ? t : join(process.cwd(), t)));
const findings = [];
for (const [f, rules] of Object.entries(ALLOW)) for (const [r, why] of Object.entries(rules)) if (!RULES.includes(r) || !String(why).trim()) findings.push({ file: f, line: 0, rule: 'bad-allow', text: `allow-list entry for ${r} needs a known rule and a reason` });
for (const f of files) findings.push(...lintSource(relative(ROOT, f), readFileSync(f, 'utf8')));
if (args.includes('--json')) console.log(JSON.stringify(findings, null, 1));
else for (const x of findings) console.log(`${x.file}:${x.line}  ${x.rule}  ${x.text}`);
// the module check (tests/lint/modules-lint.mjs): duplicate imports or declarations and syntax errors in the game modules and the
// inline module scripts of the html pages. Only on a full run (no path arguments), about half a second.
let modulesBad = 0;
if (!targets.length) {
  const r = spawnSync(process.execPath, ['--expose-internals', '--experimental-vm-modules', '--no-warnings', join(ROOT, 'tests/lint/modules-lint.mjs')], { encoding: 'utf8' });
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
  if (r.status !== 0) modulesBad = 1;
}
console.log(findings.length ? `FAIL tests-lint: ${findings.length} finding(s) in ${files.length} files` : `PASS tests-lint: ${files.length} files, no findings`);
process.exit(findings.length || modulesBad ? 1 : 0);
