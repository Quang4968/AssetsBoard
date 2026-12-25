import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  add, addVariants, apply, bring, called, carry, counts, edit, invert, isDone, isShown, move, newBoard, newItem, newStyle, pick, picks, reject, remove, statusOf,
  visible,  type Change,
} from '../../src/core/board.ts';
import { readBoard, readItem, readStyle } from '../../src/core/files.ts';
import { byRank } from '../../src/core/rank.ts';
import { coming } from '../../src/core/request.ts';
import type { BoardFull, Request, Shot, TableRow, Variant } from '../../src/shared/types.ts';
import { LATER, board, item, names, picked, request, shot, variant } from './sample.ts';

const row = (name: string, patch: Partial<TableRow> = {}): TableRow => ({ code: '', name, note: '', wanted: 1, size: null, start: 1, ...patch });
const run = (full: BoardFull, change: Change | null): BoardFull => apply(full, change!);
const back = (full: BoardFull, change: Change | null): BoardFull => apply(full, invert(change!));
const abc = () => board([item('a'), item('b'), item('c'), item('d')]);

test('what is new is already as the files hold it', () => {
  const made = newBoard('  Đồ chơi ', 's1');
  assert.deepEqual(readBoard(made), made);
  assert.deepEqual([made.name, made.styleId, made.variants, made.mode, made.template], ['Đồ chơi', 's1', 2, 'sheet', '<tên>, <mô tả>']);
  const toy = newItem(row(' Gấu ', { code: '60 ', note: ' nâu ', wanted: 99, size: 3, start: 0 }), 'n5i');
  assert.deepEqual(readItem(toy), toy);
  assert.deepEqual([toy.rank, toy.name, toy.code, toy.note, toy.wanted, toy.size, toy.start, toy.variants], ['n5i', 'Gấu', '60', 'nâu', 20, 8, 1, []]);
  const bare = newItem(row('Gấu', { wanted: Number.NaN, size: Number.NaN, start: Number.NaN }), 'n0');
  assert.deepEqual([bare.wanted, bare.size, bare.start], [1, null, 1]);
  const soft = newStyle('mem', ' Mềm ');
  assert.deepEqual([readStyle(soft), soft.name], [soft, 'Mềm']);
  assert.deepEqual([newBoard(' ', null).name, newStyle('x', '').name], ['Board chưa đặt tên', 'Bộ phong cách chưa đặt tên']);
});

test('edit names only what differs and touches that item only', () => {
  const full = abc();
  assert.equal(edit(full, 'a', { name: 'a', wanted: 1 }), null);
  assert.equal(edit(full, 'x', { name: 'y' }), null);
  assert.equal(edit(full, 'a', { wanted: Number.NaN }), null);
  const change = edit(full, 'b', { name: 'Gấu', note: '', wanted: 50, size: 224.4 });
  assert.deepEqual(change, { type: 'edit', id: 'b', before: { name: 'b', wanted: 1, size: null }, after: { name: 'Gấu', wanted: 20, size: 224 } });
  const next = run(full, change);
  assert.deepEqual(next.items[1], { ...full.items[1], name: 'Gấu', wanted: 20, size: 224 });
  assert.ok(next.board === full.board && next.items[0] === full.items[0], 'the rest is the very same');
  assert.deepEqual(back(next, change), full);
  assert.equal(run(next, change), next, 'a second time changes nothing');
  assert.equal(run(board([item('a')]), change).items.length, 1, 'the item may be gone');
  assert.equal(run(next, edit(next, 'b', { size: null })).items[1]!.size, null, 'a size can be taken away');
});

test('add puts rows at the end, and undo and redo take them out and in', () => {
  const full = abc();
  assert.equal(add(full, []), null);
  const change = add(full, [row('Gấu'), row('Bình')]);
  const next = run(full, change);
  assert.deepEqual(names(next), ['a', 'b', 'c', 'd', 'Gấu', 'Bình']);
  assert.ok(next.items[0] === full.items[0] && next.board === full.board, 'no other file changes');
  assert.deepEqual(names(back(next, change)), ['a', 'b', 'c', 'd']);
  assert.deepEqual(run(back(next, change), change), next);
  assert.equal(run(next, change), next, 'no row twice');
  let list = board([]);
  const typed = Array.from({ length: 40 }, (_, i) => `${i}`);
  for (const name of typed) list = run(list, add(list, [row(name)]));
  assert.deepEqual(names(list), typed);
});

test('removed rows come back to their places', () => {
  const full = abc();
  assert.equal(remove(full, ['x']), null);
  const change = remove(full, ['d', 'b', 'x']);
  const next = run(full, change);
  assert.deepEqual(names(next), ['a', 'c']);
  assert.ok(next.items[0] === full.items[0]);
  assert.deepEqual(back(next, change), full, 'the files of the items are as before');
  const fewer = run(next, remove(next, ['a']));
  assert.deepEqual(names(back(fewer, change)), ['b', 'c', 'd'], 'also when other rows have gone');
});

test('move ends on the row that was asked for and writes that row only', () => {
  const full = abc();
  const to = (id: string, at: number) => names(run(full, move(full, id, at))).join('');
  assert.deepEqual([to('a', 2), to('a', 1), to('d', 0), to('b', 99), to('c', -5)], ['bcad', 'bacd', 'dabc', 'acdb', 'cabd']);
  for (const [id, at] of [['a', 0], ['d', 3], ['d', 9], ['x', 1]] as const) assert.equal(move(full, id, at), null);
  const change = move(full, 'a', 2);
  assert.deepEqual(change, { type: 'move', ranks: [{ id: 'a', before: 'n0', after: 'n2i' }] });
  const next = run(full, change);
  assert.ok(next.items[0] === full.items[1] && next.board === full.board);
  assert.deepEqual(back(next, change), full);
  assert.equal(run(next, change), next, 'a second time changes nothing');
  assert.equal(run(board([item('b')]), change).items.length, 1, 'the row may be gone');
});

test('rows of one rank make room for a row that comes between them', () => {
  // Two people added rows at the same time: c, d and e share their rank, and the ids decide.
  const ranked = [['a', 'n0'], ['b', 'n1'], ['c', 'n2'], ['d', 'n2'], ['e', 'n2'], ['f', 'n3']].map(([id, rank]) => item(id!, { rank }));
  const full = board(ranked);
  for (const [at, one] of full.items.entries()) {
    for (const to of full.items.keys()) {
      const change = move(full, one.id, to);
      if (at === to) { assert.equal(change, null); continue; }
      const next = run(full, change);
      assert.deepEqual(names(next), names({ ...full, items: full.items.toSpliced(at, 1).toSpliced(to, 0, one) }), `${one.id} to ${to}`);
      assert.deepEqual(next.items.map((item) => readItem(item)), next.items, 'every rank can be used');
      assert.deepEqual(back(next, change), full);
      const named = change?.type === 'move' ? change.ranks.map(({ id }) => id) : [];
      assert.ok(next.items.every((item) => full.items.includes(item) || named.includes(item.id)), 'the step names every rank it sets');
    }
  }
  const between = move(full, 'a', 3);
  assert.deepEqual(between?.type === 'move' && between.ranks.map(({ id }) => id), ['a', 'e'], 'only the rows below it that have no room');
});

test('pictures that arrive are added once, and only to items that are there', () => {
  const full = abc();
  const next = addVariants(full, [['b', 'v1'], ['gone', 'v2'], ['b', 'v3']].map(([itemId, id]) => ({ itemId: itemId!, variant: variant(id!) })));
  assert.deepEqual(next.items[1], { ...full.items[1], variants: [variant('v1'), variant('v3')] });
  assert.ok(next.items[0] === full.items[0] && next.board === full.board);
  assert.equal(addVariants(next, [{ itemId: 'b', variant: variant('v1') }]), next);
  assert.equal(addVariants(next, [{ itemId: 'a', variant: variant('v1') }]), next, 'the picture was given to another item since');
});

test('pictures a person adds are a step: undo takes them off the board, redo brings them back', () => {
  const full = addVariants(abc(), [{ itemId: 'b', variant: variant('v1') }]);
  const change = bring(full, 'b', [variant('o1'), variant('o2')]);
  const next = run(full, change);
  const has = (at: BoardFull) => at.items.map(({ variants }) => variants.map(({ id }) => id).join('+')).join(' ');
  assert.equal(has(next), ' v1+o1+o2  ');
  assert.ok(next.items[0] === full.items[0] && next.board === full.board, 'no other file changes');
  assert.deepEqual([back(next, change), run(back(next, change), change)], [full, next]);
  assert.deepEqual([run(next, change) === next, back(full, change) === full], [true, true], 'a second time changes nothing');

  const more = addVariants(next, [{ itemId: 'b', variant: variant('v2') }]);
  assert.equal(has(back(more, change)), ' v1+v2  ', 'what came since stays');
  const given = run(more, carry(more, ['o1'], 'd'));
  const liked = run(given, pick(given, ['o1']));
  assert.equal(has(back(liked, change)), ' v1+v2  ', 'wherever it was put and whatever was thought of it since');
  const alone = run(next, remove(next, ['b']));
  assert.deepEqual([back(alone, change), run(alone, change)], [alone, alone], 'its row may be gone');

  assert.deepEqual([bring(full, 'x', [variant('o1')]), bring(full, 'b', []), bring(next, 'a', [variant('o1')])], [null, null, null]);
  const rest = bring(next, 'a', [variant('o1'), variant('o3')]);
  assert.equal(has(run(next, rest)), 'o3 v1+o1+o2  ', 'one that is on the board already is not there twice');
});

test('a row with an own picture, taken back step by step', () => {
  const full = abc();
  const paste = add(full, [row('Bình')]);
  const rows = run(full, paste);
  const own = bring(rows, rows.items.at(-1)!.id, [variant('o1')]);
  const start = back(back(run(rows, own), own), paste);
  assert.deepEqual(start, full, 'the row has no picture any more, so it goes too');
  assert.deepEqual(run(run(start, paste), own), run(rows, own));
});

test('undo keeps the pictures that came later', () => {
  const start = abc();
  const rename = edit(start, 'a', { name: 'Gấu' });
  const paste = add(start, [row('Bình'), row('Xe')]);
  const [vase] = paste?.type === 'add' ? paste.items : [];
  const arrived = [{ itemId: 'a', variant: variant('v1') }, { itemId: vase!.id, variant: variant('v2') }];
  const full = addVariants(run(run(start, rename), paste), arrived);
  const undone = back(back(full, paste), rename);
  assert.deepEqual(names(undone), ['a', 'b', 'c', 'd', 'Bình'], 'a pasted row with a picture stays, an empty one goes');
  assert.deepEqual(undone.items.map(({ variants }) => variants.length), [1, 0, 0, 0, 1]);
});

test('asking for pictures is a step: undo gives up those that have not come, failed or not, redo waits for them again', () => {
  const shots = (['waiting', 'done', 'failed', 'waiting'] as const).map((state, n) => shot(`R002-s0${n + 1}`, ['a'], state, { reason: state === 'failed' ? 'Bận' : null }));
  const full = board([item('a')], {}, [request('R001', [shot('R001-s01', ['a'], 'waiting')]), request('R002', shots)]);
  const ask: Change = { type: 'ask', request: 'R002' };
  const states = (at: BoardFull) => at.requests.map((one) => one.shots.map(({ state }) => state).join(' '));
  const undone = back(full, ask);
  assert.deepEqual(states(undone), ['waiting', 'cancelled done cancelled cancelled'], 'only those of this request');
  assert.ok(undone.requests[0] === full.requests[0] && undone.items === full.items && undone.layout === full.layout, 'no other file changes');
  assert.deepEqual([run(undone, ask), back(undone, ask) === undone, run(full, ask) === full], [full, true, true], 'a second time changes nothing');
  // They came all the same, one after the other.
  const came = (at: BoardFull, ...files: number[]): BoardFull => {
    const [other, { shots: old, ...own }] = at.requests as [Request, Request];
    return { ...at, requests: [other, { ...own, shots: old.map((made, n) => (files.includes(n) ? { ...made, state: 'done' } : made)) }] };
  };
  assert.deepEqual(states(run(came(undone, 0), ask))[1], 'done done failed waiting');
  const whole = came(undone, 0, 2, 3);
  const other: Change = { type: 'ask', request: 'R009' };
  assert.deepEqual([run(whole, ask) === whole, back(whole, ask) === whole, back(full, other) === full], [true, true, true], 'nothing is left of it');
});

test('undo leaves alone what somebody judged anew since, and takes back the rest of the step', () => {
  const full = board([item('a', { wanted: 2, variants: [picked('v1'), variant('v2'), variant('v3')] }), item('b', { variants: [variant('w1')] })]);
  const marks = (at: BoardFull) => at.items.flatMap(({ variants }) => variants.map(({ id, state, slot }) => `${id} ${state}${slot ? ` ${slot}` : ''}`)).join(', ');
  const refuse = reject(full, ['v1', 'v2', 'w1']);
  const next = run(full, refuse);
  const anew = run(next, pick(next, ['v2']));
  assert.equal(marks(back(anew, refuse)), 'v1 picked 2, v2 picked 1, v3 new, w1 new', 'v1 is settled on again, and its number is taken');
  assert.equal(marks(run(back(anew, refuse), refuse)), 'v1 rejected, v2 picked 1, v3 new, w1 rejected');
  const settle = pick(full, ['v3']);
  const refused = run(run(full, settle), reject(run(full, settle), ['v3']));
  assert.equal(back(refused, settle), refused, 'nothing is left to take back');
});

test('what was turned down is seen only when everything is, a place that waits always', () => {
  const shown = [variant('a'), picked('b'), variant('c', { state: 'rejected' }), null];
  assert.deepEqual([false, true].map((areAll) => shown.map((one) => isShown(one, areAll))), [[true, true, false, true], [true, true, true, true]]);
});

test('status of an item', () => {
  const toy = item('a', { wanted: 2, variants: [picked('v1', 2), variant('v2', { state: 'rejected' }), variant('v3')] });
  const of = (...requests: BoardFull['requests']) => {
    const { waiting, failed } = statusOf(board([toy], {}, requests), toy);
    return [waiting, failed];
  };
  assert.deepEqual(statusOf(board([toy]), toy), { picked: 1, wanted: 2, waiting: 0, failed: null, done: false });
  assert.equal(statusOf(board([toy]), { ...toy, wanted: 1 }).done, true);
  const failed = shot('R001-s01', ['a', 'b'], 'failed', { reason: 'Hết lượt' });
  assert.deepEqual(of(request('R001', [failed, shot('R001-s02', ['b'], 'done')])), [0, 'Hết lượt']);
  assert.deepEqual(of(request('R001', [failed, shot('R001-s02', ['a'], 'done')])), [0, null], 'a picture came after it');
  const [next, last] = [shot('R001-s02', ['a'], 'waiting'), shot('R001-s03', ['a'], 'waiting')];
  assert.deepEqual(of(request('R001', [failed, next, last])), [2, 'Hết lượt'], 'the agent stopped here');
  const again = request('R002', [shot('R002-s01', ['a'], 'cancelled'), shot('R002-s02', ['a'], 'waiting')]);
  assert.deepEqual(of(request('R001', [failed]), again), [1, null], 'asked for again');
  assert.deepEqual(of(request('R001', [failed]), request('R002', [shot('R002-s01', ['a'], 'cancelled')])), [0, 'Hết lượt']);
  for (const reason of [null, ' ']) assert.match(String(of(request('R001', [{ ...failed, reason }]))[1]), /không rõ lý do/);
});

test('a picture that failed is no news any more once its item does not need it', () => {
  const failed = (patch: Partial<Shot> = {}) => request('R001', [shot('R001-s01', ['a', 'b'], 'failed', { reason: 'Hết lượt', ...patch })]);
  /** What the status of a says, whether the list of what is awaited has it, and whether the canvas has an empty place for it: always the same. */
  const says = (variants: Variant[], patch?: Partial<Shot>) => {
    const full = board([item('a', { variants }), item('b', { variants: [picked('b1')] })], {}, [failed(patch)]);
    const lists = [visible(full, 'waiting', '').map(({ id }) => id).join(), String(counts(full).waiting), coming(full).map(({ itemId }) => itemId).join()];
    return [statusOf(full, full.items[0]!).failed, ...lists];
  };
  const [open, closed] = [['Hết lượt', 'a', '1', 'a'], [null, '', '0', '']];
  assert.deepEqual(says([]), open);
  assert.deepEqual(says([variant('old')]), open, 'one it had before is no answer');
  assert.deepEqual(says([picked('old')]), closed, 'the person settled on another one');
  assert.deepEqual(says([variant('own', { createdAt: LATER })]), closed, 'the person brought one');
  assert.deepEqual(says([picked('old')], { from: 'old', items: ['a'] }), open, 'asked for as something better than what is settled');
  assert.deepEqual(says([picked('old')], { extra: true, items: ['a'] }), open);
});

test('filters, search and counts', () => {
  const full = board([
    item('c', { code: '160', name: 'Bàn gỗ' }),
    item('b', { code: '61', name: 'Đèn bàn', note: 'vàng', variants: [variant('v2', { check: true, state: 'rejected' })] }),
    item('a', { code: '60', name: 'Gấu bông', note: 'nâu, đeo nơ', variants: [picked('v1', 1), variant('v3', { check: true, createdAt: LATER })] }), item('d', { name: 'Xe' }),
  ], {}, [
    request('R001', [shot('R001-s01', ['b', 'gone'], 'waiting'), shot('R001-s02', ['c'], 'done'), shot('R001-s03', ['d'], 'failed')]),
    request('R002', [shot('R002-s01', ['a'], 'done'), shot('R002-s02', ['c'], 'cancelled')]),
  ]);
  const see = (filter: Parameters<typeof visible>[1], search = '') => visible(full, filter, search).map(({ id }) => id).join('');
  assert.deepEqual([see('all'), see('todo'), see('waiting'), see('check')], ['cbad', 'cbd', 'bd', 'a']);
  assert.deepEqual(['BAN', 'đen', ' nau  gau ', '60', 'tau'].map((search) => see('all', search)), ['cb', 'b', 'a', 'ca', '']);
  assert.deepEqual([see('todo', '60'), see('waiting', 'xe'), see('check', 'xe')], ['c', 'd', '']);
  assert.deepEqual(counts(full), { all: 4, todo: 3, waiting: 2, check: 1 });
  const looked = board([item('a', { variants: [picked('v1', 1, { check: true })] })]);
  assert.deepEqual([visible(looked, 'check', ''), counts(looked).check], [[], 0], 'whoever settles on a picture has looked at it');
  const old = variant('v0', { check: true });
  const mended = (wanted: number) => counts(board([item('a', { wanted, variants: [old, picked('v1', 1, { createdAt: LATER })] })])).check;
  assert.deepEqual([mended(1), mended(2)], [0, 1], 'the one that was touched up is not asked about again, unless the item still needs a picture');
  const extra = board([item('a', { variants: [picked('v1')] })], {}, [request('R001', [shot('R001-s01', ['a'], 'waiting', { extra: true })])]);
  assert.deepEqual(counts(extra), { all: 1, todo: 0, waiting: 1, check: 0 }, 'one more picture of an item that has enough is awaited too');
  const mixed = item('x', { variants: [picked('p', 3), variant('q'), picked('r', 2)] });
  assert.deepEqual(picks(mixed).map(({ id }) => id), ['r', 'p']);
  assert.deepEqual([0, 1, 2, 3].map((wanted) => isDone({ ...mixed, wanted })), [true, true, true, false]);
  assert.deepEqual(full.items.toSorted(byRank), full.items);
  const second = full.items[1]!;
  assert.deepEqual(['Đèn', ' Đèn ', ' '].map((name) => called(full, { ...second, name })), ['“Đèn”', '“Đèn”', 'món thứ 2']);
});
