// Screenshots of the diver lying on the bottom: sand, a slope (facing across), a coral head, a wreck deck.
// node tests/swim/bedshots.mjs <label>   -> p4shots/pose/<label>-<site>.png (label "before"/"after")
import { open, ROOT } from './harness.mjs';
import { mkdirSync } from 'fs';
const label = process.argv[2] || 'after';
const out = ROOT + 'p4shots/pose/'; mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 960, height: 540 });
await h.page.addScriptTag({ path: ROOT + 'tests/swim/lib.js' });
await h.ev(() => { __tw.freeze = true; __tw.noRender = false; document.querySelectorAll('.twc-hint').forEach((e) => (e.style.display = 'none')); const st = document.createElement('style'); st.textContent = 'body > *:not(canvas) { display: none !important; }'; document.head.appendChild(st); });
const sites = await h.ev(() => {   // (plus 'reload': the band speargun being loaded while lying on the sand)
  const T = __tw, w = T.world, g = (x, z) => w.groundAt(x, z), o = {};
  const grad = (x, z) => { const e = 1.2; return [(g(x + e, z) - g(x - e, z)) / (2 * e), (g(x, z + e) - g(x, z - e)) / (2 * e)]; };
  for (let r = 40; r < 700; r += 8) for (let a = 0; a < 6.28; a += 0.07) {
    const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), d = g(x, z); if (d > -3.5 || d < -9) continue;
    const [gx, gz] = grad(x, z), m = Math.hypot(gx, gz);
    if (!o.flat && m < 0.05 && [[4, 0], [-4, 0], [0, 4], [0, -4]].every(([dx, dz]) => Math.hypot(...grad(x + dx, z + dz)) < 0.07)) o.flat = { x, z, yaw: 0.6 };
    if (!o.slope && m > 0.3 && m < 0.6 && [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([dx, dz]) => Math.hypot(...grad(x + dx, z + dz)) > 0.25)) o.slope = { x, z, yaw: Math.atan2(gx, gz) + Math.PI / 2 };
  }
  if (o.flat) o.reload = { ...o.flat, reload: true };
  const heads = w.reefAnchors?.heads ?? []; if (heads.length) { const hd = heads.slice().sort((a, b) => b.r - a.r)[0]; o.head = { x: hd.x, z: hd.z, yaw: 1.2 }; }
  const s = T.wrecks.sections.find((q) => q.id === 'home'); o.deck = { x: 112.94, z: -123.56, yaw: 0.4, top: -10.877, s: [s.cx, s.cz] };
  return o;
});
for (const [name, S] of Object.entries(sites)) {
  await h.ev((S) => {
    const { place, keys, step } = SW, T = __tw; if (S.s) { __twTeleport(S.s[0] + 25, S.s[1], 'dive', S.top + 5); T.advance(3); T.wrecks.buildNow(S.s[0], S.s[1], 60); T.advance(1); }
    const g = S.top ?? T.world.groundAt(S.x, S.z);
    if (S.reload) { T.state.g.upgrades.spear = 2; T.player.spearKit.rng = () => 0.5; }
    place('dive', S.x, S.z, g + 1.5, S.yaw, 0.35); T.player.tool = 'spear'; step(30); keys(['KeyC']); step(Math.round((S.top != null || name === 'head' ? 14 : 6) * 60)); keys(); step(120);
    T.cam.turn(-1.3, 0.25); step(90);
    if (S.reload) { const kit = T.player.spearKit; kit.onReturned(); T.player.debug.st.reloadT = kit.gear.reload; for (let i = 0; i < 300 && !(kit.loadHandOn && kit.loadPhase > 0.4); i++) step(1); }
  }, { ...S, s: S.s });
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: `${out}${label}-${name}.png` });
  console.log('shot', name);
}
await h.close();
