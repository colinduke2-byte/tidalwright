// Tidewright first-launch benchmark: the game draws for a few seconds behind a card, then the graphics preset is chosen from
// the frame times (rules in bench-rules.js; the preset table is in settings.js). Runs only when no graphics choice is saved.
// Usage (index.html): const bench = createBench({ settings, state }); call bench.sample(now) at the top of each animation frame.
import { BENCH, pickPreset, shouldBench } from './bench-rules.js';

const CSS = `
.tw-bench { position: fixed; inset: 0; z-index: 190; display: grid; place-items: center; background: #082433; color: #eaf7ff; transition: opacity .5s;
  font: 16px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.tw-bench.off { opacity: 0; pointer-events: none; }
.tw-bench .box { width: min(360px, 70vw); text-align: center; }
.tw-bench h1 { margin: 0 0 14px; font-size: 22px; font-weight: 600; letter-spacing: .02em; }
.tw-bench .bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.14); overflow: hidden; }
.tw-bench .bar i { display: block; height: 100%; width: 0; background: #ffd27a; border-radius: 3px; }
.tw-bench p { margin: 10px 0 0; color: #a9cbe0; font-size: 14px; }
@media (prefers-reduced-motion: reduce) { .tw-bench { transition: none; } }
`;
const NAMES = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };

export function createBench({ settings, state = null, seconds = BENCH.seconds, skip = BENCH.skip, onDone = null } = {}) {
  const on = shouldBench({ saved: !settings.firstLaunch, webdriver: typeof navigator !== 'undefined' && navigator.webdriver, search: location.search });
  const api = { on, done: !on, choice: null, frames: [], sample };
  if (!on) return api;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const root = document.createElement('div'); root.className = 'tw-bench'; root.setAttribute('role', 'status');
  root.innerHTML = '<div class="box"><h1>Tidewright</h1><div class="bar"><i></i></div><p>Checking your graphics</p></div>';
  document.body.appendChild(root);
  const fill = root.querySelector('i');
  let last = 0, seen = 0, t = 0;
  /** Called once per animation frame with the frame's timestamp (ms). */
  function sample(now) {
    if (api.done) return;
    const dt = last ? now - last : 0; last = now;
    if (dt <= 0) return;
    if (++seen <= skip) return;   // the first frames pay for shaders and uploads
    api.frames.push(dt); t += dt;
    fill.style.width = Math.min(100, Math.round(100 * t / (seconds * 1000))) + '%';
    if (t >= seconds * 1000) finish();
  }
  function finish() {
    api.done = true;
    const choice = pickPreset(api.frames);
    api.choice = choice;
    if (choice) {
      try { settings.setPreset(choice); } catch (e) { console.warn('Graphics benchmark could not set the preset: ' + e.message); }
      if (state && state.emit) state.emit('message', `Graphics set to ${NAMES[choice]} for this computer. You can change it with the gear button.`);
    }   // too few good frames (a hidden tab): keep the default and try again next launch
    root.classList.add('off'); setTimeout(() => root.remove(), 700);
    if (onDone) onDone(api);
  }
  return api;
}
