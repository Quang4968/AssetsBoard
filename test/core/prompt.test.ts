/** The words that go to the image tool. Those about pictures of the board are in request.test.ts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemText } from '../../src/core/prompt.ts';
import { makeRequest } from '../../src/core/request.ts';
import type { Ask, BoardFull, Item } from '../../src/shared/types.ts';
import { NOW, board, item, style } from './sample.ts';

const all = (full: BoardFull): Ask => ({ kind: 'items', items: full.items.map(({ id }) => id) });
const make = (full: BoardFull, ask = all(full), look = style()) => makeRequest(full, ask, look, NOW);
/** i1, i2, i3... */
const some = (count: number, own: Partial<Item> = {}) =>
  board(Array.from({ length: count }, (_, i) => item(`i${i + 1}`, { name: `Món ${i + 1}`, ...own })), { variants: 1 });

test('the words of an item come from the template', () => {
  const say = (template: string, name = 'Gấu bông', note = 'nâu, đeo nơ') => itemText(template, { name, note });
  assert.equal(say('<ten>, <mo_ta>'), 'Gấu bông, nâu, đeo nơ');
  assert.equal(say('Một <tên>, <mô tả>, một vật duy nhất ở giữa'), 'Một Gấu bông, nâu, đeo nơ, một vật duy nhất ở giữa');
  assert.equal(say('Một <Tên> (<mô tả>).'.normalize('NFD')).normalize('NFC'), 'Một Gấu bông (nâu, đeo nơ)');
  assert.equal(say('<ten> <3', 'a'), 'a <3', 'other signs stay');
  assert.equal(say('<ten>, <mau>', 'Gấu', ''), 'Gấu, <mau>', 'and marks nobody knows');
  assert.equal(say('<ten> (màu <mo_ta>)', 'Gấu', ''), 'Gấu (màu)', 'a bracket that opened earlier is closed');
  const without = ['<ten>, <mo_ta>', '<ten> (<mo_ta>)', '<ten> - <mo_ta>', '<ten>: <mo_ta>.', '<ten> <mo_ta>', '<mo_ta>, <ten>', '<mo_ta> <ten>'];
  for (const template of without) assert.equal(say(template, 'Gấu', ''), 'Gấu', template);
  assert.equal(say('Một <ten>, <mo_ta>, một vật ở giữa', 'Gấu', ''), 'Một Gấu, một vật ở giữa');
  assert.equal(say('<ten>, <mo_ta>, ở giữa', 'Gấu,', 'nâu, '), 'Gấu, nâu, ở giữa', 'one comma between two parts');
  assert.equal(say('<ten>, <mo_ta>', '', 'con gấu nâu'), 'con gấu nâu');
  assert.equal(say('Một <ten>, <mo_ta>, một vật ở giữa', ' ', ''), '', 'nothing to draw');
  assert.equal(say('<ten>, <mo_ta>', 'Gấu\nbông', 'nâu `đậm`\n- nơ $& xanh.'), 'Gấu bông, nâu đậm, nơ $& xanh', 'one line, no backticks');
});

test('the prompt of one item', () => {
  const full = board([item('a', { name: 'Gấu', note: 'nâu' })], { variants: 1 });
  assert.equal(make(full).shots[0]!.prompt, [
    'Gấu, nâu.', 'Casual mobile game item sprite in exactly the same art style as the reference images: Soft painting, light from the left.',
    'Three-quarter view from slightly above.', 'One single object, centred, fully visible, with clear empty space on all sides.',
    'No text, no logo, no hands, no ground, no cast shadow.', 'Transparent background.',
    'Use the reference images only for the style, do not copy their objects.',
  ].join(' '));
  const words = (look: Parameters<typeof style>[0]) => make(full, all(full), style(look)).shots[0]!.prompt;
  assert.doesNotMatch(words({ refs: [] }), /reference/);
  assert.match(words({ refs: ['a.png'] }), /as the reference image: .* Use the reference image only for the style, do not copy its object\.$/);
  assert.match(words({ rules: ' ' }), /as the reference images\. Three-quarter/);
  for (const rules of ['Flat colours, seen in front view', 'Isometric.', 'góc nhìn thẳng']) assert.doesNotMatch(words({ rules }), /Three-quarter/, rules);
  for (const rules of ['Rounded rectangles', 'bo góc tròn']) assert.match(words({ rules }), /Three-quarter/);
  assert.match(makeRequest(full, all(full), null, NOW).shots[0]!.prompt, /^Gấu, nâu\. Casual mobile game item sprite\. Three-quarter/);
  assert.match(make(board([item('a', { name: 'Gấu!' })])).shots[0]!.prompt, /^Gấu! Casual/, 'one sign at the end');
});

test('the prompt of a sheet names every cell', () => {
  const full = some(5);
  full.items[1]!.note = 'đỏ; to';
  const { prompt } = make(full).shots[0]!;
  assert.match(prompt, /^A sprite sheet with exactly five separate items in a grid of 3 columns and 2 rows on one transparent background\./);
  assert.match(prompt, /Row 1: Món 1; Món 2, đỏ, to; Món 3\. Row 2: Món 4; Món 5\. The last cell of row 2 stays empty\. Casual mobile game item sprites in/);
  assert.match(prompt, /no cast shadow\. Use the reference images only for the style, do not copy their objects\.$/);
  assert.match(makeRequest(full, { kind: 'items', items: ['i1', 'i2'] }, null, NOW).shots[0]!.prompt, /Casual mobile game item sprites\. .* no cast shadow\.$/);
  assert.match(make(some(2)).shots[0]!.prompt, /exactly two separate items in a grid of 2 columns and 1 row on .* Row 1: Món 1; Món 2\. Casual/);
});
