// Tidewright: news takes turns (rewards first, now everything that arrives on its own). A finished job, an achievement and a finished set often come out of one act (a delivery, a landfall), and
// their notices stand in different corners of the screen: shown together none is read, and two of one kind overwrote each other.
//   turns.take(show, ms, owner)   show() now when nothing is up, else when the ones before it have had their time
//   turns.hold(ms)                another notice of its own (the journal's queue) is up for ms: the next one waits, HOLD_MAX at most
//   turns.busy()                  one is up, or waiting, or a screen is open over the game
// noticeUp() is what "up" means for the shared desk: a notice on screen from any module, or a panel that would cover one.
// Warnings and answers to the player's own keys go straight to player.say and never come through here.
//   turns.drop(owner)             forget what this owner has waiting (a game is loaded)
// Nothing is lost and nothing is new: the same notices, one after another. Timed in real time, as the notices are.
export const GAP = 300, HOLD_MAX = 4000;
const NOTICES = ['.inv-note.show', '.twj-toast.on', '.twbd-heard.on', '.twev.show', '.twach-toast:not([hidden])', '.twc-hint.show', '.tw-tip.show',
  '.poi-toast.show', '.geo-toast.show', '.wk-toast.show', '.lm-toast.show', '.ru-toast.show', '.lh-toast.show', '.bw-toast.show', '.twb-toast.show',
  '.twk',   // (the sailor's own panel: news behind it would be lost)
].join(', ');
export const SAY_S = 3.2, OFFER_HOLD = 15000, POLL = 250;   // index.html keeps a player.say line up SAY_S seconds
let lastUp = -1e9, offerAt = 0;
export function noticeUp(doc = globalThis.document, tw = globalThis.__tw, t = Date.now()) {
  if (!doc || !doc.body || !doc.querySelector) return false;
  const c = doc.body.classList, p = tw?.player;
  let up = !!(c && ['tw-panel', 'tw-pm', 'tw-fight'].some((k) => c.contains(k))) || !!doc.querySelector(NOTICES)
    || !!(p && p.message && tw.clock && tw.clock.t - p.messageAt < SAY_S);
  // the first hour's offer is a question at the foot of the screen: news waits for the answer, but not for ever
  if (doc.querySelector('.twfh-offer.on')) { offerAt ||= t; if (t - offerAt < OFFER_HOLD) up = true; } else offerAt = 0;
  if (up) lastUp = t;
  return up || t - lastUp < GAP;
}

export function createTurns({ now = () => Date.now(), later = (fn, ms) => setTimeout(fn, ms), stop = (t) => clearTimeout(t), up = () => false } = {}) {
  const q = []; let until = 0, timer = null;
  const wake = () => { if (timer != null) stop(timer); timer = q.length ? later(run, Math.max(up() ? POLL : 0, until - now())) : null; };
  function run() {
    timer = null; if (now() < until || up()) { wake(); return; }
    const n = q.shift(); if (!n) return;
    until = now() + n.ms + GAP; try { n.show(); } catch (e) { /* a notice never stops the game */ }
    wake();
  }
  return {
    take(show, ms, owner = '') { q.push({ show, ms, owner }); if (q.length === 1 && now() >= until && !up()) run(); else if (timer == null) wake(); },
    hold(ms) { until = Math.max(until, now() + Math.min(ms, HOLD_MAX)); if (q.length) wake(); },
    busy: () => q.length > 0 || now() < until || up(),
    drop(owner) { for (let i = q.length - 1; i >= 0; i--) if (q[i].owner === owner) q.splice(i, 1); wake(); },
    get waiting() { return q.length; },
  };
}
export const turns = createTurns({ up: () => typeof globalThis.Element === 'function' && noticeUp() });   // (in a page only: a node test's stand-in has nothing up)
