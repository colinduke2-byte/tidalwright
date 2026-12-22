// Tidewright: every word of the Homestead feature that is new to the player. NONE of it is approved yet, so HOMESTEAD_TEXT_OK is false
// and the feature (homestead.js, homestead-ui.js) is not made at all: no page, no orders, no delivery boat, no new building on any island.
// The list as the user reads it is reports/homestead-text.md, by the same ids. After a yes, set the switch to true.
// A save made with the feature on keeps its homesteads when it is off (state.g.homestead is left alone).
export const HOMESTEAD_TEXT_OK = false;
/** On when the words are approved; a test may ask for it with ?homestead=1. */
export const homesteadOn = (search = typeof location !== 'undefined' ? location.search : '') => HOMESTEAD_TEXT_OK || /[?&]homestead=1\b/.test(search || '');

export const HT = {
  tab: 'Homestead',
  intro: 'Order a building and it comes by boat the next morning. The carpenters then need one to three days to put it up.',
  where: 'Where',
  own: (list) => `Your own materials go in first: ${list}.`,
  needLanding: 'Build the jetty and the hut at this landing first.',
  needClaim: 'Claim Driftwood Key first.',
  needStore: 'Build the storage at this landing first.',
  noRoom: 'There is no level ground for this here.',
  busy: 'One building at a time: the last order for this place is not finished.',
  guest: 'Only the host can order buildings.',
  price: (total, boat) => `${total} coins, with ${boat} for the boat.`,
  days: (n) => (n === 1 ? 'One day to build.' : `${n} days to build.`),
  order: 'Order',
  ordered: (name) => `Ordered: the ${name}. The boat comes tomorrow morning.`,
  coming: (name) => `The ${name} is on its way by boat.`,
  building: (name, n) => (n <= 1 ? `The ${name} will be ready within a day.` : `The ${name} will be ready in ${n} days.`),
  done: (name, place) => `The ${name} at ${place} is built.`,
  refund: (coins) => `You had already built it, so ${coins} coins came back.`,
  finest: 'This is as good as it gets.',
  does: {
    house: (kg) => `Your store at this landing holds ${kg} kg more.`,
    garden: (list) => `Every morning something ripens here: ${list}. Pick it for your pantry.`,
    workshop: (pc) => `A workbench away from home. Repairs at this landing cost ${pc}% less.`,
  },
  key: {   // what the Key's buildings do (they work already, unexplained)
    house: 'A bed to sleep in until morning.', smokehouse: 'Fish you smoke sells for a little more.', workshop: 'Make tackle, nets and traps at the bench.',
    boatshed: 'Repairs near the Key cost less.', docks: 'A place to tie up.', garden: 'Vegetables and fruit for your pantry every morning.',
    aquarium: 'Keep live fish here to look at.', carepen: 'Animals you look after get well sooner.', trophy: 'Hang up your biggest fish.', lookout: 'See far across the water.',
    icehouse: 'Fish stored here stay fresh.', netloft: 'Set more pots at one time.',
  },
  colours: 'Colours', wall: 'Walls', roof: 'Roof', trim: 'Doors and shutters', asBuilt: 'As built',
  paints: { wall: ['White', 'Straw', 'Rose', 'Sky', 'Sage'], roof: ['Red', 'Slate', 'Brown', 'Green'], trim: ['Blue', 'Green', 'Red', 'Yellow', 'White'] },
  painted: 'The house has its new colours.',
};
