// node --import ./tests/zone/on-index.mjs tests/charlook/look-browser.mjs
// Make a character on a new game (the real buttons), get a shirt the way a found one comes (the third beach find), wear it from the sea
// chest at home, see it on the player and in the picture, save from the pause menu, reload, Continue, and check it came back.
// Also: the skills page opens from the pause menu, and a look code rides in the co-op presence. Prints ok/FAIL rows; no console errors.
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m, info = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (info !== '' ? '  [' + (typeof info === 'string' ? info : JSON.stringify(info)) + ']' : '')); if (!c) fails.push(m); };
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { localStorage.clear(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.charLooks, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); if (!b) return false; b.click(); return true; }, act);
const kclick = (sel) => q((sel) => { const b = document.querySelector('.twk ' + sel); if (!b) return false; b.click(); return true; }, sel);
const rigInfo = () => q(() => { const r = window.__tw.player.model.userData.rig, hr = window.__tw.player.captain.children[0].userData.rig;
  return { build: r.build, hair: r.hairStyle, shirt: r.palette.shirt, skin: r.palette.skin, top: r.outfit.top, hat: r.hasHat, helmShirt: hr.palette.shirt, helmBuild: hr.build }; });
const canvasInk = () => q(() => { const c = document.querySelector('.twk canvas'); if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n / (d.length / 4); });

// How much of the figure looks different from the last time this was asked (a share of its pixels), and how many are the straw hat's yellow.
// (The outline's area alone said nothing: the hat taken off is as large as the curls and the sturdy build put on. Standing idle moves about 6%.)
const canvasLook = () => q(() => { const c = document.querySelector('.twk canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, p = window.__lookWas; let n = 0, ch = 0, straw = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3]) { n++; if (d[i] > 190 && d[i + 1] > 150 && d[i + 2] < 110) straw++; } if (p && Math.abs(d[i] - p[i]) + Math.abs(d[i + 1] - p[i + 1]) + Math.abs(d[i + 2] - p[i + 2]) + Math.abs(d[i + 3] - p[i + 3]) > 40) ch++; }
  window.__lookWas = d; return { changed: ch / n, straw: straw / n }; });

// ---- a new game opens the maker (net.setPresence is watched to see the look code go out)
await q(() => { const n = window.__tw.net, f = n.setPresence; n.setPresence = (p) => { if (p && 'lk' in p) window.__lkSeen = p.lk; return f.call(n, p); }; });
ok(await click('new'), 'title: New game');
await q(() => window.__tw.advance(0.2));
ok(await q(() => window.__tw.charLooks.isOpen && !!document.querySelector('.twk')), 'the maker opens on a new game');
const ink0 = await canvasInk();
ok(ink0 > 0.03 && ink0 < 0.6, 'the picture shows a figure', ink0.toFixed(3));
const look0 = await canvasLook();
ok(await kclick('[data-act="set"][data-f="build"][data-v="sturdy"]'), 'Body: Sturdy');
ok(await kclick('[data-act="skin"][data-i="6"]'), 'Body: a darker skin tone');
{ const s = await canvasLook(); ok(s.changed > 0.2, 'the picture shows the build and the skin', s.changed.toFixed(3)); }
ok(await kclick('[data-act="tab"][data-t="face"]'), 'tab: Face and hair');
ok(await kclick('[data-act="set"][data-f="hair"][data-v="curls"]') && await kclick('[data-act="hairCol"][data-i="0"]'), 'Hair: curls, black');
ok(await kclick('[data-act="set"][data-f="beard"][data-v="full"]'), 'Beard: short beard');
ok(await kclick('[data-act="tab"][data-t="clothes"]'), 'tab: Clothes');
ok(await kclick('[data-act="wear"][data-s="hat"][data-id="none"]'), 'Clothes: no hat');
const look1 = await canvasLook();
ok(look1.changed > 0.12 && look0.straw > 0.02 && look1.straw < look0.straw * 0.2, 'the picture changed with the choices: the straw hat is off', [look1.changed.toFixed(3), look0.straw.toFixed(3), look1.straw.toFixed(3)]);
ok(await kclick('[data-act="done"]'), 'Set sail');
let s = await q(() => ({ open: window.__tw.charLooks.isOpen, paused: window.__tw.state.paused, c: window.__tw.state.g.char, code: window.__tw.charLooks.code }));
ok(!s.open && !s.paused, 'the maker closes and play goes on', s);
ok(s.c.made && s.c.look && s.c.look.build === 'sturdy' && s.c.look.hair === 'curls' && s.c.look.beard === 'full' && s.c.look.hat === 'none', 'the look is saved in state.g.char', s.c.look);
let r = await rigInfo();
ok(r.build === 'sturdy' && r.hair === 'curls' && !r.hat, 'the player wears it', r);
ok(r.helmBuild === 'sturdy' && r.helmShirt === r.shirt, 'the helm sailor wears it too', r);
ok(/^c1[0-9a-z]{23}$/.test(s.code), 'a look code for co-op', s.code);
const pres = await q(() => window.__lkSeen);
ok(pres === s.code, 'the look code goes into the co-op presence', pres);

// ---- a found shirt. The beach hook itself (the third takeFind) is tested in tests/charlook/look-node.mjs with a stand-in; here the shirt
// is given through the same function that hook calls.
await q(() => window.__tw.charLooks.debug.give('driftshirt', 'Tangled in the weed on the wrack line: a'));
await q(() => new Promise((r) => queueMicrotask(r)));
ok(await q(() => window.__tw.state.g.char.owned.includes('driftshirt')), 'the washed-up shirt is yours');
ok(/sea chest/.test(await q(() => window.__tw.player.message || '')), 'a message says where it is', await q(() => window.__tw.player.message));

// ---- the sea chest at home: walk to it, press E
const ch = await q(() => { const T = window.__tw, c = T.charLooks.chest; __twTeleport(c.position.x + 1.2, c.position.z + 0.6, 'walk'); T.advance(0.5); const it = T.state.nearestInteractable ? T.state.nearestInteractable(T.player.position.x, T.player.position.z) : null; return { id: it && it.id, label: it && (typeof it.label === 'function' ? it.label() : it.label), pos: [c.position.x, c.position.y, c.position.z] }; });
ok(ch.id === 'sea-chest', 'the sea chest is the nearest thing to use', ch);
await q(() => { const T = window.__tw; const it = T.state.nearestInteractable(T.player.position.x, T.player.position.z); it.use(); });
ok(await q(() => window.__tw.charLooks.isOpen && /sea chest/i.test(document.querySelector('.twk h2').textContent)), 'E opens the sea chest');
ok(await kclick('[data-act="wear"][data-s="top"][data-id="driftshirt"]'), 'Clothes: the washed-up shirt');
ok(await kclick('[data-act="wear"][data-s="dive"][data-id="woolcostume"]') === false, 'a costume you do not own is not offered');
ok(await kclick('[data-act="done"]'), 'Wear this');
r = await rigInfo();
const drift = await q(async () => { const m = await import('./looks-char.js'); return m.ITEM.driftshirt.look.c.shirt; });
ok(r.shirt === drift && r.top === (await q(async () => (await import('./looks-char.js')).ITEM.driftshirt.look.top)), 'the player wears the shirt', [r.shirt, drift, r.top]);

// ---- the skills page from the pause menu
await h.page.keyboard.press('Escape'); await q(() => window.__tw.advance(0.2));
const sk = await q(() => { const b = [...document.querySelectorAll('.twm button')].find((x) => /Skills/.test(x.textContent)); if (!b) return null; b.click(); const p = document.querySelector('.tws'); return p ? p.innerText.replace(/\s+/g, ' ') : ''; });
ok(!!sk && /Sailing/.test(sk) && /Fishing/.test(sk) && /Spotting/.test(sk), 'the skills page opens from the pause menu', sk && sk.slice(0, 120));
await h.page.keyboard.press('Escape'); await q(() => window.__tw.advance(0.2));

// ---- save, reload, Continue
ok(await q(() => !!window.__tw.menu.isOpen), 'back in the pause menu');
ok(await click('save'), 'pause menu: Save game');
await q(() => window.__tw.advance(0.3));
const raw = await q(() => localStorage.getItem('tidewright.save.v1'));
ok(!!raw && raw.includes('"driftshirt"') && raw.includes('"skills"'), 'the save holds the look and the skills');
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.charLooks, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
await click('continue'); await q(() => window.__tw.advance(1));
r = await rigInfo();
ok(r.shirt === drift && r.build === 'sturdy' && r.hair === 'curls' && !r.hat, 'after a reload the player wears the same look', r);
ok(r.helmShirt === drift, 'and so does the helm sailor', r);
ok(await q(() => !window.__tw.charLooks.isOpen), 'Continue does not open the maker');

// ---- an old save (no char record) loads with the lobby look
await q(() => { const g = JSON.parse(localStorage.getItem('tidewright.save.v1')); delete g.char; delete g.skills; localStorage.setItem('tidewright.save.v1', JSON.stringify(g)); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.charLooks, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
await click('continue'); await q(() => window.__tw.advance(1));
s = await q(() => ({ c: window.__tw.state.g.char, sk: window.__tw.state.g.skills, code: window.__tw.charLooks.code, shirt: window.__tw.player.model.userData.rig.palette.shirt }));
ok(s.c && s.c.look === null && s.code === '' && s.sk && typeof s.sk === 'object', 'an old save loads: no look yet, the lobby colours, fresh skills', { code: s.code, shirt: s.shirt });

console.log('console errors:', h.errors.length ? h.errors.join('\n') : 'none');
ok(h.errors.length === 0, 'no console errors');
await h.close();
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
