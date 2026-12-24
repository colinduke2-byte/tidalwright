// Townsfolk stay out of props and each other: node --import ./tests/zone/on-index.mjs tests/town/folk-props.mjs
// Runs a day of Gullhaven and counts samples where somebody stands inside a table, barrel, lamp or the slip hull, or inside another person.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=6&mute=1');
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const r = await h.ev(async () => {
  const T = window.__tw; localStorage.clear(); T.freeze = true; T.noRender = true;
  const L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 120 && !T.town.built; i++) T.advance(0.5);
  const W = T.world, c = T.town.layout.centre, F = T.town.folk;
  const boxes = W.boxesNear(c.x, c.z, 400), obs = W.obstaclesNear(c.x, c.z, 400).filter((o) => !o.bush);
  const out = { steps: 0, seated: 0, inBox: {}, inObs: {}, pair: {}, ydiff: {}, states: {}, atBoard: {}, names: F.map((f) => f.d.id) };
  const inBox = (x, z, m) => { for (const b of boxes) { const cs = Math.cos(b.rot), sn = Math.sin(b.rot), dx = x - b.x, dz = z - b.z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; if (Math.abs(lx) < b.hw - m && Math.abs(lz) < b.hd - m) return true; } return false; };
  const P = T.player, near = {};
  for (let s = 0; s < 1200 * 2; s++) {
    // keep player parked so streaming holds
    T.advance(0.5); out.steps++;
    for (const f of F) {
      if (f.inside || !f.rig.root.visible) continue;
      out.states[f.st] = (out.states[f.st] || 0) + 1;
      // Phase 14: nobody stops on a spot used with E (the job board, the chandlery, the telescope), where their own
      // nearer E would hide it (Morwenna did at the board, Tegan at the chandlery)
      const La = T.town.layout; if (!f.path.length) for (const [k, u] of [['board', La.boardAt], ['chandlery', La.spots.chandlery], ['telescope', La.look && La.look.tel]]) if (u && Math.hypot(f.x - u.x, f.z - u.z) < 2.15) out.atBoard[f.d.id + '@' + k] = (out.atBoard[f.d.id + '@' + k] || 0) + 1;
      if (f.st !== 'toDoor' && f.st !== 'leaving' && inBox(f.x, f.z, 0.3)) out.inBox[f.d.id + ':' + f.st] = (out.inBox[f.d.id + ':' + f.st] || 0) + 1;
      // somebody sitting on a bench is meant to be where the bench is (its circle is at most 0.75; a table, barrel or hull is not a seat)
      const seated = !f.path.length && (f.fa?.want === 'sit' || f.fa?.want === 'eat'); if (seated) out.seated++;
      // sitting down and getting up take a second: a sample inside a bench counts unless he sits within two samples of it
      const w = (near[f.d.id] ??= { sat: -9, hits: [] }); if (seated) { w.sat = s; w.hits = w.hits.filter((q) => q.s < s - 2); }
      while (w.hits.length && w.hits[0].s < s - 2) { const q = w.hits.shift(); out.inObs[q.k] = (out.inObs[q.k] || 0) + 1; }
      for (const o of obs) if (!(seated && o.r <= 0.75) && Math.hypot(f.x - o.x, f.z - o.z) < o.r - 0.05) { const k = f.d.id + '@' + o.x.toFixed(0) + ',' + o.z.toFixed(0) + ' r' + o.r; if (o.r > 0.75 || s - w.sat > 2) { if (o.r > 0.75) out.inObs[k] = (out.inObs[k] || 0) + 1; else w.hits.push({ s, k }); } break; }
      const gh = W.walkHeight(f.x, f.z), d = f.y - gh; if (Math.abs(d) > 0.3) { const k = f.d.id + ':' + f.st; out.ydiff[k] = Math.max(out.ydiff[k] || 0, Math.abs(d)); }
    }
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) { const a = F[i], b = F[j]; if (a.inside || b.inside || !a.rig.root.visible || !b.rig.root.visible) continue; if (Math.hypot(a.x - b.x, a.z - b.z) < 0.35) { const k = a.d.id + '+' + b.d.id; out.pair[k] = (out.pair[k] || 0) + 1; } }
  }
  return out;
});
const atBoard = Object.keys(r.atBoard).length;
const bad = Object.values(r.inObs).reduce((a, b) => a + b, 0) + Object.values(r.pair).reduce((a, b) => a + b, 0) + Object.keys(r.inBox).length;
console.log(JSON.stringify({ inObs: r.inObs, pair: r.pair, inBox: r.inBox, atBoard: r.atBoard }));
if (atBoard) process.exitCode = 1; console.log(atBoard ? 'FAIL folk-props: somebody stops on a spot used with E: ' + JSON.stringify(r.atBoard) : 'folk-props: nobody stops on a spot used with E');
if (!r.seated) process.exitCode = 1; console.log(r.seated ? 'folk-props: seats are used (' + r.seated + ' samples)' : 'FAIL folk-props: nobody sat down all day');
if (bad > 10) process.exitCode = 1; console.log(bad <= 10 ? 'folk-props: ok (' + bad + ' samples)' : 'FAIL folk-props: ' + bad + ' samples'); console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
