/** Asking again for what failed or never came: what is still needed, and in which words. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addVariants, apply, bring, edit, invert, pick, remove } from '../../src/core/board.ts';
import { cancel, isNeeded, makeRequest, requestText, resume } from '../../src/core/request.ts';
import type { Ask, BoardFull, Id, Item, Request, Shot, ShotState } from '../../src/shared/types.ts';
import { LATER, NOW, board, item, picked, request, shot, style, variant } from './sample.ts';

const some = (count: number, patch: Parameters<typeof board>[1] = {}) =>
  board(Array.from({ length: count }, (_, i) => item(`i${i + 1}`, { name: `Món ${i + 1}` })), patch);
const all = (full: BoardFull): Ask => ({ kind: 'items', items: full.items.map(({ id }) => id) });
const again = (pictures: Id[], wish = 'to hơn', together = false): Ask => ({ kind: 'again', pictures, wish, together });
const make = (full: BoardFull, ask = all(full), look: Parameters<typeof makeRequest>[2] = style()) => makeRequest(full, ask, look, NOW);
const inState = (made: Request, ...states: ShotState[]): Request =>
  ({ ...made, shots: made.shots.map((one, i) => ({ ...one, state: states[i] ?? one.state, reason: states[i] === 'failed' ? 'Bận' : null })) });

test('asked for again, failed and waiting pictures get the words the items have now', () => {
  const full = some(7, { variants: 1, mode: 'single' });
  const old = inState(make(full), 'done', 'failed', 'waiting', 'cancelled', 'failed', 'waiting', 'failed');
  const fixes: [string, Partial<Item>][] = [
    ['i1', { name: 'A' }], ['i2', { name: 'Hộp nhạc', note: 'gỗ' }], ['i4', { name: 'D' }], ['i5', { name: '', note: '' }],
  ];
  const now = apply(fixes.reduce((at, [id, patch]) => apply(at, edit(at, id, patch)!), full), remove(full, ['i7'])!);
  const next = resume(old, now, style({ rules: 'Flat.', refs: [] }));
  assert.deepEqual(next.shots.map(({ state }) => state), ['done', 'waiting', 'waiting', 'cancelled', 'waiting', 'waiting', 'cancelled']);
  assert.ok(next.shots.every(({ state, reason }) => state !== 'waiting' || reason === null));
  assert.match(next.shots[1]!.prompt, /^Hộp nhạc, gỗ\. Casual mobile game item sprite: Flat\. Three-quarter/);
  assert.match(next.shots[2]!.prompt, /^Món 3\. .*: Flat\./, 'one that never came, too');
  const words = ({ shots }: Request) => [0, 3, 4, 6].map((i) => shots[i]!.prompt);
  assert.deepEqual(words(next), words(old), 'done, given up, an item that says nothing, one that left the board');
  const rest = ({ shots }: Request) => shots.map(({ prompt, state, reason, tries, ...others }) => others);
  assert.deepEqual(rest(next), rest(old), 'a late picture still fits');
  assert.equal(old.shots[1]!.state, 'failed', 'the old one is untouched');
});

test('asked for again, a sheet keeps its items and its grid', () => {
  const full = some(4, { variants: 1 });
  const made = inState(make(full), 'failed');
  // A sheet from the days of another layout, and an item that grew since.
  const old = { ...made, shots: [{ ...made.shots[0]!, columns: 4, rows: 1, width: 1536 }] };
  const now = apply(apply(full, edit(full, 'i2', { size: 2000, note: 'to' })!), edit(full, 'i3', { name: 'Xe' })!);
  const [again] = resume(old, now, style()).shots;
  assert.match(again!.prompt, /exactly four separate items in a grid of 4 columns and 1 row on .* Row 1: Món 1; Món 2, to; Xe; Món 4\. Casual/);
  assert.deepEqual([again!.items, again!.columns, again!.rows, again!.width], [['i1', 'i2', 'i3', 'i4'], 4, 1, 1536]);
  assert.equal(resume(old, apply(now, remove(now, ['i4'])!), style()).shots[0]!.prompt, old.shots[0]!.prompt);
  assert.equal(resume(old, now, null).shots[0]!.prompt, old.shots[0]!.prompt, 'without its style only the old words tell what the style said');
  const plain = resume({ ...old, styleId: null }, now, null);
  assert.match(plain.shots[0]!.prompt, /Món 2, to; Xe; .* Casual mobile game item sprites\. /, 'one that never had a style');
});

test('asked for again, a new version still starts from its picture and keeps the wish', () => {
  const full = board([item('a', { name: 'Gấu', variants: [variant('v1'), variant('v2')] })], { variants: 1 });
  const now = apply(full, edit(full, 'a', { note: 'nơ đỏ' })!);
  const next = (ask: Ask, look: Parameters<typeof make>[2] = style()) => resume(inState(make(full, ask), 'failed'), now, look).shots[0]!;
  const one = next(again(['v1'], 'to hơn'));
  assert.match(one.prompt, /^Gấu, nơ đỏ\. The last reference image is this very item: .* change only this: to hơn\. Casual/);
  assert.deepEqual([one.from, one.also, one.wish, one.state], ['v1', [], 'to hơn', 'waiting']);
  const both = next(again(['v2', 'v1'], 'đứng cạnh nhau', true), style({ rules: 'Flat.' }));
  assert.match(both.prompt, /^đứng cạnh nhau\. The last two reference images show .* reference images: Flat\. /, 'the style as it is now');
  assert.deepEqual([both.from, both.also], ['v2', ['v1']]);
  const typed = resume(inState(makeRequest(full, { kind: 'new', text: 'gấu trắng' }, style(), NOW, 'a'), 'failed'), now, style()).shots[0]!;
  assert.match(typed.prompt, /^gấu trắng\. Casual/, 'what was typed for this very picture counts, not the words of its item');
  const nameless = apply(full, edit(full, 'a', { name: '' })!);
  assert.match(resume(inState(make(full, again(['v1'], 'to hơn')), 'failed'), nameless, style()).shots[0]!.prompt, /^The last reference image/);
});

/** The shots that are asked for again, by their items. */
const wanted = (made: Request, full: BoardFull) => resume(made, full, null).shots.filter(({ state }) => state === 'waiting').map(({ items }) => items.join('+'));

test('asked for again the day after, nobody pays for what is not needed any more', () => {
  // The quota ended after the first version of four items. They are settled, and three rows went off the board.
  const full = some(8, { variants: 2, mode: 'single' });
  const old = { ...inState(make(full), 'done', 'done', 'done', 'done', 'failed'), styleId: null };
  const came = addVariants(full, full.items.slice(0, 4).map(({ id }) => ({ itemId: id, variant: variant(`${id}v`, { requestId: old.id }) })));
  const settled = apply(came, pick(came, full.items.slice(0, 4).map(({ id }) => `${id}v`))!);
  const now = apply(settled, remove(settled, ['i5', 'i6', 'i7'])!);
  assert.deepEqual(wanted(old, now), ['i8', 'i8']);
  assert.match(requestText(now, resume(old, now, null), null, '/p'), /Tạo đúng 2 ảnh/);
  const states = resume(old, now, null).shots.map(({ state }) => state);
  assert.deepEqual(states, [...Array(4).fill('done'), ...Array(3).fill('cancelled'), 'waiting', ...Array(7).fill('cancelled'), 'waiting']);
  const freed = apply(now, pick(now, ['i1v'])!);
  assert.deepEqual(wanted(old, freed), ['i8', 'i1', 'i8'], 'one that is free again needs another version');
});

test('a sheet is drawn again as long as one of its items needs it', () => {
  const made = request('R001', [shot('R001-s01', ['a', 'b'], 'failed'), shot('R001-s02', ['b', 'c'], 'waiting'), shot('R001-s03', ['c', 'gone'], 'failed')]);
  const of = (count: number) => item('c', { wanted: count, variants: [picked('c1')] });
  const full = board([item('a'), item('b', { variants: [picked('b1')] }), of(1)]);
  assert.deepEqual(wanted(made, full), ['a+b']);
  assert.deepEqual(wanted(made, board([item('b'), of(2)])), ['a+b', 'b+c', 'c+gone'], 'one of two pictures is settled');
  assert.deepEqual(wanted(made, { ...full, unreadable: ['gone'] }), ['a+b', 'c+gone'], 'a row whose file cannot be read for now is still a row');
  assert.deepEqual(wanted(made, board([])), []);
});

test('what failed is not drawn again for items that got a picture from elsewhere since', () => {
  const made = request('R001', [shot('R001-s01', ['a', 'b'], 'failed'), shot('R001-s02', ['a', 'b'], 'waiting')]);
  const got = (id: Id, from: string) => item(id, { variants: [variant(`${id}1`, { requestId: from, createdAt: LATER })] });
  assert.deepEqual(wanted(made, board([got('a', 'R002'), got('b', 'R002')])), ['a+b'], 'only what still waits');
  assert.deepEqual(wanted(made, board([got('a', 'R002'), item('b')])), ['a+b', 'a+b'], 'one of them still has none');
  assert.deepEqual(wanted(made, board([got('a', 'R001'), got('b', 'R001')])), ['a+b', 'a+b'], 'another version of the same request is none');
});

/** After each of these is settled on, one after the other. */
const settle = (full: BoardFull, ...ids: Id[]) => ids.reduce((at, id) => apply(at, pick(at, [id])!), full);

test('new versions of a settled picture are asked for again, until one that came since is settled', () => {
  const full = board([item('a', { variants: [picked('v1'), variant('v2')] }), item('b')], { variants: 2 });
  const made = inState(make(full, again(['v1']), null), 'failed');
  assert.deepEqual(wanted(made, full), ['a', 'a'], 'whoever asked wants something better than what is settled');
  const since = [variant('v3', { requestId: made.id, parent: 'v1' }), variant('v4', { createdAt: LATER })];
  const came = addVariants(full, since.map((one) => ({ itemId: 'a', variant: one })));
  assert.deepEqual([wanted(made, came), wanted(made, settle(came, 'v2'))], [['a', 'a'], ['a', 'a']]);
  assert.deepEqual([wanted(made, settle(came, 'v3')), wanted(made, settle(came, 'v3', 'v1'))], [[], ['a', 'a']], 'back to the old one: another is wanted again');
  assert.deepEqual(wanted(made, settle(came, 'v4')), [], 'also one that a person added since');
  assert.deepEqual(wanted(made, apply(full, remove(full, ['a'])!)), []);

  const bare = board([item('a')]);
  const own = bring(bare, 'a', [variant('v1')])!;
  const redo = make(apply(bare, own), again(['v1']), null);
  assert.equal(wanted(redo, apply(bare, own)).length, 3);
  assert.deepEqual(wanted(redo, apply(apply(bare, own), invert(own))), [], 'the picture they start from was taken back');
});

test('more pictures of an item that had enough are needed until one that came since is settled', () => {
  const full = board([item('a', { variants: [picked('v1')] }), item('b')], { variants: 1 });
  const made = make(full);
  assert.deepEqual([made.shots[0]!.items, made.shots[0]!.extra], [['a', 'b'], true]);
  /** Which items of the sheet still need it. */
  const needed = (at: BoardFull, patch: Partial<Shot> = {}) => ['a', 'b'].filter((id) => isNeeded(at, made, { ...made.shots[0]!, ...patch, items: [id] })).join('');
  assert.deepEqual([needed(full), needed(full, { state: 'failed' }), needed(full, { extra: false })], ['ab', 'ab', 'b'], 'without the mark a has what it needs');
  const came = addVariants(full, [{ itemId: 'a', variant: variant('n1', { requestId: made.id }) }, { itemId: 'b', variant: variant('own', { createdAt: LATER }) }]);
  assert.deepEqual([needed(came), needed(came, { state: 'failed' })], ['ab', 'a'], 'b got one from elsewhere since it failed');
  assert.deepEqual([needed(settle(came, 'n1')), needed(settle(came, 'n1', 'own'))], ['b', '']);
  assert.equal(needed(settle(came, 'v1', 'n1', 'v1')), 'ab', 'the person went back to the old one');
});

test('the person gives up on what has not come', () => {
  const states: ShotState[] = ['done', 'failed', 'waiting', 'cancelled'];
  const old = request('R001', states.map((state, i) => shot(`R001-s0${i + 1}`, ['a'], state)));
  assert.deepEqual(cancel(old).shots.map(({ state }) => state), ['done', 'cancelled', 'cancelled', 'cancelled']);
});
