// Tidewright network transport: one small interface over
//   (a) the claude.ai artifact `room` capability (named rooms, presence only), and
//   (b) a local fake built on BroadcastChannel for tests and two-tab play (?net=local),
//       with simulated latency, jitter and loss (&lag=120&jit=40&loss=0.05, ms and 0..1).
//
// const t = await createTransport({ kind: 'room' | 'local', lag, jit, loss })   // null when unavailable
// t.kind                       'room' | 'local'
// const r = await t.join(name)  rejects with { code, message } like the room capability
// r.name
// r.presence(patch)            merge top-level fields into own presence (null removes); sent whole, coalesced ~30 Hz.
//                              Resolves, or rejects { code: 'invalid_argument', message } (over 4 KiB, bad keys, ...).
// r.peers()                    frozen snapshot of everyone in the room, self included; the SAME array until something
//                              changes, and unchanged peers keep the same object: [{ peer, isMe, sameTab, presence, updatedAt }]
// r.onPeers(fn)                fn({ peers, joined, left, updated }) at most once per tick; first call presents the room as joined
// r.connected() / r.onConnection(fn)
// r.leave()                    idempotent
//
// The fake follows the room's rules: presence merged per top-level field and delivered whole, late joiners get
// everyone's current presence, a closed tab disappears (pagehide sends a goodbye; otherwise a 4 s heartbeat timeout),
// per-sender order is kept (like a socket), keys must be identifiers, 4 KiB limit, nesting at most 8 deep.
// Test hooks on a local room: r.sim.setOffline(bool), r.sim.stats { sent, received, dropped }.

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const FORBIDDEN_KEYS = new Set(Object.getOwnPropertyNames(Object.prototype).concat(['prototype']));
const BAD_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f­​-‏‪-‮⁠-⁤﻿]/;
const NAME_RE = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
const MAX_BYTES = 4096;
const enc = new TextEncoder();

/** Byte size of the JSON text of v (UTF-8). */
export function jsonBytes(v) { return enc.encode(JSON.stringify(v)).length; }

/** Why the room would refuse this presence object, or '' if it is fine. */
export function presenceProblem(obj) {
  const walk = (v, depth) => {
    if (depth > 8) return 'nested more than 8 deep';
    if (v === null || typeof v === 'boolean') return '';
    if (typeof v === 'number') return Number.isFinite(v) ? '' : 'a number that is not finite';
    if (typeof v === 'string') return v.length > 1024 ? 'a string longer than 1 KiB' : BAD_CHARS.test(v) ? 'a string with control or invisible characters' : '';
    if (Array.isArray(v)) { for (const x of v) { const p = walk(x, depth + 1); if (p) return p; } return ''; }
    if (typeof v === 'object') {
      for (const k of Object.keys(v)) {
        if (!KEY_RE.test(k) || k.length > 64 || FORBIDDEN_KEYS.has(k)) return `the key "${k.slice(0, 20)}" (keys must be identifiers)`;
        const p = walk(v[k], depth + 1); if (p) return p;
      }
      return '';
    }
    return 'a value that is not plain JSON';
  };
  const p = walk(obj, 1);
  if (p) return p;
  const n = jsonBytes(obj);
  return n > MAX_BYTES ? `${n} bytes, over the 4 KiB limit` : '';
}

const err = (code, message) => { const e = new Error(message); e.code = code; return e; };
const later = (fn) => setTimeout(fn, 0);

// ------------------------------------------------------------------------------------------------
// (a) The artifact room capability. The namespace may take up to 10 s to arrive; callers await it off the hot path.
async function roomTransport() {
  let room = null;
  try { room = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('room') : null; } catch (e) { room = null; }
  if (!room || typeof room.join !== 'function') return null;
  return {
    kind: 'room',
    async join(name) {
      if (!NAME_RE.test(name)) throw err('invalid_argument', 'Room names are lower-case letters, digits, dot, dash or underscore.');
      const r = await room.join(name);   // rejects { code, message }
      let left = false;
      return {
        name: r.name,
        presence: (patch) => r.presence(patch),
        peers: () => r.peers(),
        onPeers: (fn) => r.onPeers(fn, (e) => console.warn('Room listener stopped:', e && e.code)),
        connected: () => !left && r.connected(),
        onConnection: (fn) => r.onConnection(fn, () => {}),
        async leave() { if (left) return; left = true; try { await r.leave(); } catch (e) { /* already gone */ } },
        sim: null,
      };
    },
  };
}

// ------------------------------------------------------------------------------------------------
// (b) The local fake.
const ID_ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789';
function makePeerId(digitFirst) {
  const a = new Uint8Array(16); crypto.getRandomValues(a);
  let s = '';
  for (let i = 0; i < 16; i++) s += ID_ALPHA[a[i] % ID_ALPHA.length];
  // the room's peer ids are opaque; ?pid=num makes ours start with a digit to catch code that uses them as object keys
  if (digitFirst) s = String(2 + (a[0] % 8)) + s.slice(1); else if (/^[0-9]/.test(s)) s = 'k' + s.slice(1);
  return s;
}
let tabPeer = null;   // one peer id per page load, like the room's per-document label

function localTransport({ lag = 0, jit = 0, loss = 0, digitFirst = false } = {}) {
  if (typeof BroadcastChannel !== 'function') return null;
  tabPeer = tabPeer || makePeerId(digitFirst);
  const self = tabPeer;
  const HEARTBEAT = 1000, TIMEOUT = 4000, FLUSH = 33;
  return {
    kind: 'local',
    async join(name) {
      if (!NAME_RE.test(name)) throw err('invalid_argument', 'Room names are lower-case letters, digits, dot, dash or underscore.');
      await new Promise((r) => setTimeout(r, 30 + Math.random() * 40));   // admission takes a moment
      const ch = new BroadcastChannel('tw-fake-room:' + name);
      const others = new Map();            // peer -> { peer, presence, updatedAt, lastHeard, lastSeq }
      const deliverAt = new Map();         // per-sender order: never deliver before the previous message
      let own = {}, ownSeq = 0, dirty = false, flushT = 0, lastSent = 0, left = false, offline = false;
      let snapshot = Object.freeze([]), selfObj = null;
      const peerObjs = new Map();          // peer -> frozen Peer (reused while unchanged)
      const listeners = new Set(), connListeners = new Set();
      let pending = { joined: new Map(), left: new Map(), updated: new Map() }, notifyQueued = false, firstDelivery = true;
      const stats = { sent: 0, received: 0, dropped: 0 };

      const frozenPeer = (peer, presence, updatedAt, mine) =>
        Object.freeze({ peer, by: null, isMe: mine, sameTab: mine, kind: 'viewer', guest: false, presence, updatedAt });
      function rebuild() {
        const arr = [];
        if (!selfObj) selfObj = frozenPeer(self, Object.freeze({ ...own }), Date.now(), true);
        arr.push(selfObj);
        for (const o of others.values()) {
          let p = peerObjs.get(o.peer);
          if (!p || p.presence !== o.presence) { p = frozenPeer(o.peer, o.presence, o.updatedAt, false); peerObjs.set(o.peer, p); }
          arr.push(p);
        }
        snapshot = Object.freeze(arr);
      }
      function queueNotify() {
        if (notifyQueued) return; notifyQueued = true;
        later(() => {
          notifyQueued = false; if (left) return;
          rebuild();
          const pick = (m) => Object.freeze([...m.keys()].map((id) => snapshot.find((p) => p.peer === id)).filter(Boolean));
          const leftArr = Object.freeze([...pending.left.values()]);
          const change = firstDelivery
            ? { peers: snapshot, joined: snapshot, left: Object.freeze([]), updated: Object.freeze([]) }
            : { peers: snapshot, joined: pick(pending.joined), left: leftArr, updated: pick(pending.updated) };
          firstDelivery = false;
          pending = { joined: new Map(), left: new Map(), updated: new Map() };
          for (const fn of listeners) { try { fn(change); } catch (e) { console.error(e); } }
        });
      }
      function send(msg) {
        if (left || offline) return;
        msg.from = self; stats.sent++;
        try { ch.postMessage(msg); } catch (e) { /* channel closed */ }
      }
      function flush() {
        flushT = 0; if (!dirty || left) return;
        dirty = false; lastSent = performance.now();
        send({ t: 'pres', seq: ++ownSeq, p: own });
      }
      function scheduleFlush() {
        dirty = true; if (flushT) return;
        const wait = Math.max(0, FLUSH - (performance.now() - lastSent));
        flushT = setTimeout(flush, wait);
      }
      function apply(m) {
        if (left || offline) return;
        stats.received++;
        const now = Date.now();
        if (m.t === 'bye') {
          const o = others.get(m.from); if (!o) return;
          others.delete(m.from); peerObjs.delete(m.from); deliverAt.delete(m.from);
          pending.joined.delete(m.from); pending.updated.delete(m.from);
          pending.left.set(m.from, frozenPeer(o.peer, o.presence, o.updatedAt, false)); queueNotify();
          return;
        }
        let o = others.get(m.from);
        if (!o) {
          o = { peer: m.from, presence: Object.freeze({}), updatedAt: now, lastHeard: now, lastSeq: -1 };
          others.set(m.from, o); pending.left.delete(m.from); pending.joined.set(m.from, true); queueNotify();
          if (m.t !== 'hello') later(() => send({ t: 'state', seq: ownSeq, p: own }));   // a peer we lost track of: re-assert
        }
        o.lastHeard = now;
        if (m.t === 'hello') send({ t: 'state', seq: ownSeq, p: own });   // late joiners get our current presence
        if ((m.t === 'pres' || m.t === 'state' || m.t === 'hello') && m.p && typeof m.p === 'object' && m.seq > o.lastSeq) {
          o.lastSeq = m.seq;
          o.presence = Object.freeze(JSON.parse(JSON.stringify(m.p)));
          o.updatedAt = now;
          if (!pending.joined.has(m.from)) pending.updated.set(m.from, true);
          queueNotify();
        }
      }
      ch.onmessage = (e) => {
        const m = e.data; if (!m || typeof m !== 'object' || m.from === self) return;
        if (loss > 0 && m.t !== 'bye' && Math.random() < loss) { stats.dropped++; return; }
        const d = lag + Math.random() * jit;
        if (d <= 0) { apply(m); return; }
        const now = performance.now();
        const at = Math.max(now + d, deliverAt.get(m.from) || 0);
        deliverAt.set(m.from, at);
        setTimeout(() => apply(m), at - now);
      };
      const beat = setInterval(() => {
        if (left || offline) return;
        if (performance.now() - lastSent > HEARTBEAT * 0.9) { lastSent = performance.now(); send({ t: 'hb' }); }
        const now = Date.now();
        for (const o of others.values()) {
          if (now - o.lastHeard > TIMEOUT) {
            others.delete(o.peer); peerObjs.delete(o.peer); deliverAt.delete(o.peer);
            pending.joined.delete(o.peer); pending.updated.delete(o.peer);
            pending.left.set(o.peer, frozenPeer(o.peer, o.presence, o.updatedAt, false)); queueNotify();
          }
        }
      }, 250);
      const onHide = () => send({ t: 'bye' });
      window.addEventListener('pagehide', onHide);
      send({ t: 'hello', seq: ownSeq, p: own });
      rebuild();

      const room = {
        name,
        presence(patch) {
          if (left) return Promise.reject(err('invalid_argument', 'This room was left.'));
          if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return Promise.reject(err('invalid_argument', 'presence() takes an object.'));
          const next = { ...own };
          for (const k of Object.keys(patch)) { if (patch[k] === null) delete next[k]; else next[k] = patch[k]; }
          const problem = presenceProblem(next);
          if (problem) return Promise.reject(err('invalid_argument', 'Presence refused: ' + problem + '.'));
          own = JSON.parse(JSON.stringify(next));
          selfObj = frozenPeer(self, Object.freeze({ ...own }), Date.now(), true); pending.updated.set(self, true); queueNotify();
          scheduleFlush();
          return Promise.resolve();
        },
        peers: () => snapshot,
        onPeers(fn) { listeners.add(fn); queueNotify(); return () => listeners.delete(fn); },
        connected: () => !left && !offline,
        onConnection(fn) { connListeners.add(fn); later(() => { if (connListeners.has(fn)) fn(!left && !offline); }); return () => connListeners.delete(fn); },
        async leave() {
          if (left) return;
          send({ t: 'bye' }); left = true;
          clearInterval(beat); if (flushT) clearTimeout(flushT);
          window.removeEventListener('pagehide', onHide);
          listeners.clear(); connListeners.clear();
          try { ch.close(); } catch (e) { /* closed */ }
        },
        sim: {
          stats,
          get peer() { return self; },
          setOffline(v) {
            v = !!v; if (v === offline || left) return;
            offline = v;
            for (const fn of connListeners) { try { fn(!offline); } catch (e) { console.error(e); } }
            if (!offline) { send({ t: 'hello', seq: ++ownSeq, p: own }); }   // re-assert on reconnect
          },
        },
      };
      return room;
    },
  };
}

/** The transport for this page: the local fake with ?net=local, else the room capability, else null. Never throws. */
export async function createTransport(opts = {}) {
  try {
    if (opts.kind === 'local') return localTransport(opts);
    return await roomTransport();
  } catch (e) {
    console.info('Co-op transport unavailable:', e && e.message);
    return null;
  }
}
