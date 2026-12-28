/**
 * Joins two versions of a board, a style or its library that began as one: `base` is what the files held when this page last read or
 * wrote them, `mine` what the page shows, `theirs` what the files hold now, after Git or another window changed them.
 * What comes out equal to `theirs` is the very object of `theirs`, so that whoever compares with === saves nothing twice.
 * The joins at the end do without a base: for a single file in which Git left the versions of two people.
 */
import { MAX_REFS } from '../shared/types.ts';
import type { Board, BoardFull, Id, Item, Layout, Library, Request, Sample, Shot, ShotState, StyleSet, Variant, VariantState } from '../shared/types.ts';
import { formatOf } from './files.ts';
import { joinPlaces } from './joinplaces.ts';
import { byRank } from './rank.ts';
import { byNumber } from './request.ts';
import { same } from './same.ts';
import { settleSlots } from './slots.ts';

export { same } from './same.ts';

/** Field by field: what I changed wins, everything else is as they have it. Without a base all of mine counts as changed. */
function fields<T extends object>(base: T | undefined, mine: T, theirs: T): T {
  const next = { ...theirs };
  for (const name of Object.keys(mine) as (keyof T)[]) if (!base || !same(mine[name], base[name])) next[name] = mine[name];
  return next;
}

/** One of the known objects when it holds the same. */
const known = <T>(next: T, ...objects: (T | undefined)[]): T => objects.find((one) => one !== undefined && same(one, next)) ?? next;
const knownList = <T>(next: T[], theirs: T[]): T[] => (next.length === theirs.length && next.every((one, i) => one === theirs[i]) ? theirs : next);
const byId = <T extends { id: Id }>(list: T[]) => new Map(list.map((one) => [one.id, one]));

/** `mine` wins where this page changed something, `theirs` everywhere else; a picture is never lost. */
export function mergeBoard(base: BoardFull, mine: BoardFull, theirs: BoardFull): BoardFull {
  const board = known({
    ...fields(base.board, mine.board, theirs.board), export: fields(base.board.export, mine.board.export, theirs.board.export),
  }, theirs.board);
  const items = joinItems(base.items, mine.items, theirs.items, new Set(theirs.requests.map(({ id }) => id)));
  const requests = joinRequests(base.requests, mine.requests, theirs.requests);
  const { isMixed, ...lay } = theirs.layout;
  const layout = known({ ...lay, places: joinPlaces(base, mine, { ...theirs, board, items, requests }, mine === theirs) }, theirs.layout);
  const isTheirs = board === theirs.board && items === theirs.items && requests === theirs.requests && layout === theirs.layout;
  return isTheirs ? theirs : { ...theirs, board, items, requests, layout };
}

/** `base` null: this page made the style. */
export function mergeStyle(base: StyleSet | null, mine: StyleSet, theirs: StyleSet): StyleSet {
  const next = fields(base ?? undefined, mine, theirs);
  const had = base?.refs ?? [];
  if (!same(mine.refs, had) && !same(theirs.refs, had)) {
    const left = had.filter((file) => mine.refs.includes(file) && theirs.refs.includes(file));
    const added = [...mine.refs, ...theirs.refs].filter((file) => !had.includes(file));
    next.refs = [...new Set([...left, ...added])].slice(0, MAX_REFS);
  }
  return known(next, theirs);
}

const byFile = (pictures: Sample[] = []) => new Map(pictures.map((one) => [one.file, one]));
const sample = ({ file }: Sample, name: string, words: string, isBase: boolean): Sample => ({ file, name, words, ...(isBase && { isBase }) });
const inOrderOfBoard = (points: [Id, string][]): Library['base'] => Object.fromEntries(points.sort(([a], [b]) => (a < b ? -1 : 1)));
/** What both say of one picture, where nobody knows who said it last. */
const together = (a: Sample, b: Sample): Sample => known(sample(a, a.name || b.name, a.words || b.words, Boolean(a.isBase || b.isBase)), a, b);
const inOrderOfFile = (pictures: Sample[]): Sample[] => pictures.sort((a, b) => (a.file < b.file ? -1 : 1));

/** `base` null: this page made it. A picture that one side took off is gone, unless the other one has said something about it since, or draws from it. */
export function mergeLibrary(base: Library | null, mine: Library, theirs: Library): Library {
  const [was, my, their] = [base, mine, theirs].map((one) => byFile(one?.pictures)) as [Map<string, Sample>, Map<string, Sample>, Map<string, Sample>];
  const changed = (side: Library, board: Id) => side.base[board] !== base?.base[board];
  const isDrawnFrom = (side: Library, file: string) => Object.keys(side.base).some((board) => side.base[board] === file && changed(side, board));
  const pictures = [...new Set([...their.keys(), ...my.keys()])].flatMap((file): Sample[] => {
    const [b, m, t] = [was.get(file), my.get(file), their.get(file)];
    if (!m || !t) return b && same(m ?? t, b) && !isDrawnFrom(m ? mine : theirs, file) ? [] : [(m ?? t)!];
    // Both have brought it, and only one of them has had an AI look at it.
    if (!b) return [together(m, t)];
    const [name, words, isBase] = [m.name === b.name ? t.name : m.name, m.words === b.words ? t.words : m.words, m.isBase === b.isBase ? t.isBase : m.isBase];
    return [known(sample(m, name, words, isBase === true), t, m)];
  });
  const boards = [...new Set([...Object.keys(theirs.base), ...Object.keys(mine.base)])];
  const there = byFile(pictures);
  const points = boards.flatMap((board): [Id, string][] => {
    const file = (changed(mine, board) ? mine : theirs).base[board];
    // Nothing is drawn any more from what was taken off just now.
    return file && (there.has(file) || !(was.has(file) || my.has(file) || their.has(file))) ? [[board, file]] : [];
  });
  return known({ ...theirs, base: inOrderOfBoard(points), pictures: inOrderOfFile(pictures) }, theirs);
}

/** A picture, and the item that holds it. */
interface Found { variant: Variant; item: Item }
/**
 * Git leaves a picture in two rows when one person gave it to another item while the other one worked on its old row. It stays where
 * it is settled, and goes from where it is rejected.
 */
const HOLDS: Record<VariantState, number> = { rejected: 0, new: 1, picked: 2 };
const pictures = (items: Item[]) => new Map(items
  .flatMap((item) => item.variants.map((variant): [Id, Found] => [variant.id, { variant, item }]))
  .sort(([, a], [, b]) => HOLDS[a.variant.state] - HOLDS[b.variant.state]));
const idsOf = (item: Item | undefined): Id[] => item?.variants.map(({ id }) => id) ?? [];

/** `drawn`: the requests the files know. */
function joinItems(base: Item[], mine: Item[], theirs: Item[], drawn: Set<Id>): Item[] {
  const [was, my, their] = [byId(base), byId(mine), byId(theirs)];
  // A row that was only moved is no reason to keep it, nor are its neighbours that made room.
  const touched = (item: Item) => !same({ ...item, rank: '' }, { ...was.get(item.id), rank: '' });

  const held = new Map<Id, Variant[]>();
  const [before, here, there] = [pictures(base), pictures(mine), pictures(theirs)];
  for (const id of new Set([...there.keys(), ...here.keys()])) {
    const [b, m, t] = [before.get(id), here.get(id), there.get(id)];
    const { variant, item } = m && t ? asJudged(b, m, t) : (m ?? t)!;
    // One side let go of a picture both had. It is gone when the other side did nothing to its item. But nobody takes a picture of a
    // request off its item: where one is missing, Git put an older file over the one that was being written.
    const isLost = drawn.has(variant.requestId ?? '') && my.has(item.id) && their.has(item.id);
    if (b && !(m && t) && !touched(item) && !isLost) continue;
    held.set(item.id, [...(held.get(item.id) ?? []), variant]);
  }

  const joined = [...new Set([...their.keys(), ...my.keys()])].flatMap((id) => {
    const [b, m, t] = [was.get(id), my.get(id), their.get(id)];
    if (b && !t && !touched(m!)) return [];
    if (b && !m && idsOf(t).every((picture) => idsOf(b).includes(picture))) return [];
    const item = m && t ? fields(b, m, t) : (m ?? t)!;
    return [known({ ...item, variants: settleSlots(inOrder(held.get(id) ?? [], idsOf(b), idsOf(m), idsOf(t))) }, t, m)];
  });
  return knownList(joined.sort(byRank), theirs);
}

/** The way the one left it who settled, freed or rejected it, or gave it to another item: I first. That only its number changed with another picture is less. */
function asJudged(was: Found | undefined, mine: Found, theirs: Found): Found {
  const judged = ({ item, variant }: Found) => (was ? item.id !== was.item.id || variant.state !== was.variant.state : variant.state !== 'new');
  if (judged(mine) || judged(theirs)) return judged(mine) ? mine : theirs;
  return mine.variant.slot === (was?.variant.slot ?? null) ? theirs : mine;
}

/** In the order of the side that changed it. When both did: what was there before, then the new ones as they came. */
function inOrder(list: Variant[], base: Id[], mine: Id[], theirs: Id[]): Variant[] {
  const order = same(mine, base) ? theirs : same(theirs, base) ? mine : base;
  const at = ({ id }: Variant) => (order.includes(id) ? order.indexOf(id) : order.length);
  const came = (a: Variant, b: Variant) => (`${a.createdAt} ${a.id}` < `${b.createdAt} ${b.id}` ? -1 : 1);
  return list.toSorted((a, b) => at(a) - at(b) || came(a, b));
}

function joinRequests(base: Request[], mine: Request[], theirs: Request[]): Request[] {
  const [was, my, their] = [byId(base), byId(mine), byId(theirs)];
  const joined = [...new Set([...their.keys(), ...my.keys()])].flatMap((id) => {
    const [b, m, t] = [was.get(id), my.get(id), their.get(id)];
    if (!m || !t) return b && same(b, m ?? t) ? [] : [(m ?? t)!];
    // Whoever had somebody else go on with it did that later than the other one took a picture of it in.
    const { by } = b && m.by === b.by ? t : m;
    const { by: _theirs, ...rest } = t;
    const shots = t.shots.map((shot) => joinShot(shot, b, m));
    return [known({ ...rest, format: formatOf(shots, by), ...(by && { by }), shots }, t, m)];
  });
  return knownList(joined.sort(byNumber), theirs);
}

/** A picture that came is there, whatever the other side thought of it. */
function joinShot(theirs: Shot, base: Request | undefined, mine: Request): Shot {
  const [was, own] = [base, mine].map((request) => request?.shots.find(({ file }) => file === theirs.file));
  if (!own || theirs.state === 'done') return theirs;
  return own.state === 'done' || !was || !same(own, was) ? own : theirs;
}

// ---------------------------------------------------------------- without a base

/**
 * Two versions of one file and nobody knows how it began, as Git leaves them in a file with conflict marks: `a` is the side of this
 * machine. Of a single value `a` wins. What is a list keeps whatever either has, and comes out the same on every machine.
 */
export function joinItem(a: Item, b: Item): Item {
  const variants = either(a.variants, b.variants, ({ id }) => id, further);
  return { ...a, variants: settleSlots(inOrder(variants, agreed(idsOf(a), idsOf(b)), idsOf(a), idsOf(b))) };
}

export function joinRequest(a: Request, b: Request): Request {
  const shots = either(a.shots, b.shots, ({ file }) => file, (one, other) => (FAR[other.state] > FAR[one.state] ? other : one));
  return { ...a, shots: shots.sort((x, y) => x.file.length - y.file.length || (x.file < y.file ? -1 : 1)) };
}

/** Nothing in this file is a list. */
export function joinBoard(a: Board, _b: Board): Board { return a; }

/**
 * Whoever asks for pictures has everything put in order around them, and the ids of those begin with that of the request. Without a request on either side most of
 * the pictures have to lie elsewhere: two people may have moved the same few by hand.
 */
export function joinLayout(a: Layout, b: Layout): Layout {
  const asked = [[a, b], [b, a]].filter(([one, other]) => Object.keys(one!.places).some((id) => id.startsWith('R') && !other!.places[id])).length;
  const both = Object.keys(a.places).filter((id) => b.places[id]);
  const isMixed = asked > 1 || both.filter((id) => !same(a.places[id], b.places[id])).length > (asked ? 1 : both.length / 2);
  return { ...a, places: { ...b.places, ...a.places }, ...(isMixed && { isMixed }) };
}

export function joinStyle(a: StyleSet, b: StyleSet): StyleSet {
  const refs = new Set([...agreed(a.refs, b.refs), ...[...a.refs, ...b.refs].sort()]);
  return { ...a, refs: [...refs].slice(0, MAX_REFS) };
}

/** Whoever takes a picture off while somebody else changes the same places has it back: it is quickly taken off once more. */
export function joinLibrary(a: Library, b: Library): Library {
  return { ...a, base: inOrderOfBoard(Object.entries({ ...b.base, ...a.base })), pictures: inOrderOfFile(either(a.pictures, b.pictures, ({ file }) => file, together)) };
}

/** How far something came. A side that did nothing with it is behind; a picture that came is there, whatever the other side thought of its shot. */
const FAR: Record<VariantState | ShotState, number> = { new: 0, rejected: 1, picked: 2, waiting: 0, failed: 1, cancelled: 2, done: 3 };

/** Settled under two numbers a picture has the lower one. Two machines that took it in at two times agree on the first. */
function further(a: Variant, b: Variant): Variant {
  const ahead = FAR[a.state] - FAR[b.state] || (b.slot ?? 0) - (a.slot ?? 0) || Number(a.createdAt < b.createdAt) - Number(a.createdAt > b.createdAt);
  return ahead < 0 ? b : a;
}

/** What is on either side; of what is on both the one that `choose` takes. */
function either<T>(a: T[], b: T[], key: (one: T) => string, choose: (one: T, other: T) => T): T[] {
  const others = new Map(b.map((one) => [key(one), one]));
  const mine = a.map((one) => {
    const other = others.get(key(one));
    others.delete(key(one));
    return other ? choose(one, other) : one;
  });
  return [...mine, ...others.values()];
}

/** What is on both, in the order it has there; nothing when that is another one on each side. */
function agreed(a: string[], b: string[]): string[] {
  const [mine, theirs] = [a.filter((one) => b.includes(one)), b.filter((one) => a.includes(one))];
  return same(mine, theirs) ? mine : [];
}
