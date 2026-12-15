// Tidewright: the proving ground's systems (Phase 11, task 2.4). The region has no systems of its own yet: the generic and global
// modules (regions/modules.js) serve it. This answers the package contract, install(ctx) -> { update, hide, dispose }, and counts
// its calls so the loader's tests (2.1) can see it installed, stepped, hidden and disposed.
export function install(ctx = {}) {
  const stats = { updates: 0, hidden: false, disposed: false };
  return {
    stats,
    update() { if (!stats.disposed) stats.updates++; },
    hide(on = true) { stats.hidden = !!on; },
    dispose() { stats.disposed = true; },
  };
}
