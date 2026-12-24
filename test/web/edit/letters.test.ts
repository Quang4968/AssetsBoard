/** The tool that puts letters on the picture, and the hand that holds them. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import { act, click, js, page, press, see } from '../page.ts';
import { drag, isFirst, lines, slide, spot, stage, stepsBack, valueOf } from './movestage.ts';

const FIELD = '.edit-own:not([hidden]) .letters-field';
const field = () => js<{ value: string; marked: string; isFocused: boolean; isThere: boolean }>(`(() => { const one = document.querySelector('${FIELD}');
  const marked = one.value.slice(one.selectionStart, one.selectionEnd);
  return { value: one.value, marked, isFocused: document.activeElement === one, isThere: one.checkVisibility() }; })()`);
const texts = async () => (await lines()).map(({ text }) => text);
const put = async (x: number, y: number) => { await page.click(...await spot(x, y)); };
const isOnTable = () => js<boolean>(`document.activeElement === stage.table.el`);
beforeEach(async () => { if (page) await stage({ tool: 'text' }); });

act('a press puts letters there, and the keyboard is in the field with all of them chosen', async () => {
  assert.equal((await field()).isThere, false);
  await put(100, 70);
  const [line] = await lines();
  assert.ok(Math.abs(line!.x - 100) < 0.6 && Math.abs(line!.y - 70) < 0.6, `${line!.x}, ${line!.y}`);
  assert.deepEqual([line!.text, line!.size, line!.colour, line!.outline], ['Chữ', 15, '#336699', true]);
  assert.deepEqual(await field(), { value: 'Chữ', marked: 'Chữ', isFocused: true, isThere: true });
});

act('what is typed takes their place, and all of it is one step', async () => {
  await put(100, 70);
  for (const letter of ['X', 'i', 'n']) await page.type(letter);
  await page.type(' chào');
  assert.deepEqual([await texts(), await js('stage.work.canUndo()')], [['Xin chào'], true]);
  await page.key('Enter');
  assert.deepEqual([(await field()).isThere, await isOnTable()], [false, true]);
  // Coming back to it is another step.
  await put(100, 70);
  assert.equal((await field()).marked, 'Xin chào');
  await page.type('Tạm biệt');
  await js('stage.work.undo()');
  assert.deepEqual(await texts(), ['Xin chào']);
  assert.equal(await stepsBack(), 1);
  assert.ok(await isFirst());
});

act('an input method writes as in any field', async () => {
  await put(100, 70);
  const compose = (text: string) => page.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  const seen: string[][] = [];
  for (const text of ['v', 'vi', 'viê', 'việ', 'việt']) { await compose(text); seen.push([(await field()).value, ...await texts()]); }
  assert.deepEqual(seen, ['v', 'vi', 'viê', 'việ', 'việt'].map((text) => [text, text]), 'the letters on the picture follow');
  // Enter ends the word, not the work in the field.
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))`);
  assert.equal((await field()).isFocused, true);
  await page.type('việt ');
  await page.type('nam');
  assert.deepEqual([(await field()).value, await texts()], ['việt nam', ['việt nam']]);
  assert.equal(await stepsBack(), 1);
});

act('a line without letters is gone, and comes back with the next one', async () => {
  await put(100, 70);
  await page.key('Backspace');
  assert.deepEqual([await texts(), (await field()).isFocused], [[], true]);
  await page.type('A');
  assert.deepEqual(await texts(), ['A']);
  await page.key('Backspace');
  await put(190, 130);
  assert.deepEqual([await texts(), (await field()).isThere, await isFirst()], [[], false, true], 'the press beside it only puts it down, and nothing was done');
  await put(60, 60);
  await page.type('một');
  await page.key('Escape');
  await put(60, 60);
  await page.type('  ');
  await page.key('Escape');
  assert.deepEqual([await texts(), await stepsBack()], [[], 2]);
});

act('a press beside puts the letters down, the next one puts new ones there', async () => {
  await put(60, 50);
  await put(180, 120);
  assert.deepEqual([await texts(), (await field()).isThere], [['Chữ'], false]);
  await put(180, 120);
  await page.type('hai');
  assert.deepEqual(await texts(), ['Chữ', 'hai']);
});

act('letters go along with a hand, one step for each drag, and new ones with the hand that puts them there', async () => {
  const place = async () => { const { x, y } = (await lines())[0]!; return [Math.round(x), Math.round(y)]; };
  await drag([[60, 50], [90, 80]]);
  await drag([[90, 80], [120, 90], [150, 60]]);
  await drag([[150, 60], [100, 100]]);
  const places = [await place()];
  for (let n = 0; n < 2; n++) { await js('stage.work.undo()'); places.push(await place()); }
  assert.deepEqual(places, [[100, 100], [150, 60], [90, 80]]);
  assert.equal(await stepsBack(), 1);
  assert.ok(await isFirst());
});

act('with the move tool: a press takes them, arrows move them, two clicks go into the field, Delete removes them', async () => {
  await put(100, 70);
  await page.type('Một');
  await page.key('Enter');
  await page.key('v');
  await put(100, 70);
  assert.deepEqual([(await field()).isThere, await isOnTable()], [true, true]);
  const { x, y } = (await lines())[0]!;
  await page.key('ArrowRight');
  await page.key('ArrowDown', { mods: 'shift' });
  assert.deepEqual((await lines()).map((line) => [line.x - x, line.y - y]), [[1, 10]]);
  await js('stage.work.undo()');
  assert.deepEqual((await lines()).map((line) => [line.x - x, line.y - y]), [[0, 0]], 'one step');
  await page.click(...await spot(100, 70), { count: 1, wait: 10 });
  await page.click(...await spot(100, 70), { count: 2 });
  assert.deepEqual([(await field()).isFocused, (await field()).marked], [true, 'Một']);
  await page.key('Escape');
  await put(100, 70);
  await page.key('Delete');
  assert.deepEqual([await texts(), (await field()).isThere], [[], false]);
  await js('stage.work.undo()');
  assert.deepEqual(await texts(), ['Một']);
});

act('a line can be turned, and is taken where it lies then', async () => {
  await put(120, 80);
  await page.type('Một dòng dài');
  await slide('Xoay', 60);
  const [turned] = await lines();
  assert.ok(turned!.turn > 20 && await valueOf('Xoay') === turned!.turn, `${turned!.turn} degrees`);
  await js(`stage.work.step({ words: stage.now().words.map((line) => ({ ...line, turn: 90 })) })`);
  await page.key('Escape');
  await put(120, 40);
  assert.equal((await field()).isThere, true, 'above its middle, where it stands on its end');
  await page.key('Escape');
  const { length } = await lines();
  await put(80, 80);
  assert.equal((await lines()).length, length + 1, 'beside it there is room for another one');
});

act('the colour in hand goes with the letters, and theirs with it', async () => {
  await put(60, 50);
  await js(`stage.studio.paint('#c9573c')`);
  await see(`stage.now().words[0].colour === '#c9573c'`, 'the letters take the colour');
  await put(200, 130);
  await js(`stage.studio.paint('#112233')`);
  await page.sleep(50);
  assert.equal((await lines())[0]!.colour, '#c9573c', 'letters that are not in hand keep theirs');
  await put(60, 50);
  assert.equal(await js('stage.studio.colour()'), '#c9573c');
  await js('stage.work.undo()');
  await see(`stage.studio.colour() === '#336699' && stage.now().words[0].colour === '#336699'`, 'an undo takes the colour in hand along');
});

act('size and outline are changed in the bar, and the next letters begin with them', async () => {
  await put(60, 50);
  await slide('Cỡ', 40);
  const size = await valueOf('Cỡ');
  await click('.edit-own:not([hidden]) input[type="checkbox"]');
  assert.deepEqual((await lines()).map((line) => [line.size, line.outline]), [[size, false]]);
  await page.key('Escape');
  await put(180, 120);
  assert.deepEqual((await lines()).map((line) => [line.size, line.outline]), [[size, false], [size, false]]);
  await press('Xoá chữ', '.edit-own:not([hidden])');
  assert.equal((await lines()).length, 1);
});

act('another tool puts them down, and what others do to the letters never leaves the wrong line in hand', async () => {
  await put(60, 50);
  await page.key('Enter');
  await put(180, 120);
  await page.key('Enter');
  await put(60, 50);
  await press('Xoá chữ', '.edit-own:not([hidden])');
  await js('stage.work.undo()');
  await put(60, 50);
  await page.key('Escape');
  await page.key('v');
  await put(60, 50);
  await js('stage.work.redo()');
  await page.sleep(40);
  assert.deepEqual([(await lines()).length, (await field()).isThere], [1, false]);
  await put(180, 120);
  await js(`stage.studio.use('brush')`);
  await page.sleep(40);
  await js(`stage.studio.use('move')`);
  await page.sleep(40);
  assert.equal((await field()).isThere, false);
});

act('letters that are taken away again leave nothing to save', async () => {
  await put(60, 50);
  await press('Xoá chữ', '.edit-own:not([hidden])');
  assert.deepEqual(await js('[stage.now().words.length, stage.work.isChanged(), stage.work.canUndo()]'), [0, false, true]);
  await put(60, 50);
  await page.key('Backspace');
  assert.deepEqual([(await field()).value, await js('stage.work.isChanged()')], ['', false], 'nor does an empty field');
});
