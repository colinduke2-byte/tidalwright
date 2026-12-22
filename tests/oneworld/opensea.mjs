// The open water between the islands in the real page: node --import ./tests/zone/on-index.mjs tests/oneworld/opensea.mjs <outdir> [--cost] [shot ...]   (through blane.sh)
//   shot: <place>:<bearing it is seen from>,<distance>,<hour>[,<day>][,<seconds first>]     place: a kind from opensea-rules.js PLACES, swim- before it: seen by a swimmer, or boil, blow, drift, boat, lamps, ghost (the nearest to where one is)
import { open } from '../dive/harness.mjs';
const cost = process.argv.includes('--cost'), [out, ...shots] = process.argv.slice(2).filter((a) => a !== '--cost'); const t0 = Date.now(), h = await open('index.html', 'play=1&x=3000&z=1200&hour=11&wx=calm&mute=1', { width: 960, height: 540 }); let fails = 0; await h.page.addStyleTag({ content: 'body *:not(canvas) { visibility: hidden !important }' });
for (const [i, sh] of shots.entries()) {
  const a = Date.now(), swim = sh.startsWith('swim-'), [name, rest] = sh.replace('swim-', '').split(':'), [brg, dist, hour, day, secs] = rest.split(',').map(Number);
  const at = await h.ev(async ([name, brg, dist, hour, day, turn]) => {
    const R = await import('./opensea-rules.js'), T = __tw, g = T.state.g; g.time = hour * 50; if (day) g.day = day; const D = (x, z) => -T.world.groundAt(x, z), G = () => g.day * R.DAY + g.time; let p = R.PLACES.find((q) => q.kind === name);
    if (name === 'boil') for (let k = 0; k < 40 && !p; k++) { R.herringAt(-2500, -6000, 2500, G(), D, (x, z) => { if (!p && D(x, z) > 30) p = { x, z }; }); if (!p) g.day++; }
    if (name === 'blow') for (let k = 0; k < 40 && !p; k++) { R.blowsAt(-500, -5500, 5000, G(), D, (x, z) => { p = p || { x, z }; }); if (!p) g.day++; }
    if (name.startsWith('drift')) for (let k = 0; k < 40 && !p; k++) { R.driftAt(0, 0, 6000, G(), D, (x, z, kind) => { if (kind === name.slice(6) || name === 'drift') p = p || { x, z }; }); if (!p) g.day++; }
    if (name === 'boat') { const q = R.GROUNDS.findIndex((_, i) => R.groundOn(i, G())); p = { ...R.lampBoat(q, 0, G()) }; }
    if (name === 'lamps') { while (!R.lampNight(G())) g.day++; p = { ...R.lampAt(8, G(), {}) }; }
    if (name === 'ghost') { while (!R.ghostNight(G())) g.day++; p = { ...R.ghostNight(G()) }; }
    const b = brg * Math.PI / 180, x = p.x + Math.sin(b) * dist, z = p.z - Math.cos(b) * dist, hd = Math.atan2(p.x - x, p.z - z) + turn; T.boat.position.set(x, 0, z); T.boat.speed = 0; T.boat.heading = hd; T.player.setMode('helm'); T.cam.reset(hd); T.cam.settle(); return [x | 0, z | 0, D(x, z) | 0, g.day, hd];
  }, [name, brg, dist, hour, day, swim ? 0 : 0.2]);
  const hold = [at[0], at[1], at[4]]; await h.ev(() => { __tw.noRender = true; });
  for (let k = 0; k < (secs || 6); k++) { await h.ev(([x, z, hd]) => { __tw.advance(1, 1 / 10); const B = __tw.boat; B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0; }, hold); if (swim) await h.ev(([x, z, hd]) => { const B = __tw.boat, P = __tw.player.position; if (__tw.player.mode !== 'dive' || Math.hypot(P.x - x, P.z - z) > 20) __twTeleport(x, z, 'dive', 0.2, hd, 0.12); B.position.x = x - Math.sin(hd) * 160; B.position.z = z - Math.cos(hd) * 160; P.x = x; P.z = z; P.y = Math.max(P.y, -0.2); __tw.player.velocity.set(0, 0, 0); __tw.cam.reset(hd, 0.12); }, hold); await new Promise((r) => setTimeout(r, 15)); }
  if (name === 'blow') await h.ev(() => { for (let k = 0; k < 60 && !__tw.openSea.stats.spout; k++) __tw.advance(0.4, 0.2); });
  // drawn; with --cost also without what the open water adds: draw calls and triangles over every scene pass
  const s = await h.ev(async ([hd, cost]) => {
    const T = __tw, R = T.renderer, L = T.landmarks, mine = [T.openSea.root, ...L.recs.filter((r) => r.L.quiet).flatMap((r) => [r.far, r.res && r.res.group].filter(Boolean))].filter((o) => o.parent), two = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    T.advance(0.1); T.cam.reset(hd, T.player.mode === 'helm' ? undefined : 0.12); T.cam.settle(); T.advance(0.1, 0.1); const draw = async () => { const o = R.renderBufferDirect; let c = 0, t = 0; T.noRender = false; await two(); R.renderBufferDirect = function (...a) { const b = R.info.render.triangles; o.apply(R, a); c++; t += Math.max(0, R.info.render.triangles - b); }; await new Promise((r) => requestAnimationFrame(r)); R.renderBufferDirect = o; T.noRender = true; return [c, t]; };
    let off = null; if (cost) { const par = mine.map((o) => o.parent); mine.forEach((o) => o.removeFromParent()); off = await draw(); mine.forEach((o, i) => par[i].add(o)); } const on = await draw();
    return { calls: on[0], tris: on[1], ...(off ? { without: off } : {}), sea: { ...T.openSea.stats }, birds: (() => { let n = 0; T.birds.each && T.birds.each((b) => { if (b && Math.hypot((b.x ?? 1e9) - T.boat.position.x, (b.z ?? 1e9) - T.boat.position.z) < 150) n++; }); return n; })(), live: L.recs.filter((r) => r.L.quiet && r.state !== 'far').map((r) => r.L.kind + ' ' + r.state).join(), step: +L.stats.maxStepMs.toFixed(0), farStep: +(L.stats.maxFarStepMs || 0).toFixed(0) };
  }, [at[4], cost]);
  await h.page.screenshot({ path: `${out}/${swim ? 'swim-' : ''}${name}-${dist}m-${hour}h.jpg`, type: 'jpeg', quality: 84 }); console.log(sh, JSON.stringify(at), JSON.stringify(s), `${((Date.now() - a) / 1000).toFixed(0)} s`);
}
if (h.errors.length) { fails++; console.log('FAIL console: ' + [...new Set(h.errors)].slice(0, 8).join(' | ').slice(0, 2500)); } else console.log('PASS no console errors');
await h.browser.close(); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(fails ? 1 : 0);
