// Centred notices must not print over each other (bug hunt): show the message line, a fishing-spot toast and a wreck/place toast together.
import { open, ROOT } from '../dive/harness.mjs';
const h = await open('index-dive.html', 'play=1&hour=11&mute=1', { width: 1280, height: 720 }); h.page.setDefaultTimeout(240000);
const W = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(W.x, -3, W.z - 6, 0, 0.2, 2);
await h.ev(() => { const q = (c) => document.querySelector('body > ' + c);
  const m = q('.msg'); m.textContent = 'Lying still. The fish forget you and come closer.'; m.classList.add('show');
  const e = q('.twev'); e.innerHTML = '<b>Fishing spot: Test Point</b><span>A long enough description so the toast has two lines of text to show in the middle of the screen.</span>'; e.classList.add('show');
  const n = q('.inv-note'); if (n) { n.textContent = 'Bag is full'; n.classList.add('show'); } });
await h.page.waitForTimeout(4000);
await h.ev(() => __tw.hud.apply());
console.log(JSON.stringify(await h.ev(() => ['.msg','.twc-hint','.twev'].map((c) => { const e = document.querySelector('body > ' + c); return e && [c, e.style.top, getComputedStyle(e).top, getComputedStyle(e).opacity, e.offsetHeight, !!__tw.hud.applied]; }))));
const r = await h.ev(() => [...document.querySelectorAll('body > .msg, body > .twev, body > .twc-hint, body > .inv-note, body > .poi-toast, body > .geo-toast, body > .wk-toast')].filter((e) => parseFloat(getComputedStyle(e).opacity) > 0.05 && e.offsetHeight).map((e) => { const b = e.getBoundingClientRect(); return { c: e.className, t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), txt: e.innerText.slice(0, 40) }; }));
console.log(JSON.stringify(r));
let overlap = 0; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].t < r[j].b && r[j].t < r[i].b && r[i].l < r[j].r && r[j].l < r[i].r) overlap++;
if (r.length < 2 || overlap) process.exitCode = 1;
console.log(r.length >= 2 ? (overlap ? 'FAIL overlap ' + overlap : 'PASS no overlap between ' + r.length + ' notices') : 'FAIL fewer than 2 notices were showing');
await h.shot('toast-stack');
await h.close();
