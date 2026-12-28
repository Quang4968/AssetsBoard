/** The words sent to the image tool. They follow the prompts that kept the team's style in the first test. */
import { MAX_PICTURES } from '../shared/types.ts';
import type { Id, Item, StyleSet } from '../shared/types.ts';
import type { Layout } from './layout.ts';
import { oneLine } from './text.ts';
import { MARK, meaning, namedIn, naming } from './words.ts';

const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
/** Rules that speak of the view themselves replace the usual one. */
const VIEWS = [/\b(view(ed|point)?|angle|isometric|perspective|top-?down|eye level|frontal|front-on|side-on)\b/i,
  /góc (nhìn|nghiêng|máy)|nhìn (từ|thẳng|nghiêng|ngang)|chính diện|phối cảnh/i];
/** A mark with what leads up to it, and a bracket that closes right behind it. */
const LED = new RegExp(`(\\s*[([]\\s*|\\s*[,;:]\\s*|\\s+[-–—]\\s+|\\s*)${MARK.source}(\\s*[)\\]])?`, MARK.flags);

/** Whether the text speaks of every item: it has a mark for their name or their note. */
export const hasMark = (template: string): boolean => [...template.matchAll(MARK)].some(([, mark]) => meaning(mark!));
/** Whether it says what an item looks like. Without that mark a note is never heard of. */
export const hasNote = (template: string): boolean => [...template.matchAll(MARK)].some(([, mark]) => meaning(mark!) === 'note');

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
  const text = plain(template, ' ').replace(LED, (whole, before: string, mark: string, after = '') => {
    const what = meaning(mark);
    if (!what) return whole;
    if (says[what]) { said = true; return before + says[what] + after; }
    return after && !/[([]/.test(before) ? after : '';
  });
  return said ? unstopped(oneLine(text, ' ')).replace(/^[\s,;:.–—-]+/, '') : '';
}

/** The reference pictures of a style that still go along when `own` pictures of the board do. */
export const styleRefs = (style: StyleSet | null, own: number): string[] => (style?.refs ?? []).slice(0, Math.max(0, MAX_PICTURES - own));

/** The pictures of the board that go along, in this order: what it starts from, that one once more with a part outlined, and what the words name. */
export interface Own { from: Id[]; area: boolean; named: Id[] }
const NONE: Own = { from: [], area: false, named: [] };
export const countOf = ({ from, area, named }: Own): number => from.length + (area ? 1 : 0) + named.length;

/**
 * Whether the prompt says "reference image 2". Then the pictures of the board come first and those of the style behind them, so that the numbers
 * hold whatever becomes of the style. Otherwise the pictures of the board are the last ones.
 */
export const isCounted = ({ area, named }: Own, wish: string): boolean => area || named.length > 0 || namedIn(wish).length > 0;

/** The words with the number of a picture where they name it. */
function counted(text: string, { from, area, named }: Own): string {
  const all = [...from, ...(area ? [null] : []), ...named];
  return naming(text, (id) => (all.includes(id) ? `reference image ${all.indexOf(id) + 1}` : null));
}
const numbered = (first: number, count: number): string =>
  (count > 1 ? `Reference images ${first} ${count > 2 ? 'to' : 'and'} ${first + count - 1}` : `Reference image ${first}`);
const lastOf = (count: number, refs: number): string => `The ${refs ? 'last ' : ''}${count > 1 ? `${COUNTS[count]} reference images` : 'reference image'}`;

/** What the pictures are for that only the words name. */
function besides({ from, area, named: { length } }: Own): string | false {
  if (!length) return false;
  const [which, them] = [numbered(from.length + (area ? 1 : 0) + 1, length), length > 1 ? 'them' : 'it'];
  return `${which} ${length > 1 ? 'show other things' : 'shows another thing'} the description names: take from ${them} only what the description says.`;
}

/** One item on one picture. `wish`: what the person typed for this picture. */
export function singlePrompt(text: string, style: StyleSet | null, own: Own = NONE, wish = ''): string {
  const { from, area } = own;
  const sent = countOf(own);
  const refs = styleRefs(style, sent).length;
  const [about, typed] = [counted(text, own), counted(said(wish), own)];
  const isOne = from.length === 1;
  const source = isCounted(own, wish) ? numbered(1, from.length) : lastOf(from.length, refs);
  return join([
    // What the item is called says what it was before: that would speak against the wish for one part of it.
    isOne ? !area && about && stop(about) : stop(typed || about),
    isOne && startsFrom(source, typed, area),
    from.length > 1 && `${source} show the things this is about: take from them what the description asks for.`,
    besides(own),
    look('item sprite', style, refs + sent, area),
    'One single object, centred, fully visible, with clear empty space on all sides.',
    'No text, no logo, no hands, no ground, no cast shadow. Transparent background.',
    refs && styleOnly(refs, sent > 0),
  ]);
}

function startsFrom(source: string, typed: string, area: boolean): string {
  if (area) {
    return `${source} is this very item, and reference image 2 is the same picture with the part to change outlined in bright pink. Draw the item exactly as `
      + `it is in reference image 1, with the same shape, pose, size and colours, and change only what lies inside the outline: ${stop(typed)} `
      + 'The pink line is only a mark, never draw it.';
  }
  if (typed) return `${source} is this very item: keep its shape, pose and colours as they are and change only this: ${stop(typed)}`;
  return `${source} is this very item: keep its design and apply the description above.`;
}

/** Several items on one picture, from left to right and top to bottom. */
export function sheetPrompt(texts: string[], { columns, rows }: Pick<Layout, 'columns' | 'rows'>, style: StyleSet | null, own: Own = NONE): string {
  const sent = countOf(own);
  const refs = styleRefs(style, sent).length;
  const grid = `${columns} columns and ${rows} ${rows > 1 ? 'rows' : 'row'}`;
  // The semicolon stands between two items.
  const cells = texts.map((text) => counted(text, own).replaceAll(';', ','));
  return join([
    `A sprite sheet with exactly ${COUNTS[texts.length]} separate items in a grid of ${grid} on one transparent background.`,
    'All items are about the same size, each centred in its own cell with wide empty gaps, and no item touches another.',
    ...Array.from({ length: rows }, (_, row) => stop(`Row ${row + 1}: ${cells.slice(row * columns, (row + 1) * columns).join('; ')}`)),
    texts.length < columns * rows && `The last cell of row ${rows} stays empty.`,
    besides(own),
    look('item sprites', style, refs + sent),
    'No text, no numbers, no grid lines, no ground, no cast shadow.',
    refs && styleOnly(refs, sent > 0),
  ]);
}

/** What every picture of a board has in common. `isGiven`: the picture it starts from says how it is looked at. */
export function look(what: string, style: StyleSet | null, images: number, isGiven = false): string {
  const rules = unstopped(plain(style?.rules ?? ''));
  const like = images ? ` in exactly the same art style as the reference ${images > 1 ? 'images' : 'image'}` : '';
  const hasView = VIEWS.some((view) => view.test(rules));
  return join([stop(`Casual mobile game ${what}${like}${rules && `: ${rules}`}`), !hasView && !isGiven && 'Three-quarter view from slightly above.']);
}

const styleOnly = (refs: number, others: boolean): string =>
  `Use the ${others ? 'other ' : ''}reference ${refs > 1 ? 'images' : 'image'} only for the style, do not copy ${refs > 1 ? 'their objects' : 'its object'}.`;
const stop = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`);
const join = (sentences: (string | false | 0)[]): string => sentences.filter(Boolean).join(' ');
