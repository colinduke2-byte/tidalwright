// Co-op through Steam, without Steam (docs/DESKTOP.md "Co-op on Steam"): node tests/desktop/steam-coop.mjs   (about 10 s)
// A fake Steam (lobbies, invites, P2P packets with session requests) stands in for the steamworks.js binding, so the real
// desktop/steam.js controller, the real 'steam' backend in net-transport.js and the real net.js run end to end in plain
// Node: one player hosts, a friend accepts the invite in "Steam", joins, both see each other's presence, requests reach
// the host, and leaving works both ways. It also checks what must be refused: typed codes on Steam, invites to other
// games or other versions, packets from people outside the lobby, sessions from strangers, and a packaged build with
// Valve's test app ID. What it cannot prove (the real binding, the overlay, two PCs on Steam): the PC checks in
// docs/BACKLOG.md.
import { createRequire } from 'node:module';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const require = createRequire(join(ROOT, 'desktop', 'package.json'));
const S = require('./steam.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000) { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(25); } return !!fn(); }

// ---- a fake Steam: lobbies, invites and P2P, shaped like steamworks.js 0.4.0's client -----------------------------------
function fakeSteam() {
  const clients = new Map();   // steamId (string) -> client
  const lobbies = new Map();   // lobby id (string) -> { id, data, members: Set<string>, max }
  let nextLobby = 109775240000000000n;
  const fire = (key, cbNum, v) => { const c = clients.get(key); if (c) for (const fn of c._cbs.get(cbNum) || []) fn(v); };
  const memberChange = (L, who) => { for (const m of L.members) fire(m, 5, { lobby: L.id, user_changed: BigInt(who), making_change: BigInt(who), member_state_change: 0 }); };
  function lobbyObj(L, owner) {
    return {
      id: L.id,
      leave() { if (L.members.delete(owner)) { memberChange(L, owner); if (!L.members.size) lobbies.delete(String(L.id)); } },
      openInviteDialog() { clients.get(owner)._invites++; },
      getMembers: () => [...L.members].map((k) => ({ steamId64: BigInt(k), steamId32: '', accountId: 0 })),
      getData: (k) => (k in L.data ? L.data[k] : null),
      mergeFullData(d) { Object.assign(L.data, d); return true; },
      setJoinable() { return true; },
    };
  }
  function client(id, name) {
    const key = String(id);
    const c = {
      _cbs: new Map(), _inbox: [], _held: new Map(), _accepted: new Set(), _invites: 0, _sessionRequests: [],
      localplayer: { getSteamId: () => ({ steamId64: BigInt(id), steamId32: '', accountId: 0 }), getName: () => name },
      matchmaking: {
        async createLobby(type, max) { const L = { id: nextLobby++, data: {}, members: new Set([key]), max, type }; lobbies.set(String(L.id), L); return lobbyObj(L, key); },
        async joinLobby(lid) {
          const L = lobbies.get(String(lid)); if (!L) throw new Error('no such lobby');
          if (L.members.size >= L.max) throw new Error('lobby full');
          L.members.add(key); memberChange(L, key); return lobbyObj(L, key);
        },
      },
      networking: {
        sendP2PPacket(to, type, buf) {
          const r = clients.get(String(to)); if (!r) return false;
          if (r._accepted.has(key)) { r._inbox.push({ data: Buffer.from(buf), size: buf.length, steamId: { steamId64: BigInt(key) } }); return true; }
          if (!r._held.has(key)) { r._held.set(key, []); r._sessionRequests.push(key); fire(String(to), 6, { remote: BigInt(key) }); }
          if (r._held.has(key)) r._held.get(key).push(Buffer.from(buf));   // queued until accepted (a refusal never delivers)
          return true;
        },
        isP2PPacketAvailable: () => (c._inbox.length ? c._inbox[0].size : 0),
        readP2PPacket: () => c._inbox.shift(),
        acceptP2PSession(from) {
          const k = String(from); c._accepted.add(k);
          for (const b of c._held.get(k) || []) c._inbox.push({ data: b, size: b.length, steamId: { steamId64: BigInt(k) } });
          c._held.delete(k);
        },
      },
      overlay: { activateInviteDialog() { c._invites++; } },
      callback: { register(n, fn) { if (!c._cbs.has(n)) c._cbs.set(n, []); c._cbs.get(n).push(fn); return { disconnect() { const a = c._cbs.get(n); a.splice(a.indexOf(fn), 1); } }; } },
    };
    clients.set(key, c);
    return c;
  }
  return { client, lobbies, fire, invite: (toId, lobbyId, fromId) => fire(String(toId), 8, { lobby_steam_id: BigInt(lobbyId), friend_steam_id: BigInt(fromId) }), raw: (L) => lobbyObj(L, '0') };
}

// One player: the fake client, the real controller (main process) and a bridge shaped like preload.js's steam object
// (calls cross "IPC" asynchronously, as they do in Electron).
function player(steam, id, name) {
  const client = steam.client(id, name);
  const subs = { message: new Set(), members: new Set(), invite: new Set() };
  const logs = [];
  const ctl = S.createSteamController({ client, log: (l) => logs.push(l), emit: (kind, p) => setTimeout(() => { for (const fn of subs[kind]) fn(p); }, 0) });
  const ipc = (fn) => new Promise((r) => setTimeout(() => r(fn()), 1));
  const listen = (set, fn) => { set.add(fn); return () => set.delete(fn); };
  const bridge = {
    status: () => ipc(() => ctl.status()),
    openLobby: (room, role) => ipc(() => ctl.openLobby(String(room), role === 'host' ? 'host' : 'guest')),
    leaveLobby: () => setTimeout(() => ctl.leaveLobby(), 1),
    inviteFriends: () => setTimeout(() => ctl.inviteFriends(), 1),
    send: (text, to) => setTimeout(() => ctl.send(String(text), typeof to === 'string' ? to : null), 1),
    takeInvite: () => ipc(() => ctl.takeInvite()),
    declineInvite: () => setTimeout(() => ctl.declineInvite(), 1),
    onMessage: (fn) => listen(subs.message, fn), onMembers: (fn) => listen(subs.members, fn), onInvite: (fn) => listen(subs.invite, fn),
  };
  return { id, client, ctl, bridge, logs, subs };
}

// ---- 1. app ID rules and the command line ------------------------------------------------------------------------------
ok('the real app ID is still the placeholder (null)', S.STEAM_APP_ID === null);
ok('a packaged build never starts as Valve\'s test app, even with --steam-test-app', S.appIdFor({ packaged: true, argv: ['--steam-test-app'] }) === null);
ok('a dev run with --steam-test-app uses the test app (480)', S.appIdFor({ packaged: false, argv: ['--steam-test-app'] }) === 480);
ok('without an app ID Steam is not started and the binding is not loaded', (() => { let loaded = false; const r = S.initSteam({ packaged: true, argv: [], load: () => { loaded = true; return {}; } }); return r.available === false && !loaded; })());
{
  const r = S.initSteam({ packaged: false, argv: ['--steam-test-app'], load: () => ({ restartAppIfNecessary: () => true, init: () => { throw new Error('Steam is not running'); } }) });
  ok('Steam not running: the game plays on without it (no throw, no restart for the test app)', r.available === false && !r.restarting && /not running/.test(r.reason), r.reason);
  const r2 = S.initSteam({ packaged: false, argv: ['--steam-test-app'], load: () => { throw new Error('Cannot find module'); } });
  ok('a missing binding is reported, not thrown', r2.available === false && /binding/.test(r2.reason));
}
ok('+connect_lobby on the command line gives the invited lobby', S.lobbyFromArgv(['Tidewright.exe', '+connect_lobby', '109775241000000001']) === 109775241000000001n);
ok('a bad +connect_lobby value is ignored', S.lobbyFromArgv(['x', '+connect_lobby', '12; rm']) === null && S.lobbyFromArgv(['x']) === null);

// ---- 2. the page side: net-transport.js picks Steam only in the desktop app with Steam running ----------------------------
globalThis.location = { search: '' };
globalThis.window = {};
const T = await import(join(ROOT, 'net-transport.js'));
ok('the web build: no desktop bridge and no claude.ai room means no transport (solo), as before', (await T.createTransport({ kind: 'room' })) === null);
globalThis.window = { tidewrightDesktop: { steam: { status: async () => ({ available: false, reason: 'no app ID' }) } } };
ok('the desktop app without Steam: no transport (solo), as before', (await T.createTransport({ kind: 'room' })) === null);
const localT = await T.createTransport({ kind: 'local' });
ok('?net=local still gives the local fake in the desktop app', localT && localT.kind === 'local');

// ---- 3. host, invite, join, play, leave: the real net.js over the real controller ----------------------------------------
const steam = fakeSteam();
const A = player(steam, 76561198000000001n, 'Colin');
const B = player(steam, 76561198000000002n, 'Nora');
const C = player(steam, 76561198000000003n, 'Stranger');
const { createNet } = await import(join(ROOT, 'net.js'));
const PALS = { islander: {}, navy: {} };
globalThis.window = { tidewrightDesktop: { steam: A.bridge } };
const netA = await createNet({ palettes: PALS }); await netA.ready;
globalThis.window = { tidewrightDesktop: { steam: B.bridge } };
const netB = await createNet({ palettes: PALS }); await netB.ready;
ok('in the desktop app with Steam running, co-op uses the Steam transport', netA.transportKind === 'steam' && netB.transportKind === 'steam', `${netA.transportKind} ${netB.transportKind}`);
ok('net.invites is there on Steam, with the Steam name', !!netA.invites && netA.invites.selfName === 'Colin');

const typed = await netB.join('K7QF', { name: 'Nora', pal: 'navy' });
ok('typing a code on Steam explains that friends join by invite', !typed.ok && /invite/.test(typed.reason) && netB.mode === 'solo', typed.reason);

const h = await netA.host({ name: 'Colin', pal: 'islander' });
ok('hosting opens a game', h.ok && netA.mode === 'host' && /^[A-Z2-9]{4}$/.test(h.code), JSON.stringify(h));
const lobbyA = [...steam.lobbies.values()].find((L) => L.members.has(String(A.id)));
ok('hosting opens a friends-only Steam lobby for 4, tagged with the game, its room and the co-op version',
  !!lobbyA && lobbyA.type === 1 && lobbyA.max === 4 && lobbyA.data.tw_game === 'tidewright' && lobbyA.data.tw_room === 'tw-' + h.code.toLowerCase() && lobbyA.data.tw_proto === S.LOBBY_PROTO,
  lobbyA && JSON.stringify({ type: lobbyA.type, max: lobbyA.max, data: lobbyA.data }));
netA.invites.inviteFriends();
await until(() => A.client._invites > 0, 500);
ok('"Invite Steam friends" opens Steam\'s invite dialog for the lobby', A.client._invites === 1);

const invites = [];
netB.on('invite', (v) => invites.push(v));
steam.invite(B.id, lobbyA.id, A.id);   // Nora accepts Colin's invite in Steam
await until(() => invites.length > 0, 2000);
ok('accepting the invite in Steam hands the page the game\'s code', invites.length === 1 && invites[0].code === h.code, JSON.stringify(invites));
ok('an invite accepted before the page was ready can still be taken', JSON.stringify(await netB.invites.take()) === JSON.stringify({ code: h.code, confirm: false }));

const joinsA = [];
netA.on('peerJoin', (i) => joinsA.push(i.name));
const j = await netB.join(invites[0].code, { name: 'Nora', pal: 'navy' });
ok('joining through the invite gets the friend into the host\'s game', j.ok && netB.mode === 'guest', JSON.stringify(j));
await until(() => joinsA.includes('Nora'), 3000);
ok('the host sees the friend join, by name', joinsA.includes('Nora') && netA.peers().some((p) => p.name === 'Nora' && p.role === 'guest'), JSON.stringify(joinsA));
await until(() => netB.peers().some((p) => p.role === 'host'), 2000);
ok('the friend sees the host', netB.peers().some((p) => p.name === 'Colin' && p.role === 'host'), JSON.stringify(netB.peers().map((p) => [p.name, p.role])));
ok('the first packets waited for Steam\'s session request to be accepted (lobby-mates only)', A.client._sessionRequests.includes(String(B.id)) && A.client._accepted.has(String(B.id)) && B.client._accepted.has(String(A.id)));

netA.setPresence({ w: { boat: 'sloop', x: 12.5 } });
await until(() => netB.hostPresence() && netB.hostPresence().w && netB.hostPresence().w.boat === 'sloop', 3000);
ok('the host\'s game state reaches the friend', !!(netB.hostPresence() && netB.hostPresence().w && netB.hostPresence().w.boat === 'sloop' && netB.hostPresence().w.x === 12.5), JSON.stringify(netB.hostPresence() && netB.hostPresence().w));
const got = [];
netA.onRequest((peer, req) => got.push(req));
netB.request('helm', { seat: 1 });
await until(() => got.length > 0, 3000);
ok('a request from the friend reaches the host', got.length === 1 && got[0].k === 'helm', JSON.stringify(got));

// someone outside the lobby
C.client.networking.sendP2PPacket(A.id, 2, Buffer.from(JSON.stringify({ t: 'pres', seq: 99, p: { name: 'Mallory', role: 'host' } })));
await wait(150);
ok('a stranger cannot open a P2P session with the host', !A.client._accepted.has(String(C.id)));
A.client.networking.acceptP2PSession(C.id);   // even if Steam let the packet through, the controller drops it
C.client.networking.sendP2PPacket(A.id, 2, Buffer.from(JSON.stringify({ t: 'pres', seq: 100, p: { name: 'Mallory', role: 'host' } })));
await wait(150);
ok('packets from outside the lobby never reach the page', !netA.peers().some((p) => p.name === 'Mallory'));
ok('the page cannot send to someone outside the lobby', A.ctl.send('{"t":"hb"}', 's' + C.id) === false);
ok('the page cannot send an oversized message', A.ctl.send('x'.repeat(20000), null) === false);
let refused = '';
try { await netA.room.presence({ junk: 'y'.repeat(1000), more: 'z'.repeat(1000), and: 'w'.repeat(1000), last: 'v'.repeat(1000), x: 'u'.repeat(200) }); } catch (e) { refused = e.code; }
ok('presence over 4 KiB is refused, as on the claude.ai room', refused === 'invalid_argument');

// a second invite while in a game: the controller never joins a second lobby, and the page is told why
const L2 = await C.client.matchmaking.createLobby(1, 4); L2.mergeFullData({ tw_game: 'tidewright', tw_room: 'tw-zzzz', tw_proto: S.LOBBY_PROTO });
const before = invites.length;
steam.invite(B.id, L2.id, C.id);
await until(() => invites.length > before, 2000);
ok('an invite while in a game is not joined: the page is still in the host\'s game and is told to leave first',
  netB.mode === 'guest' && B.ctl.inLobby && /Leave this game first/.test(invites[invites.length - 1].error || '') && B.ctl.takeInvite() === null);
ok('...and Steam never put the friend in the second lobby', !steam.lobbies.get(String(L2.id)).members.has(String(B.id)));

// leaving
const leftA = [];
netA.on('peerLeave', (i) => leftA.push(i.name));
netB.leave();
await until(() => leftA.includes('Nora'), 3000);
ok('when the friend leaves, the host sees it and the friend has left the Steam lobby', leftA.includes('Nora') && !lobbyA.members.has(String(B.id)), JSON.stringify(leftA));

// an invite from the command line (+connect_lobby) is offered with a question, never joined straight away
const nConfirm = invites.length;
await B.ctl.acceptInvite(L2.id, { confirm: true });
await until(() => invites.length > nConfirm, 2000);
ok('a command-line invite asks first', invites[invites.length - 1].confirm === true && invites[invites.length - 1].code === 'ZZZZ' && B.ctl.takeInvite().confirm === true && (await netB.invites.take()).confirm === true);
B.ctl.declineInvite();
ok('...and saying no leaves its lobby', !steam.lobbies.get(String(L2.id)).members.has(String(B.id)) && B.ctl.takeInvite() === null);
const steamInvite = await (async () => { const n = invites.length; steam.invite(B.id, L2.id, C.id); await until(() => invites.length > n, 2000); return invites[invites.length - 1]; })();
ok('an invite accepted in Steam itself joins without asking', steamInvite.code === 'ZZZZ' && !steamInvite.confirm);
B.ctl.declineInvite();

// invites that must be refused
const errs = [];
netB.on('invite', (v) => { if (v.error) errs.push(v.error); });
const other = await C.client.matchmaking.createLobby(1, 4); other.mergeFullData({ tw_game: 'somethingelse', tw_room: 'tw-abcd', tw_proto: '1' });
steam.invite(B.id, other.id, C.id);
await until(() => errs.length >= 1, 2000);
const old = await C.client.matchmaking.createLobby(1, 4); old.mergeFullData({ tw_game: 'tidewright', tw_room: 'tw-abcd', tw_proto: '0' });
steam.invite(B.id, old.id, C.id);
await until(() => errs.length >= 2, 2000);
steam.invite(B.id, 123n, C.id);   // a lobby that has closed
await until(() => errs.length >= 3, 2000);
ok('an invite to another game, an older version or a closed game is explained, not joined',
  errs.some((e) => /not for a Tidewright game/.test(e)) && errs.some((e) => /different version/.test(e)) && errs.some((e) => /could not be opened/.test(e)) && B.ctl.takeInvite() === null, JSON.stringify(errs));
ok('...and the friend did not stay in those lobbies', ![other, old].some((l) => { const L = steam.lobbies.get(String(l.id)); return L && L.members.has(String(B.id)); }));

// the host stops: a friend in the game hears it
steam.invite(B.id, lobbyA.id, A.id);
await until(() => invites.some((v, i) => i > before && v.code === h.code), 2000);
const j2 = await netB.join(h.code, { name: 'Nora', pal: 'navy' });
let hostLeft = false;
netB.on('hostLeft', () => { hostLeft = true; });
netA.leave();
await until(() => hostLeft || netB.mode === 'solo', 9000);
ok('rejoining works, and when the host stops hosting the friend is told', j2.ok && (hostLeft || netB.mode === 'solo'), JSON.stringify(j2));
ok('the host has left its Steam lobby', !lobbyA.members.has(String(A.id)));

// shutting down leaves everything
const L3 = await C.client.matchmaking.createLobby(1, 4); L3.mergeFullData({ tw_game: 'tidewright', tw_room: 'tw-q2w3', tw_proto: S.LOBBY_PROTO });
steam.invite(A.id, L3.id, C.id);
await until(() => A.ctl.takeInvite() !== null, 2000);
A.ctl.dispose();
ok('quitting the app leaves any lobby, an untaken invite\'s too', !steam.lobbies.get(String(L3.id)).members.has(String(A.id)) && A.ctl.status().available === false);

for (const p of [A, B, C]) p.ctl.dispose();
netB.leave();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
