// Tidewright: Brightwater's people (Phase 12; docs/PHASE12.md section 4, task 2.3). Data only; no home-bound import, no three.js.
// village.js reads it: where each person is at each hour (their day), what they say as you pass (barks) and when you talk to
// them (talk). Text follows docs/WRITING.md: plain, warm, a little dry, British English, no exclamation marks, one real piece of
// help per person. Names are the village's own: two or three syllables, most ending in a consonant, so they never sound like the
// Tavari's open names (Ama, Nimi, Teru); first name and work, never a surname, "Old" for the aged.
//
// Shape:
//   PEOPLE  [{ id, name, role, sex: 'f' | 'm', age: 'young' | 'adult' | 'old', home: house id (village.js HOUSES),
//             look: character.js options (palette colours, hair, top, legs, feet, ...) plus folk-acts.js build, height, pieces,
//             day: [{ from, at, doing }]   from: the hour this part of the day starts (0..24, sorted); at: a place id of
//                                          village.js PLACES, or 'home' (the door of their own house); doing: what they do once
//                                          there, a folk-acts.js act ('mend', 'coil', 'saw', 'hoe', 'haul', 'gut', 'knead',
//                                          'watch', 'carry', 'hammer'), 'listen' (with the others at the meeting house), null
//                                          (stand about) or 'inside' (indoors: asleep, hidden at the door). A part lasts until
//                                          the next one's `from` and wraps past midnight.
//             barks: { situation: [line, ...] }   bark-rules.js situations (dawn, midday, dusk, night, rain, storm, breeze, calm,
//                                          any): said as you walk past, one line per person per 90 s
//             talk: [line, ...]             what they say when you talk to them, in turn (the first is their real piece of help)
//             teach?: the recipe id this person teaches (task 2.5, regions/coral/recipes.js RECIPES names the same person);
//                     talking to them calls cooking.js api.teach(person id), which gives the dish free once }]
//   KEEPER  the stall keeper's person id. Task 2.4's stall (trade.js `stall.keeper`) reads it.
export const KEEPER = 'akesin';

const day = (...parts) => parts.map(([from, at, doing = null]) => ({ from, at, doing }));
// warm island colours: skin, a dark head of hair, sun-faded cloth
const skin = { a: ['#a8693f', '#8c5432'], b: ['#8f5634', '#744226'], c: ['#b97a50', '#9c6040'], d: ['#7a4528', '#61351c'], e: ['#c48a5c', '#a66d44'] };
const pal = (s, hair, shirt, shorts, accent = '#f2c14e', more = {}) => ({ skin: skin[s][0], skinShade: skin[s][1], hair, shirt, stripe: '#f6efe0', trim: '#f6efe0', shorts, shortsTrim: shorts, accent, ...more });

export const PEOPLE = [
  { id: 'akesin', name: 'Akesin', role: 'Stall keeper', sex: 'f', age: 'adult', home: 'h8',
    look: { palette: pal('a', '#1a1412', '#e0704a', '#2f6f8f', '#f6d36a'), hair: 'bun', hat: false, top: 'camp', sleeve: 'short', legs: 'slops', feet: 'bare', sash: '#f6d36a', build: 'average', height: 1.0, pieces: [] },
    day: day([5.5, 'home'], [6.5, 'stall', 'mend'], [18.5, 'green', 'listen'], [21.5, 'home', 'inside']),
    barks: {
      dawn: ['The mats go out before the sun is on them.', 'Early. Good. The best shell goes first.'],
      midday: ['Sit in the shade a moment. The stall will still be here.'],
      dusk: ['I count the shell twice at dusk. Once for me, once for the tide.'],
      rain: ['Rain on pandanus is no harm. Rain on salt is.'],
      any: ['Salt, rope, iron, dried fish. That is what we are short of.', 'A mat from here will outlast your sail.'],
    },
    talk: [
      'I buy salt, rope, iron and dried fish. I sell coconut, taro, pandanus mats and pearl shell.',
      'Prices here move like the tide. Bring what we are short of and you will see it.',
      'Iron comes once a season, if the trader comes at all. So I ask everyone who sails in.',
    ] },
  { id: 'boruan', name: 'Old Boruan', role: 'Canoe builder', sex: 'm', age: 'old', home: 'h5',
    look: { palette: pal('b', '#d8d2c8', '#e9e2d0', '#5a4a3a', '#c96f4a'), hair: 'crop', hat: false, top: 'vest', sleeve: 'none', legs: 'shorts', feet: 'bare', face: { beard: 'stubble' }, build: 'average', height: 0.96, pieces: ['apron'] },
    day: day([5.5, 'home'], [6, 'shed', 'saw'], [15.5, 'slip', 'watch'], [17.5, 'green', 'listen'], [20.5, 'home', 'inside']),
    barks: {
      dawn: ['Breadfruit wood cuts best wet. So I start before breakfast.'],
      dusk: ['She was a tree last year. Next year she will be fishing.'],
      storm: ['Pull them above the line of weed. Higher than that.'],
      any: ['A canoe is mostly patience and lashing.', 'The float goes to windward on the beat. Always the same side.'],
    },
    talk: [
      'An outrigger floats in a hand of water. Inside the reef she is quick. Outside in a head sea she is wet and slow.',
      'The float always rides to port on her. You tack her like any boat. Do not try to sail her backwards.',
      'I learnt from my aunt. She would not let me touch an adze for a whole year.',
    ] },
  { id: 'fetuen', name: 'Fetuen', role: 'Net mender', sex: 'f', age: 'adult', home: 'h3',
    look: { palette: pal('c', '#241a14', '#3f9a8c', '#e9e2d0', '#f08a5a'), hair: 'plait', hat: false, top: 'jersey', sleeve: 'elbow', legs: 'slops', feet: 'bare', build: 'sturdy', height: 0.98, pieces: [] },
    day: day([5.5, 'home'], [6, 'nets', 'mend'], [10, 'racks', 'gut'], [12.5, 'nets', 'mend'], [17, 'beach'], [18.5, 'green', 'listen'], [21.5, 'home', 'inside']),
    barks: {
      midday: ['Coral cuts a net faster than any fish.'],
      calm: ['On a still day you can hear the parrotfish crunching on the flat.'],
      breeze: ['Wind on the flat. The fish go deep and so do I.'],
      any: ['Knot, pull, knot, pull. The net does not care who is tired.', 'Mind the floats. They roll.'],
    },
    talk: [
      'At high water the big parrotfish come over the reef flat to graze. Swim out on the rising tide and keep low.',
      'A torn net is a story. A mended one is a meal.',
      'My mother mended the same net for twenty years. Very little of the first one was left.',
    ] },
  { id: 'okelan', name: 'Okelan', role: 'Fisher', sex: 'm', age: 'adult', home: 'h1', teach: 'dogtoothcream',
    look: { palette: pal('d', '#141012', '#2e6fa8', '#e3a23c', '#e8553d'), hair: 'shaved', hat: false, top: 'vest', sleeve: 'none', legs: 'shorts', feet: 'bare', build: 'broad', height: 1.04, pieces: [] },
    day: day([3.5, 'jettyEnd', 'haul'], [11, 'racks', 'gut'], [14, 'jetty', 'watch'], [18.5, 'green', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['Out before the sun or not at all.'],
      midday: ['Nothing bites at noon. Except the flies.'],
      rain: ['Rain flattens the water. The fish do not mind it.'],
      any: ['Watch the birds over the Gate. Where they dive, something big is pushing bait.', 'The jetty end is the only place with depth.'],
    },
    talk: [
      'The trevally come up through the Gate on the flood. Fish the edge of the pass, not the middle.',
      'Outside the Long Reef the water goes blue and very deep. Dogtooth tuna, if you have the line for it.',
      'I lost a good lure to something in the Gate last week. I have not stopped thinking about it.',
    ] },
  { id: 'halisen', name: 'Old Halisen', role: 'Keeper of the meeting house', sex: 'f', age: 'old', home: 'h6', teach: 'triggerpandanus',
    look: { palette: pal('e', '#e9e4dc', '#7a55b0', '#3b3f52', '#f2d9ff'), hair: 'bun', hat: false, top: 'smock', legs: 'slops', feet: 'bare', build: 'slight', height: 0.94, pieces: ['shawl', 'cane'] },
    day: day([6, 'meeting', 'mend'], [9, 'green', 'watch'], [11, 'meeting', 'mend'], [16, 'green', 'watch'], [18, 'meeting', 'listen'], [20.5, 'home', 'inside']),
    barks: {
      dawn: ['The mats are swept before anyone sits. That is the whole rule.'],
      dusk: ['They will all be here soon, talking at once.'],
      night: ['Go carefully on the path. The crabs come out.'],
      any: ['Sit if you like. The meeting house is for everyone who keeps their feet off the mats.'],
    },
    talk: [
      'In the pass there is a rock where the mantas wait to be cleaned. Keep still beside it and they come close.',
      'This house was rebuilt after the big storm. The posts are the old ones. We would not throw those away.',
      'I have swept this floor every morning for longer than Okelan has been alive.',
    ] },
  { id: 'ilomet', name: 'Ilomet', role: 'Palm climber', sex: 'm', age: 'young', home: 'h3',
    look: { palette: pal('a', '#1c1613', '#f2b93b', '#1f7a78', '#2c4f73'), hair: 'curls', hat: false, top: 'vest', sleeve: 'none', legs: 'shorts', feet: 'bare', build: 'slight', height: 1.02, pieces: [] },
    day: day([5.5, 'home'], [6, 'palms', 'carry'], [10, 'stall', 'carry'], [11.5, 'palms', 'carry'], [14, 'beach'], [16, 'lookout', 'watch'], [18.5, 'green', 'listen'], [22, 'home', 'inside']),
    barks: {
      midday: ['Too hot to climb. That is my excuse and I am keeping it.'],
      breeze: ['Wind in the crowns. The nuts come down by themselves today.'],
      any: ['Stand clear of the palms. Nuts fall without warning.', 'One more tree, then I rest.'],
    },
    talk: [
      'Never stand under a palm when the wind gets up. A falling nut can knock a grown man down.',
      'The big crabs climb the palms at night. Their claws can open a coconut, so keep your fingers away.',
      'Akesin pays me in taro. Okelan pays me in fish. Nobody pays me in rest.',
    ] },
  { id: 'nauren', name: 'Nauren', role: 'Cook', sex: 'f', age: 'adult', home: 'h4', teach: 'snappercoconut',
    look: { palette: pal('b', '#2a1a12', '#f0705a', '#2c4f73', '#ffe9d6'), hair: 'headscarf', hat: false, top: 'camp', sleeve: 'short', legs: 'slops', feet: 'bare', apron: '#e9e2d0', build: 'stout', height: 0.97, pieces: ['apron'] },
    day: day([5, 'oven', 'knead'], [9, 'taro', 'hoe'], [10.5, 'oven', 'knead'], [14, 'stall'], [15, 'oven', 'knead'], [18.5, 'green', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['The stones need two hours to heat. So I am up before you.'],
      midday: ['Smell that. Fish in leaves, under the stones since breakfast.'],
      dusk: ['Last of the oven goes to whoever helped. Did you help?'],
      any: ['Coconut cream makes anything better. Nearly anything.'],
    },
    talk: [
      'Wrap the fish in leaves, bury it with hot stones and leave it. The oven does the work while you fish.',
      'Taro takes a year in the pit. You cannot hurry it, so we never run short of patience.',
      'Paivan says his dried fish keeps a month. I say it keeps until I find it.',
    ] },
  { id: 'kesol', name: 'Kesol', role: 'Taro grower', sex: 'm', age: 'adult', home: 'h4', teach: 'trevallytaro',
    look: { palette: pal('c', '#1a1412', '#5a7a3a', '#6a4a3a', '#f2c14e'), hair: 'crop', hat: false, top: 'camp', sleeve: 'short', legs: 'shorts', feet: 'bare', build: 'sturdy', height: 1.0, pieces: [] },
    day: day([5.5, 'home'], [6, 'taro', 'hoe'], [11, 'oven'], [12.5, 'taro', 'hoe'], [16.5, 'beach'], [18.5, 'green', 'listen'], [21, 'home', 'inside']),
    barks: {
      dawn: ['The pit is wettest at dawn. So are my feet.'],
      rain: ['Good. That is the water I did not have to carry.'],
      any: ['Taro wants fresh water and we have very little of it.', 'Mind the edge of the pit. It is deeper than it looks.'],
    },
    talk: [
      'Shearwater Isle has a spring of fresh water. Fill your casks there. Ours is for the taro.',
      'We dig the pits down to where the fresh water floats on the salt. Too deep and the plants die.',
      'My father grew taro here. I grow taro here. My daughter says she will be a fisher.',
    ] },
  { id: 'lomeret', name: 'Lomeret', role: 'Rope maker', sex: 'f', age: 'young', home: 'h2',
    look: { palette: pal('e', '#2a1a12', '#e9e2d0', '#a0452a', '#27b3a6'), hair: 'long', hat: false, top: 'jersey', sleeve: 'short', legs: 'shorts', feet: 'bare', build: 'slight', height: 1.01, pieces: [] },
    day: day([6, 'nets', 'coil'], [10, 'shed', 'coil'], [13, 'nets', 'coil'], [16.5, 'jetty'], [18.5, 'green', 'listen'], [22, 'home', 'inside']),
    barks: {
      midday: ['Husk, soak, beat, roll. My arms know it by now.'],
      calm: ['No wind, no dust in the fibre. A good day for it.'],
      any: ['Sennit is for lashing. For a halyard I would want your rope.', 'Old Boruan uses more cord than I can make.'],
    },
    talk: [
      'Coconut fibre holds a canoe together, but it is no good for a halyard. That is why Akesin buys rope.',
      'Every lashing on Old Boruan\'s canoes is my cord. He still checks every one.',
      'One day I will sail to where the trader comes from. Then I will come back.',
    ] },
  { id: 'paivan', name: 'Paivan', role: 'Fish drier', sex: 'm', age: 'adult', home: 'h1', teach: 'smokedtitan',
    look: { palette: pal('d', '#141012', '#c96f4a', '#2e3a4a', '#f6efe0'), hair: 'tousle', hat: false, top: 'vest', sleeve: 'none', legs: 'shorts', feet: 'bare', face: { beard: 'full' }, build: 'stout', height: 0.99, pieces: ['apron'] },
    day: day([5.5, 'racks', 'gut'], [12, 'oven'], [14, 'racks', 'gut'], [16, 'jetty', 'haul'], [18.5, 'green', 'listen'], [21, 'home', 'inside']),
    barks: {
      midday: ['Sun and salt. That is the whole recipe.'],
      rain: ['Rain. Everything off the racks and under the roof.'],
      any: ['Keep the gulls off and the fish keeps a month.', 'Split, salt, hang. Turn twice a day.'],
    },
    talk: [
      'Dried fish is what we eat when the weather keeps the canoes in. We never seem to have enough of it.',
      'Salt is the hard part. The trader brings it, when the trader comes.',
      'Nauren says I smell of fish. I say she smells of smoke. We are both right.',
    ] },
  { id: 'sinaret', name: 'Sinaret', role: 'Lookout', sex: 'f', age: 'adult', home: 'h7',
    look: { palette: pal('a', '#1c1613', '#2e6fa8', '#efe3c2', '#f2c14e'), hair: 'pony', hat: false, top: 'camp', sleeve: 'elbow', legs: 'slops', feet: 'bare', build: 'average', height: 1.03, pieces: [] },
    day: day([4.5, 'lookout', 'watch'], [13, 'beach'], [15.5, 'jetty', 'watch'], [18.5, 'green', 'listen'], [21.5, 'home', 'inside']),
    barks: {
      dawn: ['Nothing on the horizon. That is how I like it.'],
      midday: ['The Gate is busy in the afternoons. Big shadows come up it.'],
      storm: ['Squall on the Long Reef. It will be here before you finish talking.'],
      any: ['I count the canoes out and I count them in.', 'Sail coming. Oh, it is you.'],
    },
    talk: [
      'In the afternoons the whale sharks feed off the Gate. Look for a big slow shadow just under the surface.',
      'Squalls come in over the Long Reef, upwind of us. When the water there goes dark, you have a few minutes.',
      'I saw your sail an hour before you reached the Gate. I always see them first.',
    ] },
  { id: 'tuvan', name: 'Tuvan', role: 'Canoe builder\'s apprentice', sex: 'm', age: 'young', home: 'h5',
    look: { palette: pal('c', '#1a1412', '#ffc233', '#2c4f73', '#e8553d'), hair: 'tousle', hat: false, top: 'jersey', sleeve: 'short', legs: 'shorts', feet: 'bare', build: 'slight', height: 0.98, pieces: [] },
    day: day([5.5, 'home'], [6.5, 'shed', 'hammer'], [10, 'slip', 'haul'], [11.5, 'oven'], [13, 'shed', 'hammer'], [16, 'jetty'], [18.5, 'green', 'listen'], [22, 'home', 'inside']),
    barks: {
      dawn: ['Old Boruan is already at it. He never sleeps, I think.'],
      dusk: ['I made this lashing myself. Do not tell him it slipped.'],
      any: ['The lagoon is deep in the middle and shallow at the edges. Mind the coral heads.', 'One day I will build my own.'],
    },
    talk: [
      'The lagoon is deep in the middle, but coral heads come up almost to the surface. Steer round the pale water.',
      'Old Boruan says a canoe tells you if she is wrong. Mine tells me every day.',
      'I am allowed the adze now. Only for the small cuts.',
    ] },
];
