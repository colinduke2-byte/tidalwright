// Offline check of boatsound.js (headless Chromium has no speakers: this proves levels, clipping, behaviour and rate limits, NOT that it sounds
// good. A player must listen). boatsound.js is loaded alone in a blank page and driven by scripted boat states, each rendered in its own
// OfflineAudioContext (the full game audio is not started: that can get the page killed on this shared machine).
//   node tests/audio/boat.mjs [--wav]      (--wav writes p4shots/boat/<scenario>.wav so someone can listen)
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

const SR = 24000, SECS = 60;
const res = await page.evaluate(async ({ SR, SECS, WAV }) => {
  const { createBoatSound } = await import('/boatsound.js');
  const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const base = { speed: 0, heel: 0, pitch: 0, roll: 0, heave: 0, luff: 0, hoist: 1, sheet: 0.6, aws: 4, wave: 1, anchored: false, dist: 0, under: false };
  const sw = (t, per, ph = 0) => Math.sin(2 * Math.PI * t / per + ph);
  // pitch(t) etc. are analytic so the "waves" are known: the pitch rate is the derivative
  const SC = {
    calm:    (t) => ({ ...base, speed: 3, heel: 0.1, pitch: 0.08 * sw(t, 5), roll: 0.05 * sw(t, 6), heave: 0.3 * sw(t, 5), aws: 5, wave: 1 }),
    fresh:   (t) => ({ ...base, speed: 5, heel: 0.3, pitch: 0.1 * sw(t, 4), roll: 0.08 * sw(t, 5), heave: 0.35 * sw(t, 4), aws: 11, wave: 1.6, luff: 0.03 }),
    heavy:   (t) => ({ ...base, speed: 4.5, heel: 0.45, pitch: 0.25 * sw(t, 3.2) + 0.05 * sw(t, 1.3), roll: 0.1 * sw(t, 4) + 0.03 * sw(t, 1.7), heave: 0.6 * sw(t, 3.2), aws: 20, wave: 3, luff: 0.15 * (0.5 + 0.5 * sw(t, 7)) }),
    luffing: (t) => ({ ...base, speed: 1, heel: 0.02, pitch: 0.04 * sw(t, 5), heave: 0.2 * sw(t, 5), luff: 0.85, aws: 7, wave: 1 }),
    lightluff: (t) => ({ ...base, speed: 2, heel: 0.05, pitch: 0.04 * sw(t, 5), heave: 0.2 * sw(t, 5), luff: 0.3 + 0.1 * sw(t, 9), aws: 5, wave: 1 }),
    anchor:  (t) => ({ ...base, speed: 0, hoist: 0, anchored: true, pitch: 0.01 * sw(t, 4), heave: 0.2 * sw(t, 4), aws: 6, wave: 1.2 }),
    trim:    (t) => ({ ...base, speed: 3, heel: 0.15, aws: 6, sheet: t < 10 ? 0.9 : t < 14 ? 0.9 - (t - 10) * 0.18 : t < 25 ? 0.18 : t < 30 ? 0.18 + (t - 25) * 0.14 : 0.88 }),
    flat:    () => ({ ...base, speed: 0.9, heel: 0, aws: 3 }),   // no waves, no events: nothing may be created per frame
  };
  const rampSpeed = (t) => ({ ...base, speed: Math.min(7, t / 6), heel: 0.1, aws: 5 });   // 0..7 m/s over 42 s, flat sea
  // a small real FFT for the centroid
  const fft = (re, im) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } } };
  const centroid = (d, i0, i1) => { const N = 4096, re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(N / 2); let c = 0;
    for (let s = i0; s + N <= i1; s += N) { for (let i = 0; i < N; i++) { re[i] = d[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; } fft(re, im); for (let k = 0; k < N / 2; k++) P[k] += re[k] * re[k] + im[k] * im[k]; c++; }
    let num = 0, den = 0; for (let k = 1; k < N / 2; k++) { num += k * SR / N * P[k]; den += P[k]; } return den ? num / den : 0; };
  const hiShare = (d, i0, i1, f) => { const N = 4096, re = new Float64Array(N), im = new Float64Array(N); let hi = 0, all = 0;
    for (let s = i0; s + N <= i1; s += N) { for (let i = 0; i < N; i++) { re[i] = d[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; } fft(re, im); for (let k = 1; k < N / 2; k++) { const p = re[k] * re[k] + im[k] * im[k]; all += p; if (k * SR / N > f) hi += p; } } return all ? hi / all : 0; };
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));
  const rms = (d, i0, i1) => { let s = 0; for (let i = i0; i < i1; i++) s += d[i] * d[i]; return Math.sqrt(s / Math.max(1, i1 - i0)); };
  const wav = (d) => { const n = d.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b); const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
    let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };

  const run = async (name, gen, { secs = SECS, mod = null, count = false } = {}) => {
    const ctx = new OfflineAudioContext(1, SR * secs, SR), log = [];
    let created = 0;
    if (count) for (const fn of ['createBufferSource', 'createOscillator', 'createGain', 'createBiquadFilter']) { const o = ctx[fn].bind(ctx); ctx[fn] = (...a) => { created++; return o(...a); }; }
    const eng = createBoatSound(ctx, ctx.destination, { rand: seeded(7), log });
    const base0 = created, dt = 1 / 30, rates = [];
    for (let t = 0; t < secs; t += dt) { const S = gen(t); if (mod) mod(S, t); eng.update(t, dt, S); }
    const buf = await ctx.startRendering(), d = buf.getChannelData(0);
    let peak = 0, clip = 0, bad = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (!Number.isFinite(a)) bad++; if (a > peak) peak = a; if (a >= 0.999) clip++; }
    const i0 = SR * 4;                                               // skip the first seconds (the layers fade in)
    const win = []; for (let s = 0; s + SR <= d.length; s += SR) win.push(db(rms(d, s, s + SR)));
    const kinds = {}; for (const e of log) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    // most events of one kind inside any one-second window (machine-gun check) and the shortest gap
    const per = {}, minGap = {};
    for (const k in kinds) { const ts = log.filter((e) => e.kind === k).map((e) => e.t); let mx = 0, j = 0, mg = 9; for (let i = 0; i < ts.length; i++) { while (ts[i] - ts[j] >= 1) j++; mx = Math.max(mx, i - j + 1); if (i) mg = Math.min(mg, ts[i] - ts[i - 1]); } per[k] = mx; minGap[k] = +mg.toFixed(3); }
    const out = { name, peakDb: +db(peak).toFixed(1), clip, bad, rmsDb: +db(rms(d, i0, d.length)).toFixed(1), maxWinDb: +Math.max(...win.slice(4)).toFixed(1), centroid: Math.round(centroid(d, i0, d.length)), hi4: +(100 * hiShare(d, i0, d.length, 4000)).toFixed(3), kinds, per, minGap, created: created - base0, log, d };
    return out;
  };
  const R = {};
  for (const k of Object.keys(SC)) R[k] = await run(k, SC[k], { count: k === 'flat' });
  // the rush rises with speed: measure windows of the ramp (flat sea, one-shots rare)
  const ramp = await run('ramp', rampSpeed, { secs: 48 });
  const stepStats = []; for (const sp of [1, 3, 5, 7]) { const t = sp * 6, i0 = Math.floor((t - 3) * SR), i1 = Math.floor((t + 1) * SR); stepStats.push({ speed: sp, rmsDb: +db(rms(ramp.d, i0, i1)).toFixed(1), centroid: Math.round(centroid(ramp.d, i0, i1)) }); }
  // distance and underwater variants of the fresh breeze
  const dist = {}; for (const dm of [0, 8, 30, 60, 100]) { const r = await run('d' + dm, SC.fresh, { secs: 30, mod: (S) => { S.dist = dm; } }); dist[dm] = { rmsDb: r.rmsDb, centroid: r.centroid }; }
  const under = await run('under', SC.fresh, { secs: 30, mod: (S) => { S.under = true; } }), air = await run('air', SC.fresh, { secs: 30 });
  // the slaps follow the pitch: in a pure 4 s pitch swell, one slap per cycle, only while the bow is falling
  const swellOnly = await run('swell', (t) => ({ ...base, speed: 4, heel: 0.2, pitch: 0.12 * Math.sin(2 * Math.PI * t / 4), aws: 5 }), { secs: 40 });
  const slaps = swellOnly.log.filter((e) => e.kind === 'slap' || e.kind === 'slam');
  const phase = slaps.map((e) => ((e.t % 4) + 4) % 4);            // pitch = sin: the bow falls (pitch rate < 0) for phase in (1, 3)
  const inFall = phase.filter((p) => p > 1 && p < 3.1).length;
  const o = {};
  for (const k in R) { const r = R[k]; o[k] = { peakDb: r.peakDb, clip: r.clip, bad: r.bad, rmsDb: r.rmsDb, maxWinDb: r.maxWinDb, centroid: r.centroid, hi4: r.hi4, kinds: r.kinds, per: r.per, minGap: r.minGap, created: r.created }; }
  const wavs = {}; if (WAV) for (const k in R) wavs[k] = wav(R[k].d);
  return { o, stepStats, dist, under: { rmsDb: under.rmsDb, centroid: under.centroid }, air: { rmsDb: air.rmsDb, centroid: air.centroid }, swell: { cycles: 10, n: slaps.length, inFall, kinds: swellOnly.kinds }, ramp: { peakDb: ramp.peakDb }, wavs };
}, { SR, SECS, WAV });

if (WAV) { mkdirSync(join(ROOT, 'p4shots/boat'), { recursive: true }); for (const k in res.wavs) writeFileSync(join(ROOT, 'p4shots/boat/' + k + '.wav'), Buffer.from(res.wavs[k], 'base64')); }
console.log(JSON.stringify({ ...res, wavs: undefined }, null, 1));

const fails = [];
const need = (ok, msg) => { if (!ok) fails.push(msg); };
const o = res.o;
for (const k in o) { need(o[k].clip === 0 && o[k].bad === 0, k + ': clipped or non-finite'); need(o[k].peakDb < -12, k + ': peak ' + o[k].peakDb + ' dBFS is over -12'); }
// level against the beds of weather.js: sea wash about -39 dBFS RMS (calm), wind -19 to -17 peak, storm bed peak about -15
need(o.calm.rmsDb < -40, 'calm: continuous level ' + o.calm.rmsDb + ' should be under the calm sea wash (-39)');
need(o.heavy.rmsDb < -30 && o.heavy.peakDb < -16, 'heavy: rms ' + o.heavy.rmsDb + ' / peak ' + o.heavy.peakDb + ' should stay under the storm beds');
need(o.anchor.rmsDb < -46, 'anchor: should be a quiet lap (' + o.anchor.rmsDb + ')');
need(o.luffing.rmsDb < -40, 'luffing: ' + o.luffing.rmsDb + ' too loud');
// the rush rises with speed, in level and in brightness
const ss = res.stepStats;
for (let i = 1; i < ss.length; i++) { need(ss[i].rmsDb > ss[i - 1].rmsDb + 1.5, 'rush level does not rise from ' + ss[i - 1].speed + ' to ' + ss[i].speed + ' m/s'); need(i < 2 || ss[i].centroid > ss[i - 1].centroid + 40, 'rush is not brighter from ' + ss[i - 1].speed + ' to ' + ss[i].speed + ' m/s'); }
need(ss[3].rmsDb < -36, 'rush at full speed ' + ss[3].rmsDb + ' dBFS is too loud next to the sea bed');
// no machine-gun: events per second and minimum gaps
const CAP = { slap: 6, slam: 2, lap: 3, creakH: 2, creakR: 2, crack: 9, tap: 3, ratchet: 15, run: 15 };
for (const k in o) for (const e in o[k].per) { need(o[k].per[e] <= (CAP[e] ?? 6), k + ': ' + e + ' ' + o[k].per[e] + ' in one second'); }
// at most about one creak every few seconds on average, even in heavy weather (never fatiguing)
const creaks = (r) => (r.kinds.creakH || 0) + (r.kinds.creakR || 0);
need(creaks(o.heavy) / SECS < 0.8, 'heavy: ' + creaks(o.heavy) + ' creaks in a minute is too many');
need(creaks(o.calm) / SECS < 0.2, 'calm: ' + creaks(o.calm) + ' creaks in a minute is too many');
need((o.anchor.kinds.crack || 0) === 0 && (o.calm.kinds.crack || 0) === 0 && (o.heavy.kinds.slam || 0) > 3, 'cues: no flog when the sails draw or are down, slams in heavy weather');
need((o.luffing.kinds.crack || 0) > 100 && (o.luffing.kinds.crack || 0) < 500, 'luffing: flaps per minute ' + o.luffing.kinds.crack + ' (about 2 to 6 a second)');
need(o.luffing.hi4 < 1 && o.lightluff.hi4 < 1, 'luffing: share of energy above 4 kHz ' + o.luffing.hi4 + ' / ' + o.lightluff.hi4 + ' % (no hiss)');
need((o.lightluff.kinds.crack || 0) > 40 && o.lightluff.kinds.crack < 0.7 * o.luffing.kinds.crack && o.lightluff.rmsDb < o.luffing.rmsDb, 'light luff is quieter and slower than full luff');
need((o.trim.kinds.ratchet || 0) > 8 && (o.trim.kinds.run || 0) > 5, 'trim: ratchet clicks when hauling and rope running when easing');
need((o.anchor.kinds.lap || 0) > 5 && !o.anchor.kinds.slam && !o.anchor.kinds.crack, 'anchor: laps only');
need(Object.keys(o.flat.kinds).length === 0 || Object.values(o.flat.kinds).reduce((a, b) => a + b, 0) <= 3, 'flat: events with no waves: ' + JSON.stringify(o.flat.kinds));
need(o.flat.created <= 20, 'flat sea: ' + o.flat.created + ' audio nodes created in 60 s (rare creaks only), not per frame');
// slaps are timed to the pitch: about one per pitch cycle (40 s / 4 s = 10), all while the bow falls
need(res.swell.n >= 8 && res.swell.n <= 14 && res.swell.inFall >= res.swell.n - 1, 'slaps vs pitch: ' + JSON.stringify(res.swell));
// distance falloff and under water
const dd = res.dist; need(dd[0].rmsDb >= dd[8].rmsDb - 0.5 && dd[8].rmsDb > dd[30].rmsDb + 3 && dd[30].rmsDb > dd[60].rmsDb + 3 && dd[100].rmsDb < -80, 'distance falloff: ' + JSON.stringify(dd));
need(res.under.centroid < res.air.centroid * 0.7 && res.under.rmsDb < res.air.rmsDb - 2, 'under water: ' + JSON.stringify([res.under, res.air]));
need(errors.length === 0, 'console errors: ' + errors.slice(0, 3).join(' | '));
console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'PASS: boat sound (levels, rush vs speed, rate limits, pitch timing, distance, under water)');
await browser.close();
process.exit(fails.length ? 1 : 0);
