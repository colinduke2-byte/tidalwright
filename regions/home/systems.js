// Tidewright: the home package's systems (Phase 11, task 1.2). index.html still creates the home modules itself, so this
// installs nothing; it exists so every package answers the same contract.
export function install() { return { update() {}, hide() {}, dispose() {} }; }
