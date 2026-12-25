/** Moves an item to another place in the list: its row is dragged there, or goes one place up or down at a time. */
import type { Id } from '../../shared/types.ts';
import { nameOf } from '../app/choose.ts';
import { h, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';

/** Px a press may wander before it is a drag. */
const SLACK = 4;
/** So near its end, in px, the list scrolls under a row that is carried, by so many px in one frame at most. */
const EDGE = 32;
const FASTEST = 14;

interface Drag {
  id: Id;
  row: HTMLElement;
  pointer: number;
  from: { x: number; y: number };
  x: number;
  y: number;
  moving: boolean;
  /** It went far enough, and nothing can be moved now. */
  refused: boolean;
}

export interface OrderParts {
  /** Scrolls, and holds the list. */
  scroll: HTMLElement;
  list: HTMLElement;
  /** Why nothing can be moved now, null when it can. Then every row is on screen, all of them equally high. */
  obstacle(): string | null;
}
export interface Order {
  /** One place up (-1) or down (1). */
  step(id: Id, by: 1 | -1): void;
  /** The click that comes now ends a drag and means nothing else. */
  isOver(): boolean;
}

export function itemOrder({ store, root }: Desk, { scroll, list, obstacle }: OrderParts): Order {
  const line = h('div', { class: 'item-line', hidden: true });
  const label = h('div', { class: 'item-carried cut', hidden: true });
  scroll.append(line);
  root.append(label);
  let drag: Drag | null = null;
  let over = false;

  const placeOf = (id: Id) => store.get().open?.items.findIndex((item) => item.id === id) ?? -1;
  const move = (id: Id, to: number) => {
    const from = placeOf(id);
    if (from >= 0 && to !== from && to >= 0 && to < list.childElementCount) store.moveItem(id, to);
  };

  /** The row before which the item would go; the number of rows means to the end. */
  const gap = ({ y }: Drag, height: number) =>
    Math.max(0, Math.min(list.childElementCount, Math.round((y - list.getBoundingClientRect().top) / height)));
  const heightOf = () => (list.firstElementChild as HTMLElement | null)?.offsetHeight ?? 1;

  const follow = () => {
    if (!drag?.moving) return;
    const { x, y, id } = drag;
    const { top, bottom } = scroll.getBoundingClientRect();
    const beyond = Math.min(0, y - top - EDGE) + Math.max(0, y - bottom + EDGE);
    if (beyond) scroll.scrollTop += Math.sign(beyond) * Math.min(FASTEST, Math.ceil(Math.abs(beyond) / 3));
    const height = heightOf();
    const [from, to] = [placeOf(id), gap(drag, height)];
    line.hidden = to === from || to === from + 1;
    line.style.top = `${list.offsetTop + to * height}px`;
    label.style.transform = `translate(${Math.round(x) + 14}px, ${Math.round(y) - 12}px)`;
    requestAnimationFrame(follow);
  };

  const begin = (it: Drag) => {
    it.moving = over = true;
    // From here on nothing under the pointer reacts to it.
    scroll.setPointerCapture(it.pointer);
    scroll.classList.add('carrying');
    it.row.classList.add('carried');
    const item = store.get().open?.items[placeOf(it.id)];
    setText(label, item ? nameOf(item) : '');
    label.hidden = false;
    follow();
  };

  const end = (keep: boolean) => {
    const it = drag;
    drag = null;
    if (it?.refused) setTimeout(() => { over = false; });
    if (!it?.moving) return;
    it.row.classList.remove('carried');
    scroll.classList.remove('carrying');
    line.hidden = label.hidden = true;
    setTimeout(() => { over = false; });
    if (!keep || obstacle()) return;
    const to = gap(it, heightOf());
    move(it.id, to > placeOf(it.id) ? to - 1 : to);
  };

  scroll.addEventListener('pointerdown', (event) => {
    if (event.button || drag || !(event.target instanceof Element) || event.target.closest('.item-pencil')) return;
    const row = event.target.closest<HTMLElement>('.item-row');
    // A finger on a row scrolls the list, only the grip is for it.
    if (!row || (event.pointerType === 'touch' && !event.target.closest('.item-grip'))) return;
    const { clientX: x, clientY: y, pointerId: pointer } = event;
    drag = { id: row.dataset.id!, row, pointer, from: { x, y }, x, y, moving: false, refused: false };
  });
  window.addEventListener('pointermove', ({ pointerId, clientX: x, clientY: y }) => {
    if (drag?.pointer !== pointerId) return;
    Object.assign(drag, { x, y });
    if (drag.moving || drag.refused || Math.hypot(x - drag.from.x, y - drag.from.y) < SLACK) return;
    const why = obstacle();
    if (!why) { begin(drag); return; }
    drag.refused = over = true;
    store.notify('info', why);
  });
  window.addEventListener('pointerup', ({ pointerId }) => { if (drag?.pointer === pointerId) end(true); });
  window.addEventListener('pointercancel', ({ pointerId }) => { if (drag?.pointer === pointerId) end(false); });
  window.addEventListener('blur', () => end(false));
  // Ahead of everything else that listens for Escape.
  window.addEventListener('keydown', (event) => {
    if (!drag?.moving || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    end(false);
  }, { capture: true });

  return {
    isOver: () => over,
    step(id, by) {
      const why = obstacle();
      if (why) store.notify('info', why); else move(id, placeOf(id) + by);
    },
  };
}
