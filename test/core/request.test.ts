import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRequest } from '../../src/core/files.ts';
import { styleRefs } from '../../src/core/prompt.ts';
import { byNumber, coming, makeRequest, pictureId, planRequest, shotBehind, wordsOf } from '../../src/core/request.ts';
import type { Ask, BoardFull, Id, Item, Shot } from '../../src/shared/types.ts';
import { LATER, NOW, board, item, picked, request, shot, style, variant } from './sample.ts';

/** i1, i2, i3... */
const some = (count: number, patch: Parameters<typeof board>[1] = {}, own: Partial<Item> = {}) =>
  board(Array.from({ length: count }, (_, i) => item(`i${i + 1}`, { name: `Món ${i + 1}`, ...own })), patch);
const all = (full: BoardFull): Ask => ({ kind: 'items', items: full.items.map(({ id }) => id) });
const again = (pictures: Id[], wish: string, together = false): Ask => ({ kind: 'again', pictures, wish, together });
const make = (full: BoardFull, ask = all(full), look = style()) => makeRequest(full, ask, look, NOW);
const layout = ({ items, columns, rows, width, height }: Shot) => `${items.length}: ${columns}x${rows} ${width}x${height}`;

test('sheets are as even as possible and have a layout of their own', () => {
  const layouts = (count: number) => make(some(count, { variants: 1 })).shots.map(layout);
  assert.deepEqual(layouts(1), ['1: 1x1 1024x1024']);
  assert.deepEqual(layouts(2), ['2: 2x1 1536x1024']);
  assert.deepEqual(layouts(3), ['3: 3x1 1536x1024']);
  assert.deepEqual(layouts(4), ['4: 2x2 1024x1024']);
  assert.deepEqual(layouts(5), ['5: 3x2 1536x1024']);
  assert.deepEqual(layouts(6), ['6: 3x2 1536x1024']);
  assert.deepEqual(layouts(7), ['4: 2x2 1024x1024', '3: 3x1 1536x1024']);
  assert.deepEqual(make(some(13, { variants: 1 })).shots.map(({ items }) => items.length), [5, 4, 4]);
  assert.deepEqual(make(some(3, { variants: 1, mode: 'single' })).shots.map(layout), ['1: 1x1 1024x1024', '1: 1x1 1024x1024', '1: 1x1 1024x1024']);
});

test('an item that must be larger than a cell of a sheet is drawn alone', () => {
  const sizes = [440, 441, null, 224, 1000, 300, 64, 64, 64, 64];
  const full = board(sizes.map((size, i) => item(`i${i + 1}`, { size })), { variants: 2 });
  const groups = [['i1', 'i3', 'i4', 'i6'], ['i2'], ['i5'], ['i7', 'i8', 'i9', 'i10']];
  const made = make(full);
  assert.deepEqual(made.shots.map(({ items }) => items), [...groups, ...groups], 'from the top of the board down, every version once before the next');
  assert.deepEqual(layout(made.shots[1]!), '1: 1x1 1024x1024');
  assert.match(made.shots[1]!.prompt, /^i2\. Casual mobile game item sprite in .* One single object/);
  assert.deepEqual(planRequest(full, all(full), style()), { items: sizes.map((_, i) => `i${i + 1}`), shots: 8, pictures: 20, minutes: 8, problem: null });
  assert.equal(planRequest({ ...full, board: { ...full.board, mode: 'single' } }, all(full), style()).shots, 20);
});

test('every item gets its first version before any gets a second', () => {
  const made = make(some(7, { variants: 2 }));
  const { id } = made;
  assert.deepEqual(made.shots.map(({ file, items }) => `${file} ${items.join(' ')}`), [
    `${id}-s01.png i1 i2 i3 i4`, `${id}-s02.png i5 i6 i7`, `${id}-s03.png i1 i2 i3 i4`, `${id}-s04.png i5 i6 i7`,
  ]);
  assert.equal(made.shots[0]!.prompt, made.shots[2]!.prompt, 'versions differ by chance, not by words');
  assert.ok(made.shots.every(({ state, reason, from, also, wish, extra }) => state === 'waiting' && !(reason ?? from) && !also.length && !wish && !extra));
  assert.deepEqual(readRequest(made), made);
  const long = make(some(120, { variants: 1, mode: 'single' })).shots.map(({ file }) => file.replace(/^\w+-/, ''));
  assert.deepEqual(long.slice(98, 101), ['s99.png', 's100.png', 's101.png']);
});

test('request numbers go up, and the letters behind them are never the same', () => {
  const full = some(1);
  const next = (...ids: string[]) => make({ ...full, requests: ids.map((id) => request(id, [])) }).id;
  assert.match(next(), /^R001[a-z]{4}$/);
  assert.match(make(board([item('a', { variants: [variant('v')] })])).id, /^R001/, 'a picture dropped in by hand has none');
  assert.match(next('R002kqvm', 'R011abcd', 'R003'), /^R012[a-z]{4}$/);
  assert.match(next('R999zzzz'), /^R1000[a-z]{4}$/);
  const lost = board([item('a', { variants: [variant('v', { requestId: 'R007kqvm' })] })]);
  assert.match(make(lost).id, /^R008/, 'the file of R007 could not be read');
  const twice = Array.from({ length: 60 }, () => next('R004kqvm'));
  // One time in 250 chance gives two of the sixty the same letters.
  assert.ok(new Set(twice).size > 56, 'two people may both make R005 before they share their work');
});

test('requests stand in the order of their numbers, two with one number in the order they were made', () => {
  const list = [request('R1000aaaa', []), { ...request('R005aaaa', []), createdAt: LATER }, request('R005zzzz', []), request('R005kqvm', []), request('R004', [])];
  assert.deepEqual(list.sort(byNumber).map(({ id }) => id), ['R004', 'R005kqvm', 'R005zzzz', 'R005aaaa', 'R1000aaaa']);
});

test('the plan says what it costs, or why it cannot be', () => {
  const seven = some(7);
  assert.deepEqual(planRequest(seven, all(seven), style()), { items: ['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7'], shots: 6, pictures: 21, minutes: 6, problem: null });
  const alone = some(7, { mode: 'single', variants: 2 });
  const two: Ask = { kind: 'items', items: ['i3', 'gone', 'i1'] };
  assert.deepEqual(planRequest(alone, two, null), { items: ['i1', 'i3'], shots: 4, pictures: 4, minutes: 4, problem: null }, 'in board order');
  const problem = (full: BoardFull, ask = all(full)) => planRequest(full, ask, null).problem ?? '';
  assert.match(problem(some(0)), /chưa có món nào/);
  assert.match(problem(some(2, { styleId: 'mem' })), /Không tìm thấy bộ phong cách/);
  assert.match(problem(some(2, { template: 'một vật ở giữa' })), /phải có <tên>/);
  assert.match(problem(board([item('a', { name: ' ' }), item('b')], { template: 'Một <ten>, <mo_ta>, ở giữa' })), /món thứ 1\./);
  assert.equal(problem(board([item('a', { name: ' ' }), item('b')]), { kind: 'items', items: ['b'] }), '', 'only of those that are asked for');
  for (const items of [[], ['gone']]) assert.throws(() => make(some(2), { kind: 'items', items }), /Chưa chọn món nào/);
  assert.equal(problem(board([item('a', { variants: [picked('p')] })])), '', 'an item that has enough may still get more');
});

test('a sheet with an item that had enough settled pictures says so', () => {
  const full = board([item('a', { variants: [picked('p')] }), item('b'), item('c', { size: 900 }), item('d', { size: 900, variants: [picked('q')] })], { variants: 1 });
  assert.deepEqual(make(full).shots.map(({ items, extra }) => `${items.join('+')} ${extra}`), ['a+b true', 'c false', 'd true']);
  const unsure = board([item('a', { wanted: 2, variants: [picked('p')] })], { variants: 1 });
  assert.equal(make(unsure).shots[0]!.extra, false, 'one of two is not enough');
});

const bears = () => board([
  item('a', { name: 'Gấu', note: 'nơ đỏ', size: 900, variants: [variant('v0'), variant('v1')] }), item('b', { name: 'Xe', variants: [variant('w1')] }),
], { variants: 2 }, [request('R001', [])]);

test('new versions of a picture start from it and change what the person typed', () => {
  const full = bears();
  const made = make(full, again(['v1'], ' Đổi nơ sang màu xanh. '));
  assert.match(made.id, /^R002[a-z]{4}$/);
  assert.deepEqual([made.mode, made.styleId], ['single', 'mem']);
  assert.deepEqual(made.shots.map(({ items, from, also }) => [items, from, also]), [[['a'], 'v1', []], [['a'], 'v1', []]]);
  const [{ prompt, wish, extra }] = made.shots as [Shot, Shot];
  assert.deepEqual([wish, extra], ['Đổi nơ sang màu xanh.', false]);
  assert.match(prompt, new RegExp('^Gấu, nơ đỏ\\. The last reference image is this very item: '
    + 'keep its shape, pose and colours as they are and change only this: Đổi nơ sang màu xanh\\. Casual'));
  assert.match(prompt, /in exactly the same art style as the reference images: .* Use the other reference images only for the style/);
  assert.deepEqual(readRequest(made), made);

  const bare = makeRequest(full, again(['v1'], 'to hơn'), null, NOW).shots[0]!.prompt;
  assert.match(bare, /The reference image is this very item.* change only this: to hơn\. .*in exactly the same art style as the reference image\. /);
  assert.doesNotMatch(bare, /only for the style/);
  const silent = board([item('a', { name: '', variants: [variant('v1')] })]);
  assert.match(make(silent, again(['v1'], 'to hơn')).shots[0]!.prompt, /^The last reference image is this very item/, 'an item without a word can be drawn again');
});

test('new versions of several pictures: of each its own, every one once before the next', () => {
  const full = bears();
  const made = make(full, again(['w1', 'v0', 'gone'], 'màu đỏ'));
  assert.deepEqual(made.shots.map(({ items, from }) => `${items.join()} ${from}`), ['b w1', 'a v0', 'b w1', 'a v0']);
  assert.deepEqual(planRequest(full, again(['w1', 'v0', 'v1'], 'x'), null), { items: ['a', 'b'], shots: 6, pictures: 6, minutes: 6, problem: null });
  assert.deepEqual(make(full, again(['w1'], 'màu đỏ', true)).shots.map(({ from, also }) => [from, also]), [['w1', []], ['w1', []]], 'one picture is no group');
});

test('one new picture out of several, for the item of the first', () => {
  const full = bears();
  const ask = again(['w1', 'v0', 'v1'], 'Gấu ngồi trên xe', true);
  assert.deepEqual(planRequest(full, ask, style()), { items: ['b'], shots: 2, pictures: 2, minutes: 2, problem: null });
  const [one] = make(full, ask).shots as [Shot];
  assert.deepEqual([one.items, one.from, one.also, layout(one)], [['b'], 'w1', ['v0', 'v1'], '1: 1x1 1024x1024']);
  assert.match(one.prompt, new RegExp('^Gấu ngồi trên xe\\. The last three reference images show the things this is about: '
    + 'take from them what the description asks for\\. Casual .* as the reference images: '));
  // The tool takes four pictures. The style gives up its own first.
  assert.match(one.prompt, /Use the other reference image only for the style, do not copy its object\.$/);
  const prompts = [make(full, ask, style({ refs: [] })), makeRequest(full, ask, null, NOW)].map(({ shots }) => shots[0]!.prompt);
  for (const prompt of prompts) { assert.match(prompt, /^Gấu ngồi trên xe\. The three reference images show/); assert.doesNotMatch(prompt, /only for the style/); }
});

test('the tool takes four pictures at most', () => {
  const full = board([item('a', { variants: ['v1', 'v2', 'v3', 'v4', 'v5'].map((id) => variant(id)) })], { variants: 1 });
  const ids = ['v1', 'v2', 'v3', 'v4', 'v5'];
  const problem = (ask: Ask) => planRequest(full, ask, style()).problem;
  assert.equal(problem(again(ids, 'x', true)), 'Mỗi ảnh mới kèm được nhiều nhất 4 ảnh làm mẫu, đang chọn 5. Bỏ chọn bớt rồi thử lại.');
  assert.deepEqual([problem(again(ids, 'x')), problem(again(ids.slice(1), 'x', true))], [null, null], 'each by itself, and four together');
  assert.throws(() => make(full, again(ids, 'x', true)), /nhiều nhất 4 ảnh/);
  const { prompt } = make(full, again(ids.slice(1), 'x', true)).shots[0]!;
  assert.match(prompt, /The four reference images show/);
  assert.doesNotMatch(prompt, /only for the style/, 'nothing of the style goes along then');
  const three = style({ refs: ['a.png', 'b.png', 'c.png'] });
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((own) => styleRefs(three, own).length), [3, 3, 2, 1, 0, 0]);
  assert.deepEqual([styleRefs(three, 2), styleRefs(style(), 2), styleRefs(null, 0)], [['a.png', 'b.png'], ['a.png', 'b.png'], []], 'the first ones stay');
});

test('an item in the words of the person', () => {
  const full = board([item('a', { name: 'Gấu bông', note: 'nâu' })], { variants: 2 });
  const ask: Ask = { kind: 'new', text: ' một con gấu bông nâu\nđeo nơ `xanh`. ' };
  assert.deepEqual(planRequest(full, ask, style()), { items: [], shots: 2, pictures: 2, minutes: 2, problem: null }, 'its item is made with the request');
  const made = makeRequest(full, ask, style(), NOW, 'a');
  assert.deepEqual(made.shots.map(({ items, from, wish }) => [items, from, wish]), Array(2).fill([['a'], null, 'một con gấu bông nâu\nđeo nơ `xanh`.']));
  assert.match(made.shots[0]!.prompt, /^một con gấu bông nâu, đeo nơ xanh\. Casual mobile game item sprite in/, 'their words, not the template');
  assert.equal(made.mode, 'single');
  assert.deepEqual(readRequest(made), made);
  assert.equal(planRequest(board([], { template: 'x' }), ask, null).problem, null, 'neither items nor marks are needed');
  assert.match(planRequest(some(0, { styleId: 'mem' }), ask, null).problem!, /Không tìm thấy bộ phong cách/);
});

test('without a word there is nothing to draw', () => {
  const full = bears();
  const problem = (ask: Ask) => planRequest(full, ask, style()).problem ?? '';
  for (const text of ['', ' \n', '...', '```', ' , ; ']) {
    assert.match(problem({ kind: 'new', text }), /^Gõ mô tả món cần vẽ/, JSON.stringify(text));
    assert.match(problem(again(['v1'], text)), /^Gõ điều muốn đổi/, JSON.stringify(text));
    assert.throws(() => make(full, again(['v1'], text)), /Gõ điều muốn đổi/);
  }
  assert.match(problem(again(['gone'], 'x')), /không còn trên board/);
  assert.throws(() => make(full, again([], 'x')), /không còn trên board/);
});

test('pictures to come are known by the ids they will have', () => {
  const requests = [
    { ...request('R001kqvm', [
      shot('R001kqvm-s01', ['a', 'b'], 'waiting'), shot('R001kqvm-s02', ['a', 'gone'], 'failed', { reason: ' Hết lượt ' }), shot('R001kqvm-s03', ['a'], 'done'),
    ]), createdAt: LATER },
    request('R002abcd', [shot('R002abcd-s01', ['b'], 'cancelled'), shot('R002abcd-s02', ['b', 'a'], 'failed')]),
  ];
  const time = Date.parse(LATER).toString(36);
  const full = { ...board([item('a'), item('b', { variants: [picked('b1')] })], {}, requests), elsewhere: ['R002abcd'] };
  assert.deepEqual(coming(full).map(({ id, itemId, request: made, shot: one, failed, elsewhere }) => [id, itemId, made.id, one.file.slice(9, 12), failed, elsewhere]), [
    [`R001kqvm-s01-1-${time}`, 'a', 'R001kqvm', 's01', null, false],
    [`R001kqvm-s01-2-${time}`, 'b', 'R001kqvm', 's01', null, false],
    [`R001kqvm-s02-1-${time}`, 'a', 'R001kqvm', 's02', 'Hết lượt', false],
    [`R002abcd-s02-2-${Date.parse(NOW).toString(36)}`, 'a', 'R002abcd', 's02', 'Không rõ lý do.', true],
  ], 'b waits for the first one all the same, but needs none of those that failed');
  const [first] = coming(full);
  assert.equal(first!.id, pictureId(requests[0]!, requests[0]!.shots[0]!, 0));
  const came = board([item('a', { variants: [variant(first!.id)] }), item('b')], {}, requests.slice(0, 1));
  assert.deepEqual(coming(came).map(({ itemId, failed }) => [itemId, failed]), [['b', null], ['a', 'Hết lượt']], 'one that is there already is awaited no more');
  assert.deepEqual([coming(board([item('a')])), coming(board([], {}, requests))], [[], []]);
});

test('the words behind a picture', () => {
  const made = request('R001kqvm', [shot('R001kqvm-s01', ['a', 'b'], 'done'), shot('R001kqvm-s02', ['a'], 'done', { from: 'v1', wish: 'nơ xanh' })]);
  const of = (cell: number, n: number, requestId: Id | null = made.id) => variant(pictureId(made, made.shots[n]!, cell), { requestId });
  const [sheet, wished] = [of(1, 0), of(0, 1)];
  const full = board([item('a', { name: ' Gấu ', note: 'nâu', variants: [variant('v1'), wished] }), item('b', { note: ' ', variants: [sheet] })], {}, [made]);
  assert.equal(shotBehind(full, sheet), made.shots[0]);
  const strangers = [variant('v1'), { ...sheet, requestId: 'R002' }, variant('x', { requestId: made.id }), { ...sheet, id: `${sheet.id}0` }];
  for (const one of strangers) assert.equal(shotBehind(full, one), null);
  assert.deepEqual([wished.id, 'v1', sheet.id, 'gone'].map((id) => wordsOf(full, id)), ['nơ xanh', 'Gấu, nâu', 'b', '']);
});
