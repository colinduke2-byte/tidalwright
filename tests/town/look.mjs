// Dev look: go to Gullhaven, build the town, take a screenshot. node tests/town/look.mjs <hour> <name> <view: head|tavern|quay|over|look>
import { open } from '../zone/harness.mjs';
const hour = process.argv[2] ?? '11', name = process.argv[3] ?? 'look', view = process.argv[4] ?? 'over';
const h = await open('index-town.html', `play=1&hour=${hour}`);
const r = await h.ev(async () => {
  const T = window.__tw; T.freeze = true;
  const L = T.town.computeLayout();
  __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 60 && !T.town.built; i++) T.advance(0.5);
  T.advance(1);
  return { built: T.town.built, stats: T.town.stats, look: L.look, quay: L.quay };
});
console.log(JSON.stringify(r));
await h.ev((c) => { const T = window.__tw, L = T.town.layout; T.freeze = false;
  const p = c === 'tavern' ? L.spots.tavern : c === 'quay' ? L.spots.quayEnd : c === 'look' && L.look ? L.look : L.spots.head;
  __twTeleport(p.x, p.z, 'walk', null, Math.atan2(L.ax, L.az) + Math.PI);
}, view);
await h.page.waitForTimeout(5000);
if (view === 'over') await h.ev(() => { const T = window.__tw, L = T.town.layout; T.freeze = true; T.town.update(0.01);
  const c = L.W(150, 40); T.camera.position.set(c.x, 70, c.z); const t = L.W(25, -5); T.camera.lookAt(t.x, 0, t.z); T.camera.fov = 50; T.camera.updateProjectionMatrix(); });
await h.page.waitForTimeout(2500);
await h.page.screenshot({ path: `/home/user/tidalwright/p4shots/town/${name}.png` });
console.log('errors', h.errors);
await h.close();
