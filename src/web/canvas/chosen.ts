/** What the canvas shows and what of it is chosen, for keys, menus and pictures that a person brings. */
import { isShown } from '../../core/board.ts';
import { tilesOf, type Tile } from '../../core/places.ts';
import { coming, pictureOf } from '../../core/request.ts';
import type { AppState, Id } from '../../shared/types.ts';

type Now = Pick<AppState, 'open' | 'view'>;

/** Everything on the canvas but what is hidden, in the order of the list. */
export const shown = ({ open, view }: Now): Tile[] =>
  (open ? tilesOf(open) : []).filter(({ variant }) => isShown(variant, view.rejected));

/** The chosen pictures that are there, in the order they were chosen. One that is still to come is none of them: it can be moved or given up, and once it has failed its words can be had back. */
export function chosenPictures({ open, view }: Now): Id[] {
  const there = new Set(open?.items.flatMap(({ variants }) => variants.map(({ id }) => id)));
  return view.chosen.filter((id) => there.has(id));
}

/** Those of them that have words a person may want back: every picture, and what could not be drawn. */
export function withWords({ open, view }: Now): Id[] {
  const lost = open ? coming(open).filter(({ failed }) => failed).map(({ id }) => id) : [];
  return view.chosen.filter((id) => lost.includes(id) || (open && pictureOf(open, id)));
}
