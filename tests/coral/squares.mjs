// No bright squares under water: node --import ./tests/zone/on-index.mjs tests/coral/squares.mjs [home|region]
// With antialiasing on, a sample just off the edge of a thin coral triangle gets a vertex colour carried past the
// triangle, sometimes below zero. The underwater wash in shared.js once turned that into a colour of several hundred;
// the bloom's bright pass overflowed its half float buffer and the blur spread it into a solid green or blue square
// (30 to 60 px at 960x540). This looks at deep coral at home and at the far coral chain's wall, for a few frames each:
//   - the scene buffer (before bloom and grade) holds no value that is not finite or is beyond LIMIT, and
//   - the picture on screen, whole and with the corals drawn alone, holds no solid SQUARE x SQUARE block of saturated pixels and
//     no pure-colour pixel at all (one channel nearly full, another nearly off). Since the reef got its colours, single saturated
//     mid-blue pixels and thin lines (a coral's shaded edge, the little blue fish, the diver's shirt: about 32,127,203) are the
//     look; the fault drew blocks of 30 to 60 px.
// Prints PASS or FAIL per view and exits 1 on a failure. Shots go to p4shots/coral/squares-<view>.png.
import { open } from '../dive/harness.mjs';
import { crestX } from '../../regions/coral/layout.js';
import { mkdirSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/coral/';
mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || '', FRAMES = 4, LIMIT = 4, SQUARE = 4;   // the scene buffer holds display values: about 0 to 1 under water
let fails = 0;

// the scene buffer: how many texels are not finite or beyond the limit, and the largest finite value
const scanScene = (lim) => {
  const rt = __tw.post.sceneTarget, w = rt.width, h = rt.height, buf = new Uint16Array(w * h * 4);
  __tw.renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
  const hf = (v) => { const e = (v >> 10) & 31, m = v & 1023; return e === 31 ? (m ? NaN : Infinity) : e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15); };   // magnitude of a half float
  let bad = 0, max = 0;
  for (let i = 0; i < buf.length; i += 4) for (let c = 0; c < 3; c++) { const v = hf(buf[i + c]); if (!(v <= lim)) { bad++; break; } if (v > max) max = v; }
  return { bad, max: +max.toFixed(3) };
};
// the picture: pixels where one channel is bright and another is nearly off, and the side of the largest solid square of them
const saturated = async (page, path) => {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const b64 = (await page.screenshot(path ? { path } : {})).toString('base64');
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0, pure = 0, side = 0; const W = c.width; let up = new Uint16Array(W + 1), row = new Uint16Array(W + 1);
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        if (mx >= 240 && mn <= 30) pure++;
        if (mx - mn > 170 && mx > 200) { n++; row[x + 1] = 1 + Math.min(row[x], up[x], up[x + 1]); if (row[x + 1] > side) side = row[x + 1]; } else row[x + 1] = 0; }
      [up, row] = [row, up];
    }
    return { n, pure, side };
  }, b64);
};
async function view(h, name, x, y, z, yaw, pitch) {
  await h.go(x, y, z, yaw, pitch, 1);
  for (let i = 0; i < 20; i++) await h.adv(0.5);   // let the reef stream in
  const at = await h.go(x, y, z, yaw, pitch, 1);
  await h.ev(() => { for (const e of document.querySelectorAll('body > *:not(canvas)')) if (e.tagName !== 'SCRIPT') e.style.visibility = 'hidden'; });   // the picture alone: no HUD colours
  const coral = await h.ev(() => { let n = 0; __tw.scene.traverseVisible((m) => { if (m.isInstancedMesh && /^tw-coral-/.test(m.material?.customProgramCacheKey?.() ?? '')) n += m.count; }); return n; });
  let bad = 0, sat = 0, pure = 0, side = 0, max = 0;
  for (let k = 0; k < FRAMES; k++) {
    await h.adv(0.2);
    const s = await h.ev(scanScene, LIMIT); bad += s.bad; max = Math.max(max, s.max);
    const whole = await saturated(h.page, k === 0 ? OUT + 'squares-' + name + '.png' : null); sat += whole.n;
    await h.ev(() => { const hid = window.__hid = []; __tw.scene.traverseVisible((m) => { if ((m.isMesh || m.isPoints || m.isLine || m.isSprite) && !/^tw-coral-/.test(m.material?.customProgramCacheKey?.() ?? '')) hid.push(m); }); for (const m of hid) m.visible = false; });
    const alone = await saturated(h.page, k === 0 ? OUT + 'squares-' + name + '-coral.png' : null);
    side = Math.max(side, whole.side, alone.side); pure += whole.pure + alone.pure;
    await h.ev(() => { for (const m of window.__hid) m.visible = true; });
  }
  await h.ev(() => { for (const e of document.querySelectorAll('body > *:not(canvas)')) e.style.visibility = ''; });
  const ok = at.under && coral > 0 && bad === 0 && pure === 0 && side < SQUARE;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: under water ${!!at.under}, camera at ${at.cam.join(' ')}, ${coral} corals drawn, over ${FRAMES} frames ${bad} runaway scene texels (largest value ${max}, limit ${LIMIT}), ${sat} saturated pixels, ${pure} of pure colour (must be none), largest solid saturated square ${side} px (under ${SQUARE})`);
}

if (!only || only === 'home') {
  const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 960, height: 540 });
  const aa = await h.ev(() => [__tw.renderer.getContext().getContextAttributes().antialias, __tw.post.enabled, __tw.post.sceneTarget.samples]);
  console.log(`antialias ${aa[0]}, post ${aa[1]}, scene samples ${aa[2]}`);
  if (!aa[0] || !aa[1] || !aa[2]) { fails++; console.log('FAIL setup: the squares only show with antialiasing and the post pass on'); }
  for (const id of ['atoll-deep', 'cays-pinnacles']) {
    const s = await h.ev((id) => { const all = typeof __tw.corals.sites === 'function' ? __tw.corals.sites() : __tw.corals.sites, s = all.find((q) => q.id === id); return s && { x: s.x, z: s.z, y: s.y }; }, id);
    if (!s) { fails++; console.log('FAIL home ' + id + ': no such reef site'); continue; }
    await view(h, 'home-' + id, s.x + 10, s.y + 3, s.z, -Math.PI / 2, 0.2);
  }
  await h.close();
}
if (!only || only === 'region') {
  const h = await open('index.html', 'region=coral&hour=11&mute=1&x=3300&z=760', { width: 960, height: 540 });
  await h.page.waitForFunction(() => __tw.regionLoader?.state === 'coral', null, { timeout: 300000 });
  const z = 800;
  await view(h, 'region-wall', crestX(z) + 247, -40, z, -Math.PI / 2, 0.15);
  await h.close();
}
console.log(fails ? `FAIL: ${fails} view(s)` : 'ALL PASS');
process.exit(fails ? 1 : 0);
