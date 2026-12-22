// Steam for the desktop app (docs/DESKTOP.md, section "Steam"): the Steamworks binding, and co-op through Steam lobbies,
// friend invites and Steam's peer-to-peer messages (TECH.md section 8, option A; Colin's choice of 14 December 2026:
// Steam lobbies and friend invites only).
//
// The binding is steamworks.js (pinned in desktop/package.json; its native .node and steam_api64.dll are unpacked from
// the asar archive by electron-builder.yml). It only starts when there is an app ID; otherwise the game plays on without
// Steam, and co-op in the desktop app finds no transport and plays solo, as before.
//
// How co-op rides on Steam (the page side is the 'steam' backend in net-transport.js):
//   - Hosting opens a friends-only Steam lobby for up to 4 players, tagged with the game's room name (tw-<code>).
//   - Friends join through the Steam overlay's invite, or "Join Game" on the host's name in their friends list. Steam then
//     tells this app (GameLobbyJoinRequested, or +connect_lobby <id> on the command line when the game was not running);
//     the app joins the lobby, reads the room name and hands the page the 4-letter code, and net.js joins that code.
//   - Presence travels as small JSON messages between the lobby's members over Steam's P2P messages (Steam relays them,
//     so there is no server to run). Only messages from members of the lobby the page is in reach the page.
//   - Steam lobbies cannot be found by typing a code (a friends-only lobby is not listed), so on Steam the code is
//     internal and the lobby screens offer invites instead.
// Achievements, stats and the friends-list status (Phase 10, docs/STEAM-ACHIEVEMENTS.md) ride on the same client: the page's
// calls come in through preload.js and the three steam:achievement, steam:stat and steam:presence channels. Steam Cloud saves
// need no Steam calls (Steam Auto-Cloud syncs the files, docs/DESKTOP.md).

'use strict';

// PLACEHOLDER. Colin has to supply Tidewright's real Steam app ID once the game has its Steamworks page.
// Leave it null until then: nothing tries to start Steam, and the check in tests/desktop/check.mjs refuses 480.
const STEAM_APP_ID = null;
// Valve's public test app (Spacewar). Only with the --steam-test-app launch option in a dev run (`npm start`), for trying
// lobbies and invites on two PCs before Tidewright has its own app ID; a packaged build never uses it.
const TEST_APP_ID = 480;

const LOBBY_GAME = 'tidewright';
const LOBBY_PROTO = '2';             // bump when the co-op messages change in a way old builds cannot read (2: the far shores lie in the home sea)
const MAX_PLAYERS = 4;               // net.js plays up to 4
const ROOM_RE = /^tw-[a-z0-9]{4}$/;  // net.js room names: 'tw-' + the 4-letter code in lower case
const PEER_RE = /^s\d{1,20}$/;       // peers are 's' + the 64-bit Steam ID
const MAX_MESSAGE = 16 * 1024;       // one presence is at most 4 KiB of JSON; anything larger is refused
const PENDING_MS = 120000;           // an accepted invite the page never takes is dropped after 2 minutes
const LOBBY_FRIENDS_ONLY = 1;        // matchmaking.LobbyType.FriendsOnly
const SEND_RELIABLE = 2;             // networking.SendType.Reliable (in order, up to 1 MB)
// steamworks.js callback numbers (client.d.ts, SteamCallback); the binding's own enum is used when it is there.
const { ACHIEVEMENT_NAMES, STAT_NAMES } = require('./steam-names.js');   // the allowlist (a copy of achievements-steam.js's tables); anything else from the page is refused
const ACH_SET = new Set(ACHIEVEMENT_NAMES), STAT_SET = new Set(STAT_NAMES);
const MAX_STAT = 2147483647;
const PRESENCE_MAX = 120;                       // characters; Steam allows 256 bytes
const STORE_STATS_EVERY_MS = 15000;             // stats are sent to Steam's servers at most this often (and when the game closes)
const CB = { SteamServersConnected: 1, SteamServersDisconnected: 2, LobbyChatUpdate: 5, P2PSessionRequest: 6, P2PSessionConnectFail: 7, GameLobbyJoinRequested: 8 };

function appIdFor({ packaged = true, argv = [] } = {}) {
  if (STEAM_APP_ID != null) return STEAM_APP_ID;
  if (!packaged && argv.includes('--steam-test-app')) return TEST_APP_ID;
  return null;
}

// Starts Steam if this build has an app ID. Never throws: { available: false, reason } lets the game play on without it.
function initSteam({ packaged = true, argv = [], load = () => require('steamworks.js') } = {}) {
  const appId = appIdFor({ packaged, argv });
  if (appId == null) return { available: false, code: 'no-app-id', reason: 'Steam is not set up yet (no app ID)' };
  let binding;
  try { binding = load(); } catch (e) { return { available: false, code: 'binding', reason: `the Steam binding did not load (${e && e.message})` }; }
  // A packaged build started outside Steam: let Steam start it again, so the overlay and invites work.
  try { if (packaged && appId !== TEST_APP_ID && binding.restartAppIfNecessary(appId)) return { available: false, restarting: true, code: 'restarting', reason: 'restarting through Steam' }; } catch (e) { /* carry on */ }
  try {
    const client = binding.init(appId);
    return { available: true, appId, binding, client, test: appId === TEST_APP_ID };
  } catch (e) {
    return { available: false, code: 'not-running', reason: `Steam is not running, or would not start the game (${e && e.message})` };
  }
}

// The Steam overlay inside Electron needs Chromium switches before 'ready' (the binding's own helper sets them).
function enableOverlay(state) {
  try { if (state && state.available && state.binding.electronEnableSteamOverlay) state.binding.electronEnableSteamOverlay(); } catch (e) { /* no overlay: invites still work from the friends list */ }
}

// The lobby id on the command line when Steam starts the game from an invite: "+connect_lobby 109775241...".
function lobbyFromArgv(argv) {
  const i = Array.isArray(argv) ? argv.indexOf('+connect_lobby') : -1;
  const v = i >= 0 ? String(argv[i + 1] || '') : '';
  return /^\d{1,20}$/.test(v) ? BigInt(v) : null;
}

const peerOf = (id) => 's' + String(id);
const errMsg = (e) => (e && (e.message || String(e))) || 'unknown error';

// Co-op over Steam, in the main process. `client` is the binding's API after init (or a fake in tests/desktop/steam-coop.mjs);
// emit(kind, payload) hands events to the page: 'message' { from, text }, 'members' { joined, left, connected },
// 'invite' { code } or { error }.
function createSteamController({ client, emit = () => {}, log = () => {}, now = () => Date.now(), timers = { setInterval, clearInterval } }) {
  const mm = client.matchmaking, p2p = client.networking;
  const SC = (client.callback && client.callback.SteamCallback) || {};
  const cb = (name) => (typeof SC[name] === 'number' ? SC[name] : CB[name]);
  const selfKey = String(BigInt(client.localplayer.getSteamId().steamId64));
  let selfName = '';
  try { selfName = String(client.localplayer.getName() || ''); } catch (e) { selfName = ''; }

  let lobby = null;              // the lobby the page is in
  let members = new Set();       // its members' Steam IDs as strings, self included
  let pending = null;            // { lobby, room, at }: an invite accepted in Steam, waiting for the page to join it
  let connected = true;          // Steam's own servers (lobby traffic stops while they are gone)
  let openSeq = 0, inviteSeq = 0, refreshAt = 0, disposed = false;
  const handles = [];
  const statNow = new Map();     // stat API name -> the value last set
  let statsDirty = false, storeAt = 0, presenceNow = null;
  const warned = new Set();
  const warnOnce = (k, msg) => { if (!warned.has(k)) { warned.add(k); log(`steam: ${msg}`); } };

  const lobbyId = (l) => (l ? BigInt(l.id) : null);
  const memberKeys = (l) => { try { return new Set(l.getMembers().map((m) => String(m.steamId64))); } catch (e) { return new Set(); } };
  const codeOf = (room) => room.slice(3).toUpperCase();
  const fail = (code, message) => ({ ok: false, code, message });

  function adopt(l) {
    lobby = l; members = memberKeys(l); members.add(selfKey); refreshAt = now() + 1000;
    return { ok: true, self: peerOf(selfKey), members: [...members].map(peerOf) };
  }
  function leaveLobby() {
    openSeq++;
    if (!lobby) return;
    try { lobby.leave(); } catch (e) { /* already gone */ }
    lobby = null; members = new Set();
  }
  function dropPending() {
    if (!pending) return;
    try { pending.lobby.leave(); } catch (e) { /* already gone */ }
    pending = null;
  }

  // The page hosts (a new lobby) or joins (the lobby of an invite it was handed).
  async function openLobby(room, role) {
    if (disposed) return fail('unavailable', 'Steam has shut down.');
    if (typeof room !== 'string' || !ROOM_RE.test(room)) return fail('invalid_argument', 'That is not a game name.');
    leaveLobby();
    const seq = ++openSeq;
    if (role !== 'host') {
      if (!pending || pending.room !== room) {
        return fail('not_found', 'On Steam you join a friend through their invite: ask them to invite you from their game, or choose Join Game on their name in your Steam friends list.');
      }
      const l = pending.lobby; pending = null;
      return adopt(l);
    }
    let l;
    try { l = await mm.createLobby(LOBBY_FRIENDS_ONLY, MAX_PLAYERS); } catch (e) { return fail('unavailable', `Steam could not open a lobby (${errMsg(e)}).`); }
    if (seq !== openSeq || disposed) { try { l.leave(); } catch (e) { /* gone */ } return fail('cancelled', 'The game was closed before Steam opened it.'); }
    try {
      l.mergeFullData({ tw_game: LOBBY_GAME, tw_room: room, tw_proto: LOBBY_PROTO });
      if (l.setJoinable) l.setJoinable(true);
    } catch (e) { log(`steam: lobby data not set: ${errMsg(e)}`); }
    log(`steam: hosting lobby ${lobbyId(l)} for ${room}`);
    return adopt(l);
  }

  // An invite accepted in Steam (the overlay, the friends list, or the command line when Steam started the game for it).
  // confirm: the invite came from the command line (+connect_lobby), which anything can pass, so the page asks before joining.
  async function acceptInvite(id, opts = {}) {
    if (disposed) return;
    const confirm = !!(opts && opts.confirm);
    let want;
    try { want = BigInt(id); } catch (e) { return; }
    if (lobby && lobbyId(lobby) === want) return;           // already playing in that game
    if (lobby) {                                             // never join a second lobby while in a game
      emit('invite', { error: 'A Steam friend invited you. Leave this game first, then accept the invite again.' });
      return;
    }
    if (pending && lobbyId(pending.lobby) === want) { if (!confirm) pending.confirm = false; emit('invite', inviteOf(pending)); return; }   // accepted in Steam itself: no question
    dropPending();
    const seq = ++inviteSeq;
    let l;
    try { l = await mm.joinLobby(want); } catch (e) {
      log(`steam: invite lobby ${want} not joined: ${errMsg(e)}`);
      emit('invite', { error: 'The Steam invite could not be opened. The game may have ended: ask your friend to invite you again.' });
      return;
    }
    if (seq !== inviteSeq || disposed) { try { l.leave(); } catch (e) { /* gone */ } return; }
    let game = null, room = null, proto = null;
    try { game = l.getData('tw_game'); room = l.getData('tw_room'); proto = l.getData('tw_proto'); } catch (e) { /* treated as not ours */ }
    if (game !== LOBBY_GAME || typeof room !== 'string' || !ROOM_RE.test(room)) {
      try { l.leave(); } catch (e) { /* gone */ }
      emit('invite', { error: 'That Steam invite is not for a Tidewright game.' });
      return;
    }
    if (proto !== LOBBY_PROTO) {
      try { l.leave(); } catch (e) { /* gone */ }
      emit('invite', { error: 'Your friend is playing a different version of Tidewright. Update the game in Steam on both computers, then try again.' });
      return;
    }
    pending = { lobby: l, room, at: now(), confirm };
    log(`steam: invite to ${room} (lobby ${want}) waiting for the page${confirm ? ' to confirm' : ''}`);
    emit('invite', inviteOf(pending));
  }

  function inviteOf(p) { return p.confirm ? { code: codeOf(p.room), confirm: true } : { code: codeOf(p.room) }; }
  function takeInvite() { return pending ? inviteOf(pending) : null; }
  function declineInvite() { dropPending(); }
  function inviteFriends() {
    if (!lobby) return false;
    try { if (lobby.openInviteDialog) lobby.openInviteDialog(); else client.overlay.activateInviteDialog(lobbyId(lobby)); return true; } catch (e) { log(`steam: invite dialog: ${errMsg(e)}`); return false; }
  }

  // The page's message to everyone in the lobby (to = null) or to one member.
  function send(text, to) {
    if (!lobby || typeof text !== 'string' || text.length === 0 || text.length > MAX_MESSAGE) return false;
    const buf = Buffer.from(text, 'utf8');
    if (buf.length > MAX_MESSAGE) return false;
    let targets;
    if (to == null) targets = [...members].filter((k) => k !== selfKey);
    else if (typeof to === 'string' && PEER_RE.test(to) && members.has(to.slice(1)) && to.slice(1) !== selfKey) targets = [to.slice(1)];
    else return false;
    for (const k of targets) { try { p2p.sendP2PPacket(BigInt(k), SEND_RELIABLE, buf); } catch (e) { log(`steam: send to ${k} failed: ${errMsg(e)}`); } }
    return true;
  }

  function refreshMembers() {
    if (!lobby) return;
    const next = memberKeys(lobby); next.add(selfKey);
    const joined = [...next].filter((k) => !members.has(k)), left = [...members].filter((k) => !next.has(k));
    members = next;
    if (joined.length || left.length) emit('members', { joined: joined.map(peerOf), left: left.map(peerOf), connected });
  }

  // Read what arrived. Only members of the page's lobby get through; nothing reaches the page from anyone else.
  function pump() {
    if (disposed) return;
    try { pumpOnce(); } catch (e) { log(`steam: reading messages failed: ${errMsg(e)}`); }
  }
  function pumpOnce() {
    let refreshed = false;
    for (let i = 0; i < 512; i++) {
      let n = 0;
      try { n = p2p.isP2PPacketAvailable(); } catch (e) { n = 0; }
      if (!n) break;
      let pkt;
      try { pkt = p2p.readP2PPacket(n); } catch (e) { break; }
      if (!pkt || !pkt.steamId) continue;
      const key = String(pkt.steamId.steamId64);
      if (lobby && key !== selfKey && !members.has(key) && !refreshed) { refreshed = true; refreshMembers(); }   // joined since the last look
      if (!lobby || key === selfKey || !members.has(key) || !pkt.data || pkt.data.length > MAX_MESSAGE) continue;
      emit('message', { from: peerOf(key), text: pkt.data.toString('utf8') });
    }
    const t = now();
    if (lobby && t >= refreshAt) { refreshAt = t + 1000; refreshMembers(); }
    if (statsDirty && t >= storeAt) { storeAt = t + STORE_STATS_EVERY_MS; storeStats(); }
    if (pending && !pending.confirm && t - pending.at > PENDING_MS) { log('steam: an accepted invite was not taken; leaving its lobby'); dropPending(); }
  }

  // ---- achievements, stats and rich presence (the page's calls, validated here) ----
  // The binding's calls are used as steamworks.js 0.4.0 names them (client.achievement.activate, client.stats.setInt and store,
  // the rich-presence setter); if one is missing the call is logged once and ignored, never thrown.
  function unlockAchievement(name) {
    if (disposed || typeof name !== 'string' || !ACH_SET.has(name)) return false;
    const a = client.achievement;
    if (!a || typeof a.activate !== 'function') { warnOnce('ach', 'this binding has no achievement API'); return false; }
    try {
      if (typeof a.isActivated === 'function' && a.isActivated(name)) return true;
      const ok = !!a.activate(name);
      log(`steam: achievement ${name} ${ok ? 'unlocked' : 'was refused by Steam (is it entered on the Steamworks site?)'}`);
      return ok;
    } catch (e) { log(`steam: achievement ${name} not unlocked: ${errMsg(e)}`); return false; }
  }
  // A Steam stat belongs to the Steam account, not to one save: it is never lowered. The value sent is the larger of the save's
  // and what Steam holds now (getInt), so a new game or a second save cannot take progress away.
  function setStat(name, value) {
    if (disposed || typeof name !== 'string' || !STAT_SET.has(name) || !Number.isSafeInteger(value) || value < 0 || value > MAX_STAT) return false;
    const st = client.stats;
    if (!st || typeof st.setInt !== 'function') { warnOnce('stats', 'this binding has no stats API'); return false; }
    try {
      let have = statNow.get(name) || 0;
      if (typeof st.getInt === 'function') { const g = st.getInt(name); if (Number.isSafeInteger(g) && g > have) have = g; }
      if (value <= have) { statNow.set(name, have); return true; }   // Steam already holds at least this much: never lower it
      if (!st.setInt(name, value)) return false;
      statNow.set(name, value); statsDirty = true; return true;
    } catch (e) { log(`steam: stat ${name} not set: ${errMsg(e)}`); return false; }
  }
  function storeStats() {
    if (!statsDirty) return true;
    statsDirty = false;
    try { if (client.stats && typeof client.stats.store === 'function' && client.stats.store() === false) { statsDirty = true; log('steam: Steam did not take the stats; will try again'); return false; } return true; }
    catch (e) { statsDirty = true; log(`steam: stats not stored: ${errMsg(e)}`); return false; }
  }
  // steamworks.js 0.4.0: client.localplayer.setRichPresence(key, value) (value undefined clears it); returns a boolean.
  function richPresence(key, value) {
    const lp = client.localplayer;
    if (!lp || typeof lp.setRichPresence !== 'function') throw new Error('this binding has no rich presence API');
    if (lp.setRichPresence(key, value) === false) throw new Error(`Steam refused the ${key} line`);
  }
  // The friends list line. 'steam_display' names the localisation token that shows %status% (set up once on the Steamworks site,
  // docs/STEAM-ACHIEVEMENTS.md); 'status' carries the text.
  function setPresence(text) {
    if (disposed || typeof text !== 'string') return false;
    const t = text.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
    if (!t || t.length > PRESENCE_MAX) return false;
    if (t === presenceNow) return true;
    try { richPresence('status', t); richPresence('steam_display', '#Status'); presenceNow = t; return true; } catch (e) { warnOnce('rp', `rich presence not set: ${errMsg(e)}`); return false; }
  }

  function on(name, fn) {
    const safe = (v) => { try { fn(v); } catch (e) { log(`steam: ${name} not handled: ${errMsg(e)}`); } };
    try { const h = client.callback.register(cb(name), safe); if (h) handles.push(h); } catch (e) { log(`steam: no ${name} callback: ${errMsg(e)}`); }
  }
  on('GameLobbyJoinRequested', (v) => { acceptInvite(v && v.lobby_steam_id); });
  on('LobbyChatUpdate', (v) => { if (lobby && v && BigInt(v.lobby) === lobbyId(lobby)) refreshMembers(); });
  on('P2PSessionRequest', (v) => {
    // Only lobby-mates (or the members of an invite's lobby that is being taken) may open a P2P session with us.
    const key = v && v.remote != null ? String(v.remote) : '';
    const ok = key && ((lobby && (members.has(key) || memberKeys(lobby).has(key))) || (pending && memberKeys(pending.lobby).has(key)));
    if (ok) { try { p2p.acceptP2PSession(BigInt(key)); } catch (e) { /* refused */ } }
  });
  on('P2PSessionConnectFail', (v) => log(`steam: P2P with ${v && v.remote} failed (error ${v && v.error})`));
  on('SteamServersDisconnected', () => { connected = false; if (lobby) emit('members', { joined: [], left: [], connected }); });
  on('SteamServersConnected', () => { connected = true; if (lobby) emit('members', { joined: [], left: [], connected }); });
  const timer = timers.setInterval(pump, 16);

  function dispose() {
    if (disposed) return;
    leaveLobby(); dropPending(); storeStats(); disposed = true;
    timers.clearInterval(timer);
    for (const h of handles) { try { h.disconnect(); } catch (e) { /* gone */ } }
  }

  return {
    status: () => ({ available: !disposed, self: peerOf(selfKey), name: selfName, connected }),
    openLobby, leaveLobby, inviteFriends, send, takeInvite, declineInvite, acceptInvite, pump, dispose,
    unlockAchievement, setStat, setPresence,
    get inLobby() { return !!lobby; },
  };
}

module.exports = { ACHIEVEMENT_NAMES, STAT_NAMES, STEAM_APP_ID, TEST_APP_ID, LOBBY_PROTO, appIdFor, initSteam, enableOverlay, lobbyFromArgv, createSteamController };
