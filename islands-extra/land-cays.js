// Tidewright: the worked land of island 'cays', Lantern Cays (plan data for farmland.js; the format is at the top of that file). World metres.
// One keeper's place, and nobody has kept it for years. It all lies on the lee (north) side of the dune that shelters the lighthouse cay:
// a kitchen garden of two beds with a hedge of salt scrub on the weather side and a low wall on the others, gone thin and half fallen;
// her tool shed at its gate, driftwood stacked behind the store, a fish rack out in the wind past the cottage, creels above the jetty. The rain butt under the
// cottage eave is islands-extra/keeper.js. Trodden ways: the jetty's white-stone path to the terns' screen, the garden and the east ledge,
// and one across the round cay under its palms.
export const LAND = {
  stone: ['#e9dfca', '#d9ceb6', '#f0e8d8', '#c9bfa8'], worn: '#cbb688',
  fields: [
    { id: 'greens', pts: [[4289, -307.4], [4298, -308.6], [4299.6, -319], [4292.4, -319.6], [4287.6, -314.6]], edge: ['wall', 'wall', 'hedge', 'wall', 'wall'], gates: [{ e: 0, t: 0.45, w: 2.4, kind: 'gap' }, { e: 1, t: 0.5, w: 2.2, kind: 'gap' }], crop: 'greens', rows: 0.15, row: 1.35, margin: 1, thin: 0.16, tumble: 0.3 },
    { id: 'beans', pts: [[4298, -308.6], [4306.6, -310.4], [4307.4, -316.4], [4299.6, -319]], edge: ['wall', 'hedge', 'hedge', null], gates: [], crop: 'beans', rows: 1.35, row: 1.8, margin: 1.1, thin: 0.15, tumble: 0.3 },
  ],
  buildings: [
    { kind: 'shed', x: 4293.6, z: -301.4, ry: Math.PI, wall: '#8f8a80', roof: '#4a443e', door: '#6f8f8c' },   // her tools, the door to the garden
    { kind: 'dryrack', x: 4331, z: -289.6, ry: 1.2 },
  ],
  props: [
    { key: 'woodpile', x: 4319.4, z: -304.7, ry: 0, r: 0.9, c: '#e0d8c8' }, { key: 'creels', x: 4287.4, z: -280.4, ry: 0.4, r: 0.6 }, { key: 'creels', x: 4289.2, z: -281.6, ry: 1.7, s: 0.92, r: 0.55 }, { key: 'creels', x: 4329.2, z: -293.4, ry: 2.4, s: 0.9, r: 0.55 },
    { key: 'barrow', x: 4289.6, z: -304.6, ry: 0.7, r: 0.6 }, { key: 'scarecrow', x: 4294.4, z: -314, ry: 0.3, r: 0.2 },
    { key: 'creels', x: 4387.8, z: -271.4, ry: 0.9, r: 0.6 },
  ],
  paths: [
    { id: 'screen', name: 'the terns\' screen', surface: 'sand', pts: [[4291, -286.9], [4288, -293.4], [4281.5, -299.4], [4271, -302], [4262, -300], [4255, -296.9]] },
    { id: 'boatyard', name: 'along to the boatyard', surface: 'sand', pts: [[4282.4, -278.6], [4285.2, -282.6], [4288, -283.8]] },
    { id: 'garden', name: 'the garden', surface: 'sand', pts: [[4302, -291.2], [4301.6, -298.4], [4298.6, -304.4], [4293.2, -307.2]] },
    { id: 'ledge', name: 'the east ledge', surface: 'sand', pts: [[4313.6, -295], [4319, -291.6], [4327, -287], [4334, -281.4], [4341, -277.4]] },
    { id: 'round', name: 'across the round cay', surface: 'sand', pts: [[4387.6, -277.6], [4393, -269], [4404, -261], [4417, -253], [4429, -245.4]] },
  ],
  yards: [{ x: 4296, z: -304.8, r: 4.5 }, { x: 4315.4, z: -295.6, r: 4 }, { x: 4295.5, z: -281.6, r: 8.5 }],   // the last: the boatyard by the landing (shoreyards-look.js)
  joins: [[4282.4, -278.6, 4], [4291, -286.9, 3], [4254.7, -296.9, 5], [4302, -291, 3], [4314.5, -296, 4], [4341, -277, 6], [4387, -278, 6], [4430, -245, 6]],
};
