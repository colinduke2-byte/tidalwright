// The recorded sounds in the real game: a trusted click starts sound, every file loads and reaches its module, and a storm, thunder and
// some steps play with no page error.   node --import ./tests/zone/on-index.mjs tests/audio/recordings-game.mjs
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&t=5', { width: 960, height: 540 }); let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
await h.page.waitForFunction(() => window.__tw && window.__tw.weather && window.__tw.islandLife, null, { timeout: 120000 });
await h.ev(() => { window.__tw.noRender = true; }); await h.page.mouse.click(480, 270);
for (let i = 0; i < 240 && !(await h.ev(async () => (await import('./recordings.js')).loaded.done)); i++) await h.page.waitForTimeout(250);
await h.page.waitForTimeout(1500);
const r = await h.ev(async () => {
  const R = await import('./recordings.js'), { audio } = await import('./audio.js'), { ambience } = await import('./ambience.js'), { sfx } = await import('./sfx.js'), { boatsound } = await import('./boatsound.js'), tw = window.__tw;
  tw.weather.audio.thunder(0, 1, 1); sfx.step('wood', 1); boatsound.engine?.fire?.creak(audio.ctx.currentTime, true, 1);
  return { state: audio.ctx?.state, missing: R.RECORDINGS.filter((q) => !R.loaded.got.has(q.use)).map((q) => q.id), beds: ambience.engine?.stats?.beds, again: ['sea', 'wind', 'rain'].filter((k) => tw.weather.audio.useRecording(k, R.loaded.got.get('weather:' + k))), boat: ['rush', 'lap', 'flog', 'creak'].filter((k) => boatsound.useRecording(k, R.loaded.got.get('boat:' + k))), credits: document.getElementById('twgSoundNote')?.parentNode?.textContent.includes('Oculus Audio Pack 01') };
});
await h.page.waitForTimeout(2500);
ok('sound runs', r.state === 'running', r.state); ok('every recording loaded', !r.missing.length, r.missing.join(', '));
ok('the weather and the boat have taken theirs', !r.again.length && !r.boat.length, [...r.again, ...r.boat].join(', '));
ok('the credits show them', r.credits); ok('no page errors', !h.errors.length, h.errors.slice(0, 3).join(' | '));
await h.close(); process.exit(fails ? 1 : 0);
