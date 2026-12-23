// Tidewright: the story of the Tavari, the lost people of the drowned coast (Phase 4, agent M). Outline: docs/STORY-RUINS.md.
//
//   createStory({ state, menu? }) -> story   (menu: the pause menu stands aside while a page is up, so Esc closes the page)
//     story.read(id)            mark a fragment as read (saved in state.g.found['ru:<id>']) and open its page; returns
//                               { first, n, total, reveal, epilogue } (reveal / epilogue true on the read that unlocked them)
//     story.open(id) / close()  show or hide a fragment's page (a plain text page with a small drawing)
//     story.isRead(id), count() -> [read, total], siteCount(site) -> [read, total]
//     story.discWhole           all three star disc pieces read: the Last Landing is revealed
//     story.epilogue            the closing page is unlocked
//     story.rumours()           Set of site ids pointed to by fragments read so far (map rumours)
//     story.journalHTML()       the "Lost people" journal page (journal.js shows it through its page hook)
//     story.onChange(fn)        fn() after any change (a read, a load)
//     story.cardOpen            the page is showing
// Pure data and DOM; no three.js. Fragments assemble in any order: the journal lists them by site in story order.
//
// Phase 7 (agent story): story.p7, the found story from Hale's chart room to the Long Gate, with its ending. See P7_FINDS below.
//     story.p7.read(id)        read a Phase 7 piece (saved in state.g.found['t7:<id>']); { first, n, total, ending }
//     story.p7.isRead(id), available(id), count(), data() (state.g.tavaren), takeFlask(), hasFlask
//     story.p7.fireBlocker({ T, lit, atSill }) / lightFire(T) / tick(T) -> 'gate' on the dawn the gate rises / enterGate()
//     story.p7.ending          the tablet inside the open gate is read: the closing page replaces EPILOGUE
//     story.p7.hear(id)        a rumour heard on land (P7_RUMOURS)
import { tideHeight, seaHours } from './tides.js';

export const SITES = {
  seren:   { name: 'Seren, the sunken town', short: 'Seren', where: 'in the lagoon of Palm Ring',
             rumour: 'A drowned town in a lagoon, where a stone column stands out of the water.' },
  watcher: { name: 'The Watcher', short: 'The Watcher', where: 'on the shelf north of Whalebone',
             rumour: 'A great stone head on the shelf north of the bone island, looking home.' },
  stair:   { name: 'The Tide Stair', short: 'Tide Stair', where: 'on the drop-off west of Tangle Isles',
             rumour: 'A long stair cut down the edge of the green isles, where the shallows fall away.' },
  ring:    { name: 'The Star Ring', short: 'Star Ring', where: 'on a drowned hill between Emberpeak and Whalebone',
             rumour: 'A ring of standing stones on a drowned hill between the fire mountain and the bone island.' },
  halls:   { name: 'The Quiet Halls', short: 'Quiet Halls', where: 'deep water east of Gullhaven, on the line of the two white stacks',
             rumour: 'A burial mound in deep water east of the white cliffs, where two stacks stand as one against the evening sun.' },
  landing: { name: 'The Last Landing', short: 'Last Landing', where: 'the eastern tip of the Lantern Cays sandbar',
             rumour: 'The star disc\'s line runs east past the Lantern Cays, to the last shoal before open sea.' },
};
export const SITE_ORDER = ['seren', 'watcher', 'stair', 'ring', 'halls', 'landing'];

// what: the object, shown under the title. hints: sites this fragment points to (shown on the map as a rumour).
export const FRAGMENTS = [
  { id: 'f01', site: 'seren', title: 'The harbour master\'s tally', what: 'A clay tablet set into the harbour mole', draw: 'tally', hints: ['stair'],
    text: 'Forty-four boats out at the new moon, forty-four home. Salt: nine baskets to the far coast. The quay raised again this spring, the third time in my life. My father raised it twice. Down at the Tide Stair the marks are climbing faster than they did.' },
  { id: 'f02', site: 'seren', title: 'The fleet mosaic', what: 'A floor of small coloured stones in a fisher\'s house', draw: 'mosaic', hints: ['watcher'],
    text: 'Boats with eyes on their bows chase a great shoal of fish under a sky of stars. In one corner a stone face looks out over the sea. Under it someone set white stones in a line: "Ama watches from the bone island, and we come home."' },
  { id: 'f03', site: 'seren', title: 'Little Tide', what: 'A child\'s toy boat of fired clay', draw: 'toy', hints: [],
    text: 'A small clay boat, worn smooth by a child\'s hands. A name is scratched along its side in uneven letters: Little Tide. Under the name, smaller still: Nimi\'s.' },
  { id: 'f04', site: 'seren', title: 'The well of the square', what: 'Words cut around the lip of the well', draw: 'well', hints: [],
    text: 'This well gave sweet water to the square of Seren for twelve lifetimes. In my grandmother\'s time it began to taste of the sea, and now we carry water from the hill. We leave the well open so the children remember where it was.' },
  { id: 'f05', site: 'seren', title: 'The lighthouse lintel', what: 'A carved stone over the door of the lighthouse', draw: 'lighthouse', hints: ['ring'],
    text: 'Keepers of the light: a fire every night the sky is closed. On clear nights the light is not needed; the navigators climb Ama\'s Hill, between the fire mountain and the bone island, and read the turning sky from the Star Ring.' },
  { id: 'f06', site: 'seren', title: 'The painted jar', what: 'A tall jar painted in black and red', draw: 'wave', hints: [],
    text: 'A band of painted figures runs round the jar. Houses, then people running uphill with bundles, then a wall of water taller than the houses, drawn in thick black strokes. On the last part of the band there is nothing but sea.' },
  { id: 'f07', site: 'seren', title: 'The stele of the navigators', what: 'A tall stone in the temple, covered in names', draw: 'stele', hints: ['halls'],
    text: 'Ama Tavi, who first read the turning sky. After her, the names of forty navigators, each with a star cut beside it. The list ends with Teru, and no star. At the foot: "Our navigators rest in the halls under the white cliffs, where the two stones stand as one at sunset."' },
  { id: 'f08', site: 'watcher', title: 'Words on the brow', what: 'Letters cut across the forehead of the stone head', draw: 'head', hints: [],
    text: 'I am Ama. I crossed the open water when no one had, with the stars for a chart and the current at my back. I found the way out and I found the way home. Set me where I can see Seren, and I will watch the way home for you.' },
  { id: 'f09', site: 'watcher', title: 'The offering bowl', what: 'A stone bowl at the chin of the head, full of old hooks', draw: 'bowl', hints: ['ring'],
    text: 'Each crew leaves a hook here before a long crossing and takes it back when they return. Some hooks have been here a long time. Cut on the rim: "Learn your star at the Ring on Ama\'s Hill, and the sea will give you back."' },
  { id: 'f10', site: 'stair', title: 'The tide marks', what: 'Lines cut into the side wall of the stair, one above another', draw: 'steps', hints: [],
    text: 'Each line marks the highest tide of a lifetime, with the keeper\'s name beside it. At the bottom the lines are a hand apart. Near the top they are an arm apart. The newest line is cut where the tide now laps the step.' },
  { id: 'f11', site: 'stair', title: 'The salt-pan tablet', what: 'A tablet beside the old salt pans at the head of the stair', draw: 'saltpan', hints: ['seren'],
    text: 'Pans of the Tide Stair, kept by the families of the green isles. Salt goes to the harbour at Seren, in the bay below the palm hill, and from there across the sea. A basket of salt for a basket of bronze. Do not let the sea into the pans.' },
  { id: 'f12', site: 'stair', title: 'The last step', what: 'The top step, cut later and rougher than the rest', draw: 'laststep', hints: [],
    text: 'We cut this step in one summer because the sea took the one below it. There is no room left on the wall for another mark. My son asks why we keep cutting steps. I tell him it is so the sea has to climb to reach us.' },
  { id: 'f13', site: 'ring', title: 'The star disc: first piece', what: 'A bronze piece of a broken disc, by the altar stone', draw: 'disc1', hints: [],
    text: 'The edge of the disc is cut with the rising points of the stars, each with a name: the Net, the Heron, the Long Fish, the Lamp. A child of Seren was given one of them to learn at birth, and it rose over their life.' },
  { id: 'f14', site: 'ring', title: 'The star disc: second piece', what: 'A second piece of the bronze disc, under a fallen stone', draw: 'disc2', hints: [],
    text: 'Wavy lines are scratched across the middle of the disc: the currents, with small marks for the seasons they run. One current is cut deeper than the others. It runs east from the shoals and does not turn back.' },
  { id: 'f15', site: 'ring', title: 'The star disc: third piece', what: 'The last piece of the disc, wedged in a sight stone', draw: 'disc3', hints: [],
    text: 'This piece holds the centre. A single straight line runs from the hole in the middle to the rising point of the morning star, across the deep current, past the last shoal in the east. Beside it, newly cut: "The way we go."' },
  { id: 'f16', site: 'halls', title: 'The navigator\'s bier', what: 'A stone bier with a bronze steering-oar fitting', draw: 'oar', hints: [],
    text: 'Here lies Teru, the last navigator of Seren, who brought the boats through the night of the shaking. His star was never cut on the stele because he would not leave the town while anyone was left in it. His steering-oar fitting lies with him.' },
  { id: 'f17', site: 'halls', title: 'The wall painting', what: 'Red and black paint on the chamber wall, faded but clear', draw: 'painting', hints: [],
    text: 'The ground split in the night and the houses fell. The sea drew back from the harbour and then came over the mole and into the square. People are drawn on the hill holding torches. In the morning the boats are drawn full, all pointing the same way.' },
  { id: 'f18', site: 'halls', title: 'A mother\'s tablet', what: 'A small tablet in a niche, beside a handprint in ochre', draw: 'lament', hints: [],
    text: 'For Nimi, seven summers old. The water came into the house before I could reach her. I gave her boat to the sea so she would have something to sail. When we go east I will carry her star with me.' },
  { id: 'f19', site: 'landing', title: 'The farewell stone', what: 'A standing stone at the end of the quay, carved on both faces', draw: 'farewell', hints: [],
    text: 'We are the Tavari, the people of the turning sky. Our coast went under the sea and we could not hold it. We go east on the line of the morning star, to find a shore that stays. What we cannot carry we leave here for whoever comes after us. Take it, and remember us. Below the words a knot is carved, of a kind you have seen before.' },
  { id: 'f20', site: 'landing', title: 'The last tally', what: 'A clay tablet in the hand of the harbour master', draw: 'lasttally', hints: [],
    text: 'Thirty-one boats. Two hundred and twelve souls. Water for twenty days, salt fish for forty. Wind from the west at dawn. The harbour master of Seren goes with the last boat and closes this tally. If anyone reads this, light a fire on the Tide Stair at midwinter, so we can see the way home.' },
];
const BY_ID = Object.fromEntries(FRAGMENTS.map((f, i) => [f.id, { ...f, n: i + 1 }]));
export const DISC = ['f13', 'f14', 'f15'];
const EPILOGUE_NEEDS = 14;
export const EPILOGUE = {
  title: 'What became of the Tavari',
  text: [
    'The Tavari lived on this coast when it was one long line of hills. They fished, made salt, and crossed the open sea by the stars long before anyone else dared. The sea rose against them for generations, and they met it with higher quays and new steps. Then one night the ground shook, the coast dropped and the sea came in.',
    'They buried their dead under the white cliffs, gathered on the eastern shoal and sailed toward the morning star: thirty-one boats, two hundred and twelve people. No one knows where they landed, or if they did.',
    'The old fishers of Driftwood Key tie a knot they call the turning knot. It is the knot carved on the farewell stone. None of them can say who taught it to their grandparents.',
  ],
};

// ---------------------------------------------------------------------------------------------------------------------
// Phase 7: the found story, from Hale's chart room to the Long Gate (docs/drafts/phase7-found-story.md, docs/WRITING.md 8).
// The pieces sit in the world (tavaren.js and lighthouse.js place them); this file keeps the words, the rules and the save.
// Saved: state.g.found['t7:<id>'] = day read, and state.g.tavaren = { flask, fire, gate, gateSeen, basin, end, heard }.
// The rules are pure functions of game hours T (tides.js), so node tests can walk the whole story to its end.
// ---------------------------------------------------------------------------------------------------------------------
export const P7_GROUPS = {
  chart: { name: 'Hale\'s chart room', where: 'inside the temple off Emberpeak, behind the door with three suns',
           rumour: 'Captain Hale wrote that the temple door off Emberpeak opened, and that everything they said was true.' },
  sub:   { name: 'The lost submarine', where: 'on the lip of the trench south of Whalebone',
           rumour: 'The submarine on the trench lip may have kept more of her log than the pages inside her.' },
  wren:  { name: 'The Wren', where: 'on the trench lip west of Whalebone, near the straight edge',
           rumour: 'Hale wrote that the Wren lies on the lip of the deep water off Whalebone.' },
  ada:   { name: 'Ada Marrow\'s notes', where: 'in the lighthouse and the keeper\'s cottage on Lantern Cays',
           rumour: 'The keeper of the Lantern Cays light left more than her log.' },
  stair: { name: 'The sill of the Tide Stair', where: 'at the head of the Tide Stair, west of Tangle Isles',
           rumour: 'A stone sill at the head of the Tide Stair, where the shallows fall away.' },
  gate:  { name: 'The Long Gate', where: 'on the lip of the trench, on the line of the Tide Stair and the Lantern Cays light',
           rumour: 'A straight edge just before the bottom falls away, south of the Star Ring.' },
};
export const P7_ORDER = ['chart', 'sub', 'wren', 'ada', 'stair', 'gate'];
// needs: what must be true before the piece can be found (the world hides it until then). Text: the checked draft.
export const P7_FINDS = [
  { id: 'c01', group: 'chart', title: 'A wall panel cut with steps', what: 'Tavari carving in Hale\'s chart room', draw: 'chartsteps',
    text: 'Set your finger where the steps meet the water. This is the Tide Stair. The cuts above it belong to the land we had when my mother was young. Follow the lower cuts for the coast as it stands this summer. I have marked the house where you left your basket.' },
  { id: 'c02', group: 'chart', title: 'A wall panel cut with boats', what: 'Tavari carving in Hale\'s chart room', draw: 'chartboats',
    text: 'Follow the coast from Seren until the houses give way to open water. The boats with eyes on their bows lie at Tavaren. The long stroke across their harbour is the gate. Bring your boat inside before the ebb. I have left a sack of salt at our berth for you.' },
  { id: 'c03', group: 'chart', title: 'A wall panel cut with a knot', what: 'Tavari carving in Hale\'s chart room', draw: 'chartknot', hints: ['gate'],
    text: 'The line from the Star Ring to Seren ends at the steps. Use the other line when you go south. It runs to the lip of the deep water and ends in the turning knot. I cut the loose end long so you can see which way it passes under.' },
  { id: 'c04', group: 'chart', title: 'A page with a torn corner', what: 'Hale\'s page on the chart room floor, behind the three-suns door', draw: 'tornpage',
    text: 'To whoever finds this. Everything they said was true. I took the boats on the wall for a list of vessels. They are shown at their berths, and behind them are streets. The name above the gate is Tavaren. I have copied the southern line onto my chart. Mara lent me her pencil. Mine is down to the wood.' },
  { id: 'c05', group: 'sub', title: 'A pencilled log page', what: 'Lieutenant Okafor\'s fourth log page, from the patrol submarine', draw: 'sounder', needs: 'chart', hints: ['gate'],
    text: 'Sounder returned a flat shelf at 40 metres. Chart gives 200. Ran across the shelf again at right angles. The return fell away on both sides. This was the top of a harbour wall. Beyond it the sounder read 200. I owe the watchkeeper a dry sleeve. I spilt his tea when I reached for the chart.' },
  { id: 'c06', group: 'wren', title: 'A salt-stiff log leaf', what: 'The Wren\'s last log, first page', draw: 'logleaf',
    text: 'To whoever finds this. We came by sea to see the gate. At the trench lip, Tomas brought the Wren round until the line on my chart lay under her bow. I saw a straight edge in the water before the swell took it from view. Mara brought my coat up from below. I had put my arms into it before I knew I was cold.' },
  { id: 'c07', group: 'wren', title: 'A log leaf with a split fold', what: 'The Wren\'s last log, second page', draw: 'logleaf2',
    text: 'To whoever finds this. The storm reached us while we were still over the trench lip. Tomas had the sail shortened before I got the chart folded. I turned the Wren back down the coast. Mara asked whether I meant to come out again in the morning. I told her to get her wet boots off first.' },
  { id: 'c08', group: 'ada', title: 'A note pinned by the bell', what: 'Ada Marrow\'s keeper\'s notes, Lantern Cays', draw: 'bellnote',
    text: 'Twelfth night. Checked the bell after supper. It has no rope. The floor moved again just before bed. A small movement this time. I heard the clapper touch the rim while I had my hand on the stair rail. I cannot say what moved the floor. The cup on the sill has lost its handle.' },
  { id: 'c09', group: 'ada', title: 'A note tucked beneath the oil jug', what: 'Ada Marrow\'s keeper\'s notes, Lantern Cays', draw: 'flask',
    text: 'Thirteenth morning. Washed the lamp glass and set the wick. The Lantern Cays light can be lit as soon as you bring oil. Fill the cup here first. Take a stoppered flask to the Tide Stair for the low water. I do not know who used to carry it. The narrow strap fits over a coat.' },
  { id: 'c10', group: 'stair', title: 'A stone face cut with tide marks', what: 'Tavari carving at the Tide Stair', draw: 'steps',
    text: 'Read the tide clock from the steps. Your grandmother cut the high mark by her door. I cut mine where the water stood when we moved the hearth uphill. Cut yours when you know where the water comes to rest. A shallow cut will serve. Leave room for the hand that comes after yours.' },
  { id: 'c11', group: 'stair', title: 'A sill with a mason\'s notch', what: 'Tavari carving on the sill at the head of the Tide Stair', draw: 'notch',
    text: 'Come down at the lowest spring tide of the year. The sill will lie bare while a loaf bakes in a hot hearth. Set your oil above the notch. When the coast fell I barred the gate. We could not hold it. My bar is still there. I left my good hammer on the landing.' },
  { id: 'c12', group: 'stair', title: 'A clay oil cup', what: 'Tavari words pressed into a cup at the Tide Stair', draw: 'cup',
    text: 'Bring oil to the sill when the step is dry. Set the fire where you can see the light at the cays above it. The boats will bring the two lights together to see the way home. Keep the wick trimmed until the last bow comes in. Your brother can smell burnt oil from the quay.' },
  { id: 'c13', group: 'gate', title: 'A clay tablet inside the gate', what: 'The returning harbour master\'s hand, a generation after the departure from Seren', draw: 'tablet', needs: 'gate',
    text: 'We came back. My mother\'s boat went east. In her lifetime she found no shore that stayed. This one stayed. We built on the hill above the old harbour. I tied the turning knot on the landing post so our children would know the way in. Do not rebuild the city. Keep the light. Take the small oil cup from the box. Your mother could fill it without spilling a drop.' },
];
const P7_BY_ID = Object.fromEntries(P7_FINDS.map((f, i) => [f.id, { ...f, n: i + 1 }]));
// The new closing page: it takes the place of EPILOGUE once the tablet inside the gate is read.
export const ENDING = {
  title: 'What became of the Tavari',
  text: [
    'Seren lies beneath Palm Ring\'s lagoon. Tavaren stood farther out, where the old coast met the trench. When the coast dropped, the harbour master barred the Long Gate. The tally records thirty-one boats and two hundred and twelve people sailing east. A generation later their families came back. They built above the drowned harbour on what is now Driftwood Key.',
    'At the lowest spring tide, the fire on the Tide Stair and the Lantern Cays light marked the bearing to the gate. A tremor shifted the exposed sill. At dawn the gate rose a few metres. The fishers on Driftwood Key still finish a mooring line with the old knot.',
  ],
};
// Heard on land, labelled by where (each once, after the chart room is known). island: atlas id where it is heard.
export const P7_RUMOURS = [
  { id: 'r15', island: 'whalebone', who: 'A Whalebone fisher', text: 'South of the Star Ring, there\'s a straight edge just before the bottom falls away. I\'ve lost a lead there.' },
  { id: 'r16', island: 'home', who: 'A Driftwood Key fisher', text: 'My father tied the turning knot with the loose end towards the water. You can still see one on the oldest landing post at Driftwood Key.' },
  { id: 'r17', island: 'cays', who: 'A Lantern Cays boatman', text: 'The bell at the Lantern Cays rang once while I was tying up. I went to put the rope back in its place and found there wasn\'t one.' },
  { id: 'r18', island: 'mangrove', who: 'A Tangle Isles fisher', text: 'At the lowest spring tide of the year, there\'s a flat sill below the last step at the Tide Stair. It\'s wet again by the time you\'ve had your breakfast.' },
  { id: 'r19', island: 'cliffs', who: 'The Gullhaven chandler', text: 'Ada used to take a full oil jug to the Lantern Cays. There was always a small stoppered flask in the basket beside it.' },
  { id: 'r20', island: 'volcano', who: 'An Emberpeak fisher', text: 'Sail south from the Star Ring until the blue goes dark under you. My grandfather said that\'s where the old ones stopped their boats.' },
];
// The toasts (title, line). gateIn: the draft's "You pass beneath the gate and enter the harbour basin" becomes a view,
// because the basin itself is a region for a later phase.
export const P7_TOASTS = {
  chart: ['The chart room', 'The door with three suns opens onto a room with a coast cut into its walls.'],
  fire: ['The fire on the Tide Stair', 'The fire catches on the sill, in line with the Lantern Cays light.'],
  tremor: ['The ground moves', 'A long shudder runs through the water and the stones of the sill.'],
  gate: ['The Long Gate', 'At dawn the sill shifts and the gate rises a few metres.'],
  gateIn: ['Beneath the gate', 'You pass beneath the gate. Fallen stone closes the way into the harbour basin; through the gap the city lies below you in the dark.'],
  end: ['What became of the Tavari', 'The last page is in your journal, under Lost people. Keep the light.'],
};
// Every number of the story's rules in one place.
export const P7 = {
  sillBare: -0.95,       // m: the tide height below which the sill at the Tide Stair is dry (only near a spring low water)
  dawn: 5.5,             // hour: the gate rises at the first dawn after the fire (state.isNight: before 05:30 or after 20:00)
  nightFrom: 20,         // the fire is lit after dark (the cays light only burns at night or in fog)
  reward: 1200,          // coins once, at the end (docs/PROGRESSION.md: the hour 40 to 50 story beat; tune here)
};
const hourOf = (T) => ((T % 24) + 24) % 24;
export const isNightAt = (T) => { const h = hourOf(T); return h < P7.dawn || h >= P7.nightFrom; };
/** The sill at the Tide Stair lies bare at game hour T (a spring low water). */
export const sillBare = (T) => tideHeight(T) < P7.sillBare;
/** Why the fire cannot be lit, or '' when it can. c: { flask, lit (the cays light relit), T (game hours), atSill, done } */
export function fireBlocker(c) {
  if (c.done) return 'The fire has already been lit here.';
  if (!c.flask) return 'You have nothing to carry oil in. The keeper kept a stoppered flask.';
  if (!c.lit) return 'The Lantern Cays light is dark. The fire has to line up with it.';
  if (!isNightAt(c.T)) return 'The Lantern Cays light only shows after dark.';
  if (!sillBare(c.T)) return 'The sill is under water. It lies bare only at the low water of a spring tide.';
  return '';
}
/** The next hour from T (searching `days` ahead, in 10-minute steps) when the sill is bare after dark, or null. */
export function nextFireWindow(T, days = 40) {
  for (let t = T; t < T + days * 24; t += 1 / 6) if (isNightAt(t) && sillBare(t)) return t;
  return null;
}
/** The first dawn after game hour T. */
export function dawnAfter(T) { const d0 = Math.floor(T / 24) * 24 + P7.dawn; return d0 > T ? d0 : d0 + 24; }
/** Hours, as text, from T to the window W ("in about 3 hours", "on day 5 at about 02:10"). */
export function windowText(W) {
  if (W == null) return 'No dry sill after dark in the coming weeks.';
  const day = Math.floor(W / 24) + 1, h = hourOf(W), hh = Math.floor(h), mm = Math.floor((h - hh) * 6) * 10;
  return `Day ${day}, about ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------------------------------------------------------------
// Drawings: small ink sketches on a canvas, one per fragment (cached as data URLs).
// ---------------------------------------------------------------------------------------------------------------------
const INK = '#4d3a26', RED = '#9b3b26', OCHRE = '#b98a3a', W = 300, H = 150;
const DRAW = {
  tally(g) {
    g.strokeRect(40, 12, 220, 126);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 9 + r * 2; k++) { const x = 52 + k * 11, y = 26 + r * 26; line(g, x, y, x + (k % 5 === 4 ? -36 : 0), y + 16); }
    boat(g, 200, 120, 26);
  },
  mosaic(g) {
    for (let i = 0; i < 20; i++) for (let j = 0; j < 10; j++) {
      const x = 50 + i * 10, y = 25 + j * 10, sea = j > 5, fish = sea && (i * 7 + j * 3) % 5 === 0, star = !sea && (i * 13 + j * 5) % 11 === 0;
      g.fillStyle = star ? '#e8d9a0' : fish ? '#c9b25a' : sea ? (j % 2 ? '#4e7c8a' : '#5f8f99') : '#2f3f5a';
      g.fillRect(x, y, 9, 9);
    }
    g.fillStyle = '#b7703f'; g.beginPath(); g.moveTo(80, 82); g.lineTo(140, 82); g.lineTo(130, 92); g.lineTo(88, 92); g.closePath(); g.fill();
    g.fillStyle = '#e8d9a0'; g.fillRect(84, 84, 3, 3);
    g.strokeRect(50, 25, 200, 100);
  },
  toy(g) {
    g.lineWidth = 3; boat(g, 150, 95, 70); g.lineWidth = 2;
    g.font = 'italic 15px Georgia, serif'; g.fillStyle = INK; g.fillText('Little Tide', 112, 120);
  },
  well(g) {
    g.beginPath(); g.ellipse(150, 70, 70, 26, 0, 0, 6.28); g.stroke(); g.beginPath(); g.ellipse(150, 70, 50, 17, 0, 0, 6.28); g.stroke();
    line(g, 80, 70, 80, 120); line(g, 220, 70, 220, 120); g.beginPath(); g.ellipse(150, 120, 70, 26, 0, 0, 3.14); g.stroke();
    wave(g, 112, 72, 76, 3);
  },
  lighthouse(g) {
    g.beginPath(); g.moveTo(130, 135); g.lineTo(140, 45); g.lineTo(160, 45); g.lineTo(170, 135); g.closePath(); g.stroke();
    g.fillStyle = OCHRE; g.beginPath(); g.moveTo(150, 20); g.quadraticCurveTo(162, 34, 150, 44); g.quadraticCurveTo(138, 34, 150, 20); g.fill();
    for (const [x, y] of [[60, 30], [90, 18], [220, 26], [250, 50], [200, 12]]) star(g, x, y, 5);
    wave(g, 20, 135, 260, 4);
  },
  wave(g) {
    g.strokeRect(10, 20, 280, 110);
    for (let k = 0; k < 3; k++) { const x = 25 + k * 28; g.strokeRect(x, 95, 20, 30); tri(g, x - 3, 95, x + 23, 95, x + 10, 82); }
    for (let k = 0; k < 3; k++) person(g, 120 + k * 16, 112 - k * 8, RED);
    g.fillStyle = INK; g.beginPath(); g.moveTo(180, 128); g.quadraticCurveTo(190, 30, 250, 40); g.quadraticCurveTo(225, 60, 240, 80); g.quadraticCurveTo(250, 110, 285, 128); g.closePath(); g.fill();
  },
  stele(g) {
    g.strokeRect(115, 10, 70, 130);
    for (let r = 0; r < 9; r++) { line(g, 125, 22 + r * 13, 160, 22 + r * 13); if (r < 8) star(g, 172, 22 + r * 13, 3.5); }
  },
  head(g) {
    g.beginPath(); g.moveTo(120, 135); g.lineTo(118, 70); g.quadraticCurveTo(120, 25, 160, 22); g.quadraticCurveTo(195, 25, 196, 62);
    g.lineTo(204, 82); g.lineTo(194, 86); g.lineTo(196, 100); g.lineTo(188, 104); g.lineTo(190, 135); g.stroke();
    line(g, 165, 58, 185, 58); line(g, 140, 42, 186, 42); g.font = '10px Georgia, serif'; g.fillStyle = INK; g.fillText('I AM AMA', 140, 38);
    wave(g, 20, 130, 80, 3);
  },
  bowl(g) {
    g.beginPath(); g.ellipse(150, 70, 90, 22, 0, 0, 6.28); g.stroke(); g.beginPath(); g.moveTo(60, 70); g.quadraticCurveTo(70, 130, 150, 130); g.quadraticCurveTo(230, 130, 240, 70); g.stroke();
    for (let k = 0; k < 9; k++) hook(g, 90 + k * 14, 62 + (k % 3) * 4);
  },
  steps(g) {
    for (let k = 0; k < 7; k++) { line(g, 40 + k * 30, 30 + k * 15, 70 + k * 30, 30 + k * 15); line(g, 70 + k * 30, 30 + k * 15, 70 + k * 30, 45 + k * 15); }
    g.strokeStyle = RED; for (let k = 0; k < 6; k++) line(g, 20, 130 - k * (6 + k * 3.2), 70, 130 - k * (6 + k * 3.2)); g.strokeStyle = INK;
    wave(g, 120, 62, 170, 3);
  },
  saltpan(g) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) g.strokeRect(30 + i * 62, 30 + j * 48, 54, 40);
    g.fillStyle = '#e9e2cf'; for (let i = 0; i < 4; i++) g.fillRect(36 + i * 62, 36, 42, 28);
    basket(g, 150, 135);
  },
  laststep(g) {
    g.beginPath(); g.moveTo(30, 60); g.lineTo(150, 60); g.lineTo(150, 90); g.lineTo(270, 90); g.stroke();
    for (let k = 0; k < 9; k++) line(g, 40 + k * 12, 64, 46 + k * 12, 84);
    wave(g, 150, 98, 120, 4); wave(g, 30, 115, 240, 4);
  },
  disc1(g) { disc(g, 1); }, disc2(g) { disc(g, 2); }, disc3(g) { disc(g, 3); },
  oar(g) {
    g.strokeRect(50, 80, 200, 30); line(g, 70, 60, 230, 92); g.beginPath(); g.ellipse(232, 92, 18, 9, 0.2, 0, 6.28); g.stroke();
    g.strokeStyle = OCHRE; g.lineWidth = 4; line(g, 120, 72, 140, 76); g.lineWidth = 2; g.strokeStyle = INK;
  },
  painting(g) {
    g.strokeStyle = RED; g.beginPath(); g.moveTo(20, 60); g.lineTo(60, 75); g.lineTo(95, 55); g.lineTo(130, 80); g.stroke(); g.strokeStyle = INK;
    for (let k = 0; k < 4; k++) person(g, 40 + k * 18, 52 - k * 3, RED);
    g.fillStyle = INK; g.beginPath(); g.moveTo(140, 130); g.quadraticCurveTo(160, 60, 200, 70); g.quadraticCurveTo(190, 100, 215, 130); g.closePath(); g.fill();
    for (let k = 0; k < 4; k++) boat(g, 220 + (k % 2) * 34, 60 + k * 18, 22);
  },
  lament(g) {
    g.fillStyle = '#c0703c'; hand(g, 90, 80); boat(g, 200, 95, 40); star(g, 200, 40, 7);
  },
  farewell(g) {
    star(g, 250, 30, 10); line(g, 30, 120, 245, 36);
    for (let k = 0; k < 5; k++) boat(g, 60 + k * 36, 118 - k * 15, 18);
    knot(g, 60, 45);
  },
  lasttally(g) {
    g.strokeRect(40, 12, 220, 126);
    for (let k = 0; k < 31; k++) { const x = 52 + (k % 16) * 12, y = 26 + Math.floor(k / 16) * 30; line(g, x, y, x, y + 20); }
    g.font = '13px Georgia, serif'; g.fillStyle = INK; g.fillText('212', 220, 70);
    wave(g, 52, 110, 196, 3); star(g, 240, 120, 6);
  },
  // Phase 7
  chartsteps(g) {   // a coast cut in stone, two lines of it, and steps going down into the water
    g.beginPath(); g.moveTo(20, 50); g.bezierCurveTo(90, 30, 150, 70, 280, 40); g.stroke();
    g.save(); g.setLineDash([5, 4]); g.beginPath(); g.moveTo(20, 80); g.bezierCurveTo(90, 62, 150, 100, 280, 74); g.stroke(); g.restore();
    for (let k = 0; k < 6; k++) { line(g, 120 + k * 9, 58 + k * 7, 129 + k * 9, 58 + k * 7); line(g, 129 + k * 9, 58 + k * 7, 129 + k * 9, 65 + k * 7); }
    wave(g, 20, 120, 260, 4); g.beginPath(); g.rect(210, 44, 10, 8); g.stroke();
  },
  chartboats(g) {
    g.beginPath(); g.moveTo(20, 40); g.bezierCurveTo(80, 30, 120, 60, 170, 50); g.stroke();
    for (let k = 0; k < 4; k++) boat(g, 190 + (k % 2) * 40, 70 + Math.floor(k / 2) * 34, 16);
    g.lineWidth = 4; line(g, 175, 118, 285, 118); g.lineWidth = 2;
    for (let k = 0; k < 5; k++) g.strokeRect(186 + k * 18, 24, 12, 10);
  },
  chartknot(g) {
    star(g, 60, 30, 8); line(g, 60, 30, 230, 34); g.beginPath(); g.arc(240, 34, 7, 0, 6.28); g.stroke();
    g.lineWidth = 3; line(g, 60, 30, 130, 112); g.lineWidth = 2; knot(g, 150, 118);
    g.save(); g.setLineDash([2, 5]); line(g, 20, 136, 280, 136); g.restore();
  },
  tornpage(g) {
    g.beginPath(); g.moveTo(70, 14); g.lineTo(230, 14); g.lineTo(230, 120); g.lineTo(205, 138); g.lineTo(70, 138); g.closePath(); g.stroke();
    for (let k = 0; k < 8; k++) line(g, 84, 32 + k * 12, 84 + 120 - (k % 3) * 18, 32 + k * 12);
    g.lineWidth = 3; line(g, 240, 30, 268, 120); g.lineWidth = 2; tri(g, 266, 114, 272, 128, 262, 124);
  },
  sounder(g) {   // a sounding trace: a flat shelf, then nothing under it
    g.strokeRect(20, 14, 260, 122);
    g.beginPath(); g.moveTo(24, 118); g.lineTo(90, 116); g.lineTo(100, 52); g.lineTo(190, 52); g.lineTo(200, 118); g.lineTo(276, 120); g.stroke();
    g.font = '12px Georgia, serif'; g.fillStyle = INK; g.fillText('40', 136, 46); g.fillText('200', 238, 112);
  },
  logleaf(g) { g.strokeRect(80, 12, 140, 126); for (let k = 0; k < 9; k++) line(g, 92, 28 + k * 12, 92 + 110 - (k % 4) * 15, 28 + k * 12); boat(g, 248, 70, 22); },
  logleaf2(g) { g.strokeRect(80, 12, 140, 126); line(g, 150, 12, 150, 138); for (let k = 0; k < 8; k++) line(g, 92, 30 + k * 12, 140, 30 + k * 12); wave(g, 230, 60, 60, 2); wave(g, 230, 80, 60, 3); },
  bellnote(g) {
    g.beginPath(); g.moveTo(130, 30); g.quadraticCurveTo(112, 40, 108, 100); g.lineTo(192, 100); g.quadraticCurveTo(188, 40, 170, 30); g.closePath(); g.stroke();
    line(g, 150, 18, 150, 30); g.beginPath(); g.arc(150, 104, 6, 0, 6.28); g.stroke(); g.strokeRect(205, 40, 50, 64); for (let k = 0; k < 4; k++) line(g, 212, 54 + k * 12, 248, 54 + k * 12);
  },
  flask(g) {
    g.beginPath(); g.ellipse(150, 92, 34, 40, 0, 0, 6.28); g.stroke(); g.strokeRect(141, 34, 18, 18); g.fillRect(143, 26, 14, 8);
    g.beginPath(); g.moveTo(118, 70); g.quadraticCurveTo(150, -10, 182, 70); g.stroke();
    g.beginPath(); g.moveTo(40, 130); g.quadraticCurveTo(60, 70, 80, 130); g.closePath(); g.stroke(); line(g, 60, 62, 60, 50);
  },
  notch(g) {
    g.strokeRect(30, 60, 240, 36); g.beginPath(); g.moveTo(140, 60); g.lineTo(150, 74); g.lineTo(160, 60); g.stroke();
    g.fillStyle = OCHRE; g.beginPath(); g.moveTo(150, 22); g.quadraticCurveTo(162, 38, 150, 50); g.quadraticCurveTo(138, 38, 150, 22); g.fill();
    wave(g, 20, 112, 260, 5);
  },
  cup(g) {
    g.beginPath(); g.moveTo(110, 60); g.quadraticCurveTo(115, 118, 150, 118); g.quadraticCurveTo(185, 118, 190, 60); g.closePath(); g.stroke();
    g.beginPath(); g.ellipse(150, 60, 40, 9, 0, 0, 6.28); g.stroke();
    g.fillStyle = OCHRE; g.beginPath(); g.moveTo(150, 22); g.quadraticCurveTo(160, 38, 150, 50); g.quadraticCurveTo(140, 38, 150, 22); g.fill();
    star(g, 250, 30, 6); star(g, 270, 50, 4);
  },
  tablet(g) {
    g.strokeRect(50, 12, 200, 126);
    for (let k = 0; k < 6; k++) line(g, 64, 30 + k * 14, 64 + 120 - (k % 3) * 20, 30 + k * 14);
    knot(g, 210, 105); for (let k = 0; k < 4; k++) boat(g, 80 + k * 30, 122, 10);
  },
};
function line(g, a, b, c, d) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
function tri(g, a, b, c, d, e, f) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.lineTo(e, f); g.closePath(); g.stroke(); }
function wave(g, x, y, w, n) { g.beginPath(); for (let i = 0; i <= 40; i++) { const u = i / 40; g.lineTo(x + u * w, y + Math.sin(u * Math.PI * 2 * n) * 4); } g.stroke(); }
function star(g, x, y, r) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 - Math.PI / 2, rr = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.stroke(); }
function boat(g, x, y, s) {
  g.beginPath(); g.moveTo(x - s, y - s * 0.25); g.quadraticCurveTo(x, y + s * 0.3, x + s, y - s * 0.3); g.lineTo(x + s * 0.75, y - s * 0.05); g.quadraticCurveTo(x, y + s * 0.12, x - s * 0.8, y - s * 0.05); g.closePath(); g.stroke();
  g.beginPath(); g.arc(x + s * 0.72, y - s * 0.15, 1.6, 0, 6.28); g.stroke();
  line(g, x, y - s * 0.05, x, y - s * 0.9); tri(g, x + 1, y - s * 0.85, x + 1, y - s * 0.2, x + s * 0.5, y - s * 0.25);
}
function person(g, x, y, c) { g.save(); g.strokeStyle = c; g.beginPath(); g.arc(x, y - 12, 3, 0, 6.28); g.stroke(); line(g, x, y - 9, x, y); line(g, x, y, x - 4, y + 7); line(g, x, y, x + 4, y + 7); line(g, x - 5, y - 6, x + 5, y - 6); g.restore(); }
function hook(g, x, y) { g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x, y + 4); g.arc(x + 3, y + 4, 3, Math.PI, 0, true); g.stroke(); }
function basket(g, x, y) { g.beginPath(); g.moveTo(x - 16, y - 14); g.lineTo(x - 12, y); g.lineTo(x + 12, y); g.lineTo(x + 16, y - 14); g.closePath(); g.stroke(); for (let k = -1; k <= 1; k++) line(g, x + k * 7, y - 14, x + k * 5, y); }
function hand(g, x, y) {
  g.beginPath(); g.ellipse(x, y + 14, 18, 22, 0, 0, 6.28); g.fill();
  for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x - 13 + k * 9, y - 16 + Math.abs(k - 1.5) * 4, 4, 14, 0, 0, 6.28); g.fill(); }
  g.beginPath(); g.ellipse(x + 22, y + 10, 4.5, 12, -0.8, 0, 6.28); g.fill();
}
function knot(g, x, y) {
  g.beginPath(); for (let i = 0; i <= 80; i++) { const a = i / 80 * Math.PI * 2; g.lineTo(x + Math.sin(2 * a) * 22, y + Math.sin(3 * a) * 18); } g.stroke();
}
function disc(g, part) {
  const cx = 150, cy = 75, R = 62;
  g.save(); g.globalAlpha = 0.25; g.beginPath(); g.arc(cx, cy, R, 0, 6.28); g.stroke(); g.restore();
  const seg = [[-2.6, -0.5], [-0.5, 1.4], [1.4, 3.7]][part - 1];
  g.fillStyle = 'rgba(185,138,58,0.25)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, seg[0], seg[1]); g.closePath(); g.fill(); g.stroke();
  if (part === 1) for (let k = 0; k < 8; k++) { const a = seg[0] + (k + 0.5) / 8 * (seg[1] - seg[0]); star(g, cx + Math.cos(a) * (R - 9), cy + Math.sin(a) * (R - 9), 3.5); }
  if (part === 2) for (let k = 0; k < 3; k++) { g.beginPath(); for (let i = 0; i <= 20; i++) { const a = seg[0] + 0.15 + i / 20 * (seg[1] - seg[0] - 0.3), r = 18 + k * 13 + Math.sin(i * 1.3) * 2; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } if (k === 1) { g.lineWidth = 3.5; } g.stroke(); g.lineWidth = 2; }
  if (part === 3) { g.beginPath(); g.arc(cx, cy, 5, 0, 6.28); g.stroke(); g.lineWidth = 3; line(g, cx, cy, cx + Math.cos(2.0) * R, cy + Math.sin(2.0) * R); g.lineWidth = 2; star(g, cx + Math.cos(2.0) * (R + 10), cy + Math.sin(2.0) * (R + 10), 7); }
}
const drawCache = new Map();
/** A fragment's drawing as a data URL ('' when there is no DOM, e.g. in node). */
export function drawingURL(key) {
  if (drawCache.has(key)) return drawCache.get(key);
  let url = '';
  if (typeof document !== 'undefined' && DRAW[key]) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
    try { DRAW[key](g); url = cv.toDataURL('image/png'); } catch (e) { console.error(`Story: drawing ${key} failed:`, e); }
  }
  drawCache.set(key, url);
  return url;
}

// ---------------------------------------------------------------------------------------------------------------------
// The story state
// ---------------------------------------------------------------------------------------------------------------------
export function createStory({ state, menu = null }) {
  const fmap = () => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; return state.g.found; };
  const isRead = (id) => !!fmap()['ru:' + id];
  const fns = [];
  const emit = () => { for (const f of fns) { try { f(); } catch (e) { console.error(e); } } };
  const count = () => [FRAGMENTS.filter((f) => isRead(f.id)).length, FRAGMENTS.length];
  const siteCount = (site) => { const fs = FRAGMENTS.filter((f) => f.site === site); return [fs.filter((f) => isRead(f.id)).length, fs.length]; };
  const discWhole = () => DISC.every(isRead);
  const epilogue = () => isRead('f19') && isRead('f20') && count()[0] >= EPILOGUE_NEEDS;
  const ui = typeof document !== 'undefined' ? makeCard(menu) : null;

  function rumours() {
    const out = new Set();
    for (const f of FRAGMENTS) if (isRead(f.id)) for (const s of f.hints) out.add(s);
    if (discWhole()) out.add('landing');
    return out;
  }
  // ---- Phase 7: the found story and its ending
  const T7 = () => {
    let d = state.g.tavaren; if (!d || typeof d !== 'object' || Array.isArray(d)) d = state.g.tavaren = {};
    for (const k of ['flask', 'fire', 'gate', 'gateSeen', 'basin', 'end']) if (!Number.isFinite(d[k])) d[k] = 0;
    if (!d.heard || typeof d.heard !== 'object' || Array.isArray(d.heard)) d.heard = {};
    return d;
  };
  const isRead7 = (id) => !!fmap()['t7:' + id];
  const count7 = () => [P7_FINDS.filter((f) => isRead7(f.id)).length, P7_FINDS.length];
  const groupKnown = (g) => P7_FINDS.some((f) => f.group === g && isRead7(f.id)) || (g === 'gate' && T7().gate > 0);
  const ending = () => isRead7('c13') && T7().gate > 0;
  /** May this piece be found now? (the world shows it only then) */
  function available7(id) {
    const F = P7_BY_ID[id]; if (!F) return false;
    if (F.needs === 'chart') return groupKnown('chart');
    if (F.needs === 'gate') return T7().gate > 0;
    return true;
  }
  function save7() { state.emit && state.emit('change'); state.save && state.save(); }
  function read7(id) {
    const F = P7_BY_ID[id]; if (!F || !available7(id)) return null;
    const first = !isRead7(id), endBefore = ending(), chartBefore = groupKnown('chart');
    if (first) { fmap()['t7:' + id] = state.g.day || 1; save7(); }
    const [n, total] = count7();
    if (ui) ui.show(F, [n, total], P7_GROUPS[F.group].name);
    const res = { first, n, total, chart: first && !chartBefore && F.group === 'chart', ending: first && !endBefore && ending() };
    if (res.ending && !T7().end) { T7().end = state.g.day || 1; if (state.addMoney) state.addMoney(P7.reward); save7(); }
    if (first) emit();
    return res;
  }
  const p7 = {
    FINDS: P7_FINDS, GROUPS: P7_GROUPS, RUMOURS: P7_RUMOURS, TOASTS: P7_TOASTS, P7,
    read: read7, isRead: isRead7, available: available7, count: count7, groupKnown, data: () => T7(),
    find: (id) => P7_BY_ID[id] || null,
    open(id) { const F = P7_BY_ID[id]; if (F && ui) ui.show(F, count7(), P7_GROUPS[F.group].name); },
    get hasFlask() { return T7().flask > 0; },
    takeFlask() { const d = T7(); if (d.flask) return false; d.flask = state.g.day || 1; save7(); emit(); return true; },
    fireBlocker: (c) => fireBlocker({ flask: T7().flask > 0, done: T7().fire > 0, ...c }),
    /** Light the fire at game hour T (the caller checked fireBlocker). */
    lightFire(T) { const d = T7(); if (d.fire) return false; d.fire = T; save7(); emit(); return true; },
    /** Set light to the oil now. The sill is judged by the sea that is there (a co-op guest stands at the host's: tides.js seaHours); the hour written
     *  down is the player's own calendar, like everything a save keeps. Returns why not, or '' when it burns. */
    strike(lit) { const why = p7.fireBlocker({ T: seaHoursNow(), lit }); if (!why) p7.lightFire(gameHoursNow()); return why; },
    get fireAt() { return T7().fire || 0; },
    get gateOpen() { return T7().gate > 0; },
    /** Once a frame or so: the gate rises at the first dawn after the fire. Returns 'gate' on that call. */
    tick(T) { const d = T7(); if (d.fire && !d.gate && T >= dawnAfter(d.fire)) { d.gate = T; save7(); emit(); return 'gate'; } return null; },
    /** The diver passed beneath the open gate (once). */
    enterGate() { const d = T7(); if (!d.gate || d.basin) return false; d.basin = state.g.day || 1; save7(); return true; },
    get ending() { return ending(); },
    /** Hints on the map: group ids pointed to by what has been read (approximate circles until found). */
    rumours() { const out = new Set(); for (const f of P7_FINDS) if (isRead7(f.id) && f.hints) for (const g of f.hints) out.add(g); if (fmap()['note-6']) out.add('wren'); return out; },
    hear(id) { const R = P7_RUMOURS.find((r) => r.id === id), d = T7(); if (!R || d.heard[id]) return null; d.heard[id] = state.g.day || 1; save7(); emit(); return R; },
    heard: (id) => !!T7().heard[id],
    nextWindow: (T) => nextFireWindow(T),
  };

  function read(id) {
    const F = BY_ID[id]; if (!F) return null;
    const first = !isRead(id), discBefore = discWhole(), epiBefore = epilogue();
    if (first) { fmap()['ru:' + id] = state.g.day || 1; state.emit && state.emit('change'); state.save && state.save(); }
    const [n, total] = count();
    open(id);
    const res = { first, n, total, reveal: first && !discBefore && discWhole(), epilogue: first && !epiBefore && epilogue() };
    if (first) emit();
    return res;
  }
  function open(id) { const F = BY_ID[id]; if (F && ui) ui.show(F, count()); }
  function journalHTML() {
    const [n, total] = count();
    let h = `<div class="ru-j"><p class="ru-j-intro">${n === 0
      ? 'Divers tell of stone streets under the sea. Find the carvings the old people left and read them with E; each one you read is kept here.'
      : `You have read ${n} of ${total} things the Tavari left behind. They fit together in any order.`}</p>`;
    const rum = rumours();
    for (const sid of SITE_ORDER) {
      const S = SITES[sid], fs = FRAGMENTS.filter((f) => f.site === sid), got = fs.filter((f) => isRead(f.id));
      const known = got.length > 0 || isFoundSite(sid);
      h += `<section class="ru-j-site"><h3>${known ? esc(S.name) : rum.has(sid) ? 'A place you have heard of' : 'An unknown place'}<small>${got.length} of ${fs.length}</small></h3>`;
      if (!known) h += `<p class="ru-j-where">${rum.has(sid) ? esc(S.rumour) : 'Nothing read so far points here.'}</p>`;
      else h += `<p class="ru-j-where">${esc(S.where[0].toUpperCase() + S.where.slice(1))}.</p>`;
      h += '<div class="ru-j-frags">';
      for (const f of fs) {
        const F = BY_ID[f.id];
        if (isRead(f.id)) h += `<article class="ru-j-frag"><img alt="" src="${drawingURL(f.draw)}"><div><b>${F.n}. ${esc(f.title)}</b><i>${esc(f.what)}</i><p>${esc(f.text)}</p></div></article>`;
        else h += `<article class="ru-j-frag unk"><div><b>${F.n}. Not yet found</b></div></article>`;
      }
      h += '</div></section>';
    }
    h += journal7();
    if (ending()) h += `<section class="ru-j-epi"><h3>${esc(ENDING.title)}</h3>${ENDING.text.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`;
    else if (epilogue()) h += `<section class="ru-j-epi"><h3>${esc(EPILOGUE.title)}</h3>${EPILOGUE.text.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`;
    else h += `<p class="ru-j-intro">${discWhole() ? 'The star disc is whole. Its line runs east, past the Lantern Cays.' : 'The story is not whole yet.'}</p>`;
    return h + '</div>';
  }
  // Phase 7 sections: shown once anything of them is known; a group stays unnamed until something in it is read.
  function journal7() {
    const [n] = count7(), rum = p7.rumours(), d = T7();
    if (!n && !rum.size && !d.flask) return '';
    let h = `<p class="ru-j-intro">Beyond the stones: ${n} of ${P7_FINDS.length} other things found that belong to the same story.</p>`;
    for (const gid of P7_ORDER) {
      const G = P7_GROUPS[gid], fs = P7_FINDS.filter((f) => f.group === gid), got = fs.filter((f) => isRead7(f.id)), known = groupKnown(gid);
      if (!known && !rum.has(gid)) continue;
      h += `<section class="ru-j-site"><h3>${known ? esc(G.name) : 'A place you have heard of'}<small>${got.length} of ${fs.length}</small></h3>`;
      h += `<p class="ru-j-where">${esc(known ? G.where[0].toUpperCase() + G.where.slice(1) + '.' : G.rumour)}</p><div class="ru-j-frags">`;
      for (const f of fs) {
        const F = P7_BY_ID[f.id];
        if (isRead7(f.id)) h += `<article class="ru-j-frag"><img alt="" src="${drawingURL(f.draw)}"><div><b>${esc(f.title)}</b><i>${esc(f.what)}</i><p>${esc(f.text)}</p></div></article>`;
        else h += `<article class="ru-j-frag unk"><div><b>Not yet found</b></div></article>`;
      }
      h += '</div></section>';
    }
    if (d.flask) h += `<p class="ru-j-where">You carry Ada's stoppered flask, filled with lamp oil.${isRead7('c11') && !d.fire ? ` The tide tables give the next spring low water after dark as ${esc(windowText(nextWindowOwn()))}.` : ''}</p>`;
    if (d.fire && !d.gate) h += '<p class="ru-j-where">The fire burned on the Tide Stair, in line with the Lantern Cays light.</p>';
    const heard = P7_RUMOURS.filter((r) => d.heard[r.id]);
    if (heard.length) h += `<section class="ru-j-site"><h3>Things you have heard<small>${heard.length} of ${P7_RUMOURS.length}</small></h3>${heard.map((r) => `<p class="ru-j-where">${esc(r.who)}: “${esc(r.text)}”</p>`).join('')}</section>`;
    return h;
  }
  const gameHoursNow = () => ((state.g.day || 1) - 1) * 24 + (state.hour ? state.hour() : 12);
  const seaHoursNow = () => (state.hour ? seaHours(state) : gameHoursNow());
  /** The next dry sill after dark in the sea that is there, told on the player's own calendar. */
  const nextWindowOwn = () => { const T = seaHoursNow(), w = nextFireWindow(T); return w == null ? null : w - (T - gameHoursNow()); };
  const isFoundSite = (sid) => !!fmap()['ru-site:' + sid];
  if (state.on) state.on('load', () => emit());
  return {
    p7,
    FRAGMENTS, SITES, read, open, isRead, count, siteCount, rumours, journalHTML, isFoundSite,
    close() { if (ui) ui.hide(); },
    get cardOpen() { return !!(ui && ui.isOpen); },
    get discWhole() { return discWhole(); },
    get epilogue() { return epilogue(); },
    fragment: (id) => BY_ID[id] || null,
    onChange(fn) { fns.push(fn); return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); }; },
    /** Journal page hook: { id, label, count() -> [n, total], html() }. */
    journalPage: { id: 'lost', label: 'Lost people', count: () => count(), html: () => journalHTML() },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The page: a plain card with the drawing, the text and the place it came from
// ---------------------------------------------------------------------------------------------------------------------
function makeCard(menu) {
  const css = document.createElement('style');
  css.textContent = `
.ru-card { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 48px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
  overflow: auto; background: #efe4c8; color: #3a2e1e; border-radius: 8px; padding: 18px 20px 14px; font: 15.5px/1.55 Georgia, "Times New Roman", serif;
  box-shadow: 0 10px 34px rgba(0,0,0,.45); z-index: 23; display: none; }
.ru-card h3 { margin: 0; font: 600 16px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #5d4322; }
.ru-card .ru-what { margin: 2px 0 10px; font: italic 13px Georgia, serif; color: #7a6a52; }
.ru-card img { display: block; width: 100%; max-width: 300px; margin: 0 auto 10px; aspect-ratio: 2 / 1; }
.ru-card p { margin: 0 0 10px; }
.ru-card small { display: block; font: 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a6a52; }
.ru-j { font-size: .97em; line-height: 1.5; }   /* the journal page's type scale (journal.js --u), so it grows on a big screen */
.ru-j-intro { margin: .2em 0 1em; color: #cfe3ef; }
.ru-j-site { margin: 0 0 1.2em; }
.ru-j-site h3 { margin: 0 0 .2em; font-size: 1.05em; color: #ffd27a; display: flex; justify-content: space-between; gap: 1em; }
.ru-j-site h3 small { color: #a9cbe0; font-weight: 400; font-variant-numeric: tabular-nums; }
.ru-j-where { margin: 0 0 .5em; color: #a9cbe0; font-size: .92em; }
.ru-j-frags { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 21em), 1fr)); gap: .6em; }
.ru-j-frag { display: flex; gap: .7em; background: #efe4c8; color: #3a2e1e; border-radius: 6px; padding: .6em .7em; font: .96em/1.45 Georgia, serif; }
.ru-j-frag img { width: 7em; height: 3.5em; flex: none; }
.ru-j-frag b { display: block; font: 600 .96em system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #5d4322; }
.ru-j-frag i { display: block; color: #7a6a52; font-size: .92em; margin-bottom: .25em; }
.ru-j-frag p { margin: 0; }
.ru-j-frag.unk { background: rgba(239,228,200,0.12); color: #a9cbe0; }
.ru-j-frag.unk b { color: #a9cbe0; font-weight: 400; }
.ru-j-epi { background: #efe4c8; color: #3a2e1e; border-radius: 8px; padding: .8em 1em; font: 1.03em/1.55 Georgia, serif; }
.ru-j-epi h3 { margin: 0 0 .4em; font: 600 1.03em system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #5d4322; }`;
  document.head.appendChild(css);
  const card = document.createElement('div'); card.className = 'ru-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'false');
  document.body.appendChild(card);
  let open = false, suspended = false;
  // While the page is up the pause menu stands aside (menu.suspend, as the journal does), so Esc puts the page away.
  const hide = () => { card.style.display = 'none'; open = false; if (menu && suspended) { menu.suspend = false; suspended = false; } };
  card.addEventListener('pointerdown', (e) => { e.stopPropagation(); hide(); });
  window.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.code === 'Escape' || e.code === 'Enter') { hide(); e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  return {
    show(F, [n, total], group = null) {
      const S = F.site ? SITES[F.site] : null;
      card.innerHTML = `<h3>${esc(F.title)}</h3><div class="ru-what">${esc(F.what)}${S ? ', ' + esc(S.short) : ''}</div><img alt="" src="${drawingURL(F.draw)}"><p>${esc(F.text)}</p>`
        + (group ? `<small>${esc(group)} · ${n} of ${total} found. Click, or press Esc or E, to put it away. The journal keeps a copy under Lost people.</small>`
          : `<small>Fragment ${F.n} of ${total} · you have read ${n}. Click, or press Esc or E, to put it away. The journal keeps a copy under Lost people.</small>`);
      card.style.display = 'block'; open = true;
      if (menu && !menu.suspend && !menu.isOpen) { menu.suspend = true; suspended = true; }
    },
    hide,
    get isOpen() { return open; },
  };
}
