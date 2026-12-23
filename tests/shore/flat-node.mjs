// What the ebb leaves on the flats (tide-flat.js): where the ground's shader does the work, and that it does none over covered ground. Node only:
//   node tests/shore/flat-node.mjs
import { flatRuns, flatFrag, flatSheen, FLAT_LOOK as L } from '../../tide-flat.js';
import { TIDE_SEA } from '../../sealevel.js';
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${i ? '  (' + i + ')' : ''}`); if (!c) fails++; };
const lo = -1.15 * TIDE_SEA.share, hs = []; for (let h = -3; h < 3; h += 0.05) hs.push(h);
ok('high water and the mean sea: nothing runs anywhere', [0.52, 0.2, 0, -0.02].every((y) => hs.every((h) => !flatRuns(h, y))));
ok('ground under more than a film of water: nothing runs at any level of the sea', [-0.1, -0.3, lo].every((y) => hs.filter((h) => h <= y + L.thin[0]).every((h) => !flatRuns(h, y))));
ok('low springs: the reef flat (-0.35 m) and the mud (-0.1 m) have it, the dunes (2 m) do not', flatRuns(-0.35, lo) && flatRuns(-0.1, lo) && !flatRuns(2, lo));
const g = flatFrag({ tex: 'uTex' }), body = g.slice(g.indexOf('{')), bal = (s) => [...s].reduce((n, c) => n + (c === '{' || c === '(' ? 1 : c === '}' || c === ')' ? -1 : 0), 0);
ok('its two texture reads stand inside the test, none outside', (g.match(/texture\w*\(/g) || []).length === 2 && !/texture/.test(g.slice(0, g.indexOf('if (uTwSea <'))) && g.indexOf('textureGrad') > g.indexOf('if (tfF > 0.004'));
ok('the text is whole: brackets close, no bare whole numbers in vectors, no NaN', bal(g) === 0 && bal(flatSheen()) === 0 && !/NaN|undefined/.test(g + flatSheen()) && !/vec[234]\((-?\d+)[,)]/.test(body));
ok('marks stay put when the origin moves (whole numbers in 4096 m)', [...L.k, L.crest, ...L.run].flat().every(Number.isInteger));
TIDE_SEA.on = false; ok('tide switched off: no text in the shader', !/if|texture/.test(flatFrag({ tex: 'uTex' })) && flatSheen() === ''); TIDE_SEA.on = true;
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
