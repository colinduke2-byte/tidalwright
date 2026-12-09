// Glowing bays, the rules (no browser): node --import ./tests/zone/on-index.mjs tests/glow/rules.mjs
// How bright (moon, darkness, wind, storm, season, settled days, night to night), where (each bay is open water in its island's
// shape, its mooring rings stand in enough water, the sand steps run from the water up onto dry sand), and the text.
import { GLOW, glowParts, glowLevel, monthOf, bayWorld, outlookText, onSteps, FRINGE } from '../../glowbays.js';
import { ISLANDS } from '../../atlas.js';
import { moonPhaseAt } from '../../stars.js';
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
const [oar, sand] = GLOW.bays;
// a new moon and a full moon night (stars.js calendar)
let newDay = 0, fullDay = 0;
for (let d = 1; d < 40; d++) { const f = moonPhaseAt(22, d).fraction; if (!newDay && f < 0.03) newDay = d; if (!fullDay && f > 0.97) fullDay = d; }
check(newDay > 0 && fullDay > 0, `a new-moon night (day ${newDay}) and a full-moon night (day ${fullDay}) in the first 40 days`);
const env = (o) => ({ hour: 22, day: newDay, cloud: 0, wind: 3, storm: 0, settle: 1, ...o });
const kNew = glowLevel(oar, env({})), kFull = glowLevel(oar, env({ day: fullDay }));
check(kNew > 2.5 * kFull && kFull > 0.05, `moonless night ${kNew.toFixed(2)} is far brighter than a full moon ${kFull.toFixed(2)}, which still shows a little`);
check(glowLevel(oar, env({ day: fullDay, cloud: 1 })) > 1.8 * kFull, 'cloud over a full moon brings the glow back');
check(glowLevel(oar, env({ hour: 12 })) === 0 && glowLevel(oar, env({ hour: 19.7 })) === 0, 'nothing by day or in the evening light');
check(glowLevel(oar, env({ hour: 2 })) > 0.6 * kNew, 'still glowing after midnight');
check(glowLevel(oar, env({ wind: 14 })) < 0.5 * kNew, 'a strong wind breaks the glow up');
check(glowLevel(oar, env({ storm: 1 })) < 0.3 * kNew, 'a storm all but puts it out');
check(glowLevel(oar, env({ settle: 0 })) < glowLevel(oar, env({ settle: 1 })), 'several settled days make it brighter');
check(monthOf(1) === 12 && monthOf(29) === 1 && monthOf(160) === 5, `calendar: day 1 December, day 29 January, day 160 May (${monthOf(160)})`);
check(glowParts(oar, env({}), {}).season === 1 && glowParts(sand, env({}), {}).season < 1, 'December: the dry season suits Oar bay, Sand bowl waits for the first rains');
check(glowParts(sand, env({ day: 160 }), {}).season === 1, 'May: Sand bowl in season');
const ks = new Set(); for (let d = 1; d < 10; d++) ks.add(glowParts(oar, env({ day: d }), {}).vary.toFixed(3));
check(ks.size > 5, 'the glow varies from night to night');
let maxK = 0; for (let d = 1; d < 60; d++) for (let h = 19; h < 30; h += 0.5) maxK = Math.max(maxK, glowLevel(oar, env({ day: d, hour: h % 24 })), glowLevel(sand, env({ day: d, hour: h % 24 })));
check(maxK <= 1.3, `the brightest night stays in range (${maxK.toFixed(2)})`);
const txt = outlookText(oar, glowParts(oar, env({}), {})), txt2 = outlookText(oar, glowParts(oar, env({ day: fullDay, wind: 13 }), {}));
check(/^Tonight the glow should be bright: there is no moon\.$/.test(txt), `outlook: "${txt}"`);
check(/faint/.test(txt2) && /moon is bright/.test(txt2) && /wind/.test(txt2), `outlook: "${txt2}"`);
// places, on the islands' own shapes
for (const B of GLOW.bays) {
  const I = ISLANDS.find((i) => i.id === B.island), M = await import(`../../islands/${I.kind}.js`), S = M.shape(I), H = (x, z) => S.height(I.x + x, I.z + z) ?? -30;
  let wet = 0, n = 0;
  for (let a = 0; a < 24; a++) for (const f of [0, 0.4, 0.8]) { n++; if (H(B.x + Math.sin(a / 24 * 6.283) * B.r * f, B.z + Math.cos(a / 24 * 6.283) * B.r * f) < -0.3) wet++; }
  check(wet / n > 0.95 && H(B.x, B.z) < -1.5, `${B.name}: ${Math.round(wet / n * 100)}% of the bay is water, ${(-H(B.x, B.z)).toFixed(1)} m deep in the middle`);
  let land = 0; for (let a = 0; a < 24; a++) { for (let r = B.r; r < B.r + B.edge + 30; r += 2) if (H(B.x + Math.sin(a / 24 * 6.283) * r, B.z + Math.cos(a / 24 * 6.283) * r) > 0) { land++; break; } }
  check(land >= 10, `${B.name}: sheltered (land within reach on ${land} of 24 bearings)`);
  for (const [x, z] of B.rings) check(H(x, z) < -1.8, `${B.name}: mooring ring at ${x}, ${z} stands in ${(-H(x, z)).toFixed(1)} m of water`);
  const w = bayWorld(B); check(Math.abs(w.x - I.x - B.x) < 1e-9, `${B.name} at ${w.x}, ${w.z} in the world`);
  if (B.steps) {
    const [ax, az] = B.steps.a, [bx, bz] = B.steps.b;
    check(H(ax, az) < FRINGE.lo && H(bx, bz) > FRINGE.hi, `${B.name}: the steps run from ${(-H(ax, az)).toFixed(1)} m of water up to dry sand ${H(bx, bz).toFixed(1)} m above the sea`);
    check(onSteps(B, I.x + (ax + bx) / 2, I.z + (az + bz) / 2, I.x, I.z) && !onSteps(B, I.x + ax + 8, I.z + az - 8, I.x, I.z), `${B.name}: on the steps, and off them a few metres aside`);
  }
}
const d = Math.hypot(bayWorld(oar).x - bayWorld(sand).x, bayWorld(oar).z - bayWorld(sand).z);
check(d > 1000, `the two bays are ${Math.round(d)} m apart (only one runs at a time)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
