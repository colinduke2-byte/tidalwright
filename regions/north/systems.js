// Tidewright: the cold north's systems (Phase 13, task 1.1). The package contract, install(ctx) -> { update, hide, dispose }.
// The north has no systems of its own yet: the generic and global modules (regions/modules.js) serve it. Later tasks add theirs
// here, each in its own function and its own try (as regions/coral/systems.js does), reading what the loader's ctx gives them
// (regions/loader.js header). It counts its calls so the tests can see it run.
//   boats   Ravenhithe's town boats (task 2.7, boats.js installBoats): two fish off the quay, one rows, one sails to the Skerries; far models
import { installBoats } from './boats.js';

/** Ravenhithe's town boats (task 2.7): placed by the game clock alone. */
function boats(ctx) { return installBoats(ctx); }

export function install(ctx = {}) {
  const stats = { updates: 0, hidden: false, disposed: false };
  const parts = {};
  for (const [name, fn] of [['boats', boats]]) {
    try { parts[name] = fn(ctx); } catch (e) { console.warn(`The cold north's ${name} failed to start (${e.message})`); }
  }
  const each = (f) => { for (const p of Object.values(parts)) if (p) f(p); };
  return {
    stats, parts,
    update(dt, t, focus) { if (stats.disposed) return; stats.updates++; each((p) => p.update(dt, t, focus)); },
    hide(on = true) { stats.hidden = !!on; each((p) => p.hide(on)); },
    dispose() { if (stats.disposed) return; stats.disposed = true; each((p) => p.dispose()); },
  };
}
