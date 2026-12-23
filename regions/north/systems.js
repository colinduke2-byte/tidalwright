// Tidewright: the cold north's systems (Phase 13, task 1.1). The package contract, install(ctx) -> { update, hide, dispose }.
// The generic and global modules (regions/modules.js) serve most of the north; its own systems install here, each in its own
// function and its own try (as regions/coral/systems.js does), reading what the loader's ctx gives them (regions/loader.js header).
// It counts its calls so the tests can see it run.
//   boats   Ravenhithe's town boats (task 2.7, boats.js installBoats): two fish off the quay, one rows, one sails to the Skerries; far models
//   ice     the icebergs and the Ice Wall's calving (task 2.2, ice.js installIce: paths from the game clock, near and far models, the
//           calving show and its wave, solid for boats through damage.js's moving-obstacle hook); also api.ice
//   trade   Ravenhithe's fish quay stall and boat shed (task 2.5, trade.js installTrade): the keeper's talk opens the stall, E at the shed
//   town    Ravenhithe's people (task 2.4, town.js installTown): drawn near the camera, talk (E), barks
//   floor   what lives on the hard ground under the water, drawn on a dive (floor.js)
//   cairns  the cairns of Longfjord (task 2.6, cairns.js createCairns): placed on the fjord's shores, read by E, saved; also api.cairns
// The boats update first: both build near models through the frame-build ledger, and a boat's two steps keep to frames next to each
// other while a townsperson's waits (the ledger lets only the nearest builder start in a frame that is already over).
import { installTown, TOWN } from './town.js';
import { installTrade } from './trade.js';
import { installBoats } from './boats.js';
import { installIce } from '../../ice.js';
import { cairnSteps } from './cairns.js';
import { installFloor } from './floor.js';
import { KELP } from './kelp.js';

/** Ravenhithe's people (task 2.4). */
function town(ctx) { return installTown(ctx); }
/** Ravenhithe's town boats (task 2.7): placed by the game clock alone. */
function boats(ctx) { return installBoats(ctx); }
/** The icebergs and the Ice Wall's calving (task 2.2). */
function* ice(ctx) { const I = installIce(ctx); if (I && I.warm) while (!I.warm()) yield 'ice'; return I; }

/** The cairns of Longfjord (task 2.6). */
function* cairns(ctx) { return yield* cairnSteps(ctx); }

/** Ravenhithe's stall and boat shed (task 2.5): where they stand is town.js TOWN.stall and TOWN.shed. */
function trade(ctx) { return installTrade(ctx, { stall: TOWN && TOWN.stall, shed: TOWN && TOWN.shed, hall: TOWN && TOWN.hall, smokehouse: TOWN && TOWN.smokehouse, racks: TOWN && TOWN.racks }); }

/** What lives on the hard ground under the water, on a dive (floor.js); thin where the kelp forest has its own. */
function floor(ctx) { const K = KELP.zones[0], R = K.r; return installFloor({ ...ctx, kelpAt: (x, z) => Math.min(1, Math.max(0, (R - Math.hypot(x - K.x, z - K.z)) / 80)) }); }

/** All of it at once (a load, a teleport, a test); near.js takes installSteps, a system a frame, as she sails in. */
export function install(ctx = {}) { const g = installSteps(ctx); for (;;) { const r = g.next(); if (r.done) return r.value; } }
export function* installSteps(ctx = {}) {
  const stats = { updates: 0, hidden: false, disposed: false };
  const parts = {};
  for (const [name, fn] of [['boats', boats], ['ice', ice], ['town', town], ['trade', trade], ['cairns', cairns], ['floor', floor]]) {
    try { const p = fn(ctx); parts[name] = p && typeof p.next === 'function' ? yield* p : p; } catch (e) { console.warn(`The cold north's ${name} failed to start (${e.message})`); }
    yield name;
  }
  const each = (f) => { for (const p of Object.values(parts)) if (p) f(p); };
  return {
    stats, parts, ice: parts.ice || null, cairns: parts.cairns || null,
    update(dt, t, focus) { if (stats.disposed) return; stats.updates++; each((p) => p.update(dt, t, focus)); },
    hide(on = true) { stats.hidden = !!on; each((p) => p.hide(on)); },
    dispose() { if (stats.disposed) return; stats.disposed = true; each((p) => p.dispose()); },
  };
}
