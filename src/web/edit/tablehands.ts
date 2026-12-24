/** What hands do on the table: they work with the tool, move the picture and make it larger. With a mouse, a pen, a trackpad or fingers. */
import { isMac } from '../app/shortcuts.ts';
import type { Point } from './look.ts';
import type { Hold, Tool } from './studio.ts';
import { wheelZoom } from './tableview.ts';
import type { Work } from './work.ts';

/** A second finger that comes within so many ms after the first one wants to move the picture with it. */
const TOGETHER = 200;

/** A point of the window. */
export interface Where { clientX: number; clientY: number }
interface Parts {
  el: HTMLElement;
  work: Work;
  /** The tool in hand. Null while nothing can be done with it. */
  tool(): Tool | null;
  pointAt(at: Where): Point;
  /** The picture goes along by so many px of the screen. */
  move(dx: number, dy: number): void;
  /** It gets so many times as large, around this point. */
  zoom(by: number, around: Where): void;
  /** The pointer is elsewhere, or a hand took hold or let go. */
  moved(): void;
}
export interface Hands {
  /** Where the pointer is over the table. Null: elsewhere. */
  pointer(): Where | null;
  isHeld(): boolean;
  /** Gives up what a hand holds. True when there was something. */
  letGo(): boolean;
  /** Ends it as if the hand had let go: it counts. */
  finish(): void;
  /** While it is on, a press moves the picture instead of working on it. */
  pan(on: boolean): void;
  /** How the pointer looks while the picture is moved. Null: as the tool wants it. */
  cursor(): 'grab' | 'grabbing' | null;
}

export function listenToHands({ el, work, tool, pointAt, move, zoom, moved }: Parts): Hands {
  let hold: { pointer: number; hand: Hold; slides: boolean; isFinger: boolean; last: PointerEvent } | null = null;
  let isPanning = false;
  let pointer: Where | null = null;
  /** Fingers that lie on the table, two at most. */
  const fingers = new Map<number, Where>();
  /** When the first of them came, and the look then: some tools do their work with the press alone. */
  let touched = { at: 0, before: work.now() };

  /** On the picture or the ground beside it, not on something that lies over them. */
  const isOn = ({ target }: Event) => target === el || (target instanceof Element && target.closest('.edit-sheet') !== null);
  const place = ({ clientX, clientY }: Where): Where => ({ clientX, clientY });
  const letGo = () => { const was = hold; hold = null; was?.hand.cancel(); if (was) moved(); return was !== null; };

  const finish = () => { const was = hold; hold = null; was?.hand.up(was.last); if (was) moved(); };

  /** Takes hold of the picture as it lies there. */
  const slide = (from: Where): Hold => {
    let last = place(from);
    return { move(_, event) { move(event.clientX - last.clientX, event.clientY - last.clientY); last = place(event); }, up() {}, cancel() {} };
  };

  /** One of two fingers moved: the picture follows both. */
  const spread = (was: Where, now: Where, other: Where) => {
    const wide = (one: Where) => Math.max(1, Math.hypot(one.clientX - other.clientX, one.clientY - other.clientY));
    move((now.clientX - was.clientX) / 2, (now.clientY - was.clientY) / 2);
    zoom(wide(now) / wide(was), { clientX: (now.clientX + other.clientX) / 2, clientY: (now.clientY + other.clientY) / 2 });
  };

  /** Whether this finger may begin something of its own. A second one moves the picture together with the first, or does nothing. */
  const begins = ({ pointerId, timeStamp, clientX, clientY }: PointerEvent): boolean => {
    const isSoon = timeStamp - touched.at <= TOGETHER;
    if ((hold && !(hold.isFinger && isSoon)) || fingers.size > 1) return false;
    fingers.set(pointerId, { clientX, clientY });
    if (fingers.size === 1) { touched = { at: timeStamp, before: work.now() }; return true; }
    letGo();
    if (isSoon && work.now() !== touched.before) work.undo();
    return false;
  };

  el.addEventListener('pointerdown', (event) => {
    if (!isOn(event)) return;
    // The keyboard comes to the table: letters choose tools again after somebody was in a field.
    el.focus({ preventScroll: true });
    const isFinger = event.pointerType === 'touch';
    if ((isFinger && !begins(event)) || hold) return;
    // With Ctrl a Mac means the right button.
    const isMain = event.button === 0 && !(isMac && event.ctrlKey);
    const slides = event.button === 1 || (isMain && isPanning);
    pointer = place(event);
    const hand = slides ? slide(event) : isMain ? tool()?.press(pointAt(event), event) ?? null : null;
    if (hand) {
      hold = { pointer: event.pointerId, hand, slides, isFinger, last: event };
      el.setPointerCapture(event.pointerId);
    }
    moved();
  });
  // The keyboard is where it belongs by now. This also stops the scroll mark of the middle button on Windows.
  el.addEventListener('mousedown', (event) => { if (isOn(event)) event.preventDefault(); });

  const end = (event: PointerEvent) => {
    fingers.delete(event.pointerId);
    if (event.pointerType === 'touch') pointer = null;
    if (hold?.pointer === event.pointerId) {
      const { hand } = hold;
      hold = null;
      if (event.type === 'pointercancel') hand.cancel(); else hand.up(event);
    }
    moved();
  };
  el.addEventListener('pointermove', (event) => {
    const was = fingers.get(event.pointerId);
    const other = was && [...fingers].find(([id]) => id !== event.pointerId)?.[1];
    if (was) fingers.set(event.pointerId, place(event));
    if (other) { spread(was, event, other); return; }
    if (hold) {
      if (hold.pointer !== event.pointerId) return;
      pointer = place(event);
      hold.last = event;
      // It was let go where the page could not hear it.
      if (!event.buttons) { end(event); return; }
      const all = event.getCoalescedEvents?.() ?? [];
      for (const one of all.length ? all : [event]) hold?.hand.move(pointAt(one), one);
    } else if (event.pointerType !== 'touch') {
      pointer = isOn(event) ? place(event) : null;
      tool()?.hover?.(pointer && pointAt(pointer), pointer && event);
    }
    moved();
  });
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('pointerleave', () => { if (!hold && pointer) { pointer = null; tool()?.hover?.(null, null); moved(); } });

  el.addEventListener('wheel', (event) => {
    event.preventDefault();
    // A palm on the mouse shall not push the picture away under a stroke.
    if (hold) return;
    const unit = [1, 16, el.clientHeight][event.deltaMode] ?? 1;
    const [dx, dy] = [event.deltaX * unit, event.deltaY * unit];
    if (event.ctrlKey || event.metaKey) zoom(wheelZoom(dy, event.ctrlKey && !event.metaKey), event);
    else if (event.shiftKey && !dx) move(-dy, 0);
    else move(-dx, -dy);
  }, { passive: false });

  return {
    letGo, finish, pointer: () => pointer, isHeld: () => hold !== null,
    pan(on) { if (on === isPanning) return; isPanning = on; moved(); },
    cursor: () => (hold ? (hold.slides ? 'grabbing' : null) : isPanning ? 'grab' : null),
  };
}
