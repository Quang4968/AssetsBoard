/** Working on the table: what the tool in hand hears of a hand, and what is shown while it works. */
import assert from 'node:assert/strict';
import { mouse, touch } from '../canvas/motions.ts';
import { act, frame, heard, js, lay, lies, page, row, under } from './tablepage.ts';

const colour = async (x: number, y: number) => (await row(x, y, 1))[0]!;
/** The point of the picture in the words of the tool. */
const at = async (x: number, y: number) => { const [a, b] = await under([x, y]); return `${Math.round(a * 400)},${Math.round(b * 300)}`; };

act('a press, every move and letting go reach the tool in px of the picture', async () => {
  await lay();
  await js('table.zoomTo(1.5)');
  await frame();
  await page.drag(300, 250, 380, 290);
  const all = (await heard()).filter((what) => !what.startsWith('hover'));
  assert.deepEqual([all[0], all.at(-2), all.at(-1)], [`press ${await at(300, 250)}`, `move ${await at(380, 290)}`, 'up']);
  assert.ok(all.length > 5, 'all that lies between');
});

act('what was let go where the page could not hear it is let go with the next move', async () => {
  await lay();
  await mouse('Pressed', [300, 250]);
  await mouse('Moved', [320, 250]);
  await page.move(330, 250);
  assert.equal((await heard()).at(-1), 'up');
  assert.equal(await js('table.isHeld()'), false);
});

act('a wheel under a stroke moves nothing: that was the palm', async () => {
  await lay();
  const before = await lies();
  await mouse('Pressed', [300, 250]);
  await page.wheel(300, 250, 0, 80);
  await page.wheel(300, 250, 0, -80, { mods: 'ctrl' });
  await frame();
  assert.deepEqual(await lies(), before);
  await mouse('Released', [300, 250]);
});

act('the picture a hand works on is shown at once, only where it says that something is different', async () => {
  await lay();
  const [left, top] = (await lies()).map(Math.round) as [number, number];
  await js(`window.mine = paint(120); table.show(mine, { left: 0, top: 0, right: 100, bottom: 300 })`);
  await frame();
  assert.ok((await colour(left + 60, top + 60))[0] < 125 && (await colour(left + 330, top + 60))[0] > 145, 'the first quarter is another one');
  assert.deepEqual(await js('[table.shown() === mine, told.at(-1)]'), [true, 'live']);
  await js(`work.step({ picture: paint(80) })`);
  await frame();
  assert.ok((await colour(left + 330, top + 60))[0] < 85, 'the whole of it after a step');
});

act('as long as somebody looks at how it was, that picture is there with nothing over it, and no tool works', async () => {
  await lay({ area: true });
  await js(`work.step({ picture: paint(80) }); table.peek(true)`);
  await frame();
  const [left, top, width] = (await lies()).map(Math.round) as [number, number, number];
  assert.ok((await colour(left + 60, top + 60))[0] > 145);
  assert.ok((await row(left + Math.round(width / 3) - 6, top + 60, 12)).every((one) => one[2] < 100), 'no line around the area');
  await page.drag(300, 250, 380, 290);
  assert.deepEqual(await heard(), []);
  assert.equal(await js('table.shown() === first'), false, 'the tools go on with what they have');
  await js('table.peek(false)');
  await frame();
  assert.ok((await colour(left + 60, top + 60))[0] < 85);
});

act('a picture that was turned meanwhile and the one from before lie with their middles on each other', async () => {
  await lay();
  const [left, top, width, height] = await lies();
  await js(`{ const { data } = paint(); work.step({ picture: { data, width: 300, height: 400 } }); }`);
  await frame();
  const [x, y, w, h] = await lies();
  assert.deepEqual([x + w / 2, y + h / 2, w, h], [left + width / 2, top + height / 2, height, width]);
  await js('table.peek(true)');
  await frame();
  assert.deepEqual(await lies(), [left, top, width, height]);
});

act('the ring is as large as the stroke, goes when the pointer leaves, and a tiny one is a cross', async () => {
  await lay();
  const ring = () => js<number[] | null>(`(() => { const e = document.querySelector('.edit-ring'); const r = e.getBoundingClientRect(); return e.hidden ? null : [r.x + r.width / 2, r.y + r.height / 2, r.width].map(Math.round); })()`);
  await js('table.zoomTo(2)');
  await page.move(300, 250);
  await frame();
  assert.deepEqual(await ring(), [300, 250, 80]);
  assert.equal(await js('table.el.style.cursor'), 'none');
  await js('ring = 1; table.redraw()');
  await frame();
  assert.deepEqual([await ring(), await js('table.el.style.cursor')], [null, 'crosshair']);
  await js('ring = 40; table.redraw()');
  await page.move(1000, 800);
  await frame();
  assert.equal(await ring(), null);
});

act('two fingers move and pinch the picture, and give back what the first one had begun', async () => {
  await lay();
  const [before, [, , small]] = [await under([300, 300]), await lies()];
  await touch('Start', [250, 300]);
  await touch('Start', [250, 300], [350, 300]);
  await touch('Move', [240, 330], [360, 330]);
  await touch('Move', [200, 330], [400, 330]);
  await frame();
  assert.deepEqual((await heard()).filter((what) => !what.startsWith('move')).map((what) => what.split(' ')[0]), ['press', 'cancel']);
  const [, , width] = await lies();
  await touch('End');
  const now = await under([300, 330]);
  assert.ok(Math.abs(now[0] - before[0]) < 0.01 && Math.abs(now[1] - before[1]) < 0.01, `it lies between the fingers still: ${before} and ${now}`);
  assert.ok(Math.abs(width / small - 2) < 0.05, `twice as large, as far as the fingers went apart: ${small} to ${width}`);
  await touch('Start', [250, 300]);
  await touch('End');
  assert.deepEqual(await heard(), [`press ${await at(250, 300)}`, 'up'], 'one finger draws again');
});

act('a second finger that comes later changes nothing', async () => {
  await lay();
  const before = await lies();
  await touch('Start', [250, 300]);
  await page.sleep(300);
  await touch('Start', [250, 300], [350, 300]);
  await touch('Move', [260, 300], [450, 330]);
  await touch('End', [260, 300]);
  await touch('End');
  await frame();
  assert.deepEqual([(await heard()).at(-1), await lies()], ['up', before]);
});

act('what a finger did with its press alone is taken back too when the second one comes', async () => {
  await lay();
  await js(`holds = false; table.el.addEventListener('pointerdown', (event) => { if (event.isPrimary) work.step({ area: third() }); })`);
  await touch('Start', [250, 300]);
  await touch('Start', [250, 300], [350, 300]);
  await touch('End');
  assert.equal(await js('work.now().area'), null);
});
