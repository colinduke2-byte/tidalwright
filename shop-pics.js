// Tidewright: small pictures for the shop lists. Goods and the kinds of boat part are flat drawings in the map's style (one dark
// outline, two tones), written here as SVG; the boats' pictures are in boat-pictures.js, made from their own models by
// tools/boat-pictures.mjs; a fish's picture is her journal portrait (journal.js fishPicture). All decoration: the names stay in the text.
//
//   goodPic('mangoes'), slotPic('rig')   -> an <i class="sh-pic">...</i>, or '' when there is none
//   fishPic('snapper')                   -> the journal's portrait of her, or her outline until it is drawn
//   boatPic('ketch')                     -> an <img class="sh-boat">, filled in when boat-pictures.js has loaded
const D = '#0b2738', L = `stroke="${D}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"`;
const p = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${L} ${more}/>`;
const line = (d, col, w = 1.6) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${L}/>`;
const shine = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity=".45"/>`;
const leaf = (x, y, a, col = '#5fa862') => `<path transform="translate(${x} ${y}) rotate(${a})" d="M0 0q3.4-3.6 8 0q-4.6 3.6-8 0z" fill="${col}" ${L}/>`;
const basket = (col, hi, r = 5.4) => dot(13, 17.5, r, col) + dot(27, 17.5, r, col) + dot(20, 13.6, r + 0.5, hi) + shine(18.3, 11.6, 1.5) + leaf(22, 8.6, -28)
  + p('M6 20h28l-3.4 13q-.4 1.6-2 1.6H11.4q-1.600 0-2-1.600z', '#c98f4e') + line('M8 25h24M9.200 29.800h21.600M14 20.800l1.400 13M20 20.800v13M26 20.800l-1.400 13', '#8f5f2e', 1.2);
const sack = (top, grains) => p('M11 14q-6 12-3 20.500q12 2.500 24 0q3-8.500-3-20.500z', '#d9b884') + p('M9.500 13.500q10.500-5 21 0q-1 3.600-10.500 3.600t-10.500-3.600z', top) + grains + line('M12.500 21q-2 6-1 10.500', '#b08c58', 1.3);
const pouch = (inside) => p('M12 15q-7 9-3.500 17q11.500 4.500 23 0q3.500-8-3.500-17z', '#b9865a') + p('M11 9q9 3.500 18 0l-1 6.500q-8 2.500-16 0z', '#cfa071') + line('M11.500 15.500q8.500 3 17 0', '#ffd27a', 2) + inside;
const jug = (body, stop) => p('M14 13h12l1.500 4.500q5 4 4 11t-6 7h-11q-5 0-6-7t4-11z', body) + stop + line('M28 17q6.500-.5 6.300 5t-3.300 5.500', D, 4.200) + line('M28 17q6.500-.5 6.300 5t-3.300 5.500', body, 2) + line('M12.500 20q-2 3.500-1.500 7.500', '#fff', 1.6);
const fish = (back, belly) => p('M4 21q9-9.500 21-5q3 1.200 5 3.500l6-5q1.200 6.500 0 13l-6-4.500q-2 2.300-5 3.500q-12 4.500-21-5.500z', belly) + `<path d="M5.500 20.400q9-8 19.500-4q3 1.200 5 3.500q-12-2-24.500.5z" fill="${back}"/>` + `<circle cx="10.500" cy="19.500" r="1.300" fill="${D}"/>` + line('M15.500 16.800q2 4 0 8.400', D, 1.1);
const stalks = (a, b, tie) => p('M9 33L14 7l4 0-2 26z', a) + p('M16 33l2-28 4.500 0 1 28z', b) + p('M23.500 33L23 7l4.500 .5L31 33z', a) + p('M9.500 20.500q10.500 3 20.500 0l.6 4.500q-11 3-22 0z', tie);
const GOODS = {
  mullet: () => fish('#b9803c', '#e6b469') + line('M20 9.500q-2-2 0-4t0-4', '#a9cbe0', 1.4),
  saltfish: () => fish('#aebcc2', '#eef0ea') + `<g fill="#fff"><circle cx="16" cy="31" r="1.200"/><circle cx="22" cy="33" r="1.200"/><circle cx="27" cy="30.500" r="1.200"/></g>`,
  breadfruit: () => basket('#8fae4a', '#a9c65c', 6), mangoes: () => basket('#ef9a3d', '#f4b04c'), limes: () => basket('#79b64a', '#97cc5c', 4.8),
  ginger: () => p('M7 25q-2-6 4-6.500q1-7 6.500-5.500q3 1 2.500 5q5-3.500 8.500.5q2 2.500-.5 5q6 .5 5 5t-6.500 3.500q-9 3.500-13-1q-5.500 1.500-6.500-6z', '#dcb27a') + line('M12 22.500q2 .8 4-.5M22 27q2.500 1 4.500-.5M19 19.500q1.500 1 3 .5', '#a97f48', 1.3),
  coffee: () => sack('#6a4326', dot(15, 13.200, 1.900, '#7c5130') + dot(20.500, 14.200, 1.900, '#7c5130') + dot(25.500, 13, 1.900, '#7c5130')),
  nutmeg: () => pouch(p('M20 29.500q-5-1-4.500-5t4.500-4.500q5 .5 4.500 4.500t-4.500 5z', '#8a5a36') + line('M18 23q2 3 1 5', '#c98f4e', 1.2)),
  cacao: () => sack('#4e2f22', p('M12 13.500q8-7 17-1.500q-8 5.500-17 1.500z', '#c2683a') + line('M14.500 13q6-3.500 12-1', '#8a4424', 1.1)),
  coconuts: () => dot(13.500, 22.500, 8, '#7c5836') + dot(27, 23, 7.800, '#8a6440') + dot(20.500, 13.500, 7.600, '#93703f') + `<g fill="${D}"><circle cx="19" cy="11.500" r="1"/><circle cx="22" cy="11.500" r="1"/><circle cx="20.500" cy="14" r="1"/></g>` + line('M6.500 27q14 6 27.500 0', '#e9d7a8', 2),
  cocowater: () => jug('#cfe6e4', p('M16 8h8v5h-8z', '#b9865a')), cocoatea: () => jug('#b86f4a', p('M13 9.500q7-4.500 14 0v3.500H13z', '#d99468')),
  salt: () => sack('#f6fafb', shine(16, 12.500, 1.200) + shine(22, 13.500, 1.200)),
  coir: () => p('M20 8q14 0 14 12.500T20 33 6 20.500 20 8zm0 8.500q-5 0-5 4t5 4 5-4-5-4z', '#d2a566', 'fill-rule="evenodd"') + line('M9.500 20.500q0-9 10.500-9t10.500 9-10.500 9', '#97713a', 1.3) + line('M27 30q5 2 7 4.500', D, 4) + line('M27 30q5 2 7 4.500', '#d2a566', 2),
  baskets: () => p('M9 11h22l-2.500 9h-17z', '#e0b878') + p('M5 18h30l-4 15.500H9z', '#cf9c58') + line('M7 23h26M8.200 28h23.600M14 19l1.500 14M20 19v14M26 19l-1.500 14', '#936a34', 1.2),
  planks: () => p('M4 25l24-5 8 3.500-24 6z', '#d8a566') + p('M4 25v4l8 5v-4.500zM12 29.500v4.500l24-6v-4.500z', '#b07c42') + p('M5 17l24-5 7 3.500-23 6z', '#e4b678') + p('M5 17v4l8 4.500v-4zM13 21.500v4l23-6v-4z', '#b98a4c') + line('M23 13.500l7 4v11', '#8fb0c0', 2),
  sailcloth: () => p('M8 13q-3 1-3 4.500t3 4.500h20v-9z', '#e8dfca') + p('M28 11q5 0 5 6t-5 6-5-6 5-6z', '#f6efdf') + line('M28 14q2.500 0 2.500 3T28 20', '#b8aa8a', 1.3) + p('M8 22v11q10-3 20 0V22.800z', '#f6efdf') + line('M11 27q8-2 14 0', '#d9694e', 1.8),
  pins: () => pouch(line('M16 21l2 9M20 20v10M24 21l-2 9', D, 4) + line('M16 21l2 9M20 20v10M24 21l-2 9', '#dca04a', 2)),
  adze: () => p('M18 13l4 .5-2 21.500h-5z', '#b98350') + p('M9 8q12-2.500 21 1.500 2.500 6-1 11-1-6-5.500-7.500L10 13z', '#b9c9d2') + line('M29.500 11q1 4-.8 7.500', '#fff', 1.4),
  pot: () => p('M8 17q-4 17 7 17.500h10q11-.5 7-17.500z', '#bd6a45') + p('M6.500 13.500h27v4h-27z', '#cf8059') + p('M12 13.500q8-7 16 0z', '#cf8059') + dot(20, 8.500, 1.700, '#cf8059') + line('M11.500 21q-1 5 1.500 8.500', '#eab094', 1.7),
  fevergrass: () => stalks('#9fb45c', '#b7c872', '#d9b884'),
  sheepskin: () => p('M9 12q11-3 22 0v17q-11 3-22 0z', '#efe6d2') + p('M9 12q5 2 5 8.500T9 29q-4-2-4-8.500T9 12z', '#d3a577') + line('M8.500 16q2.500 1 2.500 4.500T8.500 25', '#8f6438', 1.3) + line('M19 15q2 2 4 0t4 0M18 20.500q2 2 4 0t5 0M19 26q2 2 4 0t4 0', '#cbbd9f', 1.4),
  copper: () => p('M5 27l17-6 13 4-17 7z', '#a85a34') + p('M5 21.500l17-6 13 4-17 7z', '#c97546') + p('M5 16l17-6 13 4-17 7z', '#e39a68') + line('M11 16l11-3.800M17 18.500l12-4.500', '#f7c49c', 1.3),
  hooks: () => line('M15 7v17q0 8 6.500 8t6.500-8l-3 3M28 24l2.500 3', D, 4.600) + line('M15 7v17q0 8 6.500 8t6.500-8l-3 3M28 24l2.500 3', '#c4d3da', 2) + dot(15, 7, 2.200, '#c4d3da'),
  lampoil: () => p('M11 14h18v20H11z', '#c98f4e') + p('M14 9h9l2 5H13z', '#dca04a') + line('M25 10l7-3', D, 4) + line('M25 10l7-3', '#dca04a', 1.800) + p('M20 18q5 5.500 0 10-5-4.500 0-10z', '#ffe1a0'),
  iron: () => p('M4 27l4-6h13l4 6z', '#7f919c') + p('M17 27l4-6h11l4 6z', '#8fa2ad') + p('M10 20l4-6h13l4 6z', '#a9bac4') + line('M15 16h11', '#dfe9ee', 1.400),
  ice: () => p('M7 16l12-6 14 5v14l-13 6-13-6z', '#a9dcec') + p('M7 16l12-6 14 5-13 6z', '#e4f7fb') + line('M20 21v13', '#5fa6bd', 1.400) + line('M11 21l4 7', '#fff', 1.500),
  honey: () => p('M12 13h16q4 3 4 10t-4 11H12q-4-4-4-11t4-10z', '#eaa63a') + p('M11 8.500h18V13H11z', '#f1e3c2') + p('M13 20h14v8H13z', '#fff0c8') + line('M11 17q-1.500 3-1.300 7', '#ffdf9a', 1.500),
  wick: () => p('M20 9q12 0 12 11.500T20 32 8 20.500 20 9zm0 8q-4 0-4 3.500t4 3.500 4-3.500-4-3.500z', '#f1e3c2', 'fill-rule="evenodd"') + line('M11.500 20.500q0-8 8.500-8t8.500 8-8.500 8', '#c9b48a', 1.300) + line('M29 28l6 5', D, 4) + line('M29 28l6 5', '#f1e3c2', 2),
  lampglass: () => p('M16 5h8v7q7 4 7 11t-5 11H14q-5-4-5-11t7-11z', '#cfeaf0') + line('M13.500 18q-1.600 3-1 8', '#fff', 1.800) + line('M15 31h10', '#7fb4c4', 1.400),
  stone: () => p('M4 23h15v10H4zM19 23h17v10H19zM11 13h17v10H11z', '#b3b0a4') + line('M14 16h7M7 26h5M23 26h6', '#dbd8cb', 1.400),
  tiles: () => p('M6 26h28v6H6z', '#b4583c') + p('M6 19h28v6.500H6z', '#c96a49') + p('M6 12h28v6.500H6z', '#dc8260') + line('M15 12v20M25 12v20', D, 1.200),
  oars: () => line('M10 33L26 10', D, 4.600) + line('M10 33L26 10', '#d8a566', 2.400) + line('M30 33L14 10', D, 4.600) + line('M30 33L14 10', '#e4b678', 2.400) + p('M24 13l5-8 4.500 3-5.500 8zM16 13l-5-8-4.500 3 5.500 8z', '#e4b678'),
  mat: () => p('M5 13h30v17H5z', '#c9b76a') + line('M5 18.500h30M5 24.500h30', '#93803c', 1.200) + line('M11 13v5.500M23 13v5.500M17 18.500v6M29 18.500v6M11 24.500V30M23 24.500V30', '#93803c', 1.200) + line('M5 16h-2M5 21h-2M5 27h-2M35 16h2M35 21h2M35 27h2', '#c9b76a', 1.400),
  kelp: () => p('M18 35q-9-8-4-15t0-15q8 7 5.500 15T22 35z', '#7f8f3c') + p('M22 35q-2-8 3-13t2-13q7 7 4 14t-4 12z', '#97a84a') + line('M15.500 10q3 5 1 11t2 11', '#b9c86e', 1.200),
};
// the passing ships' goods (traders.js) by the nearest picture here
const LIKE = { lampoil: 'lampoil', irontools: 'iron', ironfittings: 'iron', ironfastenings: 'iron', smokedmullet: 'mullet', driedfish: 'saltfish', driedsprats: 'saltfish', curingsalt: 'salt', coarsesalt: 'salt',
  nettwine: 'coir', coircord: 'coir', palmmatting: 'mat', glazedjars: 'cocowater', canebaskets: 'baskets', hardwoodpoles: 'planks', soundtimber: 'planks', sawntimber: 'planks', oarblanks: 'oars',
  flatwick: 'wick', dressedstone: 'stone', firedtiles: 'tiles', driedkelp: 'kelp' };
const SLOT = {
  hull: () => p('M4 15h32q-3 13-15 14H15Q6 27 4 15z', '#c97546') + p('M4 15h32l-.8 4H4.800z', '#f1e3c2') + p('M17 29h6v5h-6z', '#8a5a36'),
  rig: () => p('M21 6q11 11 11 21H21z', '#f6efdf') + p('M17.500 10v17H7q2-10 10.500-17z', '#e9694e') + line('M19.200 4v29', D, 3.600) + line('M19.200 4v29', '#c98f4e', 1.800) + p('M7 30h26l-3 4.500H10z', '#8a5a36'),
  deck: () => p('M5 12h30v18H5z', '#d8a566') + line('M5 18h30M5 24h30M16 12v6M26 18v6M13 24v6', '#97713a', 1.3) + p('M9.500 14.500q10.500 3.500 21 0q1.500 3.600-2 4.200l-4.500.6v3.700h3v3H13v-3h3v-3.700l-4.500-.6q-3.500-.6-2-4.200z', '#c4d3da'),
  cabin: () => p('M13 15h14l2 14H11z', '#ffe1a0') + p('M11 11h18v4H11zM10 29h20v4H10z', '#c98f4e') + line('M15 11q0-6 5-6t5 6', D, 3.400) + line('M15 11q0-6 5-6t5 6', '#c98f4e', 1.600) + p('M20 18.500q4 4 0 8-4-4 0-8z', '#ff9a4a'),
  work: () => p('M8 15h24l-3 18H11z', '#4f93a8') + p('M6 11.500h28V16H6z', '#7fc0cf') + `<path d="M12 24q5-4.500 11 0l3.500-2.500v5L23 24q-6 4.500-11 0z" fill="#f6efdf"/>`,
};
// the market's gear rows, in the same hand: rods and bags, bait and lures, nets, dive and spear gear, lamps, kits, charts
const small = (x, y, s, inner) => `<g transform="translate(${x} ${y}) scale(${s})">${inner}</g>`;
const TOOL = {
  rod: () => line('M7 34L33 6', D, 4.4) + line('M7 34L33 6', '#c98f4e', 2) + line('M33 6q3 9-1 17v5q-1 3-4 2', '#dfe9ee', 1.2) + dot(13.5, 27, 4, '#7f919c') + line('M7 34l4-4.300', '#6b4a32', 3),
  bag: () => p('M9 16h22l3 17q-14 4-28 0z', '#a8743f') + p('M9 16q11 12 22 0l-2-3H11z', '#cf9a5a') + line('M13 14q0-9 7-9t7 9', '#6b4a32', 2.4) + dot(20, 22, 1.8, '#ffd27a'),
  livebait: () => small(3, 6, 0.85, fish('#8fb4c4', '#e3eef0')),
  squid: () => p('M20 4q9 8 6.500 19h-13Q11 12 20 4z', '#e8b3a8') + line('M15 23q-2 5 0 11M18.500 23q1 6-1 12M22 23q-1 6 1.500 12M25.500 23q2 5 .5 10', D, 3.4) + line('M15 23q-2 5 0 11M18.500 23q1 6-1 12M22 23q-1 6 1.500 12M25.500 23q2 5 .5 10', '#e8b3a8', 1.6) + dot(17.5, 18, 1.4, '#fff') + dot(23, 18, 1.4, '#fff'),
  shrimp: () => p('M32 14q-9-10-19-4t-5 14q3 6 10 8l2-4q-6-2-7-6t4-7q7-3 11 3z', '#ef9a7a') + line('M31 14q4 1 5 6M30 11q5-3 7-1', '#ef9a7a', 1.4) + dot(28.5, 14, 1.3, D),
  crab: () => line('M12 24L5 30M15 27l-4 8M28 24l7 6M25 27l4 8M11 20q-6-2-5-9M29 20q6-2 5-9', D, 3.6) + line('M12 24L5 30M15 27l-4 8M28 24l7 6M25 27l4 8M11 20q-6-2-5-9M29 20q6-2 5-9', '#d96a45', 1.6) + p('M9 22q2-10 11-10t11 10q-3 8-11 8t-11-8z', '#d96a45') + dot(16, 17, 1.3, D) + dot(24, 17, 1.3, D),
  cutbait: () => p('M7 14l20-3 6 8-22 5z', '#e8d0c0') + p('M11 24l22-5-3 10-18 4z', '#c96a62') + line('M13 16l14-2', '#fff', 1.3),
  worm: () => line('M7 29q3-12 9-7t9 0 8-11', D, 6.4) + line('M7 29q3-12 9-7t9 0 8-11', '#d98a72', 3.800),
  hook: () => line('M19 6v19q0 8 7 8t7-8l-3.500 3', D, 4.600) + line('M19 6v19q0 8 7 8t7-8l-3.500 3', '#c4d3da', 2) + dot(19, 6, 2.400, '#c4d3da') + line('M19 14q-7 2-10 8M19 20q-5 1-7 6', '#f1e3c2', 1.6),
  soft: () => p('M6 20q8-10 20-4l8-4q2 8-2 14-3-4-6-4-10 10-20-2z', '#9fd48c') + dot(12, 19, 1.5, D) + line('M16 17q2 4 0 7M21 17q2 3.500 0 7', '#5f9a62', 1.3),
  plug: () => p('M5 19q10-11 24-3 5 3 6 4-9 11-22 8-7-2-8-9z', '#e9694e') + p('M5 19q10-11 24-3l-2 3q-12-5-22 0z', '#ffe1a0') + dot(11, 19, 2, '#fff') + dot(11, 19, 0.8, D) + line('M17 29q0 6 4 5M29 26q1 5 5 3', '#c4d3da', 1.8),
  spoon: () => p('M11 9q11-5 17 7t1 18q-11 3-16-9t-2-16z', '#c4d3da') + line('M15 12q8 3 10 17', '#fff', 1.800) + dot(12.500, 9, 2, '#7f919c') + line('M28 33q2 5 6 1', '#c4d3da', 1.8),
  skirt: () => p('M14 8q6-5 12 0l1 9H13z', '#dfe9ee') + p('M13 17h14l6 17-6-4-3 6-4-6-4 6-3-6-6 4z', '#e9694e') + dot(20, 12, 2, D),
  teaser: () => line('M20 3v34', '#c4d3da', 1.4) + p('M20 8l8 5-8 5-8-5z', '#ffd27a') + p('M20 19l8 5-8 5-8-5z', '#c4d3da') + dot(20, 33, 3, '#e9694e'),
  bucket: () => p('M10 15h20l-3 20H13z', '#7f919c') + p('M8 12h24v4H8z', '#a9bac4') + line('M11 12q9-14 18 0', D, 2) + small(12, 14, 0.4, fish('#b9803c', '#e6b469')),
  net: () => `<path d="M7 20q13-10 26 0-2 15-13 16Q9 35 7 20z" fill="#e2d2a6" fill-opacity=".25" ${L}/>` + line('M9.500 24q10.500 6 21 0M13 30q7 4 14 0M13 17.500q1 10 7 18M27 17.500q-1 10-7 18M20 15.500v20', '#e2d2a6', 1.1) + line('M20 15V4', D, 4) + line('M20 15V4', '#c98f4e', 1.800),
  gaff: () => line('M8 34L27 11', D, 4.600) + line('M8 34L27 11', '#c98f4e', 2.4) + line('M27 11q5-7 8-1t-4 9', D, 4.200) + line('M27 11q5-7 8-1t-4 9', '#c4d3da', 2),
  fins: () => p('M12 4h6l3 14 4 16q-10 4-18 0l3-16z', '#4f93a8') + line('M12 22l-1 10M18 22l1 10', '#a9dcec', 1.3) + p('M25 8h5l1 10 4 14q-5 2-10 1', '#3f7f94'),
  lungs: () => p('M18 12q-9 2-11 14t4 8 7-8zM22 12q9 2 11 14t-4 8-7-8z', '#e8a0a0') + line('M20 5v12l-3 3M20 17l3 3', '#c4d3da', 2),
  divelight: () => p('M6 17h15v9H6z', '#4f93a8') + p('M21 14l7-2v19l-7-2z', '#7fc0cf') + line('M31 15l5-4M32 21.500h5M31 28l5 4', '#ffe1a0', 2),
  tank: () => p('M13 12q7-5 14 0v22q-7 3-14 0z', '#ffd27a') + p('M17 5h6v5h-6z', '#7f919c') + line('M13 19h14M23 7q9 1 8 12t-7 8', D, 1.8),
  speargun: () => line('M4 26L36 10', D, 3.6) + line('M4 26L36 10', '#c4d3da', 1.4) + p('M7 27l19-9 2 4-19 9z', '#b98350') + p('M10 29l5-2 1 8-5 1z', '#8a5a36') + p('M36 10l-7 0 3 6z', '#c4d3da'),
  spearpoint: () => line('M7 33L27 13', D, 4.600) + line('M7 33L27 13', '#c4d3da', 2.2) + p('M35 5l-3 13-4-5-5-4z', '#dfe9ee'),
  float: () => p('M20 5q10 8 8 19-3 7-8 7t-8-7q-2-11 8-19z', '#e9694e') + p('M12.500 20h15l-.5 4h-14z', '#f1e3c2') + line('M20 31q4 3-2 5t-9 0', '#e2d2a6', 1.6),
  lamp: () => p('M13 14h14v17H13z', '#ffe1a0') + p('M10 9h20v5H10zM10 31h20v5H10z', '#c98f4e') + line('M16 9q0-6 4-6t4 6M17 14v17M23 14v17', D, 1.8),
  kit: () => p('M5 15h30v19H5z', '#c97546') + p('M5 15h30v6H5z', '#e39a68') + line('M15 14v-5h10v5', D, 2.4) + p('M17 18h6v7h-6z', '#ffd27a'),
  chart: () => p('M6 9l9 3 10-3 9 3v20l-9-3-10 3-9-3z', '#efe6d2') + line('M15 12v20M25 9v20', '#b8aa8a', 1.1) + p('M17 20q4-5 8-1t-2 6-6-5z', '#9fb45c') + line('M9 26l4-3M28 17l4 3M32 17l-4 3', '#c2683a', 1.6),
  camera: () => p('M5 13h30v20H5z', '#4a5a66') + p('M11 8h9v5h-9z', '#7f919c') + dot(21, 23, 7.5, '#c4d3da') + dot(21, 23, 4, '#27465a') + shine(19.5, 21.5, 1.4) + dot(31, 17, 1.5, '#ffd27a'),
  liftbag: () => p('M20 4q14 2 12 15-2 8-12 9-10-1-12-9Q6 6 20 4z', '#e9a23d') + line('M12 24l8 9 8-9M20 28v5', '#e2d2a6', 1.5) + p('M15 33h10v5H15z', '#7f919c'),
  tow: () => p('M5 28l20-8 9 5-20 9z', '#5f6f78') + dot(30, 23, 4.500, '#7f919c') + line('M6 27L3 12', '#e2d2a6', 1.8),
  cat: () => p('M10 17l-1-11 8 6q3-1 6 0l8-6-1 11q3 8-2 13t-8 5-8-5-2-13z', '#d8a566') + `<g fill="${D}"><circle cx="15.500" cy="21" r="1.600"/><circle cx="24.500" cy="21" r="1.600"/><path d="M18 26h4l-2 2.500z"/></g>`,
  parrot: () => p('M15 6q12-1 13 11t-4 17h-6q-8-6-9-15t6-13z', '#4fb06a') + p('M14 9q-9 1-8 9 4-3 7-1z', '#ffd27a') + p('M20 17q9 4 6 15-8-4-6-15z', '#3f7f94') + dot(18, 11.5, 1.6, D),
  herbs: () => leaf(20, 28, -90, '#5fa862') + leaf(19, 30, -135) + leaf(21, 30, -45) + leaf(18, 22, -160, '#97cc5c') + leaf(22, 22, -20, '#97cc5c') + line('M20 36V13', '#5fa862', 2),
  pepper: () => pouch(`<g fill="${D}"><circle cx="17" cy="23" r="1.800"/><circle cx="22.500" cy="22" r="1.800"/><circle cx="20" cy="27" r="1.800"/></g>`),
  tomato: () => dot(20, 22, 12, '#e9694e') + shine(15.5, 18, 2.4) + leaf(20, 10, -160) + leaf(20, 10, -20),
};
const PANTRY_PIC = { lime: 'limes', coconut: 'coconuts', breadfruit: 'breadfruit', mango: 'mangoes', ginger: 'ginger', salt: 'salt', ice: 'ice', honey: 'honey', seaweed: 'kelp' };
const made = new Map();   // drawn once, kept as a string
function pic(set, key, id) {
  const k = key + id; let s = made.get(k); if (s != null) return s;
  s = set[id] ? `<i class="sh-pic" aria-hidden="true"><svg viewBox="0 0 40 40">${set[id]()}</svg></i>` : ''; made.set(k, s); return s;
}
export const goodPic = (id) => pic(GOODS, 'g:', LIKE[id] || id);
export const slotPic = (kind) => pic(SLOT, 's:', kind);
export const toolPic = (id) => pic(TOOL, 't:', id);
export const pantryPic = (id) => (PANTRY_PIC[id] ? goodPic(PANTRY_PIC[id]) : toolPic(id));
export const TOOL_PICS = Object.keys(TOOL);
// which drawing stands for a tackle shop item (tackle.js): by its id first, then by its group
const BAIT = { 'live-sardine': 'livebait', 'sand-eel': 'livebait', 'live-squid': 'squid', 'live-shrimp': 'shrimp', 'live-crab': 'crab', 'hermit-crab': 'crab', sandworm: 'worm', sabiki: 'hook',
  bait: 'float', glow: 'squid', 'octopus-skirt': 'squid', teaser: 'teaser', chum: 'bucket', gaff: 'gaff' };
const BAIT_GROUP = { live: 'livebait', cut: 'cutbait', gathered: 'worm', soft: 'soft', hard: 'plug', metal: 'spoon', troll: 'skirt', nets: 'net' };
export const tacklePic = (x) => toolPic(BAIT[x.id] || BAIT_GROUP[x.group] || (x.id.startsWith('net') ? 'net' : 'hook'));
export const GOOD_PICS = Object.keys(GOODS), SLOT_PICS = Object.keys(SLOT);

// journal.js hands its portraits in (it is the one with the species' models), so the shops do not have to load it
let portraits = null;
export const setPortraits = (fn) => { portraits = fn; };
export function fishPic(id) { const h = portraits && id ? portraits(id) : ''; return h ? `<i class="sh-pic fish" data-fishpic="${id}" aria-hidden="true">${h}</i>` : ''; }

let boats = null, asked = false;
export function boatPic(id) {
  if (!boats && !asked) { asked = true; import('./boat-pictures.js').then((m) => { boats = m.BOAT_PICTURES; for (const e of document.querySelectorAll('.sh-boat[data-boat]')) if (boats[e.dataset.boat]) e.src = boats[e.dataset.boat]; else e.remove(); }, () => { for (const e of document.querySelectorAll('.sh-boat')) e.remove(); boats = {}; }); }
  if (boats && !boats[id]) return '';
  return `<img class="sh-boat" data-boat="${id}" alt="" src="${boats ? boats[id] : 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA='}">`;   // (a clear pixel holds her place until the pictures are in, so the cards do not jump)
}
