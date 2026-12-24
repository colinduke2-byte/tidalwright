import { isAction, kbd } from './controls-settings.js';   // the player's chosen keys
// Tidewright: the on-screen display as one layout. Step 1 of the interface pass:
//   - the panels on the right (wind / boat / depth, coins / time / bag / hold, the sounder, the sail line, the lookout)
//     sit in one column with one width, spacing, corner radius and type size, instead of each module placing its own;
//   - the sounder shows only at the helm or while it has fish to report;
//   - H hides and shows the whole display for a clean view (it comes back by itself while a menu is open).
// Step 2:
//   - every size, colour and type value below comes from HUD_STYLE (ui-style.js hands the same values to the menus);
//   - narrow windows (760 px and under): the notices that sit in the middle on a wide screen (sail hint, tide, look-around
//     hint, messages, bag notice, save notice, journal notice) go into one stack on the left, under the map button, in one
//     style, clear of the compass and of the column;
//   - touch devices get two more buttons beside the gear: hide/show the display (H), and at night the star charts (K);
//   - the bottom-right group (fishing panel, lure chip, frame rate, gear, tool bar) takes the column's panel style and edges.
//
//   const hud = createHud({ state, player, uiOpen, starNav: getStarNav });     // after the inventory and the shipyard have made their panels
//
// The panels stay owned by their modules (index.html .stats, inventory-ui.js .inv-hud, lobby-ui.js .twl-list, shipyard.js .twy-hud); this module
// only moves them into the column and restyles them there. Nothing is saved.
/** The display's one panel style. Other modules restyling their own panels read these (or the CSS variables --tw-panel,
 *  --tw-radius, --tw-gap, --tw-pad, --tw-font-size, --tw-ink, --tw-quiet, --tw-accent that createHud sets on :root). */
export const HUD_STYLE = Object.freeze({
  panel: 'rgba(8, 30, 46, 0.72)',   // panel background (over a 4 px backdrop blur)
  blur: 4,                          // backdrop blur, px
  radius: 10,                       // corner radius, px
  gap: 8,                           // space between panels, px
  padY: 10, padX: 12,               // panel padding, px (8 and 10 in windows 980 px wide and under)
  edge: 16,                         // distance from the window edge, px (plus the safe-area inset)
  fontSize: 12.5, lineHeight: 1.45, // body type; numbers that matter are 15 px bold, small labels 11.5 px
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  ink: '#eaf7ff', quiet: '#a9cbe0', accent: '#ffd27a', warn: '#ffb4a0',
  width: 280, widthSmall: 196, widthPhone: 164,   // the right column: wide, 980 px and under, 760 px and under
});
const S = HUD_STYLE;
// ---- one size rule for the display (same unit as the shop and menu panels, ui-style.js UI_PX) ----
// The display grows with the smaller side of the window: 1 at 768 px tall and under, 1.2 at 1920x1080, 1.44 at 2560x1440,
// 1.92 at 3840x2160, never more than 2. It also never grows past the point where the window, divided by the unit, is
// narrower than 1100 px, so a tall narrow window keeps the layout it has today. Two ways of applying it, so that nothing
// has to be edited in the thirty modules that make a toast or a bar:
//   - the column on the right (HUD_STYLE panels, the sounder, the sail line) is written in px here and every px length is
//     turned into a multiple of --hud-px (scaleHud), so its boxes, type and the sounder's drawing grow together;
//   - every other fixed piece of the display (compass, title card, key strip, tool bar, toasts, prompts cards, fishing panel,
//     frame rate, map button) takes `zoom: var(--hud-z)`, which scales its lengths, type, padding and position in one go.
// --hud-z is the number (1.2), --hud-px the same as a length (1.2px), --hud-w the window width in the zoomed pieces' own
// units (a vw length is not divided by the zoom there). All three are set on :root by setHudVars() and follow a resize.
export function hudZoom(w = typeof innerWidth === 'number' ? innerWidth : 1280, h = typeof innerHeight === 'number' ? innerHeight : 720) {
  const unit = Math.min(2, Math.max(1, 0.000667 * Math.min(w, h) + 0.4815));
  return Math.max(1, Math.min(unit, w / 1100));
}
let textScale = 1;   // controls-settings.js: the Larger text option (1, 1.25 or 1.5) multiplies the zoom
export function setHudTextScale(s) { textScale = Number(s) > 0 ? Number(s) : 1; return setHudVars(); }
export function setHudVars() {
  if (typeof document === 'undefined' || !document.documentElement) return 1;
  const z = +(hudZoom() * textScale).toFixed(4), st = document.documentElement.style;
  st.setProperty('--hud-z', String(z)); st.setProperty('--hud-px', z + 'px'); st.setProperty('--hud-w', (innerWidth / z).toFixed(1) + 'px');
  return z;
}
if (typeof window !== 'undefined') { setHudVars(); window.addEventListener('resize', setHudVars); }
/** Turn every px length inside the rules of `css` into calc(n * var(--hud-px)); media conditions and rules matching `skip` are left alone. */
function scaleHud(css, skip) {
  return css.replace(/([^{}]*)\{([^{}]*)\}/g, (m, sel, body) => (skip.test(sel.replace(/\/\*[\s\S]*?\*\//g, '').trim()) ? m
    : sel + '{' + body.replace(/(-?)(\d*\.?\d+)px\b/g, (_, sg, n) => `calc(${sg}${n} * var(--hud-px))`) + '}'));
}
/** Pieces of the display that sit straight in the page and take the zoom. */
export const HUD_ZOOM_SELECTORS = ['.hud', '.keys', '.hint', '.tool', '.breath', '.tw-tip-toast', '.sailhint', '.msg', '.tw-tide', '.twc-hint', '.twc-cross', '.tw-toast', '.twach-toast',
  '.tw-spear', '.tw-best', '.twd-hud', '.tw-health', '.twb-hud', '.twb-toast', '.twt-toast', '.gd-toast', '.kelp-toast', '.isx-toast', '.poi-toast', '.poi-note', '.geo-toast',
  '.wk-toast', '.wk-note', '.ru-toast', '.lm-toast', '.lm-note', '.lh-toast', '.lh-card', '.bw-toast', '.bw-gauge', '.twev', '.twl-toasts', '.rp-toasts', '.twsn-read',
  '.fx-panel', '.fx-lure', '.inv-bar', '.inv-note', '.twg-fps', '.twg-gear', '.twmap-open', '.twj-toast', '.tw-hudnote', '.twbd-heard'];
// small floating prompts and name tags are placed by script in window pixels, so they cannot take a zoom: size them instead
const HUD_PROMPTS = ['.poi-prompt', '.lm-prompt', '.wk-prompt', '.kelp-prompt', '.lh-prompt', '.ru-prompt', '.geo-prompt'];
// What has no work to do while a panel is open. LIVE: the readouts and controls of sailing and walking; NEWS: passing notices, which a shop
// may still answer with but the title and pause menus have no use for. The save notice (.twm-toast) belongs to the menu and always stays.
const LIVE = ['.hint', '.keys', '.tool', '.touch', '.sailhint', '.tw-tide', '.twc', '.twc-hint', '.twc-cross', '.inv-bar', '.twmap-open', '.twe', '.twbk-root', '.twbd-heard', '.twfh-offer', '.twfh-hint', '.tw-tip-card', '.tw-touch2', '.tw-tkey', '.fx-panel', '.fx-lure', '.bw-gauge', '.twsn-read', ...HUD_PROMPTS];
const NEWS = ['.tw-col', '.msg', '.breath', '.rp-tags', ...HUD_ZOOM_SELECTORS.filter((q) => q !== '.tw-hudnote')];
const COL_SKIP = /^(:root|body|\.twm-toast|\.tw-hudnote|\.tw-touch2|\.tw-mid)/;   // :root keeps the plain HUD_STYLE numbers; the rest is touch, narrow-window and zoomed-piece rules
const CSS_RAW = `
:root { --hud-z: 1; --hud-px: 1px; --hud-w: 100vw; }
${HUD_ZOOM_SELECTORS.join(', ')} { zoom: var(--hud-z, 1); }
body :is(${HUD_PROMPTS.join(', ')}) { font-size: calc(13px * var(--hud-z, 1)); padding: calc(4px * var(--hud-z, 1)) calc(9px * var(--hud-z, 1)); border-radius: calc(7px * var(--hud-z, 1)); }
body .rp-tags > * { font-size: calc(12px * var(--hud-z, 1)); }
`;
const CSS_BODY = `
:root { --tw-panel: ${S.panel}; --tw-radius: ${S.radius}px; --tw-gap: ${S.gap}px; --tw-pad: ${S.padY}px ${S.padX}px; --tw-font-size: ${S.fontSize}px; --tw-ink: ${S.ink}; --tw-quiet: ${S.quiet}; --tw-accent: ${S.accent}; }
.tw-col { position: fixed; right: calc(${S.edge}px + env(safe-area-inset-right, 0px)); top: calc(${S.edge}px + env(safe-area-inset-top, 0px)); z-index: 5;
  width: min(${S.width}px, calc(100vw - ${2 * S.edge}px)); display: flex; flex-direction: column; align-items: stretch; gap: ${S.gap}px; pointer-events: none;
  font: ${S.fontSize}px/${S.lineHeight} ${S.fontFamily}; color: ${S.ink}; }
.tw-col > .stats, .tw-col > .inv-hud, .tw-col > .twl-list, .tw-col .twy-chip, .tw-col .twy-sonar { position: static; box-sizing: border-box; width: 100%; max-width: none; min-width: 0; margin: 0;
  padding: ${S.padY}px ${S.padX}px; border-radius: ${S.radius}px; background: ${S.panel}; backdrop-filter: blur(${S.blur}px); font-size: ${S.fontSize}px; line-height: ${S.lineHeight}; text-align: left; }
.tw-col > .stats { justify-content: space-between; gap: 10px; }
.tw-col > .stats #windArrow { flex: none; width: 44px; height: 44px; }
.tw-col > .stats .stat b { font-size: 15px; line-height: 1.3; }
.tw-col > .stats .stat span { font-size: 11.5px; white-space: nowrap; }
.tw-col > .inv-hud { display: grid; grid-template-columns: auto auto; justify-content: space-between; column-gap: 18px; row-gap: 2px; }
.tw-col > .inv-hud .r { gap: 10px; min-width: 0; white-space: nowrap; }
.tw-col > .twy-hud { position: static; gap: 8px; align-items: stretch; font: inherit; }
.tw-col .twy-chip { color: #c9e0ee; }
.tw-col .twy-chip.twy-look { color: #ffe7ad; }
.tw-col .twy-sonar canvas { height: 78px; border-radius: 6px; }
.tw-col .twy-sonar .twy-depth b { font-size: 15px; }
.tw-col .twy-sonar .twy-depth span, .tw-col .twy-sonar .twy-fish { font-size: 11.5px; }
.tw-col > .twl-list { pointer-events: auto; }
.tw-col > .twl-list h2, .tw-col > .twl-list small { font-size: 11.5px; }
.tw-col > .twl-list div { gap: 6px; }
.tw-col > .twl-list .twl-dot { width: 10px; height: 10px; }
.tw-col .twy-chip kbd { font-size: 11px; }
/* the save notice (menu.js) sits just left of the column */
.twm-toast { right: calc(max(${S.edge}px, env(safe-area-inset-right)) + ${S.width + S.gap}px); }
@media (max-width: 980px) { .twm-toast { right: calc(max(${S.edge}px, env(safe-area-inset-right)) + ${S.widthSmall + S.gap}px); } }
@media (max-width: 760px) { .twm-toast { right: calc(max(${S.edge}px, env(safe-area-inset-right)) + ${S.widthPhone + S.gap}px); } }
.tw-col.quiet .twy-sonar { display: none !important; }
/* nothing twice: the compass gives the wind's speed (here only its arrow stays), the readouts give the depth the sounder repeated; an empty bag and hold say nothing */
.tw-col > .stats .stat:has(#windSpd) { display: none; }
.tw-col > .stats { justify-content: flex-start; gap: 22px; }
.tw-col .twy-sonar .twy-depth { display: none; }
.tw-col > .inv-hud .r.empty { display: none; }
/* small windows: the readouts lose their labels (index.html), so the column narrows and the purse goes back to one row per line */
@media (max-width: 980px) { .tw-col { width: min(${S.widthSmall}px, calc(100vw - ${2 * S.edge}px)); } .tw-col > .stats, .tw-col > .inv-hud, .tw-col > .twl-list, .tw-col .twy-chip, .tw-col .twy-sonar { padding: ${S.padY - 2}px ${S.padX - 2}px; } .tw-col > .inv-hud { grid-template-columns: 1fr; } .tw-col > .stats #windArrow { width: 34px; height: 34px; } }
/* phone width: the compass takes the whole top row, the column starts under it */
@media (max-width: 760px) { .tw-col { width: min(${S.widthPhone}px, calc(100vw - ${2 * S.edge}px)); top: calc(54px + env(safe-area-inset-top, 0px)); } .tw-col > .stats #windArrow { width: 30px; height: 30px; } }
/* ---- narrow windows: one stack of notices on the left */
.tw-mid { display: none; }
@media (max-width: 760px) {
  .twmap-open { top: calc(54px + env(safe-area-inset-top, 0px)); }
  .tw-mid { position: fixed; left: calc(${S.edge}px + env(safe-area-inset-left, 0px)); top: calc(106px + env(safe-area-inset-top, 0px)); z-index: 30; width: calc(100vw - ${3 * S.edge + S.widthPhone}px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px));
    display: flex; flex-direction: column; align-items: flex-start; gap: 6px; pointer-events: none; }
  .tw-mid > * { position: static !important; transform: none !important; box-sizing: border-box; max-width: 100% !important; margin: 0 !important; padding: ${S.padY - 2}px ${S.padX - 2}px !important; border-radius: ${S.radius}px !important;
    background: ${S.panel} !important; backdrop-filter: blur(${S.blur}px); color: ${S.ink}; font: ${S.fontSize}px/${S.lineHeight} ${S.fontFamily} !important; white-space: normal !important; text-align: left !important; opacity: 1 !important; }
  .tw-mid > .tw-tide { color: ${S.quiet}; }
  .tw-mid > .sailhint.warn { color: ${S.accent}; }
  .tw-mid > .sailhint:empty, .tw-mid > .tw-tide.off, .tw-mid > .twc-hint:not(.show), .tw-mid > .msg:not(.show), .tw-mid > .inv-note:not(.show), .tw-mid > .twm-toast:not(.on), .tw-mid > .twj-toast:not(.on) { display: none !important; }
}
/* ---- touch: hide/show the display, and the star charts at night, beside the gear */
.tw-touch2 { position: fixed; right: calc(64px + env(safe-area-inset-right, 0px)); bottom: calc(148px + env(safe-area-inset-bottom, 0px)); z-index: 60; display: none; gap: 8px; }
.tw-touch2 button { width: 44px; height: 44px; border: 0; border-radius: ${S.radius}px; padding: 0; background: ${S.panel}; color: ${S.ink}; backdrop-filter: blur(${S.blur}px); display: grid; place-items: center; cursor: pointer; touch-action: manipulation; }
.tw-touch2 button[hidden] { display: none; }
.tw-touch2 button:focus-visible { outline: 2px solid ${S.accent}; outline-offset: 2px; }
.tw-touch2 button[aria-pressed="true"] { color: ${S.accent}; }
.tw-touch2 svg { width: 22px; height: 22px; }
@media (pointer: coarse) { .tw-touch2 { display: flex; } .tw-col { top: calc(68px + env(safe-area-inset-top, 0px)); } }
/* ---- a calm screen: the title card is gone (the beta line at the foot of the screen has the name), and what is only news for a moment fades */
body > .hud { display: none; }
body > .tw-tide { transition: opacity .6s; }
body.tw-underway > .tw-tide { opacity: 0; }
@media (min-width: 761px) { body > .twmap-open { top: calc(max(${S.edge}px, env(safe-area-inset-top))); } body > .twj-toast { top: calc(max(${S.edge}px, env(safe-area-inset-top)) + 54px); }
  body > .twd-hud { top: 70px; } body > .twb-hud { top: calc(max(${S.edge}px, env(safe-area-inset-top)) + 54px); } }
@media not (pointer: coarse) {
  body > .inv-bar { transition: opacity .6s; }
  body.tw-calm > .inv-bar { opacity: 0; pointer-events: none; }
  body > .twg-gear, body > .twg-fps { transition: opacity .6s; }
  body.tw-calm > .twg-gear:not(:hover):not(:focus-visible), body.tw-calm > .twg-fps { opacity: 0.55; }
}
/* a panel is open: the display steps back, so nothing shows through or beside it */
body.tw-panel > :is(${LIVE.join(', ')}) { opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; transition: opacity .15s, visibility 0s .15s; }
body.tw-panel :is(.twg-gear, .twg-fps) { opacity: 0 !important; visibility: hidden !important; }
body.tw-panel > .tw-mid > :not(.twm-toast) { display: none !important; }
/* the save notice goes to the bottom corner, clear of a panel's own buttons */
body.tw-panel > .twm-toast { top: auto !important; bottom: calc(max(${S.edge}px, env(safe-area-inset-bottom))); right: calc(max(${S.edge}px, env(safe-area-inset-right))) !important; }
body.tw-panel > .tw-mid { top: auto; bottom: calc(max(${S.edge}px, env(safe-area-inset-bottom))); z-index: 80; }
/* a fish is on: only what the fight needs. What waits here is still there when it is over */
body.tw-fight > :is(.twfh-offer, .twbd-heard, .twmap-open, .twe), body.tw-fight > .tw-col > .twy-hud { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .4s, visibility 0s .4s; }
/* ashore, away from the boat, the first panel is down to its wind arrow, and the compass has that already */
.tw-col > .stats.bare { display: none; }
body.tw-stopped > .tw-col, body.tw-menu > :is(${NEWS.join(', ')}) { opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }
body.tw-nohud > .tw-touch2 button:not(.tw-eye) { visibility: hidden; }
body.tw-nohud > .tw-touch2 .tw-eye { opacity: 0.45; }
/* ---- the bottom-right group in the column's style: tool bar, then gear and frame rate, then lure chip, then the fishing panel */
body .inv-bar, body .fx-panel, body .fx-lure, body .twg-fps, body .twg-gear { border-radius: ${S.radius}px; background: ${S.panel}; backdrop-filter: blur(${S.blur}px); box-shadow: none; }
body .fx-panel, body .fx-lure { box-sizing: border-box; padding: ${S.padY}px ${S.padX}px; font-size: ${S.fontSize}px; line-height: ${S.lineHeight}; }
body .fx-lure { padding: 8px 12px; }
body .twg-fps { box-sizing: border-box; height: 40px; padding: 0 12px; font-size: ${S.fontSize}px; line-height: 40px; }
@media not (pointer: coarse) {
  body .twg-gear { right: calc(${S.edge}px + env(safe-area-inset-right, 0px)); bottom: calc(84px + env(safe-area-inset-bottom, 0px)); }
  body .twg-fps { right: calc(64px + env(safe-area-inset-right, 0px)); bottom: calc(84px + env(safe-area-inset-bottom, 0px)); }
  body .fx-lure { bottom: calc(132px + env(safe-area-inset-bottom, 0px)); }
  body .fx-panel { bottom: calc(174px + env(safe-area-inset-bottom, 0px)); }
}
/* touch: the steering buttons own the corner; above them the row of small buttons (frame rate, star, eye, gear), then the tool bar, the lure chip and the fishing panel */
@media (pointer: coarse) {
  body .twg-fps { right: calc(168px + env(safe-area-inset-right, 0px)); bottom: calc(150px + env(safe-area-inset-bottom, 0px)); }
  body .inv-bar { bottom: calc(200px + env(safe-area-inset-bottom, 0px)); }
  body .fx-lure { bottom: calc(268px + env(safe-area-inset-bottom, 0px)); }
  body .fx-panel { bottom: calc(310px + env(safe-area-inset-bottom, 0px)); }
}
/* a phone on its side: the column stands beside the pause button, the tools and the fishing panel go to the empty bottom left */
@media (pointer: coarse) and (max-height: 520px) {
  body .inv-bar { left: calc(${S.edge}px + env(safe-area-inset-left, 0px)); right: auto; bottom: calc(${S.edge}px + env(safe-area-inset-bottom, 0px)); width: 296px; box-sizing: border-box; }
  body .inv-bar .inv-slot { flex: 1; min-width: 0; padding: 6px; } body .inv-bar .inv-slot :is(b, small) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  body .fx-lure { left: calc(${S.edge}px + env(safe-area-inset-left, 0px)); right: auto; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); max-width: 240px; }
  body .fx-panel { left: calc(${S.edge}px + env(safe-area-inset-left, 0px)); right: auto; bottom: calc(126px + env(safe-area-inset-bottom, 0px)); width: 220px !important; }
  body > :is(.msg, .inv-note, .poi-toast, .geo-toast, .wk-toast, .lm-toast, .ru-toast, .tw-tip-toast) { max-width: 46vw; }
  body.tw-fight > .twj-toast { visibility: hidden; }
}
@media (pointer: coarse) and (max-height: 520px) and (min-width: 761px) {
  body > .tw-col { top: calc(${S.edge}px + env(safe-area-inset-top, 0px)); right: calc(68px + env(safe-area-inset-right, 0px)); width: 158px; }
}
/* narrow windows have no room for the key hints beside the tool bar (touch devices never show them): the Controls list in the menu has them */
@media (max-width: 760px) { body .hint { display: none; } }
/* the achievement card takes its turn in the middle with the other notices: in its corner it lay over the boat's readouts */
body > .twach-toast { left: 50%; right: auto; transform: translateX(-50%); width: max-content; }
/* a low window: passing notices keep to the sky, on one line where they can, well clear of the middle of the picture */
@media not (pointer: coarse) { @media (max-height: 620px) and (min-width: 761px) { body > .msg { max-width: min(560px, calc(100vw - 536px)); } body > .twj-toast { max-width: 236px; box-sizing: border-box; } } }
@media (min-width: 761px) {
  body .inv-bar, body .fx-panel, body .fx-lure { box-sizing: border-box; width: ${S.width}px; }
  body .inv-bar .inv-slot { flex: 1; min-width: 0; }
  /* three slots (spear, rod, camera) share the bar: one line each, so the bar stays 60 px tall and the gear row above it keeps its 8 px gap */
  body .inv-bar .inv-slot { height: 48px; padding: 6px; }
  body .inv-bar .inv-slot small { font-size: 10.5px; }
  body .inv-bar .inv-slot small, body .inv-bar .inv-slot b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  body .inv-bar .inv-slot b { display: inline-block; max-width: calc(100% - 1.4em); vertical-align: bottom; }
  body .hint { max-width: calc(var(--hud-w, 100vw) - 344px); }
}
body.tw-nohud > :not(canvas):not(script):not(style):not(#err):not(.tw-hudnote):not(.tw-touch2) { visibility: hidden !important; pointer-events: none !important; }
.tw-hudnote { position: fixed; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 90; padding: 8px 14px; border-radius: ${S.radius}px;
  background: ${S.panel}; color: ${S.ink}; font: 13px/1.4 ${S.fontFamily}; max-width: calc(100vw - ${2 * S.edge}px); text-align: center;
  opacity: 0; transition: opacity .3s; pointer-events: none; }
.tw-hudnote.on { opacity: 1; }
.tw-hudnote kbd { background: rgba(255,255,255,0.12); border-radius: 4px; padding: 1px 5px; font: inherit; }
@media (prefers-reduced-motion: reduce) { .tw-hudnote { transition: none; } }
`;
const CSS = CSS_RAW + scaleHud(CSS_BODY, COL_SKIP);

export function createHud({ state, player, uiOpen = () => false, starNav = () => null }) {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (!document.getElementById('tw-hud-css')) { const st = document.createElement('style'); st.id = 'tw-hud-css'; st.textContent = CSS; document.head.appendChild(st); }
  const col = document.createElement('div'); col.className = 'tw-col';
  // adopt the panels, top to bottom; a module that has not made its panel is simply left out
  const adopt = () => { for (const sel of ['.stats', '.inv-hud', '.twl-list', '.twy-hud']) { const e = document.querySelector('body > ' + sel); if (e) col.appendChild(e); } };
  document.body.appendChild(col); adopt();
  const note = document.createElement('div'); note.className = 'tw-hudnote'; note.setAttribute('role', 'status'); document.body.appendChild(note);
  // narrow windows: the notices go into one stack (moved in and out as the window crosses 760 px)
  const mid = document.createElement('div'); mid.className = 'tw-mid'; document.body.appendChild(mid);
  const MID = ['.sailhint', '.tw-tide', '.twc-hint', '.msg', '.inv-note', '.twm-toast', '.twj-toast', '.twach-toast'];
  const narrowQ = typeof matchMedia === 'function' ? matchMedia('(max-width: 760px)') : null;
  let narrow = null;
  function stack() {
    const n = !!(narrowQ && narrowQ.matches);
    if (n) { for (const sel of MID) { const e = document.querySelector('body > ' + sel); if (e) mid.appendChild(e); } }   // also picks up a notice made after start
    else if (narrow) { for (const e of [...mid.children]) document.body.appendChild(e); }
    narrow = n;
  }
  if (narrowQ && narrowQ.addEventListener) narrowQ.addEventListener('change', stack);
  stack();
  // touch buttons
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  const STAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z"/></svg>';
  const touch2 = document.createElement('div'); touch2.className = 'tw-touch2';
  const starBtn = document.createElement('button'); starBtn.type = 'button'; starBtn.className = 'tw-star'; starBtn.innerHTML = STAR; starBtn.setAttribute('aria-label', 'Star charts on the sky'); starBtn.hidden = true;
  const eyeBtn = document.createElement('button'); eyeBtn.type = 'button'; eyeBtn.className = 'tw-eye'; eyeBtn.innerHTML = EYE; eyeBtn.setAttribute('aria-label', 'Hide or show the display'); eyeBtn.setAttribute('aria-pressed', 'false');
  touch2.append(starBtn, eyeBtn); document.body.appendChild(touch2);
  eyeBtn.addEventListener('click', () => { if (!state.paused && !uiOpen()) toggle(); });
  starBtn.addEventListener('click', () => { const n = starNav(); if (n && !state.paused && !uiOpen()) n.press(); });
  // calm: CALM.first seconds after a new way of moving about (helm, deck, ashore, water) for the first time, CALM.again after that and
  // after a tool change or H, the key list and the tool bar go; each comes back with the next change
  const CALM = { first: 20, again: 7 }, met = new Set();
  let calm = false, calmAt = 0, wasMode = null, wasTool = null;
  const nowS = () => performance.now() / 1000;
  const wake = (s) => { calmAt = Math.max(calmAt, nowS() + s); };
  function settle() {
    if (player.mode !== wasMode) { wasMode = player.mode; calmAt = 0; wake(met.has(wasMode) ? CALM.again : CALM.first); met.add(wasMode); }
    if (player.tool !== wasTool) { wasTool = player.tool; wake(CALM.again); }
    if (state.paused || uiOpen()) wake(3);
    const c = nowS() > calmAt;
    if (c !== calm) { calm = c; document.body.classList.toggle('tw-calm', c); }
    const b = globalThis.__tw?.boat, u = player.mode === 'helm' && !!b && !b.anchored && Math.abs(b.speed) > 1;
    document.body.classList.toggle('tw-underway', u);
    for (const k of ['bag', 'hold']) { const v = col.querySelector(`.inv-hud [data-k="${k}"]`); if (v) v.parentElement.classList.toggle('empty', /^0\s*\//.test(v.textContent)); }
  }
  let hidden = false, applied = false, noteT = 0, quiet = null;
  const say = (html) => { note.innerHTML = html; note.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => note.classList.remove('on'), 2600); };
  // centred notices (message, fishing spot, place and wreck toasts, hints) each had their own fixed top, so two at once printed
  // over each other: stack the ones that are showing, under the compass and tide line, in this order (wide windows only)
  const CENTRE = ['.msg', '.inv-note', '.poi-toast', '.geo-toast', '.wk-toast', '.lm-toast', '.ru-toast', '.lh-toast', '.bw-toast', '.twev', '.tw-tip-toast', '.twc-hint', '.twb-toast', '.rp-toasts', '.twach-toast'];
  function stackCentre() {
    if (narrow || typeof getComputedStyle !== 'function') return;
    let y = innerHeight < 620 ? 96 : 132;   // under the compass and the tide line; a low window has no height to spare
    // the two status lines above them: the tide line stands under the sail warning while that shows, and the notices under both
    const up = (e) => !!e && e.offsetHeight > 0 && parseFloat(getComputedStyle(e).opacity) >= 0.05;
    const foot = (e) => parseFloat(getComputedStyle(e).top) + e.offsetHeight;
    const sail = document.querySelector('body > .sailhint'), tide = document.querySelector('body > .tw-tide'), warned = !!sail && sail.offsetHeight > 0;
    if (tide) { const t = warned ? foot(sail) + 6 + 'px' : ''; if (tide.style.top !== t) tide.style.top = t; }
    for (const e of [warned ? sail : null, up(tide) ? tide : null]) if (e) y = Math.max(y, foot(e) + 8);
    for (const sel of CENTRE) {
      const e = document.querySelector('body > ' + sel); if (!e) continue;
      if (parseFloat(getComputedStyle(e).opacity) < 0.05 || !e.offsetHeight) continue;
      if (e.style.top !== y + 'px') e.style.top = y + 'px';
      y += e.offsetHeight + 8;
    }
  }
  function screens() {   // which kind of panel is open, if any: the display steps back under it (CSS above)
    const B = document.body.classList, ui = uiOpen(), m = globalThis.__tw?.menu, full = m ? !!m.isOpen : !!state.paused;
    B.toggle('tw-panel', ui || state.paused); B.toggle('tw-stopped', !!state.paused || !!(ui && document.querySelector('body > :is(.twm-root, .twt-root, .twb-root, .twy-root)')));   // (every shop shows the purse and the time itself)
    B.toggle('tw-menu', full);
    B.toggle('tw-fight', globalThis.__tw?.fishing?.state === 'fight');
    const st = col.querySelector('.stats'), no = (e) => !e || e.parentElement.style.display === 'none', c = document.querySelector('.twc');
    if (st) st.classList.toggle('bare', no(st.querySelector('#boatSpd')) && no(st.querySelector('#depth')) && !!c && c.offsetHeight > 0 && getComputedStyle(c).display !== 'none' && c.style.visibility !== 'hidden');
  }
  function apply() {
    screens();
    stackCentre(); settle();
    const want = hidden && !state.paused && !uiOpen();   // a menu needs its own display: show everything while one is open
    if (want !== applied) { applied = want; document.body.classList.toggle('tw-nohud', want); }
    // the sounder matters at the helm, or while it has fish to report
    const son = col.querySelector('.twy-sonar');
    const q = !!son && !(player.mode === 'helm' || son.dataset.fish === '1');   // shipyard.js sets data-fish while the fish finder has fish under the boat
    if (q !== quiet) { quiet = q; col.classList.toggle('quiet', q); }
    // the star button: at night, once there is a chart to draw
    const n = starNav(), star = !!n && n.night && n.known().length > 0;
    if (starBtn.hidden === star) starBtn.hidden = !star;
    if (n && (starBtn.getAttribute('aria-pressed') === 'true') !== n.on) starBtn.setAttribute('aria-pressed', n.on ? 'true' : 'false');
    if (narrow) stack();
  }
  /** Hide or show the whole display. Returns true when it is now hidden. */
  function toggle(force) {
    hidden = force === undefined ? !hidden : !!force;
    if (!hidden) wake(CALM.again);
    say(hidden ? (coarse ? 'Display hidden. The eye button shows it again.' : 'Display hidden. Press ' + kbd('H') + ' to show it again.') : 'Display shown.');
    eyeBtn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    apply();
    return hidden;
  }
  const onKey = (e) => {
    if (!isAction(e, 'hud') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (state.paused || uiOpen()) return;
    toggle();
  };
  const onAny = () => setTimeout(apply, 0);   // a key or click that opens or closes a menu: follow it at once
  window.addEventListener('keydown', onKey); window.addEventListener('keyup', onAny); window.addEventListener('pointerup', onAny);
  const timer = setInterval(apply, 200);
  apply();
  return { col, mid, touch2, toggle, apply, adopt, stack, wake, get calm() { return calm; }, get hidden() { return hidden; }, get applied() { return applied; },
    dispose() { clearInterval(timer); clearTimeout(noteT); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onAny); window.removeEventListener('pointerup', onAny); note.remove(); touch2.remove(); if (narrowQ && narrowQ.removeEventListener) narrowQ.removeEventListener('change', stack); document.body.classList.remove('tw-nohud', 'tw-panel', 'tw-stopped', 'tw-menu', 'tw-fpsview'); } };
}
