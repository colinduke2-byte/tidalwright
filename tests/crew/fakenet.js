// A stand-in for net.js for the crew tests: same interface and wire habits (numbers rounded to 2 decimals, w.ack as
// [[peer, id]], requests riding in presence), over a BroadcastChannel between pages of one browser context.
// It runs on SIMULATION time (net.update(dt)), so tests driven by __tw.advance() see a steady, repeatable network:
// presence goes out every 55 ms and arrives lag +- jit ms later (uniform, seeded), a fraction `loss` never arrives.
export function createFakeNet({ role = 'host', peer = 'A', name = peer, pal = 'islander', lag = 0, jit = 0, loss = 0, seed = 1, channel = 'tw-crew-test' } = {}) {
  const ch = new BroadcastChannel(channel);
  let s = seed >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rounded = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? v : Math.round(v * 100) / 100) : v === null || typeof v !== 'object' ? v
    : Array.isArray(v) ? v.map(rounded) : Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, rounded(x)])));
  let mode = role, now = 0, lastPub = -1, reqSeq = 0;
  const own = { name, pal }, myReqs = [], handled = new Map(), infos = new Map(), queue = [], handlers = new Map(), reqHandlers = new Set();
  let list = [];
  const emit = (ev, ...a) => { for (const fn of handlers.get(ev) ?? []) fn(...a); };
  const rebuild = () => { list = [...infos.values()]; };
  ch.onmessage = (e) => {
    if (mode === 'solo' || !e.data || e.data.from === peer) return;
    if (e.data.bye) { queue.push({ at: now, m: e.data }); return; }
    if (rnd() < loss) return;
    queue.push({ at: now + (lag + (rnd() * 2 - 1) * jit) / 1000, m: e.data });
  };
  function deliver(m) {
    if (m.bye) { drop(m.from); return; }
    let i = infos.get(m.from);
    const fresh = !i;
    if (!i) { i = { peer: m.from, isMe: false, role: m.p.role, name: m.p.name, pal: m.p.pal, p: null, recvAt: now, sent: -1 }; infos.set(m.from, i); rebuild(); }
    i.recvAt = now;
    if (m.p.sent < i.sent) return;   // presence is latest-wins
    i.sent = m.p.sent; i.p = m.p; i.role = m.p.role; i.name = m.p.name; i.pal = m.p.pal;
    if (role !== 'host' || mode !== 'host') { if (i.role !== 'host') delete i.p.w; }
    if (fresh) emit('peerJoin', i);
    if (mode === 'host' && Array.isArray(m.p.req)) {
      let last = handled.get(m.from) || 0;
      for (const r of m.p.req) { if (r.id <= last) continue; last = r.id; handled.set(m.from, last); for (const fn of reqHandlers) fn(m.from, r); }
    }
    if (mode === 'guest' && i.role === 'host' && i.p.w && Array.isArray(i.p.w.ack)) {
      for (const a of i.p.w.ack) if (a[0] === peer) { while (myReqs.length && myReqs[0].id <= a[1]) myReqs.shift(); }
    }
  }
  function drop(id) {
    const i = infos.get(id); if (!i) return;
    infos.delete(id); handled.delete(id); rebuild(); emit('peerLeave', i);
    if (mode === 'guest' && i.role === 'host') { infos.clear(); rebuild(); mode = 'solo'; emit('mode', 'solo'); emit('hostLeft', { why: 'gone', name: i.name }); }
  }
  const net = {
    available: true, clockOffset: 0, stats: { bytes: 0, maxBytes: 0, sends: 0 },
    get mode() { return mode; }, get selfPeer() { return peer; },
    setPresence(patch) { for (const k in patch) { if (patch[k] == null) delete own[k]; else own[k] = patch[k]; } },
    peers: () => list,
    hostPresence() { if (mode === 'host') return own; for (const i of infos.values()) if (i.role === 'host') return i.p; return null; },
    // both players are in the home sea with their origins at its middle (net.js frame(), hostFrame())
    frame: () => ({ rg: 'home', ox: 0, oz: 0 }), hostFrame() { return mode === 'host' || net.hostPresence() ? net.frame() : null; },
    request(k, args) { const id = ++reqSeq, r = { ...(args || {}), id, k }; if (mode === 'guest') myReqs.push(r); else for (const fn of reqHandlers) fn(peer, r); return id; },
    onRequest(fn) { reqHandlers.add(fn); },
    on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, new Set()); handlers.get(ev).add(fn); },
    leave() { if (mode === 'solo') return; ch.postMessage({ from: peer, bye: true }); infos.clear(); rebuild(); mode = 'solo'; emit('mode', 'solo'); },
    update(dt) {
      now += dt;
      if (mode === 'solo') return;
      queue.sort((a, b) => a.at - b.at);
      while (queue.length && queue[0].at <= now) deliver(queue.shift().m);
      for (const [id, i] of infos) if (now - i.recvAt > (i.role === 'host' ? 5 : 8)) drop(id);
      if (mode === 'solo') return;
      if (now - lastPub >= 0.055 - 1e-9) {
        lastPub = now;
        own.v = 1; own.role = mode; own.sent = Math.round(now * 1000);
        const out = rounded(own);
        if (mode === 'guest') { if (myReqs.length) out.req = myReqs.slice(); delete out.w; }
        else { out.w = out.w || {}; out.w.ack = [...handled]; }
        const bytes = JSON.stringify(out).length; net.stats.bytes = bytes; net.stats.maxBytes = Math.max(net.stats.maxBytes, bytes); net.stats.sends++;
        ch.postMessage({ from: peer, p: out });
      }
    },
  };
  return net;
}
