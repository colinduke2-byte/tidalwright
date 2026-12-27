// Pictures of the racing yacht's spinnaker (spinnaker.js), JPEG. Browser, through the lane script:
//   node --import ./tests/zone/on-index.mjs tests/ship/spinnaker-shots.mjs <out dir> view[,view...]
// view: camera[:twa[:hour[:weather[:p]]]]. camera: quarter, bow, beam, astern, chase, helm, deck, fore, far, up. twa: degrees off the wind
// (signed, 150). hour: 11. weather: breezy. p: stop setting it when it is this far (0 to 1); -p: while it is being handed;
// gW: gybing, when the pole has W (0 to 1) of the way to go to amidships. OFF=1: the same without the spinnaker. LOOK: her paint, JSON. Example: quarter:150:19.2
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const [out, list] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const v of list.split(',')) {
  const [cam, twa = '150', hour = '11', weather = 'breezy', stop = '1'] = v.split(':');
  const info = await h.ev(async ([cam, twa, hour, weather, stop, look, off]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), tier = Y.tierOf('yacht'), key = JSON.stringify(look);
    if (window.__is !== key) { window.__is = key; tw.yard.preview({ tier, owned: [tier], up: { rudder: 1, lights: 2, winch: 2 }, look, paid: {}, name: 'Kittiwake', cloth: 0 }); }
    tw.weather.force(weather, { instant: true }); tw.state.g.time = hour * 50; tw.player.setMode('helm'); B.autoTrim = true; if (B.anchorState !== 'up') B.setAnchor(false);
    const S = B.plan.spin || { p: 1, f: 0, w: 1, side: Math.sign(twa) || 1 }; if (off) B.plan.spin = null; else B.plan.spin ||= window.__spin || S; window.__spin = B.plan.spin; B.reef = 0; const H = () => tw.ocean.windAt(tw.t || 0).dir + Math.PI - twa * Math.PI / 180; B.position.set(900, 0, -900); B.heading = H(); B.speed = 4;
    S.p = 0; S.want = false; S.t = 0; let n = 0; const go = () => { B.heading = H(); tw.advance(1 / 30); };
    if (stop[0] === 'g') { for (let i = 0; i < 700; i++) go(); twa = -twa; while (Math.abs(S.w) > +stop.slice(1) && n++ < 900) go(); }
    else if (stop < 1) { while (S.p < Math.abs(stop) && n++ < 900) go(); if (stop < 0) { for (let i = 0; i < 400; i++) go(); B.reef = 1; n = 0; while (S.p > -stop && n++ < 900) go(); } } else for (let i = 0; i < 700; i++) go();
    tw.state.g.time = hour * 50; tw.advance(1 / 30);
    const c = Math.cos(B.heading), s = Math.sin(B.heading), p = B.position, sd = -S.side;   // (sd: to leeward)
    const W = (x, y, z) => [p.x + x * c + z * s, y + p.y, p.z - x * s + z * c];
    const at = (from, to, fov) => { const C = tw.camera; C.position.set(...W(...from)); C.fov = fov; C.updateProjectionMatrix(); C.lookAt(...W(...to)); C.updateMatrixWorld(); B.viewFade(C.position, null, false, 1); };
    if (cam === 'quarter') at([-sd * 13, 3.6, -13], [sd * 0.5, 6.3, 4], 50); else if (cam === 'lee') at([sd * 17, 4, -6], [0, 6.5, 4], 50); else if (cam === 'bow') at([sd * 9, 2.6, 25], [0, 6.6, 4], 45); else if (cam === 'beam') at([sd * 27, 3.2, 5], [0, 5.6, 3.5], 42);
    else if (cam === 'windbow') at([-sd * 11, 2.6, 21], [0, 6.6, 4], 48); else if (cam === 'astern') at([1, 4.5, -23], [0, 6.5, 3], 45); else if (cam === 'far') at([sd * 260, 14, 60], [0, 7, 3], 6); else if (cam === 'deck') at([-sd * 0.9, 2.5, -0.6], [sd * 0.3, 4.6, 8], 70); else if (cam === 'fore') at([-sd * 1.6, 2.6, 2.2], [0, 2.6, 7.4], 62);
    else if (cam === 'up') at([0.4, 1.9, -2.4], [0, 8.5, 6], 75); else if (cam === 'water') at([sd * 16, 1.6, 19], [0, 3.5, 3], 52); else if (cam === 'pole') at([-sd * 5.5, 4.2, 9.5], [-sd * 1.2, 3.2, 5.2], 48);
    else if (cam === 'eye') at([0, 2.35, -2.2], [0, 2.5, 8], 65);
    else if (cam === 'chase') { tw.camera.fov = 45; tw.camera.updateProjectionMatrix(); tw.cam.reset(B.heading); tw.cam.settle(); for (let i = 0; i < 60; i++) go(); tw.cam.settle(); tw.advance(1 / 30); }
    return { v: cam, p: +S.p.toFixed(2), f: +S.f.toFixed(2), w: +S.w.toFixed(2), awa: Math.round(B.awa * 57.3), aws: +B.aws.toFixed(1), v_kn: +(B.speed * 1.944).toFixed(1) };
  }, [cam, +twa, +hour, weather, stop, JSON.parse(process.env.LOOK || '{}'), !!process.env.OFF]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${out}/${v.replace(/[:.]/g, '_')}${process.env.TAG || ''}.jpg`, type: 'jpeg', quality: 82, timeout: 240000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close(); process.exit(h.errors.length ? 1 : 0);
