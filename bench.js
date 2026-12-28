// Tidewright first-launch benchmark: the game draws for a few seconds behind a card, then the graphics preset is chosen from
// the frame times (rules in bench-rules.js; the preset table is in settings.js). Runs only when no graphics choice is saved.
// Usage (index.html): const bench = createBench({ settings, state, renderer, busy }); call bench.sample(now) at the top of each animation frame.
// After the start is picked it goes on watching, only for a player who has still not chosen a setting (settings.auto): play that stays slow
// steps down once in a while (createStepDown in bench-rules.js). A saved or picked setting is never touched.
// rendererOr(make): the renderer, or the plain card for a browser that cannot draw the game at all.
import { BENCH, pickStart, shouldBench, cardKind, startCap, createStepDown } from './bench-rules.js';

const CSS = `
.tw-bench { position: fixed; inset: 0; z-index: 190; display: grid; place-items: center; background: #082433; color: #eaf7ff; transition: opacity .5s;
  font: 16px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.tw-bench .box p.say { color: #eaf7ff; font-size: 15px; line-height: 1.5; } .tw-bench button { margin-top: 16px; padding: 7px 16px; font-size: 15px; }
.tw-bench.off { opacity: 0; pointer-events: none; }
.tw-bench .box { width: min(360px, 70vw); text-align: center; }
.tw-bench h1 { margin: 0 0 14px; font-size: 22px; font-weight: 600; letter-spacing: .02em; }
.tw-bench .bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.14); overflow: hidden; }
.tw-bench .bar i { display: block; height: 100%; width: 0; background: #ffd27a; border-radius: 3px; }
.tw-bench p { margin: 10px 0 0; color: #a9cbe0; font-size: 14px; }
@media (prefers-reduced-motion: reduce) { .tw-bench { transition: none; } }
`;
const NAMES = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
const TOLD = 'tidewright.no-card-told';   // the notice about hardware acceleration has been read (forgotten once a graphics card draws the game again)

const card = (html) => {
  if (!document.getElementById('tw-bench-css')) { const st = document.createElement('style'); st.id = 'tw-bench-css'; st.textContent = CSS; document.head.appendChild(st); }
  const root = document.createElement('div'); root.className = 'tw-bench'; root.setAttribute('role', 'status');
  root.innerHTML = `<div class="box"><h1>Tidewright</h1>${html}</div>`; document.body.appendChild(root); return root;
};
const HARDWARE = 'Turn on hardware acceleration in the browser\u2019s settings, then open the game again.';

/** The renderer `make` gives, or a plain card on the page when this browser has no WebGL2 and cannot draw the game at all (then it throws: nothing after it can run). */
export function rendererOr(make) {
  let r = null; try { r = make(); } catch (e) { /* no WebGL of any kind */ }
  if (r && r.capabilities.isWebGL2) return r;
  card(`<p class="say">This browser cannot draw the game. ${HARDWARE} If that does not help, try a newer browser.</p>`);
  document.getElementById('boot')?.remove();   // (index.html's loading card: the start ends here, so it would stay underneath and be read out as still loading)
  throw new Error('This browser has no WebGL2.');
}

/** The name of what draws the page. Firefox gives it outright, the others through an extension (which Firefox warns about, so it is asked last). */
export function cardName(renderer) {
  try {
    const gl = renderer.getContext(), a = String(gl.getParameter(gl.RENDERER) || '');
    if (a && !/^webkit webgl$/i.test(a)) return a;
    const x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL) || '') : a;
  } catch (e) { return ''; }
}

export function createBench({ settings, state = null, renderer = null, busy = () => false, seconds = BENCH.seconds, skip = BENCH.skip, onDone = null } = {}) {
  const robot = typeof navigator !== 'undefined' && navigator.webdriver, asked = new URLSearchParams(location.search).get('bench');
  const on = shouldBench({ saved: !settings.firstLaunch, webdriver: robot, search: location.search });
  const kind = renderer && asked !== '1' ? cardKind(cardName(renderer)) : 'card';   // (?bench=1: measure whatever draws it)
  const cap = startCap(kind, renderer ? renderer.domElement.width * renderer.domElement.height : 0);
  const api = { on, done: !on, choice: null, frames: [], kind, cap, steps: [], sample };
  const watching = asked === '1' || (asked !== '0' && !robot), step = createStepDown();
  let last = 0, seen = 0, t = 0, warm = 0, long = 0, root = null, fill = null;
  if (on && kind !== 'software') { root = card('<div class="bar"><i></i></div><p>Checking your graphics</p>'); fill = root.querySelector('i'); }
  let told = false; try { if (kind !== 'software') localStorage.removeItem(TOLD); else told = !!localStorage.getItem(TOLD); } catch (e) { /* storage blocked */ }
  if (kind === 'software' && watching && !told) {   // no graphics card in use: say once, and let them play
    const c = card(`<p class="say">This browser is not using your graphics card, so the game will be very slow. ${HARDWARE}</p><button type="button">Play anyway</button>`);
    c.style.zIndex = 201;   // over the loading card (prewarm.js, 200): without a graphics card that one takes a minute or more, and this says why
    for (const e of ['keydown', 'pointerdown', 'mousedown', 'click']) c.addEventListener(e, (ev) => ev.stopPropagation());
    const b = c.querySelector('button'); b.addEventListener('click', () => { c.remove(); try { localStorage.setItem(TOLD, '1'); } catch (e) { /* storage blocked */ } }); b.focus();
  }
  function set(choice) {
    let ok = false; try { ok = settings.setPreset(choice); } catch (e) { console.warn('The graphics preset could not be set: ' + e.message); }
    if (ok && state && state.emit) state.emit('message', `Graphics set to ${NAMES[choice]} for this computer. You can change it with the gear button.`);
    return ok;
  }
  /** Called once per animation frame with the frame's timestamp (ms). */
  function sample(now) {
    const dt = last ? now - last : 0; last = now;
    if (api.done) {
      if (!watching || !settings.auto || dt <= 0) return;
      const next = step.sample(dt, !document.hidden && !(state && state.paused) && !busy(), settings.settings.preset);
      if (next && set(next)) api.steps.push(next);
      return;
    }
    if (kind === 'software') { finish(); return; }
    if (dt <= 0) return;
    if (dt > 2500 && ++long < 10) return;   // (a set of shaders on its first use, or the tab was away: no measure of the card)
    if (++seen <= skip && (warm += dt) < 5000) return;   // the first frames pay for shaders and uploads
    api.frames.push(dt); t += dt;
    fill.style.width = Math.min(100, Math.round(100 * t / (seconds * 1000))) + '%';
    if (t >= seconds * 1000 && (api.frames.length >= BENCH.minFrames || t >= 3 * seconds * 1000)) finish();
  }
  function finish() {
    api.done = true;
    const choice = pickStart(api.frames, cap);
    api.choice = choice;
    if (choice) set(choice);   // none: too few good frames (a hidden tab), so the default stays and the next launch tries again
    if (root) { root.classList.add('off'); setTimeout(() => root.remove(), 700); }
    if (onDone) onDone(api);
  }
  return api;
}
