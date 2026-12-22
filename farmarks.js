// Tidewright: the far versions of the islands, what world.js adds to them (Phase 14, I-06). An island's own buildFar
// makes its far version (its palms, stacks, surf ring); how it shows through the air is the air's business (horizon.js LOW_LAND).
//   keyFar(ctx) -> Mesh | null       Driftwood Key's palms from afar. The Key has no buildFar: world.js draws its real props out to
//                                    HOME_HIDE (3 km) and nothing past that, where the Key would now lose its palms while they still show
export const MARK = {
  on: true,        // false: today's picture as it was (no far Key)
  palm: 1.4,       // farProps' size of the Key's palms: 9 m to the crown, as the real ones stand
};

export function keyFar(ctx) {
  if (!MARK.on || !ctx.palms || !ctx.palms.length || !ctx.shore || !ctx.shore.farProps) return null;
  const m = ctx.shore.farProps(ctx.palms.map(([x, z]) => ({ x, z, y: ctx.groundAt(x, z) - 0.3, s: MARK.palm })), 'palm');
  m.name = 'far-key-palms'; return m;
}
