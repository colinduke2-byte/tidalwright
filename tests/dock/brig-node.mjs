// Where the big boats can lie alongside: the jetties of the home island, the Palm Ring, the cays, Whalebone, Ringwater and Longfjord each takes the schooner, the junk and the
// brigantine, held off its face and swept along it as a player would bring her in (docking.js fitBerth, with her own grounding probes).
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/dock/brig-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const DK = await import('../../docking.js'), { applyTune, tierOf } = await import('../../shipyard.js');
let bad = 0; const ok = (c, t) => { console.log(`${c ? 'ok ' : 'BAD'} ${t}`); if (!c) bad++; };
const sea = (x, z) => W.groundAt(x, z), by = new Map([['home', DK.dockBerths(DK.homeDockSpec(W.dock, W.dockDeck), sea)]]); let t = 0;
for (const r of W.islands) {
  const I = ISLANDS.find((q) => q.id === r.id) || r.I || r; for (let k = 0; k < 30000 && !r.loaded; k++) W.update((t += 0.016), { x: I.x, y: 0, z: I.z });
  for (const d of r.docks || []) if (d.berth) { const w = DK.shoreWalkSpec(r.id, r.id, d.berth); by.set(r.id, [...(by.get(r.id) || []), ...DK.dockBerths(DK.shoreDockSpec(r.id, r.id, d.berth), sea), ...(w ? DK.dockBerths(w, sea) : [])]); }
}
for (const id of ['schooner', 'junk', 'brig']) {
  const boat = { tune: {} }, tier = tierOf(id); applyTune(boat, tier); const H = DK.hullFor(tier), T = boat.tune, takes = [], not = [];
  for (const [isle, list] of by) {
    const fits = list.some((B) => [1, -1].some((face) => {
      const off = H.bmax + H.D * DK.DOCK.fender.set, th = Math.atan2(B.ax * face, B.az * face), d = H.bmax + 0.6;
      const deep = (a, f) => T.probes.every((o) => { const u = a + f * (o - H.zm); return sea(B.ox + B.ax * u + B.nx * off, B.oz + B.az * u + B.nz * off) <= -T.ground; });
      for (let a = B.a0 - 12; a <= B.a1 + 12; a += 0.5) if (DK.fitBerth(B, H, B.ox + B.ax * a + B.nx * d - Math.sin(th) * H.zm, B.oz + B.az * a + B.nz * d - Math.cos(th) * H.zm, th, {}, deep).ok) return true;
      return false; }));
    (fits ? takes : not).push(isle);
  }
  ok(!not.length && takes.length >= 6, `${id} (${H.L.toFixed(0)} m) lies alongside at ${takes.join(', ')}${not.length ? '; not at ' + not.join(', ') : ''}`);
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
