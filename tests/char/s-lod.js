// near row: four palettes (dry); far-model row behind... shown side by side at the same size; last pair: wet
V.clear();
const pals = ['islander', 'coral', 'moss', 'dusk'];
pals.forEach((p, i) => { const r = V.add({ palette: p }, -3.3 + i * 0.95, 0, 0.35); r.autoLOD = false; });
pals.forEach((p, i) => { const r = V.add({ palette: p }, 0.6 + i * 0.95, 0, 0.35); r.autoLOD = false; r.setLOD(true); if (i >= 2) r.setWet(1); });
{ const r = V.rigs[1]; r.setWet(1); const r0 = V.rigs[0]; r0.setWet(1); }
console.log(JSON.stringify(V.rigs.slice(0, 4).map((r) => [r.palette.shirt, r.stats.triangles, r.stats.trianglesFar, r.hatKind])));
V.cam(0, 1.25, 8.6, 0, 0.95, 0);
