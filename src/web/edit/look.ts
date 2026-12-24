/** What lies on the table of the window for touching up. Nothing in here is ever changed in place: whoever wants another picture makes one. */
import type { Pixels } from '../../shared/types.ts';

/** A point of the picture in its px, not rounded. It can lie outside. */
export interface Point { x: number; y: number }

/** How much every pixel of a picture belongs to something: 0 not at all, 255 whole. One byte each, line by line. */
export interface Mask { data: Uint8ClampedArray; width: number; height: number }

/** What a press does to the area that is there: takes its place, adds to it, takes away from it, keeps only what lies in both. */
export type Way = 'new' | 'more' | 'less' | 'both';
/** Where the wand was put on. */
export interface Seed extends Point { way: Way }
/** The part of the picture that is chosen. `seeds`: as long as they are there, the wand can look again from each of them, beginning with `before`. */
export interface Area { mask: Mask; seeds: readonly Seed[]; before: Mask | null }

/** Letters that lie over the picture until it is saved. x and y are the middle of the line, `turn` is in degrees around it. */
export interface Words extends Point { text: string; size: number; colour: string; outline: boolean; turn: number }

/**
 * A picture to bring lost parts back from, as large as the one on the table and lying the same way. `made`: it is there already. Null: it is made
 * when somebody asks for it.
 */
export interface Source { readonly name: string; readonly picture: Pixels; readonly made: Pixels | null }
export const madeSource = (name: string, picture: Pixels): Source => ({ name, picture, made: picture });
/** It takes a while for each of them, and most are never asked for. */
export function laterSource(name: string, make: () => Pixels): Source {
  let made: Pixels | null = null;
  return { name, get picture() { return (made ??= make()); }, get made() { return made; } };
}

/**
 * What was lifted off the picture. It can be moved again and again, always made anew from `picture` and `mask`, which are only as large as it is.
 * `ground`: the whole picture without it.
 */
export interface Piece {
  picture: Pixels; mask: Mask; ground: Pixels;
  /** Then the ground still has it. */
  isCopy: boolean;
  /** Where its middle was. It is turned and made larger around this point. */
  middle: Point;
  dx: number; dy: number; scale: number;
  /** In degrees. */
  turn: number;
  isFlippedX: boolean; isFlippedY: boolean;
}
/** The sliders for colours, and the picture before the first of them was touched. */
export interface Adjust { from: Pixels; light: number; contrast: number; colour: number; hue: number }
/** The whole picture leans by so many degrees, and what it was before. */
export interface Tilt { from: Pick<Look, 'picture' | 'words' | 'sources' | 'area'>; degrees: number }

export interface Look {
  picture: Pixels;
  area: Area | null;
  words: readonly Words[];
  /** The first one is the picture as it was when the window opened. */
  sources: readonly Source[];
  /** Work that goes on from where it began, so that nothing is made worse by doing it twice. Any other step ends it. */
  piece: Piece | null;
  adjust: Adjust | null;
  tilt: Tilt | null;
}
