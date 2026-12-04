// Rarity measurement: node tests/school/rarity-sim.mjs [simMinutesPerZone=6]
// 1. Runs the real game (index-school.html) in each zone for a few simulated minutes with the player on the move, and
//    counts spawn attempts (sealife place calls), spawns and sightings (a group coming within 30 m of the player).
// 2. Uses the measured attempt rate and sighting share to project, over many hours of play (all hours of the day, a
//    weather mix, the moon cycle), how often each rarity tier is seen per hour in each zone; legends are reported as
//    "per hour while looking" (in the right place under the right conditions), since they never show up otherwise.
import { open } from '../zone/harness.mjs';
const MIN = Number(process.argv[2] || 6);
const ZONES = [
  ['reef', 2450, -1300, 'dive'], ['kelp', -3800, -1900, 'dive'], ['wreck', 3100, -3150, 'dive'],
  ['flats', 2600, 2500, 'dive'], ['open', 3000, 1200, 'helm'], ['deep', 600, 6900, 'helm'],
];
const h = await open('index-school.html', 'play=1&hour=9');
const measured = {};
for (const [zone, x, z, mode] of ZONES) {
  const r = await h.ev(async ([zone, x, z, mode, MIN]) => {
    const T = __tw; T.freeze = true; T.noRender = true;
    const R = T.rarity, S = R.stats;
    for (const k in S.attempts) S.attempts[k] = 0;
    for (const k in S.spawns) S.spawns[k] = 0;
    const { tierOf } = await import('/rarity.js');
    if (mode === 'helm') { T.boat.position.set(x, 0, z); T.player.setMode('helm'); }
    else __twTeleport(x, z, 'dive', -5, 0);
    T.life.reset(T.player.position); T.advance(1);
    const seen = { common: 0, uncommon: 0, rare: 0, legendary: 0 }, prev = new Set(), now = new Set();
    let groupSec = 0;
    const steps = MIN * 60;   // 1 s chunks
    const v = mode === 'helm' ? 5 : 0.9, Rc = mode === 'helm' ? 500 : 70;
    for (let s = 0; s < steps; s++) {
      const a = s * v / Rc, px = x + Math.sin(a) * Rc - 0, pz = z + Math.cos(a) * Rc - Rc;
      if (mode === 'helm') { T.boat.position.set(px, 0, pz); T.boat.heading = a + Math.PI / 2; T.boat.speed = 0; }
      else { T.player.position.set(px, Math.min(-3, T.world.groundAt(px, pz) + 2.5), pz); T.player.velocity.set(0, 0, 0); T.player.breath = 1; }
      T.advance(1);
      const P = T.player.position;
      now.clear();
      for (const hit of T.life.fishNear(P.x, P.y, P.z, 30)) now.add(hit.species.id + ':' + Math.floor(hit.index / hit.pop.B.count));
      for (const k of now) if (!prev.has(k)) { const sp = T.life.populations.find((p) => p.sp.id === k.split(':')[0]).sp; seen[tierOf(sp)]++; }
      prev.clear(); for (const k of now) prev.add(k);
      for (const p of T.life.populations) if (p.awake && p.wants(new Set([zone]))) groupSec += p.groups.length;
    }
    return { attempts: { ...S.attempts }, spawns: { ...S.spawns }, seen, groupHours: groupSec / 3600, hours: steps / 3600 };
  }, [zone, x, z, mode, MIN]);
  const att = Object.values(r.attempts).reduce((a, b) => a + b, 0), sp = Object.values(r.spawns).reduce((a, b) => a + b, 0), sn = Object.values(r.seen).reduce((a, b) => a + b, 0);
  measured[zone] = { attemptsPerGroupHour: att / Math.max(r.groupHours, 1e-6), seenPerSpawn: Math.min(1, sn / Math.max(sp, 1)), ...r };
  console.log(`${zone.padEnd(6)} measured ${MIN} min: attempts ${att}, spawns ${sp}, sightings ${JSON.stringify(r.seen)}  -> ${measured[zone].attemptsPerGroupHour.toFixed(1)} attempts/group-hour, ${(measured[zone].seenPerSpawn).toFixed(2)} seen/spawn`);
}
// 2. projection
const proj = await h.ev(async (measured) => {
  const { spawnWeight, tierOf, LEGENDS, LEGEND_BY_ID } = await import('/rarity.js');
  const SP = __tw.life.populations.map((p) => p.sp);
  const WX = { calm: 0.62, breezy: 0.2, squall: 0.08, storm: 0.05, fog: 0.05 };
  const out = {};
  for (const zone in measured) {
    const M = measured[zone], row = { common: 0, uncommon: 0, rare: 0 }, rareList = [];
    for (const sp of SP) {
      if (!(sp.zones ?? []).includes(zone) || sp.legend) continue;
      let w = 0, n = 0;
      for (let hr = 0; hr < 24; hr += 0.5) for (const k in WX) { w += WX[k] * spawnWeight(sp, { zone, depth: 30, hour: hr, weather: k, storm: k === 'storm' ? 0.8 : 0, fog: k === 'fog' ? 0.8 : 0, moon: (hr / 24) % 1, x: 0, z: 0, place: null }); n += WX[k]; }
      w /= n;
      const perHour = (sp.beh?.groups ?? 1) * M.attemptsPerGroupHour * w * M.seenPerSpawn;
      row[tierOf(sp)] += perHour;
      if (tierOf(sp) === 'rare') rareList.push(sp.id);
    }
    out[zone] = { row, rareList };
  }
  const legends = LEGENDS.map((L) => {
    const sp = SP.find((s) => s.id === L.id); if (!sp) return { id: L.id, missing: true };
    const zone = sp.zones.includes('deep') ? 'deep' : sp.zones.includes('wreck') ? 'wreck' : sp.zones.includes('kelp') ? 'kelp' : 'open';
    const M = measured[zone] ?? measured.open;
    // fraction of all play time in that zone when the conditions hold (hours uniform, weather mix, moon cycle)
    let ok = 0, n = 0;
    for (let d = 0; d < 8; d++) for (let hr = 0; hr < 24; hr += 0.25) for (const k in WX) {
      const ctx = { zone, depth: 40, hour: hr, weather: k, storm: k === 'storm' ? 0.8 : 0, fog: k === 'fog' ? 0.8 : 0, moon: ((d + hr / 24) / 8) % 1, x: 0, z: 0,
        place: L.id === 'brassjaw' ? 'galleon' : L.id === 'palerider' ? 'whalebone' : null, baitBall: L.id === 'oldthunder' ? { x: 0, z: 0 } : null };
      ok += WX[k] * (LEGEND_BY_ID[L.id].when(ctx) ? 1 : 0); n += WX[k];
    }
    return { id: L.id, name: L.name, where: L.where, zone, conditionShare: ok / n, perHourWhileLooking: M.attemptsPerGroupHour * L.chance * M.seenPerSpawn };
  });
  return { out, legends };
}, measured);
console.log('\nProjected sightings per hour of play (all hours, weather mix):');
console.log('zone    common  uncommon  rare    (rare species)');
for (const z in proj.out) { const r = proj.out[z].row; console.log(`${z.padEnd(7)} ${r.common.toFixed(1).padStart(6)} ${r.uncommon.toFixed(2).padStart(8)} ${r.rare.toFixed(2).padStart(6)}    ${proj.out[z].rareList.join(', ') || '-'}`); }
console.log('\nLegends (0 outside their conditions):');
for (const L of proj.legends) console.log(L.missing ? `${L.id}: base species missing` : `${L.name.padEnd(15)} ${L.zone.padEnd(6)} conditions hold ${(L.conditionShare * 100).toFixed(1)}% of the time there; then ~${L.perHourWhileLooking.toFixed(1)} sightings/hour  (${L.where})`);
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
