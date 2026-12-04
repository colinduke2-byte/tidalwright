// The surface transition: swim -> dive -> swim, a frame every so often. node tests/dive/trans.mjs
import { open } from './harness.mjs';
const h = await open('index-dive.html', 'play=1&hour=11&dl=1&dlon=0');
await h.go(30, 0, -118, 0.6, 0.3, 2, 'swim');
const st = () => h.ev(() => { const c = __tw.camera.position, p = __tw.player; return { mode: p.mode, py: +p.position.y.toFixed(2), cy: +c.y.toFixed(2), h: +(c.y - __tw.ocean.heightAt(c.x, c.z, __tw.clock.t)).toFixed(2), under: __tw.dive.under, uw: +__tw.cam.diveBlend.toFixed(2), wash: +__tw.dive.debug.S.wash.toFixed(2), wet: +__tw.dive.debug.S.wet.toFixed(2), line: +__tw.dive.debug.lens.u.uLine.value.toFixed(2), fov: +__tw.camera.fov.toFixed(1) }; });
console.log('swim', JSON.stringify(await st())); await h.shot('t0-swim');
await h.ev(() => { __tw.keys.add('KeyC'); __tw.pressed.add('KeyC'); });
let n = 0;
for (let i = 0; i < 16; i++) { await h.adv(1 / 15); const s = await st(); console.log('down', i, JSON.stringify(s)); if (Math.abs(s.h) < 0.25 || s.wash > 0.2) { if (n < 4) await h.shot('t1-down-' + (n++)); } }
await h.adv(1.5); await h.ev(() => __tw.keys.delete('KeyC')); console.log(JSON.stringify(await st())); await h.shot('t2-under');
await h.ev(() => { __tw.keys.add('Space'); });
n = 0;
for (let i = 0; i < 70; i++) { await h.adv(1 / 15); const s = await st(); if (i % 4 === 0 || s.wet > 0) console.log('up', i, JSON.stringify(s)); if ((Math.abs(s.h) < 0.25 || s.wet > 0.05) && n < 5 ) { await h.shot('t3-up-' + (n++)); await h.adv(0.2); } if (s.mode === 'swim' && s.wet < 0.05 && !s.under && s.uw === 0) break; }
await h.ev(() => __tw.keys.delete('Space'));
await h.close();
