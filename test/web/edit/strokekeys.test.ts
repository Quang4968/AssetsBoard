/** Shift, which keeps a stroke straight, and the keys that change a brush. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tune } from '../../../src/web/edit/brushes.ts';
import { createRuler } from '../../../src/web/edit/stroke.ts';

/** `keys`: pressed one after the other. */
const tuned = (size: number, hard: number, strength: number, ...keys: string[]) => {
  const brush = { size, hard, strength };
  for (const key of keys) assert.ok(tune(brush, key), key);
  return [brush.size, brush.hard, brush.strength];
};

test('[ and ] make a brush about 15% smaller and larger, a small one by at least one px', () => {
  assert.deepEqual(tuned(100, 50, 100, ']'), [115, 50, 100]);
  assert.deepEqual(tuned(115, 50, 100, '['), [100, 50, 100]);
  const small = [tuned(1, 50, 100, ']'), tuned(3, 50, 100, '['), tuned(1, 50, 100, '['), tuned(190, 50, 100, ']', ']')];
  assert.deepEqual(small.map(([size]) => size), [2, 2, 1, 200]);
  assert.equal(tuned(22, 50, 100, ']', ']', ']', '[', '[', '[')[0], 22, 'the way there and back');
});

test('{ and } change how hard it is, digits its strength, other keys nothing', () => {
  assert.deepEqual(tuned(20, 60, 100, '{', '{'), [20, 40, 100]);
  assert.deepEqual([tuned(20, 95, 100, '}'), tuned(20, 4, 100, '{')].map(([, hard]) => hard), [100, 0]);
  assert.deepEqual([tuned(20, 60, 100, '3'), tuned(20, 60, 30, '0')].map(([, , strength]) => strength), [30, 100]);
  const brush = { size: 20, hard: 60, strength: 100 };
  for (const key of ['b', 'Enter', '-', 'ArrowUp', '', '12']) assert.equal(tune(brush, key), false, key);
  assert.deepEqual(brush, { size: 20, hard: 60, strength: 100 });
});

test('with Shift a stroke stays level or upright, as the hand began it', () => {
  const at = (x: number, y: number) => ({ x, y });
  const rule = createRuler(4);
  assert.deepEqual(rule(at(10, 10), false), at(10, 10));
  assert.deepEqual(rule(at(12, 11), false), at(12, 11));
  assert.equal(rule(at(14, 12), true), null, 'it is not clear yet which way the hand goes');
  assert.deepEqual(rule(at(20, 14), true), at(20, 11));
  assert.deepEqual(rule(at(22, 40), true), at(22, 11), 'it stays level, however far the hand goes down');
  assert.deepEqual(rule(at(24, 42), false), at(24, 42), 'without Shift it is free again');
  assert.deepEqual([rule(at(26, 41), true), rule(at(25, 60), true)], [null, at(24, 60)], 'and pressed again it can be the other way');
});
