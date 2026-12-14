// Node check: cold-water animals stay in the cold kelp water (Phase 9, workstream F; Colin: kelp and cold-water animals
// only in the cold regions). Run from the repo root: node --import ./tests/reef/register.mjs tests/reeffish/cold-node.mjs
//   1. a young seal in trouble only turns up near Stillwater Rock (the kelp zone), never on the home sea's shores
//   2. the seal and sea lion species live only in the kelp zone
//   3. the chart calls the kelp forest cold water
import { readFileSync } from 'node:fs';
const { rescuesFor, RESCUE_BY_ID } = await import('../../wildlife.js');
const { ZONES, ISLANDS, zoneAt } = await import('../../atlas.js');
const { default: SPECIES } = await import('../../species/index.js');
let bad = 0; const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };
const kelp = ZONES.find((z) => z.kind === 'kelp');
if (!RESCUE_BY_ID.seal?.cold) fail('the young seal rescue is not marked cold');
const home = ISLANDS.filter((I) => zoneAt(I.x, I.z).kind !== 'kelp');
for (const I of home) if (rescuesFor(I.x + I.r, I.z).some((K) => K.cold)) fail(`a cold-water rescue can turn up at ${I.name}`);
if (!rescuesFor(kelp.x + 120, kelp.z).some((K) => K.id === 'seal')) fail('no seal rescue in the kelp water');
if (rescuesFor(0, 0).length !== rescuesFor(kelp.x, kelp.z).length - 1) fail('the home reef lost a warm-water rescue');
console.log(`islands outside the kelp water: ${home.length}; rescues at home ${rescuesFor(0, 0).length}, at Stillwater Rock ${rescuesFor(kelp.x, kelp.z).length}`);
for (const id of ['seal', 'sealion']) { const s = SPECIES.find((x) => x.id === id); if (!s) { fail(`species ${id} missing`); continue; } if ((s.zones ?? []).some((z) => z !== 'kelp')) fail(`${id} lives outside the kelp zone: ${s.zones}`); }
const map = readFileSync(new URL('../../map.js', import.meta.url), 'utf8');
if (!/COLD_KINDS = new Set\(\['kelp'\]\)/.test(map) || !/zoneTitle\(Z\), toX/.test(map)) fail('the chart does not call the kelp forest cold water');
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
