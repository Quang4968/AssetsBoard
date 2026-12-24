/** Where pictures are drawn while they are not where they lie: in the hand that carries them, or on their way to another place. */
import type { Tile } from '../../core/places.ts';
import type { Id, Spot } from '../../shared/types.ts';
import { eased, isCalm } from './surface.ts';

/** ms */
const GLIDE = 300;
/** Px a picture may jump: arrow keys, and the hand that lets go. */
const NUDGE = 10;

export interface Moves {
  /** Where a picture is drawn now. */
  spotOf(tile: Tile): Spot;
  carry(places: Record<Id, Spot> | null): void;
  /** The store has other places. `from`: where each picture that moved was drawn until now, `list`: all as they are now. */
  send(from: Map<Id, Spot>, list: Tile[]): void;
  /** A picture that glides goes on doing so when something else changes. */
  isGliding(id: Id): boolean;
  /** Time went by. Returns the pictures to draw again. */
  step(now: number): Id[];
  /** More steps are to come. */
  isBusy(): boolean;
  clear(): void;
}

export function createMoves(): Moves {
  let carried: Record<Id, Spot> | null = null;
  let glide: { from: Map<Id, Spot>; began: number; part: number } | null = null;
  /** Drawn elsewhere the last time, or let go since then. */
  let lifted: Id[] = [];

  const onTheWay = ({ id, x, y }: Tile): Spot | null => {
    const from = glide?.from.get(id);
    return from ? [from[0] + (x - from[0]) * glide!.part, from[1] + (y - from[1]) * glide!.part] : null;
  };
  return {
    spotOf: (tile) => carried?.[tile.id] ?? onTheWay(tile) ?? [tile.x, tile.y],
    carry(places) { lifted.push(...Object.keys(carried ?? {})); carried = places; },
    send(from, list) {
      const held = new Set([...Object.keys(carried ?? {}), ...lifted]);
      for (const id of from.keys()) if (held.has(id) && !glide?.from.has(id)) from.delete(id);
      const isSeen = list.some(({ id, x, y }) => { const was = from.get(id); return was && Math.max(Math.abs(was[0] - x), Math.abs(was[1] - y)) > NUDGE; });
      lifted.push(...glide?.from.keys() ?? []);
      glide = isSeen && !isCalm() && !document.hidden ? { from, began: performance.now(), part: 0 } : null;
    },
    isGliding: (id) => glide?.from.has(id) ?? false,
    step(now) {
      if (glide) glide.part = eased(Math.min(1, Math.max(0, now - glide.began) / GLIDE));
      if (glide?.part === 1) { lifted.push(...glide.from.keys()); glide = null; }
      const moving = [...Object.keys(carried ?? {}), ...glide?.from.keys() ?? []];
      const all = new Set([...lifted, ...moving]);
      lifted = [];
      return [...all];
    },
    isBusy: () => glide !== null,
    clear() { [carried, glide, lifted] = [null, null, []]; },
  };
}
