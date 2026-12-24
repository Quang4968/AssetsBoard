/** The arrows from a picture to its new versions. All of one colour are one shape: a board may have hundreds, and every step of a zoom draws them anew. */
import { around, meets, type Box } from '../../core/box.ts';
import type { Tile } from '../../core/places.ts';
import type { Id, Spot } from '../../shared/types.ts';

/** `isLit`: one of its ends is chosen. `under`: other versions stand between the two, and so far down they reach. */
export interface Link { from: Box; to: Box; isLit: boolean; under: number | null }
export interface Arrows {
  el: SVGSVGElement;
  /** `inv`: 1 / zoom. `names`: names stand above the frames, so an arrow from above stops over them. */
  draw(links: Link[], inv: number, names: boolean): void;
}

/** From each picture to its new versions, where one shows near this part of the canvas. An arrow whose end is hidden is none. */
export function linksOf(list: Tile[], boxOf: (id: Id) => Box | null, chosen: Set<Id>, near: Box): Link[] {
  const items = Map.groupBy(list, ({ row }) => row);
  return list.flatMap(({ id, row, from: sources }) => sources.flatMap((source): Link[] => {
    const [from, to] = [boxOf(source), boxOf(id)];
    if (!from || !to || !meets(around([from, to])!, near)) return [];
    const others = items.get(row)!.flatMap((one) => (one.id === id || one.id === source ? [] : boxOf(one.id) ?? []));
    return [{ from, to, isLit: chosen.has(source) || chosen.has(id), under: lowestBetween(from, to, others) }];
  }));
}

/** Where what stands on the straight way from one frame to another beside it ends below. Null when the way is free. */
function lowestBetween(a: Box, b: Box, others: Box[]): number | null {
  const [high, low] = [a, b].map(({ y, h }) => y + h / 2).sort((one, two) => one - two) as [number, number];
  const way = { x: a.x + a.w, y: high, w: b.x - a.x - a.w, h: Math.max(1, low - high) };
  const there = way.w > 0 ? others.filter((one) => meets(one, way)) : [];
  return there.length ? Math.max(...there.map(({ y, h }) => y + h)) : null;
}

/** A new version is beside its source when it begins so many px behind it, else below or above. */
const BELOW = 14;
/** The ends keep their size on the screen, but between the small frames of a far view they stay in proportion. */
const MOST = 1.35;
/** An arrow around others goes so far below them. */
const DEEP = 20;

/**
 * Curve, dot and tip as path data. Into the left side of a frame that lies beside, else onto the top of one below, or from under one above.
 * Where other versions stand in between it would look as if it came from the last of them: on one line it goes around them from below to
 * below, to another line it takes the room between the two.
 */
export function shapeOf({ from: a, to: b, under = null }: Pick<Link, 'from' | 'to'> & Partial<Link>, inv: number, names: boolean): { line: string; ends: string } {
  const u = Math.min(inv, MOST);
  const [endA, endB, midA, midB] = [a.y + a.h, b.y + b.h, a.x + a.w / 2, b.x + b.w / 2];
  if (under !== null && a.y < endB && b.y < endA) {
    const deep = Math.max(under, endA, endB) + DEEP * u;
    return drawn([midA, endA + 4 * u], [midA, deep, midB, deep], [midB, endB + 7 * u], 'up', u);
  }
  if (under === null && b.x >= a.x + a.w + BELOW) {
    const [x1, x2, y1, y2] = [a.x + a.w + 5 * u, b.x - 7 * u, a.y + a.h / 2, b.y + b.h / 2];
    const bend = Math.max(Math.min(36, Math.max(0, x2 - x1)), (x2 - x1) / 2);
    return drawn([x1, y1], [x1 + bend, y1, x2 - bend, y2], [x2, y2], 'right', u);
  }
  const name = names ? 24 * Math.min(inv, 1.6) : 7 * u;
  const way = endB < a.y ? -1 : 1;
  const [y1, y2] = way > 0 ? [endA + 4 * u, b.y - name] : [a.y - name, endB + 7 * u];
  const bend = Math.max(30, ((y2 - y1) * way) / 2) * way;
  return drawn([midA, y1], [midA, y1 + bend, midB, y2 - bend], [midB, y2], way > 0 ? 'down' : 'up', u);
}

function drawn([x1, y1]: Spot, curve: number[], [x2, y2]: Spot, points: 'right' | 'down' | 'up', u: number): { line: string; ends: string } {
  const r = 2.6 * u;
  const dot = `M${say(x1 - r, y1)}a${say(r, r)} 0 1 0 ${say(2 * r, 0)}a${say(r, r)} 0 1 0 ${say(-2 * r, 0)}z`;
  const way = points === 'up' ? -1 : 1;
  const tip = points === 'right' ? `M${say(x2 - 6 * u, y2 - 4 * u)}l${say(0, 8 * u, 7 * u, -4 * u)}z`
    : `M${say(x2 - 4 * u, y2 - 6 * u * way)}l${say(8 * u, 0, -4 * u, 7 * u * way)}z`;
  return { line: `M${say(x1, y1)}C${say(...curve, x2, y2)}`, ends: dot + tip };
}

/** Hundredths of a px are enough, also when the canvas is shown at 800%. */
const say = (...numbers: number[]): string => numbers.map((one) => Math.round(one * 100) / 100).join(' ');

export function createArrows(): Arrows {
  const make = <K extends keyof SVGElementTagNameMap>(tag: K, look: string) => {
    const one = document.createElementNS('http://www.w3.org/2000/svg', tag);
    one.setAttribute('class', look);
    return one;
  };
  const el = make('svg', 'arrows');
  el.setAttribute('aria-hidden', 'true');
  const [plain, lit] = ['', ' lit'].map((look) => ({ line: make('path', `arrow${look}`), ends: make('path', `arrow-ends${look}`), said: '' }));
  el.append(plain!.line, plain!.ends, lit!.line, lit!.ends);
  return {
    el,
    draw(links, inv, names) {
      for (const [shape, isLit] of [[plain!, false], [lit!, true]] as const) {
        const shapes = links.filter((link) => link.isLit === isLit).map((link) => shapeOf(link, inv, names));
        const [line, ends] = [shapes.map((one) => one.line).join(''), shapes.map((one) => one.ends).join('')];
        // While pictures are carried only their own arrows change.
        if (shape.said === line + ends) continue;
        shape.said = line + ends;
        shape.line.setAttribute('d', line);
        shape.ends.setAttribute('d', ends);
      }
    },
  };
}
