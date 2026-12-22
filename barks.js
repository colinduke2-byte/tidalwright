// Tidewright Phase 7: town barks. Townsfolk in Gullhaven say a short line as you walk past, shown as a small speech line over their heads.
//
// const barks = createBarks({ state, weather, town, player, camera, uiOpen });
//   barks.update(dt)        once per frame after town.update
//   barks.say(who)          tests: make a person speak now, whatever the distance (the cooldown and the no-repeat rule still hold)
//   barks.shown             the lines now showing: [{ who, role, sit, text, t }]
//   barks.events            the events worth a remark now: { newboat, bigcatch, rescue } (stamps, or 0)
//
// The text is docs/drafts/phase9-town-barks.md (barks-data.js); the rules are bark-rules.js: a line fits the situation (time of day, the
// weather, a boat just bought, a big catch, a rescue just made), none repeats until that situation's lines run out, one line per person
// per 90 s, and only within a few metres. Each townsperson in town.js carries the role they speak for (FOLK entry .bark).
import * as THREE from 'three';
import { TUNE, createBarker } from './bark-rules.js';

export { TUNE };
const CSS = `.twbk{position:fixed;left:0;top:0;z-index:21;pointer-events:none;max-width:230px;padding:6px 10px;border-radius:10px;background:rgba(8,30,46,.82);color:#eaf7ff;
  font:12.5px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;opacity:0;transition:opacity .35s;will-change:transform;visibility:hidden}
.twbk.on{opacity:1;visibility:visible}.twbk b{display:block;color:#ffd27a;font-size:11px;font-weight:600;margin-bottom:1px}`;

export function createBarks({ state, weather, town, player, camera, uiOpen = () => false, rng = Math.random }) {
  const barker = createBarker({ rng });
  let now = 0;                                   // play seconds (frames with dt); the cooldowns run on this
  const stamp = { newboat: 0, bigcatch: 0, rescue: 0 }, at = { newboat: -1e9, bigcatch: -1e9, rescue: -1e9 };
  let counter = 0;
  const mark = (id) => { stamp[id] = ++counter; at[id] = now; };
  const events = { newboat: 0, bigcatch: 0, rescue: 0 };
  const ctx = { hour: 12, kind: 'calm', rain: 0, storm: 0, events };

  // ── the events: a rescue and a big catch come from state; a new boat is a boat added to the fleet
  state.on('rescue', () => mark('rescue'));
  state.on('catch', (item) => { if (item && item.weight >= TUNE.bigKg) mark('bigcatch'); });
  let owned = -1, boatT = 0;
  const ownedNow = () => { const y = state.g.yard; return y && Array.isArray(y.owned) ? y.owned.length : -1; };
  state.on('load', () => { owned = -1; barker.reset(); stamp.newboat = stamp.bigcatch = stamp.rescue = 0; });

  // ── the bubbles: one element each, made when a person first speaks and then reused
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'twbk-root'; root.setAttribute('aria-hidden', 'true'); document.body.appendChild(root);
  const bubbles = new Map();                     // who -> { el, nameEl, textEl, F, role, sit, text, t }
  function bubbleFor(F) {
    let B = bubbles.get(F.d.id);
    if (!B) {
      const el = document.createElement('div'); el.className = 'twbk'; const nameEl = document.createElement('b'), textEl = document.createElement('span');
      el.append(nameEl, textEl); root.appendChild(el);
      B = { el, nameEl, textEl, F, who: F.d.id, role: '', sit: '', text: '', t: -1e9, shown: false }; bubbles.set(F.d.id, B);
    }
    return B;
  }
  function speak(F, role, r) {
    const B = bubbleFor(F);
    B.role = role; B.sit = r.sit; B.text = r.line; B.t = now; B.top = 0; B.nameEl.textContent = F.d.name; B.textEl.textContent = r.line;
    return B;
  }

  const _v = new THREE.Vector3();
  const talking = (F) => F.talkT > 0;
  const eligible = (F) => F.d.bark && F.on && !F.inside && F.rig.root.visible;

  function refreshCtx() {
    const W = weather && weather.state;
    ctx.hour = state.hour(); ctx.kind = W ? W.kind : 'calm'; ctx.rain = W ? W.rain : 0; ctx.storm = W ? W.storm : 0;
    for (const id in events) events[id] = stamp[id] && now - at[id] < TUNE.events[id] ? stamp[id] : 0;
  }

  function update(dt) {
    now += dt;
    // a new boat: the fleet grew since the last look (once a second is plenty)
    if ((boatT -= dt) <= 0) { boatT = 1; const n = ownedNow(); if (owned >= 0 && n > owned) mark('newboat'); owned = n; }
    // placing the bubbles on the screen: a bubble stays up for TUNE.show seconds, then fades
    const showing = !uiOpen() && !state.paused;
    const w = innerWidth, h = innerHeight;
    for (const B of bubbles.values()) {
      const live = showing && now - B.t < TUNE.show && eligible(B.F);
      if (live) {
        const F = B.F; _v.set(F.x, F.y + 2.15 * F.rig.root.scale.y, F.z).project(camera);
        const vis = _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05;
        if (vis) { B.top ||= B.el.offsetHeight + 8;   // kept clear of the top edge, and of the compass
          B.el.style.transform = `translate(${Math.round((_v.x * 0.5 + 0.5) * w)}px,${Math.max(B.top + (Math.abs(_v.x) < 0.36 ? 54 : 0), Math.round((-_v.y * 0.5 + 0.5) * h))}px) translate(-50%,-100%)`; }
        if (vis !== B.shown) { B.shown = vis; B.el.classList.toggle('on', vis); }
      } else if (B.shown) { B.shown = false; B.el.classList.remove('on'); }
    }
    if (!showing || !town || !town.built) return;
    refreshCtx();
    const px = player.position.x, pz = player.position.z, r2 = TUNE.range * TUNE.range;
    for (const F of town.folk) {
      if (!eligible(F) || talking(F)) continue;
      const dx = F.x - px, dz = F.z - pz;
      if (dx * dx + dz * dz > r2) continue;
      if (!barker.ready(F.d.id, now)) continue;
      const r = barker.tryBark(F.d.id, F.d.bark, now, ctx);
      if (r) speak(F, F.d.bark, r);
    }
  }

  return {
    update,
    get shown() { return [...bubbles.values()].filter((B) => now - B.t < TUNE.show).map(({ who, role, sit, text, t }) => ({ who, role, sit, text, t })); },
    get events() { refreshCtx(); return { ...events }; },
    get now() { return now; },
    /** Tests: see above. */
    say(who) { const F = town.folk.find((f) => f.d.id === who); if (!F || !F.d.bark) return null; refreshCtx(); const r = barker.tryBark(who, F.d.bark, now, ctx); if (r) speak(F, F.d.bark, r); return r; },
    mark,
  };
}
