import { open } from './h.mjs';
const h = await open('index-ency.html', 'play=1');
await h.page.waitForTimeout(1000);
const r = await h.ev(async () => {
  const j = window.__tw.journal, E = j.ency;
  for (const s of j.known) {} 
  const st = window.__tw.state;
  const ids = ['sardine','clownfish','snapper','tuna','blacktip','dolphin','turtle','manta','whaleshark','calicobass'];
  ids.forEach((id) => { st.g.stats.best[id] = 1; st.emit('catch', { speciesId: id, name: id, length: 1, weight: 1, method: 'rod' }, 'bag'); });
  j.open('creatures');
  const t0 = performance.now(), marks = [];
  ids.forEach((id) => E.wantPortrait(id));
  let n = 0;
  while (E.queued() > 0 && n++ < 300) { const u0 = performance.now(); j.update(0.016); (window.__u ||= []).push(Math.round(performance.now() - u0)); await new Promise((r) => setTimeout(r, 5)); marks.push([n, E.portraits(), Math.round(performance.now() - t0)]); }
  return { upd: window.__u.filter((x) => x > 2), marks: marks.filter((m, i) => i % 5 == 0), done: E.portraits(), failed: E.failed(), ms: performance.now() - t0 };
});
console.log(JSON.stringify(r));
await h.close();
