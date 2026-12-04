// The player's sound controls: the Sound section of the settings panel drives the shared master (audio.js), is saved for next time,
// and ?mute=1 still wins (the controls are disabled and say why).
//   node --import ./tests/zone/on-index.mjs tests/audio/settings.mjs
import { open } from '../dive/harness.mjs';
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

let h = await open('index.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; localStorage.removeItem('tidewright.audio.v1'); });
const state = () => h.ev(async () => { const { audio } = await import('/audio.js'); return { v: audio.volume, m: audio.muted, forced: audio.forced, saved: localStorage.getItem('tidewright.audio.v1'), dive: { v: __tw.dive.audio.volume, m: __tw.dive.audio.muted } }; });
await h.ev(() => document.getElementById('twgGear').click());
ok('the settings panel has a Sound section', await h.ev(() => !!document.getElementById('twgVol') && !!document.getElementById('twgMute') && /Sound/.test(document.getElementById('twgPanel').textContent)));
await h.ev(() => { const r = document.getElementById('twgVol'); r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); });
let s = await state();
ok('the volume slider sets the master volume and saves it', Math.abs(s.v - 0.5) < 1e-9 && /"volume":0.5/.test(s.saved || ''), JSON.stringify(s));
ok('dive.js plays through the master, so its own trim stays 0.5 (the master carries the volume)', Math.abs(s.dive.v - 0.5) < 1e-9, 'dive.audio.volume ' + s.dive.v);
await h.ev(() => { const c = document.getElementById('twgMute'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
s = await state();
ok('the mute switch mutes the master and dive.js, and saves it', s.m === true && s.dive.m === true && /"muted":true/.test(s.saved || ''), JSON.stringify(s));
ok('the note says it is muted', await h.ev(() => /muted/i.test(document.getElementById('twgSoundNote').textContent)));
await h.ev(() => { const c = document.getElementById('twgMute'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
s = await state();
ok('unmuting restores sound', s.m === false && s.dive.m === false);
await h.close();

h = await open('index.html', 'play=1&hour=11&mute=1');
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; document.getElementById('twgGear').click(); });
s = await h.ev(async () => { const { audio } = await import('/audio.js'); return { m: audio.muted, forced: audio.forced, off: document.getElementById('twgVol').disabled && document.getElementById('twgMute').disabled, note: document.getElementById('twgSoundNote').textContent }; });
ok('?mute=1 mutes, disables the controls and says why', s.m && s.forced && s.off && /mute=1/.test(s.note), JSON.stringify(s));
await h.close();
console.log(fails ? '\nFAILED' : '\nALL PASS');
process.exit(fails ? 1 : 0);
