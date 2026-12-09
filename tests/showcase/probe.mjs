// Showcase review probe: depth profiles round each reef island and what the reef, coral and life modules report.
//   node --import ./tests/zone/on-index.mjs tests/showcase/probe.mjs
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'play=1&mute=1&hour=12');
h.page.setDefaultTimeout(600000);
const r = await h.ev(async () => {
  const tw = window.__tw, W = tw.world, out = {};
  const { ISLANDS } = await import('/atlas.js');
  for (const id of ['home', 'atoll', 'cays']) {
    const I = ISLANDS.find((q) => q.id === id); out[id] = {};
    for (let b = 0; b < 8; b++) { const th = b * Math.PI / 4, row = [];
      for (let r = 60; r <= 900; r += 30) row.push(Math.round(-W.groundAt(I.x + Math.sin(th) * r, I.z + Math.cos(th) * r) * 10) / 10);
      out[id][b * 45] = row.join(' '); }
  }
  out.keys = { world: Object.keys(W).join(','), corals: Object.keys(tw.corals || {}).join(','), reefSites: Object.keys(tw.reefSites || {}).join(','), reefLife: Object.keys(tw.reefLife || {}).join(','), life: Object.keys(tw.life || {}).join(','), critters: Object.keys(tw.critters || {}).join(','), birds: Object.keys(tw.birds || {}).join(','), schools: Object.keys(tw.schools || {}).join(','), pelagic: Object.keys(tw.pelagic || {}).join(','), sharks: Object.keys(tw.sharks || {}).join(','), encounters: Object.keys(tw.encounters || {}).join(','), ocean: Object.keys(tw.ocean).join(','), weather: Object.keys(tw.weather).join(','), dive: Object.keys(tw.dive).join(','), landlife: Object.keys(tw.landlife || {}).join(','), kelp: Object.keys(tw.kelp || {}).join(','), wrecks: Object.keys(tw.wrecks || {}).join(','), seafloor: Object.keys(tw.seafloor || {}).join(','), bluewater: Object.keys(tw.bluewater || {}).join(',') };
  try { out.spots = JSON.stringify(tw.corals.spots ?? tw.corals.sites ?? null); } catch (e) { out.spots = String(e); }
  try { out.wstats = JSON.stringify(W.stats); } catch (e) {}
  out.boat = [tw.boat.position.x, tw.boat.position.z, tw.boat.heading];
  return out;
});
console.log(JSON.stringify(r, null, 1));
await h.close();
