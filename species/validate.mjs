// Species data check. Run from the repo root:  node species/validate.mjs [file.js ...] [--list] [--quiet]
//   Checks every entry in species/*.js (through species/index.js): required fields and their ranges, unique ids,
//   catch and protection rules, that the rig resolves (plan, fins, palette, patterns) and that the mesh builds with
//   no bad numbers, triangles per level of detail within budget, and the triangle load each species puts on a view.
//   With file names, only problems in those files are listed (ids are still checked against every file).
//   --list prints a table of every species (triangles near/far, instances, load). Exit code 1 when there are errors.
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join, basename } from 'node:path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const THREE_URL = pathToFileURL(join(ROOT, 'vendor/three.module.js')).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(THREE_URL)}, shortCircuit: true }; return n(s, c); }`));
const R = await import(pathToFileURL(join(ROOT, 'fishrig.js')).href);
const { default: HOME_DATA, FAR_CORAL, NORTH, GROUP_OF, GROUPS } = await import(pathToFileURL(join(ROOT, 'species/index.js')).href);
// Phase 12 (1.4): the far coral species (out of the home list) are checked too. They live in another sea, so they are left out of
// the home zone loads below.
const DATA = [...HOME_DATA, ...FAR_CORAL, ...NORTH], FAR_IDS = new Set([...FAR_CORAL, ...NORTH].map((e) => e.id));

const args = process.argv.slice(2), LIST = args.includes('--list'), QUIET = args.includes('--quiet');
const files = args.filter((a) => !a.startsWith('--')).map((f) => basename(f, '.js'));
// Triangle budgets per level of detail (near mesh, far mesh) and per-species view load (instances x triangles).
const BUDGET = { 0: [650, 280], 1: [1400, 420], 2: [2400, 520] };
const LOAD_MAX = 50000, ZONE_LOAD_WARN = 300000;
const KNOWN = new Set([...R.DATA_KEYS, 'rise', 'encounter', 'where', 'lake', 'lakeWeight', 'journal']);   // journal: species/journal-notes.js   // lake, lakeWeight: islands-extra/crater-species.js
const HEX = /^#[0-9a-fA-F]{6}$/;
const errors = [], warns = [];
const mine = (id) => !files.length || files.includes(GROUP_OF[id]);
const err = (id, m) => { if (mine(id)) errors.push(`${GROUP_OF[id] ?? '?'}.js  ${id}: ${m}`); };
const warn = (id, m) => { if (mine(id)) warns.push(`${GROUP_OF[id] ?? '?'}.js  ${id}: ${m}`); };
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const pair = (v) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]) && v[0] <= v[1];

// ---- 1. fields (on the data as written, after `like`)
const byId = new Map();
for (const e of DATA) {
  if (typeof e.id !== 'string' || !/^[a-z][a-z0-9-]{1,30}$/.test(e.id)) { errors.push(`${GROUP_OF[e.id] ?? '?'}.js  ${JSON.stringify(e.id)}: id must be lowercase letters, digits or '-', 2 to 31 characters.`); continue; }
  if (byId.has(e.id)) { const where = Object.entries(GROUPS).filter(([, l]) => l.some((x) => x.id === e.id)).map(([g]) => g + '.js');
    errors.push(`${where.join(', ')}  ${e.id}: the id is used more than once (${where.join(' and ')}). Ids must be unique across all files.`); }
  byId.set(e.id, e);
}
const flat = (e) => { if (!e.like) return e; const b = byId.get(e.like); if (!b) return e; const { like, ...rest } = e; return R.mergeData({ ...flat(b), facts: undefined, latin: undefined }, rest); };
for (const e0 of DATA) {
  const id = e0.id; if (typeof id !== 'string') continue;
  if (e0.like && !byId.has(e0.like)) { err(id, `like "${e0.like}" names no species.`); continue; }
  const e = flat(e0);
  for (const k of Object.keys(e0)) if (!KNOWN.has(k)) warn(id, `unknown field "${k}" (a typo?). It is passed through to the game as is.`);
  if (typeof e.name !== 'string' || !/^[A-Z]/.test(e.name) || e.name.length > 40) err(id, 'name must be plain text starting with a capital letter (sentence case), at most 40 characters.');
  if (typeof e0.latin !== 'string' || !/^[A-Z][a-z]+( [a-z.-]+)*$/.test(e0.latin)) warn(id, 'latin should be the scientific name, e.g. "Lutjanus campechanus".');
  if (!Array.isArray(e.zones) || !e.zones.length || e.zones.some((z) => !R.ZONE_KINDS.includes(z))) err(id, `zones must list one or more of: ${R.ZONE_KINDS.join(', ')}.`);
  if (!pair(e.depth) || e.depth[0] < 0 || e.depth[1] > 300 || e.depth[1] <= e.depth[0]) err(id, 'depth must be [min, max] metres below the surface, 0 <= min < max <= 300.');
  if (!R.TIMES.includes(e.time)) err(id, `time must be one of: ${R.TIMES.join(', ')}.`);
  if (!R.RARITIES.includes(e.rarity)) err(id, `rarity must be one of: ${R.RARITIES.join(', ')}.`);
  if (e.rarity === 'legendary') warn(id, 'legendary species never turn up on their own: they need a condition in rarity.js LEGENDS (ask the lead).');
  if (!pair(e.size) || e.size[0] <= 0.005 || e.size[1] > 30 || e.size[1] / e.size[0] > 4 || e.size[1] === e.size[0]) err(id, 'size must be [min, max] adult length in metres, min > 0.5 cm, max <= 30 m, max at most 4 x min.');
  if (!isNum(e.weightK) || e.weightK <= 0 || e.weightK > 400) err(id, 'weightK must be a number > 0 (kg = weightK x length^3; bony fish about 13).');
  else if (pair(e.size)) { const kg = e.weightK * ((e.size[0] + e.size[1]) / 2) ** 3; if (kg > 40000) warn(id, `typical weight ${kg.toFixed(0)} kg looks too heavy; check weightK.`); }
  if (!R.BEHAVIOURS[e.behaviour]) err(id, `behaviour must be one of: ${Object.keys(R.BEHAVIOURS).join(', ')}.`);
  if (e.school != null && (!pair(e.school.size) || e.school.size[0] < 1 || e.school.size[1] > 400)) err(id, 'school must be null or { size: [min, max] } with 1 <= min <= max <= 400.');
  if (e.behaviour === 'school' && !e.school) err(id, 'behaviour "school" needs school: { size: [min, max] }.');
  if (e.protected != null && e.protected !== false && e.protected !== true && typeof e.protected !== 'string') err(id, 'protected must be false, true or the message shown when someone tries to take it.');
  if (typeof e.protected === 'string' && !/^[A-Z].*\.$/.test(e.protected)) err(id, 'the protected message must be a plain sentence ending with a full stop.');
  const C = e.catch;
  if (!C || typeof C !== 'object') err(id, 'catch must be { spear, rod, hand, trap, lures }.');
  else {
    for (const m of R.CATCH_METHODS) if (typeof C[m] !== 'boolean') err(id, `catch.${m} must be true or false.`);
    const prot = !!e.protected, any = R.CATCH_METHODS.some((m) => C[m]);
    if (prot && any) err(id, 'a protected species cannot be caught: set every catch method to false.');
    if (!prot && C.spear === false && R.SEALIFE_BEHAVIOURS.includes(e.behaviour)) err(id, 'the spear can hit any animal sealife swims; mark it protected (with a message) instead of spear: false.');
    const L = C.lures;
    if (Array.isArray(L)) { if (L.some((l) => !R.LURE_NAMES.includes(l))) err(id, `lures must come from: ${R.LURE_NAMES.join(', ')}.`); }
    else if (L && typeof L === 'object') { for (const [k, v] of Object.entries(L)) if (!R.LURE_NAMES.includes(k) || !isNum(v) || v < 0 || v > 2) err(id, `lures.${k} must be a bait or lure name with a liking from 0 to 2.`); }
    else err(id, 'catch.lures must be a list (favourite first) or { lure: liking }; [] when it is not caught on a rod.');
    if (C.rod && !(Array.isArray(L) ? L.length : L && Object.keys(L).length)) err(id, 'catch.rod is true but no lures are listed.');
    if (C.weight != null && (!isNum(C.weight) || C.weight < 0 || C.weight > 2)) err(id, 'catch.weight (rod bite share) must be 0..2.');
    if (any && !prot && e.price == null) err(id, 'a species that can be caught needs a price { base, perKg }.');
  }
  if (e.price != null && !(isNum(e.price) && e.price >= 0) && !(isNum(e.price.base) && isNum(e.price.perKg) && e.price.base >= 0 && e.price.perKg >= 0)) err(id, 'price must be null, a number (per kg) or { base, perKg }.');
  if (!Array.isArray(e0.facts) || e0.facts.length < 2 || e0.facts.length > 3) err(id, 'facts must be 2 or 3 short sentences of its own (not inherited through like).');
  else for (const f of e0.facts) if (typeof f !== 'string' || !/^[A-Z0-9"'].*[.]$/.test(f) || f.length > 170 || f.includes('!')) err(id, `fact "${String(f).slice(0, 40)}..." must be one or two plain sentences, capital first, full stop last, no "!", at most 170 characters.`);
  if (!e.body || !R.PLANS[e.body.plan]) err(id, `body.plan must be one of: ${Object.keys(R.PLANS).join(', ')}.`);
  const cols = []; const walk = (v, p) => { if (typeof v === 'string' && v.startsWith('#')) cols.push([p, v]); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p + '.' + k); };
  walk(e.body, 'body'); for (const [p, v] of cols) if (!HEX.test(v)) err(id, `${p} colour "${v}" must be #rrggbb.`);
}

// ---- 2. resolve and build
const runtime = [];
for (const e of byId.values()) {   // each entry on its own (with its like chain), so one bad entry does not hide the rest
  const chain = [e]; for (let b = e; b.like && byId.has(b.like) && chain.length < 9; ) { b = byId.get(b.like); chain.push(b); }
  try { runtime.push(R.resolveAll(chain)[0]); } catch (x) { err(e.id, x.message.replace(/^Species "[^"]+": /, '')); }
}
const rows = [], zoneLoad = {}, looks = new Map();
for (const sp of runtime) {
  const id = sp.id;
  try {
    const g = R.buildSpeciesGeometry(sp), lo = R.buildSpeciesGeometry(sp, true);
    for (const geo of [g, lo]) { const p = geo.getAttribute('position').array; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) throw new Error('the mesh has bad numbers (NaN); check shape stations and fin sizes.'); }
    const tn = g.index.count / 3, tf = lo.index.count / 3, det = sp.detail ?? 1, [bn, bf] = BUDGET[det] ?? BUDGET[1];
    if (tn > bn) err(id, `${tn} triangles at detail ${det}; the budget is ${bn}. Use fewer fins, spines or arms (or a lower detail).`);
    if (det === 0 && tf > bf) err(id, `the far mesh has ${tf} triangles; the budget is ${bf}.`);
    R.buildSpeciesMesh(sp, 1).geometry.dispose(); g.dispose(); lo.dispose();
    const sim = R.SEALIFE_BEHAVIOURS.includes(sp.behaviour), n = sim ? sp.beh.groups * sp.beh.count : 0;
    const load = n * (det === 0 ? tf : tn) * (sp.length >= 1 ? 2 : 1);   // big animals also draw in the shadow pass
    if (load > LOAD_MAX) err(id, `${n} animals x ${det === 0 ? tf : tn} triangles = ${load} per view; keep it under ${LOAD_MAX} (smaller groups or school).`);
    if (sim && !FAR_IDS.has(id)) for (const z of sp.zones) zoneLoad[z] = (zoneLoad[z] ?? 0) + load * (sp.rarity === 'common' ? 1 : sp.rarity === 'uncommon' ? 0.5 : 0.15);
    rows.push([id, GROUP_OF[id], sp.body.plan ?? DATA.find((d) => d.id === id)?.body?.plan, det, tn, tf, n, load, sp.behaviour]);
    const key = JSON.stringify([DATA.find((d) => d.id === id)?.body?.plan, sp.color.dorsal, sp.color.flank, Object.keys(sp.color).sort()]);
    if (looks.has(key)) warn(id, `looks the same as "${looks.get(key)}" (same plan, colours and patterns). Change the palette or pattern so players can tell them apart.`);
    else looks.set(key, id);
  } catch (ex) { err(id, ex.message); }
}
for (const [z, l] of Object.entries(zoneLoad)) if (l > ZONE_LOAD_WARN) warns.push(`zone ${z}: about ${Math.round(l / 1000)}k triangles of sea life in a typical view (weighted by rarity); over ${ZONE_LOAD_WARN / 1000}k, tell the lead.`);

if (LIST) {
  console.log('id'.padEnd(20), 'file'.padEnd(12), 'plan'.padEnd(10), 'det', 'tris', ' far', '  n', '   load', 'behaviour');
  for (const r of rows) console.log(String(r[0]).padEnd(20), String(r[1]).padEnd(12), String(r[2]).padEnd(10), String(r[3]).padStart(3), String(r[4]).padStart(4), String(r[5]).padStart(4), String(r[6]).padStart(3), String(r[7]).padStart(7), r[8]);
}
const sim = runtime.filter((s) => R.SEALIFE_BEHAVIOURS.includes(s.behaviour)).length;
if (!QUIET) for (const w of warns) console.log('warning ' + w);
for (const e of errors) console.log('ERROR   ' + e);
console.log(`${runtime.length} species (${sim} swum by sealife, ${runtime.length - sim} handled elsewhere) in ${new Set(Object.values(GROUP_OF)).size} files, ${FAR_IDS.size} of them the far coral chain's; `
  + `home zone load ${Object.entries(zoneLoad).map(([z, l]) => z + ' ' + Math.round(l / 1000) + 'k').join(', ')}. `
  + (errors.length ? `${errors.length} error(s).` : 'No errors.') + (warns.length ? ` ${warns.length} warning(s).` : ''));
process.exit(errors.length ? 1 : 0);
