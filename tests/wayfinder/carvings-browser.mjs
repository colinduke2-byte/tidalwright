// node --import ./tests/zone/on-index.mjs tests/wayfinder/carvings-browser.mjs
// The six star-path stones in the real game: each stands on dry, clear ground of its departure island facing its course;
// E at a stone reads it (Wayfinder: how to steer by it; Normal: lore only); a few draw calls; no console errors.
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m, info = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (info !== '' ? '  [' + (typeof info === 'string' ? info : JSON.stringify(info)) + ']' : '')); if (!c) fails.push(m); };
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { localStorage.clear(); });
await h.page.reload();
await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.modes && window.__tw.carvings, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); if (!b) return false; b.click(); return true; }, act);
const label = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); return b ? b.textContent : null; }, act);
for (let i = 0; i < 6 && !/Wayfinder/.test(await label('mode')); i++) await click('mode');
ok(/Wayfinder/.test(await label('mode')), 'title: Wayfinder chosen');
await click('new'); await click('new-yes');
await q(() => document.querySelector('.twk [data-act="done"]')?.click()); await q(() => window.__tw.advance(0.5));
ok(await q(() => window.__tw.state.g.mode.id === 'wayfinder' && window.__tw.compass.blind), 'a Wayfinder game');

// each stone: on dry, clear ground, a few draw calls
const sites = await q(async () => {
  const T = window.__tw, { CARVINGS } = await import('./carvings.js'), out = [];
  for (const c of CARVINGS) {
    window.__twTeleport(c.site.x, c.site.z + 4, 'walk'); for (let i = 0; i < 24; i++) T.advance(0.5);
    T.carvings.update(1);   // the frame loop's call (the test drives the sim through advance only)
    const g = T.world.groundAt(c.site.x, c.site.z), s = T.carvings.sites().find((p) => p.id === c.id);
    out.push({ id: c.id, g, y: s.y, visible: s.visible, obs: T.world.obstaclesNear(c.site.x, c.site.z, 2.2).length + T.world.boxesNear(c.site.x, c.site.z, 2.2).filter((b) => !b.carving).length,   // (the stone's own collision box is not an obstacle to it)
      solid: T.world.boxesNear(c.site.x, c.site.z, 0.5).some((b) => b.carving === c.id), walk: T.world.walkHeight ? T.world.walkHeight(c.site.x, c.site.z) : null });
  }
  return out;
});
for (const s of sites) ok(s.g >= 1.0 && s.y >= s.g - 0.2 && s.y <= s.g + 1.4 && s.visible && s.obs === 0, `${s.id}: stands on real ground (${s.g.toFixed(2)} m), clear of obstacles, shown when you are there`, s);

for (const s of sites) ok(s.solid, `${s.id}: the stone has a collision box (walk-through fixed in Phase 8)`, s.solid);
// a walker put inside a stone is pushed out of it, on every stone (in the stone's own frame, outside its slab and cairn)
const pushed = await q(async () => {
  const T = window.__tw, { CARVINGS, CARVINGS_TUNING: TU } = await import('./carvings.js'), out = [];
  for (const c of CARVINGS) {
    window.__twTeleport(c.site.x, c.site.z + 4, 'walk'); for (let i = 0; i < 4; i++) T.advance(0.5);
    T.player.setMode('walk', { x: c.site.x + 0.05, z: c.site.z + 0.02 }); T.advance(0.2);
    const p = T.player.position, rot = -c.course * Math.PI / 180, dx = p.x - c.site.x, dz = p.z - c.site.z, lx = dx * Math.cos(rot) - dz * Math.sin(rot), lz = dx * Math.sin(rot) + dz * Math.cos(rot);
    out.push({ id: c.id, lx, lz, out: Math.abs(lx) >= (TU.slab.w + 0.3) / 2 + 0.3 - 0.02 || Math.abs(lz) >= (TU.slab.d + 0.3) / 2 + 0.3 - 0.02 });
  }
  return out;
});
for (const s of pushed) ok(s.out, `${s.id}: you cannot stand inside the stone`, s);

// read one: Wayfinder
const p1 = await q(async () => { const T = window.__tw, { CARVINGS } = await import('./carvings.js'), c = CARVINGS[0]; window.__twTeleport(c.site.x, c.site.z + 2, 'walk'); for (let i = 0; i < 6; i++) T.advance(0.5);
  T.carvings.update(1); T.player.onNear && T.player.onNear(); return { prompt: T.player.prompt, near: T.carvings.near() }; });
ok(p1.near === 'pointers' && /read the star path/.test(p1.prompt), 'next to the Pointers stone: the prompt says E reads it', p1);
await h.page.keyboard.press('KeyE'); await q(() => window.__tw.advance(0.2));
let r = await q(() => ({ toasts: window.__tw.journal.pendingToasts(), got: window.__tw.state.g.carvings, page: window.__tw.wayfinder.page.html() }));
ok(r.toasts.some((t) => /Pointers stone/.test(t) && /Merak/.test(t) && /Hold the bow/.test(t)), 'E: Wayfinder gets the stone and how to steer by it', r.toasts.map((t) => t.slice(0, 50)));
ok(r.got && r.got.pointers >= 1 && /star-path stones read: 1 of 6/.test(r.page), 'the reading is saved and counted on the Wayfinding page', r.got);

// draw calls and triangles with the stone in view: the stones are merged, one mesh each
const dc = await q(async () => { const T = window.__tw; T.noRender = false; T.advance(0.2); const R = T.renderer, st = []; T.carvings.root.traverse((o) => { if (o.isMesh && o.visible) st.push(o.geometry.index.count / 3); });
  return { shown: st.length, tris: st.reduce((a, b) => a + b, 0), all: T.carvings.root.children.filter((o) => o.isMesh).length, mats: new Set(T.carvings.root.children.map((o) => o.material && o.material.type)).size }; });
ok(dc.all >= 6 && dc.shown <= 2 && dc.tris < 2000, 'at most a couple of stone meshes are drawn at once, a few hundred triangles', dc);
await q(() => { window.__tw.noRender = true; });

// far from all of them nothing is drawn
const far = await q(() => { const T = window.__tw; window.__twTeleport(-6000, 4000, 'walk'); T.advance(1); T.carvings.update(1); return T.carvings.sites().filter((s) => s.visible).length; });
ok(far === 0, 'far away no stone is drawn', far);

// the pause menu brings the compass back; now a normal game: the stone is lore only
await q(() => { const T = window.__tw; T.modes.setMode('normal'); });
const p2 = await q(async () => { const T = window.__tw, { CARVINGS } = await import('./carvings.js'), c = CARVINGS[5]; T.journal.pendingToasts().length = 0; window.__twTeleport(c.site.x, c.site.z + 2, 'walk'); for (let i = 0; i < 6; i++) T.advance(0.5); return T.carvings.near(); });
ok(p2 === 'crane', 'at the Crane stone', p2);
await h.page.keyboard.press('KeyE'); await q(() => window.__tw.advance(0.2));
r = await q(() => ({ toasts: window.__tw.journal.pendingToasts(), mode: window.__tw.state.g.mode.id }));
const t = r.toasts.find((x) => /Crane stone/.test(x)) || '';
ok(r.mode === 'normal' && /Tavari/.test(t) && !/Hold the bow/.test(t), 'E in a Normal game: the lore, no steering', t.slice(0, 90));

ok(h.errors.length === 0, 'no console errors', h.errors.slice(0, 3));
console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
await h.close(); process.exit(fails.length ? 1 : 0);
