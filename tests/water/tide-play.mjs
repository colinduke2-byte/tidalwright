// The tide with the boat and the player in it, in the real page: node --import ./tests/zone/on-index.mjs tests/water/tide-play.mjs [home gull anchor beach]
//   home, gull  the boat made fast at the quay from low springs through high springs and back: she rides the level, keeps her berth, her lines hold;
//               at both ends of the tide E takes you from her deck to the quay, and from the quay back aboard
//   anchor      the same tide at anchor: she rides it and stays inside her swing
//   beach       at both ends you swim in, wade and stand on the sand, and swim out again
import { open } from '../dive/harness.mjs';
let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${typeof i === 'string' ? i : JSON.stringify(i)}`); };
const only = process.argv.slice(2), want = (n) => !only.length || only.includes(n);
const h = await open('index.html', 'play=1&mute=1&hour=11&wx=calm', { width: 640, height: 360 });
await h.ev(async () => {
  const T = __tw, H = window.H = { SEA: (await import('/sealevel.js')).SEA, ph: 0 }, D = T.isle.tides; T.noRender = true; T.weather.force('calm', { instant: true });
  D.range = () => 1.15; D.phase = () => H.ph; D.height = () => -1.15 * Math.cos(H.ph * Math.PI * 2);   // springs, moved by hand
  H.adv = async (s, dt = 1 / 30) => { for (let i = 0; i < s / dt; i++) { T.advance(dt); if (i % 60 === 59) await new Promise((r) => setTimeout(r, 0)); } };
  H.E = async (s = 1) => { T.pressed.add('KeyE'); T.advance(1 / 30); await H.adv(s); };
  H.toward = async (x, z, s, near = 0.4) => { const P = T.player; for (let i = 0; i < s * 10; i++) { const dx = x - P.position.x, dz = z - P.position.z; if (Math.hypot(dx, dz) < near) break; T.cam.reset(Math.atan2(dx, dz)); T.keys.add('KeyW'); T.pressed.add('KeyW'); await H.adv(0.1); } T.keys.clear(); await H.adv(0.3); return Math.hypot(x - P.position.x, z - P.position.z); };
  H.see = () => { const B = T.boat, p = B.position; return { sea: +H.SEA.y.toFixed(2), y: +p.y.toFixed(2), swell: +T.ocean.heightAt(p.x, p.z, T.clock.t).toFixed(2), x: p.x, z: p.z, ground: +T.world.groundAt(p.x, p.z).toFixed(2), moored: !!T.docking.moored, anchor: B.anchorState }; };
  /** One tide from low through high to low: what the boat did. */
  H.tide = async () => { const a = H.see(), out = { off: 0, move: 0, lo: 9, hi: -9, lost: 0 }; for (let i = 0; i <= 240; i++) { H.ph = (i / 240) % 1; await H.adv(0.5, 1 / 20); const s = H.see(), b = T.boat.position; out.off = Math.max(out.off, Math.abs(b.y - Math.max(s.swell, -99))); out.move = Math.max(out.move, Math.hypot(b.x - a.x, b.z - a.z)); out.lo = Math.min(out.lo, b.y); out.hi = Math.max(out.hi, b.y); if (a.moored && !s.moored || a.anchor !== s.anchor) out.lost++; } for (const k in out) out[k] = +out[k].toFixed(2); out.ground = a.ground; return out; };
});
for (const id of ['home', 'gull']) if (want(id)) {
  const r = await h.ev(async (id) => {
    const T = __tw, B = T.boat, P = T.player, H = window.H; H.ph = 0;
    const Q = T.docking.berths().find((b) => b.id === id + ':l') || T.docking.berths().find((b) => b.id.startsWith(id)); if (!Q) return { no: T.docking.berths().map((b) => b.id) };
    const a = (Q.a0 + Q.a1) / 2 + 1, th = Math.atan2(Q.ax, Q.az), hb = 1.6, x = Q.ox + Q.ax * a + Q.nx * hb, z = Q.oz + Q.az * a + Q.nz * hb;
    B.position.set(x, 0, z); B.heading = th; B.speed = 0; P.setMode('helm'); await H.adv(id === 'home' ? 1 : 12, id === 'home' ? 1 / 30 : 0.2); B.position.x = x; B.position.z = z; B.heading = th; B.speed = 0; await H.adv(0.4); const said = T.docking.tryMoor().text || ''; await H.adv(6);
    const out = { said, at: H.see(), deck: Q.y, legs: [] }; out.tide = await H.tide();
    for (const ph of [0, 0.5]) {
      H.ph = ph; await H.adv(4); P.setMode('helm'); await H.adv(0.5); const L = { sea: +H.SEA.y.toFixed(2), boat: +B.position.y.toFixed(2) }; await H.E(1.5);   // up from the helm
      for (let k = 0; k < 14 && P.prompt !== 'E step ashore'; k++) { T.cam.reset(th); T.keys.add('KeyW'); T.pressed.add('KeyW'); await H.adv(0.1); } T.keys.clear(); await H.adv(0.2);
      L.deckPrompt = P.prompt; const y0 = P.position.y; await H.E(0.1); for (let k = 0; k < 30 && P.mode !== 'walk'; k++) await H.adv(0.1); await H.adv(1); L.ashore = P.mode; L.y = +P.position.y.toFixed(2); L.from = +y0.toFixed(2);
      await H.adv(1); L.stays = +P.position.y.toFixed(2); L.backPrompt = P.prompt; for (let k = 0; k < 20 && P.prompt !== 'E board the boat'; k++) await H.toward(B.position.x, B.position.z, 0.3, 0.1); L.backPrompt = P.prompt; await H.E(0.1); for (let k = 0; k < 150 && P.mode !== 'helm' && P.mode !== 'crew'; k++) await H.adv(0.1); L.aboard = P.mode; await H.adv(0.5); L.onDeck = +(P.position.y - B.position.y).toFixed(2); out.legs.push(L);
    }
    P.setMode('helm'); await H.adv(0.3); T.docking.castOff(); await H.adv(3); return out;
  }, id);
  if (r.no) { ok(id + ': the berth is there', false, r.no); continue; }
  ok(`${id}: made fast`, r.at.moored, r.said); const t = r.tide;
  ok(`${id}: through a whole tide she rides the level and her lines hold`, !t.lost && t.off < 0.35 && t.hi - t.lo > 0.8 && t.move < 1.5, t);
  for (const L of r.legs) { ok(`${id}: with the sea at ${L.sea} E steps ashore onto the quay`, L.deckPrompt === 'E step ashore' && L.ashore === 'walk' && L.stays > 0.7, L); ok(`${id}: with the sea at ${L.sea} E boards her again`, L.aboard === 'helm' || L.aboard === 'crew', L); }
}
if (want('anchor')) {
  const r = await h.ev(async () => {
    const T = __tw, B = T.boat, H = window.H; H.ph = 0; let x = 0, z = 0; for (let r = 60; r < 600; r += 4) { const g = T.world.groundAt(120, r); if (g < -4.2 && g > -9) { x = 120; z = r; break; } }
    B.position.set(x, 0, z); B.speed = 0; T.player.setMode('helm'); await H.adv(1); B.speed = 0; B.setAnchor(true); await H.adv(20); const at = H.see(), out = { at, tide: await H.tide() }; out.after = H.see(); B.setAnchor(false); await H.adv(5); return out; });
  ok('anchor: she rides the tide and her anchor holds', r.at.anchor === 'set' && !r.tide.lost && r.tide.off < 0.35 && r.tide.hi - r.tide.lo > 0.8 && r.tide.move < 30, r);
}
if (want('beach')) {
  const r = await h.ev(async () => {
    const T = __tw, H = window.H, W = T.world, P = T.player, g = (a, d) => W.groundAt(Math.sin(a) * d, Math.cos(a) * d); let best = null;   // home's gentlest beach clear of the dock
    for (let a = 0; a < 6.28; a += 0.05) { let d = 400; while (d > 40 && g(a, d) < 0) d -= 1; if (d <= 40) continue; const s = (g(a, d - 14) - g(a, d + 14)) / 28; if (g(a, d + 24) < -1.4 && g(a, d - 14) > 0.8 && s < 0.2 && !(Math.abs(Math.sin(a) * d) < 30 && Math.cos(a) < 0) && (!best || s > best.s)) best = { a, d, s }; }
    const { a, d } = best, X = (q) => Math.sin(a) * q, Z = (q) => Math.cos(a) * q, out = { best, legs: [] };
    for (const ph of [0, 0.5]) { H.ph = ph; T.boat.position.set(X(d + 60), 0, Z(d + 60)); __twTeleport(X(d + 26), Z(d + 26), 'swim', 0); await H.adv(4); const L = { sea: +H.SEA.y.toFixed(2), start: P.mode, startY: +(P.position.y - H.SEA.y).toFixed(2) }; L.left = +(await H.toward(X(d - 12), Z(d - 12), 60, 1)).toFixed(1); L.mode = P.mode; L.over = +(P.position.y - W.groundAt(P.position.x, P.position.z)).toFixed(2);
      L.leftOut = +(await H.toward(X(d + 26), Z(d + 26), 60, 1.5)).toFixed(1); await H.adv(0.6); L.out = P.mode; L.outY = +(P.position.y - H.SEA.y).toFixed(2); out.legs.push(L); }
    return out; });
  for (const L of r.legs) ok(`beach: with the sea at ${L.sea} you swim in, stand on the sand and swim out`, L.start === 'swim' && L.mode === 'walk' && L.left < 1.5 && Math.abs(L.over) < 0.25 && L.out === 'swim' && Math.abs(L.outY - L.startY) < 0.5, L);
}
ok('no console errors', !h.errors.length, h.errors.slice(0, 4).join(' | ').slice(0, 900)); await h.browser.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
