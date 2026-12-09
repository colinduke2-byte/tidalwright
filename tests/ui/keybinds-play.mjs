// Key rebinding and accessibility in the browser (controls-settings.js).
// node --import ./tests/zone/on-index.mjs tests/ui/keybinds-play.mjs
// Checks: a real click on a key row and a real key press rebind the map to 8; 8 then opens the map and M no longer does; the
// binding survives a reload and the pause menu's Controls card shows it; a clash is named; reset brings M back; Larger text
// changes the computed font size of a panel and the HUD zoom; captions show a town voice line as text; the colour-blind
// markers draw on the open map; the camera's sensitivity and invert Y reach the hand-held camera (photocam.js); no
// console errors. (title-clicks.mjs is the separate check that the title screen still takes real clicks.)
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'play=1&mute=1', { width: 1280, height: 720 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const { page } = h;
page.setDefaultTimeout(240000);
const realClick = async (sel) => {
  const at = await h.ev((sel) => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)), top: top && top.tagName + '.' + String(top.className).slice(0, 40) }; }, sel);
  if (!at) { console.log('  no element ' + sel); return false; }
  if (!at.hit) { console.log('  covered by ' + at.top); return false; }
  await page.mouse.click(at.x, at.y); return true;
};
const ready = () => page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.controlsSettings, null, { timeout: 180000 });
await h.ev(() => { localStorage.removeItem('tidewright.keys.v1'); localStorage.removeItem('tidewright.access.v1'); window.__tw.noRender = true; window.__tw.settings.setOpen(true); window.__tw.advance(0.3); });

// ---- rebind the map to 8 with real input
ok('the Keys section is in the settings panel', await h.ev(() => !!document.querySelector('#twgPanel .twset-sec #twsetKeys')));
ok('a real click on the map row waits for a key', await realClick('.twset-key[data-id="map"] button') && await h.ev(() => window.__tw.controlsSettings.waiting === 'map'));
await page.keyboard.press('Digit8');
let st = await h.ev(() => ({ label: document.querySelector('.twset-key[data-id="map"] button').textContent, saved: JSON.parse(localStorage.getItem('tidewright.keys.v1') || '{}'), msg: document.querySelector('.twset-msg').textContent, waiting: window.__tw.controlsSettings.waiting, open: window.__tw.map.isOpen }));
ok('pressing 8 rebinds the map to 8 and saves it', st.label === '8' && st.saved.map === 'Digit8' && !st.waiting && !st.open, JSON.stringify(st));
ok('the message says what changed', /Map is now on 8/.test(st.msg), st.msg);

// ---- the action fires on the new key, not the old one
await h.ev(() => { window.__tw.settings.setOpen(false); document.activeElement && document.activeElement.blur && document.activeElement.blur(); window.__tw.advance(0.2); });
await page.keyboard.press('Digit8'); await h.ev(() => window.__tw.advance(0.1));
const opened = await h.ev(() => window.__tw.map.isOpen);
await page.keyboard.press('Digit8'); await h.ev(() => window.__tw.advance(0.1));
const closed = await h.ev(() => !window.__tw.map.isOpen);
ok('8 opens the map and 8 closes it again', opened && closed);
await page.keyboard.press('KeyM'); await h.ev(() => window.__tw.advance(0.1));
ok('M no longer opens the map', await h.ev(() => !window.__tw.map.isOpen));
if (await h.ev(() => window.__tw.map.isOpen)) await h.ev(() => window.__tw.map.close());

// ---- reload: still bound, and the Controls card shows it
await page.reload(); await ready();
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; window.__tw.advance(0.3); });
st = await h.ev(() => ({ key: window.__tw.controlsSettings.bindings.get('map') }));
ok('after a reload the map is still on 8', st.key === 'Digit8', JSON.stringify(st));
await h.ev(() => window.__tw.menu.open());
ok('a real click opens the Controls card', await realClick('[data-act="controls"]'));
const card = await h.ev(() => { const t = [...document.querySelectorAll('.twm-sec div')].find((d) => /^Map: drag/.test(d.querySelector('dd')?.textContent || '')); return t ? t.querySelector('dt').innerHTML : null; });
ok('the Controls card shows 8 for the map', card === '<kbd>8</kbd>', String(card));
const row = await h.ev(async () => { const m = await import('./menu.js'); const r = m.CONTROLS.flatMap(([, rows]) => rows).find((x) => /^Map: drag/.test(x[1])); return r ? { k: r[0], ids: r[2] } : null; });
ok('the exported CONTROLS table carries the current key and the action id', !!row && row.k === '<kbd>8</kbd>' && row.ids.join() === 'map', JSON.stringify(row));
await h.ev(() => { window.__tw.menu.close?.(); });
await h.ev(() => { if (window.__tw.state.paused && window.__tw.menu.isOpen) window.__tw.menu.close?.(); window.__tw.advance(0.2); });
await page.keyboard.press('Digit8'); await h.ev(() => window.__tw.advance(0.1));
ok('after a reload 8 still opens the map', await h.ev(() => window.__tw.map.isOpen));
await h.ev(() => window.__tw.map.isOpen && window.__tw.map.close());

// ---- a clash is named, and reset brings the defaults back
await h.ev(() => { window.__tw.settings.setOpen(true); window.__tw.controlsSettings.rebind('anchor'); });
await page.keyboard.press('KeyJ');
st = await h.ev(() => ({ msg: document.querySelector('.twset-msg').textContent, clash: document.querySelector('.twset-key[data-id="journal"]').classList.contains('twset-clash') && document.querySelector('.twset-key[data-id="anchor"]').classList.contains('twset-clash') }));
ok('binding the anchor to J warns that the journal uses J', /also used for journal/.test(st.msg) && st.clash, st.msg);
await h.ev(() => window.__tw.controlsSettings.rebind('reef'));
await page.keyboard.press('Escape');
ok('Esc cancels a rebind', await h.ev(() => window.__tw.controlsSettings.bindings.get('reef') === 'KeyR' && !window.__tw.controlsSettings.waiting && !window.__tw.menu.isOpen));
ok('a real click on Reset puts every key back', await realClick('#twsetReset') && await h.ev(() => { const b = window.__tw.controlsSettings.bindings; return b.get('map') === 'KeyM' && b.get('anchor') === 'KeyX' && b.clashes().length === 0; }));

// ---- larger text
const sizes = await h.ev(() => {
  const out = [];
  for (const v of ['1', '1.25', '1.5']) {
    const sel = document.getElementById('twsetText'); sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true }));
    out.push({ panel: parseFloat(getComputedStyle(document.getElementById('twgPanel')).fontSize), hud: parseFloat(document.documentElement.style.getPropertyValue('--hud-z')) });
  }
  return out;
});
ok('Larger text 125% and 150% grow the panel text', Math.abs(sizes[1].panel / sizes[0].panel - 1.25) < 0.02 && Math.abs(sizes[2].panel / sizes[0].panel - 1.5) < 0.02, JSON.stringify(sizes));
ok('Larger text grows the HUD zoom by the same steps', Math.abs(sizes[1].hud / sizes[0].hud - 1.25) < 0.01 && Math.abs(sizes[2].hud / sizes[0].hud - 1.5) < 0.01, JSON.stringify(sizes));
await page.reload(); await ready(); await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; window.__tw.advance(0.3); });
ok('the text size survives a reload', await h.ev(() => document.documentElement.dataset.twsetText === '150' && window.__tw.controlsSettings.options.text === 1.5));
await h.ev(() => window.__tw.controlsSettings.set({ text: 1 }));
ok('back to 100% clears it', await h.ev(() => !document.documentElement.dataset.twsetText));

// ---- colour-blind-safe map markers draw without errors
await h.ev(() => { window.__tw.controlsSettings.set({ markers: 'safe' }); window.__tw.map.open(); window.__tw.advance(0.5); });
ok('the map opens with the safe markers', await h.ev(() => window.__tw.map.isOpen && window.__tw.controlsSettings.options.markers === 'safe'));
await h.ev(() => { window.__tw.map.close(); window.__tw.controlsSettings.set({ markers: 'standard' }); });

// ---- the hand-held camera follows sensitivity and invert Y
const turn = await h.ev(() => {
  const tw = window.__tw, el = tw.renderer.domElement, out = {};
  tw.state.g.money = 5000; tw.wildlife.camera.buy(); tw.player.tool = 'camera'; tw.advance(0.2);   // (the camera is bought at the market first)
  if (!tw.photo.raise()) return { raised: false, paused: tw.state.paused, menu: tw.menu.isOpen };
  tw.advance(0.2);
  const drag = (dx, dy) => { const o = { bubbles: true, cancelable: true, button: 2, buttons: 2, clientX: 600, clientY: 300, pointerType: 'mouse' };
    tw.photo.look(0, 0); el.dispatchEvent(new PointerEvent('pointerdown', o));
    window.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: 600 + dx, clientY: 300 + dy })); window.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0, clientX: 600 + dx, clientY: 300 + dy }));
    return { yaw: tw.photo.yaw, pitch: tw.photo.pitch }; };
  tw.cam.sensitivity = 1; tw.cam.invertY = false; out.base = drag(20, 20);
  if (!tw.photo.active) tw.photo.raise();
  tw.cam.sensitivity = 2; out.fast = drag(20, 20);
  if (!tw.photo.active) tw.photo.raise();
  tw.cam.sensitivity = 1; tw.cam.invertY = true; out.inv = drag(20, 20);
  tw.cam.invertY = false; tw.photo.lower?.(); out.raised = true;
  return out;
});
ok('the hand-held camera rises', turn.raised, JSON.stringify(turn));
if (turn.raised) {
  ok('sensitivity 2 turns the hand-held camera twice as far', Math.abs(turn.fast.yaw / turn.base.yaw - 2) < 0.05 && Math.abs(turn.fast.pitch / turn.base.pitch - 2) < 0.05, JSON.stringify(turn));
  ok('invert Y flips the hand-held camera up and down only', Math.abs(turn.inv.pitch + turn.base.pitch) < 1e-6 && Math.abs(turn.inv.yaw - turn.base.yaw) < 1e-6, JSON.stringify(turn));
}

// ---- captions for town voice lines
await h.ev(() => window.__tw.controlsSettings.set({ captions: true }));
const cap = await h.ev(async () => {
  const T = window.__tw; const L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 80 && !T.town.built; i++) T.advance(0.5);
  T.advance(1);
  const F = T.town.folk.find((f) => f.d.bark); if (!F) return { built: !!T.town.built, none: true };
  let r = null; for (let i = 0; i < 6 && !r; i++) { r = T.barks.say(F.d.id); if (!r) T.advance(100); }
  await new Promise((res) => setTimeout(res, 50));
  const el = document.querySelector('.twset-cap:last-child');
  return { line: r && r.line, name: F.d.name, cap: el ? el.textContent : null, pe: el ? getComputedStyle(el.parentNode).pointerEvents : null,
    centre: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName };
});
ok('a town voice line shows as a caption with the speaker', !!cap.line && cap.cap === `${cap.name}: ${cap.line}`, JSON.stringify(cap));
ok('captions never catch the mouse', cap.pe === 'none' && cap.centre === 'CANVAS', JSON.stringify(cap));
await h.ev(() => window.__tw.controlsSettings.set({ captions: false }));

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
await h.browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
