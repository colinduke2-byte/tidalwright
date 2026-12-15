// Tidewright crew roster (Phase 6, agent people): the one list of the people who sail with you or live on Driftwood Key.
// Shared by rescues.js and villagers.js (people you rescue) and travel.js (hands you hire for pay). Pure data: no three.js.
//
//   import { getRoster } from './roster.js';
//   const roster = getRoster(state);           one roster per game state (every caller gets the same object)
//
//   roster.list()                  every member (live objects: read them, change them only through the calls below)
//   roster.get(id) / has(id)       one member by id, or null / false
//   roster.add({ id, name, source, status?, role?, wage?, data? })
//                                  -> the member, or null if the id is taken or the entry is bad.
//                                  source 'rescue' (rescues.js) or 'hired' (travel.js); status defaults to 'crew';
//                                  wage: travel.js's terms (opaque here, saved as given: a number or a small object);
//                                  data: a small plain object the adding module owns (saved as given, at most 1 KB of JSON)
//   roster.remove(id)              -> true if removed (dismissing a hired hand; rescued people stay on the roster)
//   roster.setStatus(id, status)   'crew' (aboard your boat) | 'villager' (lives on Driftwood Key) | 'ashore' (waiting
//                                  somewhere, neither aboard nor a villager). Leaving 'crew' frees their station.
//   roster.assign(id, station)     -> { ok, reason }. station: 'helm' | 'sails' | 'look' (ROSTER_STATIONS, the crew.js station
//                                  ids for the helm, the main sheet and the lookout). One member a station: whoever held it
//                                  is stood down. Only members with status 'crew' can take a station.
//   roster.unassign(id)            stand a member down (back to a deck hand)
//   roster.at(station)             the member at a station, or null
//   roster.aboard()                members with status 'crew';  roster.villagers(): status 'villager'
//   roster.setJob(id, job) / setHome(id, home)   villagers.js: job id and home id (strings, or null)
//   roster.onChange(fn)            fn(kind, member) after every change; kind 'add' | 'remove' | 'status' | 'station' | 'job' |
//                                  'home' | 'load'. Returns an unsubscribe function. (Also sent as state event 'roster'.)
//
// Saved in state.g.roster: { v: 1, m: [{ id, name, src, st, stn, job, home, day, wage?, data? }] }. A save without it loads
// with an empty roster. Member fields as read: { id, name, source, status, station, job, home, joinedDay, wage, data }.

export const ROSTER_STATIONS = ['helm', 'sails', 'look'];
export const MAST_STATIONS = ['m1', 'm2', 'm3', 'head'];   // Phase 7 gear: a hand at one mast's sheet (crew.js createMastHands); travel.js offers them where the boat has that mast
const isStation = (s) => ROSTER_STATIONS.includes(s) || MAST_STATIONS.includes(s);
export const ROSTER_STATUS = ['crew', 'villager', 'ashore'];
const SOURCES = ['rescue', 'hired'];
const ID_RE = /^[a-z0-9_-]{1,32}$/;

function cleanMember(o) {
  if (!o || typeof o !== 'object' || !ID_RE.test(o.id) || typeof o.name !== 'string' || !o.name) return null;
  const m = { id: o.id, name: o.name.slice(0, 40), src: SOURCES.includes(o.src) ? o.src : 'rescue', st: ROSTER_STATUS.includes(o.st) ? o.st : 'crew',
    stn: isStation(o.stn) ? o.stn : null, job: typeof o.job === 'string' ? o.job.slice(0, 32) : null,
    home: typeof o.home === 'string' ? o.home.slice(0, 32) : null, day: Number.isFinite(o.day) ? o.day : 1 };
  if (m.st !== 'crew') m.stn = null;
  if (o.wage !== undefined && smallJson(o.wage)) m.wage = o.wage;
  if (o.data !== undefined && smallJson(o.data)) m.data = o.data;
  return m;
}
function smallJson(v) { try { const s = JSON.stringify(v); return typeof s === 'string' && s.length <= 1024; } catch (e) { return false; } }

/** The roster saved in g, cleaned (a bad or missing one becomes empty; duplicate ids and doubled stations are dropped). */
export function cleanRoster(r) {
  const out = { v: 1, m: [] }, seen = new Set(), held = new Set();
  for (const o of (r && Array.isArray(r.m) ? r.m : [])) {
    const m = cleanMember(o); if (!m || seen.has(m.id)) continue;
    if (m.stn && held.has(m.stn)) m.stn = null;
    if (m.stn) held.add(m.stn);
    seen.add(m.id); out.m.push(m);
  }
  return out;
}

// A member as the API hands it out: a view over the saved record (so a change through the API is seen at once).
function view(rec) {
  return {
    get id() { return rec.id; }, get name() { return rec.name; }, get source() { return rec.src; }, get status() { return rec.st; },
    get station() { return rec.stn; }, get job() { return rec.job; }, get home() { return rec.home; }, get joinedDay() { return rec.day; },
    get wage() { return rec.wage; }, get data() { return rec.data; }, set data(v) { if (v === undefined) delete rec.data; else if (smallJson(v)) rec.data = v; },
  };
}

const ROSTERS = new WeakMap();
export function getRoster(state) {
  let R = ROSTERS.get(state); if (R) return R;
  const fns = [];
  let g = null, rec = null, views = new Map();
  const data = () => {
    if (state.g !== g || state.g.roster !== rec) {
      g = state.g; rec = state.g.roster = cleanRoster(state.g.roster); views = new Map();
    }
    return rec;
  };
  const find = (id) => data().m.find((m) => m.id === id) || null;
  const v = (m) => { let x = views.get(m); if (!x) views.set(m, x = view(m)); return x; };
  const tell = (kind, m) => {
    for (const fn of fns.slice()) { try { fn(kind, m ? v(m) : null); } catch (e) { console.error(e); } }
    if (state.emit) { state.emit('roster', kind, m ? v(m) : null); if (kind !== 'load') state.emit('change'); }
  };
  if (state.on) state.on('load', () => { data(); tell('load', null); });
  R = {
    list: () => data().m.map(v),
    get: (id) => { const m = find(id); return m ? v(m) : null; },
    has: (id) => !!find(id),
    add(o) {
      if (!o || find(o.id)) return null;
      const m = cleanMember({ id: o.id, name: o.name, src: o.source, st: o.status ?? 'crew', day: state.g.day, wage: o.wage, data: o.data, job: o.job ?? null });
      if (!m) return null;
      data().m.push(m); tell('add', m); return v(m);
    },
    remove(id) { const r = data(), i = r.m.findIndex((m) => m.id === id); if (i < 0) return false; const [m] = r.m.splice(i, 1); tell('remove', m); return true; },
    setStatus(id, st) {
      const m = find(id); if (!m || !ROSTER_STATUS.includes(st)) return false;
      if (m.st === st) return true;
      m.st = st; if (st !== 'crew') m.stn = null; tell('status', m); return true;
    },
    assign(id, stn) {
      const m = find(id);
      if (!m) return { ok: false, reason: 'Nobody by that name is on your crew.' };
      if (!isStation(stn)) return { ok: false, reason: 'That is not a station on the boat.' };
      if (m.st !== 'crew') return { ok: false, reason: `${m.name} is not aboard. Bring them aboard first.` };
      for (const o of data().m) if (o !== m && o.stn === stn) { o.stn = null; tell('station', o); }
      m.stn = stn; tell('station', m); return { ok: true };
    },
    unassign(id) { const m = find(id); if (!m || !m.stn) return false; m.stn = null; tell('station', m); return true; },
    at: (stn) => { const m = data().m.find((o) => o.stn === stn); return m ? v(m) : null; },
    aboard: () => data().m.filter((m) => m.st === 'crew').map(v),
    villagers: () => data().m.filter((m) => m.st === 'villager').map(v),
    setJob(id, job) { const m = find(id); if (!m) return false; m.job = job == null ? null : String(job).slice(0, 32); tell('job', m); return true; },
    setHome(id, home) { const m = find(id); if (!m) return false; m.home = home == null ? null : String(home).slice(0, 32); tell('home', m); return true; },
    onChange(fn) { fns.push(fn); return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); }; },
  };
  ROSTERS.set(state, R);
  return R;
}
