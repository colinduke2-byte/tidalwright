// Music discs (discs.js): the pieces, the player and the game side. Headless Chromium has no speakers: this proves the numbers and the
// behaviour, NOT that the pieces sound good (a player must listen to p4shots/discs/*.wav).
//   node --import ./tests/zone/on-index.mjs tests/audio/discs.mjs [--wav] [--nogame] [--onlygame] [--shots]
// Part 1 (a blank page, discs.js and music.js alone): every disc rendered offline for 45 s with the real engine at music volume 100%:
//   it is in its own mood and key, at its own tempo, repeats exactly from its seed, differs from the other nine, does not clip, and stops
//   scheduling at its last bar. Then the live player on a real (silent) AudioContext: play holds the place and weather music, stop and
//   the natural end bring it back, loop starts it again, music off / mute / volume zero mean nothing plays.
// Part 2 (the game, ?mute=1 because pages on this machine are killed for memory when the shared audio starts): the Discs page, a disc
//   in the world picked up with E, the journal toast, save and load, an old save without discs, the job rewards, and play refused while muted.
// --wav writes p4shots/discs/<id>.wav (45 s, 24 kHz, mono, music volume 100%). --shots writes p4shots/discs/world-dock-*.png and page-*.png.
import { createRequire } from 'module';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, WAV = process.argv.includes('--wav'), NOGAME = process.argv.includes('--nogame');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

// ---------------------------------------------------------------- part 1: the pieces and the player
if (!process.argv.includes('--onlygame')) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/blank.html') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body><script type="importmap">{ "imports": { "three": "./vendor/three.module.js" } }</script></body></html>' });
    const f = join(ROOT, decodeURIComponent(u.pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto('http://tw.test/blank.html');
  const SRATE = 24000, SECS = 45;
  const res = await page.evaluate(async ({ SRATE, SECS, WAV }) => {
    const D = await import('/discs.js'), M = await import('/music.js');
    const FR = 1 / 30, out = { discs: {}, wav: {} };
    const render = async (d, secs = SECS) => {
      const ctx = new OfflineAudioContext(2, SRATE * secs, SRATE), run = D.startDisc(ctx, ctx.destination, d, 0, { record: true });
      run.eng.setLevel(1, 0, true);
      for (let t = 0; t < SECS; t += FR) run.tick(t);   // always 45 s of composing, whatever the length of the render
      return { run, buf: await ctx.startRendering() };
    };
    const stats = (buf) => {
      const a = buf.getChannelData(0), b = buf.getChannelData(1); let pk = 0, clip = 0, bad = 0, ss = 0, n = 0;
      for (let i = 0; i < a.length; i++) for (const v of [a[i], b[i]]) { if (!Number.isFinite(v)) { bad++; continue; } const m = Math.abs(v); if (m > pk) pk = m; if (m >= 0.999) clip++; ss += v * v; n++; }
      return { peakDb: 20 * Math.log10(pk + 1e-9), rmsDb: 20 * Math.log10(Math.sqrt(ss / n) + 1e-9), clip, bad };
    };
    const toWav = (buf) => {
      const a = buf.getChannelData(0), b = buf.getChannelData(1), pcm = new Int16Array(a.length);
      for (let i = 0; i < a.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round((a[i] + b[i]) * 0.5 * 32767)));
      const u8 = new Uint8Array(pcm.buffer); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
      return btoa(s);
    };
    const sig = (run) => run.eng.log.filter((n) => n.voice === 'string').map((n) => n.midi).join(',');
    for (const d of D.DISCS) {
      const { run, buf } = await render(d), eng = run.eng, log = eng.log;
      const scale = eng.scaleOf(d.mood).map((s) => (s + eng.key.pc) % 12), bar = 240 / d.bpm;
      const pads = log.filter((n) => n.voice === 'pad'), offBar = pads.filter((n) => { const k = (n.t - run.t0) / bar; return Math.abs(k - Math.round(k)) > 0.01; }).length;
      const again = sig((await render(d, 2)).run);   // (the composition does not depend on the render: a 2 s context, ticked the same 45 s)
      out.discs[d.id] = { name: d.name, mood: d.mood, bpm: d.bpm, secs: D.discSeconds(d), ...stats(buf), notes: log.length, strings: log.filter((n) => n.voice === 'string').length, pads: pads.length,
        moods: [...new Set(log.map((n) => n.mood))].join(','), outOfKey: log.filter((n) => !scale.includes(n.midi % 12)).length, offBar, pc: eng.key.pc, mode: eng.modeOf(d.mood), sig: sig(run), same: again === sig(run) };
      if (WAV) out.wav[d.id] = toWav(buf);
    }
    // a short disc, ticked well past its end: nothing is scheduled at or after the end, and exactly its bars are played
    {
      const d = { id: 't', mood: 'town', bpm: 120, seed: 5, phrases: 2 }, ctx = new OfflineAudioContext(2, SRATE * 2, SRATE), run = D.startDisc(ctx, ctx.destination, d, 1.0, { record: true });
      for (let t = 0; t < 40; t += FR) run.tick(t);
      const ts = run.eng.log.map((n) => n.t);
      out.ends = { t0: run.t0, end: run.end, first: Math.min(...ts), last: Math.max(...ts), secs: D.discSeconds(d), pads: run.eng.log.filter((n) => n.voice === 'pad' && n.midi < 60).length };
    }
    // the live player
    {
      const A = (await import('/audio.js')).audio; A.ensure(); if (A.ctx.state === 'suspended') await A.ctx.resume().catch(() => {});
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), mu = M.music, L = {};
      mu.setEnabled(true); mu.setVolume(0.45); A.setMuted(false);
      let stopDrive = false, town = false;
      (async () => { let last = performance.now(); while (!stopDrive) { const n = performance.now(); mu.update((n - last) / 1000, 12, 0, 0, 3, false, town); last = n; await wait(16); } })();
      await wait(600);
      const main = () => ({ level: mu.engine.level, active: mu.engine.active, held: mu.held });
      const changes = []; const deck = D.createDiscPlayer({ discs: [{ id: 't1', mood: 'town', bpm: 120, seed: 5, phrases: 1 }, { id: 't2', mood: 'night', bpm: 60, seed: 6, phrases: 8 }], tail: 0.5, onChange: () => changes.push(deck.playing ? deck.playing.id : null) });
      L.before = main();
      L.play = deck.play('t2'); await wait(1500);
      L.during = { main: main(), disc: deck.playing && { id: deck.playing.id, pos: deck.playing.pos, len: deck.playing.len }, mood: deck.engine.mood, level: deck.engine.level, active: deck.engine.active, mainMood: mu.mood };
      town = true; await wait(2500);   // the place changes under it: the disc keeps its own mood, the place music stays silent
      L.override = { main: main(), mood: deck.engine.mood, wanted: mu.wanted };
      mu.setVolume(0.8); L.vol = deck.engine.level; mu.setVolume(0.45);
      L.unknown = deck.play('nope');
      L.stopped = deck.stop(); L.afterStop = { main: main(), playing: deck.playing, engine: deck.engine };
      mu.setEnabled(false); L.offPlay = deck.play('t2'); L.off = { main: main(), playing: deck.playing, engine: deck.engine };
      mu.setEnabled(true); L.play2 = deck.play('t2'); await wait(300); mu.setEnabled(false); L.offDuring = { main: main(), playing: deck.playing, engine: deck.engine };
      mu.setEnabled(true); L.backOn = main();
      A.setMuted(true); L.mutedPlay = deck.play('t2'); L.muted = { playing: deck.playing }; A.setMuted(false);
      mu.setVolume(0); L.zeroPlay = deck.play('t2'); mu.setVolume(0.45);
      // the natural end: one phrase at 120 bpm is 8 s
      const t0 = performance.now(); L.play3 = deck.play('t1'); await wait(1000); L.endMid = !!deck.playing;
      while (deck.playing && performance.now() - t0 < 16000) await wait(100);
      L.ended = { after: (performance.now() - t0) / 1000, playing: deck.playing, main: main() };
      // loop: it is still playing after its length, in a second run
      const p0 = deck.plays; L.play4 = deck.play('t1', { loop: true }); await wait(10800);
      L.loop = { playing: deck.playing && { id: deck.playing.id, loop: deck.playing.loop, pos: deck.playing.pos }, runs: deck.plays - p0, main: main() };
      deck.setLoop(false); L.loopOff = deck.playing && deck.playing.loop; deck.stop(); L.end = main(); L.changes = changes.length;
      stopDrive = true; out.live = L;
    }
    return out;
  }, { SRATE, SECS, WAV });
  await browser.close();

  if (WAV) {
    mkdirSync(ROOT + 'p4shots/discs', { recursive: true });
    for (const [name, b64] of Object.entries(res.wav)) {
      const pcm = Buffer.from(b64, 'base64'), h = Buffer.alloc(44);
      h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
      h.writeUInt32LE(SRATE, 24); h.writeUInt32LE(SRATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
      writeFileSync(ROOT + `p4shots/discs/${name}.wav`, Buffer.concat([h, pcm]));
    }
    console.log('wrote p4shots/discs/*.wav');
  }
  const f1 = (x) => x.toFixed(1), KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], ds = Object.entries(res.discs);
  console.log('disc         name                  mood   mode     key  bpm  length  peak dBFS  rms dBFS  strings  pads  out of key');
  for (const [id, r] of ds) console.log(`${id.padEnd(12)} ${r.name.padEnd(21)} ${r.mood.padEnd(6)} ${r.mode.padEnd(8)} ${KEYS[r.pc].padEnd(3)} ${String(r.bpm).padStart(4)}  ${Math.floor(r.secs / 60)}:${String(Math.round(r.secs % 60)).padStart(2, '0')}  ${f1(r.peakDb).padStart(9)} ${f1(r.rmsDb).padStart(9)} ${String(r.strings).padStart(8)} ${String(r.pads).padStart(5)} ${String(r.outOfKey).padStart(11)}`);
  ok('there are 8 to 10 discs, each with a name, seed, mood and tempo of its own', ds.length >= 8 && ds.length <= 10 && new Set(ds.map(([, r]) => r.name)).size === ds.length && new Set(ds.map(([, r]) => r.mood + r.bpm)).size === ds.length, ds.length + ' discs');
  ok('each disc plays only in its own mood', ds.every(([, r]) => r.moods === r.mood));
  ok('every note of every disc is in its key', ds.every(([, r]) => r.outOfKey === 0));
  ok('each disc keeps its own tempo (every chord change falls on a bar of that tempo)', ds.every(([, r]) => r.offBar === 0 && r.pads > 0));
  ok('a disc is the same piece every time (same seed, same notes)', ds.every(([, r]) => r.same && r.strings > 20));
  ok('the ten pieces are all different', new Set(ds.map(([, r]) => r.sig)).size === ds.length);
  ok('no disc clips or is silent (peak under -1 dBFS, RMS between -50 and -20 dBFS at music volume 100%)', ds.every(([, r]) => !r.clip && !r.bad && r.peakDb < -1 && r.rmsDb < -20 && r.rmsDb > -50));
  ok('discs run two to three minutes', ds.every(([, r]) => r.secs >= 120 && r.secs <= 180), ds.map(([, r]) => Math.round(r.secs)).join(' '));
  const e = res.ends;
  ok('a disc starts at its first bar and schedules nothing after its last', Math.abs(e.first - e.t0) < 0.06 && e.last < e.end && e.last > e.end - 1.2, `first note ${e.first.toFixed(2)} s, last ${e.last.toFixed(2)} s, end ${e.end.toFixed(2)} s`);
  const L = res.live; console.log('live: ' + JSON.stringify(L));
  ok('before a disc the place music plays', L.before.active && L.before.level > 0 && !L.before.held);
  ok('play: the disc plays in its own mood at the music volume', L.play.ok && L.during.disc && L.during.disc.id === 't2' && L.during.mood === 'night' && L.during.active && Math.abs(L.during.level - 0.2025) < 1e-6);
  ok('play: the place and weather music is held (level 0, not composing)', L.during.main.held && L.during.main.level === 0 && !L.during.main.active);
  ok('override: a change of place does not reach the disc, and the place music stays silent', L.override.mood === 'night' && L.override.wanted === 'town' && L.override.main.level === 0 && !L.override.main.active);
  ok('the music volume moves the disc too', Math.abs(L.vol - 0.64) < 1e-6);
  ok('an unknown disc is refused with a reason', !L.unknown.ok && !!L.unknown.reason);
  ok('stop: the disc is gone and the place music is back', L.stopped && L.afterStop.playing === null && L.afterStop.engine === null && !L.afterStop.main.held && L.afterStop.main.active && L.afterStop.main.level > 0);
  ok('music off: play is refused, says why, and nothing plays', !L.offPlay.ok && /Music is off/.test(L.offPlay.reason) && L.off.playing === null && L.off.engine === null && L.off.main.level === 0 && !L.off.main.active, L.offPlay.reason);
  ok('music switched off while a disc plays: it stops, and nothing plays', L.play2.ok && L.offDuring.playing === null && L.offDuring.engine === null && L.offDuring.main.level === 0 && !L.offDuring.main.active);
  ok('music back on: the place music returns', L.backOn.active && L.backOn.level > 0 && !L.backOn.held);
  ok('muted: play is refused and says why', !L.mutedPlay.ok && /muted/i.test(L.mutedPlay.reason) && L.muted.playing === null, L.mutedPlay.reason);
  ok('music volume zero: play is refused and says why', !L.zeroPlay.ok && /volume/i.test(L.zeroPlay.reason), L.zeroPlay.reason);
  ok('a disc ends by itself and the place music comes back', L.play3.ok && L.endMid && L.ended.playing === null && L.ended.after > 8 && L.ended.after < 12 && !L.ended.main.held && L.ended.main.active && L.ended.main.level > 0, `ended after ${L.ended.after.toFixed(1)} s (8.0 s of notes, 0.6 s lead, 0.5 s tail)`);
  ok('loop: after its end the disc is playing again from the start, the place music still held', L.play4.ok && L.loop.playing && L.loop.playing.loop && L.loop.runs === 2 && L.loop.playing.pos < 3 && L.loop.main.held && L.loop.main.level === 0, JSON.stringify(L.loop));
  ok('loop can be switched off, and stop ends it', L.loopOff === false && !L.end.held && L.end.active);
  ok('no console errors (part 1)', errors.length === 0, errors.slice(0, 5).join(' | '));
}

// ---------------------------------------------------------------- part 2: the game (?mute=1)
// Placement is checked against what is drawn: a ray cast down from just under each corner of the sleeve and its centre must hit a drawn
// surface (not the disc itself) within a few centimetres, so a disc never floats. Every world disc is visited.
const SHOTS = process.argv.includes('--shots') || process.argv.includes('--onlyshots');
if (!NOGAME && !process.argv.includes('--onlyshots')) {
  const { open } = await import('../zone/harness.mjs');
  const h = await open('index.html', 'play=1&hour=11&mute=1');
  const errs0 = h.errors.length;
  await h.ev(() => { __tw.freeze = true; __tw.noRender = true; localStorage.removeItem('tidewright.save.v1'); __tw.advance(0.3); });
  await h.page.waitForFunction(() => !!window.__tw.discs, null, { timeout: 60000 });
  // where a disc lies, and what is under it
  const probe = (id) => h.ev(async (id) => {
    const T = window.__tw, D = T.discs, THREE = await import('three');
    D.place(); const s = D.sites().find((q) => q.id === id); if (!s || !s.shown) return { id, shown: false };
    T.scene.updateMatrixWorld(true);   // (tests do not render, so nothing else brings the world matrices up to date)
    const mesh = D.root.getObjectByName('disc-' + id); mesh.updateMatrixWorld(true);
    const targets = []; T.scene.traverseVisible((o) => { if (o.isMesh && !o.isInstancedMesh && o !== mesh && !/^disc/.test(o.name) && o.geometry && o.geometry.attributes.position) targets.push(o); });
    // the inner corners of the sleeve and the record's far edge, in the disc's own frame
    const pts = [[0, 0], [0.12, 0.12], [-0.12, 0.12], [0.12, -0.12], [-0.12, -0.12], [0.22, 0]], rc = new THREE.Raycaster(), gaps = [];
    const dn = new THREE.Vector3(0, -1, 0).transformDirection(mesh.matrixWorld);
    for (const [x, z] of pts) {
      const o = new THREE.Vector3(x, 0.01, z).applyMatrix4(mesh.matrixWorld);
      rc.set(o, dn); rc.near = 0; rc.far = 0.6;
      const hit = rc.intersectObjects(targets, false)[0];
      gaps.push(hit ? +(hit.distance - 0.01).toFixed(3) : null);
    }
    // nothing else through the disc: rays down from 8 cm above it meet nothing before its own base (a candle, a lamp, a rock)
    const above = [];
    for (const [x, z] of pts) { rc.set(new THREE.Vector3(x, 0.08, z).applyMatrix4(mesh.matrixWorld), dn); rc.near = 0; rc.far = 0.072; for (const q of rc.intersectObjects(targets, false)) above.push((q.object.name || q.object.type) + '@' + x + ',' + z); }
    const under = (() => { rc.set(new THREE.Vector3(0, 0.01, 0).applyMatrix4(mesh.matrixWorld), dn); rc.far = 0.6; const q = rc.intersectObjects(targets, false)[0]; return q ? q.object.name || q.object.type : null; })();
    return { id, shown: true, kind: s.kind, how: s.how, ms: s.kind === 'ruin' ? +D.placeMs.toFixed(1) : undefined, x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), gaps, under, above, ground: +T.world.groundAt(s.x, s.z).toFixed(2) };
  }, id);
  const placed = (r) => r.shown && r.gaps.slice(0, 5).every((g) => g !== null && g > -0.03 && g < 0.06) && r.gaps[5] !== null && r.gaps[5] < 0.12 && r.above.length === 0;

  // the Discs page before anything is found
  let pg = await h.ev(() => { const T = window.__tw; T.journal.open('discs'); const r = { open: T.journal.isOpen, page: T.journal.page, rows: T.journal.root.querySelectorAll('.twd-row').length, unk: T.journal.root.querySelectorAll('.twd-row.unk').length, tab: [...T.journal.root.querySelectorAll('.twj-tab')].map((b) => b.textContent).find((t) => /Discs/.test(t)) }; T.journal.close(); return r; });
  ok('the journal has a Discs page listing every disc, none found in a new game', pg.open && pg.page === 'discs' && pg.rows === 10 && pg.unk === 10 && /0 of 10/.test(pg.tab || ''), JSON.stringify(pg));

  // the home dock: walk up, the prompt, E
  const dock = await h.ev(() => { const T = window.__tw, d = T.world.dock; __twTeleport(d.x + 0.55, d.zroot - 3.2, 'walk', null, -Math.PI / 2, 0.3); T.advance(1); return { mode: T.player.mode, y: +T.player.position.y.toFixed(2) }; });
  let pr = await probe('driftwood');
  ok('the dock disc lies on the crate, not in the air', placed(pr), JSON.stringify(pr));
  // what one disc costs: its mesh and its glint, a few hundred triangles
  const perf = await h.ev(() => { const T = window.__tw, ch = T.discs.root.children; return { objs: ch.length, names: ch.map((m) => m.name), tris: ch.reduce((n, m) => n + (m.isMesh ? (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 : 0), 0) }; });
  ok('a disc in the world costs one mesh of a few hundred triangles and one glint', perf.objs >= 2 && perf.objs % 2 === 0 && perf.tris > 0 && perf.tris / (perf.objs / 2) < 600, JSON.stringify(perf));
  const pick = await h.ev(() => {
    const T = window.__tw, D = T.discs; T.advance(0.3); const prompt = T.player.prompt;
    T.pressed.add('KeyE'); T.advance(0.2); D.update(0.6);
    return { prompt, has: D.has('driftwood'), found: D.found, toasts: T.journal.pendingToasts().join(' | ') + ' | ' + (document.querySelector('.twj-toast')?.textContent || ''), shown: D.sites().find((s) => s.id === 'driftwood').shown, mesh: !!D.root.getObjectByName('disc-driftwood'), day: T.state.g.discs && T.state.g.discs.driftwood };
  });
  ok('near the disc the prompt says E picks it up', /music disc/.test(pick.prompt), pick.prompt + ' ' + JSON.stringify(dock));
  ok('E picks it up: it is in the collection and gone from the world', pick.has && !pick.shown && !pick.mesh && pick.day >= 1, JSON.stringify(pick.found));
  ok('the find gets a journal toast that names the disc', /Music disc found/.test(pick.toasts) && /Driftwood morning/.test(pick.toasts), pick.toasts.slice(0, 200));

  // save and load
  const sl = await h.ev(() => {
    const T = window.__tw, S = T.state, D = T.discs; S.save(); const saved = JSON.parse(localStorage.getItem('tidewright.save.v1')).discs;
    S.g.discs = {}; const cleared = D.has('driftwood'); const loaded = S.load(); D.update(0.6);
    return { saved, cleared, loaded, has: D.has('driftwood'), found: D.found, shown: D.sites().find((s) => s.id === 'driftwood').shown };
  });
  ok('the find is saved with the game and comes back on load', sl.saved && sl.saved.driftwood >= 1 && !sl.cleared && sl.loaded && sl.has && !sl.shown, JSON.stringify(sl));
  // an old save, written before discs existed
  const old = await h.ev(() => {
    const T = window.__tw, S = T.state, D = T.discs; const g = JSON.parse(localStorage.getItem('tidewright.save.v1')); delete g.discs; localStorage.setItem('tidewright.save.v1', JSON.stringify(g));
    const loaded = S.load(); D.update(0.6); T.advance(0.2); T.journal.open('discs'); const html = T.journal.root.textContent; T.journal.close();
    const found = D.found, shown = D.sites().find((s) => s.id === 'driftwood').shown, back = D.give('driftwood'); S.save();
    return { loaded, found, page: /0 of 10 music discs found/.test(html), shown, back };
  });
  ok('an old save without discs loads, as an empty collection', old.loaded && old.found.length === 0 && old.page && old.shown && old.back, JSON.stringify(old));

  // the harbour office: one disc for the first job, one for the fifth
  const jobs = await h.ev(() => {
    const T = window.__tw, S = T.state, D = T.discs; const t = S.g.town || (S.g.town = {}); const m = t.m || (t.m = { v: 1, seed: 1, act: [], rep: 0, done: 0, earned: 0, got: [], tags: {}, hist: [], bucket: false, taken: {} });
    m.done = 1; S.emit('mission', 'done', {}); const one = D.found.slice(); const toast = T.journal.pendingToasts().join(' | ');
    m.done = 4; S.emit('mission', 'done', {}); const four = D.found.slice();
    m.done = 5; S.emit('mission', 'done', {}); const five = D.found.slice();
    return { one, four, five, toast };
  });
  ok('the first job done gives Quayside reel, the fifth Glass falling, with a toast', jobs.one.includes('reel') && !jobs.four.includes('glass') && jobs.five.includes('glass') && /harbour office gives you a music disc/.test(jobs.toast) && /Quayside reel/.test(jobs.toast), JSON.stringify(jobs));

  // the page and its buttons, muted by ?mute=1: play is refused, says why, nothing plays
  const pm = await h.ev(() => {
    const T = window.__tw, D = T.discs; T.journal.open('discs'); D.update(0.1);
    const root = T.journal.root, b = root.querySelector('[data-disc="driftwood"][data-act="play"]'); b.click(); D.update(0.1);
    const r = { found: root.querySelectorAll('.twd-row:not(.unk)').length, warn: root.querySelector('.twd-warn')?.textContent || '', playing: D.playing, intro: root.querySelector('.twd-intro')?.textContent || '' };
    const lb = root.querySelector('[data-disc="reel"][data-act="loop"]'); lb.click(); r.loopPlaying = D.playing; T.journal.close(); return r;
  });
  ok('the page lists the found discs; muted, Play is refused with the reason and nothing plays', pm.found === 3 && /mute=1/.test(pm.warn) && pm.playing === null && pm.loopPlaying === null && /3 of 10/.test(pm.intro), JSON.stringify(pm));

  // every other disc in the world: visit it, check what it lies on, and pick one up under water with E
  const visits = [
    ['harbour', () => { const T = window.__tw; const L = T.town.computeLayout(); __twTeleport(L.spots.tavern.x, L.spots.tavern.z, 'walk'); for (let i = 0; i < 80 && !T.town.built; i++) T.advance(0.5); T.advance(1); }],
    ['patrol', () => { const T = window.__tw; T.wrecks.buildNow(0, 0, 0); const s = T.wrecks.sections.find((q) => q.type === 'plane'); __twTeleport(s.cx, s.cz, 'dive', s.cy + 4); for (let i = 0; i < 60 && s.state !== 'live'; i++) { T.advance(0.5); T.wrecks.buildNow(s.cx, s.cz, 5); } T.advance(1); }],
    ['cabin', () => { const T = window.__tw, x = 3100 + 150, z = -3200 - 40; __twTeleport(x, z, 'dive', T.world.groundAt(x, z) + 14); let s = null;
      for (let i = 0; i < 120 && !(s && s.state === 'live'); i++) { T.advance(0.5); s = T.wrecks.sections.find((q) => q.type === 'galleon'); if (s) T.wrecks.buildNow(s.cx, s.cz, 5); } T.advance(1); }],
    ['seren', () => { const T = window.__tw; const r = T.ruins.defs.find((q) => q.d.id === 'seren'); __twTeleport(r.d.x, r.d.z, 'dive', T.world.groundAt(r.d.x, r.d.z) + 6); for (let i = 0; i < 60 && r.state !== 'live'; i++) { T.advance(0.5); T.ruins.buildNow(r.d.x, r.d.z, 5); } T.advance(1); }],
    ['starring', () => { const T = window.__tw; const r = T.ruins.defs.find((q) => q.d.id === 'ring'); __twTeleport(r.d.x, r.d.z, 'dive', T.world.groundAt(r.d.x, r.d.z) + 6); for (let i = 0; i < 60 && r.state !== 'live'; i++) { T.advance(0.5); T.ruins.buildNow(r.d.x, r.d.z, 5); } T.advance(1); }],
    ['stillwater', () => { const T = window.__tw; const I = { x: -4300, z: -1900 }, x = I.x + Math.sin(1.45) * 330, z = I.z + Math.cos(1.45) * 330; __twTeleport(x, z, 'dive', -4); T.advance(6); }],
    ['palmring', () => { const T = window.__tw; const x = 1900, z = -1300 - 470; __twTeleport(x, z, 'dive', -4); T.advance(6); }],
  ];
  const where = {};
  for (const [id, go] of visits) {
    await h.page.evaluate(go);
    let r = await probe(id);
    for (let k = 0; k < 6 && (!r.shown || !placed(r)); k++) { await h.ev(() => window.__tw.advance(1.5)); r = await probe(id); }   // terrain and props stream in
    where[id] = r;
    ok(`${id}: the disc lies on a drawn surface, never in the air or in water`, placed(r), JSON.stringify(r));
  }
  // dive down to the seaplane disc and take it with E
  const dv = await h.ev(() => {
    const T = window.__tw, D = T.discs; T.wrecks.buildNow(0, 0, 0); const s = T.wrecks.sections.find((q) => q.type === 'plane'); T.wrecks.buildNow(s.cx, s.cz, 5); D.place();
    const st = D.sites().find((q) => q.id === 'patrol'); if (!st.shown) return { shown: false };
    __twTeleport(st.x, st.z, 'dive', st.y + 0.9); T.player.position.set(st.x + 0.3, st.y + 0.9, st.z); T.player.velocity.set(0, 0, 0); T.advance(0.2);
    const near = !!T.player.prompt && /music disc/.test(T.player.prompt), prompt = T.player.prompt, p = T.player.position.clone();
    T.pressed.add('KeyE'); T.advance(0.1); D.update(0.6);
    return { shown: true, near, prompt, dist: +Math.hypot(p.x - st.x, p.y - st.y, p.z - st.z).toFixed(2), mode: T.player.mode, has: D.has('patrol') };
  });
  ok('under water, by the seaplane disc, E picks it up', dv.near && dv.has, JSON.stringify(dv));

  // co-op: nothing about discs goes over the net (each player keeps their own finds in their own save)
  const coop = readFileSync(ROOT + 'discs.js', 'utf8');
  ok('co-op: discs.js sends nothing over the net (finds stay per player)', !/\bnet\b\s*\.|sharedW|send\(/.test(coop.replace(/\/\/.*$/gm, '')));

  const errs = h.errors.slice(errs0);
  ok('no console errors (part 2)', errs.length === 0, errs.slice(0, 5).join(' | '));
  await h.close();
}
// the pictures: a disc in the world (the dock crate) and the Discs page, at 1280 and 390 px wide
if (SHOTS) {
  const { open } = await import('../zone/harness.mjs');
    mkdirSync(ROOT + 'p4shots/discs', { recursive: true });
    for (const [w, hgt] of [[1280, 720], [390, 844]]) {
      const s = await open('index.html', 'play=1&hour=11&mute=1', { width: w, height: hgt });
      await s.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; window.__tw.advance(0.3); });   // (software rendering is slow: draw only for the pictures)
      await s.page.waitForFunction(() => !!window.__tw.discs, null, { timeout: 180000 }).catch((e) => { console.log('waiting for discs:', s.errors.slice(0, 5)); throw e; });
      await s.ev(() => { const T = window.__tw; T.freeze = true; localStorage.removeItem('tidewright.save.v1'); const d = T.world.dock; __twTeleport(d.x + 1.1, d.zroot - 3.2, 'walk', null, -Math.PI / 2 - 0.25, 0.55); T.advance(1.5); T.discs.place(); T.cam.reset(-Math.PI / 2 - 0.25, 0.55); T.cam.settle(); T.advance(0.3); });
      await s.ev(() => { const T = window.__tw; T.scene.updateMatrixWorld(true); T.renderer.render(T.scene, T.camera); });   // one frame, drawn by hand (the loop stays off)
      await s.page.screenshot({ path: ROOT + `p4shots/discs/world-dock-${w}.png`, timeout: 180000 });
      await s.ev(() => { const T = window.__tw, D = T.discs; for (const id of ['driftwood', 'patrol', 'seren', 'reel']) D.give(id); T.journal.open('discs'); });
      await s.page.waitForTimeout(800);
      await s.page.screenshot({ path: ROOT + `p4shots/discs/page-${w}.png`, timeout: 180000 });
      await s.close();
    }
    console.log('wrote p4shots/discs/*.png');
}
console.log(fails ? '\nFAILED' : '\nALL PASS');
process.exit(fails ? 1 : 0);
