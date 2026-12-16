// Tidewright: Ravenhithe's people (Phase 13; docs/PHASE13.md section 7, task 2.4). Data only; no home-bound import, no three.js.
// town.js reads it: where each person is at each hour (their day), what they say as you pass (barks) and when you talk to them
// (talk). Text follows docs/WRITING.md: plain, warm, a little dry, British English, no exclamation marks, one real piece of help
// per person (the cold, the ice, the Sill, the fjord boat, where the animals are). Names are the town's own: short northern first
// names with hard consonants, so they sound like neither Gullhaven's Cornish names nor the Tavari's open ones; first name and work,
// never a surname, "Old" for the aged. The text is held for Colin's reading before it merges (task 2.4's report).
//
// Shape (the same as regions/coral/people.js, so town.js runs the days as village.js does):
//   PEOPLE  [{ id, name, role, sex: 'f' | 'm', age: 'young' | 'adult' | 'old', home: house id (town.js HOUSES),
//             look: character.js options (palette colours, hair, hat, top, legs, feet, ...) plus folk-acts.js build, height, pieces,
//             day: [{ from, at, doing }]   from: the hour this part of the day starts (0..24, sorted); at: a place id of town.js
//                                          PLACES, or 'home' (the door of their own house); doing: a folk-acts.js act ('mend',
//                                          'coil', 'saw', 'haul', 'gut', 'knead', 'watch', 'carry', 'hammer'), 'listen' (with the
//                                          others round the hall fire), null (stand about) or 'inside' (indoors: asleep, hidden at
//                                          the door). A part lasts until the next one's `from` and wraps past midnight.
//             barks: { situation: [line, ...] }   bark-rules.js situations (dawn, midday, dusk, night, rain, storm, breeze, calm, any)
//             talk: [line, ...]             what they say when you talk to them, in turn (the first is their real piece of help)
//             teach?: the recipe id this person teaches (task 2.5: regions/north/recipes.js names the same person) }]
//   KEEPER      the fish quay stall keeper's person id (task 2.5's stall, trade.js `stall.keeper`)
//   BOATWRIGHT  the boat shed's keeper (task 2.5's region yard)
//   TEACHERS    { [recipe id]: person id }: who teaches which recipe. The recipe ids are proposals for task 2.5 (fish soup, stockfish,
//               smoked herring, the hot drink that empties the cold meter, and buttered halibut); 2.5 may rename them, keeping the people.
export const KEEPER = 'brenna';
export const BOATWRIGHT = 'haskel';

const day = (...parts) => parts.map(([from, at, doing = null]) => ({ from, at, doing }));
// northern colours: fair and weathered skin, wool and oilskin, undyed greys and browns with a red or blue here and there
const skin = { a: ['#f1cfb4', '#d9a98a'], b: ['#e8bf9f', '#cc9a78'], c: ['#f4d9c4', '#ddb196'], d: ['#dcae8c', '#bf8b68'], e: ['#efc6a6', '#d39f7d'] };
const pal = (s, hair, shirt, legs, accent = '#a8402e', more = {}) => ({ skin: skin[s][0], skinShade: skin[s][1], hair, shirt, stripe: '#e8e2d4', trim: '#e8e2d4', shorts: legs, shortsTrim: legs,
  accent, belt: '#3a2c22', boot: '#2b2a28', hat: '#6b3a2e', hatLight: '#844a3c', hatEdge: '#4a2a22', ...more });

export const PEOPLE = [
  { id: 'brenna', name: 'Brenna', role: 'Fish quay stall keeper', sex: 'f', age: 'adult', home: 'h2',
    look: { palette: pal('a', '#7a4a2c', '#3f5a6e', '#3a3a3c', '#a8402e'), hair: 'plait', hat: 'watch', top: 'jersey', sleeve: 'long', legs: 'trousers', feet: 'boot', build: 'sturdy', height: 1.0, pieces: ['apron'] },
    day: day([5.5, 'home'], [6.5, 'stall', 'mend'], [12, 'smokehouse'], [13, 'stall', 'mend'], [18.5, 'hall', 'listen'], [21.5, 'home', 'inside']),
    barks: {
      dawn: ['Cod, herring, halibut. Whatever the boats bring, I weigh it first.'],
      midday: ['Wool and tar go fastest when the wind turns north.'],
      dusk: ['The scales go in at dusk. Salt air eats the brass.'],
      storm: ['Nobody sells fish in this. Go and sit by the hall fire.'],
      any: ['Fresh fish today, stockfish every day.', 'If you dive here, buy the suit first. The water is colder than you think.'],
    },
    talk: [
      'I buy cod, halibut and herring, and pearl shell if you have sailed that far south. I sell stockfish, wool, tar and the drysuit.',
      'Without a drysuit you have a few minutes in this water. With one you can stay down for most of a morning.',
      'My grandmother kept this stall. She weighed fish with a stone she called honest.',
    ] },
  { id: 'haskel', name: 'Old Haskel', role: 'Boatwright', sex: 'm', age: 'old', home: 'h5',
    look: { palette: pal('b', '#d6d2cc', '#5a4a3a', '#3b3a38', '#c9b48a'), hair: 'crop', hat: 'cap', top: 'smock', legs: 'trousers', feet: 'boot', face: { beard: 'full' }, build: 'average', height: 0.97, pieces: ['apron'] },
    day: day([6, 'shed', 'saw'], [13, 'slip', 'watch'], [15, 'shed', 'saw'], [18, 'hall', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['Pine for the planks, oak for the keel. Both are dear up here.'],
      dusk: ['One more strake and she will have her shape.'],
      storm: ['Wind like this finds every badly set rivet.'],
      any: ['A square sail likes the wind behind her. Ask her to point and she sulks.', 'Clinker planks give a little. That is why she is kind in a short sea.'],
    },
    talk: [
      'The fjord boat is a double-ender, clinker built. Off the wind she flies. To windward she will not point much higher than sixty-five degrees.',
      'When the wind heads you in the fjord, take the oars. She rows better than she beats.',
      'I have built thirty of her kind. The sea has kept two. I think about those two.',
    ] },
  { id: 'tove', name: 'Tove', role: 'Smokehouse keeper', sex: 'f', age: 'adult', home: 'h3', teach: 'smokedherring',
    look: { palette: pal('c', '#c9a46a', '#6e5a48', '#4a4038', '#e0c48a'), hair: 'headscarf', hat: false, top: 'smock', legs: 'trousers', feet: 'boot', build: 'average', height: 1.0, pieces: ['apron'] },
    day: day([5, 'smokehouse', 'gut'], [11, 'racks', 'carry'], [13, 'smokehouse', 'gut'], [18.5, 'hall', 'listen'], [21.5, 'home', 'inside']),
    barks: {
      dawn: ['The fire went in at four. Juniper first, then alder.'],
      midday: ['Smell that. That is herring, and it is nearly ready.'],
      rain: ['Rain or not, the smokehouse stays warm.'],
      any: ['Stand by the smokehouse door if you are cold. Everybody does.', 'Too hot and the fish cooks. Too cool and it spoils. So I watch it.'],
    },
    talk: [
      'Herring want a cool smoke for a day and a night. I will show you how, and you can do it in any galley.',
      'Stand by the smokehouse door when you come out of the water. It warms you nearly as fast as the hall fire.',
      'People say I smell of smoke. The gulls follow me anyway.',
    ] },
  { id: 'eskil', name: 'Eskil', role: 'Fish splitter', sex: 'm', age: 'adult', home: 'h1', teach: 'stockfish',
    look: { palette: pal('d', '#8a5a34', '#7a3a2c', '#3a3e44', '#e8e2d4'), hair: 'tousle', hat: false, top: 'jersey', sleeve: 'long', legs: 'trousers', feet: 'boot', face: { beard: 'stubble' }, build: 'broad', height: 1.04, pieces: [] },
    day: day([5, 'racks', 'gut'], [12, 'quay', 'haul'], [15, 'racks', 'carry'], [18.5, 'hall', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['Cold and dry. That is the weather for the racks.'],
      breeze: ['A steady wind off the walls. The cod will dry well this week.'],
      rain: ['Rain does them no harm. Wet and warm does.'],
      any: ['Split, pair, hang. Three months on the racks and it keeps for years.', 'Mind your head under the racks.'],
    },
    talk: [
      'Stockfish is cod dried on the racks in the wind, with no salt at all. It keeps for years. I will show you.',
      'Soak it a day before you cook it, or you will break a tooth.',
      'My father counted the racks every evening. I count them twice, because he never let me forget a mistake.',
    ] },
  { id: 'margit', name: 'Old Margit', role: 'Keeper of the hall', sex: 'f', age: 'old', home: 'h10', teach: 'crowberrydrink',
    look: { palette: pal('e', '#e4e0da', '#4a5a4a', '#3a3a3c', '#a8402e'), hair: 'bun', hat: false, top: 'smock', legs: 'slops', feet: 'boot', build: 'slight', height: 0.94, pieces: ['shawl', 'cane'] },
    day: day([6, 'hall', 'carry'], [9, 'yard', 'watch'], [11, 'hall', 'knead'], [16, 'yard', 'watch'], [18, 'hall', 'listen'], [21.5, 'home', 'inside']),
    barks: {
      dawn: ['The hall fire never goes out. I see to that.'],
      dusk: ['They will all come in soon, cold and loud.'],
      night: ['Mind the ice on the step.'],
      any: ['Come in and stand by the fire. Nobody pays for warmth here.', 'Boots off the bench, please.'],
    },
    talk: [
      'Come out of the water and stand by the hall fire. The cold leaves you faster here than anywhere else in town.',
      'Crowberries, a spoon of honey and hot water. One cup and your hands work again. I will show you how.',
      'This hall is older than the quay. Its beams came over the sea in a boat like the ones Old Haskel builds.',
    ] },
  { id: 'ragna', name: 'Ragna', role: 'Cook', sex: 'f', age: 'adult', home: 'h4', teach: 'fishsoup',
    look: { palette: pal('a', '#b0562e', '#8a6a3a', '#3a3a3c', '#e8e2d4'), hair: 'bun', hat: false, top: 'jersey', sleeve: 'elbow', legs: 'slops', feet: 'boot', apron: '#d8d0c0', build: 'stout', height: 0.98, pieces: ['apron'] },
    day: day([5.5, 'hall', 'knead'], [9.5, 'quay', 'carry'], [11.5, 'hall', 'knead'], [14.5, 'stall'], [16, 'hall', 'knead'], [18.5, 'hall', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['The pot goes on before the boats go out.'],
      midday: ['Soup at noon for anyone who has been on the water.'],
      storm: ['On a day like this the whole town eats in the hall.'],
      any: ['Cod heads make the best soup. People throw them away.', 'Milk, potatoes, fish. Nothing more is needed.'],
    },
    talk: [
      'Fish soup is cod, potato and milk with a little dill. It warms you from the inside. I will teach you.',
      'Bring me cod heads, not fillets. The head has the flavour.',
      'Eskil says his stockfish is the pride of the town. Then why does he eat my soup every day?',
    ] },
  { id: 'jorund', name: 'Jorund', role: 'Line fisher', sex: 'm', age: 'adult', home: 'h1', teach: 'butteredhalibut',
    look: { palette: pal('b', '#3a2a22', '#c8a84a', '#2e3a46', '#3f5a6e'), hair: 'crop', hat: 'souwester', top: 'oilskin', legs: 'trousers', feet: 'boot', face: { beard: 'full' }, build: 'broad', height: 1.03, pieces: [] },
    day: day([3.5, 'quayEnd', 'haul'], [10, 'racks', 'gut'], [13, 'nets', 'mend'], [17.5, 'hall', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['The cod come up the slope of the Sill at first light. So do I.'],
      midday: ['Nothing bites at noon but the wind.'],
      calm: ['Flat water. You can hear the whales blow out past the Skerries.'],
      any: ['Fish the slope of the Sill, not the top of it.', 'Halibut lie flat on the bottom and bite like a door slamming.'],
    },
    talk: [
      'Cod feed on the slope of the Sill, between twenty and forty metres. Drop your line where the bottom falls away.',
      'Out on the Herring Grounds the humpbacks feed in the mornings. Where they are, the herring are.',
      'I hooked a halibut bigger than my boat once. It let go. I think it was being kind.',
    ] },
  { id: 'solveig', name: 'Solveig', role: 'Net fisher', sex: 'f', age: 'adult', home: 'h6',
    look: { palette: pal('c', '#d8b878', '#c8a84a', '#2e3a46', '#a8402e'), hair: 'pony', hat: 'watch', top: 'oilskin', legs: 'trousers', feet: 'boot', build: 'average', height: 1.02, pieces: [] },
    day: day([4, 'quayEnd', 'haul'], [9, 'nets', 'mend'], [15.5, 'quay', 'haul'], [18.5, 'hall', 'listen'], [22, 'home', 'inside']),
    barks: {
      dawn: ['The herring nets come in heavy or not at all.'],
      breeze: ['Wind against the ebb in the mouth. Short steep waves, so mind the Sill.'],
      storm: ['At night the gusts come straight down the walls. They will lay a boat flat.'],
      any: ['Keep clear of the net floats off the quay.', 'Orcas came up the fjord last week. The seals went very quiet.'],
    },
    talk: [
      'At night the wind falls off the walls in hard gusts. Reef down before dark if you are inside the fjord.',
      'When the ebb runs out over the Sill against the wind, the mouth gets short and steep. Wait for the slack.',
      'I have never seen the Ice Wall calve. My brother has seen it three times and talks of nothing else.',
    ] },
  { id: 'arne', name: 'Arne', role: 'Net mender', sex: 'm', age: 'adult', home: 'h12',
    look: { palette: pal('d', '#6a4a30', '#5a6a5a', '#3a3a3c', '#e8e2d4'), hair: 'tousle', hat: 'cap', top: 'jersey', sleeve: 'long', legs: 'trousers', feet: 'boot', face: { beard: 'stubble' }, build: 'sturdy', height: 0.99, pieces: [] },
    day: day([6, 'nets', 'mend'], [11, 'quay', 'coil'], [14, 'nets', 'mend'], [18, 'hall', 'listen'], [21.5, 'home', 'inside']),
    barks: {
      midday: ['Herring nets are fine mesh. My eyes are not.'],
      rain: ['Wet twine knots tighter. Small mercies.'],
      any: ['Every hole in this net is a fish that went home.', 'Seals on the low rocks at the Skerries again. They know the tide better than I do.'],
    },
    talk: [
      'Puffins nest on Puffin Stack out past the Skerries. Come in close and quiet in a small boat and they will stay.',
      'Harbour seals haul out on the low rocks at low water. They watch you as hard as you watch them.',
      'I was a fisher until the cold got into my knees. Now I mend what other people tear.',
    ] },
  { id: 'ulva', name: 'Ulva', role: 'Tar boiler', sex: 'f', age: 'adult', home: 'h9',
    look: { palette: pal('e', '#2a221e', '#3a3632', '#2e2c2a', '#c96f4a'), hair: 'long', hat: 'cap', top: 'smock', legs: 'trousers', feet: 'boot', build: 'sturdy', height: 1.01, pieces: ['apron'] },
    day: day([6.5, 'tar', 'carry'], [11, 'shed', 'hammer'], [13, 'tar', 'carry'], [16, 'slip'], [18.5, 'hall', 'listen'], [22, 'home', 'inside']),
    barks: {
      dawn: ['The tar pot takes an hour to come up. Stand upwind.'],
      midday: ['Pine tar on every plank, every year. Or the boat goes soft.'],
      calm: ['No wind today. The whole town will smell of tar.'],
      any: ['Keep your sleeves clear of the pot.', 'Old Haskel buys more tar than I can boil.'],
    },
    talk: [
      'Tar every plank of your boat once a year, inside and out. Pine tar keeps the rot and the worm away.',
      'Brenna sells my tar at the stall, by the barrel.',
      'I came up the coast for one summer. That was eleven winters ago.',
    ] },
  { id: 'hild', name: 'Hild', role: 'Spinner', sex: 'f', age: 'young', home: 'h7',
    look: { palette: pal('a', '#e0c890', '#8e3b2a', '#3a3a3c', '#e8e2d4'), hair: 'plait', hat: false, top: 'jersey', sleeve: 'long', legs: 'slops', feet: 'boot', build: 'slight', height: 0.98, pieces: [] },
    day: day([7, 'yard', 'mend'], [15.5, 'stall', 'carry'], [16.5, 'yard', 'mend'], [18.5, 'hall', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['Fleece from the outer farms came in yesterday. All of it wet.'],
      rain: ['Wool keeps you warm when it is wet. That is why we wear it.'],
      dusk: ['One more row and then the light is gone.'],
      any: ['Oiled wool keeps the spray out. Mostly.', 'Every family has its own pattern. Mine has a raven on the shoulder.'],
    },
    talk: [
      'Wear wool under the drysuit. The suit keeps the water out and the wool keeps the warmth in.',
      'Brenna sells my wool at the stall. It is spun here, from sheep on the outer farms.',
      'I knitted my first jersey at eight. It had three sleeves. My mother wore it anyway.',
    ] },
  { id: 'sten', name: 'Old Sten', role: 'Pilot', sex: 'm', age: 'old', home: 'h8',
    look: { palette: pal('b', '#cfcac2', '#2e3a46', '#2e3a46', '#c9b48a'), hair: 'crop', hat: 'watch', top: 'coat', legs: 'trousers', feet: 'boot', face: { beard: 'full' }, build: 'average', height: 0.99, pieces: ['pipe'] },
    day: day([5, 'lookout', 'watch'], [11.5, 'quay', 'watch'], [14.5, 'lookout', 'watch'], [18, 'hall', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['Bergs in the fjord this morning. They drift out on the ebb.'],
      night: ['Clear and cold. You may see the lights tonight.'],
      calm: ['Cold and still. There will be sea smoke on the water by morning.'],
      storm: ['A gale coming in past the Skerries. Nobody goes out today.'],
      any: ['The Sill is shallow in the middle. A steamer came to grief there.', 'Keep a lookout forward in the fjord. Ice does not show on a chart.'],
    },
    talk: [
      'Icebergs calve off the Ice Wall and drift out on the ebb. Give them room: most of a berg is under the water.',
      'Below the Ice Wall the inner fjord is packed with ice. Most days there is a lead of open water up the middle. Go slowly in it.',
      'I have piloted ships through that mouth for forty years. The Sill has never once moved. I still watch it.',
    ] },
  { id: 'kettil', name: 'Kettil', role: 'Boatwright\'s apprentice', sex: 'm', age: 'young', home: 'h5',
    look: { palette: pal('c', '#b0562e', '#3f5a6e', '#3a3a3c', '#e8e2d4'), hair: 'tousle', hat: false, top: 'jersey', sleeve: 'long', legs: 'trousers', feet: 'boot', build: 'slight', height: 0.99, pieces: [] },
    day: day([6.5, 'shed', 'hammer'], [10, 'slip', 'haul'], [11.5, 'hall'], [13, 'shed', 'hammer'], [16, 'quay'], [18.5, 'hall', 'listen'], [22, 'home', 'inside']),
    barks: {
      dawn: ['Old Haskel is at it already. I think he sleeps in the shed.'],
      dusk: ['I fitted three strakes today. He took two of them off.'],
      any: ['One day I will build my own boat and sail her south.', 'Every rivet gets clenched over a rove. Hundreds of them.'],
    },
    talk: [
      'The fjord boat carries four and rows well. Old Haskel sells them from the shed when one is finished.',
      'When she is new, keep her wet. Clinker planks open up if they dry in the sun.',
      'I am allowed to fit the strakes now. Only the low ones, where nobody looks.',
    ] },
  { id: 'liv', name: 'Liv', role: 'Suit maker', sex: 'f', age: 'adult', home: 'h11',
    look: { palette: pal('d', '#4a3426', '#6e5a48', '#3a3a3c', '#d8b878'), hair: 'bob', hat: false, top: 'jacket', legs: 'trousers', feet: 'boot', build: 'average', height: 1.0, pieces: ['specs'] },
    day: day([7, 'yard', 'mend'], [10, 'stall'], [11.5, 'yard', 'mend'], [17, 'stall'], [18.5, 'hall', 'listen'], [21.5, 'home', 'inside']),
    barks: {
      dawn: ['Every seam gets three coats of oil. I count them.'],
      rain: ['Rain is a good test. Nothing should come through.'],
      any: ['A drysuit is only as good as its cuffs. Keep them tight.', 'Divers who come back cold come and complain to me. Most of them were not wearing one.'],
    },
    talk: [
      'The drysuit is oiled canvas with tight cuffs. In this water it is the difference between a few minutes and most of a morning.',
      'Brenna sells my suits at the stall. One size, made generous.',
      'My first suit leaked at the neck. I wore it anyway, and I learnt to sew better very quickly.',
    ] },
];

/** Who teaches which recipe (task 2.5 reads it): the people's own `teach`, as a map. */
export const TEACHERS = Object.fromEntries(PEOPLE.filter((P) => P.teach).map((P) => [P.teach, P.id]));
