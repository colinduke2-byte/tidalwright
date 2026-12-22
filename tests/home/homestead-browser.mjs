// The stalls, the island shipyards and the homestead in the real game (the homestead asked for with ?homestead=1).
//   node --import ./tests/zone/on-index.mjs tests/home/homestead-browser.mjs --part=stalls|home --out=<dir>      pictures as JPEG
import { open } from '../zone/harness.mjs';
const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; }, part = arg('part', 'home'), OUT = arg('out', '/tmp');
let fails = 0; const ok = (c, m, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&hour=11' + (part === 'home' ? '&homestead=1' : ''), { width: 960, height: 560 }); console.log('loaded');
await h.ev(() => { const T = window.__tw; T.freeze = true; T.noRender = true; T.state.newGame(); T.state.g.money = 60000; });
const settle = (x, z, n = 14) => h.ev(([x, z, n]) => { const T = window.__tw; __twTeleport(x, z, 'walk'); for (let i = 0; i < n; i++) T.advance(0.3); }, [x, z, n]);
async function shot(name, eye, at) {
  await h.ev(([e, a]) => { const T = window.__tw, c = T.camera; c.position.set(...e); c.fov = 52; c.updateProjectionMatrix(); c.lookAt(...a); T.noRender = false; }, [eye, at]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const i = await h.ev(() => new Promise((done) => requestAnimationFrame(() => { const I = window.__tw.renderer.info; I.autoReset = false; I.reset(); requestAnimationFrame(() => { const r = I.render; done(`${r.calls} calls, ${r.triangles} triangles a frame`); I.autoReset = true; window.__tw.noRender = true; }); })));   // one frame of the game, all its passes
  await h.page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 82, timeout: 90000 }); console.log('      ' + name, i);
}
if (part === 'stalls') {
  const { ISLANDS } = await import('../../atlas.js'), C = ISLANDS.find((i) => i.id === 'cliffs'), all = () => h.ev(() => window.__tw.stalls.stalls.map((q) => ({ id: q.id, x: q.S.x, y: q.S.y, z: q.S.z, ry: q.S.ry, fx: q.S.front.x, fz: q.S.front.z })));
  await settle(0, -80, 2); ok((await all()).length === 5, 'the five islands have their stall'); await settle(C.x, C.z, 12);   // (Gullhaven's counter comes with its town)
  const Q = await all(); ok(Q.length === 6, 'and Gullhaven its barrow once you are near', Q.map((q) => q.id));
  for (const id of arg('only', 'cays,volcano,cliffs').split(',')) {
    const q = Q.find((p) => p.id === id); await settle(q.fx, q.fz, 16);
    if (id !== 'cliffs') { for (let i = 0; i < 20 && !(await h.ev((id) => !!window.__tw.stalls.stalls.find((p) => p.id === id).rig, id)); i++) await settle(q.fx, q.fz, 1); ok(await h.ev((id) => { const r = window.__tw.stalls.stalls.find((p) => p.id === id).rig; return !!r && r.root.visible; }, id), `${id}: the keeper is there`); }
    const S = await h.ev((id) => { const T = window.__tw, q = T.stalls.stalls.find((p) => p.id === id), P = T.player; return { S: { x: q.S.x, y: q.S.y, z: q.S.z, ry: q.S.ry }, mesh: !!q.mesh, prompt: P.prompt, moves: q.moves | 0, trees: T.world.obstaclesNear(q.S.x, q.S.z, 2).length }; }, id);
    ok(S.mesh && (id === 'cliffs' || /^E/.test(S.prompt)), `${id}: stands there and answers E`, S); const s = S.S, b = s.ry + 0.5; await shot('stall-' + id, [s.x + Math.sin(b) * 7, s.y + 2.6, s.z + Math.cos(b) * 7], [s.x, s.y + 1.2, s.z]);
    if (id === 'cliffs') { await h.ev(() => { window.__tw.stalls.group.visible = false; }); await shot('stall-cliffs-without', [s.x + Math.sin(b) * 7, s.y + 2.6, s.z + Math.cos(b) * 7], [s.x, s.y + 1.2, s.z]); await h.ev(() => { window.__tw.stalls.group.visible = true; }); }
  }
  const v = Q.find((p) => p.id === 'volcano'); await settle(v.fx, v.fz, 8);
  const Y = await h.ev(() => { window.__tw.trade.open('volcano'); const b = document.querySelector('[data-act="tr-yard"]'); if (!b) return 'no button'; b.click(); const p = [...document.querySelectorAll('div')].filter((d) => /^twy-/.test(d.className) && d.offsetHeight > 200)[0]; return p ? p.innerText.replace(/\s+/g, ' ').slice(0, 400) : 'no panel'; }); ok(/^Emberpeak/.test(Y) && /Upgrades/.test(Y) && !/Buy any boat/.test(Y), 'the trade counter opens the island\'s own shipyard', Y);
  await h.ev(() => { window.__tw.noRender = false; }); await h.page.waitForTimeout(300); await h.page.screenshot({ path: `${OUT}/yard-volcano.jpg`, type: 'jpeg', quality: 82 });
} else {
  const s = await h.ev(() => { const T = window.__tw, s = T.outposts.byId['cinder-shelter']; T.state.g.outposts = { v: 1, sites: { 'cinder-shelter': { built: ['jetty', 'hut', 'stall', 'store'], store: [] } }, mats: {} }; T.state.emit('load'); return { x: s.x, z: s.z, hx: s.hut.x, hz: s.hut.z, a: s.a }; });
  await settle(s.hx + 5, s.hz + 5, 10);
  const A = await h.ev(() => { const T = window.__tw, X = T.homestead, a = X.order('cinder-shelter', 'house'); T.homesteadPage.open('cinder-shelter'); return { ok: a.ok, text: a.text, open: T.homesteadPage.isOpen, html: document.querySelector('.twm-panel').innerText.replace(/\s+/g, ' ').slice(0, 300), img: !!document.querySelector('.twm-panel img') }; }); ok(A.ok && A.open && A.img, 'ordered, and the page shows it with a picture', A);
  await h.ev(() => { window.__tw.noRender = false; }); await h.page.waitForTimeout(300); await h.page.screenshot({ path: `${OUT}/page.jpg`, type: 'jpeg', quality: 85 }); await h.ev(() => { window.__tw.noRender = true; window.__tw.homesteadPage.close(); });
  await h.ev(() => { const T = window.__tw; T.state.g.day += 1; T.state.g.time = 0.7 * 1200; }); await settle(s.hx + 5, s.hz + 5, 8);
  const P = await h.ev(() => { const L = window.__tw.homestead.live.get('cinder-shelter'); return { near: !!L.near, ship: !!L.ship, p: L.plots.house }; }); ok(P.near && P.ship, 'the next day the boat is in and the frame stands', P); const p = P.p, e = (b, d, u) => [p.x + Math.sin(p.ry + b) * d, p.y + u, p.z + Math.cos(p.ry + b) * d]; await shot('home-rising', e(0.7, 15, 5), [p.x, p.y + 1.5, p.z]);
  await h.ev(() => { const T = window.__tw, X = T.homestead; T.state.g.day += 1; T.advance(0.6); T.advance(0.6); const s = X.save.sites['cinder-shelter']; s.lv = { house: 3, garden: 2, workshop: 2 }; s.paint = [2, 1, 2]; X.setPaint('cinder-shelter', 'roof', 1); }); await settle(s.hx + 5, s.hz + 5, 12);
  const D = await h.ev(() => { const T = window.__tw, L = T.homestead.live.get('cinder-shelter'), q = L.spots.house.door; return { spots: Object.keys(L.spots), door: q, walk: T.world.walkHeight(q.x, q.z), more: T.outposts.storeMax('cinder-shelter') }; }); ok(D.spots.length === 3 && D.more === 1000, 'a finished homestead', D); await shot('home-done', e(0.6, 17, 6), [p.x, p.y + 1.5, p.z]);
  { const b = s.a, x = s.x + Math.sin(b) * 45, z = s.z + Math.cos(b) * 45; await shot('home-from-sea', [x, 9, z], [s.hx, 6, s.hz]); await h.ev(() => { window.__tw.homestead.group.visible = false; }); await shot('home-from-sea-without', [x, 9, z], [s.hx, 6, s.hz]); }
}
const bad = h.errors.filter((e) => !/favicon|404/.test(e)); ok(bad.length === 0, 'no errors in the console', bad.slice(0, 5)); await h.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
