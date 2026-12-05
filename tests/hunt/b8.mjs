import { pre as p0 } from './b4.mjs';
export const pre = p0 + `const sternZ = [-3.6, -4.6, -6.2, -8.0];`;
export const scenes = [


  { name: 'fix-trader-night', js: `sea('calm', 22.5, 3); park(0); nearTrader(0, 26, 6); return 1;` },
  { name: 'fix-trader-low', js: `sea('breezy', 11, 3); park(1); nearTrader(1, 40, 2.5, 0, 40); return __tw.town.sails[1];` },
];
