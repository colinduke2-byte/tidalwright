// Tidewright: the words of the fish buyers added in Phase 14 (shops review, group B): the island counters' fish section, the village
// stalls' fish from other waters, the trader ships' fresh fish, and the outpost stall. Data only, kept apart so the wording can be read,
// approved or held back in one place. With a sentence left empty ('') the panel simply leaves it out.
const listText = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

// trade-ui.js: the Fish section at the five island trade counters (SH-01 step 1)
export const FISH_TEXT = {
  head: 'Fish',
  none: (near) => `They buy any fish here, for a little less than Driftwood Key pays. You have none${near ? '' : ' in your bag'}.`,
  rule: (name) => `${name} pays less than Driftwood Key, and less again for each fish of a kind you sell, until it has eaten them over the next few days.`,
  hold: 'Bring the boat to the landing to sell from the hold.',
  plenty: (pct) => `${pct}% off: they have had plenty of it lately.`,
};

// trade-ui.js: the village stalls (SH-01 step 2, SH-07)
const refused = (who, names) => `${who} will not take ${listText(names.map((n) => n.toLowerCase()))}: not a fish anyone eats here. The markets of the home islands buy ${names.length > 1 ? 'them' : 'it'}.`;
export const STALL_TEXT = {
  coral: { otherHead: 'Fish from other waters', other: (who) => `${who} does not know this fish. She pays less for it.`, refused },
  north: { otherHead: 'Fish from other waters', other: (who) => `Not a fish they eat here. ${who} pays less for it.`, refused },
};

// traders.js: fresh fish sold to a trader ship at sea (SH-01 step 3)
export const SEA_TEXT = {
  head: 'Fresh fish',
  rule: (kgDay, room) => `She buys fresh fish at three quarters of the Driftwood Key price, up to ${kgDay} kg a day: room for ${room} kg more today.`,
  hold: 'Bring your boat alongside her to sell from the hold.',
  none: 'You have no fresh fish she would buy.',
  full: (ship, room) => `The ${ship} has room for only ${room} kg more fish today.`,
  rest: ' She had no room for the rest today.',
};

// travel.js: the trading stall at an outpost (SH-02, SH-05)
export const OUTPOST_TEXT = {
  rule: 'Sells at the Driftwood Key market\'s prices, and each sale moves them as a sale there does.',
  hold: 'Bring the boat to the jetty to sell from the hold.',
  none: 'You have nothing the stall buys.',
  finds: 'Finds and treasure',
};

// trade-ui.js: the prices seen at other islands (SH-19)
export const SEEN_TEXT = { note: 'What each island paid for a parcel when you were last there. The best price for each good is in gold.' };
