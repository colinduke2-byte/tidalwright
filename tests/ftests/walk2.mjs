export default async (h) => {
  await h.open('mode=walk&cam=3.14');
  await h.adv(1);
  await h.keys(['KeyW']); await h.adv(0.5);
  await h.seq('seq-walk', 8, 0.06, 220);
  await h.keys(['ShiftLeft']); await h.adv(0.5);
  await h.seq('seq-run', 8, 0.05, 220);
  await h.clear();
  // sideways camera view of walking
  await h.keys(['KeyD']); await h.adv(0.25); await h.keys(['KeyA'],['KeyD']); await h.adv(0.3);
  await h.clear(); await h.adv(0.3);
  h.log(await h.P());
};
