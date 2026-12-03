import { open } from './lib.mjs';
const { browser, page, logs } = await open('mode=walk&play=1&px=22&pz=-16&cam=3.14');
const res = await page.evaluate(async () => {
  const { walkPath } = await import('/tests/avatars/fakenet.js');
  const S = await import('/tests/avatars/scenes.js');
  const { fake, remote, world, scene, renderer, camera } = __tw;
  const gy = (x, z) => world.groundAt(x, z);
  const out = {};
  const adv = (s) => __tw.advance(s);
  const info = () => ({ geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures, kids: scene.children.length, programs: renderer.info.programs.length });
  adv(2);
  fake.clear();
  out.base = info();

  // ---- join / leave: fade, count, dispose
  const T0 = fake.T;
  fake.add('j', { name: 'Joiner', pal: 'coral', joinAt: T0 + 1, leaveAt: T0 + 9, path: walkPath({ cx: 22, cz: -16, r: 6, speed: 3, y: gy }) });
  const fade = [];
  let firstSeen = null, count0 = null, maxCount = 0;
  for (let i = 0; i < 30 * 16; i++) {
    adv(1 / 30);
    const d = remote.debug.get('j'); maxCount = Math.max(maxCount, remote.count);
    if (d && firstSeen === null) firstSeen = fake.T - T0;
    if (d && i % 6 === 0) fade.push([+(fake.T - T0).toFixed(2), +d.alpha.toFixed(2), remote.count]);
  }
  out.join = { firstSeenAtS: +firstSeen.toFixed(2), maxCount, afterLeaveCount: remote.count, stillTracked: !!remote.debug.get('j'), fadeSamples: fade.filter((f, k) => k % 2 === 0), end: info() };
  out.disposeOK = out.end === undefined;

  // ---- seat: hide while seated
  fake.clear(); adv(1);
  let seat = null;
  fake.add('s', { name: 'Seated', pal: 'dusk', path: (T) => { const pl = walkPath({ cx: 22, cz: -16, r: 5, speed: 3, y: gy })(T); if (T % 12 > 4 && T % 12 < 8) pl.seat = 'helm'; return pl; } });
  const seatLog = [];
  for (let i = 0; i < 30 * 14; i++) { adv(1 / 30); const d = remote.debug.get('s'); if (d && i % 15 === 0) seatLog.push([+fake.T.toFixed(1), d.hidden, +d.alpha.toFixed(2), d.rig.root.visible, d.tagShown]); }
  out.seat = seatLog;

  // ---- toasts: once per id; history on first sight is skipped
  fake.clear(); adv(1);
  const evs = [{ id: 1, k: 'catch', name: 'snapper', kg: 3.25 }];
  fake.add('t', { name: 'Sam', pal: 'coral', path: walkPath({ cx: 22, cz: -16, r: 5, speed: 3, y: gy }), ev: (T) => {
    const l = [{ id: 7, k: 'catch', name: 'old sardine', kg: 0.2 }];           // already in the list when Sam joins: history
    if (T > fake.T0 + 3) l.push({ id: 8, k: 'catch', name: 'tuna', kg: 41.2 });
    if (T > fake.T0 + 6) l.push({ id: 9, k: 'catch', name: 'octopus', kg: 8.8 });
    if (T > fake.T0 + 7) l.push({ id: 10, k: 'catch', name: '<img src=x onerror=alert(1)>', kg: 1e9 });
    return l;
  } });
  fake.T0 = fake.T;
  const toasts = [];
  for (let i = 0; i < 30 * 12; i++) { adv(1 / 30); const t = remote.debug.toastText(); const k = t.join('|'); if (toasts.length === 0 || toasts[toasts.length - 1][1] !== k) toasts.push([+(fake.T - fake.T0).toFixed(1), k]); }
  out.toasts = toasts;

  // ---- teleport: a jump of 40 m must snap, not slide
  fake.clear(); adv(1);
  fake.add('p', { name: 'Tele', pal: 'moss', path: (T) => { const jump = T > fake.T0b + 3; return walkPath({ cx: jump ? 60 : 22, cz: jump ? -50 : -16, r: 5, speed: 3, y: gy })(T); } });
  fake.T0b = fake.T;
  let maxStep = 0, prev = null, snapsBefore = 0;
  for (let i = 0; i < 30 * 7; i++) { adv(1 / 30); const d = remote.debug.get('p'); if (!d) continue; if (prev) maxStep = Math.max(maxStep, Math.hypot(d.x - prev.x, d.z - prev.z)); prev = d; }
  out.teleport = { maxStepM: +maxStep.toFixed(2), snaps: remote.debug.get('p').snaps };
  return out;
});
console.log(JSON.stringify(res, null, 1)); console.log('console problems:', logs.length ? logs.join('\n') : 'none');
await browser.close();
