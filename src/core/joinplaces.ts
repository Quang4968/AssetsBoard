/** Where the pictures of a board lie, after two sides have moved some and found places for others: nothing of either lies unseen under the other's. */
import type { Arrangement, BoardFull, Id, Layout } from '../shared/types.ts';
import { arrange } from './arrange.ts';
import { covered } from './box.ts';
import { framed, isAsFound, tilesOf, type Tile } from './places.ts';
import { same } from './same.ts';
import { isShown } from './status.ts';

/**
 * Picture by picture: what I moved lies where I put it. A place that is new on both sides is theirs: whoever asked for a picture or
 * brought it gave it a place, while the page that only hears of it finds one by itself. When their file is gone or cannot be read,
 * the pictures of the board stay where I know them.
 *
 * Two people who ask for pictures or make some by hand before they share their work find the same free room, and Git keeps both places. The
 * later of two pictures gives its place up and gets another: always when it lies exactly under the other, since nobody would see it there.
 * On a board that is kept in order both have had everything put in order around their own pictures. Of these two orders Git makes none, so it is done once more, the
 * same on every machine.
 */
export function joinPlaces(base: BoardFull, mine: BoardFull, theirs: BoardFull, opens: boolean): Layout['places'] {
  const [was, my, their] = [base.layout.places, mine.layout.places, theirs.layout.places];
  const tiles = tilesOf(theirs).sort(byAge(theirs));
  const there = new Set(tiles.map(({ id }) => id));
  // While something cannot be read nobody knows which pictures have really left the board.
  const isLost = (id: Id) => !their[id] && (there.has(id) || theirs.problems.length > 0);
  const next = { ...their };
  for (const [id, at] of Object.entries(my)) if (was[id] ? !same(at, was[id]) || isLost(id) : !their[id]) next[id] = at;
  const now = (): BoardFull => ({ ...theirs, layout: { ...theirs.layout, places: next } });
  const { order } = theirs.board;
  if (order !== 'own' && (theirs.layout.isMixed || isTwice(base, mine, now(), order))) return { ...next, ...inOrder(tilesOf(now()), order, false) };
  const had = opens ? null : new Set([base, mine].flatMap((one) => tilesOf(one).map(({ id }) => id)));
  for (const id of blind(now(), had)) delete next[id];
  const taken = new Set<string>();
  for (const { id, variant } of tiles) {
    if (!next[id] || !isShown(variant, false)) continue;
    if (taken.has(String(next[id]))) delete next[id]; else taken.add(String(next[id]));
  }
  const known = new Set([...base.requests, ...mine.requests].map(({ id }) => id));
  for (const id of crowded(now(), known, opens)) delete next[id];
  return order !== 'own' && isCrossed(now(), opens ? null : mine) ? { ...next, ...inOrder(tilesOf(now()), order, false) } : next;
}

/** `calm`: see `arrange`. */
const inOrder = (tiles: Tile[], way: Arrangement, calm: boolean): Layout['places'] =>
  Object.fromEntries(arrange(way, tiles.filter(({ variant }) => isShown(variant, false)).map(framed), true, calm));

/** Two windows have asked at the same moment: this one has put everything in order around frames that no file knows yet, and the files hold the order of the other one. */
function isTwice({ layout: { places: was } }: BoardFull, mine: BoardFull, full: BoardFull, way: Arrangement): boolean {
  // Of the frames of the other one this window may have heard since.
  const tiles = tilesOf(mine).filter(({ id, coming }) => !coming || was[id]);
  if (!tiles.some(({ id }) => was[id] && Number.isNaN(was[id][0])) || !crossing(full, mine).length) return false;
  return Object.entries(inOrder(tiles, way, true)).every(([id, at]) => same(at, mine.layout.places[id]));
}

/**
 * One side has asked for pictures, which put everything in order, while the other one moved some by hand, and Git has put both together without a conflict: now some
 * lie on others though nobody has laid them there. A page that is open (`mine`) sees that when the request is news to it. One that opens the board only looks at the
 * empty frames of others, for on those nobody lays anything. What the board itself found room for is settled by now, see `blind` and `crowded`.
 */
function isCrossed(full: BoardFull, mine: BoardFull | null): boolean {
  const known = new Set(mine?.requests.map(({ id }) => id));
  if (full.elsewhere.every((id) => known.has(id))) return false;
  const tiles = new Map(tilesOf(full).map((tile) => [tile.id, tile]));
  return crossing(full, mine).some((pair) => !pair.every(({ coming }) => coming) && !pair.every((one) => isAsFound(full, tiles, one)));
}

/** Of every two that lie on each other those of which one lies where this page has it and the other one does not. Without a page: one is an empty frame of others. */
function crossing(full: BoardFull, mine: BoardFull | null): [Tile, Tile][] {
  const { places } = full.layout;
  const lay = new Map(mine && tilesOf(mine).map(({ id, x, y }) => [id, `${x} ${y}`]));
  const isMine = ({ id, x, y, coming }: Tile) => (mine ? lay.get(id) === `${x} ${y}` : !coming?.elsewhere);
  return overlaid(tilesOf(full).filter(({ id, variant }) => places[id] && isShown(variant, false)), 0).filter(([a, b]) => isMine(a) !== isMine(b));
}

/** Every two of which one covers more than so much of the other. */
function overlaid(tiles: Tile[], least: number): [Tile, Tile][] {
  const seen = tiles.toSorted((a, b) => a.x - b.x);
  return seen.flatMap((a, n) => {
    const found: [Tile, Tile][] = [];
    for (let k = n + 1; k < seen.length && seen[k]!.x < a.x + a.w; k++) if (covered(a, seen[k]!) > least) found.push([a, seen[k]!]);
    return found;
  });
}

/** The order in which the board found their places: that of the requests, and of the versions made by hand. The same on every machine. */
function byAge({ requests }: BoardFull): (a: Tile, b: Tile) => number {
  const asked = new Map(requests.map(({ id, createdAt }) => [id, createdAt]));
  const since = ({ id, variant, coming }: Tile) => `${coming?.request.createdAt ?? asked.get(variant!.requestId ?? '') ?? variant!.createdAt} ${id}`;
  return (a, b) => (since(a) < since(b) ? -1 : 1);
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

/**
 * Pictures that cover others though the board itself gave both their places. It never does that when it knows of both, so whoever made the one
 * knew nothing of the other, or a person laid many of them there at once. So one of the two has to be news to this page, `had` being those it
 * knew. A page that opens the board (null) cannot tell, and leaves it all as it is while nobody else has asked for anything on it. The later one goes:
 * every machine finds the same.
 */
function blind(full: BoardFull, had: ReadonlySet<Id> | null): Id[] {
  const { elsewhere, layout: { places } } = full;
  if (!had && !elsewhere.length) return [];
  const isNews = ({ id }: Tile) => !had?.has(id);
  const older = byAge(full);
  const tiles = new Map(tilesOf(full).map((tile) => [tile.id, tile]));
  const seen = [...tiles.values()].filter(({ id, variant }) => places[id] && isShown(variant, false));
  const pairs = overlaid(seen, COVERED).filter(([a, b]) => (isNews(a) || isNews(b)) && isAsFound(full, tiles, a) && isAsFound(full, tiles, b)).map((pair) => pair.sort(older));
  const gone = new Set<Id>();
  for (const [early, late] of pairs.sort(([, a], [, b]) => older(a, b))) if (!gone.has(early.id)) gone.add(late.id);
  return [...gone];
}
