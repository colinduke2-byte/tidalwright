// How dry a boat sails (node only): node tests/ship/rail-under.mjs [--tier=1,10]. Her rail against the sea round her, on a beam reach and
// close-hauled in four winds: under % = share of the time any part of her lee rail is under the sea, deep = how far at most (cm),
// deck % = share with the deck's edge under, lee = her leeway in degrees (how much she slips sideways), heel in degrees.
import { make, SEAS } from './feel-bench.mjs';
const { RIG } = await import('../../ship.js');
const opt = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || `--${n}=${d}`).slice(n.length + 3);
const D = Math.PI / 180;
export function rail(tier, [ws, wave, reef], twa, secs = 40) {
  const S = make(tier, ws, wave, twa, reef, { t0: 100 }), HL = RIG[tier].lines, n = HL.Z.length, V = S.boat.position.constructor, v = new V(), k = RIG[tier].beamK || 1;
  const at = (z, A) => { let i = 0; while (i < n - 2 && z > HL.Z[i + 1]) i++; const f = (z - HL.Z[i]) / (HL.Z[i + 1] - HL.Z[i]); return A[i] + (A[i + 1] - A[i]) * f; };
  S.hold(twa, 25); let N = 0, under = 0, deck = 0, deep = 0, lee = 0, heel = 0, last = S.boat.position.clone(), q = 0;
  S.hold(twa, secs, () => {
    const b = S.boat, dx = b.position.x - last.x, dz = b.position.z - last.z; last.copy(b.position);
    lee += Math.abs(Math.atan2(dx * Math.cos(b.heading) - dz * Math.sin(b.heading), dx * Math.sin(b.heading) + dz * Math.cos(b.heading))); heel += Math.abs(S.roll); q++;
    if (q % 6) return; let u = -9; b.group.updateMatrixWorld(true);
    for (const sx of [1, -1]) for (let j = 0; j <= 12; j++) { const z = HL.stern + (HL.bow - HL.stern) * j / 12 * 0.94; b.group.localToWorld(v.set(sx * at(z, HL.B), at(z, HL.S), z)); u = Math.max(u, S.ocean.heightAt(v.x, v.z, S.t) - v.y); }
    N++; if (u > 0) under++; if (u > (HL.bul || 0)) deck++; deep = Math.max(deep, u);
  });
  return { under: 100 * under / N, deck: 100 * deck / N, deep: 100 * deep, lee: lee / q / D, heel: heel / q, v: S.boat.speed };
}
if (process.argv[1].endsWith('rail-under.mjs')) for (const T of opt('tier', '1,10').split(',').map(Number)) for (const twa of [55, 90]) for (const sea of SEAS) {
  const r = rail(T, sea, twa); console.log(`${RIG[T].id || 'tier ' + T} twa ${twa} wind ${sea[0]} reef ${sea[2]}: rail under ${r.under.toFixed(0)}%, deck edge ${r.deck.toFixed(0)}%, deepest ${r.deep.toFixed(0)} cm, leeway ${r.lee.toFixed(1)}, heel ${r.heel.toFixed(0)}, ${r.v.toFixed(1)} m/s`);
}
