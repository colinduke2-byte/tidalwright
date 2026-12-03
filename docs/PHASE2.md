# Tidewright Phase 2: co-op (contract for all agents)

Goal of Demo 2, "Demo 1 with friends": 2 to 4 players in one sea. One player hosts and gets a short join code; friends
enter the code and appear on the same island and the same boat. The boat has jobs: helm (steer), sails (trim), and anyone
can fish or dive from it. Everyone keeps their own money, upgrades, bag and save (guests keep their items). Players can
drop in and out mid-trip. Solo play must work exactly as Demo 1 when nobody hosts or joins.

Stack: three.js r160 ES modules, import map, no build. Folder: the repo root `/home/user/tidalwright` (git repo; do not
commit or push, the lead does). Ignore any CLAUDE.md from other projects. Read `docs/PHASE1.md` for the Phase 1 modules
and style rules; they still apply (zero console errors, no per-frame allocations in hot loops, 4K target, plain
sentence-case text, safe areas).

## Transport: the artifact `room` capability (no server)
The demo is published as a claude.ai artifact. There, `await window.claude?.use?.('room')` gives a realtime channel to
everyone who has the page open (or `null`: then co-op is unavailable and the game is solo). Facts that shape the design:
- `room.join(name)` -> a named room (`^[a-z0-9][a-z0-9_.-]{0,47}$`) heard only by pages that joined it. Join code `K7QF`
  -> room name `tw-k7qf`. Names are not secret; the code is a convenience, not security.
- `presence(patch)`: each page's own object, merged per top-level field, sent whole about 30 times a second, at most
  4 KiB of JSON, handed to late joiners, cleared on leave. ANYONE can set presence (even view-only viewers).
- `emit(topic, data)`/`on(topic, fn)`: moments, at most 4 KiB, a few per second, can drop, NOT replayed. Only editors (or
  topics opened to contributors at publish) may emit, so the protocol must NOT depend on emit: use presence only.
- `peers()` / `onPeers(fn)` give everyone in the room with `peer` (opaque per-tab id), `isMe`, `sameTab`, `presence`.
- `connected()` / `onConnection(fn)`. Messages from others are untrusted data: validate types and clamp numbers.
- No message ordering between presence and events; latency unknown (assume 50 to 250 ms, jitter, occasional drops).

`net-transport.js` (owned by the net agent) wraps this behind one interface and ALSO provides a local fake with the same
interface built on `BroadcastChannel` (`?net=local`), with optional simulated latency/jitter/loss (`&lag=120&jit=40&loss=0.05`),
so two tabs or two Playwright pages in one browser context can play together. All tests use the local fake.

## Protocol: presence only, host authoritative for shared things
Every page publishes ONE presence object `{ v: 1, ...fields }`. Keep it under 3 KiB. Fields:
- `role`: 'host' | 'guest'. `name` (<= 16 chars, typed by the player), `pal` (character palette key), `sent` (sender clock ms).
- `pl`: the player's own avatar state, authoritative on its owner (each client simulates itself):
  `{ m: mode ('walk'|'swim'|'dive'|'helm'|'crew'), x, y, z, f (facing), vx, vz, tool ('spear'|'rod'), seat (boat seat
  id or null), a (anim extras: charge 0..1, spear state, rod state, cast target x/z, bobber x/y/z, hooked, breath 0..1) }`
  Numbers rounded (positions 2 decimals). The avatar agent owns the exact `a` shape.
- `in`: inputs a crew member sends to the host for the shared boat: `{ seat, rudder -1..1, trim -1..1, seq }`.
- `req`: a short list of requests to the host, each `{ id (increasing int), k (kind), ...args }`, kept until the host acks
  them (e.g. `{k:'seat', seat:'helm'}`, `{k:'leaveSeat'}`). At most 8 entries.
- Host only, `w` (world): `{ seq, clock (host game time: day, time), wind: {dir, speed}, boat: {x, z, h (heading),
  spd, sheet, hoist, boom, heel, crew: {helm: peer|null, sails: peer|null}, seats: {peer: seatId}}, ack: {peer: lastReqId} }`.
  The host simulates the boat with inputs from whoever holds each seat, and everyone else renders the host's boat with
  interpolation (render about 120 ms in the past, extrapolate briefly on gaps).
- Fish, catches and markets are LOCAL to each player in Demo 2 (each player has their own sea life and their own save).
  Catches are announced so others see "Sam caught a 41 kg tuna" via an `ev` presence field: `ev: [{id, k:'catch', name, kg}]`
  (last 4, receivers show each id once).

Host leaves: guests get "The host left. You're sailing on your own now." and continue solo with their own boat at the
shared boat's last position. Guest leaves: their avatar fades out and any seat they held frees.

## Modules and ownership
| Agent | Owns (new unless stated) |
|---|---|
| Opus: networking core and session | `net-transport.js`, `net.js`, `lobby-ui.js` (host/join screens, player list, join code, connection status) |
| Fable: shared boat and crew jobs | `crew.js` (seats, boarding, who controls what, host boat sim with remote inputs, guest boat interpolation); minimal additive edits to `ocean.js` and `player.js` (listed in report) |
| Sonnet: remote players | `remote-players.js` (other players' avatars from presence: character.js with their palette, interpolation, walk/swim/dive/helm/crew animation, spear and rod visuals, name tags, catch toasts, fade in/out) |
| Lead | `index.html`, `state.js`, `menu.js`, integration, publishing |

### Interfaces to code against
`net.js` (Opus):
```js
const net = await createNet({ state });   // never throws; works offline (solo)
net.available      // bool: a transport exists (room capability or ?net=local)
net.mode           // 'solo' | 'host' | 'guest'
net.selfPeer       // own peer id or null
net.host({ name, pal }) -> Promise<{ ok, code, reason }>
net.join(code, { name, pal }) -> Promise<{ ok, reason }>      // reason in plain words, e.g. "No game with code K7QF is running."
net.leave()
net.setPresence(patch)     // merge top-level fields into own presence (coalesce; net sends ~15 to 20 Hz)
net.peers()                // [{ peer, isMe, role, name, pal, p (latest presence), recvAt }] for others in the session
net.hostPresence()         // latest host presence or null
net.request(kind, args)    // queue a req for the host, returns the req id; net handles resend until acked
net.onRequest(fn)          // host only: fn(peer, req) once per req id per peer; net acks automatically
net.on(ev, fn)             // 'mode' (mode), 'peerJoin' (peerInfo), 'peerLeave' (peerInfo), 'hostLeft', 'status' (text)
net.update(dt)             // once per frame; publishes coalesced presence, ages out silent peers (8 s)
net.clockOffset            // estimate of host clock minus local clock, ms (from `sent`)
```
`crew.js` (Fable): `createCrew({ net, boat, player, ocean, world, state })` -> `{ update(dt, input), seatOf(peer), mySeat,
prompt, boatInput }`. Seats: 'helm', 'sails', plus 2 to 3 'deck' standing spots for fishing. Solo: helm only, as Demo 1.
`remote-players.js` (Sonnet): `createRemotePlayers({ scene, net, ocean, world, boat, camera })` -> `{ update(dt), count }`.

Until net.js exists, the boat and avatar agents test with their own fake peers (feed presence objects shaped as above).

## Testing and evidence
- Two pages in ONE Playwright browser context (BroadcastChannel is per origin+context): host on page A, join on page B,
  drive both with `window.__tw.advance(s)` and check both sides. Use `?net=local&play=1` and `__tw.freeze = true`.
- Ports: net 8771, crew 8772, avatars 8773 (`python3 -m http.server <port>` in the repo root, background). Test copies of
  index.html are named `index-<tag>.html`; shots go in `p2shots/<tag>/` (both ignored by git).
- Report: what you verified with numbers, exact wiring code for index.html, edits outside your files, known issues.
