// Tidewright: the story of the Tavari, the lost people of the drowned coast (Phase 4, agent M). Outline: docs/STORY-RUINS.md.
//
//   createStory({ state, menu? }) -> story   (menu: the pause menu stands aside while a page is up, so Esc closes the page)
//     story.read(id)            mark a fragment as read (saved in state.g.found['ru:<id>']) and open its page; returns
//                               { first, n, total, reveal, epilogue } (reveal / epilogue true on the read that unlocked them)
//     story.open(id) / close()  show or hide a fragment's page (a plain text page with a small drawing)
//     story.isRead(id), count() -> [read, total], siteCount(site) -> [read, total]
//     story.discWhole           all three star disc pieces read: the Last Landing is revealed
//     story.epilogue            the closing page is unlocked
//     story.rumours()           Set of site ids pointed to by fragments read so far (map rumours)
//     story.journalHTML()       the "Lost people" journal page (journal.js shows it through its page hook)
//     story.onChange(fn)        fn() after any change (a read, a load)
//     story.cardOpen            the page is showing
// Pure data and DOM; no three.js. Fragments assemble in any order: the journal lists them by site in story order.

export const SITES = {
  seren:   { name: 'Seren, the sunken town', short: 'Seren', where: 'in the lagoon of Palm Ring',
             rumour: 'A drowned town in a lagoon, where a stone column stands out of the water.' },
  watcher: { name: 'The Watcher', short: 'The Watcher', where: 'on the shelf south of Whalebone',
             rumour: 'A great stone head on the shelf south of the bone island, looking home.' },
  stair:   { name: 'The Tide Stair', short: 'Tide Stair', where: 'on the drop-off west of Tangle Isles',
             rumour: 'A long stair cut down the edge of the green isles, where the shallows fall away.' },
  ring:    { name: 'The Star Ring', short: 'Star Ring', where: 'on a drowned hill between Emberpeak and Whalebone',
             rumour: 'A ring of standing stones on a drowned hill between the fire mountain and the bone island.' },
  halls:   { name: 'The Quiet Halls', short: 'Quiet Halls', where: 'deep water east of Gullhaven, on the line of the two white stacks',
             rumour: 'A burial mound in deep water east of the white cliffs, where two stacks stand as one against the evening sun.' },
  landing: { name: 'The Last Landing', short: 'Last Landing', where: 'the eastern tip of the Lantern Cays sandbar',
             rumour: 'The star disc\'s line runs east past the Lantern Cays, to the last shoal before open sea.' },
};
export const SITE_ORDER = ['seren', 'watcher', 'stair', 'ring', 'halls', 'landing'];

// what: the object, shown under the title. hints: sites this fragment points to (shown on the map as a rumour).
export const FRAGMENTS = [
  { id: 'f01', site: 'seren', title: 'The harbour master\'s tally', what: 'A clay tablet set into the harbour mole', draw: 'tally', hints: ['stair'],
    text: 'Forty-four boats out at the new moon, forty-four home. Salt: nine baskets to the far coast. The quay raised again this spring, the third time in my life. My father raised it twice. Down at the Tide Stair the marks are climbing faster than they did.' },
  { id: 'f02', site: 'seren', title: 'The fleet mosaic', what: 'A floor of small coloured stones in a fisher\'s house', draw: 'mosaic', hints: ['watcher'],
    text: 'Boats with eyes on their bows chase a great shoal of fish under a sky of stars. In one corner a stone face looks out over the sea. Under it someone set white stones in a line: "Ama watches from the bone island, and we come home."' },
  { id: 'f03', site: 'seren', title: 'Little Tide', what: 'A child\'s toy boat of fired clay', draw: 'toy', hints: [],
    text: 'A small clay boat, worn smooth by a child\'s hands. A name is scratched along its side in uneven letters: Little Tide. Under the name, smaller still: Nimi\'s.' },
  { id: 'f04', site: 'seren', title: 'The well of the square', what: 'Words cut around the lip of the well', draw: 'well', hints: [],
    text: 'This well gave sweet water to the square of Seren for twelve lifetimes. In my grandmother\'s time it began to taste of the sea, and now we carry water from the hill. We leave the well open so the children remember where it was.' },
  { id: 'f05', site: 'seren', title: 'The lighthouse lintel', what: 'A carved stone over the door of the lighthouse', draw: 'lighthouse', hints: ['ring'],
    text: 'Keepers of the light: a fire every night the sky is closed. On clear nights the light is not needed; the navigators climb Ama\'s Hill, between the fire mountain and the bone island, and read the turning sky from the Star Ring.' },
  { id: 'f06', site: 'seren', title: 'The painted jar', what: 'A tall jar painted in black and red', draw: 'wave', hints: [],
    text: 'A band of painted figures runs round the jar. Houses, then people running uphill with bundles, then a wall of water taller than the houses, drawn in thick black strokes. On the last part of the band there is nothing but sea.' },
  { id: 'f07', site: 'seren', title: 'The stele of the navigators', what: 'A tall stone in the temple, covered in names', draw: 'stele', hints: ['halls'],
    text: 'Ama Tavi, who first read the turning sky. After her, the names of forty navigators, each with a star cut beside it. The list ends with Teru, and no star. At the foot: "Our navigators rest in the halls under the white cliffs, where the two stones stand as one at sunset."' },
  { id: 'f08', site: 'watcher', title: 'Words on the brow', what: 'Letters cut across the forehead of the stone head', draw: 'head', hints: [],
    text: 'I am Ama. I crossed the open water when no one had, with the stars for a chart and the current at my back. I found the way out and I found the way home. Set me where I can see Seren, and I will watch the way home for you.' },
  { id: 'f09', site: 'watcher', title: 'The offering bowl', what: 'A stone bowl at the chin of the head, full of old hooks', draw: 'bowl', hints: ['ring'],
    text: 'Each crew leaves a hook here before a long crossing and takes it back when they return. Some hooks have been here a long time. Cut on the rim: "Learn your star at the Ring on Ama\'s Hill, and the sea will give you back."' },
  { id: 'f10', site: 'stair', title: 'The tide marks', what: 'Lines cut into the side wall of the stair, one above another', draw: 'steps', hints: [],
    text: 'Each line marks the highest tide of a lifetime, with the keeper\'s name beside it. At the bottom the lines are a hand apart. Near the top they are an arm apart. The newest line is cut where the tide now laps the step.' },
  { id: 'f11', site: 'stair', title: 'The salt-pan tablet', what: 'A tablet beside the old salt pans at the head of the stair', draw: 'saltpan', hints: ['seren'],
    text: 'Pans of the Tide Stair, kept by the families of the green isles. Salt goes to the harbour at Seren, in the bay below the palm hill, and from there across the sea. A basket of salt for a basket of bronze. Do not let the sea into the pans.' },
  { id: 'f12', site: 'stair', title: 'The last step', what: 'The top step, cut later and rougher than the rest', draw: 'laststep', hints: [],
    text: 'We cut this step in one summer because the sea took the one below it. There is no room left on the wall for another mark. My son asks why we keep cutting steps. I tell him it is so the sea has to climb to reach us.' },
  { id: 'f13', site: 'ring', title: 'The star disc: first piece', what: 'A bronze piece of a broken disc, by the altar stone', draw: 'disc1', hints: [],
    text: 'The edge of the disc is cut with the rising points of the stars, each with a name: the Net, the Heron, the Long Fish, the Lamp. A child of Seren was given one of them to learn at birth, and it rose over their life.' },
  { id: 'f14', site: 'ring', title: 'The star disc: second piece', what: 'A second piece of the bronze disc, under a fallen stone', draw: 'disc2', hints: [],
    text: 'Wavy lines are scratched across the middle of the disc: the currents, with small marks for the seasons they run. One current is cut deeper than the others. It runs east from the shoals and does not turn back.' },
  { id: 'f15', site: 'ring', title: 'The star disc: third piece', what: 'The last piece of the disc, wedged in a sight stone', draw: 'disc3', hints: [],
    text: 'This piece holds the centre. A single straight line runs from the hole in the middle to the rising point of the morning star, across the deep current, past the last shoal in the east. Beside it, newly cut: "The way we go."' },
  { id: 'f16', site: 'halls', title: 'The navigator\'s bier', what: 'A stone bier with a bronze steering-oar fitting', draw: 'oar', hints: [],
    text: 'Here lies Teru, the last navigator of Seren, who brought the boats through the night of the shaking. His star was never cut on the stele because he would not leave the town while anyone was left in it. His steering-oar fitting lies with him.' },
  { id: 'f17', site: 'halls', title: 'The wall painting', what: 'Red and black paint on the chamber wall, faded but clear', draw: 'painting', hints: [],
    text: 'The ground split in the night and the houses fell. The sea drew back from the harbour and then came over the mole and into the square. People are drawn on the hill holding torches. In the morning the boats are drawn full, all pointing the same way.' },
  { id: 'f18', site: 'halls', title: 'A mother\'s tablet', what: 'A small tablet in a niche, beside a handprint in ochre', draw: 'lament', hints: [],
    text: 'For Nimi, seven summers old. The water came into the house before I could reach her. I gave her boat to the sea so she would have something to sail. When we go east I will carry her star with me.' },
  { id: 'f19', site: 'landing', title: 'The farewell stone', what: 'A standing stone at the end of the quay, carved on both faces', draw: 'farewell', hints: [],
    text: 'We are the Tavari, the people of the turning sky. Our coast went under the sea and we could not hold it. We go east on the line of the morning star, to find a shore that stays. What we cannot carry we leave here for whoever comes after us. Take it, and remember us. Below the words a knot is carved, of a kind you have seen before.' },
  { id: 'f20', site: 'landing', title: 'The last tally', what: 'A clay tablet in the hand of the harbour master', draw: 'lasttally', hints: [],
    text: 'Thirty-one boats. Two hundred and twelve souls. Water for twenty days, salt fish for forty. Wind from the west at dawn. The harbour master of Seren goes with the last boat and closes this tally. If anyone reads this, light a fire on the Tide Stair at midwinter, so we can see the way home.' },
];
const BY_ID = Object.fromEntries(FRAGMENTS.map((f, i) => [f.id, { ...f, n: i + 1 }]));
export const DISC = ['f13', 'f14', 'f15'];
const EPILOGUE_NEEDS = 14;
export const EPILOGUE = {
  title: 'What became of the Tavari',
  text: [
    'The Tavari lived on this coast when it was one long line of hills. They fished, made salt, and crossed the open sea by the stars long before anyone else dared. The sea rose against them for generations, and they met it with higher quays and new steps. Then one night the ground shook, the coast dropped and the sea came in.',
    'They buried their dead under the white cliffs, gathered on the eastern shoal and sailed toward the morning star: thirty-one boats, two hundred and twelve people. No one knows where they landed, or if they did.',
    'The old fishers of Driftwood Key tie a knot they call the turning knot. It is the knot carved on the farewell stone. None of them can say who taught it to their grandparents.',
  ],
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------------------------------------------------------------
// Drawings: small ink sketches on a canvas, one per fragment (cached as data URLs).
// ---------------------------------------------------------------------------------------------------------------------
const INK = '#4d3a26', RED = '#9b3b26', OCHRE = '#b98a3a', W = 300, H = 150;
const DRAW = {
  tally(g) {
    g.strokeRect(40, 12, 220, 126);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 9 + r * 2; k++) { const x = 52 + k * 11, y = 26 + r * 26; line(g, x, y, x + (k % 5 === 4 ? -36 : 0), y + 16); }
    boat(g, 200, 120, 26);
  },
  mosaic(g) {
    for (let i = 0; i < 20; i++) for (let j = 0; j < 10; j++) {
      const x = 50 + i * 10, y = 25 + j * 10, sea = j > 5, fish = sea && (i * 7 + j * 3) % 5 === 0, star = !sea && (i * 13 + j * 5) % 11 === 0;
      g.fillStyle = star ? '#e8d9a0' : fish ? '#c9b25a' : sea ? (j % 2 ? '#4e7c8a' : '#5f8f99') : '#2f3f5a';
      g.fillRect(x, y, 9, 9);
    }
    g.fillStyle = '#b7703f'; g.beginPath(); g.moveTo(80, 82); g.lineTo(140, 82); g.lineTo(130, 92); g.lineTo(88, 92); g.closePath(); g.fill();
    g.fillStyle = '#e8d9a0'; g.fillRect(84, 84, 3, 3);
    g.strokeRect(50, 25, 200, 100);
  },
  toy(g) {
    g.lineWidth = 3; boat(g, 150, 95, 70); g.lineWidth = 2;
    g.font = 'italic 15px Georgia, serif'; g.fillStyle = INK; g.fillText('Little Tide', 112, 120);
  },
  well(g) {
    g.beginPath(); g.ellipse(150, 70, 70, 26, 0, 0, 6.28); g.stroke(); g.beginPath(); g.ellipse(150, 70, 50, 17, 0, 0, 6.28); g.stroke();
    line(g, 80, 70, 80, 120); line(g, 220, 70, 220, 120); g.beginPath(); g.ellipse(150, 120, 70, 26, 0, 0, 3.14); g.stroke();
    wave(g, 112, 72, 76, 3);
  },
  lighthouse(g) {
    g.beginPath(); g.moveTo(130, 135); g.lineTo(140, 45); g.lineTo(160, 45); g.lineTo(170, 135); g.closePath(); g.stroke();
    g.fillStyle = OCHRE; g.beginPath(); g.moveTo(150, 20); g.quadraticCurveTo(162, 34, 150, 44); g.quadraticCurveTo(138, 34, 150, 20); g.fill();
    for (const [x, y] of [[60, 30], [90, 18], [220, 26], [250, 50], [200, 12]]) star(g, x, y, 5);
    wave(g, 20, 135, 260, 4);
  },
  wave(g) {
    g.strokeRect(10, 20, 280, 110);
    for (let k = 0; k < 3; k++) { const x = 25 + k * 28; g.strokeRect(x, 95, 20, 30); tri(g, x - 3, 95, x + 23, 95, x + 10, 82); }
    for (let k = 0; k < 3; k++) person(g, 120 + k * 16, 112 - k * 8, RED);
    g.fillStyle = INK; g.beginPath(); g.moveTo(180, 128); g.quadraticCurveTo(190, 30, 250, 40); g.quadraticCurveTo(225, 60, 240, 80); g.quadraticCurveTo(250, 110, 285, 128); g.closePath(); g.fill();
  },
  stele(g) {
    g.strokeRect(115, 10, 70, 130);
    for (let r = 0; r < 9; r++) { line(g, 125, 22 + r * 13, 160, 22 + r * 13); if (r < 8) star(g, 172, 22 + r * 13, 3.5); }
  },
  head(g) {
    g.beginPath(); g.moveTo(120, 135); g.lineTo(118, 70); g.quadraticCurveTo(120, 25, 160, 22); g.quadraticCurveTo(195, 25, 196, 62);
    g.lineTo(204, 82); g.lineTo(194, 86); g.lineTo(196, 100); g.lineTo(188, 104); g.lineTo(190, 135); g.stroke();
    line(g, 165, 58, 185, 58); line(g, 140, 42, 186, 42); g.font = '10px Georgia, serif'; g.fillStyle = INK; g.fillText('I AM AMA', 140, 38);
    wave(g, 20, 130, 80, 3);
  },
  bowl(g) {
    g.beginPath(); g.ellipse(150, 70, 90, 22, 0, 0, 6.28); g.stroke(); g.beginPath(); g.moveTo(60, 70); g.quadraticCurveTo(70, 130, 150, 130); g.quadraticCurveTo(230, 130, 240, 70); g.stroke();
    for (let k = 0; k < 9; k++) hook(g, 90 + k * 14, 62 + (k % 3) * 4);
  },
  steps(g) {
    for (let k = 0; k < 7; k++) { line(g, 40 + k * 30, 30 + k * 15, 70 + k * 30, 30 + k * 15); line(g, 70 + k * 30, 30 + k * 15, 70 + k * 30, 45 + k * 15); }
    g.strokeStyle = RED; for (let k = 0; k < 6; k++) line(g, 20, 130 - k * (6 + k * 3.2), 70, 130 - k * (6 + k * 3.2)); g.strokeStyle = INK;
    wave(g, 120, 62, 170, 3);
  },
  saltpan(g) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) g.strokeRect(30 + i * 62, 30 + j * 48, 54, 40);
    g.fillStyle = '#e9e2cf'; for (let i = 0; i < 4; i++) g.fillRect(36 + i * 62, 36, 42, 28);
    basket(g, 150, 135);
  },
  laststep(g) {
    g.beginPath(); g.moveTo(30, 60); g.lineTo(150, 60); g.lineTo(150, 90); g.lineTo(270, 90); g.stroke();
    for (let k = 0; k < 9; k++) line(g, 40 + k * 12, 64, 46 + k * 12, 84);
    wave(g, 150, 98, 120, 4); wave(g, 30, 115, 240, 4);
  },
  disc1(g) { disc(g, 1); }, disc2(g) { disc(g, 2); }, disc3(g) { disc(g, 3); },
  oar(g) {
    g.strokeRect(50, 80, 200, 30); line(g, 70, 60, 230, 92); g.beginPath(); g.ellipse(232, 92, 18, 9, 0.2, 0, 6.28); g.stroke();
    g.strokeStyle = OCHRE; g.lineWidth = 4; line(g, 120, 72, 140, 76); g.lineWidth = 2; g.strokeStyle = INK;
  },
  painting(g) {
    g.strokeStyle = RED; g.beginPath(); g.moveTo(20, 60); g.lineTo(60, 75); g.lineTo(95, 55); g.lineTo(130, 80); g.stroke(); g.strokeStyle = INK;
    for (let k = 0; k < 4; k++) person(g, 40 + k * 18, 52 - k * 3, RED);
    g.fillStyle = INK; g.beginPath(); g.moveTo(140, 130); g.quadraticCurveTo(160, 60, 200, 70); g.quadraticCurveTo(190, 100, 215, 130); g.closePath(); g.fill();
    for (let k = 0; k < 4; k++) boat(g, 220 + (k % 2) * 34, 60 + k * 18, 22);
  },
  lament(g) {
    g.fillStyle = '#c0703c'; hand(g, 90, 80); boat(g, 200, 95, 40); star(g, 200, 40, 7);
  },
  farewell(g) {
    star(g, 250, 30, 10); line(g, 30, 120, 245, 36);
    for (let k = 0; k < 5; k++) boat(g, 60 + k * 36, 118 - k * 15, 18);
    knot(g, 60, 45);
  },
  lasttally(g) {
    g.strokeRect(40, 12, 220, 126);
    for (let k = 0; k < 31; k++) { const x = 52 + (k % 16) * 12, y = 26 + Math.floor(k / 16) * 30; line(g, x, y, x, y + 20); }
    g.font = '13px Georgia, serif'; g.fillStyle = INK; g.fillText('212', 220, 70);
    wave(g, 52, 110, 196, 3); star(g, 240, 120, 6);
  },
};
function line(g, a, b, c, d) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
function tri(g, a, b, c, d, e, f) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.lineTo(e, f); g.closePath(); g.stroke(); }
function wave(g, x, y, w, n) { g.beginPath(); for (let i = 0; i <= 40; i++) { const u = i / 40; g.lineTo(x + u * w, y + Math.sin(u * Math.PI * 2 * n) * 4); } g.stroke(); }
function star(g, x, y, r) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 - Math.PI / 2, rr = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.stroke(); }
function boat(g, x, y, s) {
  g.beginPath(); g.moveTo(x - s, y - s * 0.25); g.quadraticCurveTo(x, y + s * 0.3, x + s, y - s * 0.3); g.lineTo(x + s * 0.75, y - s * 0.05); g.quadraticCurveTo(x, y + s * 0.12, x - s * 0.8, y - s * 0.05); g.closePath(); g.stroke();
  g.beginPath(); g.arc(x + s * 0.72, y - s * 0.15, 1.6, 0, 6.28); g.stroke();
  line(g, x, y - s * 0.05, x, y - s * 0.9); tri(g, x + 1, y - s * 0.85, x + 1, y - s * 0.2, x + s * 0.5, y - s * 0.25);
}
function person(g, x, y, c) { g.save(); g.strokeStyle = c; g.beginPath(); g.arc(x, y - 12, 3, 0, 6.28); g.stroke(); line(g, x, y - 9, x, y); line(g, x, y, x - 4, y + 7); line(g, x, y, x + 4, y + 7); line(g, x - 5, y - 6, x + 5, y - 6); g.restore(); }
function hook(g, x, y) { g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x, y + 4); g.arc(x + 3, y + 4, 3, Math.PI, 0, true); g.stroke(); }
function basket(g, x, y) { g.beginPath(); g.moveTo(x - 16, y - 14); g.lineTo(x - 12, y); g.lineTo(x + 12, y); g.lineTo(x + 16, y - 14); g.closePath(); g.stroke(); for (let k = -1; k <= 1; k++) line(g, x + k * 7, y - 14, x + k * 5, y); }
function hand(g, x, y) {
  g.beginPath(); g.ellipse(x, y + 14, 18, 22, 0, 0, 6.28); g.fill();
  for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x - 13 + k * 9, y - 16 + Math.abs(k - 1.5) * 4, 4, 14, 0, 0, 6.28); g.fill(); }
  g.beginPath(); g.ellipse(x + 22, y + 10, 4.5, 12, -0.8, 0, 6.28); g.fill();
}
function knot(g, x, y) {
  g.beginPath(); for (let i = 0; i <= 80; i++) { const a = i / 80 * Math.PI * 2; g.lineTo(x + Math.sin(2 * a) * 22, y + Math.sin(3 * a) * 18); } g.stroke();
}
function disc(g, part) {
  const cx = 150, cy = 75, R = 62;
  g.save(); g.globalAlpha = 0.25; g.beginPath(); g.arc(cx, cy, R, 0, 6.28); g.stroke(); g.restore();
  const seg = [[-2.6, -0.5], [-0.5, 1.4], [1.4, 3.7]][part - 1];
  g.fillStyle = 'rgba(185,138,58,0.25)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, seg[0], seg[1]); g.closePath(); g.fill(); g.stroke();
  if (part === 1) for (let k = 0; k < 8; k++) { const a = seg[0] + (k + 0.5) / 8 * (seg[1] - seg[0]); star(g, cx + Math.cos(a) * (R - 9), cy + Math.sin(a) * (R - 9), 3.5); }
  if (part === 2) for (let k = 0; k < 3; k++) { g.beginPath(); for (let i = 0; i <= 20; i++) { const a = seg[0] + 0.15 + i / 20 * (seg[1] - seg[0] - 0.3), r = 18 + k * 13 + Math.sin(i * 1.3) * 2; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } if (k === 1) { g.lineWidth = 3.5; } g.stroke(); g.lineWidth = 2; }
  if (part === 3) { g.beginPath(); g.arc(cx, cy, 5, 0, 6.28); g.stroke(); g.lineWidth = 3; line(g, cx, cy, cx + Math.cos(2.0) * R, cy + Math.sin(2.0) * R); g.lineWidth = 2; star(g, cx + Math.cos(2.0) * (R + 10), cy + Math.sin(2.0) * (R + 10), 7); }
}
const drawCache = new Map();
/** A fragment's drawing as a data URL ('' when there is no DOM, e.g. in node). */
export function drawingURL(key) {
  if (drawCache.has(key)) return drawCache.get(key);
  let url = '';
  if (typeof document !== 'undefined' && DRAW[key]) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
    try { DRAW[key](g); url = cv.toDataURL('image/png'); } catch (e) { console.error(`Story: drawing ${key} failed:`, e); }
  }
  drawCache.set(key, url);
  return url;
}

// ---------------------------------------------------------------------------------------------------------------------
// The story state
// ---------------------------------------------------------------------------------------------------------------------
export function createStory({ state, menu = null }) {
  const fmap = () => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; return state.g.found; };
  const isRead = (id) => !!fmap()['ru:' + id];
  const fns = [];
  const emit = () => { for (const f of fns) { try { f(); } catch (e) { console.error(e); } } };
  const count = () => [FRAGMENTS.filter((f) => isRead(f.id)).length, FRAGMENTS.length];
  const siteCount = (site) => { const fs = FRAGMENTS.filter((f) => f.site === site); return [fs.filter((f) => isRead(f.id)).length, fs.length]; };
  const discWhole = () => DISC.every(isRead);
  const epilogue = () => isRead('f19') && isRead('f20') && count()[0] >= EPILOGUE_NEEDS;
  const ui = typeof document !== 'undefined' ? makeCard(menu) : null;

  function rumours() {
    const out = new Set();
    for (const f of FRAGMENTS) if (isRead(f.id)) for (const s of f.hints) out.add(s);
    if (discWhole()) out.add('landing');
    return out;
  }
  function read(id) {
    const F = BY_ID[id]; if (!F) return null;
    const first = !isRead(id), discBefore = discWhole(), epiBefore = epilogue();
    if (first) { fmap()['ru:' + id] = state.g.day || 1; state.emit && state.emit('change'); state.save && state.save(); }
    const [n, total] = count();
    open(id);
    const res = { first, n, total, reveal: first && !discBefore && discWhole(), epilogue: first && !epiBefore && epilogue() };
    if (first) emit();
    return res;
  }
  function open(id) { const F = BY_ID[id]; if (F && ui) ui.show(F, count()); }
  function journalHTML() {
    const [n, total] = count();
    let h = `<div class="ru-j"><p class="ru-j-intro">${n === 0
      ? 'Divers tell of stone streets under the sea. Find the carvings the old people left and read them with E; each one you read is kept here.'
      : `You have read ${n} of ${total} things the Tavari left behind. They fit together in any order.`}</p>`;
    const rum = rumours();
    for (const sid of SITE_ORDER) {
      const S = SITES[sid], fs = FRAGMENTS.filter((f) => f.site === sid), got = fs.filter((f) => isRead(f.id));
      const known = got.length > 0 || isFoundSite(sid);
      h += `<section class="ru-j-site"><h3>${known ? esc(S.name) : rum.has(sid) ? 'A place you have heard of' : 'An unknown place'}<small>${got.length} of ${fs.length}</small></h3>`;
      if (!known) h += `<p class="ru-j-where">${rum.has(sid) ? esc(S.rumour) : 'Nothing read so far points here.'}</p>`;
      else h += `<p class="ru-j-where">${esc(S.where[0].toUpperCase() + S.where.slice(1))}.</p>`;
      h += '<div class="ru-j-frags">';
      for (const f of fs) {
        const F = BY_ID[f.id];
        if (isRead(f.id)) h += `<article class="ru-j-frag"><img alt="" src="${drawingURL(f.draw)}"><div><b>${F.n}. ${esc(f.title)}</b><i>${esc(f.what)}</i><p>${esc(f.text)}</p></div></article>`;
        else h += `<article class="ru-j-frag unk"><div><b>${F.n}. Not yet found</b></div></article>`;
      }
      h += '</div></section>';
    }
    if (epilogue()) h += `<section class="ru-j-epi"><h3>${esc(EPILOGUE.title)}</h3>${EPILOGUE.text.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`;
    else h += `<p class="ru-j-intro">${discWhole() ? 'The star disc is whole. Its line runs east, past the Lantern Cays.' : 'The story is not whole yet.'}</p>`;
    return h + '</div>';
  }
  const isFoundSite = (sid) => !!fmap()['ru-site:' + sid];
  if (state.on) state.on('load', () => emit());
  return {
    FRAGMENTS, SITES, read, open, isRead, count, siteCount, rumours, journalHTML, isFoundSite,
    close() { if (ui) ui.hide(); },
    get cardOpen() { return !!(ui && ui.isOpen); },
    get discWhole() { return discWhole(); },
    get epilogue() { return epilogue(); },
    fragment: (id) => BY_ID[id] || null,
    onChange(fn) { fns.push(fn); return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); }; },
    /** Journal page hook: { id, label, count() -> [n, total], html() }. */
    journalPage: { id: 'lost', label: 'Lost people', count: () => count(), html: () => journalHTML() },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The page: a plain card with the drawing, the text and the place it came from
// ---------------------------------------------------------------------------------------------------------------------
function makeCard(menu) {
  const css = document.createElement('style');
  css.textContent = `
.ru-card { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 48px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
  overflow: auto; background: #efe4c8; color: #3a2e1e; border-radius: 8px; padding: 18px 20px 14px; font: 15.5px/1.55 Georgia, "Times New Roman", serif;
  box-shadow: 0 10px 34px rgba(0,0,0,.45); z-index: 23; display: none; }
.ru-card h3 { margin: 0; font: 600 16px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #5d4322; }
.ru-card .ru-what { margin: 2px 0 10px; font: italic 13px Georgia, serif; color: #7a6a52; }
.ru-card img { display: block; width: 100%; max-width: 300px; margin: 0 auto 10px; aspect-ratio: 2 / 1; }
.ru-card p { margin: 0 0 10px; }
.ru-card small { display: block; font: 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a6a52; }
.ru-j { font-size: .97em; line-height: 1.5; }   /* the journal page's type scale (journal.js --u), so it grows on a big screen */
.ru-j-intro { margin: .2em 0 1em; color: #cfe3ef; }
.ru-j-site { margin: 0 0 1.2em; }
.ru-j-site h3 { margin: 0 0 .2em; font-size: 1.05em; color: #ffd27a; display: flex; justify-content: space-between; gap: 1em; }
.ru-j-site h3 small { color: #a9cbe0; font-weight: 400; font-variant-numeric: tabular-nums; }
.ru-j-where { margin: 0 0 .5em; color: #a9cbe0; font-size: .92em; }
.ru-j-frags { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 21em), 1fr)); gap: .6em; }
.ru-j-frag { display: flex; gap: .7em; background: #efe4c8; color: #3a2e1e; border-radius: 6px; padding: .6em .7em; font: .96em/1.45 Georgia, serif; }
.ru-j-frag img { width: 7em; height: 3.5em; flex: none; }
.ru-j-frag b { display: block; font: 600 .96em system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #5d4322; }
.ru-j-frag i { display: block; color: #7a6a52; font-size: .92em; margin-bottom: .25em; }
.ru-j-frag p { margin: 0; }
.ru-j-frag.unk { background: rgba(239,228,200,0.12); color: #a9cbe0; }
.ru-j-frag.unk b { color: #a9cbe0; font-weight: 400; }
.ru-j-epi { background: #efe4c8; color: #3a2e1e; border-radius: 8px; padding: .8em 1em; font: 1.03em/1.55 Georgia, serif; }
.ru-j-epi h3 { margin: 0 0 .4em; font: 600 1.03em system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #5d4322; }`;
  document.head.appendChild(css);
  const card = document.createElement('div'); card.className = 'ru-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'false');
  document.body.appendChild(card);
  let open = false, suspended = false;
  // While the page is up the pause menu stands aside (menu.suspend, as the journal does), so Esc puts the page away.
  const hide = () => { card.style.display = 'none'; open = false; if (menu && suspended) { menu.suspend = false; suspended = false; } };
  card.addEventListener('pointerdown', (e) => { e.stopPropagation(); hide(); });
  window.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.code === 'Escape' || e.code === 'Enter') { hide(); e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  return {
    show(F, [n, total]) {
      const S = SITES[F.site];
      card.innerHTML = `<h3>${esc(F.title)}</h3><div class="ru-what">${esc(F.what)}, ${esc(S.short)}</div><img alt="" src="${drawingURL(F.draw)}"><p>${esc(F.text)}</p>`
        + `<small>Fragment ${F.n} of ${total} · you have read ${n}. Click, or press Esc or E, to put it away. The journal keeps a copy under Lost people.</small>`;
      card.style.display = 'block'; open = true;
      if (menu && !menu.suspend && !menu.isOpen) { menu.suspend = true; suspended = true; }
    },
    hide,
    get isOpen() { return open; },
  };
}
