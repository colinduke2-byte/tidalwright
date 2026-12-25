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

// the loader: each file goes to the module that makes that sound in code, and one that fails leaves the code-made sound playing
{ const { makeFakeCtx } = await import('./fakectx.mjs'); const c = makeFakeCtx(48000), src = [], mk = c.createBufferSource; c.createBufferSource = () => { const n = mk(); src.push(n); return n; };
  c.decodeAudioData = () => Promise.resolve(c.createBuffer(1, 48000 * 9, 48000)); globalThis.AudioContext = function () { return c; };
  const { audio } = await import('../../audio.js'), { createAudio } = await import('../../weather.js'), { ambience } = await import('../../ambience.js'), { sfx } = await import('../../sfx.js');
  const W = createAudio(); audio.ensure(); await new Promise((o) => setTimeout(o, 20));
  const old = { sea: W.beds.sea.src, wind: W.beds.wind.src }, defs = {}, tw = { weather: { audio: W }, islandLife: { sound: { define: (k, fn) => { defs[k] = fn; } } } };
  const load = async (list, get) => { R.loaded.done = false; R.loadRecordings(list, get, () => tw, { wait: 0, gap: 0 }); for (let i = 0; i < 200 && !R.loaded.done; i++) await new Promise((o) => setTimeout(o, 5)); };
  await load(R.RECORDINGS, () => Promise.resolve({ ok: false })); const n0 = src.length;
  await load(R.RECORDINGS, () => Promise.reject(new Error('offline')));
  ok('files that fail to load leave every code-made sound playing', src.length === n0 && !old.sea.stopped && !old.wind.stopped && !src.some((s) => s.stopped));
  await load(R.RECORDINGS, () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })); await new Promise((o) => setTimeout(o, 600));
  const loops = src.slice(n0).filter((s) => s.loop), want = R.RECORDINGS.filter((r) => r.loop).length + 1;   // the water along the hull plays through two filters
  ok('each loop plays once, between its marks', loops.length === want && loops.every((s) => s.loopEnd > s.loopStart), `${loops.length} of ${want}`);
  ok('the noise it stands in for stops', old.sea.stopped && old.wind.stopped);
  const n1 = src.length; W.thunder(0, 1, 1); W.thunder(0, 0.1, 1); for (const k of ['wood', 'sand', 'ground', 'snow']) { c.currentTime += 0.3; sfx.step(k, 1); }
  ok('thunder and steps play one take each', src.length === n1 + 6, String(src.length - n1));
  const n2 = src.length; c.currentTime += 1; sfx.step('water', 1); ok('wading is still made in code', src.length > n2);
  ok('the night chorus holds up the recorded crickets, and lets them go', (() => { if (!defs.cricket) return false; const s = { under: false, rain: 0, wind: 3, shoreD: 1e9, quayDist: 1e9, hour: 23 }, t = { player: { mode: 'walk', position: { x: 0, z: 0 } } }; defs.cricket(); for (let i = 0; i < 20; i++) ambience.scene(s, t, 0.2); const up = ambience.targets?.insects; for (let i = 0; i < 100; i++) ambience.scene(s, t, 0.2); return up > 0.5 && ambience.targets.insects < 0.05; })());
  ok('no Web Audio errors', c.errors.length === 0, c.errors.slice(0, 3).join('; ')); }

// the credits show in the game: a fold under the Sound section of the settings panel
const made = [];
const el = (tag) => { const e = { tag, children: [], textContent: '', appendChild(c) { this.children.push(c); return c; } }; made.push(e); return e; };
const note = { id: 'twgSoundNote', parentNode: { inserted: null, insertBefore(n) { this.inserted = n; } }, nextSibling: null };
const fakeDoc = { getElementById: (id) => (id === 'twgSoundNote' ? note : null), createElement: el };
ok('mountCredits adds "Sound credits" under the Sound section', R.mountCredits(fakeDoc, [{ title: 'Frog', author: 'A', licence: 'CC0-1.0', source: 'https://example.org/f' }]) && note.parentNode.inserted?.children[0]?.textContent === 'Sound credits' && note.parentNode.inserted.children[1].textContent.startsWith('Frog: A'));
ok('settings.js keeps the note it hangs from', /id="twgSoundNote"/.test(readFileSync(ROOT + 'settings.js', 'utf8')));

// a publish copy with every recording in one file (join-sounds.py): each comes back byte for byte, from one download
{ const { mkdtempSync, cpSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { spawnSync } = await import('node:child_process');
  const D = mkdtempSync(join(tmpdir(), 'tw-join-')); cpSync(join(ROOT, 'sounds'), join(D, 'sounds'), { recursive: true }); cpSync(join(ROOT, 'recordings.js'), join(D, 'recordings.js'));
  const run = spawnSync('python3', [join(ROOT, 'join-sounds.py'), D], { encoding: 'utf8' }), m = readFileSync(join(D, 'recordings.js'), 'utf8').match(/export const JOINED=(\{.*\});/), J = m && JSON.parse(m[1]);
  let asks = 0; const get = R.joinedFetch(J, async (f) => { asks++; const b = readFileSync(join(D, f)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; }), wrong = [];
  for (const r of J ? R.RECORDINGS : []) { const q = await get(r.file); if (!q.ok || Buffer.compare(Buffer.from(await q.arrayBuffer()), readFileSync(join(ROOT, r.file)))) wrong.push(r.id); }
  ok('a joined publish copy gives every recording back byte for byte, from one download', run.status === 0 && J && !wrong.length && asks === 1 && !existsSync(join(D, R.RECORDINGS[0].file)), run.stderr + wrong.join(', '));
  ok('a joined copy without its file leaves the code-made sounds', (await R.joinedFetch(J, async () => ({ ok: false }))(R.RECORDINGS[0].file)).ok === false && R.JOINED === null);
  rmSync(D, { recursive: true }); }

if (fails) { console.log(`FAIL recordings-node: ${fails} failed`); } else console.log('PASS recordings-node: all checks');
process.exit(fails ? 1 : 0);   // (the audio modules' timers would keep node running)
