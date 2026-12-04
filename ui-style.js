// Tidewright: the one style the menus share with the on-screen display (hud.js). The bag (inventory-ui.js) and the journal
// (journal.js) read their colours, corner radius, spacing, type sizes, buttons, tabs and focus ring from here, so a change
// to the display's HUD_STYLE reaches them too. Nothing here touches the page by itself.
//
//   import { UI, UI_VARS, UI_BASE_CSS } from './ui-style.js';
//   UI.radius                  -> 10 (the display's corner radius, px)
//   UI_VARS                    -> '--ui-panel: ...; --ui-radius: 10px; ...' (put it in the root rule of a menu)
//   UI_BASE_CSS('.my-root')    -> shared rules for .ui-btn, .ui-tab, .ui-field and the focus ring, scoped to .my-root
import * as HUD from './hud.js';

// The display's values; the fallbacks are the same numbers, written down in case hud.js changes its export.
const H = HUD.HUD_STYLE ?? {};
export const UI = Object.freeze({
  panel: H.panel ?? 'rgba(8, 30, 46, 0.72)',
  panelMenu: 'rgba(8, 30, 46, 0.92)',            // the same colour, firmer, for a menu that covers the game
  blur: H.blur ?? 4,
  radius: H.radius ?? 10,
  radiusSmall: 7,                                // buttons, tabs, rows inside a panel
  gap: H.gap ?? 8,
  padY: H.padY ?? 10, padX: H.padX ?? 12,
  edge: H.edge ?? 16,
  fontSize: H.fontSize ?? 12.5, lineHeight: H.lineHeight ?? 1.45,
  fontSizeMenu: 13, fontSizeSmall: 11.5, fontSizeStrong: 15, fontSizeTitle: 18,   // the type scale: small label, body (13 in menus that are read), key number, page title
  fontFamily: H.fontFamily ?? 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  ink: H.ink ?? '#eaf7ff', quiet: H.quiet ?? '#a9cbe0', accent: H.accent ?? '#ffd27a', warn: H.warn ?? '#ffb4a0',
  good: '#8fe3b0',
  line: 'rgba(255, 255, 255, 0.08)',             // hairlines and quiet fills
  fill: 'rgba(255, 255, 255, 0.07)',             // buttons and cards at rest
  fillHover: 'rgba(255, 255, 255, 0.15)',
  on: 'rgba(255, 210, 122, 0.22)',               // the chosen tab or tool
  onLine: 'rgba(255, 210, 122, 0.5)',
  focus: '#ffd27a',
});

export const UI_VARS = `--ui-panel: ${UI.panel}; --ui-panel-menu: ${UI.panelMenu}; --ui-radius: ${UI.radius}px; --ui-radius-s: ${UI.radiusSmall}px; --ui-gap: ${UI.gap}px;
  --ui-pad: ${UI.padY}px ${UI.padX}px; --ui-ink: ${UI.ink}; --ui-quiet: ${UI.quiet}; --ui-accent: ${UI.accent}; --ui-warn: ${UI.warn}; --ui-good: ${UI.good};
  --ui-line: ${UI.line}; --ui-fill: ${UI.fill}; --ui-fill-hover: ${UI.fillHover}; --ui-on: ${UI.on}; --ui-on-line: ${UI.onLine}; --ui-focus: ${UI.focus};`;

/** Shared rules, scoped under `root` (a selector). Buttons .ui-btn, tabs .ui-tab (.on is the chosen one), fields .ui-field,
 *  and one focus ring (2 px accent, 2 px away) for everything that can take focus. */
export function UI_BASE_CSS(root) {
  return `
${root} .ui-btn, ${root} .ui-tab, ${root} .ui-field { appearance: none; border: 0; margin: 0; font: inherit; color: var(--ui-ink); cursor: pointer; min-width: 0;
  border-radius: var(--ui-radius-s); background: var(--ui-fill); padding: 5px 10px; line-height: 1.3; }
${root} .ui-btn:hover, ${root} .ui-field:hover { background: var(--ui-fill-hover); }
${root} .ui-btn[disabled] { opacity: .4; cursor: default; }
${root} .ui-tab { color: var(--ui-quiet); background: transparent; white-space: nowrap; padding: 6px 12px; }
${root} .ui-tab:hover { background: var(--ui-fill); color: var(--ui-ink); }
${root} .ui-tab.on { background: var(--ui-on); color: var(--ui-ink); box-shadow: inset 0 0 0 1px var(--ui-on-line); }
${root} .ui-field { cursor: text; }
${root} select.ui-field { cursor: pointer; }
${root} :is(.ui-btn, .ui-tab, .ui-field):focus-visible, ${root} :focus-visible { outline: 2px solid var(--ui-focus); outline-offset: 2px; }
`;
}
