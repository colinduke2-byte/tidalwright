// The notices in the middle of the screen, the two status lines above them and the achievement card, all up at once: none
// prints over another or over the readouts on the right. (In play: the sail warning over the tide line at the start of a trip,
// and the achievement card over the wind and coins panels.)
//   node --import ./tests/zone/on-index.mjs tests/ui/notices-fit.mjs [folder for pictures]
import { open } from '../dive/harness.mjs';
let fails = 0;
for (const [w, H] of [[960, 540], [1920, 1080], [390, 844]]) {
  const h = await open('index.html', 'play=1&hour=11&wx=calm&mute=1', { width: w, height: H });
  await h.ev(() => {
    window.__tw.noRender = true; window.__tw.boat.speed = 0; window.__tw.advance(0.5); window.__tw.boat.speed = 0;   // lying still: the tide line hides under way
    const set = (q, text) => { const e = document.querySelector(q); e.textContent = text; return e; };
    set('#sailHint', 'Turn away from the wind');
    const t = set('.tw-tide', 'Spring tide · Low tide in 4.5 h'); t.classList.remove('off'); t.classList.add('below');
    set('.twc-hint', 'Click to look around. Esc frees the mouse.').classList.add('show');
    set('#msg', 'A derelict hull is drifting with nobody aboard. Come alongside to see what is left on her.').classList.add('show');
    const a = document.querySelector('.twach-toast'); a.textContent = ''; const b = document.createElement('b'), s = document.createElement('span');
    b.textContent = 'Wind across the beam'; s.textContent = 'Hold at least 3 knots on a reach for 10 uninterrupted seconds.'; a.append(b, s); a.hidden = false;
  });
  await h.page.waitForTimeout(1500);   // hud.js places them five times a second
  const r = await h.ev(() => {
    const box = [];
    for (const q of ['#sailHint', '.tw-tide', '.twc-hint', '#msg', '.twach-toast', '.stats', '.inv-hud', '.twc']) {
      const e = document.querySelector(q); if (!e) continue; const b = e.getBoundingClientRect();
      if (b.width > 2 && b.height > 2 && getComputedStyle(e).display !== 'none') box.push({ q, x: b.left, y: b.top, r: b.right, b: b.bottom });
    }
    const hit = [];
    for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) { const p = box[i], o = box[j], dx = Math.min(p.r, o.r) - Math.max(p.x, o.x), dy = Math.min(p.b, o.b) - Math.max(p.y, o.y); if (dx > 2 && dy > 2) hit.push(`${p.q} / ${o.q} (${Math.round(dx)}x${Math.round(dy)})`); }
    const out = box.filter((p) => p.x < -1 || p.y < -1 || p.r > innerWidth + 1 || p.b > innerHeight + 1).map((p) => p.q);
    return { n: box.filter((p) => ['#sailHint', '.tw-tide', '.twc-hint', '#msg', '.twach-toast'].includes(p.q)).length, hit, out };
  });
  const good = r.n === 5 && !r.hit.length && !r.out.length; if (!good) fails++;
  console.log(`${good ? 'PASS' : 'FAIL'} ${w}x${H}: ${r.n} of 5 up, overlaps: ${r.hit.join(', ') || 'none'}, outside the window: ${r.out.join(', ') || 'none'}`);
  if (process.argv[2]) await h.page.screenshot({ path: `${process.argv[2]}/notices-${w}.jpg`, type: 'jpeg', quality: 80 });
  await h.close();
}
console.log(fails ? `FAIL: ${fails} size(s)` : 'ALL PASS');
process.exit(fails ? 1 : 0);
