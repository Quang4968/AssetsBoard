/** Which pictures an arrow runs between, and when it has to go around others. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Box } from '../../../src/core/box.ts';
import { tilesOf } from '../../../src/core/places.ts';
import type { Id, Spot } from '../../../src/shared/types.ts';
import { linksOf } from '../../../src/web/canvas/arrows.ts';
import { board, item, variant } from '../../core/sample.ts';

const PAGE: Box = { x: -5000, y: -5000, w: 10_000, h: 10_000 };

/** Three versions, the second and the third both drawn from the first, at these places. The third one is chosen. */
function links(places: Record<Id, Spot>, near = PAGE, chosen: Id[] = ['v3']) {
  const full = board([item('a', { variants: [variant('v1'), variant('v2', { parent: 'v1' }), variant('v3', { parent: 'v1' })] }), item('b', { variants: [variant('w1')] })],
    {}, [], { w1: [900, 900], ...places });
  const tiles = tilesOf(full);
  const boxOf = (id: Id) => tiles.find((one) => one.id === id) ?? null;
  return linksOf(tiles, boxOf, new Set(chosen), near).map(({ from, to, isLit, under }) => [from.x, to.x, isLit, under]);
}

test('side by side: the arrow to the second new version goes under the first one', () => {
  assert.deepEqual(links({ v1: [0, 0], v2: [230, 0], v3: [420, 0] }), [[0, 230, false, null], [0, 420, true, 131]]);
  assert.deepEqual(links({ v1: [0, 0], v2: [230, 40], v3: [420, 0] })[1], [0, 420, true, 171], 'under its lower end');
});

test('of new versions side by side only the first one gets an arrow, unless another one is chosen', () => {
  const ends = (places: Record<Id, Spot>, chosen: Id[] = []) => links(places, PAGE, chosen).map(([from, to, isLit]) => `${from}-${to}${isLit ? ' lit' : ''}`);
  assert.deepEqual(ends({ v1: [0, 0], v2: [230, 0], v3: [410, 0] }), ['0-230']);
  assert.deepEqual(ends({ v1: [0, 0], v2: [230, 0], v3: [410, 0] }, ['v1']), ['0-230 lit']);
  assert.deepEqual(ends({ v1: [0, 0], v2: [230, 0], v3: [410, 0] }, ['v3']), ['0-230', '0-410 lit']);
  assert.deepEqual(ends({ v1: [0, 0], v2: [410, 0], v3: [230, 0] }), ['0-230'], 'whichever of them came first');
  assert.deepEqual(ends({ v1: [0, 0], v2: [230, 0], v3: [470, 0] }), ['0-230', '0-470'], 'one that was moved away has its own again');
  assert.deepEqual(ends({ v1: [0, 0], v2: [230, 0], v3: [230, 200] }), ['0-230', '0-230'], 'and so has one on the next line');
  // The third one comes from the second: they are no brothers.
  const full = board([item('a', { variants: [variant('v1'), variant('v2', { parent: 'v1' }), variant('v3', { parent: 'v2' })] })], {}, [], { v1: [0, 0], v2: [230, 0], v3: [410, 0] });
  const tiles = tilesOf(full);
  assert.equal(linksOf(tiles, (id) => tiles.find((one) => one.id === id) ?? null, new Set(), PAGE).length, 2);
});

test('one above the other, on another line or of another item: nothing is in the way', () => {
  assert.deepEqual(links({ v1: [0, 0], v2: [230, 0], v3: [230, 190] }).map(([, , , under]) => under), [null, null]);
  assert.deepEqual(links({ v1: [0, 0], v2: [230, 400], v3: [420, 0] }).map(([, , , under]) => under), [null, null]);
  assert.deepEqual(links({ v1: [0, 0], v2: [0, 400], v3: [420, 0], w1: [230, 0] }).map(([, , , under]) => under), [null, null]);
  assert.deepEqual(links({ v1: [500, 400], v2: [230, 0], v3: [0, 0] }).map(([, , , under]) => under), [null, null], 'to one above it runs from above anyway');
  assert.deepEqual(links({ v1: [500, 0], v2: [230, 0], v3: [0, 0] }).map(([, , , under]) => under), [131, 131], 'to one on its left it goes around below, not through what stands there');
});

test('an arrow far from what is shown is not drawn', () => {
  assert.deepEqual(links({ v1: [0, 0], v2: [230, 0], v3: [420, 0] }, { x: 3000, y: 0, w: 100, h: 100 }), []);
});
