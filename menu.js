// Tidewright menus: title screen, pause menu, controls card, settings hand-off, save toasts.
// Usage: const menu = createMenu({ state, settings, renderer, canOpen: () => bool });  call menu.update(dt) once per frame.
//   menu.onNewGame / menu.onContinue / menu.onQuit  callbacks the lead wires (called after state.newGame() / state.load()).
//   menu.isOpen   true while any menu or the title screen is showing (getter, not a function).
//   menu.onTitle  true while the title screen (or a card opened from it) is showing: orbit the camera, hide the HUD, etc.
// The menu pauses the game with its own hold (pause.js: 'menu'), so state.paused is true while it shows. Create it BEFORE the game's own key listeners if those are on window in the capture phase.
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { SAVE_KEY } from './state.js';
import { saveStore } from './save-store.js';
import { listBackups, restoreEntry, dateText } from './backup-restore.js';   // Restore a backup (title screen)
import { saveFile, giveFile, warmDownloads, readSaveFile } from './save-file.js';   // Move a saved game (title screen): to a file, from a file
import { MODES, MODE_ORDER, newGameMode, saveKeyFor } from './modes.js';   // Normal, Survival, Wayfinder and Creative, chosen on the title screen (modes.js)
import { ACTIONS, codeLabel, keyLabel, onBindingsChange, isAction } from './controls-settings.js';   // the player's keys (Settings, Keys)
export { keyFor, keyLabel, isAction, held } from './controls-settings.js';
// The desktop app (desktop/preload.js) hands the page window.tidewrightDesktop; on the web link it is missing.
const DESKTOP = (typeof window !== 'undefined' && window.tidewrightDesktop && typeof window.tidewrightDesktop.quit === 'function') ? window.tidewrightDesktop : null;

const CSS = `
.twm, .twm * { box-sizing: border-box; }
.twm { --u: clamp(14px, calc(0.35vw + 0.35vh + 9px), 36px); position: fixed; inset: 0; z-index: 50; display: none; color: #eaf7ff;
  font: 400 var(--u)/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-tap-highlight-color: transparent; }
.twm.on { display: block; animation: twmIn .22s ease-out; }
@keyframes twmIn { from { opacity: 0; } to { opacity: 1; } }
.twm-bg { position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(ellipse at 50% 42%, rgba(6,26,40,0.18), rgba(3,14,22,0.74) 100%), linear-gradient(to bottom, rgba(8,30,46,0.10), rgba(8,30,46,0.5)); }
.twm[data-view="pause"] .twm-bg, .twm[data-view="controls"][data-base="pause"] .twm-bg, .twm[data-view="confirm-quit"] .twm-bg { background: rgba(4,16,26,0.62); }
.twm[data-view="controls"] .twm-bg { background: rgba(4,16,26,0.55); }
.twm[data-view="settings"] .twm-bg { background: none; }
.twm-scroll { position: absolute; inset: 0; overflow: auto; display: flex; overscroll-behavior: contain;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
.twm-col { margin: auto; width: min(24em, 100%); display: flex; flex-direction: column; gap: 1em; }
.twm[data-view="controls"] .twm-col { width: min(52em, 100%); }
.twm[data-view="settings"] .twm-col { width: min(21em, 100%); margin: 0 auto auto 0; }
.twm[data-view="settings"] h1 { font-size: 1.35em; white-space: nowrap; }
/* title and pause: the one thing to do next at full width, the rest as short buttons in columns; what a button does shows on one line under
   them while it is pointed at or has the focus (a touch screen has neither, so there it stays inside the button) */
.twm:is([data-view="title"], [data-view="pause"]) .twm-col { width: min(33em, 100%); }
.twm:is([data-view="title"], [data-view="pause"]) .twm-brand p { text-wrap: balance; }
.twm-rest { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .4em; }
.twm-rest .twm-btn { min-height: max(38px, 2.45em); font-size: 1em; background: rgba(255,255,255,0.055); }
.twm-rest .twm-btn:hover { background: rgba(255,255,255,0.15); }
.twm-rest > .twm-btn:last-child:nth-child(odd) { grid-column: 1 / -1; }
/* (below the panel, not in it: inside, its empty line was a blank strip along the bottom. On the title it shares the hint's line.) */
.twm-desc { margin: 0; min-height: 1.45em; padding: .1em .5em .2em; color: #c4dcec; font-size: .88em; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 1px 10px rgba(0,0,0,0.8); }
.twm-under { display: grid; grid-template-columns: minmax(0, 1fr); }
.twm-under > * { grid-area: 1 / 1; }
.twm-under .twm-desc:not(:empty) + .twm-menu-hint { visibility: hidden; }
@media (hover: hover) { .twm-rest .twm-btn small { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } .twm-rest .twm-btn { position: relative; } }   /* (still part of the button's name for a screen reader) */
@media (hover: none) { .twm-desc { display: none; } }
@media (max-width: 460px) { .twm-rest .twm-btn { padding: .35em .5em; } .twm-desc { white-space: normal; } }
@media (max-height: 560px) and (min-width: 700px) { .twm:is([data-view="title"], [data-view="pause"]) .twm-col { width: min(46em, 100%); } .twm-rest { grid-template-columns: repeat(3, minmax(0, 1fr)); } .twm-rest > .twm-btn:last-child:nth-child(odd) { grid-column: auto; } }
.twm-brand { text-align: center; }
.twm h1 { margin: 0; font-weight: 300; font-size: 3.3em; line-height: 1.1; letter-spacing: 0.07em; text-shadow: 0 2px 28px rgba(0,0,0,0.5); }
.twm[data-view="pause"] h1, .twm[data-view="move"] h1, .twm[data-view^="confirm"] h1 { font-size: 2em; letter-spacing: 0.03em; }
.twm-brand p { margin: .5em 0 0; color: #eaf7ff; opacity: .92; text-shadow: 0 1px 12px rgba(0,0,0,0.6); }
.twm-wave { height: 1.7em; margin: 0 auto .4em; width: min(100%, 17em); overflow: hidden;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 22%, #000 78%, transparent); mask-image: linear-gradient(90deg, transparent, #000 22%, #000 78%, transparent); }
.twm-wave svg { display: block; width: 100%; height: 100%; }
.twm-wave g { animation: twmDrift 11s linear infinite; }
.twm-wave g + g { animation-duration: 17s; animation-direction: reverse; }
@keyframes twmDrift { to { transform: translateX(-480px); } }
.twm-menu-panel { background: rgba(8,30,46,0.72); backdrop-filter: blur(4px); border-radius: 10px; padding: .55em; display: grid; gap: .4em; }
.twm-btn { appearance: none; border: 0; border-radius: 8px; min-height: max(40px, 2.7em); padding: .35em 1em; width: 100%; cursor: pointer;
  background: rgba(255,255,255,0.08); color: #eaf7ff; font: inherit; font-size: 1.05em; text-align: center; display: flex; flex-direction: column; justify-content: center; align-items: center; transition: background .12s; }
.twm-btn:hover { background: rgba(255,255,255,0.17); }
.twm-btn:active { background: rgba(255,255,255,0.24); }
.twm-btn small { font-size: .78em; font-weight: 400; opacity: .8; font-variant-numeric: tabular-nums; }
.twm-btn.primary { background: #ffd27a; color: #10293a; font-weight: 600; }
.twm-btn.primary:hover { background: #ffdd96; }
.twm[data-view="pause"] .twm-menu-panel > .twm-btn.primary { position: sticky; top: max(16px, env(safe-area-inset-top)); z-index: 2; box-shadow: 0 2px 10px rgba(0,0,0,.35); }   /* Resume stays in view when the list of buttons is taller than the screen */
.twm-btn.danger { color: #ffc9bd; box-shadow: inset 0 0 0 1px rgba(255,160,140,0.45); }
.twm-btn.slim { width: auto; flex: none; min-width: 6em; }
.twm-btn:focus-visible, .twm.kb .twm-btn:focus { outline: 3px solid #ffd27a; outline-offset: 2px; }
.twm-btn.primary:focus-visible, .twm.kb .twm-btn.primary:focus { outline-color: #fff; }
.twm-menu-note { margin: 0; padding: .1em .5em .3em; color: #a9cbe0; font-size: .85em; text-align: center; }
.twm-msg { margin: 0; padding: .55em .8em; border-radius: 8px; background: rgba(255,170,150,0.14); color: #ffd3c8; font-size: .92em; }
.twm-msg:empty { display: none; }
.twm-msg.note { background: rgba(255,255,255,0.08); color: #eaf7ff; }
.twm-menu-hint { margin: 0; text-align: center; color: #eaf7ff; opacity: .78; font-size: .85em; text-shadow: 0 1px 10px rgba(0,0,0,0.7); }
.twm-text { margin: 0; padding: .2em .6em .4em; text-align: center; color: #eaf7ff; }
.twm-bar { display: flex; align-items: center; gap: 1em; justify-content: space-between; flex-wrap: wrap; background: rgba(8,30,46,0.72); backdrop-filter: blur(4px); border-radius: 10px; padding: .6em .7em .6em 1em; }
.twm[data-view="controls"] .twm-bar { position: sticky; top: 0; z-index: 2; background: rgba(8,30,46,0.94); }   /* Back stays in view while the card scrolls */
.twm-bar h1 { font-size: 1.5em; letter-spacing: 0.02em; text-shadow: none; font-weight: 500; }
.twm-bar p { margin: .15em 0 0; color: #a9cbe0; font-size: .88em; }
.twm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 19em), 1fr)); gap: .7em; }
.twm-sec { background: rgba(8,30,46,0.72); backdrop-filter: blur(4px); border-radius: 10px; padding: .8em 1em 1em; }
.twm-sec h2 { margin: 0 0 .5em; font-size: 1em; font-weight: 600; color: #ffd27a; }
.twm-sec div { display: grid; grid-template-columns: 8.2em 1fr; gap: .6em; padding: .28em 0; border-top: 1px solid rgba(255,255,255,0.08); align-items: baseline; }
.twm-sec div:first-of-type { border-top: 0; }
.twm-sec dt { margin: 0; white-space: normal; }
.twm-sec dd { margin: 0; color: #cfe6f3; font-size: .93em; }
.twm kbd { display: inline-block; background: rgba(255,255,255,0.13); border-radius: 4px; border-bottom: 2px solid rgba(255,255,255,0.18); padding: 0 .45em; margin: 0 .12em .12em 0; font: inherit; font-size: .9em; color: #eaf7ff; white-space: nowrap; }
/* The toast sits right-aligned under the right-hand readout column (toast() puts it there: the column grows with the fitted boat's panels),
   in the margin beside the journal and the other pages, so "Saving..." covers neither the depth, the coins nor the journal tabs. This is the fallback. */
.twm-toast { position: fixed; top: calc(max(16px, env(safe-area-inset-top)) + 160px); right: max(16px, env(safe-area-inset-right)); z-index: 80; max-width: min(26em, calc(100vw - 32px));
  padding: .5em .9em; border-radius: 10px; background: rgba(8,30,46,0.82); color: #eaf7ff; pointer-events: none; opacity: 0; transform: translateY(-6px); transition: opacity .18s, transform .18s;
  font: 400 clamp(13px, calc(0.2vw + 0.2vh + 10.5px), 22px)/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.twm-toast.on { opacity: 1; transform: none; }
.twm-toast.save::before { content: ""; display: inline-block; width: .6em; height: .6em; margin-right: .55em; border-radius: 50%; background: #ffd27a; vertical-align: .05em; }
.twm-toast.done::before { background: #8fe3b0; }
.twm-toast.bad { background: rgba(70,22,16,0.9); color: #ffd3c8; }
.twm-pause { position: fixed; top: max(16px, env(safe-area-inset-top)); right: max(16px, env(safe-area-inset-right)); z-index: 49; width: 44px; height: 44px; border: 0; border-radius: 10px; padding: 0;
  background: rgba(8,30,46,0.72); color: #eaf7ff; display: none; place-items: center; cursor: pointer; }
.twm-pause svg { width: 20px; height: 20px; }
.twm-pause:focus-visible { outline: 2px solid #ffd27a; outline-offset: 2px; }
@media (pointer: coarse) { .twm-menu-hint { display: none; } .twm-pause.show { display: grid; } }
@media (max-height: 520px) { .twm-rest .twm-btn small { display: none; } .twm h1 { font-size: 1.9em; } .twm-wave { height: 1.2em; margin-bottom: 0; } .twm-col { gap: .6em; } .twm-brand p { display: none; } }
@media (max-width: 460px) { .twm-sec div { grid-template-columns: 1fr; gap: .1em; } }
@media (prefers-reduced-motion: reduce) { .twm.on { animation: none; } .twm-wave g { animation: none; } .twm-toast { transition: none; } }
`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const kbd = (...k) => k.map((x) => `<kbd>${esc(x)}</kbd>`).join('');

function wavePath(amp, period, phase, y) {
  let d = '';
  for (let x = 0; x <= 960; x += 8) d += (x ? 'L' : 'M') + x + ',' + (y + amp * Math.sin((x / period) * Math.PI * 2 + phase)).toFixed(2);
  return d;
}
const WAVE = `<div class="twm-wave" aria-hidden="true"><svg viewBox="0 0 480 28" preserveAspectRatio="none" fill="none" stroke-linecap="round">
  <g><path d="${wavePath(5, 120, 0, 12)}" stroke="#a9cbe0" stroke-width="1.6" opacity=".9"/></g>
  <g><path d="${wavePath(4, 160, 1.7, 18)}" stroke="#ffd27a" stroke-width="1.2" opacity=".65"/></g></svg></div>`;

export const CONTROLS = [   // (exported: firsthour.js builds its prompts from it)
  ['Sailing', [[kbd('A', 'D'), 'Steer'], [kbd('W', 'S'), 'Trim the sails'], [kbd('Space'), 'Switch to the underwater view'],
    [kbd('X'), 'Drop or raise the anchor'], [kbd('R'), 'Reef the sails in strong wind'],
    [kbd('O'), 'Oars out or in: row with W and S when the wind is no use'], [kbd('G'), 'Choose the next group of sails to trim (boats with more than one mast)'],
    [kbd('V'), 'Wind vane steering on or off, once it is fitted. A second press holds a compass course if the vane has the course keeper. Steer to take over'],
    [kbd('B'), 'Fire a signal flare, once you carry them'], [kbd('Z'), 'Sleep aboard after 18:00, anchored or tied up, once the boat has a bunk'],
    [kbd('Q'), 'Hold to work the bilge pump when she is taking water'], [kbd('Shift', 'Q'), 'Mend a knock with a repair kit'],
    [kbd('K'), 'Under a night sky: draw the constellations from your star charts, and read a star\'s height and bearing in the ring (sextant)'],
    [kbd('U'), 'On a night voyage: take a fix from the stars. In Wayfinder mode, at sea: read the sun, the stars, the swell, the birds and the land'], [kbd('N'), 'On a night voyage: press twice to give up'],
    [kbd('E'), 'Let go of the helm and stand up on deck; she sails on as you left her']]],
  ['Fishing', [[kbd('2'), 'Take the rod in hand'], [kbd('Left mouse'), 'Hold to cast, let go to throw. Over about 2.5 knots, click to let a line out astern and troll'],
    [kbd('T'), 'Tap for the next bait or lure you own. Hold to open the tackle box'],
    [kbd('Left mouse'), 'Float bait: click when the float goes under. Bottom bait: click when the rod tip pulls down. Lures: hold to reel, tap to twitch'],
    [kbd('Left mouse'), 'In the fight, hold to reel and let go when the fish runs or jumps. Keep the line in the green'], [kbd('Mouse wheel'), 'In the fight, set the reel\'s drag: up is tighter, down is looser'],
    [kbd('F'), 'Gaff a big fish alongside the boat, or take the leader and measure a fish you must let go'], [kbd('Y'), 'Let a fish go at the boat'],
    [kbd('Esc'), 'Reel in a line that is out, or let the fish go'],
    ['Cast net', 'Buy it in the market\'s Tackle tab, then pick it with T. Hold to wind up, let go to throw it over a school in the shallows'],
    ['Dip net', 'Buy it in the Tackle tab and pick it with T. Use it after dark. Click to light the lamp, then click to dip when something swims into the light'],
    ['Hand net', 'Buy it in the Tackle tab and pick it with T. Aim at a small fish over shallow reef and click to sweep'],
    [kbd('E'), 'Ashore with the rod in hand, at the water\'s edge on the flats: take up the fly rod (kit from the Gullhaven chandlery). Hold to false cast, let go on the forward stroke, click to strip. E ties on the next fly. 1 or 2 puts it away'],
    [kbd('E'), 'On a spot where the prompt says so: dig for bait']]],
  ['Diving', [[kbd('W', 'A', 'S', 'D'), 'Swim'], [kbd('Shift'), 'Swim faster (it scares fish underwater)'], [kbd('C'), 'Dive, and keep going down'],
    [kbd('Space'), 'Swim up while diving'], [kbd('1'), 'Spear: hold the left mouse button to aim, release to throw'], [kbd('G'), 'With the spear in hand under water: scratch the bottom to draw curious fish closer'],
    [kbd('L'), 'Dive light on or off, once you own one'], [kbd('E'), 'Climb back into the boat, or pick up what is nearby']]],
  ['Ashore', [[kbd('W', 'A', 'S', 'D'), 'Walk'], [kbd('Shift'), 'Run'], [kbd('Space'), 'Jump'],
    [kbd('E'), 'Use what is nearby: board the boat, open the market, talk to someone, read the job board, pick up a find, shake a palm'],
    [kbd('Left mouse'), 'Use your tool'],
    [kbd('E'), 'On the beach from 17:00: gather two pieces of driftwood, then light a campfire. At the fire: cook a fish, hear a story or sleep'],
    [kbd('E'), 'Rescue: beside a boat in trouble (a red flag by day, smoke or flares), take the crew aboard or do what the prompt says']]],
  ['Home on the Key', [[kbd('E'), 'At the marker post above the dock: claim Driftwood Key, then open the building plan'],
    [kbd('E'), 'At a plot: build or upgrade. Gather driftwood, stone and thatch from the heaps; Gullhaven sells the rest'],
    [kbd('E'), 'At the garden: pick what is ripe. At the care pen and the aquarium: look in, hand over a rescued animal or put in a live fish'],
    [kbd('E'), 'Beside the ship\'s pet: pet it or feed it. Buy one at the market, in its own tab'],
    [kbd('E'), 'At the sea chest by the hut: change your sailor\'s look. Gullhaven has clothes stalls too'],
    [kbd('J'), 'The journal has pages for photos, the rescue log and the people on the Key']]],
  ['Boats and crew', [[kbd('E'), 'Alongside a dock, slow and nearly parallel: throw the lines and moor. At the helm of a moored boat: tap to stand up, hold to cast off'],
    [kbd('E'), 'On deck: take the helm, take a station, fish from the stern, cook at the grill, stove or smoker, or set a pot over the side and haul it again'],
    [kbd('E'), 'Beside the tiller: take the helm. Elsewhere: step ashore when you are close to land, or jump overboard'],
    [kbd('E'), 'At the shipwright\'s bench on the dock: boats, upgrades, fittings and paint. 1 to 4 switch tabs'],
    ['Pause menu', '"Travel and crew" has the hired skipper, fast travel between outposts and hired hands. "Skills" shows what you have learned']]],
  ['Menus and map', [[kbd('Tab') + ' ' + kbd('I'), 'Open your bag, the boat hold and the catch log'], [kbd('M'), 'Map: drag to pan, wheel to zoom, click to set a waypoint'], [kbd('J'), 'Journal: every creature, place and story you have found'],
    [kbd('Esc') + ' ' + kbd('P'), 'Pause menu: save, skills, camera, travel and crew, play with friends, controls and settings'],
    [kbd('H'), 'Hide or show the whole display, for a clean view'], [kbd('F3'), 'Show or hide the frame rate'], [kbd('F9'), 'Full screen on or off (also a button in the graphics settings)']]],
  ['Playing with friends', [['Pause menu', '"Play with friends" hosts or joins a game'],
    ['Shared', 'The host\'s Key, boat and village are shared. The host builds; a guest can give coins and materials to the Key'],
    ['Night', 'The night passes only when everyone in the game has turned in'],
    ['Pots and fires', 'Everyone sees every pot buoy and beach fire. Only the one who set a pot can haul it'],
    ['Trade', '"Trade with friends" in the pause menu gives or sells a catch, a find or a boat part. E at the shared stall beside the market puts your catch up for sale']]],
  ['Photographs', [[kbd('3'), 'Take your camera in hand: the third tool, after the spear and the rod. It works everywhere: at the helm, at the oars, on deck, ashore, swimming and diving. Buy it at the market stall'],
    [kbd('Left mouse'), 'With the camera in hand: raise it to your eye. At the eye: take the picture. Animals are named and scored; anything else is kept as a picture of the place. There is no limit to the pictures'],
    [kbd('Mouse wheel'), 'At the eye: zoom'], ['Mouse', 'At the eye: look round (right mouse drag when the mouse is free)'],
    [kbd('Right mouse') + ' ' + kbd('Esc'), 'Lower the camera. The boat sails on and your breath runs down while it is at your eye'],
    ['Binoculars', 'For spotting and naming birds, from the pause menu. Lower them and raise the camera to take the picture'],
    [kbd('F2'), 'Photo mode (also in the pause menu): the game stops and you fly the camera. Set the time, the lens, depth of field and a filter, then Enter saves the picture. Esc leaves']]],
  ['Camera', [[kbd('Right mouse') + ' drag', 'Look around'], [kbd('Mouse wheel'), 'Zoom in and out'], ['Arrow keys', 'Work like W A S D']]],
];
// The player's keys: each row keeps its default keys, gets the actions they belong to as a third entry ([keys, text, ids]),
// and its key cell is redrawn with the current bindings whenever they change (controls-settings.js).
const DEF_ID = Object.fromEntries(ACTIONS.map((a) => [codeLabel(a.def), a.id]));
const ROW_KEYS = new Map();
for (const [, rows] of CONTROLS) for (const row of rows) {
  const ids = [];
  const tpl = String(row[0]).replace(/<kbd>(.*?)<\/kbd>/g, (m, lab) => { const id = lab === 'Shift' && /^Mend/.test(row[1]) ? null : DEF_ID[lab]; if (!id) return m; ids.push(id); return '\u0000' + id + '\u0000'; });
  if (ids.length) { ROW_KEYS.set(row, tpl); row[2] = ids; }
}
function refreshControls() { for (const [row, tpl] of ROW_KEYS) row[0] = tpl.replace(/\u0000(\w+)\u0000/g, (m, id) => kbd(keyLabel(id))); }
refreshControls(); onBindingsChange(refreshControls);

// The test tools (the coins button, error text on the screen) are for whoever tests the game: off unless this computer has them
// switched on. Alt+Shift+C on the pause menu switches them, and the choice is remembered here.
export const TEST_TOOLS_KEY = 'tidewright.testtools';
export const testTools = () => { try { return localStorage.getItem(TEST_TOOLS_KEY) === '1'; } catch (e) { return false; } };
const setTestTools = (on) => { try { if (on) localStorage.setItem(TEST_TOOLS_KEY, '1'); else localStorage.removeItem(TEST_TOOLS_KEY); } catch (e) { /* storage blocked: it stays off */ } const box = document.getElementById('err'); if (box) box.hidden = !testTools(); };

export function createMenu({ state, settings, renderer, canOpen = () => true }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'twm'; root.id = 'twm';
  root.innerHTML = '<div class="twm-bg"></div><div class="twm-scroll"><section class="twm-col" role="dialog" aria-modal="true" aria-labelledby="twmH"></section></div>';
  const col = root.querySelector('.twm-col');
  const scroller = root.querySelector('.twm-scroll');
  const toastEl = document.createElement('div'); toastEl.className = 'twm-toast'; toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
  const pauseBtn = document.createElement('button'); pauseBtn.type = 'button'; pauseBtn.className = 'twm-pause'; pauseBtn.setAttribute('aria-label', 'Open the pause menu');
  pauseBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  document.body.append(root, toastEl, pauseBtn);

  const api = { saveTrouble: (why) => saveTrouble(why), onNewGame: null, onContinue: null, onQuit: null, update, open: openPause, close: closeMenu, showTitle: toTitle,
    get isOpen() { return open; }, skipTitle() { startPlaying(); }, get onTitle() { return onTitle; }, get view() { return view; },
    // Hook for other screens (co-op lobby): extra buttons on the title and pause menus, `act(name)` runs a menu action,
    // `suspend` = true hands the keyboard to that screen, `refresh()` redraws.
    extras: [], act: (a) => act(a), suspend: false, refresh: () => { if (open) render(); } };
  const extraBtns = () => api.extras.map((x, i) => (x.show && !x.show(view) ? '' : btn('x' + i, x.label, { sub: x.sub }))).join('');   // x.show(view): optional, hides the button in some views

  let open = true, onTitle = true, view = 'title', base = 'title', status = '', pendingRestore = null, pendingFile = null, copyOffer = null;
  let pickedMode = 'normal';                 // the mode the next New game starts in (modes.js)
  let settingsWasOpen = false;
  let suppressSaved = false;
  pauseHold(state, 'menu', () => open);

  // ---------- storage helpers ----------
  const store = () => state.store || saveStore;
  function peekSave(key = SAVE_KEY) {                      // read the saved Day and money once, without touching state.g
    try {
      const raw = store().getItem(key); if (!raw) return null;
      const g = JSON.parse(raw);
      if (!g || typeof g !== 'object') return { bad: true };
      return { day: Number.isFinite(g.day) ? g.day : null, money: Number.isFinite(g.money) ? g.money : null, survival: !!(g.mode && g.mode.id === 'survival'),
        mode: g.mode && Object.prototype.hasOwnProperty.call(MODES, g.mode.id) && g.mode.id !== 'normal' ? MODES[g.mode.id].name : '' };
    } catch (e) { return { bad: true }; }
  }
  /** Why saving would fail, in plain words, or '' when it works (save-store.js: browser storage on the web link, the save
   *  folder in the desktop app). */
  function storageProblem() {
    try { const st = store(); return st.kind === 'files' ? st.problem() : st.problem(JSON.stringify(state.g)); }
    catch (e) { return `the game could not check its storage (${e && e.name ? e.name : 'unknown error'})`; }
  }
  const where = DESKTOP ? 'close the game' : 'close the page';
  const saveFailText = (why) => why ? `The game could not be saved because ${why}. You can keep playing, but progress will be lost when you ${where}.`
    : `The game could not be saved for an unknown reason. You can keep playing, but progress may be lost when you ${where}.`;
  // The desktop app writes saves to the disk in the background: a write that fails later is reported here.
  let lastFailToast = -1e9;
  const failToast = (text) => { const t = performance.now(); if (t - lastFailToast > 30000) { lastFailToast = t; toast(text(), 'bad', 6); } };
  store().onError((why) => failToast(() => saveFailText(why)));
  // An autosave that fails says so too (state.js 'savefail'); Save and Save and quit show their own message.
  const saveTrouble = (why) => (why === 'tab' ? 'This game was saved in another tab. Close one of the tabs so your progress is not overwritten.' : saveFailText(storageProblem()));
  state.on('savefail', (why) => { if (!suppressSaved) failToast(() => saveTrouble(why)); });
  const coins = (n) => `${Math.round(n).toLocaleString('en-US')} coin${Math.round(n) === 1 ? '' : 's'}`;

  const about = (pk) => (!pk ? '' : pk.bad ? 'Saved game found' : [pk.day != null ? `Day ${pk.day}` : '', pk.money != null ? coins(pk.money) : '', pk.mode].filter(Boolean).join(', '));

  // ---------- toasts ----------
  let toastTtl = 0, toastNext = null;
  function toast(text, kind = '', secs = 2.2, next = null) {
    toastEl.textContent = text; toastEl.className = 'twm-toast on ' + kind; toastTtl = secs; toastNext = next;
    placeToast();
  }
  /** Under the readout column, flush with its right edge (narrow windows: hud.js stacks it with the notices instead). Kept there while
   *  the toast shows: the column grows and shrinks (sail info, sounder) and the toast must not end up on top of a panel that appears later.
   *  The column is fixed to the window's top right corner, so its box changes only when its size or the window's size does: a
   *  ResizeObserver on it and the window's resize event mark the place stale, and layout is read only then (not every frame).
   *  The observer places the toast in its own callback, after layout and before paint: the same frame the column changed in.
   *  Without ResizeObserver it is placed every frame, as before. */
  const RO = typeof ResizeObserver === 'function' ? ResizeObserver : null;
  let toastCol = null, toastStale = true;
  const colWatch = RO ? new RO(() => { toastStale = true; if (toastTtl > 0) placeToast(); }) : null;
  if (RO) window.addEventListener('resize', () => { toastStale = true; });
  function placeToast() {
    const col = toastCol && toastCol.isConnected ? toastCol : document.querySelector('.tw-col');
    if (col !== toastCol) { if (colWatch) { colWatch.disconnect(); if (col) colWatch.observe(col); } toastCol = col; }
    toastStale = !colWatch || !col;   // (no column yet: look for it again next frame, as before)
    if (col && window.innerWidth > 760) { const b = col.getBoundingClientRect(); if (b.height > 2) { const top = Math.round(b.bottom + 8) + 'px', right = Math.round(window.innerWidth - b.right) + 'px'; if (toastEl.style.top !== top) toastEl.style.top = top; if (toastEl.style.right !== right) toastEl.style.right = right; } }
  }
  function update(dt) {
    if (toastTtl > 0) {
      if (toastStale || (toastCol && !toastCol.isConnected)) placeToast();
      toastTtl -= dt;
      if (toastTtl <= 0) { if (toastNext) { const n = toastNext; toast(n.text, n.kind, n.secs); } else toastEl.classList.remove('on'); }
    }
    const show = !open && !!canOpen();
    if (show !== pauseShown) { pauseShown = show; pauseBtn.classList.toggle('show', show); }
  }
  let pauseShown = false;
  state.on('saved', () => { if (!suppressSaved) toast('Saving…', 'save', 0.45, { text: 'Saved', kind: 'save done', secs: 1.6 }); });

  // ---------- views ----------
  const btn = (act, label, { primary, danger, sub, id } = {}) =>
    `<button type="button" class="twm-btn${primary ? ' primary' : ''}${danger ? ' danger' : ''}" data-act="${act}"${id ? ` data-id="${id}"` : ''}>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;

  function html() {
    if (view === 'title') {
      const pk = state.hasSave(SAVE_KEY) ? peekSave() : null, prob = storageProblem();   // (the normal game's save; a Creative sandbox has its own button, creative.js)
      const sub = about(pk);
      return `<header class="twm-brand">${WAVE}<h1 id="twmH">Tidewright</h1><p>Sail out, fish the reef, and bring the catch home before dark.</p></header>
        <div class="twm-menu-panel">
          ${pk ? btn('continue', 'Continue', { primary: true, sub }) : ''}
          ${btn('new', 'New game', { primary: !pk })}
          ${btn('mode', `Mode for a new game: ${MODES[pickedMode].name}`, { sub: MODES[pickedMode].sub })}
          <div class="twm-rest">
          ${btn('settings', 'Settings')}
          ${btn('controls', 'Controls')}
          ${extraBtns()}
          ${listBackups(store()).length ? btn('restore', 'Restore a backup') : ''}
          ${btn('move', 'Move a saved game')}
          ${DESKTOP ? btn('exit', 'Quit to desktop') : ''}
          </div>
          <p class="twm-msg" role="alert">${esc(status)}</p>
          ${prob ? `<p class="twm-menu-note">Saving is unavailable because ${esc(prob)}. You can still play.</p>` : ''}
        </div>
        <div class="twm-under"><p class="twm-desc" aria-hidden="true"></p><p class="twm-menu-hint">Press Esc or P in the game to pause.</p></div>`;
    }
    if (view === 'pause') {
      const prob = storageProblem();
      return `<header class="twm-brand">${WAVE}<h1 id="twmH">Paused</h1><p>${esc(state.clockText())}, ${esc(coins(state.g.money))}</p></header>
        <div class="twm-menu-panel">
          ${btn('resume', 'Resume', { primary: true })}
          <div class="twm-rest">
          ${btn('save', 'Save game')}
          ${btn('settings', 'Settings')}
          ${btn('controls', 'Controls')}
          ${extraBtns()}
          ${btn('quit', 'Quit to title')}
          </div>
          <p class="twm-msg" role="alert">${esc(status)}</p>
          ${prob && !status ? `<p class="twm-menu-note">Saving will fail because ${esc(prob)}.</p>` : ''}
        </div>
        <p class="twm-desc" aria-hidden="true"></p>`;
    }
    if (view === 'controls') {
      return `<div class="twm-bar"><h1 id="twmH">Controls</h1>${btn('back', 'Back', { primary: true }).replace('class="twm-btn', 'class="twm-btn slim')}</div>
        <div class="twm-grid">${CONTROLS.map(([h, rows]) => `<section class="twm-sec"><h2>${esc(h)}</h2>${rows.map(([k, t]) => `<div><dt>${k}</dt><dd>${esc(t)}</dd></div>`).join('')}</section>`).join('')}</div>
        <p class="twm-menu-note">These are your keys. Change any of them in Settings, under Keys.</p>
        <p class="twm-menu-note">Star data from the HYG database by David Nash (CC BY-SA 4.0). Constellation lines from d3-celestial by Olaf Frohn (BSD licence).</p>`;
    }
    if (view === 'settings') {
      return `<div class="twm-bar"><div><h1 id="twmH">Settings</h1></div>${btn('back', 'Back', { primary: true }).replace('class="twm-btn', 'class="twm-btn slim')}</div>`;
    }
    if (view === 'restore') {
      const list = listBackups(store());
      return `<header class="twm-brand"><h1 id="twmH">Restore a backup</h1><p>The game keeps your last few saves. Pick one to go back to it.</p></header>
        <div class="twm-menu-panel">
          ${list.length ? list.map((b) => btn('rb' + b.id, b.label, { sub: b.sub })).join('') : '<p class="twm-text">There are no backups yet.</p>'}
          ${btn('back', 'Back', { primary: !list.length })}
          <p class="twm-msg" role="alert">${esc(status)}</p></div>`;
    }
    if (view === 'confirm-restore') {
      const b = pendingRestore;
      return `<header class="twm-brand"><h1 id="twmH">Go back to this backup?</h1></header>
        <div class="twm-menu-panel"><p class="twm-text">${b ? esc(`${b.label}, ${b.sub}. `) : ''}Your current save is kept as the newest backup, so you can come back to it.</p>
          ${btn('restore-yes', 'Restore this backup', { primary: true })}
          ${btn('restore', 'Choose another backup')}
          <p class="twm-msg" role="alert">${esc(status)}</p></div>`;
    }
    if (view === 'move') {
      const has = (k) => state.hasSave(k), C = saveKeyFor('creative'), any = has(SAVE_KEY) || has(C);
      return `<header class="twm-brand"><h1 id="twmH">Move a saved game</h1><p>Saved games stay ${DESKTOP ? 'on this computer' : 'in this browser'}. A file takes one to another computer.</p></header>
        <div class="twm-menu-panel">
          ${has(SAVE_KEY) ? btn('file-save', 'Save my game to a file', { primary: true, sub: about(peekSave()) }) : ''}
          ${has(C) ? btn('file-save-creative', 'Save the Creative sandbox to a file', { sub: about(peekSave(C)) }) : ''}
          ${btn('file-pick', 'Load a game from a file', { primary: !any })}
          ${copyOffer ? btn('file-copy', 'Copy the saved game as text') : ''}
          ${btn('back', 'Back')}
          <p class="twm-msg note" role="alert">${esc(status)}</p>
          <p class="twm-menu-note">Photos and settings are not in the file.</p></div>`;
    }
    if (view === 'confirm-file') {
      const f = pendingFile, over = !!f && state.hasSave(f.key), box = !!f && f.key !== SAVE_KEY;
      return `<header class="twm-brand"><h1 id="twmH">Load this game?</h1></header>
        <div class="twm-menu-panel"><p class="twm-text">${f ? esc(`${[`Day ${f.day}`, coins(f.money), f.mode].filter(Boolean).join(', ')}. ${f.at ? `Saved ${dateText(f.at)}.` : ''} `) : ''}${over ? `It replaces your ${box ? 'Creative sandbox' : 'saved game'}, which is kept as the newest backup.` : ''}</p>
          ${btn('file-yes', 'Load this game', { primary: true })}
          ${btn('move', over && !box ? 'Keep my saved game' : 'Cancel')}
          <p class="twm-msg" role="alert">${esc(status)}</p></div>`;
    }
    if (view === 'confirm-new') {
      return `<header class="twm-brand"><h1 id="twmH">Start a new game?</h1></header>
        <div class="twm-menu-panel"><p class="twm-text">${pickedMode === 'creative' ? 'This replaces your Creative sandbox. Your normal game is kept.' : 'This replaces your saved game.'}</p>
          ${btn('back', 'Keep my saved game', { primary: true })}
          ${btn('new-yes', 'Replace it and start over', { danger: true })}</div>`;
    }
    if (view === 'confirm-quit') {
      return `<header class="twm-brand"><h1 id="twmH">Save before quitting?</h1></header>
        <div class="twm-menu-panel"><p class="twm-text">Progress since your last save is lost if you quit without saving.</p>
          ${btn('quit-save', 'Save and quit', { primary: true })}
          ${btn('quit-now', 'Quit without saving', { danger: true })}
          ${btn('back', 'Cancel')}
          <p class="twm-msg" role="alert">${esc(status)}</p></div>`;
    }
    return '';
  }

  function render(focusAct) {
    root.dataset.view = view; root.dataset.base = base;
    col.innerHTML = html();
    root.classList.toggle('on', open);
    scroller.scrollTop = 0;
    if (open) {
      const target = (focusAct && col.querySelector(`[data-act="${focusAct}"]`)) || col.querySelector('.twm-btn');
      if (target) target.focus({ preventScroll: true });
    }
  }
  function go(v, focusAct) {
    // leaving the settings view: close the graphics panel again if we were the ones who opened it
    if (view === 'settings' && v !== 'settings') setSettingsPanel(settingsWasOpen);
    status = ''; view = v;
    if (v === 'settings') { settingsWasOpen = settingsPanelOpen(); setSettingsPanel(true); }
    render(focusAct);
  }

  // ---------- graphics panel hand-off ----------
  // settings.js has no open/close method, so we drive its gear button (its public DOM). Preferred: settings.setOpen(bool) and settings.isOpen.
  const gear = () => document.getElementById('twgGear');
  function settingsPanelOpen() {
    if (settings && typeof settings.isOpen === 'boolean') return settings.isOpen;
    if (settings && settings.settings && typeof settings.settings.open === 'boolean') return settings.settings.open;
    const g = gear(); return !!g && g.getAttribute('aria-expanded') === 'true';
  }
  function setSettingsPanel(want) {
    if (settings && typeof settings.setOpen === 'function') { settings.setOpen(want); return; }
    if (settingsPanelOpen() !== want) { const g = gear(); if (g) g.click(); }
  }

  // ---------- actions ----------
  function startPlaying() { open = false; onTitle = false; pauseRelease(state, 'menu'); root.classList.remove('on'); }
  function closeMenu() {
    if (!open || onTitle) return;
    open = false; pauseRelease(state, 'menu'); status = ''; root.classList.remove('on');
    if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
  }
  function openPause() {
    if (open) return;
    open = true; pauseHold(state, 'menu', () => open); base = 'pause'; status = ''; view = 'pause'; render();
  }
  function toTitle() {
    open = true; onTitle = true; pauseHold(state, 'menu', () => open); base = 'title'; status = ''; view = 'title'; render();
  }
  function manualSave() {
    suppressSaved = true; let ok = false;
    try { ok = state.save({ now: true, over: true }); } finally { suppressSaved = false; }
    if (ok) { status = ''; toast('Game saved', 'save done', 2.2); const m = col.querySelector('.twm-msg'); if (m) m.textContent = ''; return true; }
    const t = saveFailText(storageProblem()); status = t; toast(t, 'bad', 6);
    const m = col.querySelector('.twm-msg'); if (m) m.textContent = t;
    return false;
  }
  // ---------- a saved game as a file (save-file.js) ----------
  let filing = false;
  const say = (text, focus) => { if (view !== 'move') return; status = text; render(focus); };
  async function toFile(key, from) {
    const f = saveFile(store(), key); if (filing) return;
    if (!f) { say('That saved game could not be read. It may be damaged.', from); return; }
    filing = true; let r; try { r = await giveFile(f); } finally { filing = false; }
    copyOffer = r.way === 'link' || r.way === 'none' ? f : null;
    say({ claude: `Saved as ${f.filename}.`, link: `Your browser is downloading ${f.filename}. If no file appears, copy the saved game as text instead.`,
      declined: 'The file was not saved.', busy: 'The file was not saved. Wait a moment and try again.', none: 'This browser cannot save a file here. Copy the saved game as text instead.' }[r.way], from);
  }
  async function copyFile() {
    if (!copyOffer) return;
    let ok = false; try { await navigator.clipboard.writeText(copyOffer.text); ok = true; } catch (e) {
      const t = document.createElement('textarea'); t.value = copyOffer.text; t.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } t.remove();
    }
    say(ok ? 'Copied. Paste it into an empty text file and save that. The game can load it.' : 'The browser did not allow copying.', 'file-copy');
  }
  function pickFile() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.txt,application/json,text/plain'; i.style.display = 'none'; i.dataset.tw = 'save-file';
    for (const old of root.querySelectorAll('input[data-tw="save-file"]')) old.remove();
    i.addEventListener('change', async () => {
      const f = i.files && i.files[0]; i.remove(); if (!f) return;
      const r = await readSaveFile(f); if (view !== 'move') return;
      if (!r.ok) { say(`This file cannot be loaded because ${r.error}.`, 'file-pick'); return; }
      pendingFile = r; go('confirm-file', 'file-yes');
    });
    root.appendChild(i); i.click();
  }
  function loadFile() {
    const f = pendingFile; if (!f) { act('move'); return; }
    let old = null; try { old = store().getItem(f.key); } catch (e) { old = null; }
    const r = store().replaceSave ? store().replaceSave(f.key, f.text) : { ok: false, error: 'this storage cannot take a file' };
    if (!r.ok) { status = `The game could not be loaded because ${r.error}. Nothing was changed.`; render('file-yes'); return; }
    pendingFile = null; state.saveKey = f.key;
    if (state.load()) { startPlaying(); if (api.onContinue) api.onContinue(); return; }
    try { if (old != null) store().setItem(f.key, old, { now: true }); else store().removeItem(f.key); } catch (e) { /* the old game is still the newest backup */ }
    go('move', 'file-pick'); say('This file cannot be loaded because it is damaged. Your saved game is as it was.', 'file-pick');
  }
  function act(a) {
    switch (a) {
      case 'continue': state.saveKey = SAVE_KEY;   // falls through: the title's Continue is the normal game
      case 'continue-slot':   // creative.js: Continue the sandbox, after it set state.saveKey
        if (!state.load()) { status = 'The saved game could not be loaded. It may be damaged or from a newer version of the game.'; render('continue'); return; }
        startPlaying(); if (api.onContinue) api.onContinue(); return;
      case 'restore': pendingRestore = null; go('restore', 'back'); return;
      case 'restore-yes': {
        const b = pendingRestore; if (!b) { go('restore', 'back'); return; }
        const r = restoreEntry(store(), b);
        if (!r.ok) { status = `The backup could not be restored because ${r.error}.`; render('restore'); return; }
        pendingRestore = null; state.saveKey = b.key;
        if (!state.load()) { go('title', 'restore'); status = 'The backup was restored, but it could not be loaded. It may be damaged or from a newer version of the game. Your earlier save is the newest backup.'; render('restore'); return; }
        startPlaying(); if (api.onContinue) api.onContinue(); return;
      }
      case 'move': pendingFile = null; copyOffer = null; warmDownloads(); go('move'); return;
      case 'file-save': toFile(SAVE_KEY, a); return;
      case 'file-save-creative': toFile(saveKeyFor('creative'), a); return;
      case 'file-copy': copyFile(); return;
      case 'file-pick': pickFile(); return;
      case 'file-yes': loadFile(); return;
      case 'new': state.saveKey = saveKeyFor(pickedMode); if (state.hasSave()) go('confirm-new', 'back'); else act('new-yes'); return;
      case 'mode': pickedMode = MODE_ORDER[(MODE_ORDER.indexOf(pickedMode) + 1) % MODE_ORDER.length]; render('mode'); return;
      case 'new-yes': { const st = store(); if (st.keepBeforeNew) st.keepBeforeNew(state.saveKey); }   // (the game this replaces stays in Restore a backup)
        state.newGame(); newGameMode(state, pickedMode); startPlaying(); if (api.onNewGame) api.onNewGame(); if (pickedMode !== 'normal') state.emit('message', MODES[pickedMode].welcome); return;
      case 'resume': closeMenu(); return;
      case 'save': manualSave(); return;
      case 'controls': go('controls', 'back'); return;
      case 'settings': go('settings', 'back'); return;
      case 'quit': go('confirm-quit', 'quit-save'); return;
      case 'quit-save': if (manualSave()) { toTitle(); if (api.onQuit) api.onQuit(); } else { status = saveFailText(storageProblem()); render('quit-now'); } return;
      case 'quit-now': toTitle(); if (api.onQuit) api.onQuit(); return;
      case 'exit': if (DESKTOP) DESKTOP.quit(); return;   // desktop app only (desktop/preload.js); the title screen has no game to save
      default:
        if (/^rb\d+$/.test(a)) { const b = listBackups(store()).find((e) => e.id === a.slice(2)); if (b && b.usable) { pendingRestore = b; go('confirm-restore', 'restore-yes'); } return; }
        if (/^x\d+$/.test(a) && api.extras[+a.slice(1)]) api.extras[+a.slice(1)].run(view); return;
      case 'back': if (view === 'move') { go(base, 'move'); return; } if (view === 'restore') { go(base, 'restore'); return; } go(base, view === 'confirm-new' ? 'new' : view === 'confirm-quit' ? 'quit' : view); return;
    }
  }
  function back() {
    if (view === 'controls' || view === 'settings' || view === 'confirm-new' || view === 'confirm-quit' || view === 'restore' || view === 'move') act('back');
    else if (view === 'confirm-restore') act('restore');
    else if (view === 'confirm-file') act('move');
    else if (view === 'pause') closeMenu();
  }

  root.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-act]'); if (b) { root.classList.remove('kb'); act(b.dataset.act); } });
  pauseBtn.addEventListener('click', () => { if (!open && canOpen()) openPause(); });
  for (const n of [pauseBtn]) for (const t of ['pointerdown', 'mousedown', 'dblclick']) n.addEventListener(t, (e) => e.stopPropagation());

  // ---------- keeping input apart from the game ----------
  // Pointer: the overlay covers the canvas; its own events stop here. pointerup is left alone so a drag that began in the game still ends.
  for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'touchstart']) root.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'contextmenu') e.preventDefault(); });
  root.addEventListener('wheel', (e) => { e.stopPropagation(); if (view !== 'controls' && scroller.scrollHeight <= scroller.clientHeight + 1) e.preventDefault(); }, { passive: false });   // a menu taller than the window still scrolls
  root.addEventListener('mousemove', () => root.classList.remove('kb'));
  // what the pointed-at (or focused) short button does, on the one line under them
  const describe = (e) => { const line = col.querySelector('.twm-desc'); if (!line) return; const b = e.target.closest && e.target.closest('.twm-rest .twm-btn'), sm = b && b.querySelector('small'); line.textContent = sm ? sm.textContent : ''; };
  root.addEventListener('mouseover', describe); root.addEventListener('focusin', describe);

  const typing = (t) => t && t.closest && (t.closest('.twg') || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable);
  function focusables() { return Array.from(col.querySelectorAll('.twm-btn')); }
  function move(d) {
    const f = focusables(); if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    f[i < 0 ? (d > 0 ? 0 : f.length - 1) : (i + d + f.length) % f.length].focus({ preventScroll: false });
  }
  /** Up and down go by place on screen (the short buttons stand in columns); past the last row they wrap round. */
  function moveRow(d) {
    const f = focusables(), a = document.activeElement, i = f.indexOf(a); if (i < 0) { move(d); return; }
    const r = a.getBoundingClientRect(), cx = r.left + r.width / 2; let best = null, bv = Infinity;
    for (const wrap of [false, true]) {
      for (const n of f) {
        if (n === a) continue;
        const q = n.getBoundingClientRect(), dy = (q.top - r.top) * d; if (wrap ? dy >= 0 : dy < r.height * 0.5) continue;
        const v = dy * 1000 + Math.max(0, Math.abs(q.left + q.width / 2 - cx) - q.width / 2);
        if (v < bv) { bv = v; best = n; }
      }
      if (best) break;
    }
    if (best) best.focus({ preventScroll: false });
  }
  // Keys: keydown is swallowed for the game while a menu is open; keyup goes through so nothing sticks.
  window.addEventListener('keydown', (e) => {
    if (api.suspend) return;
    if (!open) {
      if ((e.code === 'Escape' || isAction(e, 'pause')) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target) && canOpen()) {
        e.preventDefault(); e.stopImmediatePropagation(); openPause();
      }
      return;
    }
    if (isAction(e, 'fps')) return;                                   // the graphics panel owns F3
    if (typing(e.target) && e.code !== 'Escape') return;          // graphics panel controls handle their own keys (and stop them)
    e.stopImmediatePropagation();
    if (view === 'pause' && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyC') {   // key-ok: the test tools' switch, told to nobody
      e.preventDefault(); if (!e.repeat) { setTestTools(!testTools()); render(); toast(testTools() ? 'Test tools on' : 'Test tools off'); } return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;               // browser shortcuts stay with the browser
    const c = e.code;
    root.classList.add('kb');
    if (c === 'Escape') { e.preventDefault(); if (!e.repeat) { if (typing(e.target) && e.target.blur) e.target.blur(); back(); } return; }
    if (isAction(e, 'pause')) { e.preventDefault(); if (!e.repeat && view === 'pause') closeMenu(); return; }
    if (c === 'Tab' && view === 'settings') return;               // let Tab walk through the graphics panel
    if (view === 'controls' && (c === 'ArrowUp' || c === 'ArrowDown' || c === 'PageUp' || c === 'PageDown')) {
      e.preventDefault(); scroller.scrollBy({ top: (c.endsWith('Up') ? -1 : 1) * (c.startsWith('Page') ? scroller.clientHeight * 0.8 : 60) }); return;
    }
    if (c === 'ArrowUp' || c === 'ArrowDown') { e.preventDefault(); moveRow(c === 'ArrowUp' ? -1 : 1); return; }
    if (c === 'ArrowLeft' || (c === 'Tab' && e.shiftKey)) { e.preventDefault(); move(-1); return; }
    if (c === 'ArrowRight' || c === 'Tab') { e.preventDefault(); move(1); return; }
    if (c === 'Home' || c === 'End') { e.preventDefault(); const f = focusables(); if (f.length) f[c === 'Home' ? 0 : f.length - 1].focus(); return; }
    if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') {   // key-ok: the menu's own keys
      e.preventDefault(); if (e.repeat) return;
      const a = document.activeElement;
      if (a && a.dataset && a.dataset.act && root.contains(a)) act(a.dataset.act); else { const f = focusables(); if (f[0]) f[0].focus(); }
      return;
    }
    if (c.startsWith('Arrow') || c === 'Space') e.preventDefault();   // key-ok: the menu's own keys
  }, true);

  render();
  return api;
}
