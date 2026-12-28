/** The words sent to the image tool. They follow the prompts that kept the team's style in the first test. */
import { MAX_PICTURES } from '../shared/types.ts';
import type { Id, Item, StyleSet } from '../shared/types.ts';
import type { Layout } from './layout.ts';
import { withoutPlaces } from './reading.ts';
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
/** Whether it says which item is meant. */
export const hasName = (template: string): boolean => [...template.matchAll(MARK)].some(([, mark]) => meaning(mark!) === 'name');
/** Whether it says what an item looks like. Without that mark a note is never heard of. */
export const hasNote = (template: string): boolean => [...template.matchAll(MARK)].some(([, mark]) => meaning(mark!) === 'note');

/** What a person typed, as one line that cannot end a block of code in the text for the agent. */
export const plain = (text: string, glue?: string): string => oneLine(text.replaceAll('`', ''), glue);
const unstopped = (text: string): string => text.replace(/[\s,;:.]+$/, '');
/**
 * The words a person typed, without a full stop. Empty when only signs are left of them. Nobody who draws can open a path or a link, and a folder may have the name of a
 * person on it: they stay in the files, and go no further.
 */
export const said = (text: string, glue?: string): string => unstopped(plain(withoutPlaces(text), glue));
/** What stood behind something that is gone now. */
const unled = (text: string): string => text.replace(/^[\s,;:.–—-]+/, '');

/** The sentence with what is said of an item in its marks. One with nothing to say takes its comma or brackets along. */
const telling = (template: string, says: Record<'name' | 'note', string>): string => template.replace(LED, (whole, before: string, mark: string, after = '') => {
  const what = meaning(mark);
  if (!what) return whole;
  if (says[what]) return before + says[what] + after;
  return after && !/[([]/.test(before) ? after : '';
});

/**
 * The item in the words of the template, on one line and without a full stop. Empty when no mark says anything: the rest of the template would draw no
 * particular thing.
 */
export function itemText(template: string, item: Pick<Item, 'name' | 'note'>): string {
  const says = { name: said(item.name, ' '), note: said(item.note) };
  const isSaid = (says.name && hasName(template)) || (says.note && hasNote(template));
  return isSaid ? unled(unstopped(oneLine(telling(plain(withoutPlaces(template), ' '), says), ' '))) : '';
}
/** What the sentence says besides, for one thing that is no item yet. */
export const withoutItems = (template: string): string => unled(unstopped(telling(template, { name: '', note: '' })));

/** The reference pictures of a style that still go along when `own` pictures of the board do. */
export const styleRefs = (style: StyleSet | null, own: number): string[] => (style?.refs ?? []).slice(0, Math.max(0, MAX_PICTURES - own));

/**
 * What goes along before the pictures of the style, in this order: the base, which is one of the style and everything new is drawn from it; and of the board what it
 * starts from, that one once more with a part outlined, what the words name, and what it shall be like. `refs`: so many of the style behind them. Without it as many as
 * find room, see styleRefs.
 */
export interface Own { base: boolean; from: Id[]; area: boolean; named: Id[]; like: Id[]; refs?: number }
const NONE: Own = { base: false, from: [], area: false, named: [], like: [] };
export const countOf = ({ base, from, area, named, like }: Own): number => (base ? 1 : 0) + from.length + (area ? 1 : 0) + named.length + like.length;
/** The number of the first picture that the words name. */
const firstNamed = (own: Own): number => countOf({ ...own, named: [], like: [] }) + 1;
const refsBeside = (style: StyleSet | null, own: Own): number => own.refs ?? styleRefs(style, countOf(own)).length;

/**
 * Whether the prompt says "reference image 2". Then the pictures of the board come first and those of the style behind them, so that the numbers
 * hold whatever becomes of the style. Otherwise the pictures of the board are the last ones.
 */
export const isCounted = ({ base, area, named, like }: Pick<Own, 'base' | 'area' | 'named' | 'like'>, wish: string): boolean =>
  base || area || named.length > 0 || like.length > 0 || namedIn(wish).length > 0;

/** The words with the number of a picture where they name it. */
function counted(text: string, { base, from, area, named, like }: Own): string {
  const all = [...(base ? [null] : []), ...from, ...(area ? [null] : []), ...named, ...like];
  return naming(text, (id) => (all.includes(id) ? `reference image ${all.indexOf(id) + 1}` : null));
}
const numbered = (first: number, count: number): string =>
  (count > 1 ? `Reference images ${first} ${count > 2 ? 'to' : 'and'} ${first + count - 1}` : `Reference image ${first}`);
const lastOf = (count: number, refs: number): string => `The ${refs ? 'last ' : ''}${count > 1 ? `${COUNTS[count]} reference images` : 'reference image'}`;

/** What the pictures are for that only the words name. */
function besides(own: Own): string | false {
  const { length } = own.named;
  if (!length) return false;
  const [which, them] = [numbered(firstNamed(own), length), length > 1 ? 'them' : 'it'];
  return `${which} ${length > 1 ? 'show other things' : 'shows another thing'} the description names: take from ${them} only what the description says.`;
}

/** What the pictures are for that a new item is to be like. It is a neighbour of them and no copy. Beside a base only that one says what it looks like. */
function beside(own: Own): string | false {
  const { base, named, like: { length } } = own;
  if (!length) return false;
  const which = numbered(firstNamed(own) + named.length, length);
  const [are, them, one] = length > 1 ? ['are finished items', 'them', 'any of these'] : ['is a finished item', 'it', 'this one'];
  if (base) return `${which} ${are} of the same set: draw with the same line and amount of detail, and take nothing else from ${them}.`;
  return `${which} ${are} of the same set. Draw the new item described above so that it can stand beside ${them}: the same proportions, line and amount of detail, `
    + `the same light, seen from the same side. It is another item: never draw ${one} again, and take shape, colours, clothes or parts from ${them} only where the description says so.`;
}

const BASE = 'Reference image 1 is the base: this item is that very thing drawn once more, with exactly the same shape, proportions, pose, view, size in the frame and outline. '
  + 'Change only what the description above says. Whatever it does not speak of stays as it is in reference image 1, and nothing of its shape comes from the other reference images.';
const BASE_OF_ALL = 'Reference image 1 is the base: every item on the sheet is that very thing drawn once more, with exactly the same shape, proportions, pose, view and outline in each cell. '
  + 'The items differ only in what their description says. Whatever it does not speak of stays as it is in reference image 1.';

/** One item on one picture. `wish`: what the person typed for this picture. */
export function singlePrompt(text: string, style: StyleSet | null, own: Own = NONE, wish = ''): string {
  const { base, from, area, like } = own;
  const sent = countOf(own);
  const refs = refsBeside(style, own);
  // Here it may be the bare name of an item.
  const [about, typed] = [counted(withoutPlaces(text).trim(), own), counted(said(wish), own)];
  const isOne = from.length === 1;
  const source = isCounted(own, wish) ? numbered(1, from.length) : lastOf(from.length, refs);
  return join([
    // What the item is called says what it was before: that would speak against the wish for one part of it.
    isOne ? !area && about && stop(about) : stop(typed || about),
    isOne && startsFrom(source, typed, area),
    from.length > 1 && `${source} show the things this is about: take from them what the description asks for.`,
    base && BASE,
    besides(own),
    beside(own),
    look('item sprite', style, refs + sent, area || base || like.length > 0),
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
  const refs = refsBeside(style, own);
  const grid = `${columns} columns and ${rows} ${rows > 1 ? 'rows' : 'row'}`;
  // The semicolon stands between two items.
  const cells = texts.map((text) => counted(text, own).replaceAll(';', ','));
  return join([
    `A sprite sheet with exactly ${COUNTS[texts.length]} separate items in a grid of ${grid} on one transparent background.`,
    'All items are about the same size, each centred in its own cell with wide empty gaps, and no item touches another.',
    ...Array.from({ length: rows }, (_, row) => stop(`Row ${row + 1}: ${cells.slice(row * columns, (row + 1) * columns).join('; ')}`)),
    texts.length < columns * rows && `The last cell of row ${rows} stays empty.`,
    own.base && BASE_OF_ALL,
    besides(own),
    look('item sprites', style, refs + sent, own.base),
    'No text, no numbers, no grid lines, no ground, no cast shadow.',
    refs && styleOnly(refs, sent > 0),
  ]);
}

const likeThese = (images: number): string => (images ? ` in exactly the same art style as the reference ${images > 1 ? 'images' : 'image'}` : '');
/** What every picture of a board has in common. `isGiven`: the picture it starts from says how it is looked at. */
export function look(what: string, style: StyleSet | null, images: number, isGiven = false): string {
  const rules = said(style?.rules ?? '');
  const hasView = VIEWS.some((view) => view.test(rules));
  return join([stop(`Casual mobile game ${what}${likeThese(images)}${rules && `: ${rules}`}`), !hasView && !isGiven && 'Three-quarter view from slightly above.']);
}

const styleOnly = (refs: number, others: boolean): string =>
  `Use the ${others ? 'other ' : ''}reference ${refs > 1 ? 'images' : 'image'} only for the style, do not copy ${refs > 1 ? 'their objects' : 'its object'}.`;
/** A prompt that nobody can say anew, beside fewer pictures of the style than there `were`. They are the last ones, so every number in it holds. `sent`: those of the board. */
export const withFewer = (prompt: string, were: number, refs: number, sent: number): string => prompt
  .replace(` ${styleOnly(were, sent > 0)}`, () => (refs ? ` ${styleOnly(refs, sent > 0)}` : '')).replace(likeThese(were + sent), likeThese(refs + sent));
const stop = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`);
const join = (sentences: (string | false | 0)[]): string => sentences.filter(Boolean).join(' ');
