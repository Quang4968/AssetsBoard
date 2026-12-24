import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createQueue } from '../../src/core/queue.ts';

test('jobs run one after the other, and one that fails stops nobody', async () => {
  const said: string[] = [];
  const inTurn = createQueue();
  const job = (name: string, fail = false) => async () => {
    said.push(`${name} begins`);
    await new Promise((done) => { setImmediate(done); });
    said.push(`${name} ends`);
    if (fail) throw new Error(name);
    return name;
  };
  const results = await Promise.allSettled([inTurn(job('a')), inTurn(job('b', true)), inTurn(job('c'))]);
  assert.deepEqual(said, ['a begins', 'a ends', 'b begins', 'b ends', 'c begins', 'c ends']);
  assert.deepEqual(results.map((one) => (one.status === 'fulfilled' ? one.value : String(one.reason))), ['a', 'Error: b', 'c']);
});
