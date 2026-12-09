// The helmsman on his seat, one picture per boat (helmseats.js). Each boat is sailed for a few seconds on a beam reach in a
// fresh breeze, so she heels as she does in play, then shot from close on her windward quarter and from abeam to leeward.
//   node --import ./tests/zone/on-index.mjs tests/helmseat/shots.mjs [out dir, default p6shots/helmseat] [boat ids or tiers, or all (default)] [label]
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const out = process.argv[2] || 'p6shots/helmseat', label = process.argv[4] || 'now';
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1000, height: 700 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
console.log('page open');
const ids = await h.ev(async () => (await import('/shipyard.js')).TIERS.map((t) => t.id));
const want = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',').map((s) => (/^\d+$/.test(s) ? ids[+s] : s)) : ids;
const files = [];
for (const id of want) {
  const info = await h.ev(async (id) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), tier = Y.tierOf(id);
    tw.yard.preview({ tier, owned: [tier], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
    tw.weather.force('breezy', { instant: true }); tw.state.g.time = 13 * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260);
    const wd = tw.ocean.wind.dir; B.heading = wd + Math.PI / 2; B.speed = 3; tw.advance(6);
    const cap = B.debug.model.captain, p = cap.getWorldPosition(new cap.position.constructor());
    return { tier, x: p.x, y: p.y, z: p.z, heel: +(B.debug.st.roll * 57.3).toFixed(1), capX: +cap.position.x.toFixed(2) };
  }, id);
  for (const view of ['quarter', 'abeam']) {
    await h.ev(([info, view]) => {
      const tw = window.__tw, B = tw.boat, c = tw.camera, f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, px = f.z, pz = -f.x;
      const side = Math.sign(B.debug.model.captain.position.x) || 1;   // the windward side (+x port)
      if (view === 'quarter') c.position.set(info.x - f.x * 3.0 + px * side * 1.9, info.y + 1.2, info.z - f.z * 3.0 + pz * side * 1.9);
      else c.position.set(info.x - px * side * 2.8 + f.x * 0.3, info.y + 0.45, info.z - pz * side * 2.8 + f.z * 0.3);
      c.lookAt(info.x, info.y + 0.25, info.z); c.updateMatrixWorld();
    }, [info, view]);
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    const f = `${out}/${id}-${view}-${label}.png`; await h.page.screenshot({ path: f, timeout: 240000 }); files.push(f);
  }
  console.log(JSON.stringify({ id, ...info }));
}
console.log(files.join('\n'));
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
