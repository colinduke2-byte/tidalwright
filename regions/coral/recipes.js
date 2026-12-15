// Tidewright: the far coral chain's recipes (Phase 12; docs/PHASE12.md section 4, task 2.5). Data only; no home-bound import.
//
// Five dishes made from far coral fish (species/farcoral.js) and the village's goods (coconut, taro, pandanus, with lime from home).
//   DISHES   the recipe records, in the shape of cooking.js RECIPES plus region: 'coral'. cooking.js reads them (REGION_RECIPES,
//            RECIPES_ALL, RECIPE_BY), so the home list RECIPES, the Gullhaven teaching list and every home test stay as they were,
//            and a dish learnt here can be cooked, kept and sold anywhere. `teach` is [who, tier] as at home (the tier is unused
//            here: nobody asks for a reputation); who is the teacher in words.
//   RECIPES  the package's `recipes`: [{ id, teach: person id }], each id a dish above, each person a villager in people.js
//            (task 2.3 gives each of these people the matching `teach` field). A villager teaches by cooking.js api.teach(personId),
//            which the village's talk calls; the dish is free, a gift to a guest.
// The pantry goods themselves (taro, pandanus) and their prices are in cooking.js PANTRY and COOK.pantry (at 'coral': the
// Brightwater stall of task 2.4 sells them; neither home market does).
// Text follows docs/WRITING.md: plain sentences, no contractions, no exclamation marks.

/** The five teachers' ids, for people.js (2.3) to carry. Task 2.3 mapped them to Brightwater's people (people.js teach). */
export const TEACHERS = {
  nauren: 'Nauren, the cook',
  kesol: 'Kesol, the taro grower',
  halisen: 'Old Halisen, keeper of the meeting house',
  paivan: 'Paivan, the fish drier',
  okelan: 'Okelan, a fisher',
};

export const DISHES = [
  { id: 'snappercoconut', region: 'coral', name: 'Bluestripe snapper in coconut milk', fish: ['bluestripesnapper'], extras: { coconut: 1, lime: 1 },
    where: 'grill', buff: 'breath', str: 'small', min: 9, teach: [TEACHERS.nauren, 0],
    desc: 'Split a green coconut and pour the milk over the fish as it cooks. Add the lime when you take it off.' },
  { id: 'triggerpandanus', region: 'coral', name: 'Triggerfish baked in pandanus', fish: ['redtoothtrigger'], extras: { pandanus: 1, lime: 1 },
    where: 'campfire', buff: 'warmth', str: 'small', min: 10, teach: [TEACHERS.halisen, 0],
    desc: 'Wrap the fish in a long pandanus leaf and lay it on the coals. The leaf gives the fish a sweet smell.' },
  { id: 'trevallytaro', region: 'coral', name: 'Trevally with taro and coconut', fish: ['bigeyetrevally'], extras: { taro: 1, coconut: 1 },
    where: 'stove', buff: 'healing', str: 'medium', min: 17, teach: [TEACHERS.kesol, 1],
    desc: 'Boil the taro until it is soft and mash it with grated coconut. Lay the trevally steaks on top for the last few minutes.' },
  { id: 'smokedtitan', region: 'coral', name: 'Smoked titan triggerfish with taro', fish: ['titantrigger'], pres: 'smoke', extras: { taro: 1, pandanus: 1 },
    where: 'campfire', buff: 'luck', str: 'medium', min: 16, teach: [TEACHERS.paivan, 1],
    desc: 'Flake the smoked fish into hot taro and pandanus. It is a dish for a long evening on the beach.' },
  { id: 'dogtoothcream', region: 'coral', name: 'Dogtooth tuna in coconut cream', fish: ['dogtoothtuna'], extras: { coconut: 1, pandanus: 1 },
    where: 'stove', buff: 'luck', str: 'large', min: 30, teach: [TEACHERS.okelan, 2],
    desc: 'Simmer thick pieces of tuna in the cream with a strip of pandanus leaf. Take the leaf out before you serve it.' },
];

export const RECIPES = DISHES.map((d) => ({ id: d.id, teach: Object.keys(TEACHERS).find((k) => TEACHERS[k] === d.teach[0]) }));
