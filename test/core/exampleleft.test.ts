/** A picture that a new item was to be like leaves the board: the new item is still to come, and can be asked for once more. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BoardFull, Request } from '../../src/shared/types.ts';
import { coming, makeRequest, resume } from '../../src/core/request.ts';
import { counts, isNeeded, statusOf } from '../../src/core/status.ts';
import { board, item, NOW, variant } from './sample.ts';

const items = [item('gau', { name: 'Gấu bông', variants: [variant('v1'), variant('v2')] }), item('moi', { name: 'Voi' })];
const failed = (one: Request): Request => ({ ...one, shots: one.shots.map((shot) => ({ ...shot, state: 'failed', reason: 'Hết lượt' })) });
/** Without these pictures. */
const less = ({ items: all, ...full }: BoardFull, ...gone: string[]): BoardFull => ({ ...full, items: all.map((one) => ({ ...one, variants: one.variants.filter(({ id }) => !gone.includes(id)) })) });

test('one that failed stays on the canvas without its example, and goes on without it', () => {
  const made = failed(makeRequest(board(items, { variants: 1 }), { kind: 'new', text: 'voi xám', like: ['v1', 'v2'] }, null, NOW, 'moi'));
  assert.deepEqual(made.shots[0]!.named, ['v1', 'v2']);
  for (const [gone, left] of [[['v1'], ['v2']], [['v1', 'v2'], []]] as const) {
    const at = less(board(items, {}, [made]), ...gone);
    assert.deepEqual([coming(at).map(({ itemId, failed: why }) => [itemId, why]), counts(at).waiting, statusOf(at, at.items[1]!).failed], [[['moi', 'Hết lượt']], 1, 'Hết lượt'], gone.join());
    const [shot] = resume(made, at, null).shots;
    assert.deepEqual([shot!.state, shot!.named], ['waiting', left]);
  }
});

test('a picture that its words name, or that it starts from, is still needed', () => {
  const full = board(items, { variants: 1 });
  const named = failed(makeRequest(full, { kind: 'new', text: 'voi như @[v1]', like: ['v2'] }, null, NOW, 'moi'));
  assert.deepEqual([['v2'], ['v1']].map((gone) => isNeeded(less(full, ...gone), named, named.shots[0]!)), [true, false]);
  const again = failed(makeRequest(full, { kind: 'again', pictures: ['v1'], wish: 'đỏ', together: false }, null, NOW));
  assert.equal(coming(less(board(items, {}, [again]), 'v1')).length, 0);
});
