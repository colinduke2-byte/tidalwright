// close: dusk (bandana) dry | islander dry | islander wet | islander far model | back views of islander and coral
V.clear();
const mk = (o, x, yaw, f) => { const r = V.add(o, x, 0, yaw); r.autoLOD = false; if (f) f(r); return r; };
mk({ palette: 'dusk' }, -2.0, 0.4); mk({ palette: 'islander' }, -1.2, 0.4); mk({ palette: 'islander' }, -0.4, 0.4, (r) => r.setWet(1));
mk({ palette: 'islander' }, 0.4, 0.4, (r) => r.setLOD(true)); mk({ palette: 'islander' }, 1.2, 2.6); mk({ palette: 'coral' }, 2.0, -2.4);
V.cam(0, 1.2, 4.9, 0, 0.9, 0);
