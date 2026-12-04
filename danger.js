// Tidewright danger model (Phase 4, agent B): the player's health and the black-out.
//
//   const danger = createDanger({ state, player, boat, world, ocean, cam?, net?, life? });
//   danger.update(dt, t)          once per simulated frame (not while the game is paused)
//   danger.hurt(amount, cause?)   lose health (0..1). cause = { by?: 'a tiger shark', text?: 'what took the fish' }
//   danger.bump(strength?)        a harmless knock: a short pale flash at the screen edge, no health lost
//   danger.health                 0..1, mirrored on player.health
//   danger.blackedOut             true from the moment health reaches 0 until the player is awake again
//   danger.grace                  seconds left in which nothing may hurt the player (after waking)
//   danger.onBlackout(fn)         fn({ lost: [items], where: 'boat' | 'beach' | 'water' }) when the player goes under
//   danger.onWake(fn)             fn(where) when the screen comes back
//   danger.counts                 { hurt, blackouts } since the page loaded (tests)
//
// Rules (docs/PHASE4.md): health is shown only when hurt, as a small plain-text panel. It comes back out of the water
// (walking, at the helm, on deck) and holds still in it. At 0 the screen fades, the player wakes on the boat (solo, when
// she is within reach) or on the nearest beach, and the fish in the bag are gone. Money, gear, the hold and treasure in
// the bag are never lost. Health is not saved: a loaded game starts healthy.
// Nothing here allocates per frame; the DOM is touched only when a shown value changes.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const REGEN_SECONDS = 50;        // full health in 50 s out of the water
const REGEN_DELAY = 3;           // seconds after a hurt before it starts coming back
const WAKE_HEALTH = 0.5;
const FADE_OUT = 0.9, HOLD = 3.2, FADE_IN = 1.4;
const BOAT_REACH = 900, BEACH_REACH = 700;

const CSS = `
.tw-health { position: fixed; left: 50%; bottom: 128px; transform: translateX(-50%); width: min(260px, 50vw); padding: 7px 10px 8px;
  background: var(--panel, rgba(10, 30, 48, 0.72)); border-radius: 10px; font-size: 11.5px; color: var(--quiet, #a9cbe0); text-align: center;
  display: none; pointer-events: none; }
.tw-health .bar { height: 6px; margin-top: 5px; border-radius: 3px; background: rgba(255,255,255,0.14); overflow: hidden; }
.tw-health .bar i { display: block; height: 100%; width: 100%; background: #ffb38a; transform-origin: 0 50%; border-radius: 3px; }
.tw-health.low { color: #ffb4a0; }
.tw-health.low .bar i { background: #ff7b6b; }
.tw-hurt { position: fixed; inset: 0; pointer-events: none; opacity: 0; z-index: 40;
  background: radial-gradient(ellipse at 50% 50%, rgba(150, 10, 10, 0) 38%, rgba(150, 12, 8, 0.78) 100%); }
.tw-hurt.bump { background: radial-gradient(ellipse at 50% 50%, rgba(255, 255, 255, 0) 55%, rgba(235, 245, 250, 0.5) 100%); }
.tw-blackout { position: fixed; inset: 0; background: #020508; opacity: 0; pointer-events: none; z-index: 60; display: none;
  align-items: center; justify-content: center; text-align: center; }
.tw-blackout div { max-width: min(520px, calc(100vw - 64px)); color: #e8f2f8; font-size: 17px; line-height: 1.5; opacity: 0; transition: opacity .6s; }
.tw-blackout.text div { opacity: 1; }
.tw-blackout small { display: block; margin-top: 10px; font-size: 13px; color: #a9cbe0; }
`;

export function createDanger({ state = null, player, boat = null, world, ocean = null, cam = null, net = null, life = null }) {
  const doc = globalThis.document;
  let hud = null, hudFill = null, hudText = null, flash = null, black = null, blackText = null;
  if (doc) {
    const style = doc.createElement('style'); style.textContent = CSS; doc.head.appendChild(style);
    hud = doc.createElement('div'); hud.className = 'tw-health'; hud.id = 'twHealth';
    hudText = doc.createElement('span'); hud.appendChild(hudText);
    const bar = doc.createElement('div'); bar.className = 'bar'; hudFill = doc.createElement('i'); bar.appendChild(hudFill); hud.appendChild(bar);
    flash = doc.createElement('div'); flash.className = 'tw-hurt'; flash.id = 'twHurt';
    black = doc.createElement('div'); black.className = 'tw-blackout'; black.id = 'twBlackout';
    blackText = doc.createElement('div'); black.appendChild(blackText);
    doc.body.append(hud, flash, black);
  }

  const S = { health: 1, sinceHurt: 99, flash: 0, flashKind: '', phase: 'ok', pt: 0, grace: 0, cause: null, where: 'boat', lost: null };
  const cache = { show: null, pct: -1, low: null, wet: null, flash: -1, kind: '', black: -1, blackOn: null, text: null };
  const blackoutFns = [], wakeFns = [];
  const counts = { hurt: 0, blackouts: 0 };
  const _beach = { x: 0, z: 0, y: 0 };

  const inWater = () => player.mode === 'swim' || player.mode === 'dive';
  const solo = () => !net || net.mode === 'solo' || net.mode == null;

  /** Nearest dry sand within reach: rings outward from the player, first hit wins (rings are 12 m apart). */
  function findBeach(out) {
    const px = player.position.x, pz = player.position.z;
    for (let r = 12; r <= BEACH_REACH; r += 12) {
      const n = Math.max(12, Math.round(r * 0.26));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r, g = world.groundAt(x, z);
        if (g > 0.45 && g < 3.5) {
          // step inland a little so the player wakes clear of the swash, if the land keeps going
          const x2 = x + Math.sin(a) * 3, z2 = z + Math.cos(a) * 3, g2 = world.groundAt(x2, z2);
          if (g2 > 0.45 && g2 < 4.5) { out.x = x2; out.z = z2; out.y = g2; } else { out.x = x; out.z = z; out.y = g; }
          return true;
        }
      }
    }
    return false;
  }

  function wakeSomewhere() {
    const b = boat ? Math.hypot(boat.position.x - player.position.x, boat.position.z - player.position.z) : Infinity;
    if (solo() && boat && b < BOAT_REACH) {
      boat.speed = 0;
      player.setMode('helm'); if (cam) { cam.reset(boat.heading); cam.settle?.(); }
      return 'boat';
    }
    if (findBeach(_beach)) {
      const face = Math.atan2(player.position.x - _beach.x, player.position.z - _beach.z);   // looking back at the sea
      player.setMode('walk', { x: _beach.x, z: _beach.z, facing: face }); player.velocity.set(0, 0, 0);
      if (cam) { cam.reset(face); cam.settle?.(); }
      return 'beach';
    }
    if (boat) {
      if (solo()) { boat.speed = 0; player.setMode('helm'); if (cam) { cam.reset(boat.heading); cam.settle?.(); } return 'boat'; }
      // co-op with no beach in reach: beside the crew's boat, climbing aboard
      const h = boat.heading, x = boat.position.x + Math.cos(h) * 2.4, z = boat.position.z - Math.sin(h) * 2.4;
      player.setMode('swim', { x, z, facing: h }); player.velocity.set(0, 0, 0);
      try { player.board?.('crew', 0.4, -1.0); } catch (e) { /* stays in the water beside her; the truce covers it */ }
      if (cam) { cam.reset(h); cam.settle?.(); }
      return 'water';
    }
    return 'water';
  }

  function loseBag() {
    if (!state) return [];
    const lost = state.g.bag.filter((f) => !f.loot);
    if (lost.length) state.removeFish(lost.map((f) => f.id));
    return lost;
  }

  function blackoutText(lost, where, cause) {
    const place = where === 'boat' ? 'You wake up on the boat.' : where === 'beach' ? 'You wake up on the nearest beach.' : 'You wake up beside the boat.';
    const taker = cause?.text || (cause?.by ? `${cause.by[0].toUpperCase()}${cause.by.slice(1)} took` : 'You lost');
    let fish;
    if (!lost.length) fish = 'Your bag was empty, so nothing is lost.';
    else if (lost.length === 1) fish = `${taker} the fish in your bag.`;
    else fish = `${taker} the ${lost.length} fish in your bag.`;
    return { main: `You blacked out. ${fish}`, sub: `${place} Your money, your gear and the boat's hold are safe.` };
  }

  function startBlackout() {
    S.phase = 'out'; S.pt = 0; counts.blackouts++;
    if (black) { black.style.display = 'flex'; black.classList.remove('text'); }
  }

  const api = {
    get health() { return S.health; },
    set health(v) { S.health = clamp(Number(v) || 0, 0, 1); player.health = S.health; },
    get blackedOut() { return S.phase !== 'ok'; },
    get phase() { return S.phase; },
    get grace() { return S.grace; },
    set grace(v) { S.grace = Math.max(0, Number(v) || 0); },
    counts, hud, flashEl: flash, blackEl: black,
    onBlackout(fn) { blackoutFns.push(fn); }, onWake(fn) { wakeFns.push(fn); },
    /** Lose health. Returns true if it counted (not during a black-out or the truce after waking). */
    hurt(amount, cause = null) {
      if (S.phase !== 'ok' || S.grace > 0 || !(amount > 0)) return false;
      S.health = clamp(S.health - amount, 0, 1); player.health = S.health;
      S.sinceHurt = 0; S.flash = 1; S.flashKind = ''; S.cause = cause; counts.hurt++;
      if (S.health <= 0) startBlackout();
      return true;
    },
    bump(strength = 0.6) { if (S.phase === 'ok' && S.flash < strength) { S.flash = clamp(strength, 0, 1); S.flashKind = 'bump'; } },
    update(dt, t) {
      S.sinceHurt += dt; if (S.grace > 0) S.grace = Math.max(0, S.grace - dt);
      // regenerate out of the water
      if (S.phase === 'ok' && S.health < 1 && !inWater() && S.sinceHurt > REGEN_DELAY) {
        S.health = Math.min(1, S.health + dt / REGEN_SECONDS); player.health = S.health;
      }
      // black-out: fade out, move the player, hold the text, fade back in
      let blackA = 0;
      if (S.phase === 'out') {
        S.pt += dt; blackA = clamp(S.pt / FADE_OUT, 0, 1);
        if (S.pt >= FADE_OUT) {
          S.lost = loseBag();
          S.where = wakeSomewhere();
          const tx = blackoutText(S.lost, S.where, S.cause);
          if (blackText) { blackText.textContent = tx.main; const sm = doc.createElement('small'); sm.textContent = tx.sub; blackText.appendChild(sm); black.classList.add('text'); }
          api.lastText = tx.main + ' ' + tx.sub;
          S.health = WAKE_HEALTH; player.health = S.health; S.grace = 40; S.flash = 0;
          player.breath = 1;
          if (life?.reset) life.reset(player.position);
          for (const fn of blackoutFns) { try { fn({ lost: S.lost, where: S.where }); } catch (e) { console.error(e); } }
          S.phase = 'hold'; S.pt = 0;
        }
      } else if (S.phase === 'hold') {
        S.pt += dt; blackA = 1;
        if (S.pt >= HOLD) { S.phase = 'in'; S.pt = 0; if (black) black.classList.remove('text'); }
      } else if (S.phase === 'in') {
        S.pt += dt; blackA = 1 - clamp(S.pt / FADE_IN, 0, 1);
        if (S.pt >= FADE_IN) {
          S.phase = 'ok'; blackA = 0;
          player.say(S.where === 'beach' ? 'You are back on your feet. Health comes back out of the water.' : 'You are back aboard. Health comes back out of the water.', t);
          for (const fn of wakeFns) { try { fn(S.where); } catch (e) { console.error(e); } }
        }
      }
      // hurt flash
      if (S.flash > 0) S.flash = Math.max(0, S.flash - dt * (S.flashKind === 'bump' ? 2.6 : 1.5));
      if (!doc) return;
      // ---- DOM, only on change ----
      const show = S.health < 0.995 && S.phase === 'ok';
      if (show !== cache.show) { cache.show = show; hud.style.display = show ? 'block' : 'none'; }
      if (show) {
        const pct = Math.max(1, Math.round(S.health * 100)), wet = inWater();
        if (pct !== cache.pct || wet !== cache.wet) {
          cache.pct = pct; cache.wet = wet;
          hudText.textContent = wet ? `Health ${pct}%. It comes back out of the water.` : `Health ${pct}%. Recovering.`;
          hudFill.style.transform = `scaleX(${(pct / 100).toFixed(2)})`;
        }
        const low = S.health < 0.35;
        if (low !== cache.low) { cache.low = low; hud.classList.toggle('low', low); }
      }
      const f = Math.round(S.flash * S.flash * 20);
      if (f !== cache.flash || S.flashKind !== cache.kind) {
        cache.flash = f; flash.style.opacity = (f / 20).toFixed(2);
        if (S.flashKind !== cache.kind) { cache.kind = S.flashKind; flash.classList.toggle('bump', S.flashKind === 'bump'); }
      }
      const ba = Math.round(blackA * 40);
      if (ba !== cache.black) {
        cache.black = ba; black.style.opacity = (ba / 40).toFixed(3);
        const on = ba > 0 || S.phase !== 'ok';
        if (on !== cache.blackOn) { cache.blackOn = on; black.style.display = on ? 'flex' : 'none'; }
      }
    },
    lastText: '',
    debug: { S },
  };
  player.health = 1;
  if (state?.on) state.on('load', () => { S.health = 1; player.health = 1; S.phase = 'ok'; S.flash = 0; S.grace = 0; });
  return api;
}
