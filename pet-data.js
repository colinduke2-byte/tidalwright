// Tidewright ship's pet: the numbers, the saved record and the words (no three.js: node tests import this file).
// pet.js is the behaviour and the hooks; pet-model.js draws the animals.
//
// Saved record (state.g.pet, absent when you have no pet):
//   { type: 'cat' | 'parrot', coat: index into COAT_COUNT[type], name: '' or a clean name, mood 0..1, fed 0..1, day bought }
// cleanRec() turns anything (an old save, a broken one, a hand-edited one) into a valid record or null.

/** Every number the economy agent may tune. */
export const PET = {
  price: { cat: 40, parrot: 150 },
  nameMax: 14,
  daySeconds: 1200,          // one game day (state.js DAY_SECONDS)
  hungerPerDay: 0.55,        // fed falls this much a day
  moodFallPerDay: 0.12,      // mood falls toward the floor this much a day ...
  moodFallHungry: 0.25,      // ... and this much when it is hungry
  moodFloor: 0.3,            // neglect only makes it quieter: mood never falls below this (0.2 when hungry)
  moodFloorHungry: 0.2,
  moodRisePerDay: 0.3,       // below the floor it comes back up this much a day
  petMood: 0.08,             // a pat (once every 20 s counts fully)
  petMoodSoon: 0.01,
  feedMood: 0.2,
  catchMood: 0.03,
  feedKg: 1.5,               // the biggest fish it will take from the bag
  hungryBelow: 0.4,          // E offers food below this
  lineCooldown: 40,          // s between two spoken reactions of the same kind
};
export const PET_PRICE = PET.price;
export const NAME_MAX = PET.nameMax;
export const COAT_COUNT = { cat: 3, parrot: 2 };   // pet-model.js COAT_NAMES lengths (pet.js checks they match)

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** A name as it is kept: letters, digits, spaces, apostrophes and hyphens, at most NAME_MAX long, first letter capital. '' if nothing is left. */
export function cleanName(s) {
  s = String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

/** A valid pet record from anything, or null (no pet). */
export function cleanRec(r) {
  if (!r || typeof r !== 'object' || (r.type !== 'cat' && r.type !== 'parrot')) return null;
  const n = (v, d) => (Number.isFinite(v) ? clamp(v, 0, 1) : d);
  return { type: r.type, coat: clamp(Math.round(Number.isFinite(r.coat) ? r.coat : 0), 0, COAT_COUNT[r.type] - 1), name: cleanName(r.name),
    mood: n(r.mood, 0.6), fed: n(r.fed, 0.7), day: Number.isFinite(r.day) ? Math.max(1, r.day | 0) : 1 };
}

/** Move a record on by `days` of game time (hunger grows, mood drifts to its floor). Changes rec in place. */
export function ageRec(rec, days) {
  if (!rec || !(days > 0)) return rec;
  rec.fed = clamp(rec.fed - PET.hungerPerDay * days, 0, 1);
  const hungry = rec.fed < 0.25, floor = hungry ? PET.moodFloorHungry : PET.moodFloor;
  if (rec.mood > floor) rec.mood = Math.max(floor, rec.mood - (hungry ? PET.moodFallHungry : PET.moodFallPerDay) * days);
  else if (rec.mood < floor) rec.mood = Math.min(floor, rec.mood + PET.moodRisePerDay * days);
  return rec;
}

export const moodWord = (m) => (m < 0.3 ? 'a little wary' : m < 0.55 ? 'settled' : m < 0.8 ? 'content' : 'very happy');
export const hungerWord = (f) => (f < 0.25 ? 'hungry' : f < 0.55 ? 'peckish' : f < 0.85 ? 'fed' : 'full');

// The pet's reactions, from docs/drafts/phase6-people.md section E. {n} is the pet's name or "the ship's cat".
// The parrot's phrases are crew lines it has picked up. The parrot eats fruit and seed from the ship's stores (parrots do not
// eat fish); the cat takes a small fish from the bag. The dog is not in the game yet.
export const PET_LINES = {
  cat: {
    catch: '{N} sniffs the fish, draws back when it twitches, then inspects it again.',
    birds: '{N} crouches by the rail and follows every pass with its head.',
    storm: '{N} wedges itself under the driest bench with its paws tucked in.',
    fed: '{N} eats the {F}, the soft pieces first, and nudges the bowl for anything underneath.',
    named: '{N} turns one ear at the sound and opens an eye.',
  },
  parrot: {
    catch: '{N} leans away from the flapping fish. "Mind the tail."',
    birds: '{N} stretches its neck after a passing gull. "Birds ahead."',
    storm: '{N} shuffles to the sheltered end of its perch and grips with both feet.',
    fed: '{N} holds a piece of fruit in one foot. "That\'ll do."',
    named: '{N} tilts its head and taps its beak once against the perch.',
  },
};
/** The reaction line for a pet record, or '' if there is none. */
export function petLine(rec, kind, food = 'fish') {
  if (!rec) return '';
  const L = PET_LINES[rec.type], s = L && L[kind];
  if (!s) return '';
  const n = rec.name || (rec.type === 'cat' ? 'The ship\'s cat' : 'The parrot');
  return s.replace('{N}', n).replace('{F}', String(food).toLowerCase());
}
