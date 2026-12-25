// Builders cut into steps still build all of it. A generator called without yield* does nothing and says nothing: once that took the hull off the
// lampboat and the cod out of the net loft, and no test saw it.
//   node --import ./tests/zone/on-index.mjs tests/perf2/steps-node.mjs
import { readFileSync } from 'fs';
import { execSync } from 'child_process';
const N = await import('../../npcboats.js'), T = await import('../../tradeboats.js');
let bad = 0; const ok = (c, s) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', s); };
const end = (g) => { let r = g.next(); while (!r.done) r = g.next(); return r.value; };
// corners of each boat, near, middle and far (a boat that is changed on purpose gets new numbers here)
const HAVE = JSON.parse(readFileSync(new URL('./steps-boats.json', import.meta.url)));
for (const k of Object.keys(N.MAKE)) for (const l of k === 'tug' ? [0] : [0, 1, 2]) { const n = N.craftGeo(k, { hull: '#4f9fb5', trim: '#e9dfc4', seed: 3 }, l).geo.attributes.position.count, w = HAVE[`${k} ${l}`]; ok(n === w, `${k} at detail ${l}: ${n} corners, ${w} wanted`); }
for (const l of [0, 1]) { const v = end(T.ketchHullSteps('#2b3236', l)), n = (v.geo || v).attributes.position.count; ok(n === HAVE[`ketch ${l}`], `ketch at detail ${l}: ${n} corners, ${HAVE[`ketch ${l}`]} wanted`); }
// every call of a stepped builder is either handed on (yield*) or kept to be run (const g = ..., () => ...)
const NAMES = 'loftSteps|codPole|cutFish|shapeSteps|shedWorkSteps|buildSquareSteps|inBlocks|splitSolid|craftInSteps|bakeSteps|naust|hullSteps|addDockSteps|almondSteps|canoeSteps|thatch\\w+Steps|under\\w+Steps|craftAtSteps|pickSpreadSteps|makeColliderSteps|plotSteps|trailProps|ketchSailSteps|dressSteps|bakeFew|stonesOf|rockFerns|buildParts2Steps|gaffPlanSteps|deckGearSteps|dressBigHouseSteps', loose = [];
for (const f of execSync('git ls-files "*.js"', { encoding: 'utf8' }).trim().split('\n')) { if (f.startsWith('tests/')) continue; readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
  for (const m of l.matchAll(new RegExp(`(?<![\\w.])(?:Kit\\.|BHOUSE\\.)?(?:${NAMES})\\(`, 'g'))) { const pre = l.slice(0, m.index); if (!/(yield\* |paced\(|drain\(|function ?\* ?|const \w+ = |=> |\/\*\* ?)$/.test(pre)) loose.push(`${f}:${i + 1}`); } }); }
ok(!loose.length, `no stepped builder is called and dropped ${loose.join(' ')}`);
console.log(bad ? `${bad} FAIL` : 'ALL PASS'); process.exit(bad ? 1 : 0);
