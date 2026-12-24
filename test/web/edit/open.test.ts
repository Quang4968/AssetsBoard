/** What the window has on the table when it opens: the picture, and the other versions of its item to bring lost parts back from. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels, Store, Variant } from '../../../src/shared/types.ts';
import { firstLook } from '../../../src/web/edit/open.ts';
import { crop } from '../../../src/web/image/pixels.ts';
import { item, variant } from '../../../dev/web/world.ts';
import { BLUE, BROWN, disc, draw, GOLD, pixel, RED } from '../image/draw.ts';

const bear = () => draw(120, 160, [disc(40, 30, 20, BROWN), disc(84, 30, 20, BROWN), disc(60, 95, 58, BROWN), disc(60, 70, 9, BLUE), disc(40, 120, 12, GOLD), disc(84, 124, 12, RED)]);
/** A board with one item. `files`: its versions with their pictures. */
const storeOf = (files: [Partial<Variant>, Pixels | null][]): Store => {
  const variants = files.map(([patch, picture], n) => variant(`v${n + 1}`, { width: picture?.width ?? 10, height: picture?.height ?? 10, requestId: 'R001kqvm', ...patch }));
  const openPicture = async (id: string) => { const picture = files[variants.findIndex((one) => one.id === id)]![1]; if (!picture) throw new Error('gone'); return picture; };
  return { get: () => ({ open: { items: [item('i1', { variants })], requests: [] } }), openPicture } as unknown as Store;
};

test('an older version lies where it was before parts of the picture were taken away', async () => {
  const whole = bear();
  const half = crop(whole, { left: 0, top: 78, right: 120, bottom: 160 });
  const { sources } = await firstLook(storeOf([[{}, whole], [{ parent: 'v1', requestId: null }, half]]), 'v2');
  assert.deepEqual(sources.map(({ name }) => name), ['Ảnh lúc mở', 'Bản 1']);
  assert.deepEqual(sources[1]!.picture, half, 'px for px, not the whole bear made small');
  // The other way round: what the newer one lost is empty there.
  const back = await firstLook(storeOf([[{}, whole], [{ parent: 'v1', requestId: null }, half]]), 'v1');
  const { picture } = back.sources[1]!;
  assert.deepEqual([picture.width, picture.height, pixel(picture, 84, 124), pixel(picture, 60, 70)[3]], [120, 160, [...RED, 255], 0]);
});

test('a version that was drawn anew in another size is made as large as the picture, in its middle', async () => {
  const { sources } = await firstLook(storeOf([[{}, bear()], [{ parent: 'v1' }, draw(300, 200, [], RED)]]), 'v1');
  const { picture } = sources[1]!;
  assert.deepEqual([picture.width, picture.height, pixel(picture, 60, 80), pixel(picture, 60, 20)[3]], [120, 160, [...RED, 255], 0]);
});

test('one that was turned down is not among them, nor one whose file is gone', async () => {
  const { sources } = await firstLook(storeOf([[{}, bear()], [{ state: 'rejected' }, bear()], [{}, null], [{}, bear()]]), 'v1');
  assert.deepEqual(sources.map(({ name }) => name), ['Ảnh lúc mở', 'Bản 4']);
});
