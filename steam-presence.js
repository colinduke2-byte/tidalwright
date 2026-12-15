// Tidewright on Steam: the short status the friends list shows ("Sailing the brigantine off Gullhaven", "Diving at Palm Ring").
// docs/STEAM-ACHIEVEMENTS.md, section "Rich presence". Built from a small snapshot of the game, at most every 5 seconds of
// game time, and sent through window.tidewrightDesktop.steam.setPresence only when the text changes. On the web link there is
// no bridge, so nothing is sent. Plain sentence case.
//
//   presenceText(snap) -> text      snap: { onTitle, mode ('helm'|'crew'|'walk'|'swim'|'dive'), boatName, x, z, moored, photo, coop }
//   createPresence({ read, bridge }) -> { start(), update(dt), last }     read() -> snap (index.html builds it from the live game)
import { islandNear } from './region.js';   // Phase 11 (2.5): the current region's layout (region.js; the atlas itself at home)

export const PRESENCE_EVERY_S = 5;
export const NEAR_ISLAND_M = 500;     // "off Gullhaven": within this far of an island's shelf; further out it is open water

const boatPhrase = (name) => `the ${String(name || 'boat').trim().toLowerCase()}`;
function where(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { name: null, on: false };
  const { island, dist } = islandNear(x, z);
  if (!island || dist > NEAR_ISLAND_M) return { name: null, on: false };
  return { name: island.name, on: dist <= 0 };
}

export function presenceText(s) {
  if (!s || s.onTitle) return 'In the main menu';
  const w = where(s.x, s.z);
  const off = w.name ? `off ${w.name}` : 'in open water';
  const at = w.name ? `at ${w.name}` : 'in open water';
  let text;
  if (s.photo) text = `Taking photos ${off}`;
  else if (s.mode === 'dive') text = `Diving ${at}`;
  else if (s.mode === 'swim') text = `Swimming ${off}`;
  else if (s.mode === 'walk') text = w.on ? `Ashore at ${w.name}` : `Aboard ${boatPhrase(s.boatName)}`;
  else if (s.mode === 'crew') text = `Aboard ${boatPhrase(s.boatName)} ${off}`;
  else if (s.moored) text = `Moored ${at}`;
  else text = `Sailing ${boatPhrase(s.boatName)} ${off}`;
  if (s.coop === 'host' || s.coop === 'guest') text += ', in co-op';
  return text;
}

export function createPresence({ read, bridge, every = PRESENCE_EVERY_S }) {
  const has = !!bridge && typeof bridge.setPresence === 'function';
  let active = false, started = false, since = every, last = null;   // the first update after Steam answers sends at once
  let flying = false;
  const send = () => {
    let text = '';
    try { text = presenceText(read()); } catch (e) { return; }
    if (!text || text === last || flying) return;
    flying = true;
    let r;
    try { r = bridge.setPresence(text); } catch (e) { flying = false; return; }
    // the line counts as sent only when Steam took it; otherwise it is tried again at the next look
    Promise.resolve(r).then((v) => { if (v === true) last = text; }, () => {}).finally(() => { flying = false; });
  };
  return {
    async start() {
      if (!has) return false;
      let st = null;
      try { st = bridge.status ? await bridge.status() : { available: true }; } catch (e) { st = null; }
      started = true; active = !!(st && st.available);
      return active;
    },
    /** dt: seconds of game time since the last call. */
    update(dt) {
      if (!started || !active) return;
      since += Number.isFinite(dt) && dt > 0 ? dt : 0;
      if (since < every) return;
      since = 0; send();
    },
    get last() { return last; },
  };
}
