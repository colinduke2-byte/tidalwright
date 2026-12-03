export default async (h) => {
  await h.open('mode=walk&cam=0', 800);
  await h.keys(['KeyW']); await h.adv(1); h.log(await h.P());
  h.log('model children', await h.ev(() => __tw.player.model.children.length));
  await h.shot('fallback-model');
};
