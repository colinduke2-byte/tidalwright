// A/B: the first music.js guitar (tests/audio/music-v1.js, kept as a fixture) against the current one, the same day phrase (same seed), then spectral numbers.
//   node tests/audio/music-ab.mjs      writes p4shots/music/ab-guitar.wav: old guitar 20 s, one second of silence, new guitar 20 s, both set to the same RMS (-26 dBFS)
import { createRequire } from 'module';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/blank.html') return route.fulfill({ contentType: 'text/html', body: '<html></html>' });
  const p = u.pathname === '/music-v1.js' ? '/tests/audio/music-v1.js' : u.pathname, f = join(ROOT, p);
  if (!existsSync(f)) return route.fulfill({ status: 404, body: '' });
  route.fulfill({ contentType: 'text/javascript', body: readFileSync(f) });
});
await page.goto('http://tw.test/blank.html');
const SR = 24000, SECS = 20;
const r = await page.evaluate(async ({ SR, SECS }) => {
  const render = async (modPath) => {
    const M = await import(modPath), ctx = new OfflineAudioContext(2, SR * SECS, SR), e = M.createMusicEngine(ctx, ctx.destination, { seed: 12345, record: true });
    e.setMood('day', 0, true); e.setLevel(1, 0, true); e.setActive(true, 0);
    for (let t = 0; t < SECS; t += 1 / 30) e.tick(t);
    const b = await ctx.startRendering(), a = b.getChannelData(0), c = b.getChannelData(1), m = new Float32Array(a.length);
    for (let i = 0; i < m.length; i++) m[i] = (a[i] + c[i]) / 2;
    return { m, midis: e.log.filter((n) => n.voice === 'string').map((n) => n.midi).join(',') };
  };
  const o = await render('/music-v1.js'), n = await render('/music.js');
  const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  const scale = (x, tgt) => { const k = tgt / rms(x); const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * k; return y; };
  const TGT = Math.pow(10, -26 / 20), O = scale(o.m, TGT), N = scale(n.m, TGT);
  const fft = (re, im) => { const L = re.length; for (let i = 1, j = 0; i < L; i++) { let bit = L >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } } for (let len = 2; len <= L; len <<= 1) { const ang = -2 * Math.PI / len; for (let i = 0; i < L; i += len) for (let k = 0; k < len / 2; k++) { const wr = Math.cos(ang * k), wi = Math.sin(ang * k), ur = re[i + k], ui = im[i + k], xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi, xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr; re[i + k] = ur + xr; im[i + k] = ui + xi; re[i + k + len / 2] = ur - xr; im[i + k + len / 2] = ui - xi; } } };
  const spec = (x) => {
    const L = 8192, re = new Float64Array(L), im = new Float64Array(L), edges = [0, 150, 300, 600, 1200, 2400, 4800, 12000], band = new Float64Array(7); let cen = 0, tot = 0;
    for (let s = 0; s + L <= x.length; s += L) { for (let k = 0; k < L; k++) { re[k] = x[s + k] * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / L)); im[k] = 0; } fft(re, im); for (let k = 1; k < L / 2; k++) { const f = k * SR / L, p = re[k] * re[k] + im[k] * im[k]; tot += p; cen += p * f; for (let q = 0; q < 7; q++) if (f >= edges[q] && f < edges[q + 1]) band[q] += p; } }
    // attack sharpness: the largest rise of the 5 ms RMS envelope, and the crest factor
    let crest = 0, pk = 0, ss = 0; for (let i = 0; i < x.length; i++) { pk = Math.max(pk, Math.abs(x[i])); ss += x[i] * x[i]; } crest = 20 * Math.log10(pk / Math.sqrt(ss / x.length));
    return { centroid: Math.round(cen / tot), bands: Array.from(band).map((v) => +(100 * v / tot).toFixed(1)), crestDb: +crest.toFixed(1) };
  };
  const gap = new Float32Array(SR), out = new Float32Array(O.length + gap.length + N.length); out.set(O, 0); out.set(N, O.length + gap.length);
  const pcm = new Int16Array(out.length); for (let i = 0; i < out.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(out[i] * 32767 * 4)));   // +12 dB so a -26 dBFS signal is comfortable to audition
  const u8 = new Uint8Array(pcm.buffer); let sb = ''; for (let i = 0; i < u8.length; i += 8192) sb += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return { same: o.midis === n.midis, old: spec(O), cur: spec(N), wav: btoa(sb) };
}, { SR, SECS });
await browser.close();
mkdirSync(ROOT + 'p4shots/music', { recursive: true });
const pcm = Buffer.from(r.wav, 'base64'), h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
writeFileSync(ROOT + 'p4shots/music/ab-guitar.wav', Buffer.concat([h, pcm]));
console.log('same notes in both: ' + r.same);
console.log('bands: <150, 150-300, 300-600, 600-1.2k, 1.2-2.4k, 2.4-4.8k, 4.8k+ (% of energy)');
console.log('old  centroid ' + r.old.centroid + ' Hz  ' + r.old.bands.join(' ') + '  crest ' + r.old.crestDb + ' dB');
console.log('new  centroid ' + r.cur.centroid + ' Hz  ' + r.cur.bands.join(' ') + '  crest ' + r.cur.crestDb + ' dB');
