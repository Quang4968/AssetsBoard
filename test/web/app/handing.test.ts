/** What goes out and what comes in by the person's hand: requests for the chat, and files. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { Ask } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { board, browser, deskOn, files, Thing } from './desk.ts';
import { item, request, settle, shot, variant } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });

test('a request goes to the chat in one line, and its places are shown', async () => {
  const { act, disk, store, asked, said, lines, tiles } = await deskOn(board([item('i1', { variants: [variant('v1')] }), item('i2')], [], { variants: 2 }));
  assert.equal(await act.ask({ kind: 'items', items: ['i1', 'i2'] }), true);
  const waiting = (n: number) => tiles().filter(({ coming }) => coming?.request.id === store.get().open!.requests[n]!.id).map(({ id }) => id);
  assert.deepEqual(asked.splice(0).map(([what, ids]) => [what, (ids as string[]).toSorted()]), [['makeRoom', waiting(0).toSorted()]]);
  assert.match(lines().at(-1)!, /requests\/R001[a-z]{4}\.md/);
  assert.deepEqual(said(), ['Đã đưa yêu cầu vào ô chat. Bấm gửi ở đó, ảnh sẽ về các ô chờ.']);
  await act.ask({ kind: 'again', pictures: ['v1'], wish: 'màu đỏ', together: false });
  assert.deepEqual(asked.splice(0), [['makeRoom', waiting(1)]], 'everything else goes around them');
  // Pressed twice before it is through, and one that cannot be made.
  assert.deepEqual(await Promise.all([1, 2].map(() => act.ask({ kind: 'new', text: 'gấu trúc' }))), [true, false]);
  assert.equal(store.get().open!.items.length, 3);
  assert.equal(await act.ask({ kind: 'items', items: [] }), false);
  assert.match(said().at(-1)!, /^Chưa chọn món nào/);
  disk.before = (call) => { if (call.startsWith('saveRequest')) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  assert.equal(await act.ask({ kind: 'new', text: 'voi' }), false);
  assert.deepEqual([said().at(-1), store.get().open!.items.length, lines().length], ['Ổ đĩa đã đầy.', 3, 3]);
});

test('whoever wants everything to stay where it is only sees where the new places are', async () => {
  const { act, store, asked, tiles } = await deskOn(board([item('i1', { variants: [variant('v1')] }), item('i2')], [], { variants: 2 }));
  store.setBoard({ order: 'own' });
  const waiting = (n: number) => tiles().filter(({ coming }) => coming?.request.id === store.get().open!.requests[n]!.id).map(({ id }) => id);
  await act.ask({ kind: 'items', items: ['i2'] });
  assert.deepEqual(asked.splice(0), [['look', waiting(0)]]);
  await act.ask({ kind: 'again', pictures: ['v1'], wish: 'màu đỏ', together: false });
  assert.deepEqual(asked.splice(0), [['reveal', waiting(1)], ['reveal', waiting(1).slice(0, 1)]], 'beside the picture, so only as far as needed');
});

test('two different requests at once are both made, the very same one pressed twice is made once', async () => {
  const { act, store, tiles, lines } = await deskOn(board([item('i1', { variants: [variant('v1')] }), item('i2')]));
  const red: Ask & { kind: 'again' } = { kind: 'again', pictures: ['v1'], wish: 'màu đỏ', together: false };
  const all: Ask[] = [{ kind: 'items', items: ['i2'] }, red, { ...red, wish: 'màu xanh' }, red];
  assert.deepEqual(await Promise.all(all.map((one) => act.ask(one))), [true, true, true, false]);
  const ids = store.get().open!.requests.map(({ id }) => id);
  assert.deepEqual([ids.map((id) => id.slice(0, 4)), lines().length], [['R001', 'R002', 'R003'], 3]);
  assert.ok(ids.every((id, n) => lines()[n]!.includes(`${id}.md`)), 'each line went to the chat');
  assert.equal(new Set(tiles().map(({ x, y }) => `${x} ${y}`)).size, 4, 'and each has a place of its own');
  // Once it is made it can be made again.
  assert.equal(await act.ask(red), true);
  assert.equal(store.get().open!.requests.length, 4);
});

test('taken back while it is still being written: nothing goes to the chat, and only the undo is told', async () => {
  const { act, store, shots, said, lines, asked } = await deskOn(board([item('i1', { variants: [variant('v1')] })]));
  const red: Ask = { kind: 'again', pictures: ['v1'], wish: 'màu đỏ', together: false };
  const asking = act.ask(red);
  store.undo();
  await asking;
  await settle();
  assert.deepEqual([shots(), lines(), asked], [['cancelled'], [], []]);
  assert.deepEqual(said(), ['Đã bỏ chờ các ảnh vừa yêu cầu. Nếu đã gửi vào chat thì ảnh vẫn có thể về.']);
  await act.ask(red);
  assert.deepEqual([shots(), lines().length], [['cancelled', 'waiting'], 1], 'asked for once more it goes there');
});

test('taken back after it was handed over: what was said about it goes, or two notices would say the opposite', async () => {
  const { act, store, said } = await deskOn(board([item('i1', { variants: [variant('v1')] })]));
  await act.ask({ kind: 'again', pictures: ['v1'], wish: 'màu đỏ', together: false });
  assert.deepEqual(said(), ['Đã đưa yêu cầu vào ô chat. Bấm gửi ở đó, ảnh sẽ về các ô chờ.']);
  store.undo();
  assert.deepEqual(said(), ['Đã bỏ chờ các ảnh vừa yêu cầu. Nếu đã gửi vào chat thì ảnh vẫn có thể về.']);
  await act.ask({ kind: 'again', pictures: ['v1'], wish: 'màu xanh', together: false });
  store.stopRequest(store.get().open!.requests.at(-1)!.id);
  assert.deepEqual(said().at(-1), 'Đã bỏ chờ 1 ảnh. Nếu đã gửi vào chat thì ảnh vẫn có thể về. [undo]');
  assert.ok(!said().some((one) => one.startsWith('Đã đưa')));
});

test('what was said of one request stays when another one is given up', async () => {
  const { act, frame, store, said } = await deskOn(board([item('i1'), item('i2')]));
  frame.can = { askAgent: false, reveal: false };
  browser('navigator', { clipboard: { async writeText() {} } });
  const isTold = () => said().some((one) => one.startsWith('Đã chép yêu cầu.'));
  for (const id of ['i1', 'i2']) await act.ask({ kind: 'items', items: [id] });
  const [first, second] = store.get().open!.requests.map(({ id }) => id) as [string, string];
  store.stopRequest(first);
  assert.ok(isTold(), said().join('\n'));
  store.stopRequest(second);
  assert.ok(!isTold(), said().join('\n'));
});

test('a request that is made but does not get to the chat is not made again: the person is told its line', async () => {
  const { act, frame, store, said, asked } = await deskOn(board([item('i1')]));
  frame.can = { askAgent: false, reveal: false };
  // Neither way to copy is allowed.
  const field = { style: {}, append() {}, select() {}, remove() {}, setAttribute() {}, toggleAttribute() {} };
  browser('navigator', {});
  browser('HTMLElement', class {});
  browser('document', Object.assign(new EventTarget(), { body: field, createElement: () => field, querySelectorAll: () => [], execCommand: () => false }));
  assert.equal(await act.ask({ kind: 'items', items: ['i1'] }), true, 'the box may be emptied');
  assert.deepEqual([store.get().open!.requests.length, asked.map(([what]) => what)], [1, ['makeRoom']]);
  assert.equal(said().length, 1);
  assert.match(said()[0]!, /^Chưa tự chép được\. .*requests\/R001[a-z]{4}\.md/);
});

test('without a chat box the line is copied; when other requests wait as well, all of them are offered in one line', async () => {
  const { act, frame, store, said } = await deskOn(board([item('i1'), item('i2')]));
  const copied: string[] = [];
  frame.can = { askAgent: false, reveal: false };
  browser('navigator', { clipboard: { async writeText(text: string) { copied.push(text); } } });
  await act.ask({ kind: 'items', items: ['i1'] });
  assert.deepEqual(said(), ['Đã chép yêu cầu. Dán vào chat của iVisual rồi gửi, ảnh sẽ về các ô chờ.']);
  await act.ask({ kind: 'items', items: ['i2'] });
  assert.deepEqual(said(), ['Đã chép yêu cầu. Dán vào chat của iVisual rồi gửi, ảnh sẽ về các ô chờ. [all]']);
  const ids = store.get().open!.requests.map(({ id }) => id);
  await act.askAgain(ids);
  assert.deepEqual(said(), ['Đã chép cả 2 yêu cầu. Dán vào chat của iVisual rồi gửi, ảnh sẽ về các ô chờ.']);
  assert.ok(ids.every((id) => copied.at(-1)!.includes(`${id}.md`)));
  await act.askAgain(ids.slice(0, 1));
  assert.deepEqual(said().at(-1), 'Đã chép lại yêu cầu. Dán vào chat của iVisual rồi gửi, ảnh sẽ về các ô chờ. [all]');
});

test('asked for again when there is nothing to come any more: the person hears why', async () => {
  const { act, said, lines } = await deskOn(board([item('i1')], [request('R001', [shot('R001-s01', ['i1'], { state: 'done' })])]));
  await act.askAgain(['R001']);
  assert.deepEqual([said(), lines()], [['Yêu cầu này không còn chờ ảnh nào. Hãy tạo yêu cầu mới.'], []]);
});

test('files put down beside the pictures: asked whose they are, or each one becomes an item', async () => {
  browser('document', Object.assign(new EventTarget(), { createElement: () => new Thing() }));
  const { act, row, store, words, press, tiles, said } = await deskOn(board([item('i1', { variants: [variant('v1')] }), item('i2')]));
  const dropped = () => tiles().filter(({ id }) => id !== 'v1').map(({ item: { name }, x, y }) => `${name} ${x} ${y}`);
  await act.bring(files('a.png', 'b.png'), [900, 900]);
  assert.deepEqual(words(), ['2 ảnh này là của món nào?', 'Mỗi ảnh là một món mới', 'Món i1', 'i1', 'Món i2', 'i2', 'Không có món nào khớp.']);
  await press('Món i2');
  assert.deepEqual([dropped()[0], row('i2')!.variants.length], ['Món i2 900 900', 2]);
  await act.bring(files('voi.png'), [-900, 900]);
  assert.deepEqual(words().slice(0, 2), ['Ảnh này là của món nào?', 'Thêm thành món mới']);
  await press('Thêm thành món mới');
  assert.deepEqual([dropped().at(-1), store.get().open!.items.length, said().at(-1)], ['voi -900 900', 3, 'Đã thêm 1 món mới. [undo]']);
});

test('own pictures that were added are chosen and brought into sight, and nothing else is', async () => {
  const { act, asked, disk, store, tiles } = await deskOn(board([item('i1', { variants: [variant('v1'), variant('v2')] }), item('i2')]));
  const chosen = () => store.get().view.chosen;
  store.setView({ chosen: ['v2'] });
  await act.bring(files('a.png', 'b.png'), [900, 900], 'v1');
  const came = tiles().filter(({ id }) => !['v1', 'v2'].includes(id)).map(({ id }) => id);
  assert.deepEqual([came.length, chosen(), asked.splice(0)], [2, came, [['reveal', came]]]);
  await act.bring([new File(['broken'], 'c.png')], [0, 0], 'v1');
  assert.deepEqual([chosen(), asked], [came, []], 'nothing came of it');
  // Another board is opened before they are there: they end on their own one.
  let go = () => {};
  disk.after = (call) => (call.startsWith('putPicture thumbs') ? new Promise<void>((done) => { go = done; }) : undefined);
  const adding = act.bring(files('d.png'), [0, 0], 'v1');
  await settle();
  const opening = store.openBoard('b');
  await settle();
  go();
  await Promise.all([adding, opening]);
  assert.deepEqual([store.get().open!.slug, chosen(), disk.boards.get('a')!.items.get('i1')!.variants.length], ['b', [], 5]);
});

test('files that are taken back while they are still being added: nothing is chosen, and no notice offers to take them back', async () => {
  for (const onto of ['v1', null]) {
    const { act, asked, disk, store, said } = await deskOn(board(onto ? [item('i1', { variants: [variant('v1')] })] : []));
    const before = store.get().open!.items;
    let go = () => {};
    disk.after = (call) => (call.startsWith('putPicture thumbs') ? new Promise<void>((done) => { go = done; }) : undefined);
    const adding = act.bring(files('a.png'), [0, 0], onto ?? undefined);
    await settle();
    store.undo();
    go();
    await adding;
    assert.deepEqual([store.get().open!.items, said(), asked, store.get().view.chosen], [before, [], [], []]);
    disk.after = () => undefined;
    store.redo();
    assert.equal(store.get().open!.items[0]!.variants.length, onto ? 2 : 1, 'they are there again with a redo');
  }
});

test('files dropped onto a picture go to its item, also onto one that is still to come', async () => {
  const { act, row, tiles, said } = await deskOn(board([item('i1', { variants: [variant('v1')] }), item('i2')], [request('R001', [shot('R001-s01', ['i2'])])]));
  await act.bring(files('a.png', 'b.png'), [5000, 5000], 'v1');
  assert.deepEqual([row('i1')!.variants.length, said()], [3, ['Đã thêm 2 ảnh vào “Món i1”. [undo]']]);
  assert.ok(tiles().filter(({ item: { id } }) => id === 'i1').every(({ x }) => x < 4000), 'beside the others of the item');
  await act.bring(files('c.png'), [5000, 5000], tiles().find(({ coming }) => coming)!.id);
  assert.deepEqual([row('i1')!.variants.length, row('i2')!.variants.length], [3, 1]);
  await act.bring([], [0, 0], 'v1');
  assert.equal(row('i1')!.variants.length, 3);
});

test('on a board without items each file becomes one, called like the file, in lines of six where they were dropped', async () => {
  const { act, disk, store, tiles, said } = await deskOn(board([]));
  await act.bring(files('gau_bong-nau.png', 'xe go.final.webp', '.png', ...['4', '5', '6', '7'].map((n) => `${n}.png`)), [100, 200]);
  assert.deepEqual(store.get().open!.items.map(({ name, variants }) => `${name} ${variants.length}`), ['gau bong nau 1', 'xe go.final 1', 'Ảnh 1', '4 1', '5 1', '6 1', '7 1']);
  const at = tiles().map(({ x, y }) => [x, y]);
  assert.deepEqual([at[0], at[1]![1], at[6]![0], at[6]![1]! > 200], [[100, 200], 200, 100, true]);
  assert.equal(new Set(at.map(String)).size, 7);
  assert.deepEqual([...disk.boards.get('a')!.items.values()].map(({ variants }) => variants.length), Array(7).fill(1));
  assert.deepEqual(said(), ['Đã thêm 7 món mới. [undo]'], 'told once');
  store.undo();
  assert.deepEqual([store.get().open!.items, store.get().canUndo], [[], false], 'and taken back in one step');
  store.redo();
  assert.deepEqual(tiles().map(({ x, y }) => [x, y]), at);
  store.undo();
  // A file that is no picture leaves no empty item behind.
  await act.bring(files('ghi chú.txt').map(({ name }) => new File(['broken'], name)).concat(files('voi.png')), [0, 0]);
  assert.deepEqual(store.get().open!.items.map(({ name, variants }) => [name, variants.length]), [['voi', 1]]);
  assert.match(said().join(), /Chưa thêm được 1 trong 2 ảnh\. ghi chú\.txt:/);
});
