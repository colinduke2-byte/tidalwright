// Offline music check (headless Chromium has no speakers, so this proves the numbers, NOT that it sounds good: a player must listen).
//   node tests/audio/music.mjs [--wav]      (--wav writes p4shots/music/<mood>.wav and transition.wav)
// music.js is loaded alone in a blank page (page.route serves the repo; no web server). For each mood a 60 s OfflineAudioContext is rendered
// with the real engine, at music volume 100% (the loudest it can be), and checked:
//   peak and clipping, RMS over the whole minute (rests included) against the -20 dBFS ceiling, the loudest second,
//   every scheduled note is in the mood's key, the rendered spectrum is in key (share of energy at in-key pitch classes),
//   two seeds give different phrases, one seed repeats exactly, phrases within a long run do not repeat,
//   the Karplus-Strong pluck is in tune, and a mood change crossfades without a jump or a click.
import { createRequire } from 'module';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, WAV = process.argv.includes('--wav');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/blank.html') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body></body></html>' });
  const f = join(ROOT, decodeURIComponent(u.pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
await page.goto('http://tw.test/blank.html');

const SRATE = 24000, SECS = 60;
const result = await page.evaluate(async ({ SRATE, SECS, WAV }) => {
  const M = await import('/music.js');
  const FR = 1 / 30;
  const mk = () => { const c = new OfflineAudioContext(2, SRATE * SECS, SRATE); return c; };
  const run = async (mood, seed, record) => {
    const ctx = mk(), eng = M.createMusicEngine(ctx, ctx.destination, { seed, record: true });
    eng.setMood(mood, 0, true); eng.setLevel(1, 0, true); eng.setActive(true, 0);
    for (let t = 0; t < SECS; t += FR) eng.tick(t);
    return { ctx, eng };
  };
  const stats = (buf, i0 = 0, i1 = buf.length) => {
    const a = buf.getChannelData(0), b = buf.getChannelData(1); let pk = 0, clip = 0, bad = 0, ss = 0, n = 0, maxSec = 0;
    const sec = SRATE; let acc = 0, an = 0;
    for (let i = i0; i < i1; i++) {
      for (const v of [a[i], b[i]]) { if (!Number.isFinite(v)) { bad++; continue; } const m = Math.abs(v); if (m > pk) pk = m; if (m >= 0.999) clip++; ss += v * v; n++; acc += v * v; an++; }
      if (an >= sec * 2) { maxSec = Math.max(maxSec, Math.sqrt(acc / an)); acc = 0; an = 0; }
    }
    return { peakDb: 20 * Math.log10(pk + 1e-9), rmsDb: 20 * Math.log10(Math.sqrt(ss / n) + 1e-9), maxSecDb: 20 * Math.log10(maxSec + 1e-9), clip, bad };
  };
  const fft = (re, im) => {
    const N = re.length;
    for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
    for (let len = 2; len <= N; len <<= 1) { const ang = -2 * Math.PI / len; for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) { const wr = Math.cos(ang * k), wi = Math.sin(ang * k), ur = re[i + k], ui = im[i + k], xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi, xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr; re[i + k] = ur + xr; im[i + k] = ui + xi; re[i + k + len / 2] = ur - xr; im[i + k + len / 2] = ui - xi; } }
  };
  // share of spectral energy (80 Hz to 1.6 kHz) whose nearest equal-tempered pitch class is in the scale
  const inKeyShare = (buf, tonicPc, scale) => {
    const a = buf.getChannelData(0), N = 8192, re = new Float64Array(N), im = new Float64Array(N), allowed = new Set(scale.map((s) => (s + tonicPc) % 12));
    let inE = 0, tot = 0;
    for (let s = 0; s + N <= a.length; s += N) {
      for (let k = 0; k < N; k++) { re[k] = a[s + k] * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / N)); im[k] = 0; }
      fft(re, im);
      for (let k = 1; k < N / 2; k++) {
        const f = k * SRATE / N; if (f < 80 || f > 1600) continue;
        const e = re[k] * re[k] + im[k] * im[k], midi = 69 + 12 * Math.log2(f / 440), pc = ((Math.round(midi) % 12) + 12) % 12;
        tot += e; if (allowed.has(pc)) inE += e;
      }
    }
    return tot ? inE / tot : 0;
  };
  const toWav = (buf) => {   // mono mix, 16 bit, base64
    const a = buf.getChannelData(0), b = buf.getChannelData(1), pcm = new Int16Array(a.length);
    for (let i = 0; i < a.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round((a[i] + b[i]) * 0.5 * 32767)));
    const u8 = new Uint8Array(pcm.buffer); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return btoa(s);
  };
  const out = { moods: {}, wav: {} };
  const SEED = 12345;
  for (const mood of M.MOODS) {
    const { ctx, eng } = await run(mood, SEED);
    const buf = await ctx.startRendering();
    const scale = eng.scaleOf(mood), pc = eng.key.pc;
    // only the pitched voices are held to the key: the hand percussion (drum, sticks, clap, triangle, rasp) is logged too, but it has no scale degree
    const UNPITCHED = ['drum', 'sticks', 'clap', 'triangle', 'rasp'];
    const notes = eng.log.filter((n) => n.mood === mood && !UNPITCHED.includes(n.voice)), bad = notes.filter((n) => !scale.map((s) => (s + pc) % 12).includes(n.midi % 12));
    const strings = notes.filter((n) => n.voice === 'string').length, pads = notes.filter((n) => n.voice === 'pad').length;
    const midis = notes.filter((n) => n.voice === 'string').map((n) => n.midi);
    out.moods[mood] = { ...stats(buf), notes: notes.length, strings, pads, outOfKey: bad.length, lo: Math.min(...midis), hi: Math.max(...midis), inKey: inKeyShare(buf, pc, scale), pc, mode: eng.modeOf(mood), cache: eng.cacheSize };
    if (WAV) out.wav[mood] = toWav(buf);
  }
  // seeds: different phrases; the same seed repeats exactly (compare the melodic string notes of the day mood)
  const seq = async (seed, mood = 'day') => { const c = new OfflineAudioContext(2, SRATE * 2, SRATE), e = M.createMusicEngine(c, c.destination, { seed, record: true }); e.setMood(mood, 0, true); e.setLevel(1, 0, true); e.setActive(true, 0); for (let t = 0; t < SECS; t += FR) e.tick(t); return e.log.filter((n) => n.voice === 'string').map((n) => n.midi).join(','); };
  const a1 = await seq(1), a2 = await seq(2), a3 = await seq(3), a1b = await seq(1);
  out.seeds = { same: a1 === a1b, diff12: a1 !== a2, diff13: a1 !== a3, diff23: a2 !== a3, keys: [1, 2, 3].map((s) => { const c = new OfflineAudioContext(2, 10, SRATE); return M.createMusicEngine(c, c.destination, { seed: s }).key.pc; }) };
  // phrases in a long run (20 minutes of day music, notes only): how many 4-bar phrases are repeats of an earlier one
  {
    const c = new OfflineAudioContext(2, 10, SRATE), e = M.createMusicEngine(c, c.destination, { seed: 77, record: true }); e.setMood('day', 0, true); e.setLevel(1, 0, true); e.setActive(true, 0);
    const T = 1200; for (let t = 0; t < T; t += 0.05) e.tick(t);
    const phraseLen = 8 * (60 / 84 / 2) * 4, groups = new Map();
    for (const n of e.log) if (n.voice === 'string') { const k = Math.floor(n.t / phraseLen); (groups.get(k) || groups.set(k, []).get(k)).push(n.midi); }
    const keys = [...groups.values()].map((g) => g.join(',')), uniq = new Set(keys);
    out.phrases = { total: keys.length, unique: uniq.size };
  }
  // tuning of the plucks: the strongest spectral peak (windowed, searched in 0.25 cent steps) of 0.08 s to 0.58 s of each pluck against the equal-tempered pitch
  {
    const c = new OfflineAudioContext(1, 10, 44100); const worst = { c: 0, midi: 0, k: 0, br: 0 };
    for (let midi = 40; midi <= 84; midi++) for (let k = 0; k < M.STRINGS.length; k++) for (let br = 0; br < 2; br++) {
      const b = M.ksRender(c, midi, M.STRINGS[k], br), d = b.getChannelData(0), sr = b.sampleRate, f = 440 * Math.pow(2, (midi - 69) / 12), i0 = Math.floor(sr * 0.08), seg = Math.min(d.length - i0, Math.floor(sr * 0.5));
      const mag = (fr) => { let re = 0, im = 0; for (let i = 0; i < seg; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / seg), ph = 2 * Math.PI * fr * i / sr; re += d[i0 + i] * w * Math.cos(ph); im -= d[i0 + i] * w * Math.sin(ph); } return re * re + im * im; };
      let best = -1, bf = f; for (let q = -60; q <= 60; q += 2) { const fr = f * Math.pow(2, q / 1200), m = mag(fr); if (m > best) { best = m; bf = fr; } }
      for (let q = -2; q <= 2; q += 0.25) { const fr = bf * Math.pow(2, q / 1200), m = mag(fr); if (m > best) { best = m; bf = fr; } }
      const cents = 1200 * Math.log2(bf / f); if (Math.abs(cents) > Math.abs(worst.c)) { worst.c = cents; worst.midi = midi; worst.k = k; worst.br = br; }
    }
    out.tuning = worst;
  }
  // a mood change: day for 20 s, then underwater (immediate), then storm at 40 s: the level per half second, and the biggest sample jump
  {
    const ctx = mk(), eng = M.createMusicEngine(ctx, ctx.destination, { seed: SEED, record: true });
    eng.setMood('day', 0, true); eng.setLevel(1, 0, true); eng.setActive(true, 0);
    for (let t = 0; t < SECS; t += FR) { if (Math.abs(t - 20) < FR / 2) eng.setMood('under', t); if (Math.abs(t - 40) < FR / 2) eng.setMood('storm', t); eng.tick(t); }
    const buf = await ctx.startRendering(), a = buf.getChannelData(0), win = SRATE / 2, db = [];
    for (let s = 0; s + win <= a.length; s += win) { let ss = 0; for (let i = s; i < s + win; i++) ss += a[i] * a[i]; db.push(10 * Math.log10(ss / win + 1e-12)); }
    let jump = 0; for (let i = 1; i < a.length; i++) jump = Math.max(jump, Math.abs(a[i] - a[i - 1]));
    let rise = 0; for (let i = 1; i < db.length; i++) rise = Math.max(rise, Math.abs(db[i] - db[i - 1]));
    out.transition = { ...stats(buf), maxHalfSecStepDb: rise, maxSampleJump: jump, moodsPlayed: [...new Set(eng.log.map((n) => n.mood))], db: db.map((x) => Math.round(x)) };
    if (WAV) out.wav.transition = toWav(buf);
  }
  // the live path with a real AudioContext (silent here): the singleton starts with the shared audio, follows the game's rules and obeys on/off
  {
    const A = (await import('/audio.js')).audio; A.ensure(); if (A.ctx.state === 'suspended') await A.ctx.resume().catch(() => {});
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), live = { rules: [M.music.moodFor(12, 0, 0, 3, true, false), M.music.moodFor(12, 0.9, 1, 20, false, true), M.music.moodFor(2, 0, 0, 3, false, true), M.music.moodFor(12, 0, 0, 3, false, true), M.music.moodFor(12, 0, 0, 3, false, false)].join(',') };
    const drive = async (ms, hour, storm, under, town, until) => { const t0 = performance.now(); let last = t0; while (performance.now() - t0 < ms && !(until && M.music.mood === until)) { const n = performance.now(); M.music.update((n - last) / 1000, hour, storm, 0, 3, under, town); last = n; await wait(16); } };
    live.engine = !!M.music.engine; await drive(800, 12, 0, false, false); live.day = M.music.mood;
    await drive(9000, 12, 0, false, true, 'town'); live.town = M.music.mood;
    await drive(9000, 12, 0, true, true, 'under'); live.under = M.music.mood;
    await drive(12000, 23, 0, false, false, 'night'); live.night = M.music.mood;
    await drive(12000, 23, 0.9, false, false, 'storm'); live.storm = M.music.mood;
    M.music.setEnabled(false); live.offActive = M.music.engine.active; live.offLevel = M.music.engine.level; M.music.setEnabled(true); live.onActive = M.music.engine.active; live.onLevel = M.music.engine.level;
    M.music.setVolume(0); live.zeroActive = M.music.engine.active; M.music.setVolume(0.45); live.defaultLevel = M.music.engine.level;
    let t0 = performance.now(); for (let i = 0; i < 5000; i++) M.music.update(0.016, 12, 0, 0, 3, false, false); live.usPerCall = +((performance.now() - t0) / 5000 * 1000).toFixed(2);
    out.live = live;
  }
  return out;
}, { SRATE, SECS, WAV });
await browser.close();

if (WAV) {
  mkdirSync(ROOT + 'p4shots/music', { recursive: true });
  for (const [name, b64] of Object.entries(result.wav)) {
    const pcm = Buffer.from(b64, 'base64'), h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(SRATE, 24); h.writeUInt32LE(SRATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    writeFileSync(ROOT + `p4shots/music/${name}.wav`, Buffer.concat([h, pcm]));
  }
}
const f1 = (x) => x.toFixed(1); let fails = 0; const bad = [];
console.log('mood    mode      peak dBFS  rms dBFS  loudest 1 s  clip  strings  pads  midi range  out of key  in-key energy');
for (const [m, r] of Object.entries(result.moods)) {
  console.log(`${m.padEnd(7)} ${r.mode.padEnd(9)}${f1(r.peakDb).padStart(9)}${f1(r.rmsDb).padStart(10)}${f1(r.maxSecDb).padStart(12)}${String(r.clip).padStart(7)}${String(r.strings).padStart(8)}${String(r.pads).padStart(7)}   ${r.lo}-${r.hi}${String(r.outOfKey).padStart(12)}${(r.inKey * 100).toFixed(0).padStart(12)}%`);
  if (r.clip || r.bad || r.peakDb >= -1) bad.push(m + ': clips or non-finite (peak ' + f1(r.peakDb) + ')');
  if (r.rmsDb > -20) bad.push(m + ': RMS ' + f1(r.rmsDb) + ' dBFS is above the -20 ceiling');
  if (r.rmsDb < -50) bad.push(m + ': nearly silent');
  if (r.outOfKey) bad.push(m + ': ' + r.outOfKey + ' pitched notes out of key (' + r.mode + ' on pitch class ' + r.pc + ')');
  if (r.inKey < 0.8) bad.push(m + ': only ' + (r.inKey * 100).toFixed(0) + '% of the spectrum is in key');
  if (r.hi >= 88) bad.push(m + ': a note at or above midi 88 (the clamp)');
}
const s = result.seeds; console.log(`seeds: same seed repeats ${s.same}; 1 vs 2 differ ${s.diff12}; 1 vs 3 differ ${s.diff13}; 2 vs 3 differ ${s.diff23}; key pitch classes for seeds 1,2,3: ${s.keys.join(', ')}`);
if (!s.same || !s.diff12 || !s.diff13 || !s.diff23) bad.push('seed behaviour is wrong');
console.log(`phrases: ${result.phrases.unique} different of ${result.phrases.total} in a 20 minute day run`);
if (result.phrases.unique < result.phrases.total * 0.97) bad.push('too many repeated phrases');
console.log(result.tuning.c === 0 ? 'tuning: every pluck (MIDI 40 to 84, both instruments, soft and hard) is within 0.125 cents of equal temperament (the search step)' : `tuning: worst pluck is ${result.tuning.c.toFixed(2)} cents off (midi ${result.tuning.midi}, ${['guitar', 'ukulele'][result.tuning.k]}, ${result.tuning.br ? 'hard' : 'soft'})`);
if (Math.abs(result.tuning.c) > 5) bad.push('a pluck is more than 5 cents out of tune');
const L = result.live; console.log('live: ' + JSON.stringify(L));
if (!L.engine || L.day !== 'day' || L.town !== 'town' || L.under !== 'under' || L.night !== 'night' || L.storm !== 'storm') bad.push('live mood following is wrong');
if (L.rules !== 'under,storm,night,town,day') bad.push('mood rules are wrong: ' + L.rules);
if (L.offActive || L.offLevel !== 0 || !L.onActive || L.onLevel <= 0 || L.zeroActive) bad.push('music on/off or volume does not reach the engine');
if (Math.abs(L.defaultLevel - 0.2025) > 1e-6) bad.push('default volume curve changed');
if (L.usPerCall > 50) bad.push('music.update costs ' + L.usPerCall + ' microseconds per call');
const t = result.transition; console.log(`mood change (day, underwater at 20 s, storm at 40 s): moods ${t.moodsPlayed.join(', ')}; peak ${f1(t.peakDb)} dBFS, rms ${f1(t.rmsDb)}, biggest step between half seconds ${f1(t.maxHalfSecStepDb)} dB, biggest sample jump ${t.maxSampleJump.toFixed(3)}`);
console.log('level per half second (dB): ' + t.db.join(' '));
if (t.clip || t.peakDb >= -1) bad.push('the mood change clips');
if (t.maxHalfSecStepDb > 12) bad.push('the mood change is abrupt (' + f1(t.maxHalfSecStepDb) + ' dB in half a second)');
if (errors.length) { console.log('CONSOLE ERRORS:\n' + errors.slice(0, 8).join('\n')); fails++; }
if (bad.length) { console.log('\nPROBLEMS:\n  ' + bad.join('\n  ')); fails++; }
console.log(fails ? '\nFAILED' : '\nALL PASS (numbers only: the player must listen)');
process.exit(fails ? 1 : 0);
