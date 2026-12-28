/** Which file of the trash a picture was cut from, and what has to be cut anew to have pictures back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lacking } from '../../src/core/missing.ts';
import { beforeTrash, originalOf, toRestore } from '../../src/core/originals.ts';
import { pictureId } from '../../src/core/request.ts';
import type { BoardFull, Item, Missing, Request, Shot, Variant } from '../../src/shared/types.ts';
import { timeOf } from '../speed.ts';
import { NOW, board, item, request, shot, variant } from './sample.ts';

const AT = Date.parse(NOW);
const ID = 'R001kqvm';
const idOf = (file: string, cell = 0) => pictureId({ createdAt: NOW }, { file: `${file}.png` }, cell);
/** As the intake names it. `after`: ms from NOW until its file came. */
const drawn = (file: string, cell = 0, patch: Partial<Variant> = {}): Variant => variant(idOf(file, cell), { requestId: file.split('-')[0]!, ...patch });
const trash = (files: Record<string, number>) => new Map(Object.entries(files).map(([name, after]) => [name, { modified: AT + after }]));

test('the name of before', () => {
  for (const [name, before] of Object.entries({
    '20261228-095512-R001kqvm-s01.png': 'R001kqvm-s01.png', '20261228-095512-2-R001kqvm-s01.png': 'R001kqvm-s01.png', '20261228-095512-12-R001kqvm-s01 (1).webp': 'R001kqvm-s01 (1).webp',
    'R001kqvm-s01.png': 'R001kqvm-s01.png', '20261228-ghi-chu.png': '20261228-ghi-chu.png',
  })) assert.equal(beforeTrash(name), before);
});

test('among several files of one name it is the one with the time of the picture', () => {
  const requests = [request(ID, [shot(`${ID}-s01`, ['a', 'b'], 'done'), shot(`${ID}-s02`, ['a'], 'done')])];
  const one = drawn(`${ID}-s01`);
  const find = (files: Record<string, number>, from = one) => originalOf(requests, from, trash(files));
  const others = { '20261223-080000-R001kqvm-s01.png': -60_000, '20261223-100000-3-R001kqvm-s01.png': 45_000, '20261223-090000-R001kqvm-s02.png': 0, '20261223-090000-R001kqvm-s01.error.txt': 0, '20261223-090000-R007rlbg-s01.png': 0, '20261223-090000-do-choi': 0 };
  assert.equal(find(others), null, 'a broken one before it and a late one after it are others');
  assert.equal(find({ ...others, '20261223-090000-2-R001kqvm-s01.png': 0 }), '20261223-090000-2-R001kqvm-s01.png');
  assert.equal(find({ '20261223-090000-R006_rlbg_s1 (1).webp': 1 }), null, 'no name of a shot');
  assert.equal(find({ '20261223-090000-R001kqvm_s1 (1).webp': 1 }), '20261223-090000-R001kqvm_s1 (1).webp', 'as a hand or a tool may write it');
  assert.equal(find({ '20261223-090001-R001kqvm-s01.png': 1900, '20261223-090002-R001kqvm-s01.png': 900 }), '20261223-090002-R001kqvm-s01.png', 'the nearest');
  assert.equal(find({ '20261223-090000-R001kqvm-s01.png': 2000 }), '20261223-090000-R001kqvm-s01.png', 'exFAT counts in steps of two seconds');
  assert.equal(find({ '20261223-090000-R001kqvm-s01.png': 2001 }), null);
  assert.equal(find({ '20261223-090000-R001kqvm-s02.png': 0 }, drawn(`${ID}-s02`)), '20261223-090000-R001kqvm-s02.png');
  assert.equal(find({ '20261223-090000-R001kqvm-s01.png': 0 }, variant('mine')), null, 'a person brought it');
  assert.equal(originalOf([], one, trash({ '20261223-090000-R001kqvm-s01.png': 0 })), null, 'its request is not here, or cannot be read');
});

/** `lost`: what the server says is missing, each with its original. */
const having = (items: Item[], requests: Request[], lost: [Variant, string | null][]): BoardFull =>
  ({ ...board(items, {}, requests), missing: lost.map(([{ file }, original]): Missing => ({ file, hasSmall: false, original })) });
const short = (full: BoardFull, ...ids: string[]) => toRestore(full, ids).map(({ original, cells }) => [original, cells.map(({ cell, variant: { id } }) => `${cell} ${id}`)]);

test('one picture of a sheet brings back all that is missing of it, wherever they lie by now', () => {
  const [a, b, c] = [0, 1, 2].map((cell) => drawn(`${ID}-s01`, cell)) as [Variant, Variant, Variant];
  const other = drawn(`${ID}-s02`);
  // The second one was given to the item of the third.
  const items = [item('a', { variants: [a, other] }), item('b'), item('c', { variants: [c, b] })];
  const requests = [request(ID, [shot(`${ID}-s01`, ['a', 'b', 'c'], 'done'), shot(`${ID}-s02`, ['a'], 'done')])];
  assert.deepEqual(short(having(items, requests, [[a, 'x'], [b, 'x'], [other, 'y']]), a.id), [['x', [`0 ${a.id}`, `1 ${b.id}`]]], 'the third one is there');
  assert.deepEqual(short(having(items, requests, [[c, 'x'], [b, 'x'], [other, 'y']]), other.id, b.id, c.id), [['y', [`0 ${other.id}`]], ['x', [`2 ${c.id}`, `1 ${b.id}`]]], 'each original once');
  assert.deepEqual(short(having(items, requests, [[a, null]]), a.id), []);
  assert.deepEqual(short(having(items, requests, [[a, 'x']]), other.id), [], 'that one is not missing');
});

test('what a part was put into comes back before it', () => {
  const part = (from: Variant): Partial<Shot> => ({ from: from.id, wish: 'nơ đỏ', area: 'vung-1.png' });
  const first = drawn('R001abcd-s01');
  const second = drawn('R002abcd-s01', 0, { parent: first.id });
  const third = drawn('R003abcd-s01', 0, { parent: second.id });
  const whole = drawn('R004abcd-s01', 0, { parent: first.id, check: true });
  const requests = [
    request('R001abcd', [shot('R001abcd-s01', ['a'], 'done')]), request('R002abcd', [shot('R002abcd-s01', ['a'], 'done', part(first))]),
    request('R003abcd', [shot('R003abcd-s01', ['a'], 'done', part(second))]), request('R004abcd', [shot('R004abcd-s01', ['a'], 'done', part(first))]),
  ];
  const order = (lost: [Variant, string | null][], ...ids: string[]) => short(having([item('a', { variants: [first, second, third, whole] })], requests, lost), ...ids).map(([original]) => original);
  assert.deepEqual(order([[first, '1'], [second, '2'], [third, '3']], third.id, first.id), ['1', '2', '3']);
  assert.deepEqual(order([[first, '1'], [third, '3']], third.id), ['3'], 'the one between them is there');
  assert.deepEqual(order([[second, null], [third, '3']], third.id), ['3'], 'it is tried, and whoever cuts it says what is missing');
  assert.deepEqual(order([[first, '1'], [whole, '4']], whole.id), ['4'], 'this one was never put into anything');
});

test('a whole folder that is gone holds nobody up: thousands of pictures, and as many files in the trash', () => {
  const [items, requests, files]: [Item[], Request[], Record<string, number>] = [[], [], {}];
  for (let r = 1; r <= 300; r++) {
    const id = `R${String(r).padStart(3, '0')}abcd`;
    const shots = Array.from({ length: 10 }, (_, n) => shot(`${id}-s${String(n + 1).padStart(2, '0')}`, [`${id}x${n}`], 'done'));
    requests.push(request(id, shots));
    for (const [n, { file }] of shots.entries()) {
      const after = (r * 10 + n) * 30_000;
      items.push(item(`${id}x${n}`, { variants: [drawn(file.replace('.png', ''), 0, { createdAt: new Date(AT + after).toISOString() })] }));
      files[`20261228-095512-${file}`] = after;
    }
  }
  const [variants, all] = [items.flatMap((one) => one.variants), trash(files)];
  let lost: [Variant, string | null][] = [];
  const spent = timeOf(() => { lost = variants.map((one) => [one, originalOf(requests, one, all)]); });
  assert.ok(lost.every(([{ id }, original]) => original && id.startsWith(beforeTrash(original).replace('.png', ''))));
  assert.ok(spent < 1000, `${Math.round(spent)} ms to find them`);
  const full = having(items, requests, lost);
  // A notice that names all of them asks this with every change on the page.
  const asked = timeOf(() => { assert.equal(lacking(full, variants.map(({ id }) => id)).length, 3000); });
  assert.ok(asked < 40, `${Math.round(asked)} ms to look them up`);
});
