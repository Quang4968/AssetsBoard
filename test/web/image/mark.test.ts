/** The same picture has the same name on every machine, and another one has another name. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markOf } from '../../../src/web/image/mark.ts';
import { blank } from '../../../src/web/image/pixels.ts';
import { box, disc, draw, RED, BLUE } from './draw.ts';

test('the same pixels have the same mark, written down here once and for all', () => {
  const picture = draw(60, 40, [disc(30, 20, 12, RED)]);
  assert.match(markOf(picture), /^[0-9a-f]{20}$/);
  assert.equal(markOf(picture), markOf({ ...picture, data: new Uint8ClampedArray(picture.data) }));
  // Another number here gives every picture of every library another name, and people who share a project would have each of them twice.
  assert.equal(markOf({ data: new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 128]), width: 2, height: 1 }), '98dec10a7c50c0a0765e');
});

test('one pixel, or another shape of the same pixels, makes another one', () => {
  const picture = draw(64, 64, [box(10, 10, 50, 50, BLUE)]);
  const marks = new Set([markOf(picture)]);
  for (let i = 0; i < picture.data.length; i += 7) { const data = new Uint8ClampedArray(picture.data); data[i]! ^= 1; marks.add(markOf({ ...picture, data })); }
  assert.equal(marks.size, 1 + Math.ceil(picture.data.length / 7), 'none of thousands is the same');
  const sizes = [[1, 64], [64, 1], [8, 8], [2, 32]].map(([width, height]) => markOf(blank(width!, height!)));
  assert.equal(new Set(sizes).size, 4);
});
