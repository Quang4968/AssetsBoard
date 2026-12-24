/** The picture turned as a whole. All that belongs to it goes along: letters, the area, and the pictures that lost parts are brought back from. */
import type { Pixels } from '../../shared/types.ts';
import { laterSource, madeSource, type Look, type Source, type Tilt } from './look.ts';
import { isExact, moved, room, UPRIGHT, warp, type Pose, type Size } from './warp.ts';

type Whole = Tilt['from'];

/** The sheet grows so that nothing is cut off. */
function sheetFor(picture: Pixels, pose: Pose): Size {
  const { width, height } = room(picture, pose);
  if (isExact(pose)) return { width, height };
  // As even or odd as before: then the middle stays where it is.
  return { width: width + ((width + picture.width) % 2), height: height + ((height + picture.height) % 2) };
}

/** How letters lean after that. A flip does not turn them into mirror writing, they only lean to the other side. From -180 to 180 degrees. */
function leaning(degrees: number, { turn, isFlippedX, isFlippedY }: Pose): number {
  const all = (isFlippedX === isFlippedY ? degrees : -degrees) + turn;
  return all - 360 * Math.round(all / 360);
}

/** All but the sources: see `sourcesIn`. */
export function turned({ picture, words, area }: Pick<Whole, 'picture' | 'words' | 'area'>, change: Partial<Pose>): Pick<Look, 'picture' | 'words' | 'area'> {
  const pose = { ...UPRIGHT, ...change };
  const size = sheetFor(picture, pose);
  const { picture: made, mask } = warp({ picture, mask: area?.mask ?? null }, pose, size);
  return {
    picture: made, area: mask && { mask, seeds: [], before: null },
    words: words.map((line) => {
      const { x, y } = moved({ x: line.x - picture.width / 2, y: line.y - picture.height / 2 }, pose);
      return { ...line, x: x + size.width / 2, y: y + size.height / 2, turn: leaning(line.turn, pose) };
    }),
  };
}

/** The sources turned the same way. `made`: the picture of the look when it is turned already. The first source is often that one. */
export function sourcesIn({ picture, sources }: Pick<Whole, 'picture' | 'sources'>, change: Partial<Pose>, made: Pixels): Source[] {
  const pose = { ...UPRIGHT, ...change };
  return sources.map((one) => (one.made === picture ? madeSource(one.name, made) : laterSource(one.name, () => warp({ picture: one.picture, mask: null }, pose, made).picture)));
}
