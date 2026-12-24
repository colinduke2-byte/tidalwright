// node tests/ui/panels-wired.mjs : every module that exposes an isOpen panel is wired into index.html's panelOpen (the HUD and the
// other panels read it) and into the pause menu's canOpen check, so a new panel cannot be forgotten. Node only, no browser.
import { readFileSync, readdirSync } from 'node:fs';
const ROOT = new URL('../../', import.meta.url).pathname;
const html = readFileSync(ROOT + 'index.html', 'utf8');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };

// module file -> the handle index.html uses (window.__tw.<name> or a local const)
const PANELS = {
  'char-ui.js': 'charLooks', 'contests.js': 'contests', 'cooking.js': 'cooking', 'cooptrade.js': 'coopTrade', 'crafting.js': 'crafting', 'creative.js': 'creative',
  'home.js': 'home', 'homestead-ui.js': 'homesteadPage', 'inventory-ui.js': 'inv', 'journal.js': 'journal', 'lobby-ui.js': 'lobby', 'map.js': 'map', 'market.js': 'market',
  'missions.js': 'missions', 'regatta.js': 'regatta', 'settlers.js': 'settlers', 'shipyard.js': 'yard', 'skills.js': 'skills', 'town.js': 'town',
  'trade-ui.js': 'trade', 'traders.js': 'traders', 'travel.js': 'travel',
};
// modules with an isOpen that is not a panel of its own: the pause menu itself, its settings gear, the story card (it sits on the
// journal and ruins), the tackle picker (a hold-T wheel); and the three that lie over a panel already counted, checked below.
const EXEMPT = new Set(['menu.js', 'settings.js', 'story.js', 'tackle-look.js', 'beta.js', 'whatsnew-ui.js', 'worldchart.js']);
const src = (f) => readFileSync(ROOT + f, 'utf8');
for (const f of ['beta.js', 'whatsnew-ui.js']) ok(`${f}: lies over the pause menu (held still, hidden) and takes every key while open`, /menu\.suspend = true/.test(src(f)) && /stopImmediatePropagation\(\)/.test(src(f)));
ok("whatsnew-ui.js: opened on its own after the title, it holds the pause itself", /pauseHold\(state, 'whatsnew'/.test(src('whatsnew-ui.js')));
ok('worldchart.js: only opens with the map open under it, which panelOpen and canOpen read', /!map\.isOpen && !map\.open\(\)/.test(src('worldchart.js')));

const panelOpen = (html.match(/const panelOpen = [^\n]*/) || [''])[0];
const menuLine = (html.match(/const menu = createMenu\([^\n]*/) || [''])[0];
ok('index.html has panelOpen and the menu canOpen', panelOpen.length > 0 && menuLine.length > 0);

const exposing = [];
const scan = (dir, prefix = '') => { for (const f of readdirSync(ROOT + dir)) {
  if (!f.endsWith('.js')) continue;
  const src = readFileSync(ROOT + dir + f, 'utf8');
  // (a key or shorthand being handed out, never a read of someone else's: hud.js `m ? !!m.isOpen : ...` is not a panel)
  if (/get isOpen\s*\(\)|(?<!\.)\bisOpen\s*:\s*\(?|(?<!\.)\bisOpen\s*,\s*[a-z]/.test(src) || /return \{[^\n]*\bget isOpen\b/.test(src)) exposing.push(prefix + f);
} };
scan('');
for (const f of exposing) {
  if (EXEMPT.has(f)) continue;
  ok(`${f}: is a known panel (add it to PANELS in this test and wire it, or exempt it with a reason)`, !!PANELS[f]);
}
for (const [f, h] of Object.entries(PANELS)) {
  ok(`${f}: still exposes isOpen`, exposing.includes(f));
  // either `<h>.isOpen` / `<h>?.isOpen` as a local, or `window.__tw?.<h>?.isOpen`
  const re = new RegExp(`(?:\\b|__tw\\??\\.)${h}\\)?\\??\\.isOpen`);
  ok(`${h} (${f}) is in panelOpen`, re.test(panelOpen) || (h === 'inv' && /\binv\.isOpen/.test(panelOpen)));
  ok(`${h} (${f}) is in the menu's canOpen`, re.test(menuLine) || re.test(html.slice(html.indexOf(menuLine), html.indexOf(menuLine) + menuLine.length)));
}
process.exit(fails ? 1 : 0);
