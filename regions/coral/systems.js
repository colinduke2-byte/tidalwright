// Tidewright: the far coral chain's systems (Phase 12, task 1.1). The package contract, install(ctx) -> { update, hide, dispose }.
// The chain has no systems of its own yet: the generic and global modules (regions/modules.js) serve it. Later tasks add theirs
// here (the village, the boats), reading what task 1.3's ctx gives them. It counts its calls so the tests can see it run.
export function install(ctx = {}) {
  const stats = { updates: 0, hidden: false, disposed: false };
  return {
    stats,
    update() { if (!stats.disposed) stats.updates++; },
    hide(on = true) { stats.hidden = !!on; },
    dispose() { stats.disposed = true; },
  };
}
