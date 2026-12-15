// Tidewright: the open sea's systems (Phase 11, task 2.1). The open sea has none of its own (the global and generic modules
// serve it); this answers the package contract, install(ctx) -> { update, hide, dispose }.
export function install() { return { update() {}, hide() {}, dispose() {} }; }
