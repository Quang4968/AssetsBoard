/** The words sent to the image tool. They follow the prompts that kept the team's style in the first test. */
import { MAX_PICTURES } from '../shared/types.ts';
import type { Item, StyleSet } from '../shared/types.ts';
import type { Layout } from './layout.ts';
import { fold, oneLine } from './text.ts';

const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
/** Rules that speak of the view themselves replace the usual one. */
const VIEWS = [/\b(view(ed|point)?|angle|isometric|perspective|top-?down|eye level|frontal|front-on|side-on)\b/i,
  /góc (nhìn|nghiêng|máy)|nhìn (từ|thẳng|nghiêng|ngang)|chính diện|phối cảnh/i];
/** A mark with what leads up to it, and a bracket that closes right behind it. */
const MARK = /(\s*[([]\s*|\s*[,;:]\s*|\s+[-–—]\s+|\s*)<([^<>]{1,20})>(\s*[)\]])?/g;

/** `<ten>` and `<tên>` stand for the name, `<mo_ta>` and `<mô tả>` for the note. */
function meaning(mark: string): 'name' | 'note' | null {
  const word = fold(mark).replace(/[\s_-]/g, '');
  return word === 'ten' ? 'name' : word === 'mota' ? 'note' : null;
}

export const hasMark = (template: string): boolean => [...template.matchAll(MARK)].some(([, , mark]) => meaning(mark));

/** What a person typed, as one line that cannot end a block of code in the text for the agent. */
export const plain = (text: string, glue?: string): string => oneLine(text.replaceAll('`', ''), glue);
const unstopped = (text: string): string => text.replace(/[\s,;:.]+$/, '');
/** The words a person typed for a picture, without a full stop. Empty when only signs are left of them. */
export const said = (text: string): string => unstopped(plain(text));

/**
 * The item in the words of the template, on one line and without a full stop. A mark with nothing to say takes its comma
 * or brackets along. Empty when no mark says anything: the rest of the template would draw no particular thing.
 */
export function itemText(template: string, item: Pick<Item, 'name' | 'note'>): string {
  const says = { name: unstopped(plain(item.name, ' ')), note: unstopped(plain(item.note)) };
  let said = false;
  const text = plain(template, ' ').replace(MARK, (whole, before: string, mark: string, after = '') => {
    const what = meaning(mark);
    if (!what) return whole;
    if (says[what]) { said = true; return before + says[what] + after; }
    return after && !/[([]/.test(before) ? after : '';
  });
  return said ? unstopped(oneLine(text, ' ')).replace(/^[\s,;:.–—-]+/, '') : '';
}

/** The reference pictures of a style that still go along when `own` pictures of the board do. */
export const styleRefs = (style: StyleSet | null, own: number): string[] => (style?.refs ?? []).slice(0, Math.max(0, MAX_PICTURES - own));

/**
 * One item on one picture. `own`: so many pictures of the board are sent as the last references, one is the item itself, several
 * are what the new picture is made of. `wish`: what the person typed for this picture.
 */
export function singlePrompt(text: string, style: StyleSet | null, own = 0, wish = ''): string {
  const refs = styleRefs(style, own).length;
  const typed = said(wish);
  const last = refs ? 'last ' : '';
  return join([
    own === 1 ? text && stop(text) : stop(typed || text),
    own === 1 && (typed ? `The ${last}reference image is this very item: keep its shape, pose and colours as they are and change only this: ${stop(typed)}`
      : `The ${last}reference image is this very item: keep its design and apply the description above.`),
    own > 1 && `The ${last}${COUNTS[own]} reference images show the things this is about: take from them what the description asks for.`,
    look('item sprite', style, refs + own),
    'One single object, centred, fully visible, with clear empty space on all sides.',
    'No text, no logo, no hands, no ground, no cast shadow. Transparent background.',
    refs && styleOnly(refs, own > 0),
  ]);
}

/** Several items on one picture, from left to right and top to bottom. */
export function sheetPrompt(texts: string[], { columns, rows }: Pick<Layout, 'columns' | 'rows'>, style: StyleSet | null): string {
  const refs = style?.refs.length ?? 0;
  const grid = `${columns} columns and ${rows} ${rows > 1 ? 'rows' : 'row'}`;
  // The semicolon stands between two items.
  const cells = texts.map((text) => text.replaceAll(';', ','));
  return join([
    `A sprite sheet with exactly ${COUNTS[texts.length]} separate items in a grid of ${grid} on one transparent background.`,
    'All items are about the same size, each centred in its own cell with wide empty gaps, and no item touches another.',
    ...Array.from({ length: rows }, (_, row) => stop(`Row ${row + 1}: ${cells.slice(row * columns, (row + 1) * columns).join('; ')}`)),
    texts.length < columns * rows && `The last cell of row ${rows} stays empty.`,
    look('item sprites', style, refs),
    'No text, no numbers, no grid lines, no ground, no cast shadow.',
    refs && styleOnly(refs, false),
  ]);
}

function look(what: string, style: StyleSet | null, images: number): string {
  const rules = unstopped(plain(style?.rules ?? ''));
  const like = images ? ` in exactly the same art style as the reference ${images > 1 ? 'images' : 'image'}` : '';
  const hasView = VIEWS.some((view) => view.test(rules));
  return join([stop(`Casual mobile game ${what}${like}${rules && `: ${rules}`}`), !hasView && 'Three-quarter view from slightly above.']);
}

const styleOnly = (refs: number, others: boolean): string =>
  `Use the ${others ? 'other ' : ''}reference ${refs > 1 ? 'images' : 'image'} only for the style, do not copy ${refs > 1 ? 'their objects' : 'its object'}.`;
const stop = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`);
const join = (sentences: (string | false | 0)[]): string => sentences.filter(Boolean).join(' ');
