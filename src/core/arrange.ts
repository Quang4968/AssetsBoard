/** Ways to put pictures in order on the canvas. Works on frames only: who moves them is somebody else's matter. */
import type { Id, Spot } from '../shared/types.ts';
import type { Box, Size } from './box.ts';

/** A frame on the canvas. `group`: its item, counted from the top of the list. `from`: the picture it is a new version of. */
export interface Frame extends Box { id: Id; group: number; version: number; from: Id | null }

/** item: a line of versions per item. origin: new versions to the right of what they come from. tidy: straightened where they lie. */
export type Arrangement = 'item' | 'origin' | 'tidy' | 'grid' | 'row' | 'column';

/** Between two frames side by side: strangers, versions, and where an arrow runs between them. */
export const GAP = 26;
const CLOSE = 12;
const ARROW = 58;
/** Room for the name above a frame. */
export const NAME = 22;
/** Between two items on one line, and between two lines: names keep their size on the screen, so from afar they take three times the room. */
const APART = 44;
export const LINE = 3 * NAME;
/** Least width of a whole board that is put in order. */
export const WIDE = 1420;

const widest = (list: Size[]) => Math.max(0, ...list.map(({ w }) => w));
const tallest = (list: Size[]) => Math.max(0, ...list.map(({ h }) => h));

/** So wide that the whole becomes about as much wider than high as a screen. */
export function wideFor(list: Size[]): number {
  return Math.max(WIDE, Math.sqrt(list.reduce((sum, { w, h }) => sum + (w + APART) * (h + LINE), 0) * 1.7));
}

/** Groups one after the other, on lines not wider than `wide`. The frames of a group stay together. */
export function flow<T extends Size & { id: Id; from: Id | null }>(groups: T[][], [left, top]: Spot, wide: number): Map<Id, Spot> {
  const places = new Map<Id, Spot>();
  let [x, y, tall] = [left, top, 0];
  for (const group of groups) {
    const lines = linesOf(group, wide);
    const width = Math.max(...lines.map((line) => line.width));
    const height = lines.reduce((sum, line) => sum + line.height + LINE, -LINE);
    if (x > left && x + width > left + wide) { x = left; y += tall + LINE; tall = 0; }
    let down = y;
    for (const line of lines) {
      for (const [one, across] of line.frames) places.set(one.id, [x + across, down]);
      down += line.height + LINE;
    }
    tall = Math.max(tall, height);
    x += width + APART;
  }
  return places;
}

/** The frames of one group side by side, on as many lines as they need. */
function linesOf<T extends Size & { from: Id | null }>(group: T[], wide: number) {
  const lines: { frames: [T, number][]; width: number; height: number }[] = [];
  for (const one of group) {
    const line = lines.at(-1);
    const across = line ? line.width + (one.from ? ARROW : CLOSE) : 0;
    if (!line || across + one.w > wide) { lines.push({ frames: [[one, 0]], width: one.w, height: one.h }); continue; }
    line.frames.push([one, across]);
    line.width = across + one.w;
    line.height = Math.max(line.height, one.h);
  }
  return lines;
}

/** Where each of these frames goes. `whole`: they are all there is, so they begin at the corner of the canvas and may take its whole width. */
export function arrange(kind: Arrangement, frames: Frame[], whole: boolean): Map<Id, Spot> {
  if (!frames.length) return new Map();
  const list = frames.toSorted((a, b) => a.group - b.group || a.version - b.version);
  const corner: Spot = [Math.min(...frames.map(({ x }) => x)), Math.min(...frames.map(({ y }) => y))];
  const start: Spot = whole ? [0, 0] : corner;
  switch (kind) {
    case 'item': return flow([...Map.groupBy(list, ({ group }) => group).values()], start, whole ? wideFor(list) : Infinity);
    case 'origin': return trees(list, start, whole);
    // They stay where they lie, also when they are all there is.
    case 'tidy': return tidy(list, corner);
    case 'grid': {
      const columns = whole ? Math.max(7, Math.round(Math.sqrt(list.length * 1.7))) : Math.ceil(Math.sqrt(list.length));
      const [across, down] = [widest(list) + GAP, tallest(list) + LINE];
      return new Map(list.map((one, n) => [one.id, [start[0] + (n % columns) * across, start[1] + Math.floor(n / columns) * down]]));
    }
    case 'row': return line(list, start, ({ w }) => [w + GAP, 0]);
    case 'column': return line(list, start, ({ h }) => [0, h + LINE]);
  }
}

function line(list: Frame[], [left, top]: Spot, step: (one: Frame) => Spot): Map<Id, Spot> {
  let [x, y] = [left, top];
  return new Map(list.map((one): [Id, Spot] => { const at: Spot = [x, y]; const [dx, dy] = step(one); x += dx; y += dy; return [one.id, at]; }));
}

/** Every picture that comes from none of the others is a root, and what was drawn from it stands to its right. Roots stand in columns. */
function trees(list: Frame[], [left, top]: Spot, whole: boolean): Map<Id, Spot> {
  const ids = new Set(list.map(({ id }) => id));
  const children = Map.groupBy(list, ({ id, from }) => (from !== null && from !== id && ids.has(from) ? from : null));
  const places = new Map<Id, Spot>();
  /** Returns how far down and to the right the tree goes. */
  const grow = (one: Frame, x: number, y: number): Spot => {
    places.set(one.id, [x, y]);
    let [bottom, right, next] = [y + one.h, x + one.w, y];
    for (const child of children.get(one.id) ?? []) {
      if (places.has(child.id)) continue;
      const [low, far] = grow(child, x + one.w + ARROW + GAP, next);
      next = low + APART;
      bottom = Math.max(bottom, low);
      right = Math.max(right, far);
    }
    return [bottom, right];
  };
  const high = whole ? wideFor(list) / 1.8 : Infinity;
  let [x, y, far] = [left, top, left];
  // Two pictures that Git made come from each other have no root: whatever is left over is one.
  for (const one of [...(children.get(null) ?? []), ...list]) {
    if (places.has(one.id)) continue;
    if (y > top && y - top > high) { x = far + 2 * APART; y = top; }
    const [bottom, right] = grow(one, x, y);
    y = bottom + LINE;
    far = Math.max(far, right);
  }
  return places;
}

/** Frames that stand about at one height make a line, in the order they have from left to right. Done twice it changes nothing. */
function tidy(list: Frame[], [left, top]: Spot): Map<Id, Spot> {
  const lines: Frame[][] = [];
  const spans = (one: Frame, other: Frame) => other.y + other.h / 2 > one.y && other.y + other.h / 2 < one.y + one.h;
  for (const one of list.toSorted((a, b) => a.y - b.y)) {
    // Either of two may be the flat one.
    const line = lines.find(([first]) => spans(first!, one) || spans(one, first!));
    if (line) line.push(one); else lines.push([one]);
  }
  const places = new Map<Id, Spot>();
  let y = top;
  for (const frames of lines) {
    let x = left;
    for (const one of frames.toSorted((a, b) => a.x - b.x)) {
      if (x > left && one.from) x += ARROW - GAP;
      places.set(one.id, [x, y]);
      x += one.w + GAP;
    }
    y += tallest(frames) + LINE;
  }
  return places;
}
