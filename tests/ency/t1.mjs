import { open } from './h.mjs';
const h = await open('index-ency.html', 'play=1');
await h.page.waitForTimeout(2000);
const r = await h.ev(async () => {
  const j = window.__tw.journal, st = window.__tw.state;
  const out = {};
  out.species = j.counts().creatures;
  // record a few catches
  for (const [id, w, l, d] of [['snapper', 2.5, 0.55, 3], ['snapper', 3.4, 0.62, 5], ['sardine', 0.1, 0.2, 5], ['tuna', 90, 2.0, 6]]) {
    st.g.day = d;
    st.addCatch({ speciesId: id, name: id, length: l, weight: w, method: 'spear' }, { nearBoat: true });
  }
  out.rec = { snapper: j.ency.records('snapper'), sardine: j.ency.records('sardine'), tuna: j.ency.records('tuna') };
  j.noteSpecies('manta', 'seen'); j.noteSpecies('clownfish', 'seen');
  out.save = j.saveBytes();
  j.open('creatures');
  for (let i = 0; i < 40; i++) { j.update(0.016); await new Promise((r) => setTimeout(r, 60)); }
  out.portraits = j.ency.portraits(); out.failed = j.ency.failed(); out.q = j.ency.queued();
  return out;
});
console.log(JSON.stringify(r, null, 1));
await h.shot('list-1280');
console.log(h.errors.join('\n') || 'no console errors');
await h.close();
