// Climate: share of time each kind of weather is overhead, per place, over 60 game days (pure function of the clock).
const wx = __tw.weather, places = { home: [0, 0], 'Palm Ring': [1900, -1300], Emberpeak: [-2700, 1500], Gullhaven: [-1600, -3300], 'Lantern Cays': [4300, -300], 'Stillwater Rock (west)': [-4300, -1900], 'far west': [-6500, 0], Whalebone: [700, 5700] };
const out = {};
for (const [name, [x, z]] of Object.entries(places)) {
  const c = { calm: 0, breezy: 0, squall: 0, storm: 0, fog: 0 }; let n = 0;
  for (let T = 0; T < 60 * 1200; T += 15) { c[wx.at(x, z, T).kind]++; n++; }
  out[name] = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round(v / n * 1000) / 10]));
  out[name].storminess = Math.round(wx.at(x, z, 0).storminess * 100) / 100;
}
// The first two game days at home, one letter per game half-hour (25 s): c b s S f.
let line = '';
for (let T = 420; T < 420 + 2400; T += 25) line += { calm: 'c', breezy: 'b', squall: 's', storm: 'S', fog: 'f' }[wx.at(0, 0, T).kind];
// How long an episode of non-calm weather lasts at home, and the gaps between (seconds).
let ep = [], cur = 0;
for (let T = 0; T < 60 * 1200; T += 5) { const k = wx.at(0, 0, T).kind !== 'calm'; if (k) cur += 5; else if (cur) { ep.push(cur); cur = 0; } }
ep.sort((a, b) => a - b);
return { out, homeFirstTwoDays: line, homeEpisodes: ep.length, medianEpisodeS: ep[ep.length >> 1], longestS: ep[ep.length - 1] };
