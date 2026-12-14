// Below decks (Phase 8), headless: every cabin's shell, second compartment, masts below, daylight and fittings.
//   node --import ./tests/zone/on-index.mjs tests/cabin/below-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
await import('../../ocean.js');
const { RIG } = await import('../../ship.js');
const CAB = await import('../../cabins.js');
const FIT = await import('../../cabinfit.js');
const { tierOf } = await import('../../shipyard.js');
let fails = 0;
const ok = (c, msg, extra) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}${!c && extra ? ' ' + JSON.stringify(extra) : ''}`); if (!c) fails++; };
const partsOf = (cab) => { const s = new Set(); cab.group.traverse((o) => { for (const [n] of (o.userData && o.userData.parts) || []) s.add(n); }); return s; };
const cost = (cab) => { let calls = 0, tris = 0; cab.group.traverse((o) => { if (o.isMesh) { calls++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); return { calls, tris: tris | 0 }; };

for (let t = 0; t < RIG.length; t++) {
  const S = CAB.cabinSpec(t); if (!S) continue;
  const name = ['sloop', 'cutter', 'schooner', 'classic', 'smack', 'lugger', 'ketch', 'yacht', 'catamaran', 'junk', 'brig'].find((k) => tierOf(k) === t) || `tier ${t}`;
  for (const up of [{}, { bunk: 1, livewell: 1, icebox: 1 }]) {
    const cab = CAB.buildInterior(t, up), P = cab.plan, c = cost(cab), tag = `${name}${up.bunk ? ' (every part)' : ''}`;
    ok(c.calls <= 11, `${tag}: the cabin's own draw calls stay within 12 with room for the fleet's furniture (${c.calls}, ${c.tris} triangles)`);
    ok(P.light.opens.length >= 1 && P.light.opens.length <= 4 && P.light.opens.every((o) => o.z1 > o.z0 && o.w > 0), `${tag}: daylight comes in through ${P.light.opens.length} opening(s)`);
    ok(P.rooms && P.rooms[0].name && P.rooms[0].z0 === P.za, `${tag}: the room is named (${P.rooms.map((r) => r.name).join(', ')})`);
    ok(P.walk.z1 <= P.zf - 0.45 || P.sit, `${tag}: the walk ends at least 0.45 m short of the forward bulkhead (${(P.zf - P.walk.z1).toFixed(2)} m)`);
    if (S.fwd) {
      ok(P.rooms.length === (S.fwd.part ? 3 : 2) && P.zx > P.zf + 1.2 && /forward( and the .+ beyond it)?$/.test(P.where || ''), `${tag}: a second compartment, the ${S.fwd.name}, ${(P.zx - P.zf).toFixed(1)} m long, named in the key strip ("${P.where}")`);
      ok(P.door && P.door.x1 > P.door.x0 + 0.3 && P.door.y1 > P.door.y0 + 0.25, `${tag}: a ${P.door.kind} into it`, P.door);
      if (!S.sit) ok(P.spots.some((s) => s.id === 'fit-look' && s.say && s.say().length > 40), `${tag}: E at the doorway says what is in it`);
      const parts = partsOf(cab);
      ok(parts.has('cabin-fit') && parts.has('cabin-door') && parts.has('cabin-frame'), `${tag}: its fittings, the door frame and the deck frame are built`, [...parts]);
      const masts = (RIG[t].masts || []).filter((m) => m.z > P.zf + 0.1 && m.z < P.zx - 0.12);
      if (masts.length) ok(parts.has('cabin-mast'), `${tag}: the mast at z ${masts[0].z} comes down through it to its step`);
    }
  }
}
// the barque's saloon: her chart house roof stands 3 m over the sole, so a deckhead closes it lower, the chart still on the step forward
{
  const t = tierOf('barque'), cab = CAB.buildInterior(t, { bunk: 1 }), P = cab.plan, head = P.yc - P.sole;
  ok(RIG.every((G, k) => k === t || !CAB.cabinSpec(k) || !CAB.buildInterior(k, {}).plan.well), 'only the barque has a deckhead under her roof');
  ok(head > 2.3 && head < 2.7, `barque: headroom under the deckhead ${head.toFixed(2)} m (not the 3 m up to the roof)`);
  const deckZr = P.yStep;
  let chart = null; cab.group.traverse((o) => { if (o.name === 'cabin-chart') chart = o; }); const cy = chart ? chart.position.y : NaN;
  ok(chart && Math.abs(chart.position.z - P.zr) < 0.05 && cy - 0.18 >= deckZr + 0.05 && cy + 0.18 <= P.yc - 0.05, `barque: the chart fits on the step between the deck forward (${deckZr.toFixed(2)}) and the deckhead (${P.yc.toFixed(2)}) at ${cy.toFixed(2)}`);
  const parts = partsOf(cab);
  ok(P.well && parts.has('cabin-skylight') && P.light.opens.filter((o) => o.z1 <= P.zr).every((o) => o.y > P.top), `barque: the companionway and the skylight come down through it in wells, the daylight in at the roof`);
}
// the key strip's wording, from the plan hook
{ const p = { rooms: [{ name: 'saloon' }, { name: "fo'c'sle" }], door: { kind: 'door' } }; FIT.planFit(p); ok(p.where === "saloon, the fo'c'sle through the door forward", `the key strip: "${p.where}"`); }
console.log(fails ? `${fails} FAILED` : 'all below-deck checks pass');
process.exit(fails ? 1 : 0);
