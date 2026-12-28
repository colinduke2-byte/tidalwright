// Tidewright graphics settings: a small collapsible panel (gear button, bottom-right) with an FPS counter,
// resolution scale (with 720p, 1080p, 1440p and 4K stops), a frame limiter, shadow switch and quality, antialiasing choice and presets, and a Sound section (volume and mute, kept by
// audio.js). Choices persist in localStorage.
// Usage: const settings = createSettings({ renderer, scene, sun, camera }); call settings.update(dt) once per frame.
// Optional: import { savedAntialias } from './settings.js' and pass it to `new THREE.WebGLRenderer({ antialias })`.
import { audio } from './audio.js';
import { music } from './music.js';
import { GROUND_DETAIL } from './ground-detail.js';
import { REACH_K } from './lod.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { UI_SCALE_CSS, scalePx } from './ui-style.js';   // the panels' shared size rule
const KEY = 'tidewright.graphics.v1';
const PRESETS = {
  low: { scale: 0.5, minH: 600, shadows: false, shadowSize: 1024, reflections: false, farShadows: false },
  medium: { scale: 0.75, minH: 720, shadows: true, shadowSize: 1024, reflections: true, farShadows: true },
  high: { scale: 1, shadows: true, shadowSize: 2048, reflections: true, farShadows: true },
  ultra: { scale: 1, shadows: true, shadowSize: 4096, reflections: true, farShadows: true },
};
// reflections: islands, hulls and sails mirrored in the water (reflect.js); farShadows: the islands' long shadows (farshadow.js)
const DEFAULTS = { preset: 'high', scale: 1, shadows: true, shadowSize: 2048, reflections: true, farShadows: true, antialias: true, fps: false, open: false, res: null, limit: false, cap: 60 };
// res: a chosen render height (720, 1080, 1440 or 2160) that the scale follows when the window changes size; null is a plain percentage.
// limit and cap: the frame limiter (off by default) and its frames-per-second ceiling.
const STOPS = [[720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']];
const MIN_SCALE = 0.25;

function load() {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') return { ...DEFAULTS, ...o }; } catch (e) { /* storage blocked */ }
  return { ...DEFAULTS };
}
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage blocked */ } }

/** The antialiasing choice saved by the panel (it only takes effect when the renderer is created). */
export function savedAntialias() { return load().antialias !== false; }

const CSS = `
.twg, .twg * { box-sizing: border-box; }
.twg-gear { position: fixed; right: 16px; bottom: 82px; z-index: 60; width: 40px; height: 40px; border-radius: 10px; border: 0; padding: 0;
  background: rgba(8,30,46,0.72); color: #eaf7ff; cursor: pointer; backdrop-filter: blur(4px); display: grid; place-items: center; }
.twg-gear:hover, .twg-gear[aria-expanded="true"] { color: #ffd27a; }
.twg-gear:focus-visible, .twg-panel :focus-visible { outline: 2px solid #ffd27a; outline-offset: 2px; }
.twg-gear svg { width: 22px; height: 22px; }
/* the panel grows with the shared size rule (ui-style.js); its place stays fixed above the gear button (upper-case PX is left fixed) */
.twg-panel { position: fixed; right: 16PX; bottom: 130PX; z-index: 60; width: min(300px, calc(100vw - 32PX)); max-height: calc(100vh - 140PX); overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain;
  padding: 12px 14px 14px; border-radius: 10px; background: rgba(8,30,46,0.72); color: #eaf7ff; backdrop-filter: blur(4px);
  font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; display: none; }
.twg-panel.open { display: block; }
.twg-panel h2 { margin: 0 0 8px; font-size: 14px; font-weight: 600; display: flex; justify-content: space-between; align-items: baseline; }
.twg-panel h2 small { font-weight: 400; font-size: 11.5px; color: #a9cbe0; }
.twg-row { display: grid; grid-template-columns: 1fr auto; gap: 4px 10px; align-items: center; margin: 9px 0 0; }
.twg-row label { color: #eaf7ff; }
.twg-row .twg-full { grid-column: 1 / -1; }
.twg-val { color: #ffd27a; font-variant-numeric: tabular-nums; }
.twg-stops { display: flex; gap: 4px; flex-wrap: wrap; }
.twg-stops button { flex: 1 1 0; min-width: 0; padding: 3px 0; border-radius: 6px; border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.08); color: #eaf7ff; font: inherit; font-size: 11.5px; cursor: pointer; }
.twg-stops button:hover:not(:disabled) { border-color: #ffd27a; }
.twg-stops button[aria-pressed="true"] { background: #ffd27a; color: #07202f; border-color: #ffd27a; }
.twg-stops button:disabled { opacity: 0.38; cursor: default; }
.twg-panel input[type=range]:disabled { opacity: 0.45; }
.twg-note { color: #a9cbe0; font-size: 11.5px; margin: 3px 0 0; }
.twg-panel select { background: rgba(255,255,255,0.1); color: #eaf7ff; border: 1px solid rgba(255,255,255,0.22); border-radius: 6px; padding: 3px 6px; font: inherit; }
.twg-panel #twgFull { font: inherit; background: rgba(255,255,255,0.1); color: #eaf7ff; border: 1px solid rgba(255,255,255,0.22); border-radius: 6px; padding: 4px 10px; cursor: pointer; } .twg-panel #twgFull:hover { background: rgba(255,255,255,0.18); }
.twg-panel select option { color: #07202f; }
.twg-panel input[type=range] { width: 100%; accent-color: #ffd27a; margin: 0; }
.twg-panel input[type=checkbox] { accent-color: #ffd27a; width: 16px; height: 16px; margin: 0; }
.twg-panel h3 { margin: 14px 0 0; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.14); font-size: 14px; font-weight: 600; }
.twg-stats { display: flex; gap: 16px; padding: 7px 0 2px; border-bottom: 1px solid rgba(255,255,255,0.14); padding-bottom: 9px; }
.twg-stats b { display: block; font-size: 17px; color: #ffd27a; font-variant-numeric: tabular-nums; }
.twg-stats span { color: #a9cbe0; font-size: 11.5px; }
.twg-fps { position: fixed; right: calc(16px + env(safe-area-inset-right, 0px)); bottom: calc(84px + env(safe-area-inset-bottom, 0px)); z-index: 60; padding: 4px 10px; border-radius: 8px; pointer-events: none;
  background: rgba(8,30,46,0.72); color: #eaf7ff; font: 12px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; display: none; white-space: nowrap; }
.twg-fps.on { display: block; }
.twg-fps b { color: #ffd27a; font-weight: 600; }
@media (pointer: coarse) { .twg-gear { bottom: 150px; } .twg-panel { bottom: 198PX; } }
/* A shop, the bag, the journal, the map or a menu page would sit under the graphics panel (it is on top, z-index 60) and lose
   its corner, close button included: the panel steps aside while one of them is open and comes back when it closes. */
/* opened from the menu's settings page: the whole height of the right-hand side, so far less of the list is out of sight */
body:has(.twm.on[data-view="settings"]) .twg-panel.open { top: 16PX; bottom: 16PX; max-height: none; width: min(380px, calc(100vw - 32PX)); background: rgba(8,28,42,0.86); padding: 14px 18px 18px; }
@media (max-width: 760px) { body:has(.twm.on[data-view="settings"]) .twg-panel.open { top: calc(84px + env(safe-area-inset-top, 0px)); } }
body:has(.twm-root, .twt-root, .twb-root, .twy-root, .inv-panel.open, .twj.on, .twmap.on, .twl.on, .twm.on:not([data-view="settings"])) .twg-panel.open { display: none; }
`;

/** True when no graphics choice has been saved yet: a first launch (bench.js then picks the preset from a short run). */
function neverSaved() { try { return localStorage.getItem(KEY) === null; } catch (e) { return false; } }
// st.auto, only ever set for a player who has not chosen: 'new' (the start is still to be picked), 'set' (picked by bench.js, which may step it down).
// Any graphics choice made in the panel ends it for good (commit), and a file saved without it, as all were before it, is a choice.
// A preset's scale: its share of the screen, but never fewer lines than minH, so a small laptop screen is not halved to a blur.
const scaleOf = (p, full) => Math.min(1, Math.max(p.scale, (p.minH || 0) / full));

export function createSettings({ renderer, scene, sun, camera }) {
  const st = load();
  if (neverSaved()) st.auto = 'new';
  const firstLaunch = st.auto === 'new';
  const native = () => window.devicePixelRatio || 1;

  // ---------- applying settings ----------
  const fullH = () => Math.max(1, window.innerHeight * native());   // the window's height in device pixels (100%)
  const stopScale = (h) => Math.min(1, Math.max(MIN_SCALE, h / fullH()));
  function applyScale() {
    if (st.res) st.scale = stopScale(st.res);   // a chosen stop keeps its height when the window changes size
    else if (PRESETS[st.fit]) st.scale = scaleOf(PRESETS[st.fit], fullH());   // Low or Medium with their fewest lines: worked out again for the new size
    renderer.setPixelRatio(native() * st.scale);
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (camera && camera.isPerspectiveCamera) { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); }
  }
  function applyShadows() {
    sun.castShadow = st.shadows;
    if (sun.shadow.mapSize.x !== st.shadowSize) {
      sun.shadow.mapSize.set(st.shadowSize, st.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } // three re-creates it at the new size next frame
    }
  }
  let fx = null;   // { mirror, farShadow, seaDetail } (index.html hands them over with attachFx once they exist)
  function applyFx() {
    matchPreset(); const low = st.preset === 'low', medium = st.preset === 'medium';   // (only those two: High, Ultra and the player's own mix are drawn as they always were)
    REACH_K.k = low ? 0.55 : medium ? 0.8 : 1; if (fx && fx.post) fx.post.light = low || medium;
    GROUND_DETAIL.setQuality(!st.reflections ? 0.5 : st.shadowSize <= 1024 ? 0.7 : 1); if (!fx) return; if (fx.mirror) fx.mirror.enabled = !!st.reflections; if (fx.farShadow) fx.farShadow.enabled = !!st.farShadows && st.shadows; if (fx.seaDetail) fx.seaDetail.enabled = !!st.reflections; }
  applyScale(); applyShadows();

  // ---------- DOM ----------
  const style = document.createElement('style'); style.textContent = UI_SCALE_CSS + scalePx(CSS, /^\.twg-(gear|fps)/); document.head.appendChild(style);   // the panel takes the shared size rule (ui-style.js); the gear button and the fps readout keep theirs
  const root = document.createElement('div'); root.className = 'twg';
  root.innerHTML = `
    <div class="twg-fps" id="twgFps"></div>
    <button class="twg-gear" id="twgGear" type="button" aria-label="Settings" aria-expanded="false" aria-controls="twgPanel">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3.2"/>
        <path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8"/>
      </svg>
    </button>
    <div class="twg-panel" id="twgPanel" role="group" aria-label="Settings">
      <h2>Graphics <small>F3 shows or hides the fps readout</small></h2>
      <div class="twg-stats">
        <div><b id="twgFpsNow">0</b><span>frames per second</span></div>
        <div><b id="twgFpsLow">0</b><span>1% low</span></div>
        <div><b id="twgFrameMs">0</b><span>ms per frame</span></div>
      </div>
      <div class="twg-row"><label for="twgPreset">Preset</label>
        <select id="twgPreset"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option><option value="custom">Custom</option></select></div>
      <div class="twg-row"><label for="twgScale">Resolution scale</label><span class="twg-val" id="twgScaleVal"></span>
        <input class="twg-full" id="twgScale" type="range" min="25" max="100" step="1">
        <div class="twg-stops twg-full" id="twgStops">${STOPS.map(([h, n]) => `<button type="button" data-h="${h}">${n}</button>`).join('')}<button type="button" data-h="0">Native</button></div>
        <div class="twg-note twg-full" id="twgSize"></div></div>
      <div class="twg-row"><label for="twgLimit">Frame limiter</label><input id="twgLimit" type="checkbox"></div>
      <div class="twg-row"><label for="twgCap">Frame limit</label><span class="twg-val" id="twgCapVal"></span>
        <input class="twg-full" id="twgCap" type="range" min="30" max="240" step="5">
        <div class="twg-note twg-full">Caps the frame rate to save battery and keep the fan quiet. A limit above your screen's refresh rate has no effect.</div></div>
      <div class="twg-row"><label for="twgShadows">Shadows</label><input id="twgShadows" type="checkbox"></div>
      <div class="twg-row"><label for="twgShadowQ">Shadow quality</label>
        <select id="twgShadowQ"><option value="1024">1024</option><option value="2048">2048</option><option value="4096">4096</option></select></div>
      <div class="twg-row"><label for="twgFarSh">Far shadows</label><input id="twgFarSh" type="checkbox">
        <div class="twg-note twg-full">Islands cast long soft shadows over the sea.</div></div>
      <div class="twg-row"><label for="twgRefl">Reflections</label><input id="twgRefl" type="checkbox">
        <div class="twg-note twg-full">Islands, boats and sails show in the water.</div></div>
      <div class="twg-row"><label for="twgAA">Antialiasing</label>
        <select id="twgAA"><option value="1">On</option><option value="0">Off</option></select>
        <div class="twg-note twg-full" id="twgAANote"></div></div>
      <div class="twg-row"><label for="twgShowFps">Show fps readout</label><input id="twgShowFps" type="checkbox"></div>
      <div class="twg-row"><label for="twgFull">Full screen <small>(F9)</small></label><button id="twgFull" type="button">Enter full screen</button>
        <div class="twg-note twg-full" id="twgFullNote"></div></div>
      <h3>Sound</h3>
      <div class="twg-row"><label for="twgVol">Volume</label><span class="twg-val" id="twgVolVal"></span>
        <input class="twg-full" id="twgVol" type="range" min="0" max="100" step="5"></div>
      <div class="twg-row"><label for="twgMusicOn">Music</label><input id="twgMusicOn" type="checkbox"></div>
      <div class="twg-row"><label for="twgMusicVol">Music volume</label><span class="twg-val" id="twgMusicVolVal"></span>
        <input class="twg-full" id="twgMusicVol" type="range" min="0" max="100" step="5"></div>
      <div class="twg-row"><label for="twgMute">Mute sound</label><input id="twgMute" type="checkbox">
        <div class="twg-note twg-full" id="twgSoundNote"></div></div>
    </div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector('#' + id);
  const el = { fps: $('twgFps'), gear: $('twgGear'), panel: $('twgPanel'), now: $('twgFpsNow'), low: $('twgFpsLow'), ms: $('twgFrameMs'), preset: $('twgPreset'),
    scale: $('twgScale'), scaleVal: $('twgScaleVal'), stops: $('twgStops'), limit: $('twgLimit'), cap: $('twgCap'), capVal: $('twgCapVal'), size: $('twgSize'), shadows: $('twgShadows'), shadowQ: $('twgShadowQ'), farSh: $('twgFarSh'), refl: $('twgRefl'), aa: $('twgAA'), aaNote: $('twgAANote'), showFps: $('twgShowFps'), vol: $('twgVol'), volVal: $('twgVolVal'), musicOn: $('twgMusicOn'), musicVol: $('twgMusicVol'), musicVolVal: $('twgMusicVolVal'), mute: $('twgMute'), soundNote: $('twgSoundNote') };

  // Keep game input and panel input apart. Only the panel's own events are stopped; key-up and pointer-up are left alone so
  // the game never misses a release (a stuck key or a stuck right-drag would be worse than a stray event).
  for (const node of [el.panel, el.gear]) {
    for (const t of ['keydown', 'pointerdown', 'mousedown', 'wheel', 'contextmenu', 'click', 'dblclick']) node.addEventListener(t, (e) => e.stopPropagation());
  }
  const release = (e) => { if (e.target && e.target.blur && e.target.tagName !== 'BUTTON') e.target.blur(); }; // hand the keyboard back to the game
  for (const c of [el.preset, el.limit, el.shadows, el.shadowQ, el.farSh, el.refl, el.aa, el.showFps, el.mute, el.musicOn]) c.addEventListener('change', release); // the slider keeps focus so arrow keys can fine-tune it
el.panel.addEventListener('keydown', (e) => { if (e.code === 'Escape' && document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  el.scale.addEventListener('pointerup', release); el.cap.addEventListener('pointerup', release); el.vol.addEventListener('pointerup', release);

  function sync() {
    el.preset.value = st.preset; el.scale.value = Math.round(st.scale * 100);
    const stop = STOPS.find(([h]) => h === st.res);
    el.scaleVal.textContent = stop ? stop[1] + ' (' + Math.round(st.scale * 100) + '%)' : st.scale >= 0.999 ? 'Native' : Math.round(st.scale * 100) + '%';
    for (const b of el.stops.children) {
      const h = Number(b.dataset.h);
      b.disabled = h > 0 && h > fullH() + 0.5;   // a stop taller than the screen would need more pixels than it has
      b.title = b.disabled ? `Your screen is ${Math.round(fullH())} pixels tall, so this needs a larger display` : '';
      b.setAttribute('aria-pressed', String(h ? h === st.res : (!st.res && st.scale >= 0.999)));
    }
    el.limit.checked = st.limit; el.cap.value = st.cap; el.cap.disabled = !st.limit; el.capVal.textContent = st.limit ? st.cap + ' fps' : 'Off';
    el.shadows.checked = st.shadows; el.shadowQ.value = String(st.shadowSize); el.shadowQ.disabled = !st.shadows;
    el.farSh.checked = st.farShadows && st.shadows; el.farSh.disabled = !st.shadows; el.refl.checked = st.reflections;
    el.aa.value = st.antialias ? '1' : '0'; el.showFps.checked = st.fps;
    el.fps.classList.toggle('on', st.fps);
    el.panel.classList.toggle('open', st.open); el.gear.setAttribute('aria-expanded', String(st.open));
    let actual = true; try { actual = renderer.getContext().getContextAttributes().antialias; } catch (e) { /* ignore */ }
    el.aaNote.textContent = actual === (st.antialias)
      ? 'Antialiasing is fixed when the page loads. Changing it needs a reload.'
      : 'Reload the page to apply this change. It is ' + (actual ? 'on' : 'off') + ' right now.';
    showSize(); syncSound();
  }
  function syncSound() {
    el.vol.value = Math.round(audio.volume * 100); el.volVal.textContent = Math.round(audio.volume * 100) + '%';
    el.mute.checked = audio.muted; el.vol.disabled = el.mute.disabled = audio.forced;
    el.soundNote.textContent = audio.forced ? 'Sound is off because the address has mute=1 in it. Remove that and reload to hear the game.' : (audio.muted ? 'Sound is muted.' : 'Volume and mute are kept for next time.');
  }
  function syncMusic() { el.musicOn.checked = music.enabled; el.musicVol.value = Math.round(music.volume * 100); el.musicVolVal.textContent = Math.round(music.volume * 100) + '%'; el.musicVol.disabled = !music.enabled || audio.muted; el.musicOn.disabled = audio.forced; }
  music.subscribe(syncMusic); audio.subscribe(syncMusic); syncMusic();
  el.musicOn.addEventListener('change', () => music.setEnabled(el.musicOn.checked));
  el.musicVol.addEventListener('input', () => music.setVolume(Number(el.musicVol.value) / 100));
  audio.subscribe(syncSound);
  function showSize() {
    const c = renderer.domElement;
    el.size.textContent = `Rendering at ${c.width} × ${c.height} pixels`;
  }
  function matchPreset() { st.preset = Object.keys(PRESETS).find((k) => { const p = PRESETS[k]; return (Math.abs(p.scale - st.scale) < 0.001 || Math.abs(scaleOf(p, fullH()) - st.scale) < 0.001) && p.shadows === st.shadows && p.shadowSize === st.shadowSize && p.reflections === st.reflections && p.farShadows === st.farShadows; }) || 'custom'; }
  function commit() { delete st.auto; keep(); }   // a choice made by the player
  function keep() { matchPreset(); save(st); sync(); }
  function take(p) { const { minH, ...o } = p; Object.assign(st, o, { scale: scaleOf(p, fullH()), res: null }); if (minH) st.fit = Object.keys(PRESETS).find((k) => PRESETS[k] === p); else delete st.fit; applyScale(); applyShadows(); applyFx(); }

  el.gear.addEventListener('click', () => { st.open = !st.open; save(st); sync(); });
  el.preset.addEventListener('change', () => {
    const p = PRESETS[el.preset.value]; if (!p) { sync(); return; }
    take(p); commit();
  });
  el.scale.addEventListener('input', () => {
    const v = Number(el.scale.value) / 100;
    // the slider snaps to a stop within two points of it, so 720p, 1080p, 1440p and 4K are easy to land on
    const near = STOPS.find(([h]) => h <= fullH() + 0.5 && Math.abs(stopScale(h) - v) <= 0.0201);
    delete st.fit; st.res = near ? near[0] : null; st.scale = near ? stopScale(near[0]) : v;
    applyScale(); commit();
  });
  el.stops.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const h = Number(b.dataset.h); delete st.fit; st.res = h || null; if (!h) st.scale = 1;
    applyScale(); commit();
  });
  el.limit.addEventListener('change', () => { st.limit = el.limit.checked; commit(); });
  el.cap.addEventListener('input', () => { st.cap = Number(el.cap.value); commit(); });
  el.shadows.addEventListener('change', () => { st.shadows = el.shadows.checked; applyShadows(); applyFx(); commit(); });
  el.farSh.addEventListener('change', () => { st.farShadows = el.farSh.checked; applyFx(); commit(); });
  el.refl.addEventListener('change', () => { st.reflections = el.refl.checked; applyFx(); commit(); });
  el.shadowQ.addEventListener('change', () => { st.shadowSize = Number(el.shadowQ.value); applyShadows(); applyFx(); commit(); });
  el.aa.addEventListener('change', () => { st.antialias = el.aa.value === '1'; commit(); });
  el.showFps.addEventListener('change', () => { st.fps = el.showFps.checked; keep(); });
  el.vol.addEventListener('input', () => audio.setVolume(Number(el.vol.value) / 100));
  el.mute.addEventListener('change', () => audio.setMuted(el.mute.checked));
  // Full screen: the button here, or F9 anywhere. An accidental Esc should not drop the game out of it.
  // Desktop app: the window's own full screen (desktop/main.js), which Esc never leaves. Browser: the Fullscreen API, and
  // then the Keyboard Lock API takes Esc, so Chrome and Edge leave full screen only on a held Esc and a short press reaches
  // the game. Other browsers (Firefox, Safari) have no keyboard lock: there Esc still leaves full screen, as it always has.
  const deskFs = (typeof window !== 'undefined' && window.tidewrightDesktop && window.tidewrightDesktop.fullscreen) || null;
  let deskFull = false;
  const fsOk = !!deskFs || !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  const fsBtn = $('twgFull');
  const isFull = () => (deskFs ? deskFull : !!document.fullscreenElement);
  function fsSync() { fsBtn.textContent = isFull() ? 'Leave full screen' : 'Enter full screen'; }
  function lockEsc() {   // only takes effect while the page is full screen; the browser drops the lock when it leaves
    const kb = navigator.keyboard;
    if (!kb || typeof kb.lock !== 'function') return;
    try { const p = kb.lock(['Escape']); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) { /* not allowed here */ }
  }
  async function toggleFullscreen() {
    if (!fsOk) { $('twgFullNote').textContent = 'This browser does not allow full screen here.'; return false; }
    try {
      if (deskFs) { deskFull = !!(await deskFs.toggle()); fsSync(); }
      else if (document.fullscreenElement) await document.exitFullscreen();
      else { await document.documentElement.requestFullscreen(); lockEsc(); }
      $('twgFullNote').textContent = '';
    }
    catch (err) { $('twgFullNote').textContent = 'The browser refused full screen: ' + (err && err.message ? err.message : 'no reason given') + '.'; return false; }
    return true;
  }
  if (!fsOk) { fsBtn.disabled = true; $('twgFullNote').textContent = 'This browser does not allow full screen here.'; }
  if (deskFs) {
    deskFs.onChange((on) => { deskFull = on; fsSync(); });
    deskFs.state().then((on) => { deskFull = !!on; fsSync(); }, () => {});
  }
  fsBtn.addEventListener('click', () => { toggleFullscreen(); });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && navigator.keyboard && typeof navigator.keyboard.unlock === 'function') navigator.keyboard.unlock();
    fsSync();
  });
  fsSync();
  window.addEventListener('keydown', (e) => {
    if (isAction(e, 'fullscreen') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); toggleFullscreen(); }
  }, true);
  window.addEventListener('keydown', (e) => {
    if (isAction(e, 'fps') && !e.repeat) { e.preventDefault(); st.fps = !st.fps; keep(); }
  }, true); // capture phase so F3 works even while a panel control has focus
  window.addEventListener('resize', () => { applyScale(); showSize(); }); // setSize in the game's own handler keeps our pixel ratio

  matchPreset(); sync();

  // ---------- frame statistics (real time between update calls, so the game's dt clamp does not hide slow frames) ----------
  const N = 240, ring = new Float32Array(N); let rn = 0, rc = 0, ema = 1 / 60, lastT = performance.now(), textT = 0, lastEma = 0, lastLow = 0;
  const sorted = new Float32Array(N);
  function update() {
    const now = performance.now(), ft = Math.min((now - lastT) / 1000, 1); lastT = now;
    if (ft <= 0) return;
    ema += (ft - ema) * Math.min(1, ft / 0.5); // roughly a half-second smoothing window
    ring[rn] = ft; rn = (rn + 1) % N; rc = Math.min(rc + 1, N);
    textT -= ft; if (textT > 0) return; textT = 0.25;
    lastEma = 1 / ema;
    const a = sorted.subarray(0, rc); a.set(ring.subarray(0, rc)); a.sort();
    const p99 = a[Math.min(rc - 1, Math.floor(rc * 0.99))]; lastLow = 1 / Math.max(p99, 1e-4);
    const fps = Math.round(lastEma), low = Math.round(lastLow);
    if (st.fps) el.fps.innerHTML = `<b>${fps}</b> fps · 1% low <b>${low}</b>`;
    if (st.open) { el.now.textContent = fps; el.low.textContent = low; el.ms.textContent = (ema * 1000).toFixed(1); showSize(); }
  }
  // ---------- frame limiter: index.html asks skipFrame(now) at the top of each animation frame ----------
  let due = 0;
  function skipFrame(now) {
    if (!st.limit || window.__tw?.freeze) { due = now; return false; }
    const gap = 1000 / st.cap;
    if (now < due - 1) return true;          // 1 ms of slack: frame times jitter around the display's refresh
    due = now - due > gap ? now + gap : due + gap;   // keep an even beat; after a long stall start again from now
    return false;
  }
  /** Set one of the presets from code (bench.js), only while the player has not chosen one: applied and saved, still open to a later step down. */
  function setPreset(name) {
    const p = PRESETS[name]; if (!p || !st.auto) return false;
    take(p); st.auto = 'set'; keep(); return true;
  }
  return { setPreset, firstLaunch, get auto() { return st.auto || null; }, toggleFullscreen, update, skipFrame, get isOpen() { return st.open; }, setOpen(v) { st.open = !!v; save(st); sync(); }, get settings() { return { ...st }; }, get fps() { return lastEma; }, get fpsLow() { return lastLow; }, apply: () => { applyScale(); applyShadows(); applyFx(); sync(); },
    /** index.html: the water's mirrored pass and the far shadow layer, so the two switches can reach them. */
    attachFx(o) { fx = o; applyFx(); },
    /** Set the two switches from code (tests): setFx({ reflections, farShadows }). Not saved. */
    setFx(o) { if (typeof o.reflections === 'boolean') st.reflections = o.reflections; if (typeof o.farShadows === 'boolean') st.farShadows = o.farShadows; applyFx(); matchPreset(); sync(); } };
}
