// Writes barks-data.js from docs/drafts/phase9-town-barks.md (the checked draft), so the game's lines are the draft's, letter for letter.
//   node tests/barks/gen-data.mjs          rewrite barks-data.js
//   import { source } from './gen-data.mjs' (tests/barks/node.mjs fails while barks-data.js is out of date)
import fs from 'node:fs';
const ROOT = new URL('../../', import.meta.url);
const ROLE_OF = { 'Harbourmaster': 'harbourmaster', 'Fishmonger': 'fishmonger', 'Boatwright': 'boatwright', 'Net mender': 'netmender', 'Market grower': 'grower',
  'Ice-house keeper': 'icehouse', 'Ferry hand': 'ferryhand', 'Retired diver': 'diver', 'Child on the quay': 'child', 'Dr Quayle': 'quayle' };
const SIT_OF = { 'Any time': 'any', 'Dawn': 'dawn', 'Midday': 'midday', 'Dusk': 'dusk', 'Night': 'night', 'Calm': 'calm', 'Fresh breeze': 'breeze', 'Rain': 'rain',
  'Storm warning': 'storm', 'New boat': 'newboat', 'Big catch': 'bigcatch', 'Rescued crew': 'rescue' };
export function parse() {
  const md = fs.readFileSync(new URL('docs/drafts/phase9-town-barks.md', ROOT), 'utf8');
  const out = {}; let role = null;
  for (const raw of md.split('\n')) {
    const h = /^## (.+)$/.exec(raw);
    if (h) { role = ROLE_OF[h[1].trim()] ?? null; if (role) out[role] = {}; continue; }
    const r = /^\| (.+?) \| (.+?) \|$/.exec(raw);
    if (!role || !r || !(r[1] in SIT_OF)) continue;
    (out[role][SIT_OF[r[1]]] ||= []).push(r[2].trim());
  }
  return out;
}
export function source() {
  const d = parse();
  return '// Tidewright Phase 7 town barks: the checked text of docs/drafts/phase9-town-barks.md, written by tests/barks/gen-data.mjs. Do not edit by hand:\n'
    + '// change the draft and run the generator again (tests/barks/node.mjs fails while this file is out of date).\n'
    + '//   ROLES    the ten roles, in the draft\'s order\n//   SITS     the twelve situations\n//   BARKS    BARKS[role][situation] = the lines (each 14 words or fewer)\n'
    + `export const ROLES = ${JSON.stringify(Object.keys(d))};\n`
    + `export const SITS = ${JSON.stringify(Object.values(SIT_OF))};\n`
    + 'export const BARKS = {\n' + Object.entries(d).map(([r, s]) => `  ${r}: {\n` + Object.entries(s).map(([k, v]) => `    ${k}: ${JSON.stringify(v)},\n`).join('') + '  },\n').join('') + '};\n';
}
if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  fs.writeFileSync(new URL('barks-data.js', ROOT), source());
  const d = parse(); console.log(`barks-data.js: ${Object.keys(d).length} roles, ${Object.values(d).reduce((a, s) => a + Object.values(s).flat().length, 0)} lines`);
}
