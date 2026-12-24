import type { Shot } from '../src/shared/types.ts';

export interface AnswerOptions {
  /** Only this board. Default: every board of the project. */
  slug?: string;
  /** Wait before each picture, in ms. */
  delay?: number;
  /** Returns the tool's words when this picture fails. A text fails them all. */
  fail?: string | ((shot: Shot) => string | null | undefined | Promise<string | null | undefined>);
  /** Pictures to use instead of drawing: one file for all shots, a folder with files named like the shots, or a function. Nothing found: drawn. */
  source?: string | ((shot: Shot) => Uint8Array | string | null | undefined | Promise<Uint8Array | string | null | undefined>);
}
/** Answers every waiting shot of this machine's requests whose picture is not in the inbox yet. Resolves to the names of the files it wrote. */
export function answer(project: string, options?: AnswerOptions): Promise<string[]>;
/** The PNG that `answer` draws: one shape per item in its cell, on transparency. */
export function drawShot(shot: Pick<Shot, 'file' | 'items' | 'columns' | 'rows' | 'width' | 'height'>): Buffer;
/** What `answer` draws when only an outlined part was asked for: the original a little larger, moved and in other colours, with a new thing in the part. */
export function redraw(original: Picture, inside: Picture, shot: Pick<Shot, 'file' | 'width' | 'height'>): Buffer;
interface Picture { data: Uint8Array | Uint8ClampedArray; width: number; height: number }
/** Shape and main colour (red, green, blue) of an item, the same in each of its pictures. */
export function lookOf(itemId: string): { shape: number; colour: [number, number, number] };
