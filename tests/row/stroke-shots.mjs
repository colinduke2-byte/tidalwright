// Rowing, frame by frame: node --import ./tests/zone/on-index.mjs tests/row/stroke-shots.mjs <prefix> [tiers 0-5] [day|night|both]
// For each boat: she rows ahead in a calm sea; then six frames across one stroke (catch, drive, finish, recovery) from beside
// the helm and from abeam, a wide view, the sweeps half shipped and fully stowed. Each set is also put together into one
// contact sheet (the wide sheet: wide, shipping at 0.5 s and 1 s, stowed). Saves p4shots/rowing/<prefix>-t<tier>-<time>-<view>[-<frame>].png and prints the stroke numbers it saw
// (speed range over two strokes, the share of time the blades are in the water).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
const OUT = ROOT + 'p4shots/rowing/'; mkdirSync(OUT, { recursive: true });
const prefix = process.argv[2] || 'now';
const tiers = (process.argv[3] || '0,1,2,3,4,5').split(',').map(Number);
const times = { day: 10.5, night: 21.5 }, which = process.argv[4] || 'both';
const h = await open('index-yard.html', 'play=1', { width: 960, height: 600 });
const shot = async (name) => {
  await h.page.evaluate(() => { if (window.__camHook) window.__camHook(); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
  await h.page.screenshot({ path: OUT + name + '.png', timeout: 600000 });
  return OUT + name + '.png';
};
const sheet = (files, name) => {   // a contact sheet (python and PIL), 3 across
  const py = `import sys\nfrom PIL import Image\nfs=sys.argv[2:]\nims=[Image.open(f) for f in fs]\nw,h=ims[0].size\nw2,h2=w//2,h//2\nS=Image.new('RGB',(w2*3,h2*((len(ims)+2)//3)))\nfor i,im in enumerate(ims): S.paste(im.resize((w2,h2)),((i%3)*w2,(i//3)*h2))\nS.save(sys.argv[1])`;
  try { execFileSync('python3', ['-c', py, OUT + name + '.png', ...files]); } catch (e) { console.log('no contact sheet: ' + e.message.split('\n')[0]); }
};
for (const tier of tiers) for (const [tn, hour] of Object.entries(times)) {
  if (which !== 'both' && which !== tn) continue;
  const base = `${prefix}-t${tier}-${tn}`;
  const info = await h.page.evaluate(([tier, hour]) => {
    const tw = window.__tw, { boat, advance, player, yard, state } = tw;
    tw.freeze = true;
    if (tw.weather?.force) tw.weather.force('calm', { instant: true });
    yard.preview({ tier, owned: [0, tier], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
    state.g.time = hour * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 0.4; boat.speed = 0; advance(0.5);
    if (tw.rowing.out) tw.rowing.toggle(0);
    advance(0.5); tw.rowing.toggle(0); tw.keys.clear(); tw.keys.add('KeyW'); advance(12);
    // two strokes of numbers
    const P = tw.rowing.debug.S, per = (window.__rowPer = tw.rowing.period || 0);
    let lo = 1e9, hi = 0, wet = 0, n = 0;
    for (let k = 0; k < 120; k++) { advance(1 / 30); lo = Math.min(lo, boat.speed); hi = Math.max(hi, boat.speed); n++; if (tw.rowing.pulling > 0) wet++; }
    return { kn: [+(lo * 1.944).toFixed(2), +(hi * 1.944).toFixed(2)], wet: +(wet / n).toFixed(2), ph: +P.ph.toFixed(2) };
  }, [tier, hour]);
  console.log(base, JSON.stringify(info));
  // views in the boat's frame: [camera x, y, z, look x, y, z, fov]; the rower from ahead on her quarter, the oars from abeam
  const big = [1, 1.3, 1.7, 2.1, 0.6, 0.85][tier];
  const cz = await h.page.evaluate(() => window.__tw.boat.debug.model.captain.position.z);
  const views = {
    rower: [2.4 * big, 1.9 * big, cz + 3.2 * big, 0, 0.9, cz, 45],
    abeam: [6.5 * big, 1.6 * big, cz + 1.5, 0, 0.5, cz + 1.5, 50],
  };
  const frames = {};
  for (const [vn, v] of Object.entries(views)) frames[vn] = [];
  // six moments across one stroke: wait for the catch (the phase wraps to 0), then step a sixth of a stroke at a time
  await h.page.evaluate(() => { const tw = window.__tw; for (let k = 0; k < 200 && tw.rowing.phase > 0.05; k++) tw.advance(1 / 30); });
  for (let f = 0; f < 6; f++) {   // (a sixth of a stroke apart)
    for (const [vn, v] of Object.entries(views)) {
      await h.page.evaluate((v) => {
        const tw = window.__tw, B = tw.boat, c = Math.cos(B.heading), s = Math.sin(B.heading), p = B.position;
        const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
        tw.camera.position.set(...W(v[0], v[1], v[2])); tw.camera.fov = v[6]; tw.camera.updateProjectionMatrix(); tw.camera.lookAt(...W(v[3], v[4], v[5]));
        window.__camHook = () => { tw.camera.position.set(...W(v[0], v[1], v[2])); tw.camera.lookAt(...W(v[3], v[4], v[5])); tw.camera.updateMatrixWorld(); };
      }, v);
      frames[vn].push(await shot(`${base}-${vn}-${f}`));
    }
    await h.page.evaluate(() => { const tw = window.__tw, per = tw.rowing.strokeTime || 3; tw.advance(per / 6); });
  }
  for (const vn of Object.keys(views)) sheet(frames[vn], `${base}-${vn}-sheet`);
  // wide, then shipping (from abeam: half a second, one second in) and stowed
  const camAt = (v) => h.page.evaluate((v) => { const tw = window.__tw, B = tw.boat;
    window.__camHook = () => { const c = Math.cos(B.heading), s = Math.sin(B.heading), p = B.position, W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
      tw.camera.position.set(...W(v[0], v[1], v[2])); tw.camera.lookAt(...W(v[3], v[4], v[5])); tw.camera.updateMatrixWorld(); }; }, v);
  await camAt([14 * big, 8 * big, -16 * big, 0, 0.5, 1]);
  const wide = [await shot(`${base}-wide`)];
  await camAt(views.abeam);
  await h.page.evaluate(() => { const tw = window.__tw; tw.keys.clear(); tw.advance(3); tw.rowing.toggle(0); tw.advance(0.5); });
  wide.push(await shot(`${base}-shipping`));
  await h.page.evaluate(() => { window.__tw.advance(0.5); });
  wide.push(await shot(`${base}-shipping2`));
  await camAt(views.rower);
  await h.page.evaluate(() => { window.__tw.advance(2); });
  wide.push(await shot(`${base}-stowed`));
  sheet(wide, `${base}-wide-sheet`);
  await h.page.evaluate(() => { window.__camHook = null; });
}
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
await h.close();
