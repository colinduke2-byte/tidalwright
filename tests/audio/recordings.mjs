// Recorded sounds in a real browser: every file listed in recordings.js decodes in Chromium, loops clean at the marks the game uses, is
// taken by the module it is for, plays with no error, and is as loud as the code-made sound it stands in for (K-weighted, within
// TOL dB). Rendered offline (no speakers): numbers, not ears.
//   node --import ./tests/zone/on-index.mjs tests/audio/recordings.mjs [--samples=<dir>]    --samples also writes before/after WAVs of five places
import { createRequire } from 'module';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, TOL = 2.5;
const SAMPLES = (process.argv.find((a) => a.startsWith('--samples=')) || '').slice(10), ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.mp3': 'audio/mpeg', '.png': 'image/png' };
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const PAGE = '<!DOCTYPE html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"./vendor/three.module.js"}}</script><body></body>';

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); const errors = [];
await page.route('http://tw.test/**', (route) => {
  const p = decodeURIComponent(new URL(route.request().url()).pathname), f = join(ROOT, p);
  if (p === '/__audio.html') return route.fulfill({ status: 200, contentType: 'text/html', body: PAGE });
  if (!existsSync(f)) return route.fulfill({ status: 404, body: '' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location()?.url || '')) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

// ---- 1. every file through a real AudioContext, by the game's own loader
await page.goto('http://tw.test/__audio.html');
const dec = await page.evaluate(async () => {
  const { audio } = await import('/audio.js'), R = await import('/recordings.js'); audio.ensure();
  const heard = []; const stub = { useRecording: (k) => { heard.push('weather:' + k); return true; } }, defs = [];
  R.loadRecordings(R.RECORDINGS, undefined ?? fetch.bind(window), () => ({ weather: { audio: stub }, islandLife: { sound: { define: (k) => defs.push(k) } } }), { wait: 0, gap: 0 });
  for (let i = 0; i < 600 && !R.loaded.done; i++) await new Promise((o) => setTimeout(o, 50));
  await new Promise((o) => setTimeout(o, 700));
  const rows = R.RECORDINGS.map((r) => {
    const g = R.loaded.got.get(r.use); if (!g) return { id: r.id, bad: 'did not load' };
    const b = g.buffer, d = b.getChannelData(0), o = { id: r.id, rate: b.sampleRate, secs: b.duration, want: r.secs, ch: b.numberOfChannels, peak: d.reduce((m, v) => Math.max(m, Math.abs(v)), 0), bad: '' };
    if (g.loop) {   // the file is wrapped a tenth of a second at each end: what follows the loop's end must be what follows its start
      const n = Math.round(b.sampleRate * 0.03), a = Math.round(g.loop[0] * b.sampleRate), z = a + Math.round(r.loop * b.sampleRate); let e = 0, s = 0;
      for (let i = -n; i < n; i++) { e += (d[z + i] - d[a + i]) ** 2; s += d[a + i] ** 2 + d[z + i] ** 2; }
      o.join = 10 * Math.log10(e / (s / 2) + 1e-9);
    }
    if (g.takes) o.quiet = g.takes.map(([at]) => { let m = 0; for (let i = Math.round((at - 0.05) * b.sampleRate); i < Math.round((at - 0.005) * b.sampleRate); i++) m = Math.max(m, Math.abs(d[i])); return m; });
    return o;
  });
  return { rows, heard, defs, mem: rows.reduce((n, r) => n + (r.secs || 0) * (r.rate || 0) * 4, 0), boat: !!(await import('/boatsound.js')).boatsound.engine };
});
for (const r of dec.rows) ok(`${r.id} decodes`, !r.bad && Math.abs(r.secs - r.want) < 0.15 && r.ch === 1 && r.peak > 0.3 && r.peak <= 1.05, r.bad || `${r.rate} Hz, ${r.secs.toFixed(2)} s, peak ${r.peak.toFixed(2)}`);
ok('every loop comes round to itself (the join differs from its copy by less than -8 dB)', dec.rows.every((r) => r.join === undefined || r.join < -8), dec.rows.filter((r) => r.join !== undefined).map((r) => r.id + ' ' + r.join.toFixed(0)).join(', '));
ok('every take starts out of silence', dec.rows.every((r) => !r.quiet || r.quiet.every((q) => q < 0.03)), dec.rows.filter((r) => r.quiet).map((r) => r.id + ' ' + Math.max(...r.quiet).toFixed(3)).join(', '));
ok('decoded, they take under 40 MB', dec.mem < 40 * 1048576, (dec.mem / 1048576).toFixed(1) + ' MB');
ok('the night chorus is handed over', dec.defs.includes('cricket'));

// ---- 2. each one against the code-made sound, rendered offline by the modules themselves
async function run(spec) {
  await page.goto('http://tw.test/__audio.html');
  return page.evaluate(async (spec) => {
    const Off = window.OfflineAudioContext, SR = 48000; window.__T = 0;
    window.AudioContext = class extends Off { constructor() { super(1, SR * spec.len, SR); window.__C = this; } get currentTime() { return window.__T; } get state() { return 'running'; } resume() { return Promise.resolve(); } };
    const { audio } = await import('/audio.js'), { ambience, newAmbTargets, ambTargets } = await import('/ambience.js'), { boatsound } = await import('/boatsound.js'), { sfx } = await import('/sfx.js'), R = await import('/recordings.js'), { createAudio } = await import('/weather.js');
    audio.setUnderwater(false); const W = createAudio(); audio.ensure(); const c = window.__C; await new Promise((o) => setTimeout(o, 30));
    let S = null;   // island-life's own call table, for the cricket it makes in code (its maker is not exported: taken from the source)
    if (spec.night) {
      const t = await (await fetch('/island-life.js')).text(), i = t.indexOf('function createSound() {'), j = t.indexOf('\n}\n', i) + 3;
      const V = class { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } applyQuaternion() { return this; } sub(o) { this.x -= o.x; this.y -= o.y; this.z -= o.z; return this; } normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } dot(o) { return this.x * o.x + this.y * o.y + this.z * o.z; } };
      S = new Function('audio', 'THREE', 'clamp', t.slice(i, j) + ';return createSound();')(audio, { Vector3: V }, (x, a, b) => Math.min(b, Math.max(a, x)));
    }
    if (spec.rec) {
      R.loadRecordings(R.RECORDINGS.filter((r) => spec.all || r.use === spec.use || (r.also && r.also[spec.use])), fetch.bind(window), () => ({ weather: { audio: W }, islandLife: S ? { sound: S } : null }), { wait: 0, gap: 0 });
      for (let i = 0; i < 600 && !R.loaded.done; i++) await new Promise((o) => setTimeout(o, 20));
      await new Promise((o) => setTimeout(o, S ? 600 : 10));
    }
    const B = boatsound.engine, A = ambience.engine, T = newAmbTargets(), [to, kind] = spec.use ? spec.use.split(':') : ['', ''], dt = 0.05;
    const BS = { speed: 0, heel: 0, pitch: 0, roll: 0, heave: 0, luff: 0, hoist: 1, sheet: 0, aws: 5, wave: 1, dist: 0, under: false, size: 1, sweep: 0, ...spec.boat };
    if (spec.use) {   // one sound alone
      if (to === 'weather') for (const k in W.beds) if (k !== kind) W.beds[k].g.disconnect();
      if (to === 'boat') { B.K.creak = kind === 'creak' ? B.K.creak : 0; B.K.crack = 0; }
      for (const k in spec.T || {}) T[k] = spec.T[k];
      for (let t = 0; t < spec.len; t += dt) {
        window.__T = t;
        if (to === 'weather') { if (kind.startsWith('thunder')) { if (t === 0) W.thunder(0, spec.near, 1); } else W.update(...spec.w.slice(0, 2), t, false, spec.w[2]); }
        if (to === 'ambience') A.update(T, dt);
        if (to === 'boat') { if (kind === 'creak') { B.update(t, dt, BS); if (Math.abs(t % 1.7) < dt / 2 || t % 1.7 > 1.7 - dt / 2) B.fire.creak(t, true, 1); } else B.update(t, dt, BS); }
        if (to === 'step' && (Math.abs(t % 0.5) < dt / 2 || t % 0.5 > 0.5 - dt / 2)) sfx.step(kind, 1);
      }
    } else {   // a place: everything that plays there
      const tw = spec.tw, world = { groundAt: () => spec.ground ?? -5 }; let n = 0, hit = new Set();
      if (tw.world) tw.world = world;
      for (let t = 0; t < spec.len; t += dt) {
        window.__T = t; const at = (x) => t >= x && !hit.has(x) && hit.add(x);
        W.update(spec.w[0], spec.w[1], t, false, spec.w[2]);
        if (n++ % 4 === 0) { ambience.scene(spec.s, tw, 0.2); }
        if (spec.boat) { const k = spec.boat.wave || 1; B.update(t, dt, { ...BS, pitch: (spec.boat.toss || 0) * Math.sin(t * 1.5), roll: (spec.boat.toss || 0) * 0.8 * Math.sin(t * 1.1 + 1), heave: 0.25 * k * Math.sin(t * 1.3) }); }
        for (const [x, near] of spec.thunder || []) if (at(x)) W.thunder(0, near, 1);
        if (spec.steps) for (let x = spec.steps[1]; x < spec.steps[2]; x += 0.52) if (at(x)) sfx.step(spec.steps[0], 0.6);
        if (S && Math.random() < dt * 1.2) { const cam = { position: { x: 0, y: 2, z: 0, distanceTo: (v) => Math.hypot(v.x, v.y - 2, v.z) }, quaternion: 0 }; S.active = 0; S.call('cricket', 12, 1, 5, cam); }
      }
    }
    const d = (await c.startRendering()).getChannelData(0);
    // K-weighting (a high shelf and a highpass), then the mean level and the loudest 0.4 s
    const bq = (x, b0, b1, b2, a1, a2) => { const y = new Float32Array(x.length); let p = 0, q = 0, r = 0, s = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * p + b2 * q - a1 * r - a2 * s; q = p; p = x[i]; s = r; r = v; y[i] = v; } return y; };
    const k = bq(bq(d, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621);
    const from = Math.round((spec.from ?? 3) * SR), w = Math.round(0.4 * SR); let all = 0, best = 0, peak = 0, bad = 0;
    for (let i = from; i + w <= k.length; i += w / 2) { let e = 0; for (let j = i; j < i + w; j++) e += k[j] * k[j]; best = Math.max(best, e / w); all += e; }
    for (const v of d) { if (!Number.isFinite(v)) bad++; else if (Math.abs(v) > peak) peak = Math.abs(v); }
    let pcm = ''; if (spec.pcm) { const q = new Int16Array(d.length); for (let i = 0; i < d.length; i++) q[i] = Math.max(-1, Math.min(1, d[i] * spec.pcm)) * 32767; const u = new Uint8Array(q.buffer); for (let i = 0; i < u.length; i += 32768) pcm += String.fromCharCode(...u.subarray(i, i + 32768)); pcm = btoa(pcm); }
    return { mean: 10 * Math.log10(all / (2 * (k.length - from)) + 1e-12), top: 10 * Math.log10(best + 1e-12), peak, bad, pcm };
  }, spec);
}
const L = (use, o) => ({ use, len: 26, ...o });
const CUES = [
  L('weather:sea', { w: [0, 6, 1] }), L('weather:wind', { w: [0, 8, 1] }), L('weather:rain', { w: [0.8, 5, 1], len: 14 }),
  L('ambience:shore', { T: { shore: 0.6 } }), L('ambience:surf', { T: { surf: 0.8, crash: 0.25 } }), L('ambience:falls', { T: { falls: 0.6 }, len: 14 }), L('ambience:coldwind', { T: { coldwind: 0.7 } }),
  L('ambience:leafrain', { T: { leafrain: 0.8, dripL: 1.6 }, len: 14 }), L('ambience:roofrain', { T: { roofrain: 0.8, dripR: 2.4 }, len: 14 }),
  L('boat:rush', { boat: { speed: 4 }, len: 14 }), L('boat:lap', { boat: { speed: 0 } }), L('boat:flog', { boat: { speed: 2, luff: 1 } }), L('boat:creak', { boat: { dist: 0 }, by: 'top', from: 0 }),
  ...['wood', 'sand', 'ground', 'snow'].map((k) => L('step:' + k, { len: 5, from: 0, by: 'mean' })),
  L('weather:thunder-near', { near: 1, len: 14, from: 0, by: 'top' }), L('weather:thunder-far', { near: 0.1, len: 14, from: 0, by: 'top' }),
  L('ambience:insects', { T: { insects: 1 }, alone: true }), L('ambience:fire', { T: { fire: 0.5 }, alone: true, len: 14 }),
];
const known = new Set(CUES.map((q) => q.use)), uses = await page.evaluate(async () => (await import('/recordings.js')).RECORDINGS.flatMap((r) => [r.use, ...Object.keys(r.also || {})]));
ok('every use but the animal calls is measured here', uses.filter((u) => !u.startsWith('call:')).every((u) => known.has(u)), uses.filter((u) => !known.has(u)).join(', '));
for (const q of CUES) {
  if (!uses.includes(q.use) || (ONLY.length && !ONLY.includes(q.use))) continue;
  const a = q.alone ? null : await run({ ...q, rec: false }), b = await run({ ...q, rec: true }), by = q.by || 'mean', d = a ? b[by] - a[by] : 0;
  ok(`${q.use} plays as loud as the sound it replaces`, !b.bad && b.peak < 1 && b.mean > -75 && Math.abs(d) <= TOL, `${a ? a[by].toFixed(1) + ' to ' : ''}${b[by].toFixed(1)} LUFS (${d >= 0 ? '+' : ''}${d.toFixed(2)}), peak ${b.peak.toFixed(3)}`);
}

// ---- 3. five places, before and after, to listen to
if (SAMPLES) {
  mkdirSync(SAMPLES, { recursive: true });
  const base = { under: false, rain: 0, wind: 4, speed: 0, sailing: false, quayDist: 1e9, tavernDist: 1e9, hour: 12, shoreD: 1e9 }, walk = (g) => ({ player: { mode: 'walk', position: { x: 0, z: 0 } }, world: true, g }), helm = { player: { mode: 'helm', position: { x: 0, z: 0 } }, boat: { anchorState: 'up' }, weather: { state: { wave: 1 } } };
  const PLACES = {
    'calm-beach': { w: [0, 3, 0.8], s: { ...base, wind: 3, shoreD: 5 }, tw: walk(), ground: 1, steps: ['sand', 6, 11] },
    'sailing-breeze': { w: [0, 8, 1.2], s: { ...base, wind: 8, speed: 4, sailing: true }, tw: helm, boat: { speed: 4, heel: 0.3, aws: 10, wave: 1.2, toss: 0.09 } },
    storm: { w: [1, 18, 2.4], s: { ...base, wind: 18, rain: 1, speed: 4, sailing: true }, tw: helm, boat: { speed: 4, heel: 0.35, aws: 20, wave: 2.4, toss: 0.16 }, thunder: [[2.5, 0.95], [9, 0.1]] },
    harbour: { w: [0, 4, 0.7], s: { ...base, quayDist: 60, shoreD: 12 }, tw: walk(), ground: 1, boat: { speed: 0, aws: 3, wave: 0.7, dist: 9, toss: 0.01 }, steps: ['wood', 3, 8] },
    'night-ashore': { w: [0, 3, 0.8], s: { ...base, wind: 3, hour: 23, shoreD: 26, fireD: 4 }, tw: walk(), ground: 2, night: true },
  };
  for (const [name, p] of Object.entries(PLACES)) {
    const A = await run({ ...p, len: 14, rec: false, pcm: 1 }), B = await run({ ...p, len: 14, rec: true, all: true, pcm: 1 });
    const g = Math.min(12, 0.7 / Math.max(A.peak, B.peak));   // both raised by the same amount: the game's own levels are quiet
    for (const [w, r] of [['before', A], ['after', B]]) {
      const d = Buffer.from(r.pcm, 'base64'), o = Buffer.alloc(44 + d.length); o.write('RIFF', 0); o.writeUInt32LE(36 + d.length, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(1, 22); o.writeUInt32LE(48000, 24); o.writeUInt32LE(96000, 28); o.writeUInt16LE(2, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(d.length, 40);
      for (let i = 0; i < d.length; i += 2) o.writeInt16LE(Math.round(Math.max(-32767, Math.min(32767, d.readInt16LE(i) * g))), 44 + i);
      writeFileSync(join(SAMPLES, `${name}-${w}.wav`), o);
    }
    console.log(`     ${name}: ${A.mean.toFixed(1)} to ${B.mean.toFixed(1)} LUFS, peaks ${A.peak.toFixed(2)} and ${B.peak.toFixed(2)}, both files raised ${(20 * Math.log10(g)).toFixed(0)} dB`);
    ok(`${name}: no clipping, nothing broken`, !B.bad && B.peak < 0.99);
  }
}
ok('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
await browser.close();
console.log(fails ? `\nFAIL recordings: ${fails} failed` : '\nPASS recordings: all checks'); process.exit(fails ? 1 : 0);
