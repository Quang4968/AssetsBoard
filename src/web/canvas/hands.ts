/** Choosing pictures and moving them by hand, with a mouse, a pen or a finger. Moving the canvas is not done here, see `isHeld`. */
import type { Id, Spot } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { isMac } from '../app/shortcuts.ts';
import { chosenPictures } from './chosen.ts';
import { carryPictures, spanArea, type Drag, type Point } from './drags.ts';
import { pull } from './edge.ts';
import { createHand } from './hand.ts';
import type { Camera, Surface, Tiles } from './parts.ts';

/** Px a press may wander before it is a drag. */
const SLACK = 4;
/** A double click brings a picture up to this many times its size. */
const CLOSE = 2.2;
/** A press on one of these is for the thing itself. */
const CONTROLS = 'button, input, textarea, select, a';

interface Hold {
  pointer: number;
  /** Where in the window it was pressed, and where it is now. */
  began: Point;
  at: Point;
  /** Nothing sticks while the key for it is down. */
  free: boolean;
  /** Makes a drag of the press. Null where nothing may be moved. */
  start(): Drag | null;
  /** What a release does when it was no drag. */
  click(): void;
  /** Pictures are carried, not an area spanned. */
  carries: boolean;
  drag: Drag | null;
}

/** Returns whether something is in the hand: a press that has not ended yet. */
export function listenToHands(desk: Desk, surface: Surface, tiles: Tiles): () => boolean {
  const { store } = desk;
  const { el } = surface;
  const showHand = createHand(desk);
  let hold: Hold | null = null;
  /** The last press on the canvas was for a picture or the ground. */
  let taken = false;
  /** Where the canvas is in the window, and how it lay when the drag was drawn last. */
  let page = new DOMRect();
  let drawn: Camera = { x: 0, y: 0, scale: 1 };
  let frame = 0;
  let last = 0;
  /** The row of the list under the pictures that are carried: its item would get them. */
  let row: HTMLElement | null = null;

  const near = ({ target }: Event, what: string) => (target instanceof Element ? target.closest<HTMLElement>(what) : null);
  const adds = ({ shiftKey, metaKey, ctrlKey }: MouseEvent) => shiftKey || metaKey || ctrlKey;
  const chosen = () => store.get().view.chosen;
  const choose = (pictures: Id[]) => { if (pictures.join() !== chosen().join()) store.setView({ chosen: pictures }); };

  const aim = (next: HTMLElement | null) => {
    if (next === row) return;
    row?.classList.remove('receiving');
    next?.classList.add('receiving');
    row = next;
  };
  /** What pictures would be let go on that is not the canvas. */
  const under = ({ clientX, clientY }: Point): HTMLElement | null => {
    if (!hold?.carries || !hold.drag) return null;
    return document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('.card, .bar, .prompt, .item-row') ?? null;
  };
  /** A frame that still waits belongs to its request, so no item can get it. */
  const rowUnder = (at: Point) => { const el = under(at); return el?.matches('.item-row') && chosenPictures(store.get()).length ? el : null; };

  /** `keep`: the person let go. Otherwise the pointer was lost, or the person thinks better of it. */
  const end = (keep: boolean) => {
    aim(null);
    showHand(null);
    if (!hold) return;
    const { drag, click } = hold;
    hold = null;
    cancelAnimationFrame(frame);
    if (drag) drag.end(keep); else if (keep) click();
  };

  const follow = () => {
    if (!hold?.drag) return;
    drawn = { ...surface.at() };
    if (!hold.drag.follow(hold.at, hold.free)) end(false);
  };

  /** The canvas may have moved under the pointer: the drag goes after it. */
  const catchUp = () => {
    const { x, y, scale } = surface.at();
    if (x !== drawn.x || y !== drawn.y || scale !== drawn.scale) follow();
  };

  /** With every frame: at the edges of the page the canvas comes along, and the list may have gone on under the pointer. */
  const tick = (now: number) => {
    const passed = Math.max(0, Math.min(50, now - last)) / 1000;
    last = now;
    if (hold && !surface.isHeld()) {
      const { at, began } = hold;
      const isOverCard = under(at)?.closest('.card') != null;
      aim(rowUnder(at));
      showHand(isOverCard ? at : null);
      const { x, y, scale } = surface.at();
      const dx = pull(at.clientX - page.left, began.clientX - page.left, page.width) * passed;
      const dy = pull(at.clientY - page.top, began.clientY - page.top, page.height) * passed;
      // Over a card somebody looks for an item.
      if ((dx || dy) && !isOverCard) surface.go({ x: x + dx, y: y + dy, scale });
      catchUp();
    }
    // Asked for last: canvas and pictures, which may both be drawn with the next frame, are drawn before it, and so in step.
    if (hold?.drag) frame = requestAnimationFrame(tick);
  };

  /** Makes a drag of a press that went far enough. Where nothing may be moved the press is over with that. */
  const begin = ({ began, at, pointer, start }: Hold): void => {
    if (Math.hypot(at.clientX - began.clientX, at.clientY - began.clientY) < SLACK) return;
    const drag = start();
    hold = drag && { ...hold!, drag };
    if (!drag) return;
    // Not before: a click has to reach what is under the pointer.
    el.setPointerCapture(pointer);
    page = el.getBoundingClientRect();
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  /** One that was chosen before stays so until the release: it may be the start of a drag of them all. */
  const onPicture = (id: Id, from: Spot, more: boolean): Pick<Hold, 'start' | 'click' | 'carries'> => {
    const before = chosen();
    const had = before.includes(id);
    if (!had) choose(more ? [...before, id] : [id]);
    return {
      carries: true,
      start: () => (store.get().project?.writer ? carryPictures(store, surface, tiles, id, from) : null),
      click: () => { if (had) choose(more ? chosen().filter((one) => one !== id) : [id]); },
    };
  };

  const onGround = (from: Spot, more: boolean): Pick<Hold, 'start' | 'click' | 'carries'> => {
    const before = chosen();
    const kept = more ? before : [];
    choose(kept);
    return { carries: false, start: () => spanArea(surface, tiles, from, { before, kept }, choose), click() {} };
  };

  el.addEventListener('pointerdown', (event) => {
    // A second finger, or a release that never came.
    end(false);
    taken = false;
    // With Ctrl a Mac means the right button.
    if (event.button || !event.isPrimary || (isMac && event.ctrlKey) || surface.isHeld() || near(event, CONTROLS)) return;
    const id = near(event, '.tile')?.dataset.id;
    if (!id && event.pointerType === 'touch') return;
    taken = true;
    // A field elsewhere is left, and so it is saved. Whoever writes in the open box goes on writing there while choosing pictures.
    const stays = desk.prompt.isOpen() && document.activeElement?.closest('.prompt');
    if (!stays) el.focus({ preventScroll: true, focusVisible: false });
    const from = surface.spotAt(event);
    const does = id ? onPicture(id, from, adds(event)) : onGround(from, adds(event));
    hold = { pointer: event.pointerId, began: event, at: event, free: event.altKey, drag: null, ...does };
  });
  // The keyboard is where it belongs by now, and the browser leaves it there. For a finger this comes after the release.
  el.addEventListener('mousedown', (event) => { if (taken) event.preventDefault(); });

  window.addEventListener('pointermove', (event) => {
    if (hold?.pointer !== event.pointerId) return;
    // Released where the page could not hear it.
    if (!(event.buttons & 1)) { end(false); return; }
    Object.assign(hold, { at: event, free: event.altKey });
    if (surface.isHeld()) return;
    if (!hold.drag) begin(hold);
    follow();
    aim(rowUnder(event));
  });
  window.addEventListener('pointerup', (event) => {
    if (hold?.pointer !== event.pointerId) return;
    Object.assign(hold, { at: event, free: event.altKey });
    if (!surface.isHeld()) follow();
    // Let go under a card, a bar or the box they would be out of sight: they go back to where they were.
    const [away, to, pictures] = [under(event), rowUnder(event)?.dataset.id, chosen()];
    end(!away);
    if (to) desk.act.give(pictures, to);
  });
  window.addEventListener('pointercancel', (event) => { if (hold?.pointer === event.pointerId) end(false); });
  window.addEventListener('blur', () => end(false));
  // The surface has gone where the wheel wants it by now. Pictures that came after it with the next frame would tremble.
  el.addEventListener('wheel', () => { if (!surface.isHeld()) catchUp(); }, { passive: true });
  // The menu opens: what a finger or the other button began is over.
  el.addEventListener('contextmenu', () => end(false));

  for (const name of ['keydown', 'keyup'] as const) window.addEventListener(name, (event) => {
    if (!hold) return;
    if (event.key === 'Escape' && name === 'keydown') {
      // Ahead of everything else that listens for Escape.
      if (hold.drag) { event.preventDefault(); event.stopImmediatePropagation(); }
      end(false);
    } else if (event.key === 'Alt' && hold.drag) {
      // On Windows the key alone would open the menu of the window.
      event.preventDefault();
      hold.free = name === 'keydown';
      follow();
    }
  }, { capture: true });

  el.addEventListener('dblclick', (event) => {
    const id = near(event, '.tile')?.dataset.id;
    if (id && !adds(event) && !surface.isHeld() && !near(event, `.tile-name, ${CONTROLS}`)) desk.canvas.look([id], CLOSE);
  });
  return () => hold !== null;
}
