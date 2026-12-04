// Every real species: page builds, silhouette ok, portrait made (no clones).
import { open } from './h.mjs';
const h = await open('index-ency.html', 'play=1');
await h.page.waitForTimeout(1000);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
await h.page.waitForTimeout(1500);
const n = await h.ev(() => { const j = window.__tw.journal, st = window.__tw.state; j.open('creatures'); const ids = j.ency.shown(); ids.forEach((id) => j.noteSpecies(id, 'seen')); ids.forEach((id) => { j.ency.wantPortrait(id); }); return ids.length; });
await h.page.waitForFunction(() => window.__tw.journal.ency.queued() === 0, null, { timeout: 500000, polling: 200 });
const r = await h.ev(() => { const j = window.__tw.journal, E = j.ency, bad = []; for (const id of E.shown()) { E.selectSpecies; window.__tw.journal.selectSpecies(id); if (!document.querySelector('.twj-det h2')) bad.push(id); } return { made: E.portraits(), failed: E.failed(), bad }; });
console.log(n, JSON.stringify(r)); console.log(h.errors.join('\n') || 'no console errors');
await h.close();
