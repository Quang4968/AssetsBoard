/** Which values stand in a text that was copied elsewhere. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { valuesIn } from '../../../src/web/panels/values.ts';

test('several values come out of lines, cells, and a list with commas', () => {
  assert.deepEqual(valuesIn('đỏ\r\nxanh lá\n\n  vàng  \n'), ['đỏ', 'xanh lá', 'vàng']);
  assert.deepEqual(valuesIn('đỏ\tvàng\t\n"tím ""than"""\t'), ['đỏ', 'vàng', 'tím "than"']);
  assert.deepEqual(valuesIn('đỏ, xanh lá,vàng;tím, '), ['đỏ', 'xanh lá', 'vàng', 'tím']);
  assert.deepEqual(valuesIn('- đỏ\n- xanh lá'), ['đỏ', 'xanh lá'], 'the marks of a list are no part of it');
});

test('in lines a comma belongs to the value, and one between two digits is no comma at all', () => {
  assert.deepEqual(valuesIn('đỏ, có chấm bi\nxanh'), ['đỏ, có chấm bi', 'xanh']);
  assert.deepEqual(valuesIn('cao 1,5 m'), ['cao 1,5 m']);
  assert.deepEqual(valuesIn('đỏ đun'), ['đỏ đun']);
  assert.deepEqual([valuesIn(' '), valuesIn(',;')], [[], []]);
});
