// Mouse sensitivity slider: the label and the knob agree, and saved settings keep working.
// node --import ./tests/zone/on-index.mjs tests/ui/sens.mjs
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const KEY = 'tidewright.look.v1';
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
// an old save: sensitivity 1.5 stored as a plain number, in the format the game has always used
await q((k) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify({ sens: 1.5, invertY: true })); }, KEY);
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; window.__tw.settings?.setOpen?.(true); window.__tw.advance(0.3); });
const row = () => q(() => { const s = document.getElementById('twcSens'); return { v: Number(s.value), min: Number(s.min), max: Number(s.max), label: document.getElementById('twcSensVal').textContent, sens: window.__tw.cam.sensitivity }; });
const frac = (r) => (r.v - r.min) / (r.max - r.min);
let r = await row();
ok(Math.abs(r.sens - 1.5) < 1e-9 && r.label === '150%', 'old saved 1.5 loads and shows 150% (' + JSON.stringify(r) + ')');
ok(await q(() => window.__tw.cam.invertY), 'old saved invert flag still loads');
// the label and the knob agree: knob position rises with the label, and 100% is in the middle third, not at 30%
const seen = [];
for (const v of [0.2, 0.5, 1, 2, 3]) { await q((v) => { window.__tw.cam.sensitivity = v; }, v); r = await row(); seen.push(r); }
ok(seen.every((x, i) => i === 0 || frac(x) > frac(seen[i - 1])), 'knob moves right as the label rises: ' + seen.map((x) => x.label + '@' + frac(x).toFixed(2)).join(' '));
ok(frac(seen[2]) > 0.4 && frac(seen[2]) < 0.65, '100% sits near the middle of the track (' + frac(seen[2]).toFixed(2) + ')');
ok(frac(seen[0]) === 0 && frac(seen[4]) === 1, 'the ends are 20% and 300%');
ok(seen.map((x) => x.label).join() === '20%,50%,100%,200%,300%', 'labels are the true multiplier: ' + seen.map((x) => x.label).join());
// dragging the knob sets the same value the label shows, and saves a plain number
for (const frac01 of [0, 0.3, 0.594, 0.8, 1]) {
  await q((f) => { const s = document.getElementById('twcSens'); s.value = String(Math.round(f * Number(s.max))); s.dispatchEvent(new Event('input', { bubbles: true })); }, frac01);
  r = await row(); const saved = JSON.parse(await q((k) => localStorage.getItem(k), KEY));
  ok(Math.abs(Number(r.label.replace('%', '')) - r.sens * 100) < 1 && saved.sens === r.sens && r.sens >= 0.2 && r.sens <= 3, `knob ${frac01} -> ${r.label}, cam ${r.sens.toFixed(3)}, saved ${saved.sens.toFixed(3)}`);
}
// reload: the knob comes back where it was
const before = await row(); await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.settings?.setOpen?.(true); window.__tw.advance(0.3); }); const after = await row();
ok(after.v === before.v && after.label === before.label, 'knob and label survive a reload');
console.log(fails.length ? 'FAILED ' + fails.length : 'ALL OK'); await h.browser?.close?.(); process.exit(fails.length ? 1 : 0);
