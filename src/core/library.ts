/** The library of a style: which of its pictures go along with something that is about to be drawn. Pure, and the same ones for the same words on every machine. */
import { FORMAT } from '../shared/types.ts';
import type { AskMore, Id, Library, Picked, Project, Sample, StyleSet } from '../shared/types.ts';
import { fold } from './text.ts';
import { alike } from './words.ts';

/** All that a pick has to know of a style's pictures. `lost`: files that are not there. `isUnread`: there is a library, and nobody can say for now what is in it. */
export interface Shelf { library: Library | null; lost: readonly string[]; isUnread?: true }
export const NO_SHELF: Shelf = { library: null, lost: [] };

export const shelfIn = ({ libraries, lost, unread }: Pick<Project, 'libraries' | 'lost'> & Partial<Pick<Project, 'unread'>>, style: Id | null): Shelf => ({
  library: libraries.find(({ id }) => id === style) ?? null, lost: (style !== null && lost[style]) || NO_SHELF.lost, ...(style !== null && unread?.includes(style) && { isUnread: true }),
});
export const newLibrary = (id: Id): Library => ({ format: FORMAT, id, base: {}, pictures: [] });
/** Called after its pixels, see image/mark.ts. */
export const isSample = (file: string): boolean => /^kho-[0-9a-f]{20}\.png$/.test(file);
/** What everything new on this board is drawn from. Also when its file is lost: then nothing can be drawn, and the person hears why. */
export const baseOf = ({ library }: Shelf, board: Id): string | null => library?.base[board] ?? null;

/** So many of a list, evenly spread over it. */
export function spread<T>(all: readonly T[], count: number): T[] {
  if (count >= all.length) return [...all];
  return Array.from({ length: Math.max(0, count) }, (_, n) => all[Math.floor(((n + 0.5) * all.length) / count)]!);
}
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** hair_2 before hair_10. The same order on every machine, whatever language it speaks. */
export const byName = (pictures: readonly Sample[]): Sample[] => pictures
  .map((one) => ({ one, key: one.name.toLowerCase().replace(/\d+/g, (number) => number.padStart(12, '0')) }))
  .sort((a, b) => compare(a.key, b.key) || compare(a.one.name, b.one.name) || compare(a.one.file, b.one.file)).map(({ one }) => one);
/** What a file is called in a library: "Items/Female/hair_01.png" is "Female/hair_01". The folder that was dropped says nothing, and may hold the name of a person. */
export function nameFor(path: string): string {
  const parts = path.normalize('NFC').split('/').filter(Boolean);
  const name = parts.length > 1 ? parts.slice(1).join('/') : parts[0] ?? '';
  return name.replace(/(?<=[^/])\.[^./]+$/, '');
}

// ---------------------------------------------------------------- which ones go along

/** They stand in many descriptions and tell no thing from another. */
const EMPTY = new Set('và có với của cho các một những cái chiếc là ở the of and with in on for'.split(' ').map(alike));
/** The words of a text in their order, part by part: "tóc dài, nữ" has two parts, and "dài nữ" stands in none of them. HairFemale01 is "hair female". */
function partsOf(text: string): string[][] {
  const apart = alike(text.normalize('NFC').replace(/(?<=[\p{Ll}\p{N}])(?=\p{Lu})/gu, ' '));
  return apart.split(/[,;:.!?/\\()[\]\n]+/).map((part) => (part.match(/[\p{L}\p{M}]+/gu) ?? []).filter((word) => fold(word).length > 1 && !EMPTY.has(word))).filter(({ length }) => length);
}
const isPlain = (word: string): boolean => fold(word) === word;
/** ao_dai.png shows an "áo dài": whoever leaves the accents out leaves all of them out. "cổ" and "cỏ" are two things. Both are the same without accents already. */
const fits = (a: string, b: string): boolean => a === b || isPlain(a) || isPlain(b);
/** A pair of neighbours says more than both words by themselves. */
const PAIR = 1.5;

interface Index {
  all: Sample[];
  /** By a word without its accents: how it is spelt, and at which places of `all` it stands. A pair of words has a blank in it. */
  places: Map<string, Map<string, number[]>>;
  /** The different words of each picture. */
  words: Set<string>[];
  /** The same for a word as it was asked for: items of one list share many. */
  found: Map<string, number[]>;
  /** What was picked before, by all it depends on: of a list of two hundred items hardly any changes while somebody types. */
  picked: Map<string, Picked[]>;
}
/** A picture that fits a query, by its place in `all`, and how well. */
interface Fit { at: number; score: number }
/** So many answers of each kind are kept: more than a list of two hundred items with ten values for each needs. */
const MOST_KEPT = 4000;
/** It is asked with every letter that is typed, and a library is another object once something in it changes. */
const indexes = new WeakMap<Library, Index>();
function indexOf(library: Library): Index {
  const known = indexes.get(library);
  if (known) return known;
  const all = byName(library.pictures);
  const places: Index['places'] = new Map();
  const words = all.map(({ name, words: says }, at) => {
    const parts = partsOf(`${name}, ${says}`);
    const features = new Set(parts.flatMap((part) => part.flatMap((word, n) => (n ? [word, `${part[n - 1]} ${word}`] : [word]))));
    for (const feature of features) {
      const spelt = places.get(fold(feature)) ?? new Map<string, number[]>();
      places.set(fold(feature), spelt.set(feature, [...spelt.get(feature) ?? [], at]));
    }
    return new Set(parts.flat().map(fold));
  });
  const index: Index = { all, places, words, found: new Map(), picked: new Map() };
  indexes.set(library, index);
  return index;
}

/** The pictures that have this word, or this pair of them. */
function having({ places, found }: Index, feature: string): number[] {
  const known = found.get(feature);
  if (known) return known;
  const mine = feature.split(' ');
  const spelt = [...places.get(fold(feature)) ?? []].filter(([other]) => other.split(' ').every((word, n) => fits(word, mine[n]!)));
  const all = spelt.length === 1 ? spelt[0]![1] : [...new Set(spelt.flatMap(([, at]) => at))];
  if (found.size >= MOST_KEPT) found.clear();
  found.set(feature, all);
  return all;
}

/** The pictures that fit a query, the best one first: a word that every picture has weighs next to nothing. */
function fitting(index: Index, query: string): Fit[] {
  const scores = new Map<number, number>();
  const features = new Set(partsOf(query).flatMap((part) => part.flatMap((word, n) => (n ? [word, `${part[n - 1]} ${word}`] : [word]))));
  for (const feature of features) {
    const found = having(index, feature);
    const weight = Math.log((index.all.length + 1) / found.length) * (feature.includes(' ') ? PAIR : 1);
    for (const at of found) scores.set(at, (scores.get(at) ?? 0) + weight);
  }
  return [...scores].map(([at, score]): Fit => ({ at, score })).sort((a, b) => b.score - a.score || a.at - b.at);
}

/** The words of the query that this picture was found by, as they stand there: "áo dài", and not "áo" and "dài" beside it. */
function whyOf(index: Index, query: string, at: number): string[] {
  const has = (feature: string) => having(index, feature).includes(at);
  const found = partsOf(query).flatMap((part) => {
    const runs: string[][] = [];
    part.forEach((word, n) => {
      if (!has(word)) return;
      if (n && has(part[n - 1]!) && has(`${part[n - 1]} ${word}`)) runs.at(-1)!.push(word); else runs.push([word]);
    });
    return runs.map((run) => run.join(' ').normalize('NFC'));
  });
  return [...new Set(found)];
}

/** The largest part of its words that one of the others has as well, 0 to 1. */
function likeness({ words }: Index, at: number, others: readonly number[]): number {
  const mine = words[at]!;
  if (!mine.size) return 0;
  return Math.max(0, ...others.map((other) => { let both = 0; for (const word of mine) if (words[other]!.has(word)) both++; return both / mine.size; }));
}

/**
 * So many pictures of the library, the best one first. `queries`: what is drawn, in words, one for each item. First what the person has pinned, then in turn the best one
 * for each item, and where no word fits any more some that are spread over the whole library: the same for every item, which keeps a set together.
 */
export function pick({ refs }: StyleSet, { library, lost }: Shelf, queries: readonly string[], room: number, said?: AskMore['samples']): Picked[] {
  if (!library?.pictures.length || room <= 0 || said?.isOff) return [];
  const index = indexOf(library);
  const key = JSON.stringify([queries, room, refs, lost, said]);
  const known = index.picked.get(key);
  if (known) return known;
  const picked = pickAnew(index, new Set([...lost, ...refs]), Object.values(library.base), queries, room, said);
  if (index.picked.size >= MOST_KEPT) index.picked.clear();
  index.picked.set(key, picked);
  return picked;
}

/** `away`: those that cannot go along. `bases`: what the boards are drawn from. */
function pickAnew(index: Index, away: Set<string>, bases: readonly string[], queries: readonly string[], room: number, said: AskMore['samples']): Picked[] {
  const { all } = index;
  const chosen: number[] = [];
  const picked: Picked[] = [];
  const take = (at: number, why: Picked['why']) => { chosen.push(at); picked.push({ file: all[at]!.file, why }); };
  for (const file of new Set(said?.pinned)) {
    const at = away.has(file) || picked.length >= room ? -1 : all.findIndex((one) => one.file === file);
    if (at >= 0) take(at, null);
  }
  // One that something is drawn from would be taken for the thing itself.
  for (const file of [...said?.out ?? [], ...bases]) away.add(file);
  const fits = queries.map((query) => fitting(index, query));
  const isFree = (at: number): boolean => !all[at]!.isBase && !away.has(all[at]!.file) && !chosen.includes(at);
  for (let isAny = true; isAny && picked.length < room;) {
    isAny = false;
    for (const [n, query] of queries.entries()) {
      if (picked.length >= room) break;
      let [best, highest] = [-1, 0];
      for (const { at, score } of fits[n]!) {
        if (score <= highest) break;
        if (!isFree(at)) continue;
        // Three times the same hair says no more than once.
        const worth = score * (1 - 0.5 * likeness(index, at, chosen));
        if (worth > highest) [best, highest] = [at, worth];
      }
      if (best >= 0) { take(best, whyOf(index, query, best)); isAny = true; }
    }
  }
  if (picked.length < room) for (const at of spread(all.flatMap((_, at) => (isFree(at) ? [at] : [])), room - picked.length)) take(at, []);
  return picked;
}
