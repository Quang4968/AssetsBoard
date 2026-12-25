/** The keys of the window for touching up. The tool in hand hears each of them first, then the row of buttons for the area. */
import { isWriting } from '../app/dom.ts';
import { isRetyped, RETYPED } from '../app/shortcuts.ts';
import type { Row, Studio, Tool } from './studio.ts';
import type { OwnTable } from './table.ts';

interface Parts {
  studio: Studio;
  tools: Tool[];
  row: Row;
  table: OwnTable;
  /** Shows the picture as it was when the window opened, as long as it is on. */
  peek(on: boolean): void;
  keep(): void;
  leave(): void;
  /** Nothing may be changed now: it is being saved. */
  isBusy(): boolean;
  /** The question whether to close is there. `stay` takes it away. */
  isAsking(): boolean;
  stay(): void;
}

/** Held down these go on, with the key for commands. Every other key of the window does its thing once; a tool sees for itself, see `repeat`. */
const GOES_ON = ['z', 'y', '+', '=', '-', '_'];
/** ms. An input method like Unikey writes over what was typed before: that Backspace is followed by a letter at once, and no hand has pressed it. See canvas/keys.ts. */
const REWRITES = 40;

/** It is putting a word together and takes the key for itself. Safari tells by the old number only. */
const isHalfWord = ({ isComposing, key, keyCode }: KeyboardEvent): boolean => isComposing || key === 'Process' || keyCode === 229;
/** The space bar presses what somebody came to with the Tab key. After a press with the mouse the table has the keyboard, see `giveBack`. */
const isPressed = ({ target }: Event): boolean => target instanceof Element && target.matches('button, select, input:not([type="range"])');
/** Keys that move a slider are its own. All others mean there what they mean anywhere. */
const isSlider = ({ target }: Event): boolean => target instanceof Element && target.matches('input[type="range"]');
const MOVES = /^(Arrow|Page|Home|End)/;

/** `life`: ends with the window. Keys are heard wherever the keyboard is: it falls out of the window when the button that had it goes off. */
export function listenToEditKeys(life: AbortSignal, { studio, tools, row, table, peek, keep, leave, isBusy, isAsking, stay }: Parts): void {
  const { work } = studio;
  const { el } = table;
  const inHand = () => tools.find(({ name }) => name === studio.tool())!;
  /** The key that is held to see the picture as it was. */
  let peeking: KeyboardEvent | null = null;
  let backspace = 0;
  /** What was used last: the mouse, or which key. */
  let last = '';

  const withCommand = (key: string, { code, shiftKey }: KeyboardEvent): (() => void) | undefined => ({
    z: shiftKey ? work.redo : work.undo, y: work.redo,
    '+': () => table.zoomBy(1), '=': () => table.zoomBy(1), '-': () => table.zoomBy(-1), _: () => table.zoomBy(-1),
  } as Record<string, () => void>)[key]
    // Digits are found by their place: on some keyboards they are other signs.
    ?? (['Digit0', 'Numpad0', 'Digit1', 'Numpad1'].includes(code) ? () => table.zoomTo(1) : undefined);

  /** What a key does right now. Undefined: nothing, it is the browser's. */
  function meant(event: KeyboardEvent): (() => void) | undefined {
    const { altKey, target } = event;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const isCommand = event.metaKey || event.ctrlKey;
    if (isCommand && key === 's') return keep;
    if ((isWriting(target) && key !== 'Escape') || (isSlider(event) && MOVES.test(key))) return undefined;
    if (key === ' ' && !isPressed(event)) return () => table.pan(true);
    // A hand is at work: whatever else changed the picture now would be lost with what it does.
    if (table.isHeld()) return key === 'Escape' ? () => { table.letGo(); } : () => {};
    if (key === '\\') return () => { peeking = event; peek(true); };
    if (table.isPeeking()) return () => {};
    // Escape does one thing at a time, the nearest first.
    if (inHand().hears?.(event)) return () => {};
    if (key === 'Escape' && isWriting(target)) return () => el.focus({ preventScroll: true });
    if (row.hears?.(event)) return () => {};
    if (key === 'Escape') return leave;
    if (isCommand) return withCommand(key, event);
    // On Windows the key alone would open the menu of the browser.
    if (key === 'Alt') return () => {};
    if (altKey) return undefined;
    if (key === 'f') return table.fit;
    const tool = tools.find((one) => one.key.toLowerCase() === key);
    return tool && (() => studio.use(tool.name));
  }

  function press(event: KeyboardEvent): void {
    const run = meant(event);
    if (!run) { if (isRetyped(event) && !isWriting(event.target)) studio.say(RETYPED); return; }
    event.preventDefault();
    const isCommand = event.metaKey || event.ctrlKey;
    if (!event.repeat || (isCommand && GOES_ON.includes(event.key.toLowerCase()))) run();
  }

  window.addEventListener('keydown', (event) => {
    last = event.key;
    clearTimeout(backspace);
    if (isHalfWord(event) || event.defaultPrevented) return;
    const { key, target } = event;
    // The browser would close the window by itself, whatever is in it.
    if (key === 'Escape') event.preventDefault();
    const isSave = (event.metaKey || event.ctrlKey) && key.toLowerCase() === 's';
    if (isBusy()) { if (isSave) event.preventDefault(); return; }
    if (isAsking()) {
      // Held down, the one that asked would answer as well.
      if (key === 'Escape' && !event.repeat) stay();
      if (isSave) { event.preventDefault(); if (!event.repeat) { stay(); keep(); } }
      return;
    }
    if (key !== 'Backspace' || isWriting(target)) { press(event); return; }
    event.preventDefault();
    backspace = window.setTimeout(() => press(event), REWRITES);
  }, { signal: life });

  const letGo = () => { peeking = null; peek(false); table.pan(false); };
  window.addEventListener('keyup', (event) => {
    const { key, code } = event;
    if (key === 'Alt') event.preventDefault();
    if (key === ' ') table.pan(false);
    // With Shift pressed since it is another sign, but still the same key.
    if (peeking && (key === peeking.key || code === peeking.code)) letGo();
  }, { signal: life });
  // What is held is let go where nobody hears it.
  window.addEventListener('blur', letGo, { signal: life });
  life.addEventListener('abort', () => clearTimeout(backspace));

  /** Letters, Enter and the space bar are for the work again right after a press with the mouse. A slider keeps the keyboard for the arrows. */
  const giveBack = (what: string) => { if (last === 'mouse' && document.activeElement?.matches(what)) el.focus({ preventScroll: true }); };
  window.addEventListener('pointerdown', () => { last = 'mouse'; }, { capture: true, signal: life });
  window.addEventListener('click', () => giveBack('button, input[type="checkbox"]'), { signal: life });
  window.addEventListener('change', () => giveBack('select, input[type="color"]'), { signal: life });
  // Only whoever comes with the Tab key has to be shown that the keyboard is on the table.
  el.addEventListener('focus', () => el.classList.toggle('tabbed', last === 'Tab'));
  el.addEventListener('blur', () => el.classList.remove('tabbed'));
}
