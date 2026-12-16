// Tidewright: the cold north's systems (Phase 13, task 1.1). The package contract, install(ctx) -> { update, hide, dispose }.
// The north has no systems of its own yet: the generic and global modules (regions/modules.js) serve it. Later tasks add theirs
// here, each in its own function and its own try (as regions/coral/systems.js does), reading what the loader's ctx gives them
// (regions/loader.js header). It counts its calls so the tests can see it run.
export function install(ctx = {}) {
  const stats = { updates: 0, hidden: false, disposed: false };
  return {
    stats, parts: {},
    update() { if (!stats.disposed) stats.updates++; },
    hide(on = true) { stats.hidden = !!on; },
    dispose() { stats.disposed = true; },
  };
}
