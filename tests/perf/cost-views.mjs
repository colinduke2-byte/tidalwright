// The extra views tests/perf/cost.mjs measures on top of views.mjs's own (views.mjs --cost appends them):
// every boat tier fully upgraded with every deck option, alongside (at her berth off the home dock) and at sea;
// night near Palm Ring; a storm; Gullhaven at night (by day it is already in views.mjs); under water at a reef by day is
// views.mjs's home-reef-dive and cays-bommie-dive, plus Palm Ring's lagoon here. Hours and weather are set on each view.
export function costViews(tiers) {
  const boats = [];
  for (const T of tiers) {
    const q = `yard=${T.id}full&deck=full`;
    boats.push([`boat-${T.id}-alongside`, 'helm', { spawn: true, q }]);
    boats.push([`boat-${T.id}-sea`, 'helm', { x: 3000, z: 1200, lookX: 3000, lookZ: 0, q }]);
  }
  const calm = { wx: 'calm' };
  const special = [
    ['palmring-day-300m', 'helm', { island: 'atoll', hour: 11, ...calm, q: 'cost=palm' }],
    ['palmring-night-300m', 'helm', { island: 'atoll', hour: 22, ...calm, q: 'cost=palm' }],
    ['palmring-night-lagoon', 'helm', { x: 1900, z: -1300, lookX: 1826.7, lookZ: -1087.6, hour: 22, ...calm, q: 'cost=palm' }],
    ['palmring-night-lagoon-catamaran', 'helm', { x: 1900, z: -1300, lookX: 1826.7, lookZ: -1087.6, hour: 22, ...calm, q: 'yard=catamaranfull&deck=full' }],
    ['home-helm-night', 'helm', { spawn: true, hour: 22, ...calm, q: 'cost=night' }],
    ['gullhaven-harbour-night', 'helm', { town: 'quayEnd', off: 70, hour: 22, ...calm, q: 'cost=night' }],
    ['gullhaven-quay-night', 'walk', { town: 'quayRoot', hour: 22, ...calm, q: 'cost=night' }],
    ['storm-home-helm', 'helm', { spawn: true, hour: 11, wx: 'storm', q: 'cost=storm' }],
    ['storm-mid-sea', 'helm', { x: 3000, z: 1200, lookX: 3000, lookZ: 0, hour: 11, wx: 'storm', q: 'cost=storm' }],
    ['storm-gullhaven', 'helm', { town: 'quayEnd', off: 70, hour: 11, wx: 'storm', q: 'cost=storm' }],
    ['palmring-lagoon-dive', 'dive', { x: 1900, z: -1300, y: -3, yaw: 0.8, hour: 11, ...calm, q: 'cost=palmdive' }],
  ];
  return { boats, special };
}
