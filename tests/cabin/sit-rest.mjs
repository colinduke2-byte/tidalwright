// The cabin's words, sitting at the table and resting by day, played in the browser: on every boat with a cabin, her own bunk and
// table fitted. Going below says where the way out is; at the table E sits you down (eyes at the seat, body on it) and E or a step
// gets you up; by day the bunk says "E rest until evening" and wakes you at 18:00, saved; then it says "E sleep until morning".
//   bash blane.sh node --import ./tests/zone/on-index.mjs tests/cabin/sit-rest.mjs [boat ids]      SHOTS=dir: a picture seated at each table
import { open } from '../zone/harness.mjs'; import fs from 'node:fs';
const h = await open('index.html', 'play=1', process.env.SHOTS ? { width: 640, height: 360 } : { width: 320, height: 180 }), ids = (process.argv[2] || 'sloop,cutter,schooner,classic,smack,lugger,catamaran,ketch,yacht,junk,brig,barque').split(','), SH = process.env.SHOTS;
const T0 = performance.now(), took = (w) => console.log(`     ${w}: ${((performance.now() - T0) / 1000).toFixed(0)} s`); h.page.on('console', (m) => { if (m.text().startsWith('sit-rest ')) took(m.text().slice(9)); });
let fails = 0; const ok = (c, m, x) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${c || x === undefined ? '' : ' ' + JSON.stringify(x)}`); if (!c) fails++; };
await h.ev((s) => { window.__shots = s; }, !!SH);
for (const id of ids) {
  const r = await h.ev(async (id) => {
    const tw = window.__tw, Y = await import('./shipyard.js'), { RIG } = await import('./ship.js'), O = {}; tw.freeze = true; tw.noRender = true; const t = Y.tierOf(id), adv = (s) => tw.advance(s);
    tw.state.g.yard = Y.cleanYard({ tier: t, owned: [0, t], up: { bunk: 1 } }, true); tw.yard.preview(null); (tw.ownership || tw.yard.own).giveAll({ table: 1 }); adv(0.2);
    tw.weather.force('calm', { instant: true }); tw.state.g.time = 11 * 50; tw.player.setMode('helm'); tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; tw.boat.setAnchor(true); adv(1); console.log(`sit-rest ${id} built`);
    const press = (c, s = 0.12) => { tw.pressed.add(c); tw.keys.add(c); adv(s); tw.keys.delete(c); };
    const G = RIG[t], hs = G.houses[G.cabin || 0]; tw.crew.standAt(0, hs.z0 - 0.3); adv(0.3); O.at = tw.player.prompt; press('KeyE'); adv(3); O.below = tw.cabins.below; O.msg = tw.player.message;
    const P = tw.cabins.plan, inB = (v) => { tw.boat.group.updateMatrixWorld(); return v.clone().applyMatrix4(tw.boat.group.matrixWorld.clone().invert()).toArray().map((q) => +q.toFixed(2)); };
    O.sits = []; console.log(`sit-rest ${id} below`);
    for (const sp of P.spots.filter((s) => s.seat)) {
      // walk up to it: the nearest place on the sole it answers from
      const W = P.walk; let best = null; for (let x = -2.2; x <= 2.2; x += 0.1) for (let z = P.za; z < P.zx; z += 0.1) { const d = Math.hypot(x - sp.at[0], z - sp.at[1]); if (d > sp.reach - 0.05 || (best && d >= best[2])) continue; tw.cabins.standAt(x, z); const l = tw.cabins.local; if (Math.hypot(l.x - x, l.z - z) < 0.02) best = [x, z, d]; }
      const q = { id: sp.id, best }; O.sits.push(q); if (!best) continue;
      tw.cabins.standAt(best[0], best[1]); adv(0.3); const eye0 = inB(tw.camera.position); tw.cabins.lookAtSpot(sp.id); adv(0.4); q.prompt = tw.player.prompt; press('KeyE'); adv(1.6);
      q.body = inB(tw.player.position); q.eye = inB(tw.camera.position); q.want = sp.seat; q.sole = P.sole; q.bench = tw.player.benchSeat; q.still = tw.cabins.below; q.pr2 = tw.player.prompt;
      q.face = Math.atan2(Math.sin(tw.player.facing - tw.boat.heading - sp.seat.f), Math.cos(tw.player.facing - tw.boat.heading - sp.seat.f));
      if (!window.__pic) { const c = tw.camera, p0 = c.position.clone(), q0 = c.quaternion.clone(); if (window.__shots) { tw.noRender = false; tw.fx.prepass(); c.position.copy(p0); c.quaternion.copy(q0); c.updateMatrixWorld(); tw.post.render(tw.scene, c, true); q.pic = tw.renderer.domElement.toDataURL('image/jpeg', 0.88); tw.noRender = true; } }
      press('KeyE'); adv(0.9); q.upE = [tw.player.benchSeat || 0, inB(tw.camera.position), eye0]; q.back = [tw.cabins.local.x, tw.cabins.local.z];
      tw.cabins.lookAtSpot(sp.id); adv(0.3); press('KeyE'); adv(1); q.again = tw.player.benchSeat > 0; tw.keys.add('KeyS'); adv(0.5); tw.keys.delete('KeyS'); q.upW = tw.player.benchSeat || 0; adv(0.4);
    }
    console.log(`sit-rest ${id} sat`); const b = P.spots.find((s) => s.id === 'bunk'), look = window.__look = () => { for (const [x, z] of [[b.x, b.z], [0, b.at[1]], [0, b.at[1] - 0.5], [-0.3, b.at[1] - 0.4]]) { tw.cabins.standAt(x, z); tw.cabins.lookAtSpot('bunk'); adv(0.35); if (/rest|sleep/.test(tw.player.prompt)) break; } return tw.player.prompt; };
    O.day = look(); O.d0 = tw.state.g.day; O.h0 = tw.state.hour(); let saves = 0; const sv = tw.state.save; tw.state.save = function (...a) { saves++; return sv.apply(this, a); }; press('KeyE', 0.2); adv(1.5); O.lie = !!tw.player.lie; O.saves = () => 0; window.__saves = () => saves; delete O.saves; O.busy = tw.travel.busy;
    return O;
  }, id).catch((e) => ({ err: e.message.slice(0, 400) }));
  if (r.err) { ok(false, `${id}: ran`, r.err); continue; }
  const door = ['sloop', 'lugger', 'catamaran'].includes(id);
  ok(r.below && r.msg === `Below deck. WASD to move about, E at the ${door ? 'door' : 'ladder'} to go up.`, `${id}: below, "${r.msg}"`);
  ok(r.sits.length > 0, `${id}: ${r.sits.length} seat(s) at a table`);
  for (const q of r.sits) {
    const w = q.want; if (q.pic) { fs.mkdirSync(SH, { recursive: true }); fs.writeFileSync(`${SH}/${id}-${q.id}.jpg`, Buffer.from(q.pic.split(',')[1], 'base64')); delete q.pic; }
    ok(q.best && q.prompt === 'E sit at the table', `${id} ${q.id}: "E sit at the table" (${q.prompt})`, q.best); if (!w) continue;
    ok(q.still && q.bench > 0.1 && Math.hypot(q.body[0] - w.x, q.body[2] - w.z) < 0.05 && Math.abs(q.body[1] - q.sole) < 0.05 && Math.abs(q.face) < 0.15, `${id} ${q.id}: he sits on the seat and faces the table`, q);
    ok(Math.abs(q.eye[1] - w.eye) < 0.06 && Math.hypot(q.eye[0] - w.x, q.eye[2] - w.z) < 0.2, `${id} ${q.id}: your eyes are at seated height (${q.eye[1]} m, want ${w.eye.toFixed(2)})`, q.eye);
    ok(q.upE[0] === 0 && Math.abs(q.upE[1][1] - q.upE[2][1]) < 0.06 && Math.hypot(q.back[0] - q.best[0], q.back[1] - q.best[1]) < 0.05, `${id} ${q.id}: E stands you up where you stood`, q.upE);
    ok(q.again && q.upW === 0, `${id} ${q.id}: and so does a step`);
  }
  ok(r.day === 'E rest until evening', `${id}: by day the bunk says "${r.day}"`);
  await h.page.waitForFunction(() => { const t = window.__tw; return !t.travel.busy && !t.state.paused; }, null, { timeout: 15000 }).catch(() => {});
  const e = await h.ev(() => { const tw = window.__tw; tw.advance(0.4); const hour = tw.state.hour(), prompt = window.__look();   // (he wakes facing the cabin: look at the bunk again)
    return { hour, day: tw.state.g.day, below: tw.cabins.below, saves: window.__saves(), prompt }; });
  ok(r.lie && Math.abs(e.hour - 18) < 0.1 && e.day === r.d0 && e.saves > 0 && e.below, `${id}: he lies down, rests from ${r.h0.toFixed(1)} to ${e.hour.toFixed(2)} the same day, and the game is saved`, { ...e, lie: r.lie, busy: r.busy });
  ok(e.prompt === 'E sleep until morning', `${id}: in the evening the bunk says "${e.prompt}"`);
}
ok(!h.errors?.length, 'no page errors', h.errors?.slice?.(0, 4)); console.log(fails ? `${fails} checks failed` : 'ALL PASS'); await h.close?.(); process.exit(fails ? 1 : 0);
