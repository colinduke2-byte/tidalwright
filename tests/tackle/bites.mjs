// Bite-rate simulation tables for every bait and lure (node, no browser): node tests/tackle/bites.mjs [--all]
// Uses fishing.js biteTable with the live species list. Prints, per zone, the mean wait and the top species shares for
// each item, then checks that the right tackle raises the right fish and lowers the wrong ones (PASS/FAIL lines).
import { load } from './load.mjs';
const F = await load('fishing.js');
const T = await load('tackle.js');
const ALL = process.argv.includes('--all');
const DEPTH = { flats: 2, reef: 8, kelp: 10, wreck: 22, open: 30, deep: 60 };
const share = (tab, id) => (tab.ids.includes(id) ? tab.w[tab.ids.indexOf(id)] / tab.W : 0);
const top = (tab, n = 4) => tab.ids.map((id, i) => [id, tab.w[i] / tab.W]).sort((a, b) => b[1] - a[1]).slice(0, n).map(([id, s]) => `${id} ${(s * 100).toFixed(0)}%`).join(', ');
const fmt = (m) => (Number.isFinite(m) ? m.toFixed(1).padStart(5) + ' s' : ' none  ');
const tab = (kind, id, o = {}) => F.biteTable(kind, id, o.water ?? DEPTH[kind], { hour: o.hour ?? 12, ...o }, { ids: [], w: [], W: 0, mean: Infinity });
const lines = [];
const items = T.LINE_ITEMS.map((x) => x.id);
for (const kind of Object.keys(DEPTH)) {
  lines.push(`== ${kind} (${DEPTH[kind]} m, noon)`);
  for (const id of items) { const t = tab(kind, id); if (ALL || t.W > 0.02) lines.push(`  ${id.padEnd(14)} mean ${fmt(t.mean)}  W ${t.W.toFixed(2).padStart(5)}  ${top(t)}`); }
}
lines.push('== trolling, open ocean 30 m, by speed (knots)');
for (const id of ['plug', 'skirt', 'feather', 'deep-diver', 'minnow', 'octopus-skirt', 'spoon', 'bait']) {
  const row = [3, 5, 7, 9, 11].map((kn) => { const t = tab('open', id, { trolling: true, speed: kn / 1.944 }); return `${kn}kn ${fmt(t.mean)}`; }).join('  ');
  lines.push(`  ${id.padEnd(14)} ${row}  | ${top(tab('open', id, { trolling: true, speed: 4 }), 3)}`);
}
for (const l of lines) console.log(l);

// ---- checks: the right tackle for the place and fish raises bites for the right species, and lowers the wrong ones
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${detail}`); };
const rel = (kind, sp, id, base = 'bait', o = {}) => { const a = tab(kind, id, o), b = tab(kind, base, o); return share(a, sp) / Math.max(1e-6, share(b, sp)); };
const w = (kind, sp, id, o = {}) => { const t = tab(kind, id, o); return t.ids.includes(sp) ? t.w[t.ids.indexOf(sp)] : 0; };
{ const r = share(tab('flats', 'fly'), 'bonefish') + share(tab('flats', 'fly'), 'permit'), b = share(tab('flats', 'bait'), 'bonefish') + share(tab('flats', 'bait'), 'permit');
  check('fly on the flats: bonefish and permit', r > b * 1.4, `${(r * 100).toFixed(0)}% vs bait ${(b * 100).toFixed(0)}%`); }
check('fly is weak off the flats', tab('reef', 'fly').W < tab('flats', 'fly').W * 0.5, `reef W ${tab('reef', 'fly').W.toFixed(2)} vs flats ${tab('flats', 'fly').W.toFixed(2)}`);
check('live sardine: no sardines bite it', share(tab('reef', 'live-sardine'), 'sardine') < share(tab('reef', 'bait'), 'sardine') * 0.3, `${(share(tab('reef', 'live-sardine'), 'sardine') * 100).toFixed(0)}% vs bait ${(share(tab('reef', 'bait'), 'sardine') * 100).toFixed(0)}%`);
check('live sardine raises tuna in open water', rel('open', 'tuna', 'live-sardine') > 1.5, `x${rel('open', 'tuna', 'live-sardine').toFixed(2)} share vs bait`);
const smallShare = (t) => t.ids.reduce((a, id, i) => a + (F.rodSpecies().find((s) => s.id === id).length < 0.4 ? t.w[i] / t.W : 0), 0);
check('sabiki: small fish only', smallShare(tab('reef', 'sabiki')) > 0.9 && smallShare(tab('reef', 'sabiki')) > smallShare(tab('reef', 'bait')) * 1.2, `small fish ${(smallShare(tab('reef', 'sabiki')) * 100).toFixed(0)}% vs bait ${(smallShare(tab('reef', 'bait')) * 100).toFixed(0)}% (${top(tab('reef', 'sabiki'))})`);
{ const gm = (id) => share(tab('wreck', id), 'goliath') + share(tab('wreck', id), 'moray');
  check('fish head on a wreck: goliath and moray', gm('fish-head') > gm('bait') * 1.5, `${(gm('fish-head') * 100).toFixed(0)}% vs bait ${(gm('bait') * 100).toFixed(0)}% (${top(tab('wreck', 'fish-head'))})`); }
check('live crab: permit on the flats', rel('flats', 'permit', 'live-crab') > 1.3, `x${rel('flats', 'permit', 'live-crab').toFixed(2)} vs bait`);
check('sandworm: no tuna in open water', w('open', 'tuna', 'sandworm') < w('open', 'tuna', 'bait') * 0.3, `w ${w('open', 'tuna', 'sandworm').toFixed(3)} vs bait ${w('open', 'tuna', 'bait').toFixed(3)}`);
{ const n = w('deep', 'swordfish', 'glow', { hour: 23 }), d = w('deep', 'swordfish', 'glow', { hour: 12 });
  check('glow jig: swordfish at night, not by day', n > d * 3, `night ${n.toFixed(3)} vs noon ${d.toFixed(3)}`); }
{ const dawn = tab('open', 'popper', { hour: 6.5 }).W, noon = tab('open', 'popper', { hour: 12 }).W;
  check('popper: better at dawn than noon', dawn > noon * 1.5, `W dawn ${dawn.toFixed(2)} vs noon ${noon.toFixed(2)}`); }
{ const sk = share(tab('open', 'skirt', { trolling: true, speed: 4 }), 'marlin') + share(tab('open', 'skirt', { trolling: true, speed: 4 }), 'sailfish');
  const fe = share(tab('open', 'feather', { trolling: true, speed: 2.5 }), 'marlin') + share(tab('open', 'feather', { trolling: true, speed: 2.5 }), 'sailfish');
  check('skirt raises billfish over the feather', sk > fe * 1.5, `skirt ${(sk * 100).toFixed(0)}% vs feather ${(fe * 100).toFixed(0)}%`); }
{ const fast = tab('open', 'skirt', { trolling: true, speed: 9.5 / 1.944 }).mean, slow = tab('open', 'skirt', { trolling: true, speed: 3 / 1.944 }).mean;
  check('skirt wants a fast troll', fast < slow, `9.5 kn ${fmt(fast)} vs 3 kn ${fmt(slow)}`); }
{ const a = tab('open', 'feather', { trolling: true, speed: 4 / 1.944 }).mean, b = tab('open', 'feather', { trolling: true, speed: 11 / 1.944 }).mean;
  check('feather wants a slow troll', a < b, `4 kn ${fmt(a)} vs 11 kn ${fmt(b)}`); }
check('stickbait ignores small fish', share(tab('reef', 'stickbait'), 'sardine') + share(tab('reef', 'stickbait'), 'clownfish') < 0.02, top(tab('reef', 'stickbait')));
check('slow-pitch jig: big fish on a deep wreck', share(tab('wreck', 'slow-pitch'), 'goliath') + share(tab('wreck', 'slow-pitch'), 'amberjack') > share(tab('wreck', 'bait'), 'goliath') + share(tab('wreck', 'bait'), 'amberjack'), top(tab('wreck', 'slow-pitch')));
{ const s = tab('reef', 'rattler', { storm: 1 }).W, c = tab('reef', 'rattler', { storm: 0 }).W; check('rattler: better in a storm', s > c * 1.2, `storm W ${s.toFixed(2)} vs calm ${c.toFixed(2)}`); }
{ const c = tab('reef', 'bait', { chum: 1 }), n = tab('reef', 'bait'); check('chum: more bites (higher weights)', c.W > n.W * 1.2, `W ${c.W.toFixed(2)} vs ${n.W.toFixed(2)}`); }
check('Phase 3 ids still in the table', ['bait', 'spoon', 'popper', 'jig', 'plug'].every((id) => T.TACKLE_BY[id]), 'bait, spoon, popper, jig, plug');
// every line item catches something somewhere, and differs from plain bait somewhere
for (const id of items) {
  const anywhere = Object.keys(DEPTH).some((k) => tab(k, id).W > 0.05 || tab(k, id, { hour: 23 }).W > 0.05 || tab(k, id, { trolling: true, speed: 4 }).W > 0.05);
  if (!anywhere) check(`${id} catches something`, false, 'nothing anywhere');
}
console.log(`${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
