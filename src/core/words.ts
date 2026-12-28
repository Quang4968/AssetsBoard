/**
 * What a person types about pictures holds more than words. `@Gấu bông 2` names a picture of the board, and `<màu>` stands for values that
 * are filled in one by one. In files a picture stands as `@[its id]`: it is still the same one when its item is called otherwise by then.
 */
import type { BoardFull, Id, Item } from '../shared/types.ts';
import { fold } from './text.ts';

const NAMED = /@\[([A-Za-z0-9_-]{1,40})\]/g;
/** What stands there for a picture that has left the board. */
const GONE = '@ảnh không còn';
/** At most 20 letters stand in a mark, each with its accents. */
export const MARK = /<((?:[^<>\p{M}]\p{M}*){1,20})>/gu;

/** The same for texts that differ in capitals only, or in how their accents are kept: as a part of the letter, or behind it as in file names of macOS. */
export const alike = (text: string): string => text.normalize('NFD').toLowerCase();
/** A name ends where no letter or digit goes on. */
const isEnd = (sign: string | undefined): boolean => !sign || !/[\p{L}\p{M}\p{N}]/u.test(sign);

/** Names that more than one item has, or that go on with a number in another one: "Gấu 1 2" may be of "Gấu 1", or of "Gấu" with a 2 behind it. */
function unclearIn(names: string[]): Set<string> {
  const [seen, unclear] = [new Set<string>(), new Set<string>()];
  for (const name of names) {
    if (seen.has(name)) unclear.add(name);
    seen.add(name);
    for (const { index } of name.matchAll(/ \d+(?![\p{L}\p{M}\p{N}])/gu)) unclear.add(name.slice(0, index));
  }
  return unclear;
}

/** What `@` calls each item: its name. Where that is unclear its code stands with it, and its place where the code says nothing either. */
function callsOf(items: Item[]): string[] {
  const names = items.map(({ name }, row) => name.trim() || `Món ${row + 1}`);
  const places = names.map((name, row) => `${name} (món ${row + 1})`);
  const ways = [names, items.map(({ code }, row) => (code.trim() ? `${names[row]} (${code.trim()})` : places[row]!)), places];
  const way = names.map(() => 0);
  const calls = () => way.map((n, row) => ways[n]![row]!);
  // With a code or a place a name may have become the one of yet another item.
  for (let round = 0; round < ways.length; round++) {
    const now = calls().map(alike);
    const unclear = unclearIn(now);
    if (!unclear.size) break;
    now.forEach((name, row) => { if (unclear.has(name) && way[row]! < 2) way[row]!++; });
  }
  return calls();
}

/** How `@` calls every picture that is there: by its item, and which version of it it is. No two are called the same. */
export function labelsOf({ items }: Pick<BoardFull, 'items'>): Map<Id, string> {
  const calls = callsOf(items);
  return new Map(items.flatMap(({ variants }, row) => variants.map(({ id }, n): [Id, string] => [id, `${calls[row]} ${n + 1}`])));
}

/** A name of a picture as somebody typed it, and where it stands. */
export interface Naming { id: Id; from: number; to: number }

/** A text as names are compared, and where in it each of the signs has stood: a letter may be one sign there, or several with its accents. */
function read(text: string): { signs: string; at: number[] } {
  let signs = '';
  const at: number[] = [];
  for (const { 0: letter, index } of text.matchAll(/.\p{M}*/gsu)) {
    signs += alike(letter);
    while (at.length < signs.length) at.push(index);
  }
  return { signs, at: [...at, text.length] };
}

/**
 * The pictures that `text` names, as a person typed them. The longest name counts: "Gấu bông 12" is not "Gấu bông 1". `known`: names that were
 * chosen from the list, for when an item was called otherwise since.
 */
export function namingsIn(text: string, labels: ReadonlyMap<Id, string>, known: ReadonlyMap<string, Id> = new Map()): Naming[] {
  if (!text.includes('@')) return [];
  const names = new Map([...labels].map(([id, label]) => [alike(label), id]));
  for (const [label, id] of known) names.set(alike(label), id);
  const lengths = [...new Set([...names.keys()].map(({ length }) => length))].sort((a, b) => b - a);
  const { signs, at } = read(text);
  const found: Naming[] = [];
  for (let next = signs.indexOf('@'); next >= 0;) {
    const from = next + 1;
    const length = lengths.find((one) => from + one <= signs.length && isEnd(signs[from + one]) && names.has(signs.slice(from, from + one))) ?? 0;
    if (length) found.push({ id: names.get(signs.slice(from, from + length))!, from: at[next]!, to: at[from + length]! });
    // Behind the name: it may hold such a sign itself.
    next = signs.indexOf('@', from + length);
  }
  return found;
}

/** The text for files: every picture it names by its id. */
export function stored(text: string, labels: ReadonlyMap<Id, string>, known?: ReadonlyMap<string, Id>): string {
  let [next, at] = ['', 0];
  for (const { id, from, to } of namingsIn(text, labels, known)) { next += `${text.slice(at, from)}@[${id}]`; at = to; }
  return next + text.slice(at);
}

/** The text for a person: every picture it names as `@` calls it now. A value may stand right behind one: a blank keeps them apart. */
export const spoken = (text: string, labels: ReadonlyMap<Id, string>): string =>
  text.replace(NAMED, (whole, id: Id, at: number) => (labels.has(id) ? `@${labels.get(id)}` : GONE) + (isEnd(text[at + whole.length]) ? '' : ' '));

/** The pictures a stored text names, each once. */
export const namedIn = (text: string): Id[] => [...new Set([...text.matchAll(NAMED)].map(([, id]) => id!))];
/** Whether every picture is there that the text names. Not one that was gone already when the text was shown to a person. */
export const findsAll = (text: string, isThere: (id: Id) => boolean): boolean => !text.includes(GONE) && namedIn(text).every(isThere);
/** Another word in place of each picture that a stored text names. Null leaves it as it stands. */
export const naming = (text: string, word: (id: Id) => string | null): string => text.replace(NAMED, (whole, id: Id) => word(id) ?? whole);

/** `<ten>` and `<tên>` stand for the name of an item, `<mo_ta>` and `<mô tả>` for its note. */
export function meaning(mark: string): 'name' | 'note' | null {
  const word = fold(mark).replace(/[\s_-]/g, '');
  return word === 'ten' ? 'name' : word === 'mota' ? 'note' : null;
}
/** What else stands in such brackets a person made up. `a < b > c` has none: there is a blank behind the first. */
const isOwn = (mark: string): boolean => !/^\s/.test(mark) && !meaning(mark);
/** The marks of the person's own, each once, as it is written first. */
export const ownMarks = (text: string): string[] => {
  const marks = new Map<string, string>();
  for (const [, mark] of text.matchAll(MARK)) if (isOwn(mark!) && !marks.has(alike(mark!.trim()))) marks.set(alike(mark!.trim()), mark!.trim());
  return [...marks.values()];
};

const valuesFor = (mark: string, values: Record<string, string[]>): string[] => {
  const mine = Object.entries(values).filter(([name]) => alike(name.trim()) === alike(mark)).flatMap(([, list]) => list);
  return [...new Set(mine.map((value) => value.trim()).filter(Boolean))];
};
/** Marks of the text that have no value yet. */
export const unfilled = (text: string, values: Record<string, string[]> = {}): string[] => ownMarks(text).filter((mark) => !valuesFor(mark, values).length);
/** Every way to fill the marks of the text. One, with nothing in it, when there are none. The first mark changes last, like the wheels of a counter. */
export function fillings(text: string, values: Record<string, string[]> = {}): Record<string, string>[] {
  return ownMarks(text).reduce<Record<string, string>[]>((ways, mark) => {
    const list = valuesFor(mark, values);
    return list.length ? ways.flatMap((way) => list.map((value) => ({ ...way, [mark]: value }))) : ways;
  }, [{}]);
}
export function filled(text: string, fill: Record<string, string>): string {
  const words = new Map(Object.entries(fill).map(([mark, value]) => [alike(mark), value]));
  return text.replace(MARK, (whole, mark: string) => (isOwn(mark) ? words.get(alike(mark.trim())) : null) ?? whole);
}
/** Whether these are values for just the marks of the text. */
export const fits = (text: string, fill: Record<string, string>): boolean =>
  String(ownMarks(text).map(alike).sort()) === String(Object.keys(fill).map(alike).sort());

/** These marks as plain words: with nothing to stand for, "<male>" is only "male". */
export function unwrapped(text: string, marks: readonly string[]): string {
  const known = marks.map(alike);
  return text.replace(MARK, (whole, mark: string) => (isOwn(mark) && known.includes(alike(mark.trim())) ? mark.trim() : whole));
}

const DASHED = new RegExp(`(?:\\s+[-–—]\\s+)?${MARK.source}`, MARK.flags);
/** For where nobody knows the pictures that a stored text names, like another board: each by the name of its item. */
export function unnamed(text: string, { items }: Pick<BoardFull, 'items'>): string {
  return naming(text, (id) => items.find(({ variants }) => variants.some((one) => one.id === id))?.name.trim() || 'ảnh khác');
}
/**
 * Only the words, for the name of an item: a picture by the name of its item, and nothing where a mark of the person's own stands. The comma or
 * the brackets around it go with it.
 */
export function bare(text: string, full: Pick<BoardFull, 'items'>): string {
  const words = unnamed(text, full);
  if (!ownMarks(text).length) return words;
  return words.replace(DASHED, (whole, mark: string) => (isOwn(mark) ? '' : whole))
    .replace(/[([][\s,;:]*[)\]]/g, '').replace(/([([,;:]\s*)(?:[,;:]\s*)+/g, '$1')
    .replace(/[\s,;:]+(?=[)\]])|\s+(?=[\s,;:.])/g, '').replace(/^[\s,;:.–—-]+|[\s,;:–—-]+$/g, '');
}
