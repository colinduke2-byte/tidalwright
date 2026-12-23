// A gift and a sale over the real net.js (local transport, two worker threads, a third of the messages lost):
//   node --import ./tests/zone/on-index.mjs tests/coop/trade-net-node.mjs
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
if (!isMainThread) {
  globalThis.location = { search: '?net=local&loss=0.3&lag=40' }; globalThis.window = globalThis; window.addEventListener = () => {}; window.removeEventListener = () => {};
  const N = await import('../../net.js'), { createCoopHome } = await import('../../coophome.js'), { createCoopTrade } = await import('../../cooptrade.js'), { createGameState } = await import('../../state.js');
  const store = new Map(), state = createGameState(); state.store = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }; state.newGame(); state.g.money = 100;
  const net = await N.createNet({ palettes: { islander: 1 } }), sharedW = {}, player = { position: { x: 0, z: 0 }, mode: 'walk', say() {} }; net.setPresence({ w: sharedW });
  const coop = createCoopHome({ state, net, sharedW, player }), ct = createCoopTrade({ state, net, coop, player });
  setInterval(() => { net.update(0.05); ct.update(0.05); }, 50);
  const cmds = { host: () => net.host({ name: 'Ana' }), join: (c) => net.join(c, { name: 'Ben' }), peer: () => ct.friends().map((f) => [f.peer, !!f.p?.cx]), fish: () => state.giveItem({ speciesId: 'sardine', name: 'Salted sardine', length: 0.2, weight: 0.3, method: 'rod', caughtDay: 1, caughtTime: 0, pres: 'salt', presAt: 1, presF: 0.93, presWhere: 'cliffs' }),
    give: (to) => ct.give(to, ct.lots()[0].src), offer: (to) => ct.offer(to, ct.lots()[0].src, 30), accept: () => { const o = ct.book().offers.find((x) => x.to === net.selfPeer); return o ? ct.accept(`${o.from}:${o.id}`) : null; },
    look: () => ({ money: state.g.money, bag: state.g.bag.length, inbox: ct.inbox(), esc: ct.escrow().length, rx: (state.g.ctrade.rx || []).length }), leave: () => net.leave() };
  parentPort.on('message', async ([id, c, a]) => { let r; try { r = await cmds[c](a); } catch (e) { r = { threw: String(e.stack) }; } parentPort.postMessage([id, JSON.parse(JSON.stringify(r ?? null))]); });
  parentPort.postMessage(['up']);
} else {
  let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  ' + JSON.stringify(i)}`); if (!c) fails++; };
  const mk = async () => { const w = new Worker(new URL(import.meta.url), { execArgv: process.execArgv.filter((a) => !a.startsWith('--max-old')) }), wait = new Map(); let n = 0, up; const ready = new Promise((r) => { up = r; }); w.on('message', ([id, r]) => { if (id === 'up') up(); else { wait.get(id)(r); wait.delete(id); } }); await ready; return { w, do: (c, a) => new Promise((r) => { wait.set(++n, r); w.postMessage([n, c, a]); }) }; };
  const until = async (f, s = 25) => { const t = Date.now(); let v; while (!(v = await f()) && Date.now() - t < s * 1000) await new Promise((r) => setTimeout(r, 100)); return v; };
  const A = await mk(), B = await mk(), h = await A.do('host'), j = await B.do('join', h.code); ok('joined', h.ok && j.ok, [h, j]);
  for (const [G, X, how] of [[A, B, 'give'], [B, A, 'offer']]) {
    const p = await until(async () => (await G.do('peer')).find((e) => e[1])); await G.do('fish'); const r = await G.do(how, p?.[0]); ok(how + ' begins', r.ok, r);
    if (how === 'offer') ok('accepted', (await until(() => X.do('accept')))?.ok);
    const x = await until(async () => { const v = await X.do('look'), g = await G.do('look'); return v.inbox.length === 1 && !v.rx && !g.esc ? v : null; }), g = await G.do('look');
    ok(how + ' settles, and neither keeps a record of it', !!x && !g.bag && g.money === (how === 'offer' ? 130 : 100), [x, g]); const pres = x?.inbox[0].lot[8]; ok('and it is still salted', pres?.[0] === 'salt' && Math.abs(pres[2] - 0.93) < 1e-9 && pres[3] === 'cliffs', x?.inbox);
  }
  await B.do('leave'); await A.do('leave'); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
}
