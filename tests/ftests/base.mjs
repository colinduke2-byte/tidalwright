export default async (h) => {
  await h.open('mode=walk');
  await h.shot('base-walk');
  await h.open('mode=swim'); await h.shot('base-swim');
  await h.open('mode=dive'); await h.adv(2); await h.shot('base-dive');
  h.log(await h.P());
};
