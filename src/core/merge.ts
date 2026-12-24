/**
 * Joins two versions of a board or a style that began as one: `base` is what the files held when this page last read or
 * wrote them, `mine` what the page shows, `theirs` what the files hold now, after Git or another window changed them.
 * What comes out equal to `theirs` is the very object of `theirs`, so that whoever compares with === saves nothing twice.
 * The joins at the end do without a base: for a single file in which Git left the versions of two people.
 */
import { MAX_REFS } from '../shared/types.ts';
import type { Board, BoardFull, Id, Item, Layout, Request, Shot, ShotState, StyleSet, Variant, VariantState } from '../shared/types.ts';
import { covered } from './box.ts';
import { tilesOf, type Tile } from './places.ts';
import { byRank } from './rank.ts';
import { byNumber } from './request.ts';
import { settleSlots } from './slots.ts';
import { isShown } from './status.ts';

/** Whether two values hold the same. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => name in b && same(a[name as keyof typeof a], b[name as keyof typeof b]));
}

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
  const layout = known({ ...theirs.layout, places: joinPlaces(base, mine, { ...theirs, items, requests }, mine === theirs) }, theirs.layout);
  const isTheirs = board === theirs.board && items === theirs.items && requests === theirs.requests && layout === theirs.layout;
  return isTheirs ? theirs : { ...theirs, board, items, requests, layout };
}

/**
 * Picture by picture: what I moved lies where I put it. A place that is new on both sides is theirs: whoever asked for a picture or
 * brought it gave it a place, while the page that only hears of it finds one by itself. When their file is gone or cannot be read,
 * the pictures of the board stay where I know them.
 *
 * Two people who ask for pictures before they share their work find the same free room, and Git keeps both places. The later of two
 * pictures gives its place up and gets another: always when it lies exactly under the other, since nobody would see it there.
 */
function joinPlaces(base: BoardFull, mine: BoardFull, theirs: BoardFull, opens: boolean): Layout['places'] {
  const [was, my, their] = [base.layout.places, mine.layout.places, theirs.layout.places];
  const tiles = tilesOf(theirs);
  const there = new Set(tiles.map(({ id }) => id));
  // While something cannot be read nobody knows which pictures have really left the board.
  const isLost = (id: Id) => !their[id] && (there.has(id) || theirs.problems.length > 0);
  const next = { ...their };
  for (const [id, at] of Object.entries(my)) if (was[id] ? !same(at, was[id]) || isLost(id) : !their[id]) next[id] = at;
  const taken = new Set<string>();
  for (const { id, variant } of tiles) {
    if (!next[id] || !isShown(variant, false)) continue;
    if (taken.has(String(next[id]))) delete next[id]; else taken.add(String(next[id]));
  }
  const known = new Set([...base.requests, ...mine.requests].map(({ id }) => id));
  for (const id of crowded({ ...theirs, layout: { ...theirs.layout, places: next } }, known, opens)) delete next[id];
  return next;
}

/** So much of a frame has to be covered. Less may be meant: a person has moved it there. */
const COVERED = 0.25;

/**
 * Pictures that lie on those of another request because whoever asked for them knew nothing of it. A page that is open sees that when
 * requests of another machine come, `known` being those it had. One that opens the board can only tell by the numbers: two requests with
 * the same one were made at the same time. Every machine finds the same pictures, so the files stay alike. Who knew of the others has put
 * the own ones where they lie.
 */
function crowded(full: BoardFull, known: Set<Id>, opens: boolean): Id[] {
  const { requests, elsewhere, layout: { places } } = full;
  const numbers = new Map(requests.map(({ id }) => [id, parseInt(id.slice(1), 10)]));
  /** Whoever knows a request takes a higher number. With another one of its number nobody can tell which of them was known. */
  const mayNotKnow = (id: Id, other: Id) => numbers.get(id)! <= numbers.get(other)! || requests.some((one) => one.id !== other && numbers.get(one.id) === numbers.get(other));
  const isNewsTo = (id: Id, own: Id) => !known.has(id) && elsewhere.includes(id) && !elsewhere.includes(own) && mayNotKnow(id, own);
  const unaware = (a: Id, b: Id) => (opens ? numbers.get(a) === numbers.get(b) : isNewsTo(a, b) || isNewsTo(b, a));
  const pairs = requests.toSorted((a, b) => (`${a.createdAt} ${a.id}` < `${b.createdAt} ${b.id}` ? -1 : 1))
    .flatMap(({ id: late }, n, all) => all.slice(0, n).flatMap(({ id: early }) => (unaware(early, late) ? [[early, late] as const] : [])));
  if (!pairs.length) return [];
  const seen = tilesOf(full).filter(({ id, variant }) => places[id] && isShown(variant, false));
  const drawn = Map.groupBy(seen, ({ variant, coming }: Tile) => variant?.requestId ?? coming?.request.id ?? '');
  return pairs.flatMap(([early, late]) => (drawn.get(late) ?? []).filter((one) => drawn.get(early)?.some((other) => covered(one, other) > COVERED))).map(({ id }) => id);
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
    return [known({ ...t, shots: t.shots.map((shot) => joinShot(shot, b, m)) }, t, m)];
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

export function joinLayout(a: Layout, b: Layout): Layout { return { ...a, places: { ...b.places, ...a.places } }; }

export function joinStyle(a: StyleSet, b: StyleSet): StyleSet {
  const refs = new Set([...agreed(a.refs, b.refs), ...[...a.refs, ...b.refs].sort()]);
  return { ...a, refs: [...refs].slice(0, MAX_REFS) };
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
