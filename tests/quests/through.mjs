// Play a side quest of quests-more.js in the real game, step by step, with the means a player has: the boat or the player is put
// near each step and then rows, walks or swims the last metres; E, the camera, the cook panel and the journal's buttons are the
// real ones. Given to the player, not earned: fish, timber, rope, cargo, pantry goods, the camera, coins and buildings.
//   node --import ./tests/zone/on-index.mjs tests/quests/through.mjs <quest id> <a|b> [<id> <a|b> ...]
// One small picture per step goes to $TW_PICS (default p4shots/quests). NOPICS=1 takes none.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open, ROOT } from '../zone/harness.mjs';
import { MORE } from '../../quests-more.js';

const PICS = process.env.TW_PICS || join(ROOT, 'p4shots/quests'); mkdirSync(PICS, { recursive: true });
const runs = []; for (let i = 2; i < process.argv.length; i += 2) runs.push([process.argv[i], process.argv[i + 1] || 'a']);
if (!runs.length) { console.log('usage: through.mjs <quest id> <a|b> ...'); process.exit(2); }

const h = await open('index.html', 'play=1&mode=walk&px=0&pz=-30&quests=all&hour=12', process.env.SMALL ? { width: 480, height: 270 } : { width: 960, height: 540 });
const MID = process.env.SMALL ? [240, 135] : [480, 270];   // SMALL=1: a quarter of the pixels, for a busy machine
const { page } = h;
page.setDefaultTimeout(240000);
// a page of headless Chrome whose mouse is captured grows by about 20 MB a second by itself, with no game in it (tests/photo/memory.mjs, CONTROL=1); this is what killed long runs
await page.evaluate(() => { Element.prototype.requestPointerLock = function () { return Promise.reject(new Error('no mouse capture in this test')); }; });
const t0 = Date.now(), log = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`);
await page.waitForFunction(() => window.__tw.people && window.__tw.wildlife && window.__tw.fishing && window.__tw.economy, null, { timeout: 120000 }).catch(() => log('some late modules are missing'));

await h.ev(async () => {
  const tw = __tw; tw.freeze = true; tw.noRender = true;
  const A = await import('./atlas.js'), P = await import('./quest-parts.js'), M = await import('./quests-more.js'), Q = await import('./quests.js'), W = await import('./wildlife.js');
  const ISL = Object.fromEntries(A.ISLANDS.map((I) => [I.id, I]));
  const T = window.T = { ISL, P, W, QUESTS: Object.fromEntries(Q.QUESTS.map((q) => [q.id, q])), M, stepOf: Q.stepOf, fails: [] };
  const g = () => tw.state.g;
  T.ground = (x, z) => tw.world.groundAt(x, z);
  T.walkY = (x, z) => { const a = tw.world.groundAt(x, z), b = tw.world.walkHeight ? tw.world.walkHeight(x, z) : null; return Number.isFinite(b) && b > a ? b : a; };
  T.load = (x, z) => { for (let i = 0; i < 300; i++) tw.world.update(i * 0.016 + 1, { x, y: 2, z }); };
  T.xz = (id, S, p) => P.spotXZ(T.QUESTS[id], S, p || S.at);
  T.rec = (id) => (g().quests.a || {})[id];
  T.done = (id) => (g().quests.d || {})[id];
  T.step = (id) => { const Qq = T.QUESTS[id], r = T.rec(id); if (!r) return null; const S = Qq.steps[r.s]; return S ? { i: r.s, S: S.k === 'choose' ? S : T.stepOf(Qq, r) } : { i: r.s, S: null }; };
  T.key = (id) => { const r = T.rec(id); return r ? `${r.s}:${r.n || 0}:${r.c ? '' : 'x'}` : 'done'; };
  T.hour = (x) => { g().time = x / 24 * 1200; };
  T.prep = (id, choice) => {
    const Qq = T.QUESTS[id], W2 = M.WHEN[id] || {};
    g().day = 190; if (W2.need === 'rains' || W2.need === 'dry') for (let d = 190; d < 400; d += 2) { g().day = d; if (tw.seasons.now().season === W2.need) break; }
    g().stats.earned = 200000; g().money = 8000; g().light = { ...(g().light || {}), lit: 5 };
    const H = g().home || (g().home = {}); H.claimed = true; H.lv = { ...(H.lv || {}), house: 1, aquarium: 1, smokehouse: 1, kitchen: 1 }; H.mat = {};
    g().bag.length = 0; g().hold.length = 0; if (g().cook) g().cook.pantry = {};
    g().upgrades = { ...(g().upgrades || {}), hold: 2, bag: 2 };
    const d = {}; for (const q of Object.values(T.QUESTS)) if (q.id !== id) d[q.id] = { c: q.id === 'q01' ? choice : 'a', day: 1 };
    g().quests = { a: {}, d, keep: [] }; T.hour(12); tw.state.emit('load');
    if (!(g().wild && g().wild.cam)) tw.wildlife.camera.buy();
  };
  /** The player on foot (or swimming) at x, z. */
  T.put = (x, z, mode = 'walk', y = null) => { T.load(x, z); if (tw.rowing.out) tw.rowing.reset(); tw.player.setMode(mode, { x, z, y: y ?? (mode === 'walk' ? T.walkY(x, z) + 0.05 : -0.6) }); tw.keys.clear(); tw.cam.settle(); };
  /** The boat lying at x, z, heading h, with you at the helm. */
  T.boatAt = (x, z, hd) => { T.load(x, z); tw.keys.clear(); tw.boat.position.set(x, 0, z); tw.boat.heading = hd; tw.boat.speed = 0; if (tw.boat.restoreRig) tw.boat.restoreRig({ anchor: 0 }); if (tw.player.mode !== 'helm') tw.player.setMode('helm'); tw.boat.position.set(x, 0, z); tw.cam.reset(hd); };
  /** A place for the boat d metres from a spot, with `need` metres of water all the way in. */
  T.seaStart = (x, z, d, need, a0 = 0) => {
    let best = null;
    for (let k = 0; k < 16; k++) { const a = a0 + k * Math.PI / 8, sx = x + Math.sin(a) * d, sz = z + Math.cos(a) * d; let top = -99; for (let u = 0; u <= 1.001; u += 0.05) top = Math.max(top, T.ground(sx + (x - sx) * u, sz + (z - sz) * u)); if (-top > need) return { x: sx, z: sz, a, depth: -top }; if (!best || -top > best.depth) best = { x: sx, z: sz, a, depth: -top }; }
    return best;
  };
  T.park = (x, z) => { for (let d = 14; d < 110; d += 6) { const s = T.seaStart(x, z, d, -99); for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (T.ground(px, pz) < -3 && s) { tw.boat.position.set(px, 0, pz); tw.boat.speed = 0; if (tw.boat.restoreRig) tw.boat.restoreRig({ anchor: 1 }); return d; } } } return -1; };
  const dist = (p, x, z) => Math.hypot(p.x - x, p.z - z);
  /** Walk (W held) toward x, z until until() or close; returns how it ended. */
  T.walk = (x, z, until, close = 0.6, max = 40) => {
    const p = tw.player.position; let best = 1e9, stuck = 0; tw.keys.add('KeyW');
    for (let t = 0; t < max; t += 0.1) {
      if (until()) { tw.keys.clear(); tw.advance(0.2); return { ok: true, d: +dist(p, x, z).toFixed(1) }; }
      const d = dist(p, x, z); if (d < close) break;
      tw.cam.reset(Math.atan2(x - p.x, z - p.z)); tw.advance(0.1);
      if (d < best - 0.1) { best = d; stuck = 0; } else if ((stuck += 0.1) > 3) { tw.keys.clear(); return { ok: false, why: 'blocked', d: +d.toFixed(1), at: [+p.x.toFixed(1), +p.z.toFixed(1)], mode: tw.player.mode }; }
    }
    tw.keys.clear(); for (let i = 0; i < 20 && !until(); i++) tw.advance(0.25);
    return { ok: until(), d: +dist(p, x, z).toFixed(1), why: 'arrived, nothing happened', mode: tw.player.mode, prompt: tw.player.prompt };
  };
  /** Row toward x, z; the oars stop inside `stop` metres. */
  T.row = (x, z, until, stop, max = 150) => {
    const b = tw.boat; let best = 1e9, stuck = 0;
    for (let t = 0; t < max; t += 0.25) {
      if (until()) { tw.keys.clear(); return { ok: true, d: +dist(b.position, x, z).toFixed(1), t }; }
      const d = dist(b.position, x, z);
      if (d > stop) { b.heading = Math.atan2(x - b.position.x, z - b.position.z); tw.keys.add('KeyW'); } else tw.keys.delete('KeyW');
      tw.advance(0.25);
      if (d > stop) { if (d < best - 0.2) { best = d; stuck = 0; } else if ((stuck += 0.25) > 12) { tw.keys.clear(); return { ok: false, why: 'the boat stops', d: +d.toFixed(1), depth: +(-T.ground(b.position.x, b.position.z)).toFixed(1), rowing: tw.rowing.out, speed: +b.speed.toFixed(2) }; } }
    }
    tw.keys.clear(); return { ok: until(), why: 'timed out', d: +dist(b.position, x, z).toFixed(1), rowing: tw.rowing.out, speed: +b.speed.toFixed(2), mode: tw.player.mode };
  };
  T.swim = (x, y, z, until, close = 1.2, max = 90) => {
    const p = tw.player.position; let best = 1e9, stuck = 0;
    for (let t = 0; t < max; t += 0.2) {
      if (until()) { tw.keys.clear(); return { ok: true, d: +dist(p, x, z).toFixed(1) }; }
      const d = dist(p, x, z); if (d < close) break;
      tw.cam.reset(Math.atan2(x - p.x, z - p.z), null); tw.keys.add('KeyW'); if (tw.player.breath != null) tw.player.breath = 1; tw.advance(0.2);
      if (d < best - 0.1) { best = d; stuck = 0; } else if ((stuck += 0.2) > 5) { tw.keys.clear(); return { ok: false, why: 'the swimmer stops', d: +d.toFixed(1), y: +p.y.toFixed(1), ground: +T.ground(p.x, p.z).toFixed(1) }; }
    }
    tw.keys.clear(); for (let i = 0; i < 80 && !until(); i++) { if (tw.player.breath != null) tw.player.breath = 1; tw.advance(0.25); }
    return { ok: until(), d: +dist(p, x, z).toFixed(1), why: 'arrived, nothing happened', y: +p.y.toFixed(1), mode: tw.player.mode };
  };
  /** Point the game camera at a world point. */
  T.aim = (x, y, z) => { const p = tw.player.position; tw.cam.reset(Math.atan2(x - p.x, z - p.z)); tw.advance(0.4); };
  T.animals = async () => (__tw.landlife ? __tw.landlife.animals.filter((a) => a.A || a.id).map((a) => ({ key: 'land:' + ((a.A && a.A.id) || a.id), x: a.x, y: a.y ?? a.h ?? T.ground(a.x, a.z), z: a.z })) : []);   // all there are on the island, not only those in view
  T.label = () => { const p = tw.player.position, it = tw.state.nearestInteractable(p.x, p.z); return it ? it.id + ' "' + it.label + '"' : ''; };
  T.others = (x, z, r) => { const out = []; let keep = (it) => !String(it.id).startsWith('quest-') && !out.includes(it.id); for (let i = 0; i < 4; i++) { const it = tw.state.nearestInteractable(x, z, keep); if (!it) break; out.push(it.id); } return out.filter((n) => !String(n).startsWith('quest-')); };
});

const ev = (f, a) => h.ev(f, a);
const key = async (code, secs = 0.2) => { await page.keyboard.down(code); await ev((s) => __tw.advance(s), secs); await page.keyboard.up(code); await ev(() => __tw.advance(0.1)); };
let picN = 0;
async function pic(name) {
  if (process.env.NOPICS) return;
  await ev(() => { __tw.noRender = false; });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { __tw.noRender = true; requestAnimationFrame(r); }))));   // two frames drawn, then none: a software frame takes seconds
  writeFileSync(join(PICS, name + '.jpg'), await page.screenshot({ type: 'jpeg', quality: 55, timeout: 180000 })); picN++;
}
/** A picture of a place from d metres off, the camera up metres above its ground. */
async function look(name, x, z, d = 6, up = 2.6, a = null) {
  if (process.env.NOPICS) return;
  const u = await ev(([x, z, d, up, a]) => { const tw = __tw, c = tw.camera, y = Math.max(0, T.walkY(x, z)); T.load(x, z);
    let best = a; if (best == null) { let bs = -1e9; for (let k = 0; k < 8; k++) { const q = k * Math.PI / 4, sx = x + Math.sin(q) * d, sz = z + Math.cos(q) * d, s = -Math.abs(T.walkY(sx, sz) - y) - (T.walkY((x + sx) / 2, (z + sz) / 2) > y + 1.5 ? 5 : 0); if (s > bs) { bs = s; best = q; } } }
    c.position.set(x + Math.sin(best) * d, y + up, z + Math.cos(best) * d); c.lookAt(x, y + 0.7, z); c.updateMatrixWorld(true);
    tw.post && tw.post.render ? tw.post.render(tw.scene, c) : tw.renderer.render(tw.scene, c); return tw.renderer.domElement.toDataURL('image/jpeg', 0.7); }, [x, z, d, up, a]);
  writeFileSync(join(PICS, name + '.jpg'), Buffer.from(u.split(',')[1], 'base64')); picN++;
}

if (process.env.ANOLES) { await ev(() => { const I = T.ISL.volcano; T.put(I.x + 153, I.z + 55); __tw.advance(3); }); console.log(await ev(async () => JSON.stringify((await T.animals()).filter((a) => a.key === 'land:anole').map((a) => [Math.round(a.x), Math.round(a.z)])))); }
// NODRAW=1: nothing is drawn at all (a software frame can take minutes on a busy machine); what a picture counts as is worked out, not seen
if (process.env.NODRAW) await ev(() => { __tw.renderer.render = () => {}; if (__tw.post?.render) __tw.post.render = () => {}; });
const results = [];
async function play(id, choice) {
  const tag = id + choice, faults = [], notes = [], Qm = MORE.find((q) => q.id === id);
  const fault = (s) => { faults.push(s); log(`  FAULT ${tag}: ${s}`); };
  await ev(([id, c]) => T.prep(id, c), [id, choice]);
  const start = await ev((id) => { const I = T.ISL[T.QUESTS[id].island]; let at = { x: I.x, z: I.z }; T.put(at.x, at.z); __tw.advance(1); return at; }, id);
  // take it in the journal, with the button
  await key('KeyJ'); await ev(() => { __tw.journal.page = 'quests'; });
  const btn = page.locator(`[data-q="${id}"][data-act="take"]`).first();
  if (await btn.count()) await btn.click({ timeout: 20000 }).catch((e) => fault('the Take it on button cannot be clicked: ' + e.message.split('\n')[0]));
  else fault('not offered in the journal: ' + await ev(() => __tw.journal.root.innerText.slice(0, 300)));
  await ev(() => __tw.advance(0.2)); await key('KeyJ');
  if (!(await ev((id) => !!T.rec(id), id))) { results.push({ tag, ok: false, faults }); return; }
  let shown = -1, guard = 0;
  while (guard++ < 12 && await ev((id) => !!T.rec(id), id)) {
    const st = await ev((id) => { const s = T.step(id), Q = T.QUESTS[id]; return { i: s.i, S: s.S, c: T.rec(id).c, end: T.ISL[Q.end || Q.island], giver: Q.giver }; }, id);
    const { i, S } = st, name = `${tag}-${i}`, before = await ev((id) => T.key(id), id);
    if (i !== shown) {   // the line that was said, and the line in the journal
      shown = i; const want = S ? S.text : `Go back to ${st.giver} at ${st.end.name}.`;
      await key('KeyJ'); await ev(() => { __tw.journal.page = 'quests'; });
      const now = await ev((id) => { const b = __tw.journal.root.querySelector(`[data-q="${id}"]`); const art = [...__tw.journal.root.querySelectorAll('.twq article')].find((a) => a.querySelector('li.now') && a.querySelector('b').textContent === T.QUESTS[id].title); return art ? art.querySelector('li.now').textContent : null; }, id);
      if (now !== want) fault(`step ${i}: the journal marks "${now}", not "${want}"`);
      if (!S || S.k !== 'choose') await key('KeyJ');
      else { await pic(name + '-choice'); const b = page.locator(`[data-q="${id}"][data-act="${choice}"]`).first(); await b.click({ timeout: 20000 }).catch((e) => fault(`step ${i}: choice button: ${e.message.split('\n')[0]}`)); await ev(() => __tw.advance(0.3)); await key('KeyJ'); }
    }
    log(`${tag} step ${i} ${S ? S.k : 'return'} ${S && S.text ? S.text.slice(0, 60) : ''}`);
    if (!S) {   // back to the giver: walk ashore at that island
      const r = await ev((id) => { const Q = T.QUESTS[id], I = T.ISL[Q.end || Q.island]; T.put(I.x, I.z); __tw.advance(2); return !!T.done(id); }, id);
      if (!r) fault('going back to the giver does not end it');
      await pic(name + '-done'); break;
    }
    if (S.k !== 'choose') await doStep(id, choice, S, i, name, fault, notes);
    await ev(() => __tw.advance(0.5));
    const after = await ev((id) => T.key(id), id);
    if (after === before) { fault(`step ${i} (${S.k}) did not advance; said: ${JSON.stringify(await ev(() => (__tw.quests?.lines || []).slice(-3)))}`); await pic(name + '-stuck'); break; }
  }
  const ok = await ev(([id, c]) => !!T.done(id) && T.done(id).c === c, [id, choice]);
  // what it leaves standing
  for (const p of Qm.props || []) {
    if (p.c && p.c !== choice) continue; if (!p.keep) continue;
    const w = await ev(([id, p]) => T.xz(id, {}, p.at), [id, p]);
    await ev(([x, z]) => { T.put(x + 3, z + 3); __tw.advance(1); }, [w.x, w.z]); await page.waitForTimeout(600); await ev(() => __tw.advance(0.5));
    const info = await ev(([x, z, k]) => { const g = __tw.scene.getObjectByName('quest-props'), m = g && g.children.find((c) => c.name === 'quest-' + k && Math.hypot(c.position.x - x, c.position.z - z) < 1); return m ? { y: +m.position.y.toFixed(2), ground: +T.ground(x, z).toFixed(2), walk: +T.walkY(x, z).toFixed(2), vis: m.visible } : null; }, [w.x, w.z, p.k]);
    if (!info || !info.vis) fault(`prop ${p.k} is not standing after the quest`); else notes.push(`prop ${p.k} y ${info.y} ground ${info.ground}`);
    await look(`${tag}-after-${p.k}`, w.x, w.z, p.k === 'notch' ? 9 : 5.5);
  }
  results.push({ tag, ok, faults, notes });
}

async function doStep(id, choice, S, i, name, fault, notes) {
  const stepKey = await ev((id) => T.key(id), id);
  await ev(([S]) => { T.hour(S.night ? 22 : S.evening || S.k === 'crab' ? 19 : 12); }, [S]);
  const moved = `T.key('${id}') !== '${stepKey}'`;
  const at = S.at ? await ev(([id, S]) => T.xz(id, S), [id, S]) : null;
  const on = S.on || (S.k === 'use' || S.k === 'whale' ? 'land' : 'any');
  if (S.k === 'use') {
    if (S.days) await ev((d) => { __tw.state.g.day += d; __tw.advance(1); }, S.days);
    await ev(([S, x, z]) => { const g = __tw.state.g; for (const [k, n] of Object.entries((S.take || {}).mat || {})) g.home.mat[k] = n; if ((S.take || S.has || {}).cargo) { for (const [k, n] of (S.take || S.has).cargo) if (__tw.economy.cargoCount(k) < n) __tw.economy.addCargo(k, n); }
      const f = (S.take || {}).fish || (S.has || {}).fish; if (f && !g.bag.some((q) => q.speciesId === f && !q.pres)) __tw.state.addCatch({ speciesId: f, name: f, length: 0.3, weight: 0.8, method: 'spear' });
      T.load(x, z); T.park(x, z); }, [S, at.x, at.z]);
    // walk up to it from each side that has dry ground
    const tries = [];
    for (let k = 0; k < 4; k++) {
      const r = await ev(([x, z, k, S, id]) => { const a = k * Math.PI / 2 + 0.3; let d = 7; while (d > 3 && T.walkY(x + Math.sin(a) * d, z + Math.cos(a) * d) < 0.3) d -= 1; const sx = x + Math.sin(a) * d, sz = z + Math.cos(a) * d; if (T.walkY(sx, sz) < 0.3) return { skip: true };
        T.put(sx, sz); __tw.advance(0.8); const r = T.walk(x, z, () => __tw.player.prompt === S.label, 0.5, 12); r.from = Math.round(a * 180 / Math.PI); r.prompt = __tw.player.prompt; r.near = T.label(); r.y = +(__tw.player.position.y - T.walkY(x, z)).toFixed(2); return r; }, [at.x, at.z, k, S, id]);
      if (!r.skip) tries.push(r);
      if (r.ok) break;
    }
    const good = tries.find((r) => r.ok);
    if (!good) fault(`step ${i}: the prompt "${S.label}" never shows; ${JSON.stringify(tries)}`);
    else { if (tries.length > 1) fault(`step ${i}: walking up failed from ${tries.length - 1} side(s): ${JSON.stringify(tries.slice(0, -1))}`); }
    const others = await ev(([x, z]) => T.others(x, z, 3), [at.x, at.z]); if (others.length) notes.push(`step ${i}: older E things in reach of the spot: ${others.join()}`);
    await pic(name);
    await look(name + '-spot', at.x, at.z, 6);
    const lying = await ev((L) => { const q = __tw.player.prompt; return q !== L && /^E pick up /.test(q) ? q : ''; }, S.label);   // (standing right on a find, the line offers the find first)
    await key('KeyE', 0.3);
    if (lying) { notes.push(`step ${i}: "${lying}" came first there, pressed again`); await key('KeyE', 0.3); }
    return;
  }
  if (S.k === 'go' || S.k === 'route') {
    const pts = S.k === 'go' ? [S.at] : await ev(([id, S]) => T.P.routePts(S, (q) => (__tw.state.g.quests.d[q] || {}).c), [id, S]);
    await ev(([S, x, z]) => { const need = S.has || S.take; if (need && need.cargo) for (const [k, n] of need.cargo) if (__tw.economy.cargoCount(k) < n) __tw.economy.addCargo(k, n); }, [S, at && at.x, at && at.z]);
    if (on === 'land') {
      if (S.take || S.has) await ev(([x, z]) => { T.load(x, z); T.park(x, z); }, [at.x, at.z]);
      let r;
      for (let k = 0; k < 4; k++) {
        r = await ev(([x, z, k, rr, m]) => { const a = k * Math.PI / 2; let d = rr + 6; while (d > 2 && T.walkY(x + Math.sin(a) * d, z + Math.cos(a) * d) < 0.3) d -= 1; if (T.walkY(x + Math.sin(a) * d, z + Math.cos(a) * d) < 0.3) return { skip: true }; T.put(x + Math.sin(a) * d, z + Math.cos(a) * d); __tw.advance(0.5); return T.walk(x, z, () => eval(m), 0.6, 40); }, [at.x, at.z, k, S.r, moved]);
        if (r.ok) break; if (!r.skip) fault(`step ${i}: walking to the spot from side ${k}: ${JSON.stringify(r)}`);
      }
      await pic(name); return;
    }
    for (let k = 0; k < pts.length; k++) {
      const w = await ev(([id, S, p]) => T.xz(id, S, p), [id, S, pts[k]]);
      const cnt = await ev((id) => T.key(id), id);
      const until = `T.key('${id}') !== '${cnt}'`;
      if (on === 'under') {
        if (k === 0) await ev(([x, z]) => { T.load(x, z); const s = T.seaStart(x, z, 24, 3); T.put(s.x, s.z, 'dive', Math.max(T.ground(s.x, s.z) + 1.5, -5)); __tw.advance(0.3); }, [w.x, w.z]);
        const r = await ev(([x, z, u]) => T.swim(x, Math.max(T.ground(x, z) + 1.2, -6), z, () => eval(u), 1.5, 140), [w.x, w.z, until]);
        if (!r.ok) fault(`step ${i} point ${k}: ${JSON.stringify(r)}`);
      } else {
        if (k === 0) {
          const s = await ev(([x, z, rr, need]) => { T.load(x, z); const s = T.seaStart(x, z, rr + 14, need); T.boatAt(s.x, s.z, Math.atan2(x - s.x, z - s.z)); __tw.advance(0.5); return s; }, [w.x, w.z, S.r, on === 'row' ? 0.9 : 2.6]);
          if (s.depth < (on === 'row' ? 0.9 : 2.6)) notes.push(`step ${i}: no straight way in with water from ${S.r + 14} m (best ${s.depth.toFixed(1)} m)`);
          if (!(await ev(() => __tw.rowing.out))) await key('KeyO', 0.5);
          if (!(await ev(() => __tw.rowing.out))) fault(`step ${i}: the oars did not come out: ${await ev(() => __tw.player.mode + ' ' + __tw.player.message)}`);
        }
        const r = await ev(([x, z, rr, u]) => T.row(x, z, () => eval(u), Math.min(rr * 0.5, 6), 220), [w.x, w.z, S.r, until]);
        if (!r.ok) fault(`step ${i} point ${k} [${pts[k]}]: ${JSON.stringify(r)}; said ${JSON.stringify(await ev(() => __tw.player.message))}`);
        else notes.push(`step ${i} point ${k}: counted ${r.d} m off after ${r.t} s`);
      }
      if (k === 0 || k === pts.length - 1) await pic(name + (pts.length > 1 ? '-' + k : ''));
      if ((await ev((id) => T.key(id), id)).split(':')[0] !== stepKey.split(':')[0]) break;
    }
    return;
  }
  if (S.k === 'shot') {
    const l = await ev(([id, S]) => T.xz(id, S, S.look), [id, S]);
    if (on === 'under') {
      await ev(([x, z, lx, lz]) => { T.load(x, z); const back = Math.hypot(x - lx, z - lz) > 1 ? Math.atan2(x - lx, z - lz) : 0; const s = T.seaStart(x, z, 14, 3, back); T.put(s.x, s.z, 'dive', -3); __tw.advance(0.3); }, [at.x, at.z, l.x, l.z]);
      const r = await ev(([x, z, lx, lz, rr]) => T.swim(x, -4, z, () => Math.hypot(__tw.player.position.x - x, __tw.player.position.z - z) < 4, 3, 60), [at.x, at.z, l.x, l.z, S.r]);
      if (!r.ok) fault(`step ${i}: ${JSON.stringify(r)}`);
      await ev(([lx, lz, x, z]) => { const p = __tw.player.position; if (Math.hypot(lx - p.x, lz - p.z) < 3) p.set(lx, p.y, lz - 7); __tw.cam.reset(Math.atan2(lx - p.x, lz - p.z)); __tw.advance(0.5); }, [l.x, l.z, at.x, at.z]);
    } else if (on === 'land') {
      const r = await ev(([x, z]) => { T.load(x, z); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, sx = x + Math.sin(a) * 5, sz = z + Math.cos(a) * 5; if (T.walkY(sx, sz) < 0.3) continue; T.put(sx, sz); __tw.advance(0.5); const r = T.walk(x, z, () => false, 1.2, 8); if (r.d < 3) return r; } return { d: 99 }; }, [at.x, at.z]);
      if (r.d > 3) fault(`step ${i}: cannot walk to the viewpoint ${JSON.stringify(r)}`);
      await ev(([x, z]) => T.aim(x, 1, z), [l.x, l.z]);
    } else if (on === 'water') {
      await ev(([x, z, lx, lz]) => { T.load(x, z); T.boatAt(x, z, Math.atan2(lx - x, lz - z)); __tw.advance(1); T.aim(lx, 0, lz); }, [at.x, at.z, l.x, l.z]);
    } else {   // any: from the water where the last step left you
      await ev(([lx, lz]) => { __tw.advance(0.5); T.aim(lx, 8, lz); }, [l.x, l.z]);
    }
    await takePhoto(name, fault, notes, i, moved);
    return;
  }
  if (S.k === 'photo') { await animalPhotos(id, S, i, name, fault, notes); return; }
  if (S.k === 'crab') {
    const c = await ev(() => { let best = null; const p = __tw.player.position; for (let dx = -40; dx <= 40; dx += 4) for (let dz = -40; dz <= 40; dz += 4) { const d = __tw.seasons.crabsNear(p.x + dx, p.z + dz); if (Number.isFinite(d) && (!best || d < best.d)) best = { d, x: p.x + dx, z: p.z + dz }; } return best; });
    if (!c) { await ev(() => __tw.advance(20)); }
    const c2 = c || await ev(() => { let best = null; const p = __tw.player.position; for (let dx = -60; dx <= 60; dx += 4) for (let dz = -60; dz <= 60; dz += 4) { const d = __tw.seasons.crabsNear(p.x + dx, p.z + dz); if (Number.isFinite(d) && (!best || d < best.d)) best = { d, x: p.x + dx, z: p.z + dz }; } return best; });
    if (!c2) { fault(`step ${i}: no crabs within 60 m of where the last step ended`); return; }
    // walk up to where they cross and turn the eye until one is in the picture, as a player does
    const c3 = await ev((at) => { const R = 5; for (let t = 0; t < 40; t++) { const a = t * 0.9, x = at.x + Math.sin(a) * R, z = at.z + Math.cos(a) * R; if (T.ground(x, z) < 0.3) continue; T.put(x, z); __tw.advance(0.5); const d = __tw.seasons.crabsNear(x, z); if (d < 5) return { x, z, d }; } return null; }, at || c2);
    notes.push(`step ${i}: beside the crabs ${JSON.stringify(c3)}`);
    await key('Digit3', 0.3); await page.mouse.click(...MID); await ev(() => __tw.advance(0.6));
    const seen = await ev(() => { let best = null; for (let k = 0; k < 48; k++) for (const p of [-0.35, -0.2]) { __tw.photo.look(k * Math.PI / 24, p); __tw.advance(0.05); const n = __tw.seasons.crabsSeen(__tw.camera); if (!best || n > best.n) best = { n, k, p }; } __tw.photo.look(best.k * Math.PI / 24 + Math.PI, 0.3); __tw.advance(0.05); return { ...best, away: __tw.seasons.crabsSeen(__tw.camera) }; });
    notes.push(`step ${i}: most crabs in one picture ${JSON.stringify(seen)}`);
    await page.mouse.click(...MID); await ev(() => __tw.advance(0.9)); if (await ev((m) => eval(m), moved)) fault(`step ${i}: a picture of the sky counted`);
    await ev((b) => { __tw.photo.look(b.k * Math.PI / 24, b.p); __tw.advance(0.05); }, seen); await pic(name + '-frame');
    await page.mouse.click(...MID); await ev(() => __tw.advance(0.6)); if (!await ev((m) => eval(m), moved)) fault(`step ${i}: the picture of the crabs did not count`);
    await look(name + '-crabs', c2.x, c2.z, 4, 2);
    return;
  }
  if (S.k === 'whale') {
    for (let visit = 0; visit < (S.n || 1); visit++) {
      if (visit) await ev(() => { __tw.state.g.day++; __tw.advance(1); });
      const r = await ev(([x, z, photo, k]) => { T.hour(10); T.put(x + 3, z + 3); __tw.advance(1); let t = 0; const got = () => { const e = __tw.encounters.get('whale'); return T.key('q34') !== k || (photo && e && e.witnessed); };
        while (t < 150 && !got()) { __tw.advance(0.5); t += 0.5; } const e = __tw.encounters.get('whale'), w = e && e.position, p = __tw.player.position; return { t, w: w ? { x: w.x, y: w.y, z: w.z, d: Math.hypot(w.x - p.x, w.z - p.z) } : null, got: got() }; }, [at.x, at.z, !!S.photo, await ev((id) => T.key(id), id)]);
      notes.push(`step ${i} visit ${visit}: whales ${r.got ? 'seen' : 'not seen'} after ${r.t} s${r.w ? `, ${r.w.d.toFixed(0)} m off` : ''}`);
      if (!r.got) { fault(`step ${i}: no whales in ${r.t} s`); return; }
      if (S.photo) {
        for (let tries = 0; tries < 6 && await ev(([id, k]) => T.key(id) === k, [id, stepKey]); tries++) {
          const w = await ev(() => { for (let t = 0; t < 20; t += 0.25) { const e = __tw.encounters.get('whale'); if (e && e.position && e.position.y > -1) break; __tw.advance(0.25); } const e = __tw.encounters.get('whale'); if (!e) return null; const w = e.position; T.aim(w.x, w.y, w.z); return { x: w.x, y: w.y, z: w.z }; });
          if (!w) break;
          await takePhoto(name + (tries ? '-' + tries : ''), fault, notes, i, moved, tries < 5);
        }
      } else await pic(name + '-' + visit);
    }
    return;
  }
  if (S.k === 'own') {
    await ev((S) => { for (const [k, n] of S.has.cargo || []) __tw.economy.addCargo(k, n); for (const [k, n] of Object.entries(S.has.pantry || {})) __tw.cooking.addIngredient(k, n); __tw.advance(1); }, S);
    notes.push(`step ${i}: the goods were given, not bought`); await pic(name); return;
  }
  if (S.k === 'catch') {
    await ev((S) => __tw.state.addCatch({ speciesId: S.sp, name: S.sp, length: 0.3, weight: 0.8, method: S.method || 'rod' }), S);
    notes.push(`step ${i}: the fish was given, not caught`); return;
  }
  if (S.k === 'cook') {
    await ev((S) => { const c = __tw.cooking; for (const k of ['salt', 'lime']) c.addIngredient(k, 3); for (const [k, n] of Object.entries((S.take || {}).pantry || {})) c.addIngredient(k, n);
      if (!__tw.state.g.bag.some((f) => f.speciesId === S.sp)) __tw.state.addCatch({ speciesId: S.sp, name: S.sp, length: 0.3, weight: 0.8, method: 'spear' });
      const f = __tw.world.fire; T.load(f.x, f.z); T.put(f.x + 2, f.z + 0.5); __tw.advance(1); }, S);
    await key('KeyE', 0.3);
    const rid = S.where[0] === 'stove' ? 'fishbroth' : 'muttonlime';
    const b = page.locator(`[data-act="cook"][data-id="${rid}"]`).first();
    if (!(await b.count())) { fault(`step ${i}: the cook panel has no ${rid} button: ${await ev(() => __tw.player.prompt)}`); return; }
    await pic(name + '-panel');
    await b.click({ timeout: 20000 }).catch((e) => fault(`step ${i}: ${e.message.split('\n')[0]}`));
    await page.waitForTimeout(2200); await page.locator('[data-act="take"]').first().click({ timeout: 8000 }).catch(() => {});
    await ev(() => __tw.advance(0.5)); await pic(name);
    await ev(() => { __tw.cooking.close(); __tw.advance(0.3); });
    return;
  }
  if (S.k === 'pot') {   // pots go over the side from the afterdeck, not from the helm: E leaves the helm, then stand by the rail
    const s = await ev(([x, z]) => { T.load(x, z); T.boatAt(x, z, 0); __tw.boat.restoreRig({ anchor: 1 }); __tw.advance(2); return { prompt: __tw.player.prompt, depth: -T.ground(x, z) }; }, [at.x, at.z]);
    await key('KeyE', 0.3); await ev(() => __tw.advance(2));
    await ev(() => { __tw.crew.standAt(0, 1.6); __tw.advance(1); });
    const deck = await ev(() => ({ mode: __tw.player.mode, prompt: __tw.player.prompt }));
    await pic(name);
    await key('KeyE', 0.3); await ev(() => __tw.advance(1));
    const set = await ev(() => ({ n: __tw.state.g.activities.pots.length, msg: __tw.player.message }));
    notes.push(`step ${i}: helm "${s.prompt}" (${s.depth.toFixed(1)} m), deck ${deck.mode} "${deck.prompt}", then "${set.msg}"`);
    if (!set.n) { fault(`step ${i}: no pot set`); return; }
    await ev(() => { __tw.state.g.day += 2; const p = __tw.state.g.activities.pots.at(-1); T.boatAt(p.x + 3, p.z, 0); __tw.advance(1); __tw.boat.restoreRig({ anchor: 1 }); if (__tw.player.mode !== 'crew') __tw.player.setMode('crew'); __tw.crew.standAt(0, 1.6); __tw.advance(1); });
    notes.push(`step ${i}: haul prompt "${await ev(() => __tw.player.prompt)}"`);
    await pic(name + '-haul');
    await page.keyboard.down('KeyE'); await ev(() => { for (let t = 0; t < 40 && __tw.state.g.activities.pots.length; t += 0.5) __tw.advance(0.5); }); await page.keyboard.up('KeyE');
    notes.push(`step ${i}: after hauling: ${await ev(() => __tw.state.g.activities.pots.length + ' pots down, ' + (__tw.player.message || ''))}`);
    return;
  }
  if (S.k === 'reach' || S.k === 'rescue') {
    await ev(() => __tw.advance(2));
    const inc = await ev(() => { const R = __tw.people.rescues, i = R.incident; return i ? { ref: i.ref, x: i.x, z: i.z, depth: -T.ground(i.x, i.z) } : null; });
    if (!inc) { fault(`step ${i}: no boat is out`); return; }
    const marked = await ev((id) => (__tw.world.mapPlaces || []).find((m) => m.id === 'quest-now-' + id), id);
    if (!marked || Math.hypot(marked.x - inc.x, marked.z - inc.z) > 60) fault(`step ${i}: the chart mark is ${marked ? Math.hypot(marked.x - inc.x, marked.z - inc.z).toFixed(0) + ' m from the boat' : 'missing'}`);
    const s = await ev(([x, z]) => { T.load(x, z); const s = T.seaStart(x, z, 40, 2.6, Math.PI * 0); const q = { x: x + (s.x - x), z: z + (s.z - z) }; T.boatAt(q.x, q.z, Math.atan2(x - q.x, z - q.z)); __tw.advance(1); return s; }, [inc.x, inc.z]);
    if (!(await ev(() => __tw.rowing.out))) await key('KeyO', 0.5);
    const r = await ev(([x, z]) => T.row(x, z, () => { const i = __tw.people.rescues.incident; return !!i && i.near && Math.hypot(__tw.boat.position.x - i.x, __tw.boat.position.z - i.z) < 14; }, 8, 90), [inc.x, inc.z]);
    if (!r.ok) fault(`step ${i}: cannot come alongside: ${JSON.stringify(r)}`);
    await ev(() => __tw.advance(1));
    notes.push(`step ${i}: ${inc.depth.toFixed(1)} m of water; prompt "${await ev(() => __tw.player.prompt)}"`);
    // aground at low water: a player waits for the tide, lying by her
    const w = await ev(() => { const b = __tw.boat, x = b.position.x, z = b.position.z; let t = 0; while (/Wait for the flood/.test(__tw.player.prompt || '') && t < 1500) { __tw.advance(10); t += 10; b.position.x = x; b.position.z = z; b.speed = 0; } return { t, prompt: __tw.player.prompt }; });
    if (w.t) notes.push(`step ${i}: waited ${w.t} s for the flood; then prompt "${w.prompt}"`);
    await look(name + '-boat', inc.x, inc.z, 16, 5);
    if (S.k === 'reach') { await pic(name); return; }
    await pic(name);
    await key('KeyE', 0.4); await ev(() => __tw.advance(1));
    const st = await ev(() => { const i = __tw.people.rescues.incident; return i ? { towing: !!i.towing, taken: i.taken, type: i.type } : null; });
    notes.push(`step ${i}: after E ${JSON.stringify(st)}; "${await ev(() => __tw.player.message)}"`);
    if (st && st.towing) {
      await pic(name + '-tow');
      const r2 = await ev((ref) => { const R = __tw.people.rescues, to0 = T.M.QUEST_SITES[ref].to, to = to0.by ? to0[(__tw.state.g.quests.d[to0.by] || {}).c] || to0.b : to0, b = __tw.boat; const end = to.harbour ? { x: -1500, z: -3060 } : to; let t = 0;
        for (; t < 4000 && R.incident; t++) { const dx = end.x - b.position.x, dz = end.z - b.position.z, d = Math.hypot(dx, dz) || 1; b.heading = Math.atan2(dx, dz); const v = Math.min(1.2, d); b.position.x += dx / d * v; b.position.z += dz / d * v; if (t % 100 === 0) T.load(b.position.x, b.position.z); __tw.advance(0.2); if (d < 2) { __tw.advance(10); break; } }
        return { left: !!R.incident, t, at: [Math.round(b.position.x), Math.round(b.position.z)] }; }, S.boat);
      if (r2.left) fault(`step ${i}: the tow does not end at its place ${JSON.stringify(r2)}`);
    }
    return;
  }
  fault(`step ${i}: this script has no way to do a ${S.k} step`);
}

/** The camera as a player takes it: 3, a click to the eye, a click to take. */
async function takePhoto(name, fault, notes, i, moved, quiet = false, zoom = 0, track = null) {
  const tr = (s) => { if (process.env.TRACE) log('    photo: ' + s); };
  tr('3'); await key('Digit3', 0.3);
  tr('raise'); await page.mouse.click(...MID); await ev(() => __tw.advance(0.6));
  if (zoom) { await page.mouse.wheel(0, -zoom); await ev(() => __tw.advance(0.3)); }   // a small fish: zoom in, as a player would
  tr('picture of the viewfinder'); await pic(name);
  // turn the viewfinder onto the animal, up and down too, as the mouse would (track: a fish's key, or a point)
  if (track) await ev((t) => { const P = __tw.photo; if (!P?.active) return; const e = P.eye; let h = t;
    if (typeof t === 'string') h = __tw.life.fishNear(e.x, e.y, e.z, 6).filter((h) => h.species.id === t).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y, a.z - e.z) - Math.hypot(b.x - e.x, b.y - e.y, b.z - e.z))[0];
    if (h) { P.look(Math.atan2(h.x - e.x, h.z - e.z), Math.atan2(h.y - e.y, Math.hypot(h.x - e.x, h.z - e.z) || 0.1)); __tw.advance(0.05); } }, track);
  tr('shutter'); await ev(() => { window.__last = null; __tw.state.on('photo', (p) => { window.__last = p; }); });
  await page.mouse.click(...MID); tr('clicked'); await ev(() => __tw.advance(0.6));
  tr('done');
  const p = await ev(() => window.__last && { key: __last.key, stars: __last.stars });
  const ok = await ev((m) => eval(m), moved);
  notes.push(`step ${i}: photo ${JSON.stringify(p)}`);
  if (!p) fault(`step ${i}: no picture taken (camera ${await ev(() => String(__tw.wildlife.camera.active) + ' ' + __tw.player.tool)})`);
  else if (!ok && !quiet) fault(`step ${i}: the picture ${JSON.stringify(p)} does not count`);
  await ev(() => { __tw.photo?.lower?.(); __tw.wildlife.camera.close(); __tw.player.tool = 'spear'; __tw.advance(0.3); });
}

async function animalPhotos(id, S, i, name, fault, notes) {
  if (S.key.startsWith('land:')) {
    let used = [];
    for (let n = 0; n < (S.n || 1); n++) {
      let done = false;
      for (let tries = 0; tries < 4 && !done; tries++) {
        const a = await ev(async ([k, used, apart, tries]) => { const L = (await T.animals()).filter((a) => a.key === k && used.every(([x, z]) => Math.hypot(a.x - x, a.z - z) > apart)); const p = __tw.player.position; L.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); return L[tries] || null; }, [S.key, used, (S.apart || 0) + 5, tries]);
        if (process.env.TRACE) log(`    animal ${n}.${tries}: ${a ? `at ${a.x.toFixed(0)},${a.z.toFixed(0)}` : 'none in view'}`);
        if (!a) {   // the animals are only made near you: go and look in another part of the wood
          await ev(([u, k]) => { const [x, z] = u, q = k * Math.PI / 2; T.put(x + Math.sin(q) * 55, z + Math.cos(q) * 55); __tw.advance(1.5); }, [used.at(-1) || [(await ev(() => __tw.player.position.x)), (await ev(() => __tw.player.position.z))], tries]); continue; }
        await ev((a) => { let best = 0; for (let k = 0; k < 8; k++) { const q = k * Math.PI / 4; if (Math.abs(T.walkY(a.x + Math.sin(q) * 2.8, a.z + Math.cos(q) * 2.8) - a.y) < 1.2) { best = q; break; } } T.put(a.x + Math.sin(best) * 2.8, a.z + Math.cos(best) * 2.8); __tw.advance(2.2); T.aim(a.x, a.y, a.z); }, a);
        const key0 = await ev((id) => T.key(id), id);
        await takePhoto(`${name}-${n}${tries ? '-' + tries : ''}`, fault, notes, i, `T.key('${id}') !== '${key0}'`, true, 0, { x: a.x, y: a.y + 0.06, z: a.z });
        done = await ev(([id, k]) => T.key(id) !== k, [id, key0]); if (done) used.push([a.x, a.z]);
        if (process.env.TRACE) log(`    ${done ? 'counted' : 'not counted'}: ${notes.at(-1)}; ${await ev((a) => { const p = __tw.player.position; return `player ${Math.hypot(a.x - p.x, a.z - p.z).toFixed(1)} m from it, ${p.y.toFixed(1)} against ${a.y.toFixed(1)}`; }, a)}`);
      }
      if (!done) { fault(`step ${i}: no ${S.key} picture counted`); return; }
    }
    return;
  }
  // a reef fish: dive beside one on the home reef
  for (let tries = 0; tries < 8; tries++) {
    const f = await ev(([k, tries]) => { const R = __tw.world.reef; if (tries === 0) { T.load(R.x, R.z); T.put(R.x, R.z, 'dive', -3); __tw.advance(4); }
      const L = __tw.life.fishNear(R.x, -4, R.z, 90).filter((h) => h.species.id === k); const p = __tw.player.position; L.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); const a = L[tries % Math.max(1, L.length)]; return a ? { x: a.x, y: a.y, z: a.z, n: L.length } : null; }, [S.key, tries]);
    if (!f) { fault(`step ${i}: no ${S.key} on the home reef`); return; }
    await ev(([f, k]) => { T.put(f.x, f.z - 1.1, 'dive', f.y - 0.6); __tw.advance(0.2); const h = __tw.life.fishNear(f.x, f.y, f.z, 4).find((h) => h.species.id === k) || f; T.aim(h.x, h.y, h.z); }, [f, S.key]);
    const key0 = await ev((id) => T.key(id), id);
    await takePhoto(`${name}${tries ? '-' + tries : ''}`, fault, notes, i, `T.key('${id}') !== '${key0}'`, true, tries < 2 ? 0 : 300 * (tries % 3 + 1), S.key);
    if (await ev(([id, k]) => T.key(id) !== k, [id, key0])) return;
  }
  fault(`step ${i}: eight tries and no ${S.key} picture counted`);
}

for (const [id, c] of runs) {
  try { await play(id, c); } catch (e) { results.push({ tag: id + c, ok: false, faults: ['script: ' + e.message.split('\n').slice(0, 3).join(' ')] }); log(e.stack.slice(0, 600)); await ev(() => { __tw.keys.clear(); __tw.noRender = true; __tw.cooking?.close?.(); }).catch(() => {}); }
  const R = results.at(-1); log(`RESULT ${R.tag} ${R.ok ? 'PLAYED THROUGH' : 'NOT DONE'}\n  ${[...R.faults.map((f) => 'FAULT ' + f), ...(R.notes || [])].join('\n  ')}`);
}
log(`${picN} pictures; page errors: ${h.errors.slice(0, 6).join(' | ').slice(0, 900) || 'none'}`);
await h.close();
process.exit(results.every((r) => r.ok) ? 0 : 1);
