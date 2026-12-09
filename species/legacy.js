// Species ids that left the home sea in Phase 8 (the Indo-Pacific ones, now in species/farcoral.js) and the Caribbean species
// that stand in for them. Old saves, catches and records that name the old id are moved to the new one when a save loads
// (state.js migrate calls migrateSpeciesIds). The blacktip reef shark needs no mapping: the blacktip shark took its id.
// Pure data and plain code: no three.js, safe to import from node.

/** old id -> replacement id (and the old display name, to rename items that still carry it). */
export const RENAMED_SPECIES = {
  napoleonwrasse: { to: 'blueparrot', name: 'Humphead wrasse' },
  emperorangel: { to: 'queenangel', name: 'Emperor angelfish' },
  regalangel: { to: 'rockbeauty', name: 'Regal angelfish' },
  peacockgrouper: { to: 'graysby', name: 'Peacock hind' },
  bluestripesnapper: { to: 'bluestripedgrunt', name: 'Bluestripe snapper' },
};
const NEW_NAMES = { blueparrot: 'Blue parrotfish', queenangel: 'Queen angelfish', rockbeauty: 'Rock beauty', graysby: 'Graysby', bluestripedgrunt: 'Bluestriped grunt' };

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
// Two records of the same kind (numbers in a list): keep the larger of each, so nothing the player earned is lost.
function mergeRec(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return a.map((v, i) => (typeof v === 'number' && typeof b[i] === 'number' ? Math.max(v, b[i]) : v));
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  return a;
}
function moveKeys(o) {
  if (!isObj(o)) return;
  for (const [old, r] of Object.entries(RENAMED_SPECIES)) {
    if (!(old in o)) continue;
    o[r.to] = r.to in o ? mergeRec(o[r.to], o[old]) : o[old];
    delete o[old];
  }
}
function fixItem(it) {
  const r = it && typeof it.speciesId === 'string' ? RENAMED_SPECIES[it.speciesId] : null;
  if (!r) return;
  it.speciesId = r.to;
  if (it.name === r.name) it.name = NEW_NAMES[r.to];
}
const FISH_LISTS = ['bag', 'hold'];

/** Move every record of a removed species to its stand-in, in a loaded save `g` (state.g). Safe on any save; returns g. */
export function migrateSpeciesIds(g) {
  if (!isObj(g)) return g;
  try {
    for (const k of FISH_LISTS) if (Array.isArray(g[k])) g[k].forEach(fixItem);
    if (isObj(g.fleet)) for (const b of Object.values(g.fleet)) if (isObj(b) && Array.isArray(b.hold)) b.hold.forEach(fixItem);
    if (isObj(g.outposts)) for (const s of Object.values(g.outposts)) if (isObj(s) && Array.isArray(s.store)) s.store.forEach(fixItem);
    if (isObj(g.stats)) moveKeys(g.stats.best);
    const j = g.journal;
    if (isObj(j)) {
      moveKeys(j.p); moveKeys(j.e);
      if (Array.isArray(j.s)) j.s = [...new Set(j.s.map((id) => (RENAMED_SPECIES[id] ? RENAMED_SPECIES[id].to : id)))];
    }
    const w = g.wild;
    if (isObj(w)) {
      moveKeys(w.ph);
      if (isObj(w.aq) && Array.isArray(w.aq.fish)) for (const f of w.aq.fish) if (f && RENAMED_SPECIES[f.s]) f.s = RENAMED_SPECIES[f.s].to;
      if (isObj(w.rq)) for (const k of ['open', 'done']) if (Array.isArray(w.rq[k])) w.rq[k] = [...new Set(w.rq[k].map((id) => (typeof id === 'string' && id.startsWith('q-') && RENAMED_SPECIES[id.slice(2)] ? 'q-' + RENAMED_SPECIES[id.slice(2)].to : id)))];
    }
  } catch (e) { /* a damaged save part is left as it was */ }
  return g;
}
