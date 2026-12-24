/**
 * The pictures that `@` names in the box: people read names, files hold ids, see core/words.ts. And which pictures fit what somebody types
 * behind the `@`. The list itself is in mentions.ts.
 */
import { isShown } from '../../core/board.ts';
import { hasMark } from '../../core/prompt.ts';
import { fold } from '../../core/text.ts';
import { labelsOf, namedIn, namingsIn, ownMarks, spoken, stored, type Naming } from '../../core/words.ts';
import type { BoardFull, Id, Item } from '../../shared/types.ts';
import type { Mark } from './marks.ts';

/** What stands there for a picture that had left the board before its name was ever read here. */
const GONE = 'ảnh không còn';

export interface Names {
  /** Items may have come, gone, or be called otherwise. True when that changes a name. */
  follow(open: Pick<BoardFull, 'items'>): boolean;
  /** Another text takes the place of the one that stood there. */
  begin(): void;
  /** Takes note of every name in the text: from now on it means its picture, whatever the item is called. */
  read(text: string): void;
  /** This name was chosen from the list. */
  learn(name: string, id: Id): void;
  find(text: string): Naming[];
  /** The text as files keep it, and as a person reads it. */
  stored(text: string): string;
  spoken(words: string): string;
  labels(): ReadonlyMap<Id, string>;
}

export function createNames(): Names {
  let items: Item[] = [];
  /** How `@` calls the pictures now. */
  let labels: ReadonlyMap<Id, string> = new Map();
  /** The names that were read or chosen in this text, by what they meant then. */
  const known = new Map<string, Id>();

  /** A name that stands nowhere any more goes back to the picture that is called so now. */
  const release = (text: string) => {
    for (const [name, id] of known) {
      const [now] = namingsIn(`@${name}`, labels);
      if (now && now.id !== id && !text.includes(`@${name}`)) known.delete(name);
    }
  };
  /** A picture that left the board keeps the name it had here. It may come back with an undo, so two of them are told apart. */
  const lost = (id: Id): string => {
    const old = [...known].find(([, one]) => one === id);
    if (old) return old[0];
    let name = GONE;
    for (let n = 2; known.has(name); n++) name = `${GONE} ${n}`;
    known.set(name, id);
    return name;
  };

  return {
    follow(open) {
      if (open.items === items) return false;
      items = open.items;
      const before = labels;
      labels = labelsOf(open);
      return labels.size !== before.size || [...labels].some(([id, label]) => before.get(id) !== label);
    },
    begin() { known.clear(); },
    read(text) {
      release(text);
      for (const { id, from, to } of namingsIn(text, labels, known)) known.set(text.slice(from + 1, to), id);
    },
    learn(name, id) { known.set(name, id); },
    find: (text) => namingsIn(text, labels, known),
    stored: (text) => stored(text, labels, known),
    spoken: (words) => spoken(words, new Map([...labels, ...namedIn(words).filter((id) => !labels.has(id)).map((id): [Id, string] => [id, lost(id)])])),
    labels: () => labels,
  };
}

/** Everything in the text that means something: names of pictures, and marks outside of them. */
export function marksIn(text: string, names: Pick<Names, 'find' | 'labels'>): Mark[] {
  const found = names.find(text).map(({ id, from, to }): Mark => ({ from, to, gone: !names.labels().has(id) }));
  const marks = [...text.matchAll(/<[^<>]*>/g)].filter(([mark]) => hasMark(mark) || ownMarks(mark).length)
    .map(({ index, 0: mark }): Mark => ({ from: index, to: index + mark.length }))
    .filter(({ from, to }) => !found.some((one) => one.from < to && from < one.to));
  return [...found, ...marks].sort((a, b) => a.from - b.from);
}

/** A picture that can be named. */
export interface Choice {
  id: Id;
  file: string;
  /** What is written behind the `@`: `called` and `version` in one. */
  label: string;
  called: string;
  /** The end of `called` that tells it from another item of the same name: its code or its place. */
  apart: string;
  version: number;
  /** What it is found by, without accents. */
  text: string;
}

/** Every picture that is there and was not turned down: the chosen ones in the order they were chosen, then the others as the board has them. */
export function choicesOf({ items }: Pick<BoardFull, 'items'>, labels: ReadonlyMap<Id, string>, chosen: readonly Id[]): Choice[] {
  const all = new Map(items.flatMap(({ name, code, variants }) => variants.flatMap((variant, n): [Id, Choice][] => {
    const { id, file } = variant;
    if (!isShown(variant, false)) return [];
    const label = labels.get(id)!;
    const version = n + 1;
    const called = label.slice(0, -` ${version}`.length);
    return [[id, { id, file, label, called, apart: name.trim() && called.slice(name.trim().length), version, text: fold(`${code} ${label}`) }]];
  })));
  const first = chosen.flatMap((id) => all.get(id) ?? []);
  for (const { id } of first) all.delete(id);
  return [...first, ...all.values()];
}

/** Those that hold every typed word in their name or code. `at`: the one that fits best, for in "lọ 2" the 2 is rather a version than a part of a code. */
export function fitting(all: readonly Choice[], typed: string): { list: Choice[]; at: number } {
  const words = fold(typed).split(/\s+/).filter(Boolean);
  const list = all.filter(({ text }) => words.every((word) => text.includes(word)));
  const whole = list.findIndex(({ label }) => fold(label) === words.join(' '));
  const numbered = words.length > 1 ? list.findIndex(({ version }) => String(version) === words.at(-1)) : -1;
  return { list, at: whole >= 0 ? whole : Math.max(0, numbered) };
}

/** The most letters somebody types to find a picture. What is longer is a sentence with an `@` in it. */
const MOST = 40;
/** What is being typed behind an `@`: where that stands, and where the caret is. */
export interface Query { from: number; to: number; typed: string }

/** Null when the caret is behind no `@`, behind one that a blank follows, or already past a whole name. */
export function queryAt(text: string, caret: number, namings: readonly Naming[]): Query | null {
  const from = caret > 0 ? text.lastIndexOf('@', caret - 1) : -1;
  const typed = text.slice(from + 1, caret);
  if (from < 0 || typed.length > MOST || /^\s|\n/.test(typed)) return null;
  return namings.some((one) => one.from === from && one.to < caret) ? null : { from, to: caret, typed };
}
