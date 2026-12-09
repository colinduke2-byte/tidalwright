// Layout review (Phase 8): regression checks for the placements fixed in docs/LAYOUT-REVIEW.md, in node on the game's ground.
//   node --import ./tests/reef/register.mjs tests/layout/fixes-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
// 1. Star-path stones: each on dry ground, clear of every Driftwood Key building plot (home.js PLOTS) and settler plot
//    (settlers.js PLOTS, the biggest house each takes) by at least 2 m, and with no palm, boulder or other obstacle within 2.2 m.
// 2. Compass words: wherever a player-facing text says "<direction> of <place>", the place it describes lies that way
//    (north is -z, as the compass, the map and town.js bearingWord read it), within 67.5 degrees.
const { W, ISLANDS } = await import('./world-node.mjs');
const H = await import('../../home.js'), ST = await import('../../settlers.js'), CV = await import('../../carvings.js');
const EV = await import('../../events.js'), LM = await import('../../landmarks.js'), STORY = await import('../../story.js'), DISCS = await import('../../discs.js');
const LH = await import('../../lighthouse.js');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
const G = (x, z) => W.groundAt(x, z);

// ── 1. the stones and the plots ──
const plots = [...Object.entries(H.PLOTS).map(([id, p]) => ({ id: 'home ' + id, ...p })), ...ST.PLOTS.map((p) => ({ ...p, id: 'settler ' + p.id, w: ST.SIZE_DIM[p.max][0], d: ST.SIZE_DIM[p.max][1] }))];
const gap = (b, x, z) => { const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), dx = x - b.x, dz = z - b.z, lx = Math.abs(dx * c - dz * s) - b.w / 2, lz = Math.abs(dx * s + dz * c) - b.d / 2; return lx > 0 || lz > 0 ? Math.hypot(Math.max(0, lx), Math.max(0, lz)) : -Math.min(-lx, -lz); };
for (const c of CV.CARVINGS) {
  const { x, z } = c.site, g = G(x, z);
  let worst = { d: Infinity, id: '' }; for (const p of plots) { const d = gap(p, x, z); if (d < worst.d) worst = { d, id: p.id }; }
  const obs = W.obstaclesNear(x, z, 4).filter((o) => Math.hypot(o.x - x, o.z - z) < (o.r || 0) + 2.2).length;
  ok(g > 1, `${c.name} stands on dry ground (${g.toFixed(2)} m)`);
  ok(worst.d >= 2, `${c.name} is ${worst.d.toFixed(1)} m from the nearest building plot (${worst.id}), at least 2 m`);
  ok(obs === 0, `${c.name}: no palm, boulder or prop within 2.2 m (${obs})`);
}

// ── 2. the compass words ──
const DIRS = { north: 0, 'north-east': 45, east: 90, 'south-east': 135, south: 180, 'south-west': 225, west: 270, 'north-west': 315 };
const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
// names a text uses for a place it measures from
const REF = [
  [/Driftwood Key|\bhome\b/, ISL.home], [/Palm Ring/, ISL.atoll], [/Emberpeak|the fire mountain/, ISL.volcano], [/Tangle Isles|the mangroves|the green isles/, ISL.mangrove],
  [/Gullhaven|the white cliffs/, ISL.cliffs], [/Lantern Cays|the cays/, ISL.cays], [/Stillwater Rock/, ISL.kelprock], [/Whalebone|the bone island/, ISL.whalebone],
  [/Mareth/, LM.LANDMARKS.find((l) => /Mareth/.test(l.name))], [/the wreck field/, { x: 3100, z: -3200 }],
];
const bearing = (from, to) => ((Math.atan2(to.x - from.x, -(to.z - from.z)) * 180 / Math.PI) + 360) % 360;
function check(label, text, at) {
  const re = /\b(north-east|north-west|south-east|south-west|north|south|east|west) of ((?:the )?[A-Z][\w']*(?: [A-Z][\w']*)*|the [a-z]+(?: [a-z]+)?|home)/g;
  let m, n = 0;
  while ((m = re.exec(text))) {
    const ref = REF.find(([r]) => r.test(m[2])); if (!ref || !ref[1]) continue;
    const want = DIRS[m[1]], got = bearing(ref[1], at), off = Math.abs(((got - want + 540) % 360) - 180);
    ok(off <= 67.5, `${label}: "${m[0]}" (it lies at ${Math.round(got)} degrees from there, the text says ${want})`); n++;
  }
  return n;
}
let checked = 0;
for (const s of EV.SPOTS) if (s.x != null) checked += check(`fishing spot ${s.name}`, s.desc || '', s);
for (const l of LM.LANDMARKS) for (const k of ['note', 'rumour']) { const t = typeof l[k] === 'string' ? l[k] : l[k] && l[k].text; if (t) checked += check(`landmark ${l.name} (${k})`, t, l); }
// the two found notes that point at a landmark: the keeper's log at Kestrel Light (the Blue Hole) and the bottle note (the Clam Bank)
for (const [id, to] of [['lm-log', 'bluehole'], ['lm-bottle', 'clams']]) { const n = LM.NOTES[id], l = LM.LANDMARKS.find((q) => q.id === to); if (n && l) checked += check(`note ${n.title}`, n.text, l); }
const { createRuins } = await import('../../ruins.js');
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
globalThis.document = stub();
const R = createRuins({ scene: new (await import('three')).Scene(), world: W, state: new Proxy({ g: { found: {} } }, { get: (t, k) => (k in t ? t[k] : stub()) }), menu: stub() });
for (const s of R.sites) { const info = STORY.SITES[s.id]; if (info) for (const k of ['where', 'rumour']) checked += check(`Tavari site ${info.name} (${k})`, info[k], s); }
for (const d of DISCS.DISCS || []) if (d.site && d.site.bearing != null) { const I = ISL[d.site.island], at = { x: I.x + Math.sin(d.site.bearing) * d.site.dist, z: I.z + Math.cos(d.site.bearing) * d.site.dist }; checked += check(`music disc ${d.name}`, `${d.where}. ${d.hint}`, at); }
const lens = LH.PARTS.find((p) => p.id === 'lens'); checked += check('keeper\'s log, lens prisms', lens.log, { x: 3100, z: -3200 });
ok(checked >= 12, `${checked} compass phrases checked (at least 12)`);
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
