import { RECIPE_BY } from './cooking.js';

const TUNING = {
  metresPerSecondToKnots: 1.944,
  reachKnots: 3,
  reachSeconds: 10,
  tackKnots: 2,
  closeHauledLimit: 1.1,
  closeHauledStart: 0.62,
  birdPoses: 4,
  toastMs: 4200,
};

const reached = (name) => name === 'Beam reach' || name === 'Broad reach';
const pending = (hook) => ({ hook }); // needs hook: the condition named in each pending entry.
const on = (event, test) => ({ event, test });
const sample = (test) => on('sample', test);

const tests = {
  1: sample(({ boat }, run, dt) => {
    const good = reached(boat?.pointOfSail) && boat.speed * TUNING.metresPerSecondToKnots >= TUNING.reachKnots;
    run.reach = good ? run.reach + dt : 0;
    return run.reach >= TUNING.reachSeconds;
  }),
  2: sample(({ boat }, run) => {
    if (!boat || boat.speed <= 0 || Math.abs(boat.twa) > TUNING.closeHauledLimit) {
      run.tack = 0;
      run.crossing = false;
      return false;
    }
    const side = Math.sign(boat.twa);
    if (Math.abs(boat.twa) < TUNING.closeHauledStart) { run.crossing = !!run.tack; return false; }
    if (!run.crossing) run.tack = side;
    return run.crossing && side === -run.tack && boat.speed * TUNING.metresPerSecondToKnots >= TUNING.tackKnots;
  }),
  3: pending('Anchor bottom material and confirmed holding position.'),
  4: sample(({ docking }) => docking?.moored && docking.mooring?.berth.id.split(':')[0] === 'gull'),
  5: on('change', ({ state }) => {
    const yard = state.g.yard;
    return Object.values(yard?.fleet?.[yard.tier]?.up ?? {}).some((level) => level > 0);
  }),
  6: pending('Completed inter-island passage with its fleet class.'),
  7: pending('First squall gust and passage end linked to the same reefing action.'),
  8: pending('Regatta finish order and corrected standings.'),
  9: on('catch', (_, run, item) => item?.method === 'rod'),
  10: on('released', (_, run, entry, destination) => entry?.how === 'hand' && !destination),
  11: pending('Net retrieval terrain and snag result.'),
  12: pending('Pot set identity, retrieval and undersized releases.'),
  13: pending('Spear hit sequence and terrain at impact.'),
  14: pending('A pot catch event to complete the set of methods.'),
  16: pending('Extra fish run from netting range with an intact line.'),
  17: pending('Sheltered Gullhaven dive route and the marker float.'),
  18: pending('Reef photo tied to a completed dive and breath at surfacing.'),
  19: pending('Distinct wreck structures identified in photos.'),
  20: pending('Reef survey completion and coral contact.'),
  21: pending('Cleared salvage fitting recovered aboard with a lift bag.'),
  22: on('cliffdive', ({ state }) => state.g.cliffdive?.all === true),
  23: on('photo', (_, run, photo) => photo?.key === 'bird:pelican' && photo.paid > 0),
  24: pending('Nest visit viewpoint and disturbance-free departure.'),
  25: on('photo', ({ state }, run, photo) => {
    if (!photo?.key?.startsWith('bird:')) return false;
    const poses = state.g.birding?.ph?.[photo.key.slice('bird:'.length)];
    return Array.isArray(poses) && poses.length === TUNING.birdPoses && poses.every((stars) => stars > 0);
  }),
  26: pending('Binoculars-only species identification by bird group.'),
  27: pending('Land photo disturbance result by species.'),
  28: pending('Both whale subjects in one shore photograph.'),
  29: pending('Binoculars-only life list identification for the full roster.'),
  30: on('home-built', (_, run, id) => id === 'house'),
  31: pending('Player harvest event carrying the crop ID.'),
  32: pending('Collection event carrying the fish and the home smokehouse.'),
  33: pending('Completed settler housing, feature and job requirements.'),
  34: on('change', ({ state }) => !!state.g.wild?.aq?.fish?.length),
  35: on('change', ({ state }) => state.g.wild?.res?.log?.some((entry) => entry?.o === 'released')),
  36: on('cooked', (_, run, dish) => RECIPE_BY[dish?.r]?.fish.length > 0),
  37: pending('Gullhaven sale event with the preserved fish and freshness.'),
  38: pending('Cargo purchase cost tied to sale proceeds and trip leg.'),
  39: pending('Completed ship barter with goods-only payment.'),
  40: pending('Caught and grown ingredient provenance tied to a served dish.'),
  41: pending('Crew headcount delivered to safe land.'),
  42: pending('Storm warning at rescue start and complete crew delivery.'),
  43: pending('Tow arrival and collision history.'),
  44: pending('Rescued crew moving into a finished house.'),
  45: pending('Crossing completion with separate steering and trim roles.'),
  46: pending('Rescue completion with separate helm and passenger roles.'),
  47: pending('Ingredient ownership across players and shared meal service.'),
  48: on('change', ({ state }) => Object.values(state.g.carvings ?? {}).some(Boolean)),
  49: pending('Distinct Tide Stair marks identified in photographs.'),
  50: pending('Journal comparison completed between two distinct island sites.'),
};

const categories = [
  'Sailing and boats', 'Fishing', 'Diving and the sea floor', 'Wildlife and birding',
  'Home and village', 'Trade and cooking', 'Rescues and people', 'Co-op', 'The Tavari story',
];

const definitions = [
  [1,"wind-across-the-beam","Wind across the beam","Hold at least 3 knots on a reach for 10 uninterrupted seconds.",0,false],
  [2,"across-the-wind","Across the wind","Tack through the wind and regain 2 knots on the new tack without stopping.",0,false],
  [3,"holding-ground","Holding ground","Drop anchor over sand and hold position for 20 seconds.",0,false],
  [4,"easy-alongside","Easy alongside","Moor at Gullhaven when the dock is ready to take your lines.",0,false],
  [5,"a-fitting-start","A fitting start","Fit a part in a compatible boat slot.",0,false],
  [6,"a-varied-fleet","A varied fleet","Sail between two islands in each of four different fleet types.",0,false],
  [7,"reef-before-rain","Reef before rain","Reef before the first gust of a squall and keep sailing until the squall passes.",0,true],
  [8,"time-on-paper","Time on paper","Win a Gullhaven regatta race on corrected time after another boat crosses the finish first.",0,false],
  [9,"first-fish-aboard","First fish aboard","Land your first fish on rod and line.",1,false],
  [10,"back-to-water","Back to water","Release a fish by hand and let it swim away.",1,false],
  [11,"clear-of-roots","Clear of roots","Cast a net over bare sand beside the mangrove channels and retrieve it without a snag.",1,false],
  [12,"every-pot-home","Every pot home","Retrieve all three pots from a single three-pot set and release every undersized animal caught in them.",1,false],
  [13,"a-clean-shot","A clean shot","Land a food fish with one spear throw over bare sand without striking the reef.",1,false],
  [14,"breadth-of-tackle","Breadth of tackle","Record a catch with each method: rod, cast net, pot and spear.",1,false],
  [16,"one-last-run","One last run","Land a large fish after it makes another run from within netting range, without breaking the line.",1,true],
  [17,"below-the-steps","Below the steps","Dive beneath the surface at the sheltered Gullhaven steps and resurface beside the marker float.",2,false],
  [18,"back-with-breath","Back with breath","Return to the surface with at least half your breath remaining after photographing a reef animal.",2,false],
  [19,"a-wrecks-outline","A wreck's outline","Photograph the bow, stern and an exposed rib of the same wreck without entering its hull.",2,false],
  [20,"sand-underfoot","Sand underfoot","Complete a surveyed reef route without making contact with living coral.",2,false],
  [21,"clear-lift","Clear lift","Raise one cleared salvage fitting with a lift bag and recover it aboard.",2,false],
  [22,"all-the-marks","All the marks","Complete a scored dive at every marked cliff-diving spot.",2,false],
  [23,"the-quay-pelican","The quay pelican","Take a photograph of a brown pelican that earns a research payment.",3,false],
  [24,"a-careful-visit","A careful visit","Photograph an occupied nest from a marked viewpoint and leave without triggering an alarm or flush.",3,false],
  [25,"four-clear-views","Four clear views","Record the perched, flight, feeding and nest poses for one bird that breeds in the islands.",3,false],
  [26,"wings-over-water","Wings over water","Identify ten different seabird species through binoculars.",3,false],
  [27,"found-on-foot","Found on foot","Photograph five different land animal species without startling any of the five.",3,false],
  [28,"a-distant-blow","A distant blow","Photograph a humpback adult and calf together from shore.",3,true],
  [29,"the-whole-list","The whole list","Identify all 64 bird species through binoculars and register them in the life list.",3,false],
  [30,"a-roof-ashore","A roof ashore","Finish building your first house on Driftwood Key.",4,false],
  [31,"picked-at-home","Picked at home","Harvest three different crops from your own garden beds.",4,false],
  [32,"smoke-over-breakfast","Smoke over breakfast","Collect the first batch of fish cured in your own smokehouse.",4,false],
  [33,"room-to-settle","Room to settle","Welcome a settler who has a house in their preferred size, their requested feature and a place to work.",4,false],
  [34,"water-through-glass","Water through glass","Complete the Driftwood Key aquarium and add your first eligible aquarium fish.",4,false],
  [35,"back-to-the-shore","Back to the shore","Release an animal after it completes recovery at the Driftwood Key care pen.",4,false],
  [36,"hot-off-the-grill","Hot off the grill","Cook a dish that uses fish and collect the finished meal.",5,false],
  [37,"fresh-at-the-quay","Fresh at the quay","Sell the iced mullet at Gullhaven's market before its freshness timer runs out.",5,false],
  [38,"paid-both-ways","Paid both ways","Complete profitable cargo sales on both legs of a round trip between two islands.",5,false],
  [39,"goods-for-goods","Goods for goods","Complete a barter with a trading ship using goods as the entire payment.",5,false],
  [40,"the-table-is-laid","The table is laid","Serve a meal you cooked using both a fish you caught and an ingredient you grew.",5,false],
  [41,"everyone-ashore","Everyone ashore","Bring every member of a distressed crew safely to a landing in a single rescue.",6,false],
  [42,"through-the-squall","Through the squall","Complete a crew rescue that starts under a storm warning and bring everyone ashore safely.",6,false],
  [43,"home-under-tow","Home under tow","Tow a disabled boat to her assigned berth without striking shore or another vessel.",6,false],
  [44,"a-place-here","A place here","Welcome a crew member you rescued into a finished home on Driftwood Key.",6,true],
  [45,"one-at-the-helm","One at the helm","Complete an island crossing in co-op with one player steering and another trimming the sails on the same boat.",7,false],
  [46,"hands-on-deck","Hands on deck","Complete a co-op rescue with one player holding the boat alongside and another bringing a passenger aboard.",7,false],
  [47,"a-shared-supper","A shared supper","Serve a cooked meal made with a fish caught by one player and produce harvested by another.",7,true],
  [48,"marks-in-stone","Marks in stone","Record your first Tavari carving in the journal.",8,false],
  [49,"where-water-stood","Where water stood","Photograph three distinct tide marks at the Tide Stair and register them in the journal.",8,false],
  [50,"a-coast-remembered","A coast remembered","Complete the journal's comparison of two Tavari site records from different islands.",8,false],
];

export const ACHIEVEMENTS = definitions.map(([number, id, name, description, category, hidden]) => ({
  number, id, name, description, category: categories[category], hidden,
  ...tests[number],
}));

function createToast() {
  if (typeof document === 'undefined') return { show() {}, clear() {} };
  const style = document.createElement('style');
  style.textContent = `
    .twach-toast{position:fixed;top:5rem;right:1rem;max-width:22rem;z-index:50;
      pointer-events:none;padding:.75rem 1rem;border-radius:.5rem;background:#11252d;color:#fff}
    .twach-toast b,.twach-toast span,.twach-item b{display:block}
    .twach-item{margin:.5rem 0}
    .twach-locked{color:#66717a}
  `;
  document.head.append(style);
  const toast = document.createElement('div');
  toast.className = 'twach-toast';
  toast.setAttribute('role', 'status');
  toast.hidden = true;
  document.body.append(toast);
  let timer;
  const clear = () => {
    clearTimeout(timer);
    toast.hidden = true;
    toast.replaceChildren();
  };
  return {
    show(entry) {
      clear();
      const name = document.createElement('b');
      const description = document.createElement('span');
      name.textContent = entry.name;
      description.textContent = entry.description;
      toast.append(name, description);
      toast.hidden = false;
      timer = setTimeout(clear, TUNING.toastMs);
    },
    clear,
  };
}

const esc = (value) => String(value).replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
const newRun = () => ({ reach: 0, tack: 0, crossing: false });

export function createAchievements({ state, journal, boat, docking, toast = createToast() }) {
  const context = { state, boat, docking };
  const byEvent = new Map();
  for (const entry of ACHIEVEMENTS) {
    if (!entry.event) continue; // needs hook: see the entry in tests above.
    if (!byEvent.has(entry.event)) byEvent.set(entry.event, []);
    byEvent.get(entry.event).push(entry);
  }
  let run = newRun();
  const progress = () => state.g.achievements;
  const dayOf = (id) => {
    const day = progress()?.[id];
    return Number.isSafeInteger(day) && day > 0 ? day : null;
  };
  function check(event, ...args) {
    let changed = false;
    for (const entry of byEvent.get(event) ?? []) {
      if (dayOf(entry.id) || !entry.test(context, run, ...args)) continue;
      const record = progress();
      if (!record || typeof record !== 'object' || Array.isArray(record)) state.g.achievements = {};
      state.g.achievements[entry.id] = state.g.day;
      toast.show(entry);
      changed = true;
    }
    if (changed) state.save();
  }
  for (const event of byEvent.keys()) {
    if (event !== 'sample') state.on(event, (...args) => check(event, ...args));
  }
  state.on('load', () => {
    run = newRun();
    toast.clear();
  });

  journal?.addPage({
    id: 'achievements',
    label: 'Achievements',
    count: () => [ACHIEVEMENTS.filter((entry) => dayOf(entry.id)).length, ACHIEVEMENTS.length],
    html: () => categories.map((category) => {
      const items = ACHIEVEMENTS.filter((entry) => entry.category === category).map((entry) => {
        const day = dayOf(entry.id);
        const locked = !day && entry.hidden;
        const title = locked ? 'Hidden achievement' : entry.name;
        const body = locked ? '' : esc(entry.description);
        return `<li class="twach-item${day ? '' : ' twach-locked'}"><b>${esc(title)}</b>${body}${day ? ` <span>Unlocked on day ${day}.</span>` : ''}</li>`;
      });
      return `<section><h3>${esc(category)}</h3><ul>${items.join('')}</ul></section>`;
    }).join(''),
  });

  return { update: (dt) => { if (!state.paused) check('sample', dt); }, dayOf };
}
