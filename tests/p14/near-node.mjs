// Phase 14 follow-up (wip/p14-deckfollow): the E prompt does not flicker between two things in reach (state.js
// nearestInteractable holds its pick). In Gullhaven "E go into the Gull and Anchor" and "E talk to Treve" swapped back and
// forth as Treve walked past the tavern door. Node only.
//   node --import ./tests/zone/on-index.mjs tests/p14/near-node.mjs
const { createGameState, NEAR } = await import('../../state.js');
let fails = 0;
const ok = (n, c, d = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d ? '  ' + d : ''}`); };
const S = createGameState();
const door = { id: 'tavern', x: 0, z: 0, r: 3.4, label: 'E go into the Gull and Anchor', use() {} };   // town.js's door and reach
const treve = { id: 'folk-treve', x: -6, z: 1.6, r: 2.2, label: 'E talk to Treve', on: true, enabled() { return this.on; }, use() {} };   // a townsperson's reach
S.addInteractable(door); S.addInteractable(treve);
// the player waits by the door while Treve walks past it, slowly and with a little sway, asked every 0.15 s as player.js does
const P = { x: 0.9, z: 0.6 }, seen = [];
for (let k = 0; k <= 160; k++) {
  const t = k * 0.15; treve.x = -6 + 0.08 * k; treve.z = 1.6 + 0.12 * Math.sin(t * 3.1);
  const px = P.x + 0.04 * Math.sin(t * 7), pz = P.z + 0.04 * Math.cos(t * 5);   // (standing still is never quite still)
  const it = S.nearestInteractable(px, pz); seen.push(it ? it.id : '-');
}
const swaps = seen.filter((v, i) => i && v !== seen[i - 1]).length;
ok('waiting by the door as Treve walks past, the prompt changes at most twice (to him and back)', swaps <= 2, `${swaps} changes: ${seen.join(' ').replace(/(\S+)( \1)+/g, '$1*')}`);
// without the hold (the old rule: plain nearest) the same walk swaps many times, so the walk above is a real test
{ let prev = null, n = 0; for (let k = 0; k <= 160; k++) { const t = k * 0.15, tx = -6 + 0.08 * k, tz = 1.6 + 0.12 * Math.sin(t * 3.1), px = P.x + 0.04 * Math.sin(t * 7), pz = P.z + 0.04 * Math.cos(t * 5);
  const dd = Math.hypot(px - door.x, pz - door.z), dt = Math.hypot(px - tx, pz - tz), id = dt <= 2.2 && dt < dd ? 'treve' : dd <= 3.4 ? 'door' : '-'; if (prev && id !== prev) n++; prev = id; }
  ok('(the plain nearest rule flickers on that walk)', n > 2, `${n} changes`); }
// a clear move still switches at once: walk from the door to Treve standing still 3 m off
{ treve.x = 3; treve.z = 0; const ids = []; for (let x = 0; x <= 3; x += 0.3) { const it = S.nearestInteractable(x, 0); ids.push(it && it.id); }
  const first = ids.indexOf('folk-treve'); ok('walking from the door to Treve, the prompt goes to him once he is clearly nearer', first > 0 && ids.slice(first).every((v) => v === 'folk-treve'), ids.join(' ')); }
// the held pick goes when it can no longer be used, and a jump (teleport) asks afresh
{ treve.x = 0.5; treve.z = 0; S.nearestInteractable(10, 10); let it = S.nearestInteractable(0.5, 0.1); ok('next to Treve: talk to him', it === treve);
  treve.on = false; it = S.nearestInteractable(0.45, 0.1); ok('Treve goes indoors: the door at once', it === door, it && it.id); treve.on = true;
  treve.x = 0; treve.z = 2.75; it = S.nearestInteractable(0.25, 0); ok('(the door is held)', it === door);
  it = S.nearestInteractable(0, 1.4); ok('a short step towards Treve, him a little nearer: the door stays', it === door, it && it.id);
  S.nearestInteractable(0.25, 0); it = S.nearestInteractable(0, 1.55);   // a jump of 1.57 m: door 1.55 m, Treve 1.2 m
  ok('a teleport asks afresh (no hold across a jump)', NEAR.jump < 1.57 && it === treve, it && it.id); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
