// Tidewright: the one list of "plain" prompts (Phase 14). player.js and crew.js put these on the line when nothing else is near:
// the plain ways on and off the boat. Every layer that adds its own prompt (traders, rescues, wildlife, encounters, the pet, the
// ship's bell, the sea caves, the ship's boat) may take the line over from a plain prompt and from nothing else, so which prompt
// wins is the same everywhere: a seat, the hatch, a fitting, an animal or a find beats a plain way on or off the boat.
// A layer must not keep its own copy of this list (tests/p14/prompts-node.mjs greps for one).
export const PLAIN_PROMPTS = Object.freeze([
  'E jump overboard', 'E climb down the ladder', 'E leave the helm', 'E step ashore', 'E board the boat',
]);
const PLAIN = new Set(PLAIN_PROMPTS);
// True when p (a prompt, or nothing) is empty or one of the plain ways on or off the boat; `extra` adds a layer's own further lines.
export const isPlainPrompt = (p, ...extra) => !p || PLAIN.has(p) || extra.includes(p);
