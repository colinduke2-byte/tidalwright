// Birding in the browser (agent birding): buy binoculars, spot a laughing gull on the dock and name it (an unknown gull first),
// hear a call, photograph it and see the pose on the life list, finish a find survey, put every rare visitor in the air, and
// save screenshots (the binocular view, an identification, the life list, a few of the new birds).
//   node --import ./tests/zone/on-index.mjs tests/birding/play.mjs [shots dir]
import { open } from '../zone/harness.mjs';
import { goIsland } from '../birds/lib.mjs';
import { mkdirSync } from 'fs';
const SHOTS = (process.argv[2] || new URL('../../p6shots/birding/', import.meta.url).pathname).replace(/\/?$/, '/');
mkdirSync(SHOTS, { recursive: true });
const h = await open('index-birding.html', 'play=1&hour=10', { width: 1280, height: 720 });
const ev = h.ev;
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const render = () => ev(() => { const tw = window.__tw, P = tw.player.mode === 'helm' ? tw.boat.position : tw.player.position; tw.birds.update(0, tw.clock.t, P, tw.player.mode); tw.islandLife.update(0, tw.clock.t, P, tw.player.mode); tw.renderer.render(tw.scene, tw.camera); });
// (the screenshot waits long: a busy machine takes more than the default 30 s)
const shot = async (name) => { await render(); await h.page.screenshot({ path: SHOTS + name + '.png', timeout: 180000 }); console.log('shot', SHOTS + name + '.png'); };
await ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; const D = tw.world.dock; tw.player.setMode('walk', { x: D.x, z: D.zroot + 6, facing: Math.PI }); tw.advance(20); });

// Timing flake (Phase 8, contests): the birds decide to fly with Math.random, so a run could differ from the last by luck. From here the
// page's Math.random is a seeded generator: the same steps give the same birds, on a busy or an idle machine.
const seedRandom = (seed) => ev((s0) => { let s = s0 >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }, seed);
await seedRandom(20261209);

// 1. the chandlery sells binoculars
const b = await ev(() => {
  const tw = window.__tw, B = tw.birding; tw.state.g.money = 5000;
  const html = B.shopHtml(), no = B.buy('scope') && null, r = B.buy('bino'), m = tw.state.g.money;
  B.open('bino'); const active = B.active; B.close();
  return { html: html.includes('Binoculars') && html.includes('Spotting scope'), r, owned: B.data().opt, money: m, active };
});
ok('chandlery: binoculars and scope on the shelf; binoculars bought and opened', b.html && b.r.ok && b.owned.bino === 1 && b.active, JSON.stringify(b));

// 2. spot and identify a laughing gull on the dock
const aim = async (dist, steps, dt = 0.1, untilNew = false) => ev(([dist, steps, dt, untilNew]) => {
  const tw = window.__tw, B = tw.birding, c = tw.camera, col = [...tw.birds._test.islandCols].find((q) => q.I.id === 'home');
  const g = window.__bdGull || (window.__bdGull = col.agents.find((a) => a.B.id === 'laughing' && a.st === 'idle'));
  if (!g) return { err: 'no perched laughing gull' };
  c.position.set(g.x - dist * 0.6, g.y + 1.2, g.z + dist * 0.8); c.lookAt(g.x, g.y + 0.2, g.z); c.updateMatrixWorld();
  const texts = [];
  for (let k = 0; k < steps; k++) { window.__bdT = (window.__bdT || tw.clock.t) + dt; B.update(dt, window.__bdT); c.position.set(g.x - dist * 0.6, g.y + 1.2, g.z + dist * 0.8); c.lookAt(g.x, g.y + 0.2, g.z); c.updateMatrixWorld(); texts.push(document.querySelector('.twbd-view .id').textContent); if (untilNew && document.querySelector('.twbd-view .sub').textContent === 'New on your life list') break; }
  return { g: [g.x, g.y, g.z], st: g.st, target: B.target && { ...B.target }, id: document.querySelector('.twbd-view .id').textContent, sub: document.querySelector('.twbd-view .sub').textContent, texts: [...new Set(texts)], fov: c.fov };
}, [dist, steps, dt, untilNew]);
await ev(() => { const tw = window.__tw, B = tw.birding; delete tw.state.g.birds.laughing; delete B.data().life.laughing; B.open('bino'); B.zoom = 8; });
const s1 = await aim(45, 10);
ok('glasses: a gull held in the middle is "an unknown gull" before you know it', !s1.err && s1.texts.includes('Hold steady…') && s1.id === 'An unknown gull' && s1.target && s1.target.id === 'laughing', JSON.stringify(s1));
ok('glasses: the lens zooms in (8x)', s1.fov < 15, `fov ${s1.fov?.toFixed(1)}`);
await shot('binocular-view');
await ev(() => { const tw = window.__tw; delete tw.state.g.birds.laughing; delete tw.birding.data().life.laughing; });   // the shot's re-cull may have counted it as seen up close
const s2 = await aim(45, 20, 0.1, true);
const life = await ev(() => { const tw = window.__tw; return { life: tw.birding.data().life.laughing, seen: tw.state.g.birds.laughing, name: tw.birding.nameFor('laughing') }; });
ok('glasses: keep watching and it is identified, and goes on the life list', s2.id === 'Laughing gull' && s2.sub === 'New on your life list' && Array.isArray(life.life) && life.life[1] === 'home' && Array.isArray(life.seen) && life.name === 'Laughing gull', JSON.stringify({ s2, life }));
await shot('identification');
const s3 = await aim(45, 3);
ok('glasses: a known bird is named at a glance, with its Latin name', s3.id === 'Laughing gull' && /Leucophaeus atricilla/.test(s3.sub), s3.sub);
// line of sight: a wall between you and the gull hides it; a post over half of it does not
const los = await ev(async ([dist]) => {
  const tw = window.__tw, B = tw.birding, THREE = await import('three'), g = window.__bdGull, c = tw.camera, scene = tw.birds.group.parent;
  const eye = new THREE.Vector3(g.x + 8, g.y + 5, g.z - dist) /* from the sea, the island behind the gull */, at = new THREE.Vector3(g.x, g.y + 0.2 * g.s, g.z);
  const dir = at.clone().sub(eye).normalize(), side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.2), new THREE.MeshLambertMaterial({ color: 0x806040 })); scene.add(wall);
  const look = (off) => {   // the wall 5 m in front of the gull, moved sideways by off metres
    wall.position.copy(at).addScaledVector(dir, -5).addScaledVector(side, off); wall.lookAt(eye); wall.updateMatrixWorld();
    const out = []; let ms = 0, n0 = B.sight.probes;
    for (let k = 0; k < 14; k++) { window.__bdT += 0.1; c.position.copy(eye); c.lookAt(at); c.updateMatrixWorld(); const t0 = performance.now(); B.update(0.1, window.__bdT); ms = Math.max(ms, performance.now() - t0); out.push(document.querySelector('.twbd-view .id').textContent); }
    return { ids: [...new Set(out.slice(5))], share: +B.sight.share.toFixed(2), probes: B.sight.probes - n0, worstMs: +ms.toFixed(1), target: B.target && B.target.id };
  };
  const hidden = look(0), half = look(1.0), clear = look(6);
  scene.remove(wall); wall.geometry.dispose();
  return { hidden, half, clear };
}, [45]);
ok('line of sight: a gull wholly behind a wall shows nothing', los.hidden.ids.join() === '' && !los.hidden.target && los.hidden.share < 0.3, JSON.stringify(los.hidden));
ok('line of sight: a gull half behind a post is still named', los.half.ids.includes('Laughing gull') && los.half.share >= 0.3 && los.half.share < 0.9, JSON.stringify(los.half));
ok('line of sight: in clear view it is named', los.clear.ids.includes('Laughing gull') && los.clear.share > 0.9, JSON.stringify(los.clear));
ok('line of sight: a few looks a second at most', [los.hidden, los.half, los.clear].every((x) => x.probes <= 5), JSON.stringify([los.hidden.probes, los.half.probes, los.clear.probes, 'worst ms', los.hidden.worstMs, los.half.worstMs, los.clear.worstMs]));
// counting needs line of sight too: a count survey's gull behind a wall is not counted, in clear view it is
const cnt = await ev(async ([dist]) => {
  const tw = window.__tw, B = tw.birding, THREE = await import('three'), BM = await import('./birding.js'), g = window.__bdGull, c = tw.camera, scene = tw.birds.group.parent;
  const eye = new THREE.Vector3(g.x + 8, g.y + 5, g.z - dist), at = new THREE.Vector3(g.x, g.y + 0.2 * g.s, g.z), dir = at.clone().sub(eye).normalize();
  const Q = { id: 'sv-testcount', kind: 'count', bird: 'laughing', isle: null, pose: null, stars: 3, pay: 0, text: 'Count the laughing gulls.', rare: false };
  BM.SURVEYS.push(Q); const open0 = B.data().sv.open.slice(); B.data().sv.open = [Q.id];
  const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.2), new THREE.MeshLambertMaterial({ color: 0x806040 })); scene.add(wall);
  wall.position.copy(at).addScaledVector(dir, -5); wall.lookAt(eye); wall.updateMatrixWorld();
  const run = (n) => { for (let k = 0; k < n; k++) { window.__bdT += 0.1; c.position.copy(eye); c.lookAt(at); c.updateMatrixWorld(); B.update(0.1, window.__bdT); } return B.counted; };
  const behind = run(30); scene.remove(wall); wall.geometry.dispose(); const clear = run(30);
  B.data().sv.open = open0; BM.SURVEYS.pop(); return { behind, clear };
}, [45]);
ok('counting: a gull wholly behind a wall is not counted, in clear view it is', cnt.behind === 0 && cnt.clear >= 1, JSON.stringify(cnt));
const far = await aim(900, 6);
ok('glasses: a bird too far off cannot be told', !far.target || /Too far|^$/.test(far.id) || far.target.dist > 400, JSON.stringify({ id: far.id, t: far.target }));

// 3. hearing a call from a bird you cannot see
const hd = await ev(() => {
  const tw = window.__tw, B = tw.birding, c = tw.camera; B.close();
  const p = tw.player.position, col = [...tw.birds._test.islandCols].find((q) => q.I.id === 'home');
  const a = col.agents.find((x) => x.B.id === 'kiskadee') || col.agents.find((x) => x.B.call && x.B.id !== 'laughing');
  c.position.set(p.x, p.y + 1.6, p.z); c.lookAt(p.x + (p.x - a.x), p.y + 1.6, p.z + (p.z - a.z)); c.updateMatrixWorld();   // looking away from it
  B.update(0.01, tw.clock.t + 600);   // past the quiet gap after any earlier call
  B._test.onCall(a.B.call, a.x, a.y, a.z);
  const el = document.querySelector('.twbd-heard');
  return { id: a.B.id, text: el.textContent, on: el.classList.contains('on'), heard: B.stats.heard };
});
ok('hearing: a call from behind you names the bird (or "an unknown …") and its direction', hd.on && /(calling|call) to the (north|south|east|west)/.test(hd.text) && hd.heard > 0, JSON.stringify(hd));

// 4. a photograph: the pose goes on the life list
const ph = await ev(() => {
  const tw = window.__tw, W = tw.wildlife, B = tw.birding, g = window.__bdGull; W.data().cam = 1;
  W.camera.open(); W.camera.zoom = 2; tw.advance(0.3);
  const c = tw.camera; c.position.set(g.x - 5, g.y + 1.2, g.z + 6); c.lookAt(g.x, g.y + 0.2, g.z); c.updateMatrixWorld();
  const r = W.camera.shoot(); W.camera.close();
  return { r: r && { key: r.key, stars: r.stars }, last: B.stats.lastPhoto, row: B.data().ph.laughing, thumb: B.thumbs.has('laughing:' + (B.stats.lastPhoto || {}).pose) };
});
ok('photo: a picture of the gull is scored and kept in its pose on the life list', ph.r && ph.r.key === 'bird:laughing' && ph.last && ph.last.id === 'laughing' && Array.isArray(ph.row) && ph.row.some((s) => s > 0), JSON.stringify(ph));

// 5. a find survey: name the kiskadee with the glasses
// Timing flake (Phase 8, contests): the kiskadee moves and trees or huts can stand between it and the camera, so one fixed spot 30 m off
// could have no clear view of it. The camera now tries up to 16 spots round it (8 bearings, 30 m then 15 m) and stays 2.5 s at each
// (naming a known bird needs the glimpse time, 0.7 s, and a new one 1.8 s) until the survey is done. What is checked is unchanged.
const sv = await ev(() => {
  const tw = window.__tw, B = tw.birding, d = B.data(), c = tw.camera, col = [...tw.birds._test.islandCols].find((q) => q.I.id === 'home');
  const k = col.agents.find((a) => a.B.id === 'kiskadee'); if (!k) return { err: 'no kiskadee at home' };
  d.sv.open = ['sv-kiskadee']; const m0 = tw.state.g.money; B.open('bino'); B.zoom = 8;
  const seen = [];
  for (let spot = 0; spot < 16 && !d.sv.done.includes('sv-kiskadee'); spot++) {
    const ang = (spot % 8) * Math.PI / 4, dist = spot < 8 ? 30 : 15;
    for (let i = 0; i < 25 && !d.sv.done.includes('sv-kiskadee'); i++) { c.position.set(k.x + Math.sin(ang) * dist, k.y + 2, k.z + Math.cos(ang) * dist); c.lookAt(k.x, k.y + 0.1, k.z); c.updateMatrixWorld(); window.__bdT += 0.1; B.update(0.1, window.__bdT); }
    seen.push([spot, B.target && B.target.id || '', k.st, k.vis]);
  }
  B.close();
  return { done: d.sv.done.includes('sv-kiskadee'), open: d.sv.open, paid: tw.state.g.money - m0, target: B.stats.surveys, tries: seen.length, last: seen[seen.length - 1] };
});
ok('survey: finding the kiskadee with the glasses completes Dr Quayle\'s survey and pays', !sv.err && sv.done && sv.paid > 0 && sv.open.length >= 1, JSON.stringify(sv));

// 6. every rare visitor flies (or swims, or patters) where it is spawned
const vs = await ev(async () => {
  const tw = window.__tw, { VAGRANTS } = await import('/birding.js'), out = [];
  for (const [id, V] of Object.entries(VAGRANTS)) {
    const p = tw.player.position, x = p.x + 300, z = p.z - 250;
    const G = tw.birds.spawnVisitor(id, x, z, { how: V.how, y: V.inland ? 30 : undefined, life: 120 });
    out.push({ id, G, y0: G.members[0].y });
  }
  tw.advance(6);
  return out.map(({ id, G, y0 }) => { const a = G.members[0]; return { id, n: G.members.length, ok: Number.isFinite(a.x + a.y + a.z) && Math.hypot(a.x - G.x, a.z - G.z) < 400 && a.y > -3 && a.y < 80, st: a.st, y: +a.y.toFixed(1) }; });
});
ok('visitors: all thirteen rare visitors spawn and behave (in the air, on the sea or pattering)', vs.length === 13 && vs.every((v) => v.n > 0 && v.ok), JSON.stringify(vs));

// 7. the life list page in the journal
const pg = await ev(() => {
  const tw = window.__tw; tw.journal.open('birds');
  const el = document.querySelector('.twbd-page');
  return { has: !!el, text: el ? el.textContent.slice(0, 400) : '', gull: el && el.textContent.includes('Laughing gull') && el.textContent.includes('First seen on day'), quayle: el && el.textContent.includes('Dr Quayle:'), tell: el && el.textContent.includes('How to tell it.'), groups: [...document.querySelectorAll('.twbd-page h3')].map((x) => x.textContent) };
});
ok('life list: the Birds page shows the life list with first seen, how to tell it and Dr Quayle\'s note', pg.has && pg.gull && pg.quayle && pg.tell, JSON.stringify(pg.groups));
ok('life list: the five groups of the field notes', ['Seabirds', 'Shore and waders', 'Island and forest birds', 'Birds of prey', 'Rare visitors'].every((g) => pg.groups.some((x) => x.startsWith(g))), JSON.stringify(pg.groups));
await h.page.evaluate(() => { const el = document.querySelector('.twbd-page .card:not(.unk)'); if (el) el.scrollIntoView({ block: 'center' }); });
await shot('life-list');
const sets = await ev(() => window.__tw.birding.sets().map((s) => `${s.name} ${s.have}/${s.need} ${s.money}`));
ok('journal: the bird sets are on the Rewards page with their counts', sets.length === 7, sets.join('; '));
await ev(() => window.__tw.journal.close && window.__tw.journal.close());

// 8. a few of the new birds, close up
const close = async (isle, ids) => {
  const r = await ev(([isle, ids]) => {
    const tw = window.__tw, col = [...tw.birds._test.islandCols].find((q) => q.I.id === isle); if (!col) return [];
    return ids.map((id) => { const a = col.agents.find((x) => x.B.id === id && x.vis !== false); return a ? { id, p: [a.x, a.y, a.z], s: a.s } : { id }; });
  }, [isle, ids]);
  for (const b of r) {
    if (!b.p) { console.log('no', b.id, 'on', isle); continue; }
    await ev(([p, s]) => { const tw = window.__tw, c = tw.camera, d = Math.max(2.2, s * 6); c.fov = 38; c.updateProjectionMatrix(); c.position.set(p[0] + d * 0.7, p[1] + d * 0.35, p[2] + d * 0.7); c.lookAt(p[0], p[1] + s * 0.25, p[2]); c.updateMatrixWorld();
      tw.birds.update(0, tw.clock.t, tw.player.position, 'walk'); tw.islandLife.update(0, tw.clock.t, tw.player.position, 'walk'); }, [b.p, b.s]);
    await shot('new-' + b.id);
  }
  return r.filter((x) => x.p).map((x) => x.id);
};
const homeNew = await close('home', ['laughing', 'littleblue', 'greenheron', 'emerald', 'zenaida', 'kiskadee']);
ok('new birds live on Driftwood Key (field notes): laughing gull, little blue heron, green heron, emerald, zenaida dove, kiskadee', homeNew.length >= 5, homeNew.join(' '));
await goIsland(h, 'atoll', 120);
const atollNew = await close('atoll', ['flamingo', 'woodstork', 'sandwich', 'reddish']);
ok('new birds of Palm Ring: flamingo, wood stork, sandwich tern, reddish egret', atollNew.length >= 3, atollNew.join(' '));
console.log('errors', h.errors.length, h.errors.slice(0, 5).join('\n'));
ok('zero console errors', h.errors.length === 0);
await h.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nall birding play checks pass');
process.exit(fails ? 1 : 0);
