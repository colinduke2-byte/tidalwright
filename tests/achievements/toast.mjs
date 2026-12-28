import assert from 'node:assert/strict';
import { open } from '../dive/harness.mjs';

const h = await open('index.html', 'play=1&mute=1');
try {
  const { page } = h;
  await h.ev(() => {
    __tw.noRender = true;
    __tw.state.addCatch({ speciesId: 'wahoo', name: 'Wahoo', length: 0.8, weight: 4, method: 'rod' });
  });
  await page.waitForSelector('.twach-toast:visible');
  const point = await h.ev(() => {
    const rect = document.querySelector('.twach-toast').getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    return { x, y, tag: document.elementFromPoint(x, y)?.tagName,
      hit: document.querySelector('.twach-toast b').textContent,
      day: __tw.achievements.dayOf('first-fish-aboard') };
  });
  assert.equal(point.hit, 'Achievement: First fish aboard');
  assert.equal(point.day, 1);
  assert.equal(point.tag, 'CANVAS');
  await page.mouse.click(point.x, point.y);
  await page.waitForSelector('.twach-toast', { state: 'hidden', timeout: 12000 });
  assert.deepEqual(h.errors, []);
  console.log('PASS: an actual catch record unlocks the achievement and its toast leaves the canvas clickable.');
} finally {
  await h.browser.close();
}
