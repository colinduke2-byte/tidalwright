export default async (h) => {
  await h.open();
  await h.adv(1.0);
  h.log(JSON.stringify(await h.ev(() => { const V = __tw.camera.position.constructor, a = __tw.player.debug.helmAnim, r = __tw.player.captain.children[0].userData.rig, m = __tw.boat.debug.model;
    const inv = (v) => m.root.worldToLocal(v).toArray().map((x) => +x.toFixed(3));
    return { sh: inv(r.R.sh.getWorldPosition(new V())), hand: inv(r.R.hand.getWorldPosition(new V())), pelvis: inv(r.pelvis.getWorldPosition(new V())), t0: inv(m.tiller.localToWorld(new V(0, 0.02, 0))), t1: inv(m.tiller.localToWorld(new V(0, 0.1, 1.22))), wR: a.st.wR, world: a.st.world, cap: m.captain.position.toArray() }; })));
};
