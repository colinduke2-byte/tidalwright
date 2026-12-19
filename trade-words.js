// Tidewright: the words of the fish buyers added in Phase 14 (shops review, group B): the island counters' fish section, the village
// stalls' fish from other waters, the trader ships' fresh fish, and the outpost stall. Data only, kept apart so the wording can be read,
// approved or held back in one place. With a sentence left empty ('') the panel simply leaves it out.
// (Held back: the headings only. The sentences come in their own commit, for approval.)
export const FISH_TEXT = { head: 'Fish', none: () => '', rule: () => '', hold: '', plenty: () => '' };
export const STALL_TEXT = {
  coral: { otherHead: 'Fish from other waters', other: () => '', refused: () => '' },
  north: { otherHead: 'Fish from other waters', other: () => '', refused: () => '' },
};
export const SEA_TEXT = { head: 'Fresh fish', rule: () => '', hold: '', none: '', full: () => '', rest: '' };
export const OUTPOST_TEXT = { rule: '', hold: '', none: '', finds: 'Finds and treasure' };
export const SEEN_TEXT = { note: '' };
