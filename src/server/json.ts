/**
 * The JSON files of a project. A file that cannot be read keeps its place: it is reported, never replaced. One in which Git left
 * the versions of two people is read as both of them joined.
 */
import { FormatError, readBoard, readItem, readLayout, readLibrary, readRequest, readStyle, writeJson } from '../core/files.ts';
import { joinBoard, joinItem, joinLayout, joinLibrary, joinRequest, joinStyle } from '../core/merge.ts';
import { shortName } from '../core/request.ts';
import type { Board, Item, Layout, Library, Request, StyleSet } from '../shared/types.ts';
import { HOME } from '../shared/types.ts';
import type { Disk } from './disk.ts';
import { Refusal } from './errors.ts';
import { versionOf, type Seen } from './seen.ts';

/** Also the most a page may send at once. */
export const JSON_LIMIT = 5 * 1024 * 1024;

type Stored = Board | Item | Layout | Library | Request | StyleSet;

export interface Kind<T> {
  word: string;
  read(json: unknown): T;
  /** Both of two versions that Git could not join. */
  join(a: T, b: T): T;
  /** The file is called after the id in it. */
  named?: true;
}
export const BOARD: Kind<Board> = { word: 'Board', read: readBoard, join: joinBoard };
export const ITEM: Kind<Item> = { word: 'Món', read: readItem, join: joinItem, named: true };
export const LAYOUT: Kind<Layout> = { word: 'Chỗ đặt ảnh', read: readLayout, join: joinLayout };
export const REQUEST: Kind<Request> = { word: 'Yêu cầu', read: readRequest, join: joinRequest, named: true };
export const STYLE: Kind<StyleSet> = { word: 'Bộ phong cách', read: readStyle, join: joinStyle };
export const LIBRARY: Kind<Library> = { word: 'Kho ảnh mẫu', read: readLibrary, join: joinLibrary };

/** A file is there but cannot be used. The sentence names the thing and its file. */
class Unreadable extends Refusal { constructor(message: string) { super(409, message); this.name = 'Unreadable'; } }

/** The file is not the one this page has. The page can settle that by itself: it reads again and joins both. */
export class Outdated extends Refusal {
  constructor() {
    super(412, 'Chỗ này vừa được sửa ở cửa sổ khác hoặc bởi Git, nên thay đổi ở đây chưa lưu. Hãy mở lại board để lấy bản mới rồi sửa tiếp.');
    this.name = 'Outdated';
  }
}

export interface Json {
  /** Null when there is no such file. Throws Unreadable. In turn with every write, for it may have to `mend` the file. */
  read<T extends Stored>(parts: string[], kind: Kind<T>): Promise<{ value: T; version: string } | null>;
  /**
   * May this page change the file? Not while it cannot be read, or is from a newer version, for what is in there would be
   * lost, and not (Outdated) when the page has not seen it as it is now.
   */
  check<T extends Stored>(page: string, parts: string[], kind: Kind<T>): Promise<void>;
  /** Checks first. */
  write<T extends Stored>(page: string, parts: string[], kind: Kind<T>, value: T): Promise<void>;
  /** The same, but what is gone already needs no more deleting. */
  trash<T extends Stored>(page: string, parts: string[], kind: Kind<T>): Promise<void>;
  /** Without a check: for a new place, whatever the page knows of an older file there. */
  put(page: string, parts: string[], value: Stored): Promise<void>;
}

/** Writes a file anew in which Git left a conflict, if this server may write. When it cannot, the file stays as it is. */
export type Mend = (parts: string[], text: string) => Promise<void>;

/** `held`: hears of a file that is there and cannot be opened for now. It may be free again without any other change. */
export function createJson(disk: Disk, seen: Seen, mend: Mend, held: (path: string) => void): Json {
  async function read<T extends Stored>(parts: string[], kind: Kind<T>): Promise<{ value: T; version: string } | null> {
    const data = await disk.read(parts, JSON_LIMIT).catch((error: unknown) => { if (!(error instanceof Refusal)) held(parts.join('/')); throw error; });
    if (!data) return null;
    const path = [HOME, ...parts].join('/');
    const text = data.toString('utf8').replace(/^\uFEFF/, '');
    const sides = sidesOf(text);
    let value: T;
    try { value = sides ? joined(sides, kind) : kind.read(parse(text)); } catch (error) {
      if (!(error instanceof FormatError)) throw error;
      // A library has no name of its own: the first one in it is that of some picture. It is known by the folder of its style.
      const name = kind.word === LIBRARY.word ? parts.at(-2)! : /"name": *"([^"\\\n]+)"/.exec(text)?.[1] ?? shortName(parts.at(-1)!.replace(/\.\w+$/, ''));
      throw new Unreadable(`${kind.word} “${name}” chưa mở được (${path}). ${error.message}`);
    }
    if (kind.named && parts.at(-1) !== `${value.id}.json`) {
      throw new Unreadable(`File ${path} không được dùng vì tên của nó phải là ${value.id}.json. Nếu là bản chép thừa thì xoá đi.`);
    }
    if (!sides) return { value, version: versionOf(data) };
    // What a page gets is this version, also while nobody can write it.
    const clean = writeJson(value);
    await mend(parts, clean);
    return { value, version: versionOf(clean) };
  }

  async function check<T extends Stored>(page: string, parts: string[], kind: Kind<T>): Promise<void> {
    const file = await read(parts, kind).catch((error: unknown) => {
      if (!(error instanceof Unreadable)) throw error;
      throw new Unreadable(`${error.message} File này được giữ nguyên, thay đổi vừa rồi chưa lưu.`);
    });
    if ((file?.version ?? null) !== seen.version(page, parts.join('/'))) throw new Outdated();
  }

  async function put(page: string, parts: string[], value: Stored): Promise<void> {
    const text = writeJson(value);
    await disk.write(parts, text);
    seen.wrote(page, parts.join('/'), versionOf(text));
  }

  return {
    read, check, put,
    async write(page, parts, kind, value) { await check(page, parts, kind); await put(page, parts, value); },
    async trash(page, parts, kind) {
      if (await disk.find(parts)) { await check(page, parts, kind); await disk.trash(parts); }
      seen.wrote(page, parts.join('/'), null);
    },
  };
}

const unsolved = () => new FormatError('File đang có xung đột Git vì hai người cùng sửa. Sửa xung đột trong Git rồi mở lại board.');

function parse(text: string): unknown {
  try { return JSON.parse(text); }
  catch { throw /^(<{7}|={7}|>{7})/m.test(text) ? unsolved() : new FormatError('File bị hỏng. Lấy lại bản cũ của file rồi mở lại.'); }
}

/** Each side has to be a whole file by itself, and both the same thing. */
function joined<T extends Stored>(sides: [string, string], { read, join, named }: Kind<T>): T {
  const [a, b] = sides.map((side) => {
    try { return read(parse(side)); } catch (error) { throw error instanceof FormatError && !error.newer ? unsolved() : error; }
  }) as [T, T];
  if (named && a.id !== b.id) throw unsolved();
  return join(a, b);
}

/** The marks Git puts before the parts of a conflict: which part begins there, and after which one. */
const MARKS: Record<string, { part: string; after: string[] }> = {
  '<': { part: 'ours', after: ['both'] }, '|': { part: 'base', after: ['ours'] },
  '=': { part: 'theirs', after: ['ours', 'base'] }, '>': { part: 'both', after: ['theirs'] },
};

/**
 * Both versions of a text in which Git left conflicts, or null when there are none. One change often lies in several conflicts, and
 * only with all of them is a side a file again. What both began with, which Git can write in between (diff3), is left out, together
 * with the marks of an older conflict in it: they are longer than seven signs. Marks in a wrong order leave two empty sides.
 */
export function sidesOf(text: string): [string, string] | null {
  if (!/^<{7}(\s|$)/m.test(text)) return null;
  const [ours, theirs]: [string[], string[]] = [[], []];
  let part = 'both';
  for (const line of text.split('\n')) {
    const mark = MARKS[/^([<|=>])\1{6}(\s|$)/.exec(line)?.[1] ?? ''];
    if (mark && !mark.after.includes(part)) return ['', ''];
    if (mark) { part = mark.part; continue; }
    if (part === 'both' || part === 'ours') ours.push(line);
    if (part === 'both' || part === 'theirs') theirs.push(line);
  }
  return part === 'both' ? [ours.join('\n'), theirs.join('\n')] : ['', ''];
}
