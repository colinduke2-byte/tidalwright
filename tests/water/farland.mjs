// Far land sits on the sea: node --import ./tests/zone/on-index.mjs tests/water/farland.mjs [--png=<label>] [--only=a,b]
// Each scene is shot twice from the helm: as played (A) and with the land hidden (B: the sea and sky alone; only rows down to the island's own foot are compared, the seabed seen through the shallows differs below that). For every island
// in view (1.5 to 9 km off, inside the frame) the columns it covers are compared: the silhouette is the rows where A differs
// from B by more than SIL; the visible sea starts at the first row below the horizon where B differs from the sky just above the
// horizon by more than SEA. A far island floats when it ends in a hard bottom edge (a cut-out standing over pale sea) well above
// that row. It passes when it ends within TOL rows of the visible sea (it meets it), or its foot fades out over SOFT rows or more
// (haze melts the foot into the horizon band like the sea beside it: nothing is left with a flat bottom), or it has faded out
// altogether beyond 2.5 km. At least one island must still show, so the fix cannot pass by deleting them.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const keep = (process.argv.find((a) => a.startsWith('--png=')) || '').slice(6);
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const SIL = 14, SEA = 14, TOL = 8, SOFT = 5;
// name, hour, weather, boat x, z, heading (deg)
const SCENES = [['morning-gull', 8, 'calm', 330, 150, 217], ['sunset-ember', 18.6, 'calm', 600, -1500, 300],
  ['noon-atoll', 12, 'calm', -900, 800, 100], ['dawn-whale', 5.9, 'calm', 300, 2500, 175]];
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
if (keep) mkdirSync(`${ROOT}p4shots/far`, { recursive: true });
const frame = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
let fails = 0, shown = 0;
for (const [name, hour, wx, x, z, hdg] of SCENES) {
  if (only && !only.split(',').includes(name)) continue;
  const info = await h.ev(async ([hour, wx, x, z, hdg]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, C = tw.camera;
    tw.weather.force(wx, { instant: true }); tw.state.g.time = hour / 24 * 1200;
    B.position.set(x, 0, z); B.heading = hdg * Math.PI / 180; B.speed = 0; P.setMode('helm');
    tw.advance(6); tw.cam.reset(B.heading); tw.cam.settle(); tw.state.g.time = hour / 24 * 1200; tw.advance(4);
    C.updateMatrixWorld();
    const { ISLANDS } = await import('/atlas.js');
    const dir = C.getWorldDirection(C.position.clone()); dir.y = 0; dir.normalize();
    const hz = C.position.clone().addScaledVector(dir, 1e6); hz.y = C.position.y; hz.project(C);
    const row = Math.round((1 - hz.y) / 2 * window.innerHeight), isl = [];
    for (const I of ISLANDS) {
      const d = Math.hypot(I.x - C.position.x, I.z - C.position.z); if (d < 1500 || d > 9000) continue;
      const half = Math.atan(I.r * 0.8 / d), az = Math.atan2(I.x - C.position.x, I.z - C.position.z), ca = Math.atan2(dir.x, dir.z);
      const edge = (a) => { const v = C.position.clone().add({ x: Math.sin(a) * 1e5, y: 0, z: Math.cos(a) * 1e5 }); v.y = C.position.y; v.project(C); return v; };
      let da = az - ca; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      if (Math.abs(da) > 0.5) continue;
      const a = Math.round((edge(az - half).x + 1) / 2 * window.innerWidth), b = Math.round((edge(az + half).x + 1) / 2 * window.innerWidth);
      const x0 = Math.max(4, Math.min(a, b)), x1 = Math.min(window.innerWidth - 4, Math.max(a, b));
      if (x1 - x0 > 6) isl.push({ id: I.id, d: Math.round(d), x0, x1, base: Math.round(row + C.position.y / d * (window.innerHeight / 2) / Math.tan(C.fov * Math.PI / 360)) + 4 });
    }
    return { row, isl };
  }, [hour, wx, x, z, hdg]);
  await frame(); const A = await h.page.screenshot({ timeout: 180000 });
  if (keep) await h.page.screenshot({ path: `${ROOT}p4shots/far/test-${name}-${keep}.png`, timeout: 180000 });
  await h.ev(() => { window.__hid = []; window.__tw.scene.traverse((o) => { if ((o.name === 'terrain' || o.name === 'islands') && o.visible) { o.visible = false; window.__hid.push(o); } }); });
  await frame(); const Bf = await h.page.screenshot({ timeout: 180000 });
  await h.ev(() => { for (const o of window.__hid) o.visible = true; });
  const res = await h.ev(async ([a64, b64, info, SIL, SEA]) => {
    const load = async (s) => { const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g; };
    const ga = await load(a64), gb = await load(b64), out = [];
    for (const I of info.isl) {
      const w = I.x1 - I.x0, da = ga.getImageData(I.x0, 0, w, info.row + 90).data, db = gb.getImageData(I.x0, 0, w, info.row + 90).data;
      const px = (d, x, y) => { const k = (y * w + x) * 4; return [d[k], d[k + 1], d[k + 2]]; };
      const mean = (d, y) => { const m = [0, 0, 0]; for (let x = 0; x < w; x++) { const p = px(d, x, y); m[0] += p[0]; m[1] += p[1]; m[2] += p[2]; } return m.map((v) => v / w); };
      // the visible sea: first row below the horizon whose sea-only colour differs from the sky just above the horizon
      const sky = mean(db, Math.max(0, info.row - 14)); let sea = null;
      for (let y = info.row; y < info.row + 90; y++) { const m = mean(db, y); if (Math.max(Math.abs(m[0] - sky[0]), Math.abs(m[1] - sky[1]), Math.abs(m[2] - sky[2])) > SEA) { sea = y; break; } }
      // the silhouette: rows where, over a few columns, the picture with the land differs from the sea and sky alone
      let low = -1, top = 1e9, cnt = 0; const D = [];
      for (let y = 0; y < I.base; y++) {
        let n = 0, sum = 0;
        for (let x = 0; x < w; x++) { const p = px(da, x, y), q = px(db, x, y), d = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])); sum += d; if (d > SIL) n++; }
        D.push(sum / w); if (n >= 3) { low = y; if (y < top) top = y; cnt++; }
      }
      // how the foot ends: from the row where the silhouette is at half its strongest to the row where it is down to a tenth.
      // A flat bottom edge (a cut-out standing over pale sea) falls in a row or two; haze that melts the foot takes many more.
      const peak = Math.max(0, ...D); let half = -1, tenth = -1;
      D.forEach((d, y) => { if (d >= peak * 0.5) half = y; if (d >= peak * 0.1) tenth = y; });
      const soft = half < 0 ? 0 : tenth - half;
      out.push({ ...I, sea, low, top: low < 0 ? -1 : top, rows: cnt, soft, peak: Math.round(peak * 10) / 10 });
    }
    return out;
  }, [A.toString('base64'), Bf.toString('base64'), info, SIL, SEA]);
  console.log(`${name}: horizon row ${info.row}`);
  for (const r of res) {
    const seaRow = r.sea ?? info.row + 90, faded = r.low < 0 || r.rows < 3;   // (one or two rows are a glint of foam, not a shape)
    const gap = seaRow - r.low, ok = faded ? r.d > 2500 : gap <= TOL || r.soft >= SOFT;
    if (!faded) shown++;
    if (!ok) fails++;
    console.log(`  ${ok ? 'PASS' : 'FAIL'} ${r.id.padEnd(10)} ${String(r.d).padStart(5)} m  ${faded ? 'faded out (no silhouette)' : `silhouette rows ${r.top}..${r.low}, foot fades over ${r.soft} rows`}  visible sea starts at row ${r.sea ?? 'none'}${!faded && !ok ? `  FLOATS: ends ${gap} rows above the sea in a hard edge` : ''}`);
  }
}
console.log(shown ? `${shown} islands still showing` : 'FAIL: no island showed in any scene'); if (!shown) fails++;
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
console.log(fails ? `FAILED (${fails})` : 'ALL PASS');
await h.close();
process.exit(fails ? 1 : 0);
