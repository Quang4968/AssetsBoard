/** Two people, or two windows, work on one board and neither loses anything. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { add, addVariants, apply, carry, edit, move, pick, reject, remove, type Change, type ItemPatch } from '../../src/core/board.ts';
import { mergeBoard, mergeStyle, same } from '../../src/core/merge.ts';
import type { Board, BoardFull, Id, Item, Request, ShotState, StyleSet, Variant } from '../../src/shared/types.ts';
import { LATER, NOW, board, item, names, picked, request, shot, style, variant } from './sample.ts';

type Step = (full: BoardFull) => Change | null;
/** What is there after these steps. */
const run = (full: BoardFull, ...steps: Step[]) => steps.reduce((at, step) => apply(at, step(at)!), full);
const named = (id: Id, patch: ItemPatch): Step => (at) => edit(at, id, patch);
const settle = (id: Id): Step => (at) => pick(at, [id]);
const refuse = (id: Id): Step => (at) => reject(at, [id]);
const give = (id: Id, to: Id): Step => (at) => carry(at, [id], to);
const gone = (...ids: Id[]): Step => (at) => remove(at, ids);
const paste = (name: string): Step => (at) => add(at, [{ code: '', name, note: '', wanted: 1, size: null, start: 1 }]);
const arrive = (full: BoardFull, itemId: Id, id: Id, createdAt = NOW) => addVariants(full, [{ itemId, variant: variant(id, { createdAt }) }]);

/** As it comes from the files: not one object in common. */
const read = (full: BoardFull): BoardFull => structuredClone(full);
const own = (full: BoardFull, id: Id): Item | undefined => full.items.find((one) => one.id === id);
const marksOf = ({ variants }: Item) => variants.map((one) => `${one.id} ${one.state} ${one.slot ?? '-'}`);
const marks = (full: BoardFull, id: Id) => { const one = own(full, id); return one && marksOf(one); };
const start = () => board([
  item('a', { variants: [variant('a1'), variant('a2')] }), item('b', { wanted: 2, variants: [picked('b1'), variant('b2')] }), item('c'),
  item('d', { variants: [variant('d1')] }),
]);

test('two values that hold the same', () => {
  const equal = [[1, 1], [null, null], [[], []], [{ a: 1, b: [2, { c: null }] }, { b: [2, { c: null }], a: 1 }]];
  const different = [
    [1, 2], [1, '1'], [null, {}], [{}, null], [undefined, null], [[], {}], [{ a: 1 }, { a: 1, b: 2 }], [{ a: undefined }, { b: undefined }], [[1, 2], [2, 1]],
    ['a', ['a']], [5, {}],
  ];
  for (const [a, b] of equal) assert.equal(same(a, b), true, JSON.stringify([a, b]));
  for (const [a, b] of different) assert.equal(same(a, b), false, JSON.stringify([a, b]));
});

test('settings of the board, field by field, those of the export too', () => {
  const base = start();
  const set = (patch: Partial<Board>, preset: Partial<Board['export']>): BoardFull =>
    ({ ...base, board: { ...base.board, ...patch, export: { ...base.board.export, ...preset } } });
  const mine = set({ variants: 5, template: 'Một <ten>' }, { square: true, margin: 10 });
  const theirs = read(set({ name: 'Nhà bếp', styleId: 's1', template: '<ten>' }, { pattern: '{ten}', margin: 20 }));
  const both = set({ name: 'Nhà bếp', styleId: 's1', variants: 5, template: 'Một <ten>' }, { pattern: '{ten}', square: true, margin: 10 });
  assert.deepEqual(mergeBoard(base, mine, theirs).board, both.board, 'mine wins where both changed');
});

test('the fields of an item, and its place', () => {
  const base = start();
  const mine = run(base, named('a', { name: 'Gấu', size: 224 }), (at) => move(at, 'd', 0));
  const theirs = read(run(base, named('a', { name: 'Bear', note: 'nâu' }), (at) => move(at, 'a', 2), named('d', { code: '9' })));
  const next = mergeBoard(base, mine, theirs);
  assert.deepEqual(next.items.map(({ id, name, note, code, size }) => [id, name, note, code, size]),
    [['d', 'd', '', '9', null], ['b', 'b', '', '', null], ['c', 'c', '', '', null], ['a', 'Gấu', 'nâu', '', 224]]);
});

test('pictures of both, each as the one who judged it left it', () => {
  const base = start();
  const mine = run(arrive(base, 'a', 'a4', LATER), settle('a1'), settle('b1'));
  const theirs = read(run(arrive(base, 'a', 'a3'), refuse('a2'), settle('a3'), settle('b2')));
  const next = mergeBoard(base, mine, theirs);
  assert.deepEqual(marks(next, 'a'), ['a1 picked 1', 'a2 rejected -', 'a3 picked 2', 'a4 new -'], 'two with one number come apart');
  assert.deepEqual(marks(next, 'b'), ['b1 new -', 'b2 picked 2'], 'freed here, and the other one settled there meanwhile');

  const [refused, freed] = [run(base, refuse('b1')), run(base, settle('b1'))];
  assert.equal(marks(mergeBoard(base, refused, read(freed)), 'b')![0], 'b1 rejected -', 'mine wins where both judged');
  assert.equal(marks(mergeBoard(base, freed, read(refused)), 'b')![0], 'b1 new -');

  // Freeing the first gives its number to the second. That is no judgement of the second.
  const two = board([item('a', { variants: [picked('a1', 1), picked('a2', 2)] })]);
  const join = (mine: Step, theirs: Step) => marks(mergeBoard(two, run(two, mine), read(run(two, theirs))), 'a');
  const joined = (one: Step, other: Step) => [join(one, other), join(other, one)];
  assert.deepEqual(joined(settle('a1'), named('a', { note: 'to' })), Array(2).fill(['a1 new -', 'a2 picked 1']));
  assert.deepEqual(joined(settle('a1'), refuse('a2')), Array(2).fill(['a1 new -', 'a2 rejected -']));

  const [late, early] = [arrive(base, 'c', 'c1', LATER), arrive(base, 'c', 'c2')];
  for (const [one, two] of [[late, early], [early, late]] as const) {
    assert.deepEqual(marks(mergeBoard(base, one, read(two)), 'c'), ['c2 new -', 'c1 new -'], 'the older one first, whoever joins them');
  }
});

test('rows that one side added or removed', () => {
  const base = start();
  const mine = run(base, paste('Của tôi'), gone('b', 'c', 'd'));
  const theirs = arrive(run(base, paste('Của họ'), named('b', { name: 'B' }), settle('d1')), 'c', 'c1');
  const [here, there] = [mergeBoard(base, mine, read(theirs)), mergeBoard(base, theirs, read(mine))].map((at) => names(at).sort());
  assert.deepEqual(here, ['Của họ', 'Của tôi', 'a', 'c'], 'a removed row comes back only when it got a picture since');
  assert.deepEqual(there, ['B', 'Của họ', 'Của tôi', 'a', 'c', 'd'], 'what I worked on is not removed under my hands');

  const equal = board([item('a', { rank: 'n1' }), item('b', { rank: 'n1' }), item('c')]);
  const moved = run(equal, (at) => move(at, 'c', 1));
  const left = names(mergeBoard(equal, moved, read(run(equal, gone('b', 'c')))));
  assert.deepEqual(left, ['a'], 'making room for another row is no work on it, nor is moving it');
});

test('a picture given to another item is there once', () => {
  const base = start();
  /** Where a1 is in the end, when I did these steps and they did those. */
  const join = (mine: Step[], theirs: Step[]) => mergeBoard(base, run(base, ...mine), read(run(base, ...theirs))).items
    .flatMap(({ id, variants }) => variants.filter((one) => one.id === 'a1').map(({ state, slot }) => `${id} ${state} ${slot ?? '-'}`)).join();
  const toC = give('a1', 'c');
  const rename = named('a', { name: 'A' });
  assert.deepEqual([join([toC], [rename]), join([rename], [toC])], ['c new -', 'c new -']);
  assert.deepEqual([join([toC], [give('a1', 'd')]), join([toC], [settle('a1')]), join([settle('a1')], [toC])], ['c new -', 'c new -', 'a picked 1'], 'mine wins');
  for (const id of ['a', 'c']) assert.deepEqual([join([toC], [gone(id)]), join([gone(id)], [toC])], ['c new -', 'c new -'], 'its new item stays with it');
  const away = [toC, gone('c')];
  assert.deepEqual([join([], away), join([named('b', { name: 'B' })], away)], ['', ''], 'removed with its new item');
  assert.equal(join([settle('a1')], away), 'a picked 1', 'unless I judged it meanwhile');
});

test('requests of both, and a picture that came is there', () => {
  const made = (...states: ShotState[]) =>
    request('R005kqvm', states.map((state, i) => shot(`R005kqvm-s0${i + 1}`, ['a'], state, { reason: state === 'failed' ? 'Bận' : null })));
  const old = request('R004aaaa', []);
  const holding = (...requests: Request[]) => board([item('a')], {}, [old, ...requests]);
  const base = holding(made('waiting', 'waiting', 'waiting', 'failed', 'waiting', 'waiting', 'done'));
  const mine = holding(made('done', 'failed', 'waiting', 'waiting', 'cancelled', 'cancelled', 'done'), request('R006mine', []));
  const theirs = holding(made('failed', 'done', 'cancelled', 'cancelled', 'failed', 'done', 'waiting'), request('R006abcd', []), request('R007abcd', []));
  const next = mergeBoard(base, mine, theirs);
  assert.deepEqual(next.requests.map(({ id }) => id), ['R004aaaa', 'R005kqvm', 'R006abcd', 'R006mine', 'R007abcd']);
  assert.deepEqual(next.requests[1]!.shots.map(({ state, reason }) => (reason ? `${state} ${reason}` : state)),
    ['done', 'done', 'cancelled', 'waiting', 'cancelled', 'done', 'done']);
  assert.deepEqual([mergeBoard(base, base, holding()), mergeBoard(base, mine, holding())].map(({ requests }) => requests.length), [1, 3],
    'one whose file is gone stays only when I changed it');
});

test('what the files say about themselves is theirs, and what is the same is their object', () => {
  const base = start();
  const same = named('b', { note: 'to' });
  const theirs: BoardFull = { ...read(run(base, same)), problems: ['Món c hỏng.'], unreadable: ['x'], elsewhere: ['R001abcd'] };
  const next = mergeBoard(base, run(base, named('a', { name: 'Gấu' }), same), theirs);
  assert.deepEqual([next.problems, next.unreadable, next.elsewhere], [theirs.problems, theirs.unreadable, theirs.elsewhere]);
  assert.deepEqual(next.items.map((one, i) => one === theirs.items[i]), [false, true, true, true], 'only the row I changed has to be saved');
  assert.ok(next.board === theirs.board && next.requests === theirs.requests);
  assert.equal(mergeBoard(base, run(base, same), theirs), theirs);
});

test('an item whose file cannot be read now stays with me only while I have changes in it', () => {
  const base = start();
  const theirs: BoardFull = { ...read(run(base, gone('b'))), unreadable: ['b'] };
  assert.equal(mergeBoard(base, base, theirs), theirs);
  assert.deepEqual(names(mergeBoard(base, run(base, named('b', { name: 'B' })), theirs)), ['a', 'B', 'c', 'd']);
});

test('what both have and the page never read: mine stays where I touched it', () => {
  // The answer to a save got lost, so the page does not know that the file is there.
  const base = start();
  const mine = run(base, paste('Gấu'));
  const { id } = mine.items.at(-1)!;
  const next = mergeBoard(base, run(mine, named(id, { name: 'Gấu bông' })), read(arrive(mine, id, 'n1')));
  assert.deepEqual([own(next, id)!.name, marks(next, id)], ['Gấu bông', ['n1 new -']]);

  const came = arrive(base, 'c', 'c1');
  const also = read(arrive(base, 'c', 'c1', LATER));
  assert.equal(mergeBoard(base, came, also), also, 'both windows took it in: nothing to save');
  const settled = run(came, settle('c1'));
  for (const [one, two] of [[settled, came], [came, settled]] as const) assert.deepEqual(marks(mergeBoard(base, one, read(two)), 'c'), ['c1 picked 1']);
  const asked = (state: ShotState): BoardFull => ({ ...base, requests: [request('R001abcd', [shot('R001abcd-s01', ['c'], state)])] });
  assert.equal(mergeBoard(base, asked('cancelled'), asked('waiting')).requests[0]!.shots[0]!.state, 'cancelled');
});

test('a style, with its reference pictures', () => {
  const base = style({ refs: ['a.png', 'b.png'] });
  const join = (mine: Partial<StyleSet>, theirs: Partial<StyleSet>) => mergeStyle(base, { ...base, ...mine }, { ...base, ...theirs });
  assert.deepEqual(join({ rules: 'Flat.' }, { name: 'Phẳng', rules: 'x' }), style({ name: 'Phẳng', rules: 'Flat.' }));
  const refs = (mine: string, theirs: string) => {
    const files = (all: string) => ({ refs: [...all].map((name) => `${name}.png`) });
    return join(files(mine), files(theirs)).refs.map((file) => file[0]).join('');
  };
  assert.equal(refs('bm', 'abt'), 'bmt', 'one removed here, one added on each side');
  assert.equal(refs('abm', 'abt'), 'abm', 'at most three: mine stays');
  assert.deepEqual([refs('ab', 'b'), refs('b', 'ab'), refs('ab', 'tba'), refs('tba', 'ab')], ['b', 'b', 'tba', 'tba']);
  const theirs = style({ name: 'Phẳng' });
  assert.equal(mergeStyle(base, base, theirs), theirs, 'nothing of mine: their very object');
  const made = mergeStyle(null, style({ refs: ['m.png'] }), style({ name: 'x', refs: ['t.png'] }));
  assert.deepEqual(made, style({ refs: ['m.png', 't.png'] }), 'made here, and there under the same id');
});

test('a picture that Git left in two rows is in one again, and stays settled', () => {
  // One gave a1 to another item while the other changed the row it came from.
  const twice = (a: Partial<Variant>, d: Partial<Variant>) => {
    const full = start();
    full.items[0]!.variants[0] = variant('a1', a);
    full.items[3]!.variants.push(variant('a1', d));
    return full;
  };
  const where = (full: BoardFull) => {
    const [here, there] = [run(start(), give('a1', 'd')), start()].map((base) => mergeBoard(base, base, read(full)).items);
    assert.deepEqual(here, there, 'the same on both machines');
    return here!.flatMap(({ id, variants }) => variants.filter((one) => one.id === 'a1').map(({ state }) => `${id} ${state}`)).join();
  };
  const settled: Partial<Variant> = { state: 'picked', slot: 1 };
  assert.deepEqual([where(twice(settled, {})), where(twice({}, settled)), where(twice({}, {}))], ['a picked', 'd picked', 'd new']);
  const refused: Partial<Variant> = { state: 'rejected' };
  assert.deepEqual([where(twice(refused, {})), where(twice({}, refused))], ['d new', 'a new'], 'it does not belong where it was rejected');
});

test('a drawn picture that an older file no longer names comes back, unless the files do not know its request', () => {
  const made = request('R001aaaa', [shot('R001aaaa-s01', ['a'], 'done')]);
  const drawn = variant('p1', { requestId: made.id });
  const full = board([item('a', { variants: [drawn] })], {}, [made]);
  const older = board([item('a')], {}, [made]);
  assert.deepEqual(marks(mergeBoard(full, full, older), 'a'), ['p1 new -'], 'Git put the item back while the page was saving');
  assert.deepEqual(marks(mergeBoard(full, full, board([item('a')])), 'a'), [], 'another branch, where it was never drawn');
  const brought = board([item('a', { variants: [variant('p2')] })], {}, [made]);
  assert.deepEqual(marks(mergeBoard(brought, brought, older), 'a'), [], 'one that a person added and took back');
});

test('two people settled on different pictures of an item that needs one: both stay, and each has its own number', () => {
  const base = board([item('a', { variants: [picked('a1'), variant('a2'), variant('a3')] })]);
  const [mine, theirs] = [run(base, settle('a2')), run(base, settle('a3'))];
  for (const [one, two] of [[mine, theirs], [theirs, mine]] as const) {
    const states = marks(mergeBoard(base, one, read(two)), 'a')!;
    assert.deepEqual([states[0], states.slice(1).map((mark) => mark.replace(/ \d$/, '')), states.slice(1).map((mark) => mark.at(-1)).sort()],
      ['a1 new -', ['a2 picked', 'a3 picked'], ['1', '2']], 'the export says that there is one too many');
  }
});

test('who draws a request: whoever was asked for that last, also when the other side has a picture of it by now', () => {
  const failed = request('R1', [shot('R1-s01', ['a'], 'failed'), shot('R1-s02', ['a'], 'waiting')]);
  const base = { ...start(), requests: [failed] };
  const goesOn = { ...base, requests: [{ ...failed, format: 3, by: 'chatgpt' as const, shots: failed.shots.map((one) => ({ ...one, state: 'waiting' as const, reason: null })) }] };
  const came = { ...base, requests: [{ ...failed, shots: failed.shots.map((one, n) => (n ? { ...one, state: 'done' as const } : one)) }] };
  for (const [mine, theirs] of [[goesOn, came], [came, goesOn]] as const) {
    const [one] = mergeBoard(base, mine, read(theirs)).requests;
    assert.deepEqual([one!.by, one!.format, one!.shots[1]!.state], ['chatgpt', 3, 'done']);
  }
  const taken = mergeBoard(goesOn, { ...goesOn, requests: [failed] }, read(goesOn)).requests[0]!;
  assert.deepEqual([taken.by, taken.format], [undefined, 1], 'and back to the chat');
});
