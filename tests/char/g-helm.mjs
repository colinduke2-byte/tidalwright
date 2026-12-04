export default async (h) => {
  await h.open();
  await h.adv(1.0);
  await h.shot('g-helm-a', 3.0, 0.7, 1.5, 0.9);
  await h.shot('g-helm-b', 2.4, 2.2, 1.6, 0.8);
  await h.keys(['KeyA', 'KeyW']); await h.adv(1.2);
  await h.shot('g-helm-steer', 2.4, -2.3, 1.6, 0.8);
  await h.clear();
  h.log(JSON.stringify(await h.info()));
};
