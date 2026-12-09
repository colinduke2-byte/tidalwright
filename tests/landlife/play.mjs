// Land animals in the browser (agent critters): they appear on Driftwood Key at the right hours, stay cheap, keep clear of the
// buildings, react to the player, and the camera photographs them ('land:<id>') into the album and the Land animals journal page.
//   node --import ./tests/zone/on-index.mjs tests/landlife/play.mjs [shots dir] [hour]
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = (process.argv[2] || new URL('../../p8shots/landlife/', import.meta.url).pathname).replace(/\/?$/, '/');
const HOUR = process.argv[3] || '22';
mkdirSync(SHOTS, { recursive: true });
const h = await open('index-landlife.html', `play=1&hour=${HOUR}`, { width: 1280, height: 720 });
const ev = h.ev;
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const shot = async (name) => { await ev(() => { const tw = window.__tw; tw.landlife.update(0, tw.clock.t); tw.renderer.render(tw.scene, tw.camera); }); await h.page.screenshot({ path: SHOTS + name + '.png' }); console.log('shot', SHOTS + name + '.png'); };
await ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.state.g.time = Number(new URLSearchParams(location.search).get('hour') || 22) / 24 * 1200; const D = tw.world.dock; tw.player.setMode('walk', { x: D.x, z: D.zroot + 8, facing: Math.PI }); tw.advance(15); });

const s0 = await ev(() => { const tw = window.__tw, L = tw.landlife; return { n: L.animals.length, ids: [...new Set(L.animals.map((a) => a.A.id))], hour: tw.state.hour(), stats: { ...L.stats }, err: document.getElementById('err')?.textContent || '' }; });
ok('Driftwood Key has animals at hour ' + HOUR, s0.n > 0, JSON.stringify(s0));
ok('the cost is a handful of draw calls and few triangles', s0.stats.drawCalls <= 16 && s0.stats.tris < 6000, `${s0.stats.drawCalls} calls, ${s0.stats.tris} tris`);
const place = await ev(() => { const tw = window.__tw, L = tw.landlife, W = tw.world; return L.animals.map((a) => ({ id: a.A.id, x: a.x, z: a.z, y: a.y, g: W.groundAt(a.x, a.z), inBox: W.boxesNear(a.x, a.z, 4).some((b) => Math.hypot(b.x - a.x, b.z - a.z) < Math.min(b.hw, b.hd) * 0.9) })); });
ok('every ground animal stands on land and none inside a building', place.every((p) => (p.g > 0.2 || p.y > p.g) && !p.inBox), JSON.stringify(place.filter((p) => !(p.g > 0.2 || p.y > p.g) || p.inBox)));
ok('only animals whose island is Driftwood Key are here', await ev(() => window.__tw.landlife.animals.every((a) => a.A.islands.includes(a.isle) && a.isle === 'home')));

// the animals' hours: set the clock to midday and the night ones go away; to night and the day ones do
const swap = await ev(() => { const tw = window.__tw, L = tw.landlife, set = (hr) => { tw.state.g.time = hr / 24 * 1200; tw.advance(4); return L.animals.filter((a) => a.vis > 0.5).map((a) => a.A.id); }; return { noon: set(12), night: set(23) }; });
const NIGHT = ['gecko', 'whistler', 'bat', 'mountainchicken', 'stickinsect'], DAY = ['tortoise', 'julia', 'monarch', 'bee', 'iguana', 'anole'];
ok('at noon no night animal is up; at night no day animal is', !swap.noon.some((i) => NIGHT.includes(i)) && !swap.night.some((i) => DAY.includes(i)), JSON.stringify(swap));
ok('something is out by day and something at night', swap.noon.length > 0 && swap.night.length > 0, JSON.stringify(swap));

// cheap when idle: time a frame of the module with all of Driftwood Key's animals
const ms = await ev(() => { const tw = window.__tw, L = tw.landlife; const t0 = performance.now(); for (let i = 0; i < 100; i++) L.update(0.016, tw.clock.t); return (performance.now() - t0) / 100; });
ok('an update takes under 0.6 ms', ms < 0.6, ms.toFixed(3) + ' ms');

// photograph one: put the camera 2.2 m from the nearest animal that is out and take a picture
const pick = await ev(() => { const tw = window.__tw, L = tw.landlife; const a = L.animals.filter((q) => q.vis > 0.9).sort((p, q) => p.A.len - q.A.len)[0] || L.animals[0]; return a ? { id: a.A.id, x: a.x, z: a.z } : null; });
ok('there is an animal to photograph', !!pick, JSON.stringify(pick));
if (pick) {
  const r = await ev(([pick]) => {
    const tw = window.__tw, L = tw.landlife, W = tw.wildlife, a = L.animals.find((q) => q.A.id === pick.id), c = tw.camera;
    tw.state.g.money = 2000; if (!W.camera.owned) W.camera.buy();
    c.position.set(a.x + 1.4, a.y + 0.9, a.z + 1.4); c.lookAt(a.x, a.y + 0.1, a.z); c.updateMatrixWorld(); c.updateProjectionMatrix();
    W.camera.open(); W.update(0.5, tw.clock.t); tw.landlife.update(0, tw.clock.t);
    const seen = W.camera.look && W.camera.look();
    const rec = W.camera.shoot();
    return { seen: seen && seen.key, rec: rec && { key: rec.key, name: rec.name, stars: rec.stars, none: rec.none }, album: Object.keys(tw.state.g.wild.ph) };
  }, [pick]);
  ok('the camera sees the animal and the picture is kept as land:<id>', r.rec && r.rec.key === 'land:' + pick.id && r.album.includes('land:' + pick.id), JSON.stringify(r));
  ok('the picture is called by the animal\'s name', r.rec && /^[A-Z]/.test(r.rec.name) && r.rec.name !== r.rec.key, r.rec && r.rec.name);
  await shot('photo-' + pick.id);
  const page = await ev((id) => { const tw = window.__tw; tw.wildlife.camera.close(); const html = tw.landlife.pageHtml(); return { has: html.includes('Best picture'), n: (html.match(/class="it"/g) || []).length, notFound: (html.match(/Not found yet/g) || []).length }; }, pick.id);
  ok('the journal page lists all sixteen, the photographed one with its notes', page.n === 16 && page.has && page.notFound <= 15 && page.notFound >= 13, JSON.stringify(page));
}
// react: walk at an animal and it runs, hides or freezes (not for the flying ones)
const react = await ev(() => { const tw = window.__tw, L = tw.landlife, out = []; for (const a of L.animals.filter((q) => q.vis > 0.9 && q.A.flee !== 'none')) { const x0 = a.x, z0 = a.z; for (let i = 0; i < 40; i++) L.think(a, 0.1, a.x + 0.8, a.z, tw.state.hour()); out.push({ id: a.A.id, flee: a.A.flee, moved: Math.hypot(a.x - x0, a.z - z0), vis: a.vis, hide: a.hide }); } return out; });
ok('a close player makes each animal run, hide or freeze', react.every((r) => (r.flee === 'run' && r.moved > 1) || (r.flee === 'hide' && r.hide > 0 && r.vis < 0.9) || (r.flee === 'freeze' && r.moved < 1)), JSON.stringify(react));
// save field: old saves load
const sv = await ev(() => { const tw = window.__tw; delete tw.state.g.landlife; const d = tw.landlife.data(); return { v: d.v, seen: typeof d.seen }; });
ok('state.g.landlife has a default', sv.v === 1 && sv.seen === 'object');
await shot('driftwood-key');
console.log('errors', h.errors.length); for (const e of h.errors.slice(0, 10)) console.log(' ', e.slice(0, 400));
ok('zero console errors', h.errors.length === 0);
await h.close();
process.exit(fails ? 1 : 0);
