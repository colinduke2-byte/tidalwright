// Tidewright: the far versions of the islands, what world.js adds to them (Phase 14, I-06 and I-11). An island's own buildFar
// makes its far version (its palms, stacks, surf ring); how it shows through the air is the air's business (horizon.js LOW_LAND).
//   keyFar(ctx) -> Mesh | null       Driftwood Key's palms from afar. The Key has no buildFar: world.js draws its real props out to
//                                    HOME_HIDE (3 km) and nothing past that, where the Key would now lose its palms while they still show
//   stepFade(k, near, de, dt) -> k   the change from the far version to the near one and back, 0 (far) .. 1 (near), one step a frame
//   thinFar(far, k)                  the far version at k: its trees go one after another (geometry.drawRange, so no shader, no new
//                                    program and nothing allocated), the rest of it shows only at 0, since the near one has its own
// The far trees do not stand where the near ones do, so the change used to move a whole wood in one frame. Now the near island
// appears at once among the far trees, and those go over MARK.fade seconds; sailing away they come back first and then the near island
// goes. While it lasts both versions' trees are drawn (one or two draw calls, up to 15,000 triangles).
export const MARK = {
  on: true,        // false: today's picture as it was (no far Key, the far and the near version change in one frame)
  fade: 1.6,       // s
  snap: 500,       // m from the island's shore: closer than this (a load, a journey) the change is made at once
  palm: 1.4,       // farProps' size of the Key's palms: 9 m to the crown, as the real ones stand
};
const TREES = ['far-fur', 'far-props'];

export function keyFar(ctx) {
  if (!MARK.on || !ctx.palms || !ctx.palms.length || !ctx.shore || !ctx.shore.farProps) return null;
  const m = ctx.shore.farProps(ctx.palms.map(([x, z]) => ({ x, z, y: ctx.groundAt(x, z) - 0.3, s: MARK.palm })), 'palm');
  m.name = 'far-key-palms'; return m;
}

export function stepFade(k, near, de, dt) {
  const to = near ? 1 : 0;
  if (!MARK.on || !(MARK.fade > 0) || !(de > MARK.snap) || de === Infinity) return to;
  const d = dt / MARK.fade; return k < to ? Math.min(to, k + d) : Math.max(to, k - d);
}

/** far: the group buildFar gave. Its parts are sorted out once and kept on its userData. */
export function thinFar(far, k) {
  let P = far.userData.fadeParts;
  if (!P) {
    P = far.userData.fadeParts = { trees: [], rest: [] };
    for (const o of far.children) (o.isMesh && !o.children.length && TREES.includes(o.name) ? P.trees : P.rest).push(o);
    P.rest = P.rest.filter((o) => o.visible);   // (what is hidden for good, world.js hideFarLand, stays so)
  }
  for (let i = 0; i < P.rest.length; i++) P.rest[i].visible = k <= 0;
  for (let i = 0; i < P.trees.length; i++) {
    const g = P.trees[i].geometry, n = g.index ? g.index.count : g.attributes.position.count;
    P.trees[i].visible = k < 1; g.drawRange.count = k <= 0 ? Infinity : Math.ceil((n / 3) * (1 - k)) * 3;
  }
}
