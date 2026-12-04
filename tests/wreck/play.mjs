// node tests/wreck/play.mjs : pickups (every one, by E), pages and the journal hook, air pockets, a falling beam, the
// whole salvage loop (buy a lift bag, fix it, it rises, tow it home, sell it), then a reload: everything taken stays taken.
import { open } from '../zone/harness.mjs';
const h = await open('index-wreck.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); window.__pages = []; __tw.wrecks.onPage((S, p) => __pages.push(p.id)); });
const WZ = { x: 3100, z: -3200 };
const go = async (x, z) => h.ev(([x, z]) => { __twTeleport(x + 25, z, 'dive', -8); __tw.advance(3); __tw.wrecks.buildNow(x, z, 60); }, [x, z]);
let fails = 0;
const ids = ['galleon', 'schooner', 'steamer-bow', 'steamer-stern', 'ancient', 'home', 'plane', 'sub'];
const where = { galleon: [WZ.x + 150, WZ.z - 40], schooner: [WZ.x - 60, WZ.z - 250], 'steamer-bow': [WZ.x - 230, WZ.z + 110], 'steamer-stern': [WZ.x - 230, WZ.z + 110], ancient: [WZ.x + 40, WZ.z + 320] };
for (const id of ids) {
  if (where[id]) await go(...where[id]);
  const r = await h.ev((id) => {
    const W = __tw.wrecks, s = W.sections.find((q) => q.id === id), V = __tw.player.position.constructor, st = __tw.state;
    if (!s) return { id, err: 'no section' };
    if (s.state !== 'live') { __twTeleport(s.cx + 20, s.cz, 'dive', s.cy + 3); __tw.advance(1); W.buildNow(s.cx, s.cz, 5); }
    const out = [];
    for (const p of s.pickups) {
      st.g.bag.length = 0;
      // an open spot within reach of the pickup (the diver's centre must be 0.45 m clear of everything)
      let best = null, bd = -1;
      for (let k = 0; k < 400; k++) { const a = k * 2.4, r = 0.5 + (k % 20) * 0.08, y = p.y + 0.3 + ((k * 7) % 13) * 0.08; const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, d = s.sdf(x, y, z); const dp = Math.hypot(x - p.x, (y - p.y) * 0.8, z - p.z); if (dp > 1.9) continue; if (s.pickups.some((o) => o !== p && !st.g.found[o.id] && Math.hypot(x - o.x, (y - o.y) * 0.8, z - o.z) < dp + 0.05)) continue; if (d > bd) { bd = d; best = [x, y, z]; } if (d > 0.6) break; }
      const w = new V(...best).applyMatrix4(s.M);
      __twTeleport(w.x, w.z, 'dive', w.y); __tw.advance(0.1); __tw.player.position.copy(w); __tw.player.velocity.set(0, 0, 0); W.update(0.2, __tw.clock.t, w);
      const money0 = st.g.money, near = W.near, ok0 = !!near && near.id === p.id;
      __tw.player.onInteract(__tw.clock.t);
      const found = !!st.g.found[p.id], got = p.kind === 'loot' || p.kind === 'chest' ? st.g.bag.some((b) => b.speciesId === 'loot-' + p.loot) : true, paid = p.kind === 'money' || p.kind === 'chest' ? st.g.money - money0 : 0;
      out.push({ id: p.id, kind: p.kind, clear: +bd.toFixed(2), prompted: ok0 ? near.label : (near ? 'other: ' + near.id : 'none'), found, got, paid });
    }
    return { id, out };
  }, id);
  for (const q of r.out || []) { const ok = q.found && q.got && q.clear >= 0.4 && !q.prompted.startsWith('other') && q.prompted !== 'none'; if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', id, JSON.stringify(q)); }
  if (r.err) { fails++; console.log('FAIL', id, r.err); }
}
console.log('pages read via hook:', await h.ev(() => __pages.join(',')));
console.log('stories:', await h.ev(() => __tw.wrecks.stories.map((S) => `${S.id} ${S.pages.filter((p) => p.found).length}/${S.pages.length}`).join('; ')));
// air pockets
await go(WZ.x + 150, WZ.z - 40);
for (const [id, k] of [['galleon', 0], ['sub', 0]]) {
  const r = await h.ev(([id, k]) => {
    const W = __tw.wrecks; let s = W.sections.find((q) => q.id === id);
    if (s.state !== 'live') { __twTeleport(s.cx + 20, s.cz, 'dive', s.cy + 3); __tw.advance(1); W.buildNow(s.cx, s.cz, 5); }
    const A = s.kit.air[k], V = __tw.player.position.constructor, w = new V((A.x0 + A.x1) / 2, A.y1 - 0.5, (A.z0 + A.z1) / 2).applyMatrix4(s.M);
    __twTeleport(w.x, w.z, 'dive', w.y); __tw.player.position.copy(w);
    const sw = __tw.player; const b0 = __tw.dive?.breath ?? null;
    __tw.advance(2);
    const p = __tw.player.position, l = p.clone().applyMatrix4(s.Mi);
    return { id, air: __tw.player.airAt(p), local: [l.x, l.y, l.z].map((v) => +v.toFixed(2)), airY: +s.air[k].airY.toFixed(2), py: +p.y.toFixed(2), mode: __tw.player.mode };
  }, [id, k]);
  if (!r.air) fails++; console.log(r.air ? 'ok  ' : 'FAIL', 'air', JSON.stringify(r));
}
// beam
await go(WZ.x + 150, WZ.z - 40);
{
  const r = await h.ev(() => {
    const W = __tw.wrecks, s = W.sections.find((q) => q.id === 'galleon'), B = s.beams[0], V = __tw.player.position.constructor;
    const w = new V((B.a[0] + B.b0[0]) / 2 - 0.2, B.b0[1] - 0.2, (B.a[2] + B.b0[2]) / 2 + 0.6).applyMatrix4(s.M);
    __twTeleport(w.x, w.z, 'dive', w.y); __tw.player.position.copy(w); const st0 = B.state; __tw.advance(0.2); const st1 = B.state; __tw.advance(3);
    return { before: st0, touched: st1, after: B.state, saved: !!__tw.state.g.found['wk-beam-galleon'], silt: W.stats.silt };
  });
  const ok = r.after === 'down' && r.saved; if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', 'beam', JSON.stringify(r));
}
// salvage: buy a bag, fix it to a cannon, it rises, the boat takes it in tow, sell it at the dock
{
  const r = await h.ev(() => {
    const W = __tw.wrecks, st = __tw.state, out = {};
    st.g.money = 1000; out.buy = W.buyLiftBag().note; out.bags = st.g.wrecks.bags;
    const it = W.salvage.find((q) => q.kind === 'cannon'); if (!it) return { err: 'no cannon on the seabed' };
    __twTeleport(it.x + 1.2, it.z, 'dive', it.y + 0.9); __tw.player.position.set(it.x + 1.2, it.y + 0.9, it.z); __tw.advance(0.3);
    out.prompt = W.near && W.near.label; __tw.player.onInteract(__tw.clock.t);
    __tw.advance(1); out.afterE = W.salvage.find((q) => q.id === it.id).state;
    let t = 0; while (W.salvage.find((q) => q.id === it.id).state === 'rising' && t < 60) { __tw.advance(1); t++; } out.riseSeconds = t;
    const s2 = W.salvage.find((q) => q.id === it.id); out.surfaced = s2.state;
    __tw.player.setMode('helm'); __tw.boat.position.set(s2.x + 4, 0, s2.z); __tw.advance(0.5); out.tow = W.salvage.find((q) => q.id === it.id).state;
    out.sellAway = W.sellTow().note;
    const dk = __tw.world.dock; __tw.boat.position.set(dk.x + 8, 0, (dk.zroot + dk.zend) / 2); __tw.advance(0.5);
    const m0 = st.g.money; out.sell = W.sellTow().note; out.paid = st.g.money - m0; out.found = !!st.g.found[it.id];
    return out;
  });
  const ok = r.paid > 0 && r.found && r.tow === 'tow'; if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', 'salvage', JSON.stringify(r));
}
// save, reload: what was taken stays taken
const before = await h.ev(() => { __tw.state.save(); return Object.keys(__tw.state.g.found).filter((k) => k.startsWith('wk-') || k.startsWith('pg-')).length; });
await h.page.reload();
try { await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 }); } catch (e) { console.log('reload failed', h.errors.slice(0, 10).join('\n')); await h.page.screenshot({ path: '/tmp/claude-0/-home-user-Paper-Trading-App/1a36a0b4-d2b1-56ce-be4a-36ac0f6d8992/scratchpad/reload.png' }); process.exit(1); }
const after = await h.ev(() => { __tw.state.load(); __tw.freeze = true; __tw.advance(0.3); __twTeleport(3250 + 25, -3240, 'dive', -8); __tw.advance(3); __tw.wrecks.buildNow(3250, -3240, 60); const s = __tw.wrecks.sections.find((q) => q.id === 'galleon'); return { found: Object.keys(__tw.state.g.found).filter((k) => k.startsWith('wk-') || k.startsWith('pg-')).length, galleonLeft: s && s.state === 'live' ? s.pickups.filter((p) => !__tw.state.g.found[p.id]).length : 'not live', glints: s && s.glints ? s.glints.geometry.attributes.position.count : 0, beam: s && s.beams[0].state }; });
const okS = after.found === before && after.galleonLeft === 0; if (!okS) fails++;
console.log(okS ? 'ok  ' : 'FAIL', 'save', JSON.stringify({ before, ...after }));
console.log(fails ? `FAIL: ${fails}` : 'all play checks passed');
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
