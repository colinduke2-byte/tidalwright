// Every species data file, collected. Format: species/README.md. Check with: node species/validate.mjs
// Batch agents each own one file (batch1.js .. batch6.js) and never edit this one. To add a new group file, import it
// here and add it to GROUPS.
// Pure data: no three.js, safe to import from node.
import reef from './reef.js';
import kelp from './kelp.js';
import open from './open.js';
import deep from './deep.js';
import wreck from './wreck.js';
import flats from './flats.js';
import sharksRays from './sharks-rays.js';
import misc from './misc.js';
import batch1 from './batch1.js';
import batch2 from './batch2.js';
import batch3 from './batch3.js';
import batch4 from './batch4.js';
import batch5 from './batch5.js';
import batch6 from './batch6.js';
import caribbean from './caribbean.js';   // Phase 8: the Caribbean batch (the species the home sea was missing)
import farcoral from './farcoral.js';   // Phase 8: Indo-Pacific species, kept in the data but out of the home sea (see FAR_CORAL below)
import north from './north.js';   // Phase 13: northern species, kept in the data but out of the home sea and the far coral chain (see NORTH below)
import { attachJournal } from './journal-notes.js';   // Phase 8: field journal entries (recognise, Dr Quayle's note) merged into the species they describe
import crater from '../islands-extra/crater-species.js';   // the Emberpeak crater lake (agent T): caught on the lake's hand line, never in the sea

export const GROUPS = { reef, kelp, open, deep, wreck, flats, 'sharks-rays': sharksRays, misc, batch1, batch2, batch3, batch4, batch5, batch6, caribbean, crater, farcoral, north };

// The Phase 3 species keep their old order at the front of the list: sealife.js seeds each population from its index,
// so this keeps their sizes and starting places as they were. Everything else follows in file order.
const LEGACY_ORDER = ['sardine', 'clownfish', 'snapper', 'tuna', 'blacktip', 'dolphin', 'turtle', 'manta', 'whaleshark', 'calicobass',
  'sheephead', 'garibaldi', 'seal', 'swordfish', 'marlin', 'giantsquid', 'humpback', 'goliath', 'amberjack', 'moray', 'bonefish', 'permit',
  'stingray', 'mahi', 'flyingfish', 'sailfish'];

const all = Object.entries(GROUPS).flatMap(([group, list]) => list.map((e) => ({ e, group })));
const rank = (id) => { const i = LEGACY_ORDER.indexOf(id); return i < 0 ? LEGACY_ORDER.length : i; };
const sorted = all.map((x, i) => ({ ...x, i })).sort((a, b) => rank(a.e.id) - rank(b.e.id) || a.i - b.i);

/** Which group file each species id comes from (for validation messages). */
export const GROUP_OF = Object.fromEntries(sorted.map((x) => [x.e.id, x.group]));
/** The far coral chain species (Indo-Pacific): in the data and checked by the validator, but not in the default list, so nothing
 *  spawns, fishes or lists them in the home sea. Phase 11 puts them in the far coral chain region. Old ids: species/legacy.js. */
export const FAR_CORAL = attachJournal(farcoral);
// Phase 8: attachJournal puts each species' field journal entry (recognise, behaviour, Dr Quayle's note) on it as `journal`.
/** The northern species (Phase 13: the fjord, the skerries, the kelp sound): in the data and checked by the validator, but not in the default
 *  list, so they never spawn, fish or list at home or in the far coral chain. The north package's life.species names them. */
export const NORTH = attachJournal(north);
export default attachJournal(sorted.filter((x) => x.group !== 'farcoral' && x.group !== 'north').map((x) => x.e));

// Phase 12 (task 1.4): species by region. A region package's `life.species` is null (the home rules: the default list above,
// FAR_CORAL left out) or a list of names, each a group of GROUPS ('farcoral', 'reef', 'batch2' ...) or one species id. The list
// decides what spawns, bites, sells and is listed there (sealife.js listedHere). Group names win over a species id of the same
// name. Names that match nothing are kept in `unknown` so the caller can say so.
/** Region species list -> Set of species ids (with `.unknown`: names that matched nothing), or null for the home rules. */
export function speciesSet(list) {
  if (list == null) return null;
  const out = new Set(), unknown = [], names = Array.isArray(list) ? list : [list];
  for (const name of names) {
    if (typeof name !== 'string') { unknown.push(String(name)); continue; }
    if (Object.prototype.hasOwnProperty.call(GROUPS, name)) { for (const e of GROUPS[name]) out.add(e.id); continue; }
    if (GROUP_OF[name]) out.add(name); else unknown.push(name);
  }
  out.unknown = unknown;
  return out;
}
