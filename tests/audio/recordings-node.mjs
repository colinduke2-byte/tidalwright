// Phase 9 recorded sounds: every file shipped in sounds/ has a credits entry (recordings.js RECORDINGS and docs/SOUND-CREDITS.md),
// every entry's licence allows use in a commercial game, and the credits show in the game. Node only.
// Prints PASS or FAIL per check and exits 1 on a failure.   node tests/audio/recordings-node.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const ROOT = new URL('../../', import.meta.url).pathname;
const R = await import('../../recordings.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

const files = [];
(function walk(d) { for (const f of readdirSync(join(ROOT, d))) { const p = d + '/' + f; if (statSync(join(ROOT, p)).isDirectory()) walk(p); else if (f !== 'README.md') files.push(p); } })('sounds');
const listed = new Set(R.RECORDINGS.map((r) => r.file));
const unlisted = files.filter((f) => !listed.has(f));
ok('every shipped recording in sounds/ has a credits entry in recordings.js', unlisted.length === 0, unlisted.join(', '));
const missing = R.RECORDINGS.filter((r) => !existsSync(join(ROOT, r.file)));
ok('every credits entry has its file', missing.length === 0, missing.map((r) => r.id).join(', '));
const bad = R.checkRecordings();
ok('every entry: source, author, title, an allowed licence, its own folder, a small file', bad.length === 0, bad.slice(0, 4).join('; '));
const sizes = R.RECORDINGS.filter((r) => existsSync(join(ROOT, r.file)) && statSync(join(ROOT, r.file)).size !== r.bytes);
ok('each entry gives its file size truly', sizes.length === 0, sizes.map((r) => r.id).join(', '));
const doc = readFileSync(ROOT + 'docs/SOUND-CREDITS.md', 'utf8');
const notInDoc = R.RECORDINGS.filter((r) => !doc.includes(r.file) || !doc.includes(r.author) || !doc.includes(r.source));
ok('docs/SOUND-CREDITS.md lists each recording with its file, author and source', notInDoc.length === 0, notInDoc.map((r) => r.id).join(', '));
ok('the licence check refuses a licence the game may not ship', R.checkRecordings([{ id: 'x', use: 'call:frog', file: 'sounds/x/a.ogg', title: 't', author: 'a', licence: 'CC-BY-NC-4.0', source: 'https://example.org/x', bytes: 10 }]).some((s) => /licence/.test(s)));
ok('the licence check refuses a file outside its own folder', R.checkRecordings([{ id: 'x', use: 'call:frog', file: 'sounds/a.ogg', title: 't', author: 'a', licence: 'CC0-1.0', source: 'https://example.org/x', bytes: 10 }]).some((s) => /own folder/.test(s)));
ok('a good entry passes', R.checkRecordings([{ id: 'x', use: 'call:frog', file: 'sounds/x/a.ogg', title: 't', author: 'a', licence: 'CC-BY-4.0', source: 'https://example.org/x', bytes: 10 }]).length === 0);
ok('credits lines name the author, licence and source', R.creditsLines([{ title: 'Frog', author: 'A. B.', licence: 'CC-BY-4.0', source: 'https://example.org/f' }])[0] === 'Frog: A. B., CC BY 4.0, https://example.org/f');

// a recorded call goes into island-life's call table and plays through the call's own positional gain
{ const { makeFakeCtx } = await import('./fakectx.mjs'); const c = makeFakeCtx(); const defs = {};
  const sound = { jit: 1.03, define: (k, fn) => { defs[k] = fn; } }, buf = c.createBuffer(1, 11025, 22050);
  ok('hookCall defines the call kind on island-life\'s sound', R.hookCall(sound, 'laugh', buf, () => c) && typeof defs.laugh === 'function');
  const out = c.createGain(); c.currentTime = 1; defs.laugh(out, 1.02);
  ok('the recorded call plays with no Web Audio errors', c.errors.length === 0, c.errors.join('; '));
  ok('hookCall refuses without a call table', !R.hookCall(null, 'laugh', buf) && !R.hookCall({}, 'laugh', buf)); }

// the credits show in the game: a fold under the Sound section of the settings panel
const made = [];
const el = (tag) => { const e = { tag, children: [], textContent: '', appendChild(c) { this.children.push(c); return c; } }; made.push(e); return e; };
const note = { id: 'twgSoundNote', parentNode: { inserted: null, insertBefore(n) { this.inserted = n; } }, nextSibling: null };
const fakeDoc = { getElementById: (id) => (id === 'twgSoundNote' ? note : null), createElement: el };
ok('mountCredits adds "Sound credits" under the Sound section', R.mountCredits(fakeDoc, [{ title: 'Frog', author: 'A', licence: 'CC0-1.0', source: 'https://example.org/f' }]) && note.parentNode.inserted?.children[0]?.textContent === 'Sound credits' && note.parentNode.inserted.children[1].textContent.startsWith('Frog: A'));
ok('settings.js keeps the note it hangs from', /id="twgSoundNote"/.test(readFileSync(ROOT + 'settings.js', 'utf8')));

if (fails) { console.log(`FAIL recordings-node: ${fails} failed`); process.exitCode = 1; } else console.log('PASS recordings-node: all checks');
