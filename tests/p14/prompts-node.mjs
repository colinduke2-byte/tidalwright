// Phase 14 (C17): one list of plain prompts. No layer keeps its own copy of the plain "ways on and off the boat" prompts; they all
// ask prompts.js. Reads the source (node only).
//   node --import ./tests/zone/on-index.mjs tests/p14/prompts-node.mjs
import { readdirSync, readFileSync } from 'node:fs';
const root = new URL('../../', import.meta.url);
const { PLAIN_PROMPTS, isPlainPrompt } = await import('../../prompts.js');
let fails = 0;
const ok = (n, c, d = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d ? '  ' + d : ''}`); };
ok('the list holds the five plain prompts', PLAIN_PROMPTS.length === 5 && ['E step ashore', 'E board the boat', 'E leave the helm'].every((p) => PLAIN_PROMPTS.includes(p)));
ok('nothing and a plain prompt are plain; a seat, the hatch and a fitting are not', isPlainPrompt('') && isPlainPrompt(undefined) && isPlainPrompt('E step ashore') && !isPlainPrompt('E go below') && !isPlainPrompt('E take the helm'));
ok('a layer\'s own line can be added', isPlainPrompt('E set a pot over the side', 'E set a pot over the side'));
const files = readdirSync(root).filter((f) => f.endsWith('.js') && f !== 'prompts.js' && f !== 'player.js');   // (player.js makes the prompts; every other layer only asks)
const bad = [];
for (const f of files) {
  const lines = readFileSync(new URL(f, root), 'utf8').split('\n');
  lines.forEach((l, i) => {
    if (/^\s*\/\//.test(l)) return;
    // a comparison against two or more of the plain prompts on one line is a private copy of the list
    const hits = ['E jump overboard', 'E climb down the ladder', 'E leave the helm', 'E step ashore', 'E board the boat'].filter((p) => l.includes(`'${p}'`) || l.includes(p + '|') || l.includes('|' + p)).length;
    if (hits >= 2 && !/PLAIN_PROMPTS/.test(l)) bad.push(`${f}:${i + 1}`);
  });
}
ok('no layer keeps its own copy of the list', bad.length === 0, bad.join(' '));
const users = ['shipsboat', 'wildlife', 'traders', 'rescues', 'encounters', 'pet', 'ownership', 'cabins', 'seacaves'];
for (const u of users) ok(`${u}.js uses isPlainPrompt`, /isPlainPrompt\(/.test(readFileSync(new URL(`${u}.js`, root), 'utf8')));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
