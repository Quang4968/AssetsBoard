/** What the canvas shows and what of it is chosen, for keys, menus and pictures that a person brings. */
import { isShown } from '../../core/board.ts';
import { tilesOf, type Tile } from '../../core/places.ts';
import type { AppState, Id } from '../../shared/types.ts';

type Now = Pick<AppState, 'open' | 'view'>;

/** Everything on the canvas but what is hidden, in the order of the list. */
export const shown = ({ open, view }: Now): Tile[] =>
  (open ? tilesOf(open) : []).filter(({ variant }) => isShown(variant, view.rejected));

/** The chosen pictures that are there, in the order they were chosen. One that is still to come can be moved or given up, nothing else. */
export function chosenPictures({ open, view }: Now): Id[] {
  const there = new Set(open?.items.flatMap(({ variants }) => variants.map(({ id }) => id)));
  return view.chosen.filter((id) => there.has(id));
}
