/** The space the bars, the cards and the box leave free for the canvas, how far down a card may reach, and how many cards there is room for. */
import type { AppState, ViewState } from '../../shared/types.ts';
import type { Desk, Room } from '../app/desk.ts';
import { recall, remember } from '../app/prefs.ts';

/** Between a card and what is shown beside it. */
const GAP = 12;
/** Below a card that reaches down to the end of the page. */
const END = 20;
/** A card needs so much to show a row or two of its own, and begins so far below what is above it. */
const [LEAST, BELOW] = [240, 10];

/** `bottom`: the box, and what can stand in its place. One of them shows at a time. */
export interface Parts { top: HTMLElement; strips: HTMLElement; left: HTMLElement; right: HTMLElement; bottom: HTMLElement[] }
export interface Rooms { update(state: Pick<AppState, 'view'>): void }

/** Only when it is another length: for each the page is laid out again. */
function put(el: HTMLElement, name: string, size: number): void {
  const value = `${Math.round(size)}px`;
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

export function createRooms(desk: Desk, layer: HTMLElement, { top, strips, left, right, bottom }: Parts): Rooms {
  const { root, store, room } = desk;
  let last: Room = room();
  layer.dataset.room = last;
  let before: Pick<ViewState, 'left' | 'right'> = { left: null, right: null };
  // The card that stood on the left when the page was left, where there is room for it beside the canvas.
  const was = recall('left');
  if (last === 'wide' && (was === 'items' || was === 'boards')) store.setView({ left: was });
  /** The open box lies over a card. */
  let isLow = false;

  /**
   * On the root: --inset-top, --inset-right, --inset-bottom and --inset-left, the edges of the free space as the canvas reads them.
   * On the panels: --bars and --cards, where notices and cards begin, --left-end and --right-end, what stays free below a card, and
   * --aside, how far the box stands from the middle.
   */
  const measure = () => {
    const page = root.getBoundingClientRect();
    if (!page.width) return; // The tab is hidden: keep what was there.
    const shown = (el: HTMLElement) => (el.offsetHeight ? el.getBoundingClientRect() : null);
    const under = (el: HTMLElement) => (shown(el)?.bottom ?? page.top) - page.top;
    // On a small window a card lies over the canvas, and nobody looks at what is under it.
    const isSmall = room() === 'small';
    const bars = under(top);
    put(layer, '--bars', bars);
    const [west, east] = isSmall ? [null, null] : [shown(left), shown(right)];
    const [fromLeft, fromRight] = [(west ? west.right - page.left : 0) + GAP, (east ? page.right - east.left : 0) + GAP];
    put(root, '--inset-left', fromLeft);
    put(root, '--inset-right', fromRight);
    // The strips stand between the cards, or as wide as the window: a small one has the cards below them.
    const all = Math.max(bars, under(strips));
    put(root, '--inset-top', all + GAP);
    const box = bottom.map(shown).find(Boolean);
    const taken = box ? page.bottom - box.top : 0;
    put(root, '--inset-bottom', taken + GAP);
    // In the middle of the page, or as far aside as it takes to stand clear of a card, where there is room for both.
    const wide = box?.width ?? 0;
    const [middle, rest] = [(page.width - wide) / 2, page.width - fromRight - wide];
    const at = rest >= fromLeft ? Math.max(fromLeft, Math.min(middle, rest)) : middle;
    put(layer, '--aside', at - middle);
    // In a low window a card lies over the strips as well: its button must stay above the box.
    const above = isSmall && page.height - all - BELOW - taken - GAP >= LEAST ? all : bars;
    put(layer, '--cards', above);
    isLow = false;
    // Otherwise it lies over the lower end of a card, where its button is.
    for (const [name, column] of [['--left-end', left], ['--right-end', right]] as const) {
      const { left: from, right: to } = column.getBoundingClientRect();
      const end = box && at < to - page.left && at + wide > from - page.left ? taken + GAP : END;
      put(layer, name, end);
      isLow ||= shown(column) !== null && desk.prompt.isOpen() && page.height - above - BELOW - end < LEAST;
    }
  };

  const look = () => {
    const now = room();
    if (now !== last) {
      last = now;
      layer.dataset.room = now;
      one(store.get().view);
      // Everybody draws again for the other room.
      store.setView({});
    }
    measure();
    if (isLow) store.setView({ left: null, right: null });
  };

  /** Without room for both the card that was there first makes way. A card and the open box do the same in a low window. */
  const one = (view: ViewState) => {
    if (room() === 'wide' || !view.left || !view.right) return;
    store.setView(before.left && !before.right ? { left: null } : { right: null });
  };

  // Not the cards themselves: they are as wide as ever, and how tall they are is decided here.
  const watcher = new ResizeObserver(look);
  for (const el of [root, top, strips, ...bottom]) watcher.observe(el);
  measure();
  return {
    update({ view }) {
      if (view.left === before.left && view.right === before.right) return;
      if (view.left !== before.left) remember('left', String(view.left));
      one(view);
      before = { left: view.left, right: view.right };
      measure();
      if (isLow) desk.prompt.fold();
    },
  };
}
