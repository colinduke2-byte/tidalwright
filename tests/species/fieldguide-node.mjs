// Field guide check: docs/drafts/fieldguide.md against the game's own data, read through the game's modules (no browser):
// journal.js speciesInfo (what the encyclopedia shows), fight.js rodCatchable, netCatchable and ruleOf (how it is taken and
// whether it may be kept). Every species, far coral ones included, has one section; its "In the game" line says what the
// data says; far coral species say they are out of the home sea; the text keeps the guide's rules (no contractions or
// exclamation marks, British spelling, one quoted remark).
//   node tests/species/fieldguide-node.mjs              check, exit 1 on any problem
//   node tests/species/fieldguide-node.mjs --names=A,B  only these sections
//   node tests/species/fieldguide-node.mjs --lines      print the data line the game gives each species
import fs from 'node:fs';
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MAIN = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(ROOT + 'vendor/three.module.js').href)}, shortCircuit: true }; return n(s, c); }`));
globalThis.document ??= undefined; globalThis.window ??= undefined;
const S = await import(pathToFileURL(ROOT + 'sealife.js').href);
const J = await import(pathToFileURL(ROOT + 'journal.js').href);
const F = await import(pathToFileURL(ROOT + 'fight.js').href);
const FAR = (await import(pathToFileURL(ROOT + 'fishrig.js').href)).resolveAll((await import(pathToFileURL(ROOT + 'species/index.js').href)).FAR_CORAL);
const only = (process.argv.find((a) => a.startsWith('--names=')) || '').slice(8).split(',').filter(Boolean);
const ZN = { reef: 'reefs', kelp: 'kelp', open: 'open water', deep: 'deep water', wreck: 'wrecks', flats: 'flats' };
const n3 = (x) => String(+(+x).toFixed(3));
export function dataLine(sp) {
  const I = J.speciesInfo(sp);
  const p = [(sp.zones || []).map((z) => ZN[z] || z).join(', ')];
  if (I.depth) p.push(`${n3(I.depth[0])} to ${n3(I.depth[1])} m`);
  if (I.time !== 'any') p.push(I.time);
  p.push(I.rarity, `${n3(I.size[0])} to ${n3(I.size[1])} m long`);
  const c = sp.catch || {};   // the spear skips protected species (player.js isProtected), whatever catch.spear says
  const how = [F.rodCatchable(sp) && 'rod', c.spear && !I.prot && 'spear', c.hand && 'hand', c.trap && 'trap',
    F.netCatchable(sp, 'c') && 'cast net', F.netCatchable(sp, 'd') && 'night dip net', F.netCatchable(sp, 'h') && 'aquarium hand net'].filter(Boolean);
  const list = (a) => (a.length === 1 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
  const rule = F.ruleOf(sp);
  const price = I.typicalPrice ? `; about ${I.typicalPrice} coin${I.typicalPrice === 1 ? '' : 's'}` : '';
  // wildlife.js never keeps a speared fish alive, so the aquarium wording says so where the spear is listed.
  const tank = 'let go, or kept alive for the aquarium' + (how.includes('spear') ? ' unless speared' : '');
  const RULE = { release: 'release only: measured, photographed and let go', aquarium: 'never sold: ' + tank };
  let tail;
  if (!how.length) tail = I.prot ? 'protected, cannot be caught' : 'every catch method is off, so it is seen but cannot be caught';
  // The journal page calls it protected (I.prot, also by family), but the catch code goes by fight.js ruleOf and the methods.
  else if (I.prot && rule !== 'keep') tail = `protected: ${list(how)} only, then ${rule === 'aquarium' ? tank : 'measured, photographed and let go'}`;
  else if (I.prot) tail = `${list(how)}${price}, though the journal page calls it protected`;
  else if (RULE[rule]) tail = `${list(how)}; ${RULE[rule]}`;
  else tail = list(how) + price;
  return { head: p, tail, I };
}
if (!MAIN) { /* imported as a library: export dataLine only */ }
const all = [...S.ALL_SPECIES.map((s) => ({ s, far: false })), ...FAR.map((s) => ({ s, far: true }))];
if (MAIN && process.argv.includes('--lines')) { for (const { s, far } of all) { const d = dataLine(s); console.log(`${s.name} | ${s.id} | ${far ? 'FAR ' : ''}${s.lake ? 'LAKE ' : ''}In the game: ${d.head.join('; ')}; ${d.tail}.`); } process.exit(0); }
if (MAIN) {
const text = fs.readFileSync(ROOT + 'docs/drafts/fieldguide.md', 'utf8');
let bad = 0, ok = 0;
const secs = {}; let cur = null; const order = [];
for (const l of text.split('\n')) { const m = l.match(/^### (.+)$/); if (m) { cur = m[1]; if (secs[cur]) { console.log('DUPLICATE', cur); bad++; } secs[cur] = []; order.push(cur); } else if (cur) secs[cur].push(l); }
const byName = Object.fromEntries(all.map((x) => [x.s.name, x]));
for (const n of only) if (!secs[n]) { bad++; console.log('NO SECTION for --names entry', n); }
for (const { s } of all) if (!secs[s.name]) { bad++; console.log('MISSING', s.name); }
for (const name of order) if (!byName[name]) { bad++; console.log('NOT A SPECIES', name); }
for (const name of order) {
  if (only.length && !only.includes(name)) continue;
  const x = byName[name]; if (!x) continue; const ls = secs[name], sp = x.s;
  const probs = [];
  const ig = ls.find((l) => l.startsWith('In the game: '));
  const d = dataLine(sp);
  if (!ig) probs.push('no In the game line');
  else {
    const body = ig.slice(13).replace(/\.$/, '');
    const want = sp.lake ? null : d.head.join('; ') + '; ' + d.tail;
    if (sp.lake) { if (!/crater lake/.test(body)) probs.push('crater lake species not marked'); }
    else if (body !== want && !body.startsWith(want + '; ') && !body.startsWith(want + '. ')) probs.push(`data line:\n    has  ${body}\n    want ${want}`);
  }
  const isl = ls.filter((l) => l.startsWith('In the islands: ')).join(' ');
  if (x.far && !/far coral/i.test(isl)) probs.push('far coral species: needs an "In the islands:" line saying it is kept for the far coral chain');
  for (const k of ['Field note: ', 'Photo tip: ', 'Remark: ', 'Safety: ', 'Sources: ']) if (ls.filter((l) => l.startsWith(k)).length !== 1) probs.push(`needs one "${k.trim()}" line`);
  for (const l of ls) {
    if (l.startsWith('Sources:')) continue;
    if (/!/.test(l)) probs.push('exclamation: ' + l.slice(0, 70));
    if (/[A-Za-z](n't|'re|'ll|'ve|'d|'m)\b|\b(it's|that's|there's|here's|what's|let's|he's|she's|who's|where's)\b|\b(the )?\w+'s (been|got|there|here|clear|still|not|in|on|out|up|gone|just|all|a|the)\b/i.test(l.replace(/^In the game: .*/, ''))) probs.push('contraction: ' + l.slice(0, 90));
    if (/\b(color|colors|colored|coloration|center|behavior|favorite|gray)\b/i.test(l.replace(/Gray whale/g, ''))) probs.push('US spelling: ' + l.slice(0, 90));
  }
  const rm = ls.find((l) => l.startsWith('Remark: '));
  if (rm && !/^Remark: "[^"]+"$/.test(rm)) probs.push('remark is not one quoted line: ' + rm.slice(0, 90));
  if (probs.length) { bad++; console.log(`${name}:\n  ` + probs.join('\n  ')); } else ok++;
}
const head = text.split('\n')[2];
const m = head.match(/Written so far: (\d+) species.*The full guide is (\d+) species/);
if (!m || +m[1] !== order.length || +m[2] !== all.length) { bad++; console.log(`HEADER counts: says ${m?.[1]}/${m?.[2]}, has ${order.length} sections for ${all.length} species`); }
console.log(`\n${order.length} sections, ${all.length} species (${FAR.length} far coral); ${ok} clean, ${bad} problems`);
process.exitCode = bad ? 1 : 0;
}
