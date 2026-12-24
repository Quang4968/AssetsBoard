/** The hand on the frame: it pulls at a side or a corner, or moves the whole of it, also while the canvas moves under it. */
import type { Size } from '../../core/box.ts';
import type { Frame, Spot } from '../../shared/types.ts';
import { isMac } from '../app/shortcuts.ts';
import { moved, pulled, sizeOf, type Grip } from './cropframe.ts';
import type { CropLayer } from './croplayer.ts';
import type { Point } from './drags.ts';

interface Hold {
  pointer: number;
  grip: Grip;
  /** The px of the file where it was pressed, and the frame as it was then. */
  from: Spot;
  before: Frame;
  at: Point;
  /** Shift and Option, which can come and go on the way. */
  keepsShape: boolean;
  isCentred: boolean;
}

export interface Framing {
  /** Of the file, in px. */
  size: Size;
  frame: Frame;
  /** The shape the person has chosen for it. */
  shape: Size | null;
}

export interface CropHand {
  isHeld(): boolean;
  /** The canvas was drawn elsewhere: the frame goes on after the hand. */
  follow(): void;
  /** The frame goes back to where it was taken. */
  letGo(): void;
}

/** `now`: null while nobody may change it. */
export function listenToCropHand(layer: CropLayer, now: () => Framing | null, change: (frame: Frame) => void): CropHand {
  const { el } = layer;
  let hold: Hold | null = null;

  const end = () => { hold = null; el.classList.remove('held'); };
  const letGo = () => { const was = hold; end(); if (was && now()) change(was.before); };
  const follow = () => {
    const framing = now();
    if (!hold || !framing) return;
    const { grip, from, before, at, keepsShape, isCentred } = hold;
    const [x, y] = layer.spotAt(at);
    const by: Spot = [x - from[0], y - from[1]];
    const isCorner = grip[0] !== 0 && grip[1] !== 0;
    const shape = framing.shape ?? (keepsShape && isCorner ? sizeOf(before) : null);
    change(grip[0] || grip[1] ? pulled(before, { grip, by, shape, isCentred }, framing.size) : moved(before, by, framing.size));
  };

  el.addEventListener('pointerdown', (event) => {
    // A second finger: with two of them the canvas is moved and zoomed.
    letGo();
    layer.focus();
    const [grip, framing] = [layer.gripAt(event), now()];
    // With Ctrl a Mac means the right button.
    if (!grip || !framing || event.button || !event.isPrimary || (isMac && event.ctrlKey)) return;
    // Not the whole layer: the cursor stays that of the handle.
    (event.target as Element).setPointerCapture(event.pointerId);
    el.classList.add('held');
    hold = { pointer: event.pointerId, grip, from: layer.spotAt(event), before: framing.frame, at: event, keepsShape: event.shiftKey, isCentred: event.altKey };
  });
  // The keyboard stays with the frame.
  el.addEventListener('mousedown', (event) => event.preventDefault());

  const go = (event: PointerEvent) => { Object.assign(hold!, { at: event, keepsShape: event.shiftKey, isCentred: event.altKey }); follow(); };
  el.addEventListener('pointermove', (event) => {
    if (hold?.pointer !== event.pointerId) return;
    // Released where the page could not hear it.
    if (event.buttons & 1) go(event); else letGo();
  });
  el.addEventListener('pointerup', (event) => { if (hold?.pointer === event.pointerId) { go(event); end(); } });
  el.addEventListener('pointercancel', (event) => { if (hold?.pointer === event.pointerId) letGo(); });
  window.addEventListener('blur', letGo);

  for (const name of ['keydown', 'keyup'] as const) window.addEventListener(name, (event) => {
    if (!hold) return;
    const isDown = name === 'keydown';
    if (event.key === 'Escape' && isDown) {
      // Ahead of everything else that listens for Escape.
      event.preventDefault();
      event.stopImmediatePropagation();
      letGo();
    } else if (event.key === 'Shift') hold.keepsShape = isDown;
    else if (event.key === 'Alt') {
      // On Windows the key alone would open the menu of the window.
      event.preventDefault();
      hold.isCentred = isDown;
    } else return;
    follow();
  }, { capture: true });

  return { isHeld: () => hold !== null, follow, letGo };
}
