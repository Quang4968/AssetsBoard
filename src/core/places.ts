/** What lies on the canvas and how large it is there, and places for the pictures that have none yet. */
import type { BoardFull, Id, Item, Spot, Variant } from '../shared/types.ts';
import { arrange, flow, GAP, LINE, WIDE, type Frame } from './arrange.ts';
import { around, meets, type Box, type Size } from './box.ts';
import { TILE } from './columns.ts';
import { coming, shotBehind, type Coming } from './request.ts';
import { isShown, sourcesOf } from './status.ts';

export { TILE };
/** Between a frame and the picture in it. */
export const PAD = 10;
/** A very flat or thin picture still has a frame that a hand can take. */
const LEAST = 24;

/** The frame hugs its picture. */
export function frameOf(picture: Pick<Variant, 'width' | 'height'> | null): Size {
  const inside = TILE - 2 * PAD;
  const scale = picture ? inside / Math.max(picture.width, picture.height) : 0;
  const side = (own: number) => (picture ? Math.max(LEAST, Math.round(own * scale)) : inside) + 2 * PAD;
  return { w: side(picture?.width ?? 0), h: side(picture?.height ?? 0) };
}

/** One thing on the canvas: a picture, or the place where one will come. */
export interface Tile extends Box {
  id: Id;
  item: Item;
  /** Place of the item in the list, from 0. */
  row: number;
  /** Which version of its item it is, from 1. */
  version: number;
  /** Null while the picture is still to come. */
  variant: Variant | null;
  /** Null once it is there. */
  coming: Coming | null;
  /** The pictures it was drawn from, the one it is a new version of first. */
  from: Id[];
}

/** Everything on the canvas, item by item, each version after the one before. Those that were turned down are among them. */
export function tilesOf(full: BoardFull): Tile[] {
  const awaited = Map.groupBy(coming(full), ({ itemId }) => itemId);
  const { places } = full.layout;
  return full.items.flatMap((item, row) => {
    const { variants } = item;
    const next = awaited.get(item.id) ?? [];
    const about = (id: Id, picture: Variant | null, version: number) => {
      const [x, y] = places[id] ?? [0, 0];
      return { id, item, row, version, x, y, ...frameOf(picture) };
    };
    return [
      ...variants.map((variant, n): Tile => ({ ...about(variant.id, variant, n + 1), variant, coming: null, from: madeFrom(full, variant) })),
      ...next.map((one, n): Tile => ({ ...about(one.id, null, variants.length + n + 1), variant: null, coming: one, from: sourcesOf(one.shot) })),
    ];
  });
}

/** As it is put in order. */
export const framed = ({ id, row, version, from, x, y, w, h }: Tile): Frame => ({ id, group: row, version, from: from[0] ?? null, x, y, w, h });

function madeFrom(full: BoardFull, variant: Variant): Id[] {
  const { parent, requestId } = variant;
  return sourcesOf({ from: parent, also: parent && requestId ? shotBehind(full, variant)?.also ?? [] : [] });
}

/** Turned down, so nobody sees it. */
const isHidden = ({ variant }: Tile): boolean => !isShown(variant, false);

/** Between the pictures of an item and more of them, and between a picture and its new versions, where an arrow runs. */
const BESIDE = 24;
const ARROW = 84;
/** Between what lies on the canvas and new items below it, with room for their names. */
const BELOW = 78;
/** So near a new picture may come to the others, sideways. */
const NEAR = 18;

/**
 * Gives a place to every picture that has none: new versions beside what they were drawn from, more pictures of an item beside those
 * it has, new items below everything, each a line of its versions. The very same board when none is missing. Two machines find the same
 * places. Turned down ones come last of all: nobody sees them, and what is seen may lie on them.
 */
export function withPlaces(full: BoardFull): BoardFull {
  const { places } = full.layout;
  if (!full.items.some(({ variants }) => variants.some(({ id }) => !places[id])) && !coming(full).some(({ id }) => !places[id])) return full;
  const tiles = new Map(tilesOf(full).map((tile) => [tile.id, tile]));
  const known = new Map([...tiles].filter(([id]) => places[id]));
  const ground = createGround([...known.values()].filter((tile) => !isHidden(tile)));
  const next = { ...places };
  const put = (id: Id, [x, y]: Spot) => {
    const tile = { ...tiles.get(id)!, x: Math.round(x), y: Math.round(y) };
    next[id] = [tile.x, tile.y];
    known.set(id, tile);
    if (!isHidden(tile)) ground.add(tile);
  };
  /** Side by side to the right of a box, or as near to that as there is room for all of them. */
  const beside = (box: Box, block: Block, gap: number) => {
    const spots = flow([block], [0, 0], WIDE);
    const { w, h } = around(block.map((one) => { const [x, y] = spots.get(one.id)!; return { ...one, x, y }; }))!;
    const [x, y] = ground.room([box.x + box.w + gap, box.y], { w, h });
    for (const [id, [dx, dy]] of spots) put(id, [x + dx, y + dy]);
  };

  /** Below everything, in the order that the whole is put in. */
  const below = (list: Tile[]) => {
    const [left, top] = known.size ? [ground.left(), ground.bottom() + BELOW] : [0, 0];
    for (const [id, [x, y]] of arrange('item', list.map(framed), true)) put(id, [left + x, top + y]);
  };

  const lost = [...tiles.values()].filter(({ id }) => !places[id]);
  let left = lost.filter((tile) => !isHidden(tile));
  /** What a picture was drawn from, when all of that has a place by now. */
  const sourceOf = ({ from }: Tile) => {
    const there = from.filter((id) => tiles.has(id));
    return there.every((id) => known.has(id)) ? there.join(' ') : '';
  };
  for (;;) {
    // Versions of versions: each round finds those whose turn has come.
    const ready = Map.groupBy(left, sourceOf);
    ready.delete('');
    if (!ready.size) break;
    for (const [sources, versions] of ready) beside(around(sources.split(' ').map((id) => known.get(id)!))!, versions.map((one) => ({ ...one, from: null })), ARROW);
    left = left.filter(({ id }) => !known.has(id));
  }
  const owned = Map.groupBy(known.values(), ({ item }) => item);
  const isNew = ({ item }: Tile) => !owned.has(item);
  for (const [item, group] of Map.groupBy(left.filter((tile) => !isNew(tile)), ({ item }) => item)) {
    const own = owned.get(item)!;
    const seen = own.filter((tile) => !isHidden(tile));
    beside((seen.length ? seen : own).reduce((a, b) => (b.x + b.w > a.x + a.w ? b : a)), inLine(group), BESIDE);
  }
  below(left.filter(isNew));
  // Beside the others they would only leave gaps.
  below(lost.filter(isHidden));
  return { ...full, layout: { ...full.layout, places: next } };
}

/**
 * Pictures that come back, taken back or with their item, do not lie on what came to their place meanwhile: those get another place
 * from `withPlaces`. `before`: the board as it was seen until now. `were`: the board when they were seen last. What a person had laid on
 * each other lies so again.
 */
export function withRoomFor(before: BoardFull, next: BoardFull, were?: BoardFull): BoardFull {
  const seen = (full: BoardFull) => tilesOf(full).filter((tile) => !isHidden(tile));
  const old = new Set(seen(before).map(({ id }) => id));
  const lay = new Map((were ? seen(were) : []).map(({ id, x, y }) => [id, `${x} ${y}`]));
  const tiles = seen(next);
  const back = tiles.filter(({ id }) => !old.has(id));
  if (!back.length) return next;
  const there = tiles.filter(({ id, x, y }) => old.has(id) && lay.get(id) !== `${x} ${y}`);
  const taken = new Set(back.filter((tile) => there.some((one) => meets(one, tile))).map(({ id }) => id));
  if (!taken.size) return next;
  return { ...next, layout: { ...next.layout, places: Object.fromEntries(Object.entries(next.layout.places).filter(([id]) => !taken.has(id))) } };
}

/** Frames that stay together. `from`: an arrow runs to this one, so it stands further away. */
type Block = (Size & { id: Id; from: Id | null })[];
const inLine = (tiles: Tile[]): Block => tiles.map(({ id, w, h, from }) => ({ id, w, h, from: from[0] ?? null }));

/** Steps away from where a new picture should lie, the nearest first: rather to the right or down than up. */
const AROUND: Spot[] = Array.from({ length: 41 }, (_, a) => Array.from({ length: 71 }, (_, b): Spot => [a, b - 30])).flat()
  .map(([a, b]): [Spot, number] => [[a * GAP, b * GAP], a * 1.7 + Math.abs(b) + (b < 0 ? 0.4 : 0)])
  .sort(([, a], [, b]) => a - b).map(([step]) => step);
const STEPS = new Set(AROUND.map(String));

/**
 * Whether a picture still lies where the board itself found room for it, beside what it was drawn from or beside the others of its item: that
 * is so many steps away. One that a person has moved does so only by chance.
 */
export function isAsFound(full: BoardFull, tiles: ReadonlyMap<Id, Tile>, tile: Tile): boolean {
  const { item, variant, coming: awaited, from } = tile;
  const request = awaited?.request ?? full.requests.find(({ id }) => id === variant!.requestId);
  const shot = awaited?.shot ?? shotBehind(full, variant!);
  // Those that were asked for together stand in line, all of them empty then.
  const nth = request && shot ? request.shots.filter((one) => one.items.includes(item.id) && one.from === shot.from).indexOf(shot) : 0;
  const line = Array.from({ length: nth + 1 }, (_, n) => ({ id: String(n), from: null, ...frameOf(null) }));
  const [x, y] = flow([line], [0, 0], WIDE).get(String(nth))!;
  const isBeside = (box: Box, gap: number) => STEPS.has(String([tile.x - x - box.x - box.w - gap, tile.y - y - box.y]));
  const source = around(from.flatMap((id) => tiles.get(id) ?? []));
  return (source !== null && isBeside(source, ARROW)) || [...tiles.values()].some((one) => one.item === item && one !== tile && isBeside(one, BESIDE));
}
/** Side of the squares that the frames are sorted into, so that only neighbours are compared. */
const SQUARE = 256;

/** The room that is taken on the canvas. */
function createGround(boxes: Box[]) {
  const squares = new Map<string, Box[]>();
  const all: Box[] = [];
  const over = function* ({ x, y, w, h }: Box): Generator<string> {
    for (let a = Math.floor(x / SQUARE); a * SQUARE < x + w; a++) for (let b = Math.floor(y / SQUARE); b * SQUARE < y + h; b++) yield `${a} ${b}`;
  };
  /** With the room above it that its name takes from afar, and some air around. */
  const wide = ({ x, y, w, h }: Box): Box => ({ x: x - NEAR / 2, y: y - LINE + 6, w: w + NEAR, h: h + LINE });
  const isFree = (box: Box) => { for (const square of over(box)) if (squares.get(square)?.some((one) => meets(one, box))) return false; return true; };
  const add = (box: Box) => { all.push(box); const area = wide(box); for (const square of over(area)) squares.set(square, [...(squares.get(square) ?? []), area]); };
  boxes.forEach(add);
  const bottom = () => (all.length ? Math.max(...all.map(({ y, h }) => y + h)) : 0);
  return {
    add, bottom, left: () => (all.length ? Math.min(...all.map(({ x }) => x)) : 0),
    room([x, y]: Spot, size: Size): Spot {
      const step = AROUND.find(([dx, dy]) => isFree(wide({ ...size, x: x + dx, y: y + dy })));
      return step ? [x + step[0], y + step[1]] : [x, bottom() + BELOW];
    },
  };
}
