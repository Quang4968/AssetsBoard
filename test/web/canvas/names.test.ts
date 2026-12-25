/** Which picture of an item carries its name: the one at the left of its line. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Spot, VariantState } from '../../../src/shared/types.ts';
import { shownOf } from '../../../src/web/canvas/shown.ts';
import { board, item, request, shot, variant } from '../../core/sample.ts';
import { act, js, middle, page, rectOf, tile } from '../page.ts';
import { by, look, mouse, start } from './motions.ts';

/** The pictures with a name, on a board with one item whose versions a, b, c... lie at these places. */
const heads = (places: Spot[], states: VariantState[] = [], areAll = false) => {
  const ids = places.map((_, n) => 'abcdef'[n]!);
  const variants = ids.map((id, n) => variant(id, { state: states[n] ?? 'new' }));
  return shownOf(board([item('i', { variants })], {}, [], Object.fromEntries(ids.map((id, n) => [id, places[n]!]))), areAll).filter(({ isFirst }) => isFirst).map(({ tile: { id } }) => id).join();
};

test('the name stands at the left of the line, in whatever order the pictures came', () => {
  assert.equal(heads([[0, 0], [200, 0], [400, 0]]), 'a');
  assert.equal(heads([[400, 0], [200, 0], [0, 0]]), 'c', 'from one to the next');
  assert.equal(heads([[200, 0], [400, 0], [0, 40]]), 'c', 'not quite in line');
});

test('on several lines it stays in the line of the first version', () => {
  assert.equal(heads([[200, 300], [0, 0], [200, 0]]), 'a');
  assert.equal(heads([[200, 300], [0, 300], [0, 0]]), 'b');
  assert.equal(heads([[0, 0], [0, 0]]), 'a', 'one on the other');
});

test('a picture far to the left does not take it', () => {
  assert.equal(heads([[2000, 0], [0, 0], [200, 0]]), 'a');
  assert.deepEqual([heads([[252, 0], [0, 0]]), heads([[251, 0], [0, 0]])], ['a', 'b'], 'one and a half frames are the end of a line');
});

test('one that was turned down has it only while such pictures are shown', () => {
  const places: Spot[] = [[0, 0], [200, 0], [400, 0]];
  assert.deepEqual([heads(places, ['rejected']), heads(places, ['rejected'], true)], ['b', 'a']);
  assert.equal(heads(places, ['rejected', 'rejected', 'rejected']), '');
});

test('each item has its own, also one of which nothing has come yet', () => {
  const full = board([item('i', { variants: [variant('a'), variant('b')] }), item('j')], {}, [request('R001', [shot('R001-s01', ['j'], 'waiting')])], { a: [200, 0], b: [0, 0] });
  const list = shownOf(full, false);
  assert.deepEqual(list.filter(({ isFirst }) => isFirst).map(({ tile: { item: { id }, variant: picture } }) => [id, picture?.id ?? 'waits']), [['i', 'b'], ['j', 'waits']]);
});

act('a picture that is carried to the left of its line gets the name when it is let go', async () => {
  await start();
  await js('store.place({ v3x0: [0, 2000], v3x1: [300, 2000] })');
  await look(['v3x0', 'v3x1'], 1);
  const named = () => js<string[]>(`['v3x0', 'v3x1'].filter((id) => document.querySelector('#tile-' + id + ' .tile-name:not(.other)')?.checkVisibility())`);
  assert.deepEqual(await named(), ['v3x0']);
  const at = await middle(tile('v3x1'));
  await mouse('Pressed', at);
  await mouse('Moved', by(at, -500, 20), 'alt');
  assert.deepEqual(await named(), ['v3x0'], 'on the way it stays');
  await mouse('Released', by(at, -500, 20), 'alt');
  assert.deepEqual(await named(), ['v3x1']);
  await js('store.undo()');
  await page.sleep(50);
  assert.deepEqual(await named(), ['v3x0'], 'and back');
});

act('chosen beside the picture with the name, the oldest one says as well which version it is', async () => {
  await start();
  await js(`store.place({ v3x0: [0, 2000], v3x1: [-200, 2000] }); store.setView({ chosen: ['v3x0'] })`);
  await look(['v3x0', 'v3x1'], 1);
  const version = (id: string) => js<string | undefined>(`document.querySelector('#tile-${id} .tile-version')?.textContent`);
  assert.equal(await version('v3x0'), 'bản 1');
  await js(`store.place({ v3x0: [0, 2000], v3x1: [300, 2000] })`);
  await page.sleep(50);
  assert.ok(!await version('v3x0'), 'at the head of its line there is only one it can be');
});

act('the "!" of a picture is whole, also while the words below its frame show', async () => {
  await start();
  await js(`store.setView({ chosen: ['v10x1'] })`);
  await look(['v10x1'], 1);
  const clip = await js<object>(`${rectOf(`${tile('v10x1')} .tile-doubt`)}.toJSON()`);
  const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } });
  const [top, bottom] = await js<string[]>(`await (async () => { const picture = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob());
    const g = new OffscreenCanvas(picture.width, picture.height).getContext('2d'); g.drawImage(picture, 0, 0);
    return [2, picture.height - 3].map((down) => g.getImageData(picture.width / 2, down, 1, 1).data.join()); })()`);
  assert.equal(bottom, top);
});
