// The square sails of the brigantine and the barque against their own standing rigging, headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/square-clear-node.mjs [--list]
// On every point of sail, both tacks, every reef, and through a tack and a gybe: (1) the yards are braced the way the wind fills
// them (weather yardarm forward, no sail aback once the wind is abaft the brace), and never past their limit; (2) the cloth lies
// ahead of the mast, the topmast, the top, the crosstrees and every shroud everywhere; (3) no yard touches a shroud.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const { refitBoatModel, drawExtraRig } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const LIST = process.argv.includes('--list');
let fails = 0; const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
const NEED = 0.02;   // m the cloth must stand ahead of a spar's or a wire's surface
for (const id of ['brig', 'barque']) {
  const tier = Y.tierOf(id), scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 8, wave: 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model, st = boat.debug.st;
  refitBoatModel(model, ocean.look, { tier, up: {}, look: {} }); Y.applyTune(boat, tier, {}); const plan = Y.createSailPlan(boat, tier), mc = boat.debug.mainClear;
  let t = 0; const adv = (s, turn = null) => { for (let n = 0; n < Math.round(s * 30); n++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = 1 / 30; if (turn) turn(n);
    boat.update(1 / 30, t, { rudder: 0, trim: 0, crewed: true }); drawExtraRig(model, st, mc || null, plan, 1 / 30, t, 0.62, createMainClearance); } };
  const X = model.extra.square, masts = X.masts || [X], A = X.sail.geometry.attributes.position.array, v = new THREE.Vector3();
  const worst = new Map(); let aback = 0, wrong = 0, over = 0, n = 0, thin = '';
  function look(cfg, steady) {
    for (const S of masts) {
      const { R, Cc, W, NV } = S.D, c = Math.cos(S.brace), s = Math.sin(S.brace), L = S.local || A, Q = S.Q; n++;
      if (Math.abs(S.brace) > Q.brace + 1e-6) over++;
      if (steady && Math.abs(S.brace) > 0.05 && Math.sign(S.brace) !== -Math.sign(st.awa)) wrong++;
      if (steady && Math.abs(st.awa) > Math.PI / 2 - Q.brace + 0.12 && Math.min(...S.fill) < 0.3) { aback++; thin = `${cfg}: awa ${(st.awa * 57.3).toFixed(0)}, brace ${(S.brace * 57.3).toFixed(0)}, fill ${S.fill.map((f) => f.toFixed(2))}`; }
      // the things the cloth must stand ahead of, as points (mast frame) at every height, with their radius
      const pts = [];
      for (const [a, b, r0, r1, kind] of S.P.lines) { if (kind === 'mast') continue; const N = Math.max(2, Math.ceil(a.distanceTo(b) / 0.12)); for (let k = 0; k <= N; k++) { const u = k / N; pts.push([a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u, Math.max(r0, r1), kind]); } }
      for (let y = 1; y < S.m.h; y += 0.15) for (let a = 0; a < 6; a++) { const up = y > S.m.hounds + 0.35, r = up ? S.m.r * 0.6 : S.P.rH + (y < S.m.hounds - 2 ? 0.03 : 0), z = up ? S.P.zT : 0; pts.push([Math.cos(a) * r, y, z + Math.abs(Math.sin(a)) * r, 0, 'mast']); }
      const T = S.top; if (T) for (let k = 0; k <= 20; k++) for (const y of [T.y - 0.045, T.y + 0.045]) { const x = T.w * (k / 10 - 1); pts.push([x, y, T.front(x), 0.045, 'top']); }
      for (const [px, py, pz, r, kind] of pts) {
        const x = px * c - pz * s, z = px * s + pz * c;
        for (let k = 0; k < Q.yards.length; k++) { if (S.set[k] < 0.05) continue;
          const o0 = ((S.local ? 0 : 0) + k) * NV * 3;
          for (let i = 0; i < R; i++) for (let j = 0; j < Cc; j++) {   // the cell over the point, seen along z
            const a = o0 + (i * W + j) * 3, b = a + 3, d = a + W * 3, e = d + 3;
            const y0 = Math.min(L[a + 1], L[b + 1]), y1 = Math.max(L[d + 1], L[e + 1]); if (py < y0 || py > y1) continue;
            const x0 = Math.min(L[a], L[d]), x1 = Math.max(L[b], L[e]); if (x < x0 || x > x1) continue;
            const u = (x - L[a]) / (L[b] - L[a] || 1), w = (py - L[a + 1]) / (L[d + 1] - L[a + 1] || 1);
            if (u < 0 || u > 1 || w < 0 || w > 1) continue;
            const zc = (L[a + 2] * (1 - u) + L[b + 2] * u) * (1 - w) + (L[d + 2] * (1 - u) + L[e + 2] * u) * w, gap = zc - z - r, key = `${S.m.name} ${Q.yards[k].name} x ${kind}`, q = worst.get(key);
            if (!q || gap < q.gap) worst.set(key, { gap, cfg: `${cfg} brace ${(S.brace * 57.3).toFixed(0)} luff ${S.luff.toFixed(2)} fill ${S.fill[k].toFixed(2)} set ${S.set[k].toFixed(2)} at ${[px, py, pz].map((q) => q.toFixed(1))}` });
          } }
      }
    }
  }
  const wdir = ocean.windAt(0).dir, put = (side, twa) => { boat.position.set(0, 0, 0); boat.speed = 3; boat.heading = wdir + Math.PI + side * twa * Math.PI / 180; };
  for (const side of [1, -1]) for (const twa of [38, 50, 65, 90, 120, 150, 178]) for (const reef of [0, 1, 2, 3]) {
    put(side, twa); boat.autoTrim = true; boat.reef = reef; if (plan) plan.followReef(reef); const h = boat.heading; adv(6, () => { boat.heading = h; }); for (let q = 0; q < 3; q++) { adv(0.2, () => { boat.heading = h; }); look(`${side > 0 ? 'port' : 'stbd'} ${twa} reef ${reef}`, twa < 175); } }
  for (const [kind, twa] of [['tack', 45], ['gybe', 150]]) for (const side of [1, -1]) { put(side, twa); boat.reef = 0; if (plan) plan.followReef(0); const h0 = boat.heading, h1 = h0 + (kind === 'tack' ? -side * 2 * twa : side * (360 - 2 * twa)) * Math.PI / 180; adv(5, () => { boat.heading = h0; });
    for (let q = 0; q < 16; q++) { adv(0.4, (k) => { boat.heading = h0 + (h1 - h0) * Math.min(1, (q + k / 12) / 12); boat.speed = 3; }); look(`${kind} ${side} ${q}/12`, false); } }
  check(!wrong, `${id}: the weather yardarms are forward on both tacks (${wrong} of ${n} looks the wrong way)`);
  check(!over, `${id}: no yard is braced past her limit`);
  check(!aback, `${id}: the sails are full once the wind is abaft the brace (${aback} aback${thin ? '; ' + thin : ''})`);
  let bad = 0; for (const [k, q] of [...worst].sort((a, b) => a[1].gap - b[1].gap)) { if (q.gap < NEED) bad++; if (LIST || (q.gap < NEED && bad < 12)) console.log(`     ${q.gap.toFixed(2)} m  ${k}: ${q.cfg}`); }
  check(!bad, `${id}: the canvas lies ahead of the mast, the top and the shrouds everywhere (${bad} pairs of ${worst.size} touch)`);
}
console.log(fails ? `${fails} check(s) failed` : 'every square sail check passed');
process.exit(fails ? 1 : 0);
