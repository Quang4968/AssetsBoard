/** Keys, presses and pasted cells in the box at the bottom, and what a press on the canvas means for it. */
import { isWindowOpen, isWriting } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';

export interface Box {
  el: HTMLElement;
  input: HTMLTextAreaElement;
  isOpen(): boolean;
  fold(): void;
  send(): void;
  /** What stands in the field is a new item, and after it comes the next one. */
  next(): void;
  /** Puts the last sentence that was sent into the empty field. False when there is none. */
  recall(): boolean;
  /** What stands in the field was asked for, and nobody has touched the box since. */
  isFresh(): boolean;
  /** The same, but it was taken back. */
  isTakenBack(): boolean;
  /** The text is a list's own sentence, or empty: pasted cells are items then. */
  takesCells(): boolean;
}

/** An input method is putting a word together and takes the key for itself. Safari tells by the old number only. */
export const isHalfWord = (event: KeyboardEvent): boolean => event.isComposing || event.key === 'Process' || event.keyCode === 229;

export function listenToPrompt({ store, root, menus }: Desk, { el, input, isOpen, fold, send, next, recall, isFresh, isTakenBack, takesCells }: Box): void {
  el.addEventListener('keydown', (event) => {
    if (isHalfWord(event)) return;
    const { key, target, shiftKey, repeat } = event;
    const isCommand = event.metaKey || event.ctrlKey;
    if (key === 'Escape' && isOpen()) { event.preventDefault(); event.stopPropagation(); if (!repeat) fold(); }
    if (key === 'ArrowUp' && !isCommand && !event.altKey && !shiftKey && target === input && !input.value && recall()) event.preventDefault();
    // Asking was the last thing the person did, not typing. Held down it is one step: behind it lies what was done before the box was opened.
    if (key.toLowerCase() === 'z' && isCommand && !shiftKey && target === input && isFresh()) { event.preventDefault(); if (!repeat) store.undo(); }
    if (key.toLowerCase() === 'z' && isCommand && shiftKey && target === input && isTakenBack()) { event.preventDefault(); if (!repeat) store.redo(); }
    if (key !== 'Enter' || (target === input && shiftKey)) return;
    // Held down it counts once, on a button as well.
    if (repeat || target === input) event.preventDefault();
    if (target !== input || repeat) return;
    // AltGr of a Windows keyboard comes as Ctrl and Alt.
    if (isCommand && !event.altKey) next(); else send();
  });

  // A press on a button or a tick leaves the keyboard where it is, so that typing goes on after it.
  el.addEventListener('mousedown', (event) => { if (!isWriting(event.target)) event.preventDefault(); });

  input.addEventListener('paste', (event) => {
    const cells = event.clipboardData?.getData('text/plain') ?? '';
    if (!/[\t\r\n]/.test(cells.trim()) || !takesCells()) return;
    event.preventDefault();
    event.stopPropagation();
    store.setView({ pasting: cells });
  });

  // A press on the canvas takes the keyboard. While the box is open it comes back, to where it was in the text. For a finger that would bring up the keys.
  root.addEventListener('pointerup', ({ target, button, pointerType }) => {
    if (!isOpen() || button || pointerType !== 'mouse' || menus.isOpen() || isWindowOpen() || isWriting(document.activeElement)) return;
    if (target instanceof Element && target.closest('.canvas')) input.focus({ preventScroll: true });
  });
}
