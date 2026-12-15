// Co-op: a friend's spearfishing float (out while a big fish runs with the float line) and the fish on their stringer show on
// the other page, near where the friend's own page draws them; presence stays small and an old client's (no fl, no sf) shows none.
// node --import ./tests/zone/on-index.mjs tests/coop/float-stringer.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = 8843;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = []; let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index.html?net=local&play=1&mute=1`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => { __tw.player.breath = 1; __tw.advance(x); }, step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(40); } };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and join', h.ok && j.ok, j.reason || '');
await A.evaluate(() => { const T = __tw; T.player.tool = 'spear'; T.state.g.bag.length = 0; __twTeleport(-200, -300, 'dive', -4, 0, 0.3); });
await adv(3);
const guestSees = () => B.evaluate(() => {
  const id = __tw.net.peers().find((q) => !q.isMe)?.peer, e = id ? __tw.remote.debug.get(id) : null; if (!e) return null;
  const fp = e.float && e.float.visible ? e.float.position : null;
  // every stringer instance drawn, with its distance from the friend's avatar
  const near = []; __tw.scene.traverse((o) => { if (!o.isInstancedMesh || !/^rp-stringer-/.test(o.name) || !o.visible) return; const M = new o.matrix.constructor(), V = e.rig.root.position.clone(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); V.setFromMatrixPosition(M); near.push(+V.distanceTo(e.rig.root.position).toFixed(2)); } });
  return { float: fp ? { x: fp.x, y: fp.y, z: fp.z } : null, line: !!(e.floatLine && e.floatLine.visible), lineLen: e.floatLine ? e.floatLine.scale.z : 0, stringer: e.stringer, drawn: __tw.remote.debug.stringerMeshes(), near, at: { x: e.x, y: e.y, z: e.z } };
});
let s = await guestSees();
ok('nothing speared yet: no float and an empty stringer', s && !s.float && !s.line && s.stringer.length === 0 && Object.keys(s.drawn).length === 0, JSON.stringify(s));

// 1. three speared fish (and a rod fish, which does not hang on the stringer)
const hostFish = await A.evaluate(() => {
  const T = __tw, P = T.player.position, near = T.life.fishNear(P.x, P.y, P.z, 200).filter((f) => f.species.family === 'bony'), ids = [], out = [];
  for (const f of near) { if (ids.includes(f.species.id)) continue; ids.push(f.species.id); out.push(f); if (out.length === 3) break; }
  if (out.length < 3) { const sp = near[0]; while (out.length < 3 && sp) out.push(sp); }
  for (const f of out) T.state.addCatch({ speciesId: f.species.id, name: f.species.name, length: f.length, weight: f.weight, method: 'spear' });
  T.state.addCatch({ speciesId: out[0].species.id, name: out[0].species.name, length: out[0].length, weight: out[0].weight, method: 'rod' });
  return out.map((f) => f.species.id);
});
await adv(3);
const hostStr = await A.evaluate(() => { const st = __tw.player.spearKit.debug.stringer; return st.items.slice(0, st.n).map((q) => ({ id: q.sp.id, cm: Math.round(q.sp.length * q.scale * 100) })); });
s = await guestSees();
const drawnN = Object.values(s.drawn).reduce((a, b) => a + b, 0);
ok(`the guest sees the host's stringer: ${hostStr.map((q) => q.id + ' ' + q.cm + ' cm').join(', ')}`, hostStr.length === 3 && JSON.stringify(s.stringer) === JSON.stringify(hostStr) && drawnN === 3, JSON.stringify({ hostFish, hostStr, guest: s.stringer, drawn: s.drawn }));
ok('the fish hang at the friend\'s hip (within 1.2 m of them)', s.near.length === 3 && s.near.every((d) => d < 1.2), JSON.stringify(s.near));

// 2. a big fish runs with the float line (the fight is held on: kit.fight keeps returning 'fight' and moves the fish away)
await A.evaluate(() => {
  const T = __tw, P = T.player, kit = P.spearKit, K = kit.debug.K, S = P.debug.spear;
  kit.data().float = 1;
  window._realFight = kit.fight;
  let ang = 0;
  kit.fight = (dt, t, S2, hand) => { ang += dt * 0.3; S2.pos.set(hand.x + Math.sin(ang) * 14, Math.max(T.world.groundAt(hand.x, hand.z) + 0.6, -6), hand.z + Math.cos(ang) * 14); K.fight.pay = 14; K.fight.taut = 0.3; return 'fight'; };
  K.shot = { float: true, monster: false, tearAt: -1, fight: true, hold: true, stoned: false };
  Object.assign(K.fight, { on: true, float: true, t: 0, stam: 1, T: 600, taut: 0, tautT: 0, kg: 22, name: 'amberjack', pay: 0, said: 1 });
  S.hit = S.hit || { weight: 22, species: { name: 'Amberjack' } }; S.shot = K.shot; S.state = 'fight'; S.t = 0; S.pos.copy(P.position); S.pos.z += 6;
});
await adv(3);
const hostFloat = await A.evaluate(() => { const b = __tw.player.spearKit.debug.floatBuoy, S = __tw.player.debug.spear; return { on: b.visible, x: b.position.x, z: b.position.z, end: { x: S.pos.x, y: S.pos.y, z: S.pos.z }, state: S.state }; });
s = await guestSees();
const dFloat = s.float ? Math.hypot(s.float.x - hostFloat.x, s.float.z - hostFloat.z) : 99;
ok(`a float out on the host is drawn on the guest (${dFloat.toFixed(2)} m from the host's, the line ${s.lineLen.toFixed(1)} m)`, hostFloat.on && s.float && s.line && dFloat < 1.0 && s.lineLen > 3, JSON.stringify({ hostFloat, guest: s.float, lineLen: s.lineLen }));
ok('the guest\'s float rides the sea surface', s.float && Math.abs(s.float.y - (await B.evaluate(async ([x, z]) => __tw.ocean.heightAt(x, z, (await import('/shared.js')).SHARED.time.value), [s.float.x, s.float.z]))) < 0.6, JSON.stringify(s.float));
// presence while both are out: small, and the whole presence well under the 3 KiB budget
const wire = await A.evaluate(async () => { const m = await import('/remote-players.js'); const o = m.localAvatarState(__tw.player, __tw.fishing, null); return { fl: JSON.stringify(o.a.fl), sf: JSON.stringify(o.a.sf), max: __tw.net.stats.maxBytes }; });
ok(`presence: fl ${wire.fl.length} bytes, sf ${wire.sf.length} bytes, the largest presence sent ${wire.max} bytes`, wire.fl.length < 70 && wire.sf.length < 140 && wire.max < 3072, JSON.stringify(wire));

// 3. the fight ends: the float is gone on the guest too
await A.evaluate(() => { const T = __tw, P = T.player, kit = P.spearKit; kit.fight = window._realFight; kit.debug.K.fight.on = false; const S = P.debug.spear; S.state = 'hand'; S.hit = null; S.shot = null; S.t = 0; });   // (back in the hand: the stand-in fish has no mesh to land)
await adv(3);
s = await guestSees();
ok('the fight over: no float on the guest', !s.float && !s.line, JSON.stringify({ host: await A.evaluate(() => __tw.player.debug.spear.state), s: s.float }));

// 4. an old client (no fl, no sf in its presence): nothing drawn, no errors
await A.evaluate(() => { const T = __tw, net = T.net, sp = net.setPresence.bind(net); net.setPresence = (p) => { if (p && p.pl && p.pl.a) { delete p.pl.a.fl; delete p.pl.a.sf; } return sp(p); }; });
await adv(3);
s = await guestSees();
ok('presence without fl and sf (an old client): no float and no stringer drawn', !s.float && s.stringer.length === 0 && Object.keys(s.drawn).length === 0, JSON.stringify(s));
ok('no console errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close(); process.exit(fails ? 1 : 0);
