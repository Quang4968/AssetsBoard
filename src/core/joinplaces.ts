/** Where the pictures of a board lie, after two sides have moved some and found places for others: nothing of either lies unseen under the other's. */
import type { BoardFull, Id, Layout } from '../shared/types.ts';
import { covered } from './box.ts';
import { isAsFound, tilesOf, type Tile } from './places.ts';
import { same } from './same.ts';
import { isShown } from './status.ts';

/**
 * Picture by picture: what I moved lies where I put it. A place that is new on both sides is theirs: whoever asked for a picture or
 * brought it gave it a place, while the page that only hears of it finds one by itself. When their file is gone or cannot be read,
 * the pictures of the board stay where I know them.
 *
 * Two people who ask for pictures or make some by hand before they share their work find the same free room, and Git keeps both places. The
 * later of two pictures gives its place up and gets another: always when it lies exactly under the other, since nobody would see it there.
 */
export function joinPlaces(base: BoardFull, mine: BoardFull, theirs: BoardFull, opens: boolean): Layout['places'] {
  const [was, my, their] = [base.layout.places, mine.layout.places, theirs.layout.places];
  const tiles = tilesOf(theirs).sort(byAge(theirs));
  const there = new Set(tiles.map(({ id }) => id));
  // While something cannot be read nobody knows which pictures have really left the board.
  const isLost = (id: Id) => !their[id] && (there.has(id) || theirs.problems.length > 0);
  const next = { ...their };
  for (const [id, at] of Object.entries(my)) if (was[id] ? !same(at, was[id]) || isLost(id) : !their[id]) next[id] = at;
  const had = opens ? null : new Set([base, mine].flatMap((one) => tilesOf(one).map(({ id }) => id)));
  for (const id of blind({ ...theirs, layout: { ...theirs.layout, places: next } }, had)) delete next[id];
  const taken = new Set<string>();
  for (const { id, variant } of tiles) {
    if (!next[id] || !isShown(variant, false)) continue;
    if (taken.has(String(next[id]))) delete next[id]; else taken.add(String(next[id]));
  }
  const known = new Set([...base.requests, ...mine.requests].map(({ id }) => id));
  for (const id of crowded({ ...theirs, layout: { ...theirs.layout, places: next } }, known, opens)) delete next[id];
  return next;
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
  const seen = [...tiles.values()].filter(({ id, variant }) => places[id] && isShown(variant, false)).sort((a, b) => a.x - b.x);
  const pairs = seen.flatMap((a, n) => {
    const found: [early: Tile, late: Tile][] = [];
    for (let k = n + 1; k < seen.length && seen[k]!.x < a.x + a.w; k++) {
      const b = seen[k]!;
      if ((isNews(a) || isNews(b)) && covered(a, b) > COVERED && isAsFound(full, tiles, a) && isAsFound(full, tiles, b)) found.push([a, b].sort(older) as [Tile, Tile]);
    }
    return found;
  });
  const gone = new Set<Id>();
  for (const [early, late] of pairs.sort(([, a], [, b]) => older(a, b))) if (!gone.has(early.id)) gone.add(late.id);
  return [...gone];
}
