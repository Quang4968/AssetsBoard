/** Brings a picture and the other versions of its item to the table. */
import { isShown } from '../../core/board.ts';
import { isPartAnew, pictureOf } from '../../core/request.ts';
import type { Id, Pixels, Store, Variant } from '../../shared/types.ts';
import { matchOf, shareScale } from '../image/match.ts';
import { crop } from '../image/pixels.ts';
import { resize } from '../image/resize.ts';
import { laterSource, madeSource, type Look } from './look.ts';

/** Just where it lies on the other one, which may have lost a part since then. */
function inPlace(picture: Pixels, sheet: Pixels): Pixels {
  const { x, y } = matchOf(picture, sheet);
  return crop(picture, { left: x, top: y, right: x + sheet.width, bottom: y + sheet.height });
}
/** As large as the frame, in its middle: so a version drawn anew lies about where the other one does. */
function inFrame(picture: Pixels, { width, height }: Pixels): Pixels {
  const by = Math.min(width / picture.width, height / picture.height);
  const small = resize(picture, Math.max(1, Math.round(picture.width * by)), Math.max(1, Math.round(picture.height * by)));
  const [left, top] = [Math.floor((width - small.width) / 2), Math.floor((height - small.height) / 2)];
  return crop(small, { left: -left, top: -top, right: width - left, bottom: height - top });
}

export async function firstLook(store: Store, id: Id): Promise<Look> {
  const open = store.get().open!;
  const { item, variant: own } = pictureOf(open, id)!;
  const others = item.variants.map((variant, n) => ({ variant, name: `Bản ${n + 1}` })).filter(({ variant }) => variant.id !== id && isShown(variant, false));
  const first = store.openPicture(id);
  // One whose file is missing is nothing to bring back from.
  const opened = Promise.all(others.map(async ({ variant, name }) => ({ name, variant, whole: await store.openPicture(variant.id).catch(() => null) })));
  const picture = await first;
  const sources = (await opened).flatMap(({ name, variant, whole }) => {
    if (!whole) return [];
    const isSame = (older: Variant, newer: Variant) => shareScale(older, newer, isPartAnew(open, newer));
    const put = isSame(variant, own) || isSame(own, variant) ? inPlace : inFrame;
    return [laterSource(name, () => put(whole, picture))];
  });
  return { picture, area: null, words: [], sources: [madeSource('Ảnh lúc mở', picture), ...sources], piece: null, adjust: null, tilt: null };
}
