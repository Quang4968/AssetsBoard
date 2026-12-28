/** `<màu>` with several values: what is drawn, in which order, and what becomes of it when it is asked for again. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, edit, remove } from '../../src/core/board.ts';
import { readRequest, writeJson } from '../../src/core/files.ts';
import { itemFor, makeRequest, pictureId, planRequest, requestText, resume, wordsOf } from '../../src/core/request.ts';
import type { Ask, BoardFull, Id, Request, Shot, ShotState } from '../../src/shared/types.ts';
import { NOW, board, item, style, variant } from './sample.ts';

const some = (count: number, patch: Parameters<typeof board>[1] = {}) =>
  board(Array.from({ length: count }, (_, n) => item(`i${n + 1}`, { name: `Món ${n + 1}`, variants: [variant(`v${n + 1}`)] })), { template: '<tên> màu <màu>', variants: 1, ...patch });
const items = (full: BoardFull, values?: Ask['values'], versions?: number): Ask => ({ kind: 'items', items: full.items.map(({ id }) => id), values, versions });
const again = (pictures: Id[], wish: string, values?: Ask['values'], versions?: number): Ask => ({ kind: 'again', pictures, wish, together: false, values, versions });
const colours = { màu: ['đỏ', 'vàng'] };
const inState = (made: Request, ...states: ShotState[]): Request =>
  ({ ...made, shots: made.shots.map((one, n) => ({ ...one, state: states[n] ?? one.state, reason: states[n] === 'failed' ? 'Hết lượt' : null })) });
const linesOf = ({ shots }: Request) => shots.map(({ items: on, from, wish, fill }) => [from ?? on.join('+'), wish, ...Object.values(fill)].filter(Boolean).join(' '));

test('everything is drawn once with every value before anything comes a second time: the quota may end on the way', () => {
  const full = some(8);
  const ask = items(full, colours, 2);
  const made = makeRequest(full, ask, style(), NOW);
  const once = ['i1+i2+i3+i4 đỏ', 'i5+i6+i7+i8 đỏ', 'i1+i2+i3+i4 vàng', 'i5+i6+i7+i8 vàng'];
  assert.deepEqual(linesOf(made), [...once, ...once]);
  assert.deepEqual(planRequest(full, ask, style()), { items: full.items.map(({ id }) => id), shots: 8, pictures: 32, minutes: 8, problem: null });
  assert.match(made.shots[3]!.prompt, /Row 1: Món 5 màu vàng; Món 6 màu vàng\. Row 2: Món 7 màu vàng; Món 8 màu vàng\. Casual/);
  const redrawn = makeRequest(full, again(['v2', 'v1'], 'nơ <màu>, viền <viền>', { màu: ['đỏ', 'vàng'], viền: ['bạc'] }), null, NOW);
  assert.deepEqual(linesOf(redrawn), ['v2 nơ đỏ, viền bạc', 'v1 nơ đỏ, viền bạc', 'v2 nơ vàng, viền bạc', 'v1 nơ vàng, viền bạc']);
  assert.ok(redrawn.shots.every(({ fill }) => !Object.keys(fill).length), 'the words that were typed have the values in them');
  assert.deepEqual(linesOf(makeRequest(full, { kind: 'new', text: 'Gấu <màu>', values: colours }, null, NOW, 'i1')), ['i1 Gấu đỏ', 'i1 Gấu vàng'], 'one new item with a picture for each');

  // The quota ended after the third sheet. What is left goes on in its order and with its values.
  const left = resume(inState(made, 'done', 'done', 'done', 'failed'), full, style());
  assert.deepEqual(linesOf(left), linesOf(made));
  const files = [...requestText(full, left, style(), '/p').matchAll(/^### \d+\. \w+-(s\d+)\.png$/gm)].map(([, file]) => file);
  assert.deepEqual(files, ['s04', 's05', 's06', 's07', 's08']);
});

test('without a mark values say nothing, and the number of versions is the one asked for, else that of the board', () => {
  const full = some(2, { template: '<tên>', variants: 3 });
  const shots = (ask: Ask) => planRequest(full, ask, null).shots;
  assert.deepEqual([shots(items(full, colours)), shots(items(full, undefined, 1)), shots(again(['v1'], 'x', colours, 2)), shots(again(['v1', 'v2'], 'x'))], [3, 1, 2, 6]);
});

test('a mark without a value, or with one that says nothing, holds the request back', () => {
  const full = some(2);
  const problem = (ask: Ask) => planRequest(full, ask, null).problem;
  assert.equal(problem(items(full)), 'Điền giá trị cho <màu> rồi tạo ảnh.');
  assert.equal(problem(again(['v1'], 'nơ <màu> <cỡ>', { ...colours, cỡ: [' ', ''] })), 'Điền giá trị cho <cỡ> rồi tạo ảnh.');
  assert.throws(() => makeRequest(full, { kind: 'new', text: 'Gấu <màu>' }, null, NOW, 'i1'), /Điền giá trị cho <màu>/);
  assert.equal(problem({ kind: 'new', text: '<con>', values: { con: ['gấu', '...'] } }), 'Gõ mô tả món cần vẽ rồi tạo ảnh.');
  assert.equal(problem(again(['v1'], '<màu>', { màu: ['.'] })), 'Gõ điều muốn đổi rồi tạo ảnh.');
  assert.equal(problem(items(full, { MÀU: ['đỏ'] })), null);
});

test('asked for again, a picture has the words of now and the value it had', () => {
  const full = some(1);
  const old = inState(makeRequest(full, items(full, colours), style(), NOW), 'failed', 'failed');
  const starts = (at: BoardFull) => resume(old, at, style()).shots.map(({ prompt }) => prompt.split('. ')[0]);
  const set = (template: string, name = 'Món 1') => { const at = apply(full, edit(full, 'i1', { name }) ?? { type: 'add', items: [] }); return { ...at, board: { ...at.board, template } }; };
  assert.deepEqual(starts(set('<tên> màu <màu>', 'Gấu')), ['Gấu màu đỏ', 'Gấu màu vàng']);
  assert.deepEqual(starts(set('Một <tên> <MÀU>, to')), ['Một Món 1 đỏ, to', 'Một Món 1 vàng, to']);
  // The sentence does not ask for a colour any more, or for something nobody has filled in: two pictures would be the same, or have a mark in them.
  for (const template of ['<tên>', '<tên> bằng <chất liệu>', '<tên> màu <màu>, <cỡ>']) assert.deepEqual(starts(set(template, 'Gấu')), ['Món 1 màu đỏ', 'Món 1 màu vàng'], template);
});

test('asked for again, nothing names a picture that is not there', () => {
  const full = { ...some(6, { template: '<tên>, như @[v2]' }) };
  const old = inState(makeRequest(full, { kind: 'items', items: ['i1'] }, null, NOW), 'failed');
  const next = (at: BoardFull) => { const [one] = resume(old, at, null).shots as [Shot]; return [one.state, one.named.join(), one.prompt.split('. ')[0]]; };
  const set = (template: string, at: BoardFull = full) => ({ ...at, board: { ...at.board, template } });
  const without = apply(full, remove(full, ['i2'])!);
  assert.deepEqual(next(full), ['waiting', 'v2', 'Món 1, như reference image 1']);
  assert.deepEqual(next(set('<tên> như @[v3]')), ['waiting', 'v3', 'Món 1 như reference image 1'], 'another picture, with it in the text');
  assert.deepEqual(next(without), ['cancelled', 'v2', 'Món 1, như reference image 1'], 'it cannot be drawn like that any more');
  assert.deepEqual(next(set('<tên>', without)), ['waiting', '', 'Món 1'], 'but in other words it can');
  assert.deepEqual(next(set('<tên> như @[v2]', { ...without, unreadable: ['i2'] })), ['waiting', 'v2', 'Món 1, như reference image 1'], 'its file may be back in a moment');
  assert.deepEqual(next(set('<tên> @[v2] @[v3] @[v4] @[v5] @[v6]')), ['waiting', 'v2', 'Món 1, như reference image 1'], 'more than can go along');
});

test('a request from before there were names, values and outlines goes on', () => {
  const full = some(3, { template: '<tên>, <mô tả>' });
  for (const ask of [items(full), again(['v1'], 'to hơn')]) {
    const made = makeRequest(full, ask, style(), NOW);
    const file = JSON.parse(writeJson(made)) as { shots: Record<string, unknown>[] };
    for (const shot of file.shots) for (const field of ['named', 'fill', 'area']) delete shot[field];
    const old = readRequest(file);
    assert.deepEqual(old, made);
    assert.deepEqual(resume(inState(old, 'failed'), full, style()), { ...made, shots: made.shots.map((one) => ({ ...one, tries: 1 })) });
    assert.equal(requestText(full, old, style(), '/p'), requestText(full, made, style(), '/p'));
  }
});

test('the words behind a picture say its values too', () => {
  const full = some(1);
  const made = makeRequest(full, items(full, colours), null, NOW);
  const came = made.shots.map((shot) => variant(pictureId(made, shot, 0), { requestId: made.id }));
  const at: BoardFull = { ...full, requests: [made], items: [{ ...full.items[0]!, note: 'gỗ', variants: came }] };
  assert.deepEqual(came.map(({ id }) => wordsOf(at, id)), ['Món 1, gỗ, đỏ', 'Món 1, gỗ, vàng']);
});

test('a new item is called by the words alone', () => {
  const full = board([item('a', { name: 'Thỏ', variants: [variant('w1')] })]);
  assert.deepEqual([itemFor(full, { kind: 'new', text: 'Một quả lê vàng căng tròn, cuống nâu ngắn.', idea: 'quả lê vàng có lá' })].map(({ name, note }) => [name, note]),
    [['Quả lê vàng có lá', 'Một quả lê vàng căng tròn, cuống nâu ngắn.']], 'called the way the person has called it, whatever an AI has made of that');
  const row = (text: string, values?: Ask['values']) => { const { name, note } = itemFor(full, { kind: 'new', text, values }); return `${name} | ${note}`; };
  assert.equal(row('Gấu bông <màu>, nơ như @[w1]', colours), 'Gấu bông | nơ như Thỏ');
  assert.equal(row('Gấu bông <màu>, nơ như @[w1]', { màu: ['đỏ'] }), 'Gấu bông đỏ | nơ như Thỏ', 'with one value it is that one');
  assert.equal(row('gấu <màu> <cỡ>. Đeo nơ.', { ...colours, cỡ: ['to'] }), 'Gấu to | Đeo nơ');
  assert.deepEqual([row('<con vật>', { 'con vật': ['gấu', 'thỏ'] }), row('@[w1]'), row('gấu bông, nâu')], ['Con vật | ', 'Thỏ | ', 'Gấu bông | nâu']);
  // What it shall be like is no part of its name.
  assert.equal(row('gấu trúc bông như @[w1], có nơ đỏ'), 'Gấu trúc bông | gấu trúc bông như Thỏ, có nơ đỏ');
  assert.equal(row('voi con cùng kiểu với @[w1]. Màu xám.'), 'Voi con | voi con cùng kiểu với Thỏ. Màu xám.');
  assert.deepEqual([row('cốc @[w1]'), row('Cốc, giống @[w1] nhưng đỏ'), row('như @[w1] nhưng to hơn')], ['Cốc | cốc Thỏ', 'Cốc | giống Thỏ nhưng đỏ', 'Như Thỏ nhưng to hơn | ']);
});

test('so much at once that nobody can have meant it is not asked for', () => {
  const full = some(40, { template: '<tên> màu <a> <b>', mode: 'single' });
  const values = (count: number) => ({ a: Array.from({ length: count }, (_, n) => `a${n}`), b: ['x'] });
  assert.equal(planRequest(full, items(full, values(7)), null).problem, null);
  const { problem, shots } = planRequest(full, items(full, values(8)), null);
  assert.deepEqual([shots, problem], [320, 'Một lần gửi được nhiều nhất 300 lượt vẽ, đang là 320. Bớt giá trị, bớt món hoặc bớt số bản rồi tạo ảnh.']);
});
