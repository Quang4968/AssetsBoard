/** What becomes of a press that goes on as a drag: pictures are carried, or a rectangle chooses them. */
import { meets, type Box } from '../../core/box.ts';
import type { Tile } from '../../core/places.ts';
import type { BoardFull, Id, Spot, Store } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import type { Surface, Tiles } from './parts.ts';
import { snap } from './snap.ts';

/** A point of the window, as every event of a pointer has it. */
export type Point = Pick<PointerEvent, 'clientX' | 'clientY'>;

export interface Drag {
  /** The pointer is elsewhere now, or the canvas under it. `free`: nothing sticks. False when what was dragged is gone. */
  follow(at: Point, free: boolean): boolean;
  /** `keep`: the person let go of it. Otherwise all is as it was before. */
  end(keep: boolean): void;
}

/** So close, in px of the page, a picture comes in line with another. */
const REACH = 6;

/** Carries the chosen pictures. `held`: the one under the pointer. `from`: the point of the canvas where it was taken. */
export function carryPictures(store: Store, surface: Surface, tiles: Tiles, held: Id, from: Spot): Drag {
  const guides = createGuides(surface);
  const { left, top, right, bottom } = surface.el.getBoundingClientRect();
  let known: BoardFull | null = store.get().open;
  let list: Tile[] = tiles.list();
  const chosen = new Set([...store.get().view.chosen, held]);
  const began = new Map(list.filter(({ id }) => chosen.has(id)).map(({ id, x, y }): [Id, Spot] => [id, [x, y]]));
  const start = began.get(held);
  let places: Record<Id, Spot> = {};

  /** What a person can see of the canvas. */
  const view = (): Box => {
    const [[x, y], [x2, y2]] = [surface.spotAt({ clientX: left, clientY: top }), surface.spotAt({ clientX: right, clientY: bottom })];
    return { x, y, w: x2 - x, h: y2 - y };
  };

  return {
    follow(at, free) {
      const { open } = store.get();
      // A picture may arrive meanwhile, and its frame gets another size.
      if (open !== known) { known = open; list = tiles.list(); }
      const tile = list.find(({ id }) => id === held);
      if (!tile || !start) return false;
      const [x, y] = surface.spotAt(at);
      const seen = view();
      const others = free ? [] : list.filter((one) => !chosen.has(one.id) && meets(one, seen));
      const box = { x: start[0] + x - from[0], y: start[1] + y - from[1], w: tile.w, h: tile.h };
      const { spot, guides: lines } = snap(box, others, REACH / surface.at().scale);
      const [dx, dy] = [spot[0] - start[0], spot[1] - start[1]];
      places = Object.fromEntries([...began].map(([id, [ownX, ownY]]): [Id, Spot] => [id, [ownX + dx, ownY + dy]]));
      tiles.carry(places);
      guides.show(lines);
      return true;
    },
    end(keep) {
      guides.show([]);
      if (keep) store.place(places);
      tiles.carry(null);
    },
  };
}

/** Lines on the canvas, one px of the page wide at every zoom. */
function createGuides({ world, at }: Surface): { show(lines: Box[]): void } {
  const all = [h('div', { class: 'guide' }), h('div', { class: 'guide' })];
  return {
    show(lines) {
      const { x, y, scale } = at();
      const ratio = devicePixelRatio || 1;
      const whole = (value: number) => Math.round(value * ratio) / ratio;
      // The canvas is drawn from a whole pixel of the screen on, and only on one a thin line is sharp.
      const sharp = (spot: number, origin: number) => (whole(whole(origin) + spot * scale) - whole(origin)) / scale;
      for (const [n, el] of all.entries()) {
        const line = lines[n];
        if (!line) { el.remove(); continue; }
        el.style.transform = `translate(${sharp(line.x, x)}px, ${sharp(line.y, y)}px) scale(${line.w || 1 / scale}, ${line.h || 1 / scale})`;
        if (el.parentNode !== world) world.append(el);
      }
    },
  };
}

/** Spans a rectangle from a point of the canvas to the pointer. What it touches is chosen, together with `kept`. `before`: what was chosen when it began. */
export function spanArea(surface: Surface, tiles: Tiles, from: Spot, { before, kept }: { before: Id[]; kept: Id[] }, choose: (pictures: Id[]) => void): Drag {
  const el = h('div', { class: 'marquee' });
  surface.el.append(el);
  return {
    follow(at) {
      const [x, y] = surface.spotAt(at);
      const box = { x: Math.min(x, from[0]), y: Math.min(y, from[1]), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) };
      const { x: left, y: top, scale } = surface.at();
      const [width, height] = [box.w * scale, box.h * scale];
      Object.assign(el.style, { left: `${left + box.x * scale}px`, top: `${top + box.y * scale}px`, width: `${width}px`, height: `${height}px` });
      // Pictures may come or go elsewhere meanwhile: what counts is where they are seen.
      choose([...new Set([...kept, ...tiles.list().filter((tile) => meets(tile, box)).map(({ id }) => id)])]);
      return true;
    },
    end(keep) {
      el.remove();
      if (!keep) choose(before);
    },
  };
}
