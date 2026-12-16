// Tidewright: the cold north's systems (Phase 13). The package contract, install(ctx) -> { update, hide, dispose }. The generic and
// global modules (regions/modules.js) serve most of the north; its own systems install here, each in its own function and its own
// try (as regions/coral/systems.js does), reading what the loader's ctx gives them (regions/loader.js header). It counts its calls
// so the tests can see it run.
//   boats Ravenhithe's town boats (task 2.7, boats.js installBoats): two fish off the quay, one rows, one sails to the Skerries; far models
//   ice   the icebergs and the Ice Wall's calving (task 2.2, ice.js installIce: paths from the game clock, near and far models, the
//         calving show and its wave, solid for boats through damage.js's moving-obstacle hook); also api.ice
import { installBoats } from './boats.js';
import { installIce } from '../../ice.js';

/** Ravenhithe's town boats (task 2.7): placed by the game clock alone. */
function boats(ctx) { return installBoats(ctx); }
/** The icebergs and the Ice Wall's calving (task 2.2). */
function ice(ctx) { return installIce(ctx); }

export function install(ctx = {}) {
  const stats = { updates: 0, hidden: false, disposed: false };
  const parts = {};
  for (const [name, fn] of [['boats', boats], ['ice', ice]]) {
    try { parts[name] = fn(ctx); } catch (e) { console.warn(`The cold north's ${name} failed to start (${e.message})`); }
  }
  const each = (f) => { for (const p of Object.values(parts)) if (p) f(p); };
  return {
    stats, parts, ice: parts.ice || null,
    update(dt, t, focus) { if (stats.disposed) return; stats.updates++; each((p) => p.update(dt, t, focus)); },
    hide(on = true) { stats.hidden = !!on; each((p) => p.hide(on)); },
    dispose() { if (stats.disposed) return; stats.disposed = true; each((p) => p.dispose()); },
  };
}
