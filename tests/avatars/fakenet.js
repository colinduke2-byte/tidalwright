// Fake net for testing remote-players.js: scripted players with simulated lag, jitter, loss and out-of-order delivery.
// fake.add(id, { name, pal, joinAt, leaveAt, path(T) -> pl, ev(T) -> [] }), fake.update(dt) once per sim step.
// T is the sender's TRUE time in seconds; samples carry sent = (T + clockOffset) * 1000.
export function createFakeNet(opts = {}) {
  const o = { lag: 0.15, jit: 0.04, loss: 0.05, rate: 20, clockOffset: 4321.5, seed: 7, ...opts };
  let seed = o.seed >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let T = 0;
  const players = [], queue = [], list = [];
  const api = {
    opts: o, get T() { return T; },
    add(id, spec) {
      const pl = { id, name: spec.name, pal: spec.pal, joinAt: spec.joinAt ?? 0, leaveAt: spec.leaveAt ?? 1e9, path: spec.path, ev: spec.ev ?? null,
        next: spec.joinAt ?? 0, entry: null, active: false, sentCount: 0 };
      players.push(pl); return pl;
    },
    clear() { players.length = 0; queue.length = 0; list.length = 0; },
    // the true state of a player at true time Tq (for error measurement)
    truth(id, Tq) { const p = players.find((q) => q.id === id); return p ? p.path(Tq) : null; },
    update(dt) {
      T += dt;
      for (const p of players) {
        if (T < p.joinAt) continue;
        while (p.next <= T && p.next <= p.leaveAt) {
          const st = p.next; p.next += 1 / o.rate;
          if (rnd() < o.loss) continue;
          const arrive = st + o.lag + rnd() * o.jit;
          const pres = { v: 1, role: 'guest', name: p.name, pal: p.pal, sent: (st + o.clockOffset) * 1000, pl: p.path(st) };
          if (p.ev) pres.ev = p.ev(st);
          queue.push({ arrive, p, pres, st });
        }
      }
      queue.sort((a, b) => a.arrive - b.arrive);
      while (queue.length && queue[0].arrive <= T) {
        const q = queue.shift(), p = q.p;
        if (T > p.leaveAt + o.lag + 0.2) continue;
        if (!p.entry) { p.entry = { peer: p.id, isMe: false, role: 'guest', name: p.name, pal: p.pal, p: null, recvAt: 0 }; }
        p.entry.p = q.pres; p.entry.recvAt = T * 1000; p.active = true;   // later arrival wins even if its `sent` is older
      }
      list.length = 0;
      for (const p of players) if (p.entry && T <= p.leaveAt + o.lag + 0.2) list.push(p.entry);
    },
    peers() { return list; },
  };
  return api;
}

// ---- path helpers: all take true time and return a `pl` ----
const r2 = (v) => Math.round(v * 100) / 100;
export function walkPath({ cx, cz, r, speed = 3.3, tool = 'spear', phase = 0, mode = 'walk', y = 0.5, extras = null }) {
  // a circle of radius r around (cx, cz) at the given ground speed
  return (T) => {
    const w = speed / r, a = phase + T * w;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const vx = -Math.sin(a) * speed, vz = Math.cos(a) * speed;
    const pl = { m: mode, x: r2(x), y: typeof y === 'function' ? r2(y(x, z, T)) : y, z: r2(z), f: r2(Math.atan2(vx, vz)), vx: r2(vx), vz: r2(vz), tool, seat: null, a: {} };
    if (extras) extras(pl, T);
    return pl;
  };
}
