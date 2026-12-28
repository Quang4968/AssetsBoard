/** What is still to come: the numbers, the reasons, and which requests can be asked for again. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cancel, chatLine, coming } from '../../src/core/request.ts';
import { askable, isLeftOut, tally } from '../../src/core/tally.ts';
import type { BoardFull, Request, Painter } from '../../src/shared/types.ts';
import { LATER, board, item, picked, request, shot, variant } from './sample.ts';

/** "R001: a, b, came 1, waiting 2, failed 1" */
const say = (full: BoardFull) => tally(full).map(({ request: { id }, items, came, waiting, failed, elsewhere }) =>
  `${id}: ${items.join(', ')}; ${came} ${waiting} ${failed}${elsewhere ? ' elsewhere' : ''}`);
const holding = (...requests: Request[]) => board([item('a', { name: 'Gấu' }), item('b', { name: ' ', code: '61' }), item('c', { name: '' })], {}, requests);

test('requests with pictures to come, the latest first, counted in pictures', () => {
  const full = holding(
    request('R001', [shot('R001-s01', ['a', 'b', 'c'], 'waiting'), shot('R001-s02', ['a', 'b', 'c'], 'done'), shot('R001-s03', ['a', 'b'], 'failed')]),
    request('R002', [shot('R002-s01', ['a'], 'done'), shot('R002-s02', ['a'], 'cancelled')]), request('R003', [shot('R003-s01', ['c', 'gone'], 'failed')]),
  );
  full.items[0]!.variants = [variant('v1', { requestId: 'R001' }), variant('v2', { requestId: 'R001' }), variant('v3', { requestId: 'R002' })];
  full.elsewhere = ['R003'];
  assert.deepEqual(say(full), ['R003: món chưa có tên; 0 0 1 elsewhere', 'R001: Gấu, 61, món chưa có tên; 2 3 2'], 'nothing is left of the second one');
  assert.deepEqual(askable(tally(full)), ['R001'], 'the other one was made on another machine');
  assert.deepEqual(say(holding(request('R001', []))), []);
});

test('what the items do not need any more is not counted, and a request without a count can only be given up', () => {
  const made = request('R001', [shot('R001-s01', ['a', 'b'], 'waiting'), shot('R001-s02', ['a', 'b'], 'failed')]);
  const full = holding(made);
  full.items[0]!.variants = [picked('v1')];
  assert.deepEqual(say(full), ['R001: Gấu, 61; 0 1 1']);
  full.items[1]!.variants = [picked('w1')];
  assert.deepEqual([say(full), askable(tally(full)), coming(full).length], [['R001: Gấu, 61; 0 0 0'], [], 2], 'two pictures may still come');
  assert.deepEqual(say({ ...full, requests: [cancel(made)] }), []);
  assert.deepEqual(say({ ...full, requests: [{ ...made, shots: made.shots.slice(1) }] }), [], 'only one that failed, and nobody needs it');
  const extra = { ...made, shots: made.shots.map((one) => ({ ...one, extra: true })) };
  assert.deepEqual(say({ ...full, requests: [extra] }), ['R001: Gấu, 61; 0 2 2'], 'asked for although they had enough');
  const [away, unread] = [board([], {}, [made]), { ...board([], {}, [made]), unreadable: ['b'] }];
  assert.deepEqual([say(away), say(unread)], [[], ['R001: món chưa đọc được; 0 1 1']], 'an item that cannot be read for now is still one');
});

test('each reason once, with everything that was on those pictures', () => {
  const failed = (n: number, items: string[], reason: string | null) => shot(`R001-s0${n}`, items, 'failed', { reason });
  const full = holding(request('R001', [failed(1, ['a', 'b'], ' Hết lượt '), failed(2, ['a'], null), failed(3, ['c'], 'Hết lượt'), failed(4, ['a'], '')]));
  assert.deepEqual(tally(full)[0]!.reasons, ['“Hết lượt” (Gấu, 61 và món chưa có tên)', '“Không rõ lý do” (Gấu)']);
  full.items[0]!.variants = [variant('own', { createdAt: LATER })];
  assert.deepEqual(tally(full)[0]!.reasons, ['“Hết lượt” (Gấu, 61 và món chưa có tên)'], 'the person brought a picture of the bear');
});

test('the list and the canvas agree on what failed', () => {
  const made = request('R001', [shot('R001-s01', ['a', 'b', 'c'], 'failed'), shot('R001-s02', ['a'], 'failed', { from: 'v1', also: ['w1'] })]);
  const full = holding(made);
  full.items[0]!.variants = [picked('v1')];
  full.items[1]!.variants = [variant('w1')];
  const count = (at: BoardFull) => [tally(at).reduce((sum, { failed }) => sum + failed, 0), coming(at).filter(({ failed }) => failed).length];
  assert.deepEqual(count(full), [3, 3]);
  assert.deepEqual(count({ ...full, items: full.items.toSpliced(1, 1) }), [1, 1], 'one picture was to be made of both');
});

test('whether a line for the chat leaves an open request out', () => {
  const open = (id: string) => request(id, [shot(`${id}-s01`, ['a'], 'waiting')]);
  const full = holding(open('R001kqvm'), open('R002abcd'), open('R003zzzz'));
  full.elsewhere = ['R003zzzz'];
  assert.deepEqual(askable(tally(full)), ['R001kqvm', 'R002abcd'], 'the one made first comes first');
  const line = (...ids: string[]) => isLeftOut(full, chatLine('/p', 'do-choi', ids));
  assert.deepEqual([line('R002abcd'), line('R001kqvm', 'R002abcd'), isLeftOut(null, '')], [true, false, false]);
});

test('what ChatGPT is at work on is not asked for again: it would only be taken away from it', () => {
  const mine = (id: string, ...states: ('waiting' | 'failed' | 'done')[]) =>
    ({ ...request(id, states.map((state, n) => shot(`${id}-s0${n + 1}`, ['a'], state))), by: 'chatgpt' as const });
  const full = holding(mine('R001', 'waiting', 'done'), mine('R002', 'waiting', 'waiting'), mine('R003', 'waiting', 'failed'), request('R004', [shot('R004-s01', ['a'], 'waiting')]));
  // Not told by what it is drawing: a picture that has just been finished is not on the board yet, and for that moment nothing shall jump about.
  const now = { painter: { drawing: [] } as unknown as Painter, left: ['R002'] };
  assert.deepEqual(askable(tally(full), now), ['R002', 'R003', 'R004'], 'R002 is drawn by nobody, one of R003 failed, and R004 is for the chat');
  assert.deepEqual(askable(tally(full)), ['R001', 'R002', 'R003', 'R004'], 'where nobody knows ChatGPT it is up to somebody else');
  const [only, line] = [holding(mine('R001', 'waiting')), chatLine('/p', 'do-choi', ['R009'])];
  assert.deepEqual([isLeftOut(only, line, now), isLeftOut(only, line)], [false, true], 'and no notice offers to hand it over with another one');
});
