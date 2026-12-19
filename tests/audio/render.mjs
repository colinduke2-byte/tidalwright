// Offline audio review: every procedural cue the game can make is played into an OfflineAudioContext (headless Chromium has no
// speakers), rendered, and measured: peak level, clipping, loudness, and where the energy sits in the spectrum.
// Headless cannot HEAR, so this proves "not clipping, not silent, not shrill, sensible level"; whether a cue is pleasant is for the
// player's ears (docs/AUDIO.md lists what to listen for).
//
//   node --import ./tests/zone/on-index.mjs tests/audio/render.mjs            the code as it is now
//   (--old is only valid for the part 1 sources: later changes moved the modules onto audio.js)
//   node --import ./tests/zone/on-index.mjs tests/audio/render.mjs --old      the same cues from the committed (HEAD) sources of the
//                                                                             files the audio review changed, for before and after
//   add --json to write p4shots/audio/report-<new|old>.json
//
// How: an init script swaps AudioContext for a subclass of OfflineAudioContext whose clock is window.__T and whose state is always
// 'running'; the test sets __T, calls a cue (each module's own code runs unchanged), and renders every context at the end.
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const OLD = process.argv.includes('--old'), JSON_OUT = process.argv.includes('--json');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
const errors = [];
await page.route('http://tw.test/**', (route) => {
  const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
page.on('console', (m) => { if (process.env.AUDIO_DEBUG) console.log('[page]', m.text()); if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

if (OLD) {   // the committed sources of the files that were changed, plus the one-line test registration they did not have
  const INJECT = {
    'fishing.js': ["  window.addEventListener('pointerdown', initSound, { capture: true });", "  (globalThis.__twAudio ??= {}).fishing = { sound, updateSound };\n  window.addEventListener('pointerdown', initSound, { capture: true });"],
    'encounters.js': ['  const sound = createSound();\n', '  const sound = createSound(); (globalThis.__twAudio ??= {}).encounters = sound;\n'],
    'landmarks.js': ['  return {\n    ring(k, under) {', '  return (globalThis.__twAudio ??= {}).bell = {\n    ring(k, under) {'],
    'spear.js': ['  // ---------------- looks: the gun in the hand, the tips, the float, sand ----------------', "  (globalThis.__twAudio ??= {}).spear = snd;\n  // ---------------- looks ----------------"],
  };
  for (const f of ['fishing.js', 'encounters.js', 'landmarks.js', 'spear.js', 'sharks.js', 'island-life.js', 'weather.js']) {
    let src = execFileSync('git', ['show', 'HEAD:' + f], { cwd: ROOT, maxBuffer: 1 << 28 }).toString();
    if (INJECT[f]) { if (!src.includes(INJECT[f][0])) throw new Error('cannot inject the test hook into the old ' + f); src = src.replace(INJECT[f][0], INJECT[f][1]); }
    await page.route('http://tw.test/' + f, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: src }));
  }
}

await page.addInitScript(() => {
  const Off = window.OfflineAudioContext; window.__T = 0; window.__ctxs = [];
  class FakeAC extends Off {
    constructor() {
      super(2, 16000 * 240, 16000);   // 24 kHz is plenty to judge harshness (it shows everything below 12 kHz) and keeps the renders quick
      const m = /tw\.test\/([\w.-]+)\.js/.exec((new Error().stack || '').split('\n').filter((l) => !/FakeAC/.test(l)).join('\n'));
      this.tag = m ? m[1] : 'page'; window.__ctxs.push(this);
    }
    get currentTime() { return window.__T; }
    get state() { return 'running'; }
    resume() { return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
  }
  window.AudioContext = FakeAC; window.webkitAudioContext = FakeAC;
  Object.defineProperty(document, 'hidden', { get: () => false });   // fishing.js mutes its reel while the tab is hidden, and a headless tab can report that
});

if (process.env.AUDIO_DEBUG) console.log('loading');
await page.goto('http://tw.test/index.html?play=1&hour=11');
await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await page.evaluate(() => { __tw.freeze = true; __tw.advance(0.3); __tw.noRender = true; });
await page.waitForFunction(() => window.__twAudio && window.__twAudio.fishing, null, { timeout: 60000 }).catch(() => {});   // fishing.js loads after the page is up
await page.keyboard.press('Shift');   // a trusted key press: fishing.js only starts its audio on one (a mouse click is avoided: in this headless page it crashes the tab, see docs/AUDIO.md)
await page.evaluate(() => { window.dispatchEvent(new Event('pointerdown')); window.dispatchEvent(new Event('keydown')); });
await page.waitForTimeout(300);

const PARTARG = (process.argv.find((a) => a.startsWith('--part=')) || '').slice(7);   // --part=sharks,encounters renders just those modules (smaller renders: the page is killed when memory is short); default: all but sfx
const PART = PARTARG || 'main';
const report = await page.evaluate(async (part) => {
  const tw = window.__tw, TA = window.__twAudio || {}, ctxs = window.__ctxs, slots = {}, cues = [];
  // the modules disconnect finished voices from a real-time setTimeout; the test runs ahead of real time, so hold those back
  const realST = window.setTimeout; window.setTimeout = (fn, ms, ...a) => (ms >= 1000 ? 0 : realST(fn, ms, ...a));
  const want = (tag) => (part === 'main' ? tag !== 'sfx' : part.split(',').includes(tag));
  const cue = (tag, name, len, fn, skip = 0, ctxTag = 'audio') => {   // all modules share one context (audio.js), dive.js and ship.js's chain included
    if (!want(tag)) return;
    console.log('cue ' + tag + ': ' + name);
    const t0 = slots[ctxTag] || 0; slots[ctxTag] = t0 + len; window.__T = t0;
    let err = null; try { fn(t0); } catch (e) { err = String(e && e.message || e); }
    cues.push({ tag, ctxTag, name, t0, len, skip, err });
  };
  const dive = tw.dive.audio; if (dive.ensure) dive.ensure();
  // ---- dive.js (documented only; it belongs to another agent)
  cue('dive', 'exhale', 3, () => dive.exhale(0.8)); cue('dive', 'plunge', 3, () => dive.plunge()); cue('dive', 'surface', 3, () => dive.surface(0.6));
  cue('dive', 'heart', 2, () => dive.heart(1)); cue('dive', 'call (far thing)', 9, () => dive.call()); cue('dive', 'click', 1, () => dive.click());
  // ---- sharks.js
  const sh = tw.sharks.sound;
  for (const [n, f] of [['notice', () => sh.notice()], ['pulse', () => sh.pulse(0.8)], ['rush', () => sh.rush()], ['thud', () => sh.thud()], ['bite', () => sh.bite()], ['flinch', () => sh.flinch()]]) cue('sharks', n, 3, f);
  // ---- encounters.js
  const en = TA.encounters;
  if (en) for (const [n, l, f] of [['whaleCall', 6, () => en.whaleCall(1)], ['blow', 3, () => en.blow(1)], ['splash (dolphin)', 3, () => en.splash(0.5)], ['splash (breach)', 4, () => en.splash(1)], ['whistle', 2, () => en.whistle(1)], ['bark', 3, () => en.bark(1)]]) cue('encounters', n, l, f);
  // ---- island-life.js (and birds.js through it): 10 m away, full range 90 m
  const S = tw.islandLife.sound, cam = tw.camera;
  const kinds = ['gull', 'tern', 'gannet', 'seal', 'goat', 'hawk', 'skua', 'heron', 'peep', 'cricket', 'frog', 'parrot', 'macaw', 'kittiwake', 'sooty', 'noddy', 'whitetern', 'tropic', 'piper', 'kingfisher'];
  for (const k of kinds) cue('island-life', k, 2.5, () => { S.active = 0; S.call(k, cam.position.x + 10, cam.position.y, cam.position.z, cam, 90); });
  const jitters = [];   // the pitch factor of each of six gull calls (island-life.js S.jit): spread, but small
  for (let i = 0; i < 6; i++) cue('island-life', 'gull #' + (i + 1), 2.5, () => { S.active = 0; S.call('gull', cam.position.x + 10, cam.position.y, cam.position.z, cam, 90); jitters.push(S.jit); });
  // ---- spear.js
  const sp = TA.spear;
  if (sp) for (const [n, f] of [['creak', () => sp.creak(0.6)], ['release (pneumatic)', () => sp.release({ id: 'pneu' }, 1)], ['release (band gun)', () => sp.release({ id: 'gun', mode: 'gun' }, 1)], ['release (sling)', () => sp.release({ id: 'sling' }, 0.8)],
    ['thunk (8 kg)', () => sp.thunk(8)], ['sand', () => sp.sand()], ['band', () => sp.band(1)], ['pump', () => sp.pump()], ['scratch', () => sp.scratch()], ['zip', () => sp.zip(0.5)], ['tear', () => sp.tear()], ['best', () => sp.best()], ['click', () => sp.click()]]) cue('spear', n, 2, f);
  // ---- ship.js: the chain and windlass (documented only; it belongs to another agent). makeChainSound is a pure factory
  try {
    const cs = (await import('/ship.js')).makeChainSound();
    cue('ship', 'chain rattle (dropping, 12 links/s)', 4, () => cs.rattle(3, 12, 0.5)); cue('ship', 'chain rattle (hauling, 3 links/s)', 4, () => cs.rattle(3, 3, 0.5));
    cue('ship', 'splash', 2, () => cs.splash(0.5)); cue('ship', 'clunk', 2, () => cs.clunk(0.6));
  } catch (e) { cues.push({ tag: 'ship', ctxTag: 'ship', name: 'chain sounds', t0: 0, len: 1, skip: 0, err: String(e && e.message || e) }); }
  // ---- landmarks.js: the bell
  const bell = TA.bell;
  if (bell) { cue('landmarks', 'bell (air)', 5, () => bell.ring(1, false)); cue('landmarks', 'bell (under water)', 5, () => bell.ring(1, true)); }
  // ---- fishing.js: the reel
  const fi = TA.fishing;
  if (fi && fi.sound.ac) {
    // a splash 3 m from the camera: a few drops (a nibble), a cast landing, a big fish jumping
    for (const [n, drops, speed] of [['splash, nibble (6 drops)', 6, 1.2], ['splash, cast lands (16)', 16, 2.2], ['splash, big fish jumps (60)', 60, 3.6]]) cue('fishing', n, 2, () => fi.soundSplash(tw.camera.position.x + 3, tw.camera.position.z, drops, speed));
    for (const [n, cps] of [['reel, slow clicks (8/s)', 8], ['reel, running (24/s)', 24], ['reel, scream (80/s)', 80]]) {
      cue('fishing', n, 3, (t0) => { for (let t = t0; t < t0 + 2.6; t += 0.04) { window.__T = t; fi.updateSound(cps); } /* (no updateSound(0) here: it would stop() the looped buzz at context time 0 in an offline render) */ }, 0.5);
    }
  }
  // ---- sfx.js: footsteps, swimming, splashes, oars, the cast and the bite
  const fx = TA.sfx;
  if (fx) for (const [n, f] of [['step, wood (deck, dock)', () => fx.step('wood', 0.8)], ['step, sand', () => fx.step('sand', 0.8)], ['step, ground', () => fx.step('ground', 0.8)], ['step, wading', () => fx.step('water', 0.8)],
    ['stroke, crawl', () => fx.stroke('crawl')], ['stroke, breast', () => fx.stroke('breast')], ['stroke, treading water', () => fx.stroke('tread')],
    ['splash, hand slap', () => fx.splash(0.1)], ['splash, jump from the dock', () => fx.splash(1)], ['splash, heard under water', () => fx.splash(0.6, true)],
    ['oar, blade goes in', () => fx.oar(true, false)], ['oar, blade comes out', () => fx.oar(false, false)],
    ['cast, light', () => fx.cast(0.2)], ['cast, full power', () => fx.cast(1)], ['line nibble', () => fx.nibble()], ['bite', () => fx.bite()], ['fish takes the hook', () => fx.hook()],
    ['coins, a sale (feel.js)', () => fx.coins(true)], ['coins, a purchase (feel.js)', () => fx.coins(false)],
    ['chime, news (feel.js)', () => fx.chime(0.5)], ['chime, an achievement (feel.js)', () => fx.chime(1)]]) cue('sfx', n, 2, f);
  // ---- weather.js: the beds (each is measured after it has had time to settle) and thunder
  const wa = tw.weather.audio;
  if (wa.ready) {
    for (const [n, rain, wind, sea] of [['sea, calm', 0, 3, 1], ['sea, rough', 0, 12, 2], ['rain, light', 0.4, 4, 1], ['rain, heavy', 1, 6, 1], ['wind, gale', 0, 19, 1.5], ['storm (rain, gale, big sea)', 1, 19, 2]]) {
      cue('weather', n, 8, (t0) => { for (let t = t0; t < t0 + 8; t += 0.25) { window.__T = t; wa.update(rain, wind, t, false, sea); } }, 4);
    }
    window.__T = slots.audio ?? 0; wa.update(0, 3, 0, false, 1);   // a quiet bed under the thunder
    cue('weather', 'thunder, overhead', 9, () => wa.thunder(0, 1)); cue('weather', 'thunder, distant', 9, () => wa.thunder(0, 0.1));
  }

  // ---- the master bus: the same sea bed at full volume, at half, and muted (the master gain is volume squared: half is -12 dB)
  const A = (await import('/audio.js')).audio;
  if (wa.ready) {
    const bed = (t0) => { for (let t = t0; t < t0 + 6; t += 0.25) { window.__T = t; wa.update(0, 12, t - t0, false, 2); } };   // (the swell and gusts use the game time: the same phase in each slot, so the three can be compared)
    const at = (fn) => (t0) => { fn(); bed(t0); };   // the change is made at the start of its own slot, then the bed plays over it
    cue('master', 'volume 100%', 6, at(() => { A.setVolume(1); A.setMuted(false); }), 3);
    cue('master', 'volume 50%', 6, at(() => A.setVolume(0.5)), 3);
    cue('master', 'muted', 6, at(() => { A.setVolume(1); A.setMuted(true); }), 3);
    // the under-water stage on the master: the same rain bed above the surface and below it (a lowpass and a little less level)
    const rain = (t0) => { for (let t = t0; t < t0 + 6; t += 0.25) { window.__T = t; wa.update(1, 6, t - t0, false, 1); } };
    cue('master', 'water: above (rain bed)', 6, (t0) => { A.setMuted(false); A.setVolume(1); A.setUnderwater(false); rain(t0); }, 3);
    cue('master', 'water: under (rain bed)', 6, (t0) => { A.setUnderwater(true); rain(t0); }, 3);
    window.__T = slots.audio ?? 0; A.setUnderwater(false); A.setUnderwater(null);
    window.__T = slots.audio ?? 0; A.setMuted(false); A.setVolume(1);
  }

  // ---- render and measure
  const measure = (buf, c) => {
    const fs = buf.sampleRate, a = buf.getChannelData(0), b = buf.getChannelData(1), i0 = Math.floor((c.t0 + c.skip) * fs), i1 = Math.min(a.length, Math.floor((c.t0 + c.len) * fs));
    let peak = 0, clip = 0, bad = 0, ss = 0, n = 0;
    for (let i = i0; i < i1; i++) { for (const v of [a[i], b[i]]) { if (!Number.isFinite(v)) { bad++; continue; } const m = Math.abs(v); if (m > peak) peak = m; if (m >= 0.999) clip++; ss += v * v; n++; } }
    const N = 4096, re = new Float64Array(N), im = new Float64Array(N), pw = new Float64Array(N / 2); let frames = 0, maxR = 0; const hops = [];
    for (let s = i0; s + N <= i1; s += N / 2) { let e = 0; for (let k = 0; k < N; k++) e += a[s + k] * a[s + k]; hops.push([s, e]); maxR = Math.max(maxR, e); }
    for (const [s, e] of hops) {
      if (e < maxR * 0.05) continue;
      for (let k = 0; k < N; k++) { re[k] = a[s + k] * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / N)); im[k] = 0; }
      for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
      for (let len = 2; len <= N; len <<= 1) { const ang = -2 * Math.PI / len; for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) { const wr = Math.cos(ang * k), wi = Math.sin(ang * k), ur = re[i + k], ui = im[i + k], xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi, xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr; re[i + k] = ur + xr; im[i + k] = ui + xi; re[i + k + len / 2] = ur - xr; im[i + k + len / 2] = ui - xi; } }
      for (let k = 0; k < N / 2; k++) pw[k] += re[k] * re[k] + im[k] * im[k]; frames++;
    }
    const edges = [0, 150, 600, 2000, 5000, 1e9], bands = [0, 0, 0, 0, 0]; let tot = 0, cen = 0;
    for (let k = 1; k < N / 2; k++) { const f = k * fs / N, p = pw[k]; tot += p; cen += p * f; for (let q = 0; q < 5; q++) if (f >= edges[q] && f < edges[q + 1]) bands[q] += p; }
    const rms = Math.sqrt(ss / Math.max(1, n));
    return { peak, peakDb: 20 * Math.log10(peak + 1e-9), rmsDb: 20 * Math.log10(rms + 1e-9), clip, bad, centroid: tot ? cen / tot : 0, bands: bands.map((x) => tot ? x / tot : 0), frames };
  };
  console.log('cues scheduled: ' + cues.length);
  const made = [...new Set(ctxs.map((c) => c.tag))], rows = [];
  for (const tag of Object.keys(slots)) {
    const cs = ctxs.filter((c) => c.tag === tag); if (!cs.length) continue;
    console.log('rendering ' + tag);
    let buf = null;
    for (const c of cs) { try { buf = buf || (await c.startRendering()); } catch (e) { /* a context that was not used */ } }
    for (const c of cues.filter((q) => q.ctxTag === tag)) rows.push({ tag: c.tag, name: c.name, err: c.err, ...(buf ? measure(buf, c) : { missing: true }) });
    buf = null; for (let i = 0; i < ctxs.length; i++) if (ctxs[i].tag === tag) ctxs[i] = { tag: 'done' };
  }
  for (const c of cues) if (want(c.tag) && !rows.some((r) => r.tag === c.tag && r.name === c.name)) rows.push({ tag: c.tag, name: c.name, missing: true });
  return { rows, made, jitters };
}, PART);

await browser.close();
const f1 = (x) => x.toFixed(1), pct = (x) => String(Math.round(x * 100)).padStart(3);
let fails = 0; const bad = [];
console.log(`${OLD ? 'OLD (committed) sources' : 'current sources'}   contexts made by: ${report.made.join(', ')}`);
console.log('cue'.padEnd(34) + 'peak dBFS  rms dBFS  clip  centroid Hz   energy %  <150  150-600  0.6-2k  2-5k  >5k');
for (const r of report.rows) {
  if (r.missing || r.err) { console.log(`${(r.tag + ': ' + r.name).padEnd(34)}${r.err ? 'ERROR ' + r.err : 'no context (module did not start its audio)'}`); bad.push(r.tag + ': ' + r.name + ' ' + (r.err || 'missing')); continue; }
  console.log(`${(r.tag + ': ' + r.name).padEnd(34)}${f1(r.peakDb).padStart(8)}${f1(r.rmsDb).padStart(11)}${String(r.clip).padStart(7)}${String(Math.round(r.centroid)).padStart(12)}   ${r.bands.map(pct).join('  ')}`);
  if (r.clip > 0 || r.peak >= 0.99) bad.push(r.tag + ': ' + r.name + ' clips (peak ' + r.peak.toFixed(3) + ')');
  if (r.bad) bad.push(r.tag + ': ' + r.name + ' has non-finite samples');
  if (r.peakDb < -50 && r.name !== 'click' && r.tag !== 'master') bad.push(r.tag + ': ' + r.name + ' is nearly silent (' + f1(r.peakDb) + ' dBFS)');
}
const mrow = (n) => report.rows.find((r) => r.tag === 'master' && r.name === n);
if (!OLD && mrow('volume 100%')) {
  const full = mrow('volume 100%'), half = mrow('volume 50%'), mute = mrow('muted'), d = half.rmsDb - full.rmsDb;
  const okHalf = Math.abs(d + 12.04) < 1.5, okMute = mute.rmsDb < -100;
  console.log(`master bus: 50% volume is ${d.toFixed(1)} dB (expect -12), muted is ${mute.rmsDb.toFixed(0)} dB RMS (expect silence): ${okHalf && okMute ? 'PASS' : 'FAIL'}`);
  if (!okHalf || !okMute) { fails++; bad.push('the master volume or mute does not reach the shared bus'); }
}
if (!OLD && report.jitters.length) {
  const j = report.jitters, lo = Math.min(...j), hi = Math.max(...j), okJ = lo >= 0.9649 && hi <= 1.0351 && hi - lo > 0.01;
  console.log(`bird call jitter: six gull pitch factors from ${lo.toFixed(3)} to ${hi.toFixed(3)} (expect inside 0.965 to 1.035, and not all alike): ${okJ ? 'PASS' : 'FAIL'}`);
  if (!okJ) { fails++; bad.push('bird call pitch jitter is out of range or missing'); }
}
const wrow = (n) => report.rows.find((r) => r.tag === 'master' && r.name === n);
if (!OLD && wrow('water: above (rain bed)')) {
  const a = wrow('water: above (rain bed)'), u = wrow('water: under (rain bed)'), drop = a.rmsDb - u.rmsDb, okW = u.centroid < a.centroid * 0.7 && drop > 1.5 && drop < 14;
  console.log(`under water: the rain bed's centroid goes ${Math.round(a.centroid)} to ${Math.round(u.centroid)} Hz and its level falls ${drop.toFixed(1)} dB (expect a lower centroid and 1.5 to 14 dB): ${okW ? 'PASS' : 'FAIL'}`);
  if (!okW) { fails++; bad.push('the master under-water stage does not dull the sound'); }
}
if (errors.length) { console.log('CONSOLE ERRORS:\n' + errors.slice(0, 10).join('\n')); fails++; }
if (JSON_OUT) { mkdirSync(ROOT + 'p4shots/audio', { recursive: true }); writeFileSync(ROOT + `p4shots/audio/report-${OLD ? 'old' : 'new'}${PARTARG ? '-' + PARTARG.replace(/,/g, '+') : ''}.json`, JSON.stringify(report.rows, null, 1)); }
if (bad.length) { console.log('\nPROBLEMS (' + bad.length + '):\n  ' + bad.join('\n  ')); if (!OLD) fails++; }
console.log(fails ? '\nFAILED' : '\nALL PASS' + (OLD ? ' (old run: problems above are informational)' : ''));
process.exit(fails ? 1 : 0);
