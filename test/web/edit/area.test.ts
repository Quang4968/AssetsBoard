/** Choosing a part of the picture with lasso and wand. */
import assert from 'node:assert/strict';
import {
  act, around, at, bar, BLUE, BUTTON, chosen, click, COMMAND, frames, hasArea, HEM, isOpen, js, mouse, NOTHING, open, page, pixel, RED, steps, told,
} from './areapage.ts';

/** Four points around the button of the blue cloth. */
const CORNERS: [number, number][] = [[0.15, 0.2], [0.45, 0.2], [0.45, 0.6], [0.15, 0.6]];
/** Whether something is drawn over the picture at this place. */
const isDrawn = async (x: number, y: number) => js<boolean>(`(() => {
  const [x, y] = ${JSON.stringify(await at([x, y]))}; const c = document.querySelector('.edit-over'); const r = c.getBoundingClientRect();
  return c.getContext('2d').getImageData((x - r.x - 3) * devicePixelRatio, (y - r.y - 3) * devicePixelRatio, 7, 7).data.some(Boolean); })()`);
const SLIDER = `document.querySelector('.edit-own:not([hidden]) input[type=range]')`;
const value = () => js<number>(`${SLIDER}.valueAsNumber`);
/** Takes the slider and moves it to each of these values, without letting go. */
async function slide(...values: number[]): Promise<() => Promise<void>> {
  const [x, y, wide] = await js<[number, number, number]>(`(() => { const r = ${SLIDER}.getBoundingClientRect();
    return [r.x + 8, r.y + r.height / 2, r.width - 16]; })()`);
  const place = (one: number): [number, number] => [x + (wide * (one - 2)) / 88, y];
  let last = place(await value());
  await mouse('Pressed', last);
  for (const one of values) { last = place(one); await mouse('Moved', last); await frames(); }
  return async () => { await mouse('Released', last); await frames(); };
}

act('a line drawn around something chooses it and is seen while it is drawn', async () => {
  await open();
  await page.key('l');
  await mouse('Pressed', await at([0.2, 0.2]));
  for (const [x, y] of [[0.4, 0.2], [0.4, 0.6], [0.2, 0.6]]) await mouse('Moved', await at([x!, y!]));
  await frames();
  assert.deepEqual([await isDrawn(0.3, 0.2), await isDrawn(0.4, 0.4), await isDrawn(0.7, 0.4), await hasArea()], [true, true, false, false]);
  await mouse('Released', await at([0.2, 0.6]));
  await frames();
  assert.deepEqual(await chosen(BUTTON, [0.25, 0.25], BLUE.map((one) => one / 2) as [number, number], RED), [true, true, false, false]);
  assert.equal(await steps(), 1);
});

act('pressed point by point the line is closed at its first point, with a double click, or with Enter', async () => {
  const ends = {
    'at the first point': async () => { const [x, y] = await at(CORNERS[0]!); await page.click(x + 5, y - 4); },
    'double click': async () => {
      const last = await at([0.14, 0.4]);
      for (const count of [1, 2]) { await mouse('Pressed', last, [], count); await mouse('Released', last, [], count); }
    },
    Enter: () => page.key('Enter'),
  };
  await open();
  await page.key('l');
  for (const [name, end] of Object.entries(ends)) {
    for (const corner of CORNERS) await click(corner);
    assert.deepEqual([await hasArea(), await isDrawn(0.3, 0.2)], [false, true], name);
    await end();
    await frames();
    assert.deepEqual(await chosen(BUTTON, [0.2, 0.55], RED), [true, true, false], name);
    assert.equal(await steps(), 1, name);
  }
});

act('Backspace takes back the last point and nothing else, Escape gives up the line and leaves the window open', async () => {
  await open();
  await page.key('l');
  await around(RED, 0.1);
  for (const corner of CORNERS) await click(corner, 'shift');
  assert.match(await bar(), /Backspace/);
  await page.key('Backspace');
  await page.move(...await at([0.45, 0.25]));
  await frames();
  assert.deepEqual([await isDrawn(0.3, 0.6), await isDrawn(0.45, 0.5), (await pixel(RED))[3]], [false, true, 255], 'what lies in the area is still there');
  await page.key('Escape');
  await frames();
  assert.deepEqual([await isDrawn(0.3, 0.2), await hasArea(), await isOpen()], [false, true, true]);
  assert.deepEqual(await chosen(BUTTON, RED), [false, true]);
});

act('another tool in hand gives up a line that was begun', async () => {
  await open();
  await page.key('l');
  for (const corner of CORNERS) await click(corner);
  await page.key('b');
  await page.key('l');
  await frames();
  await page.key('Enter');
  assert.deepEqual([await isDrawn(0.3, 0.2), await hasArea(), await steps()], [false, false, 0]);
});

act('Shift adds, Option takes away, both keep what lies in both', async () => {
  for (const [key, tool] of [['l', (place: [number, number], ...mods: ('alt' | 'shift')[]) => around(place, 0.09, ...mods)], ['w', click]] as const) {
    await open();
    await page.key(key);
    await tool(BLUE);
    await tool(RED, 'shift');
    assert.deepEqual(await chosen(BLUE, RED, HEM), [true, true, false], `${key} with Shift`);
    await tool(BLUE, 'alt');
    assert.deepEqual(await chosen(BLUE, RED), [false, true], `${key} with Option`);
    await page.key('a', { mods: COMMAND });
    await tool(HEM, 'shift', 'alt');
    assert.deepEqual(await chosen(BLUE, RED, HEM), [false, false, true], `${key} with both`);
    await tool(RED, 'shift', 'alt');
    assert.deepEqual([await hasArea(), await told()], [false, 'Trong vùng không còn gì nên đã bỏ chọn.'], `${key}, nothing in both`);
  }
});

act('the wand chooses one colour, or that colour everywhere, and says so when there is nothing', async () => {
  await open();
  await page.key('w');
  await click(NOTHING);
  assert.deepEqual([await hasArea(), await told()], [false, 'Chỗ này trong suốt, không có gì để chọn. Bấm vào chỗ có hình.']);
  await click(BUTTON);
  assert.deepEqual(await chosen(BUTTON, BLUE, RED), [true, false, false]);
  // With the rest of the picture around it the button is a hole, and what lies in one goes with the wand's area.
  await click(BLUE);
  assert.deepEqual(await chosen(BLUE, BUTTON, HEM), [true, true, false]);
});

act('a button that is pressed twice in a row does its thing twice, and none of its words are marked', async () => {
  await open();
  await page.key('w');
  await click(BLUE);
  const [x, y] = await js<[number, number]>(`(() => { const r = [...document.querySelectorAll('.edit button')].find((one) => one.checkVisibility() && one.innerText.trim() === 'Nở vùng').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  for (const count of [1, 2, 3]) for (const type of ['Pressed', 'Released'] as const) await mouse(type, [x, y], [], count);
  assert.deepEqual([await js('String(getSelection())'), await steps()], ['', 4]);
});

act('the slider looks again from every place, as one step, and an undo takes the slider back as well', async () => {
  await open();
  await page.key('w');
  await click(BLUE);
  await click(RED, 'shift');
  const letGo = await slide(35, 50, 60);
  await letGo();
  assert.ok(await value() > 55, `${await value()}`);
  assert.deepEqual(await chosen(BLUE, HEM, RED), [true, true, true], 'the hem is like the cloth now');
  const values = [];
  for (const mods of [[COMMAND], [COMMAND, 'shift'], [COMMAND]]) { await page.key('z', { mods }); await frames(); values.push(await value() > 55 || await value()); }
  assert.deepEqual(values, [26, true, 26], 'back, forth and back again');
  assert.deepEqual(await chosen(BLUE, HEM, RED), [true, false, true]);
  assert.equal(await steps(), 2, 'one for each place');
});

act('what gets lost while a hand moves the slider is there again when it goes back', async () => {
  await open();
  await page.key('w');
  await click(BLUE);
  await click(HEM, 'alt');
  // Now the hem is like the cloth: all of it is taken away.
  const letGo = await slide(60, 80);
  assert.equal(await hasArea(), false);
  await mouse('Moved', [0, 0]);
  await frames();
  await letGo();
  assert.deepEqual(await chosen(BLUE, HEM), [true, false]);
});

act('the slider still finds the cloth when it has another colour by now', async () => {
  await open();
  await page.key('w');
  await click(BLUE);
  await js(`[...document.querySelectorAll('.area-row button')][0].click()`);
  await frames();
  const letGo = await slide(40, 60);
  await letGo();
  assert.deepEqual(await chosen(BLUE, HEM, RED), [true, true, false]);
});

act('opened to have a part drawn anew the lasso is in hand and the window says what to do, until there is an area', async () => {
  await open('area');
  assert.equal(await bar(), 'Khoanh vùng Khoanh chỗ cần sửa rồi bấm Nhờ AI vẽ lại vùng này');
  await around(BUTTON, 0.1);
  assert.equal(await bar(), 'Khoanh vùng Co vùng Nở vùng Mềm viền Đảo vùng');
  assert.deepEqual(await chosen(BUTTON, RED), [true, false]);
});

act('back where it was taken the slider is let go too: the next time it looks from where the wand was put on since', async () => {
  await open();
  await page.key('w');
  await click(RED);
  await (await slide(60, 26))();
  await click(BLUE);
  await (await slide(30))();
  assert.deepEqual(await chosen(BLUE, RED), [true, false]);
});
