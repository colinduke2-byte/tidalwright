// Tidewright: the cold north's recipes (Phase 13; docs/PHASE13.md section 7, task 2.5). Data only; no home-bound import.
//
// Five dishes of Ravenhithe: fish soup, stockfish, smoked herring, a hot drink that empties the cold meter, and buttered halibut.
//   DISHES   the recipe records, in the shape of cooking.js RECIPES plus region: 'north' (and, for the drink, `drink: true`: it takes no fish
//            and `warm: 1`: eating it calls coldwater.js cold.warm(1), which takes that much off the cold meter). cooking.js reads them
//            (REGION_RECIPES, RECIPES_ALL, RECIPE_BY), so the home list RECIPES, the Gullhaven teaching list and every home test stay as they
//            were, and a dish learnt here can be cooked, kept and sold anywhere. `teach` is [who, tier] as at home (the tier is unused
//            here: nobody asks for a reputation); who is the teacher in words.
//   RECIPES  the package's `recipes`: [{ id, teach: person id }], each id a dish above, each person in people.js with the matching `teach`
//            (people.js TEACHERS). A townsperson teaches by cooking.js api.teach(personId), which town.js's talk calls; the dish is free.
// The pantry goods (potato, milk, honey, butter, crowberry) and their prices are in cooking.js PANTRY and COOK.pantry (at 'north': the
// Ravenhithe stall, trade.js, sells them; neither home market does). Fish ids are species ids: cod, pollack and herring are in the home
// catalogue; haddock, saithe, halibut and Greenland halibut are the northern species of species/north.js (task 1.4), which cooking.js
// reads for their names and food groups.
// Text follows docs/WRITING.md: plain sentences, no contractions, no exclamation marks. It is held for Colin's reading.
import { TEACHERS as TEACHER_OF } from './people.js';

/** The five teachers in words, by dish, for the cookbook ("Taught by ..."). Their ids are people.js TEACHERS. */
export const TEACHERS = {
  fishsoup: 'Ragna, the cook',
  stockfish: 'Eskil, the fish splitter',
  smokedherring: 'Tove, the smokehouse keeper',
  crowberrydrink: 'Old Margit, keeper of the hall',
  butteredhalibut: 'Jorund, the line fisher',
};

export const DISHES = [
  { id: 'fishsoup', region: 'north', name: 'Fish soup with potato and milk', fish: ['atlanticcod', 'pollack', 'haddock', 'saithe'], group: 'white', extras: { potato: 1, milk: 1 },
    where: 'stove', buff: 'healing', str: 'small', min: 10, teach: [TEACHERS.fishsoup, 0],
    desc: 'Simmer the fish with the potato until it falls apart, then stir in the milk. Do not let it boil after that.' },
  { id: 'stockfish', region: 'north', name: 'Stockfish with butter', fish: ['atlanticcod', 'haddock', 'saithe', 'pollack'], pres: 'dry', extras: { butter: 1 },
    where: 'stove', buff: 'breath', str: 'medium', min: 18, teach: [TEACHERS.stockfish, 0],
    desc: 'Soak the dried fish for a day, then flake it into a pan of hot butter. It is plain food and it lasts all morning.' },
  { id: 'smokedherring', region: 'north', name: 'Smoked herring with potato', fish: ['herring'], pres: 'smoke', extras: { potato: 1, butter: 1 },
    where: 'campfire', buff: 'warmth', str: 'medium', min: 16, teach: [TEACHERS.smokedherring, 1],
    desc: 'Peel the skin from the smoked herring and lay it on split hot potato with a spoon of butter.' },
  { id: 'crowberrydrink', region: 'north', name: 'Hot crowberry drink', fish: [], drink: true, warm: 1, extras: { crowberry: 1, honey: 1 },
    where: 'campfire', buff: 'warmth', str: 'small', min: 8, teach: [TEACHERS.crowberrydrink, 0],
    desc: 'Crush the crowberries in a cup, add a spoon of honey and pour hot water over them. Drink it while it steams. It takes the cold out of you at once.' },
  { id: 'butteredhalibut', region: 'north', name: 'Buttered halibut', fish: ['halibut', 'greenlandhalibut'], extras: { butter: 1, salt: 1 },
    where: 'stove', buff: 'luck', str: 'large', min: 30, teach: [TEACHERS.butteredhalibut, 0],
    desc: 'Cut thick steaks, salt them and fry them in butter. Turn them once only, or they break.' },
];

/** The package's `recipes`: [{ id, teach: person id }]. The people are people.js's own (its `teach` field names the dish). */
export const RECIPES = DISHES.map((d) => ({ id: d.id, teach: TEACHER_OF[d.id] }));
