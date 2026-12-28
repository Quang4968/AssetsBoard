/** Every key of the page, but for those of a field, a menu or a window. The list that people read is in app/shortcuts.ts: keep both in step. */
import type { Id, Spot } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { isWindowOpen, isWriting } from '../app/dom.ts';
import { isMac, isRetyped, RETYPED } from '../app/shortcuts.ts';
import { toggleExport, toggleList } from '../panels/bars.ts';
import { openHelp } from '../panels/help.ts';
import { chosenPictures, shown, withWords } from './chosen.ts';

type Act = () => void;
/** What a key does right now. Null: nothing, it is the browser's. */
type Key = (event: KeyboardEvent) => Act | null;

/** A step with an arrow in px of the canvas, and one with Shift. */
const NEAR = 1;
const FAR = 10;
/** The chosen pictures come so close at most. */
const CLOSE = 2;
/** Held down these go on, every other key does its thing once. */
const GOES_ON = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'z', 'y', '+', '=', '-', '_'];
/**
 * Unikey and its like write over what was typed before, also where nobody writes: "a" and "f" come as "a", Backspace and "à". So a Backspace
 * waits this many ms: when another key follows, no hand has pressed it.
 */
const REWRITES = 40;
/** Letters that follow each other within so many ms are one stream of typing. */
const TYPES_ON = 1200;

const isIn = ({ target }: Event, where: string): boolean => target instanceof Element && target.closest(where) !== null;
/** The keyboard is on the canvas or nowhere. */
const isFree = (event: Event): boolean => event.target === document.body || isIn(event, '.canvas');

export function listenToKeys(desk: Desk): void {
  const { store, root, act } = desk;
  const chosen = () => store.get().view.chosen;

  /** Letters act on pictures that are there. `most`: with more of them they do nothing. */
  const pictures = (run: (ids: Id[]) => void, most = Infinity): Key => () => {
    const ids = chosenPictures(store.get());
    return ids.length && ids.length <= most ? () => run(ids) : null;
  };

  const arrow = (x: number, y: number): Key => (event) => {
    const { places } = store.get().open!.layout;
    const by = event.shiftKey ? FAR : NEAR;
    const next = chosen().flatMap((id): [Id, Spot][] => { const at = places[id]; return at ? [[id, [at[0] + x * by, at[1] + y * by]]] : []; });
    // A card scrolls with the arrows.
    return next.length && !isIn(event, '.card, .prompt') ? () => store.place(Object.fromEntries(next), true) : null;
  };

  /** The next picture in the order of the list, with Shift the one before. After the last one it begins again. */
  const tab: Key = (event) => {
    if (!isFree(event)) return null;
    const tiles = shown(store.get());
    const at = tiles.findIndex(({ id }) => chosen().includes(id));
    const from = event.shiftKey ? Math.max(at, 0) : at + 1;
    const round = [...tiles.slice(from), ...tiles.slice(0, from)];
    const next = (event.shiftKey ? round.reverse() : round).find(({ variant }) => variant);
    return next ? () => { store.setView({ chosen: [next.id] }); desk.canvas.reveal([next.id]); } : null;
  };

  const fit = () => desk.canvas.fit();
  const look = () => { if (chosen().length) desk.canvas.look(chosen(), CLOSE); else fit(); };
  const box = () => { desk.prompt.open(); if (chosen().length) desk.canvas.reveal(chosen()); };
  const all = () => store.setView({ chosen: shown(store.get()).map(({ id }) => id) });

  /** Shows something or puts it away, then sees to the keyboard: it goes to `where`, and never stays in what is gone. */
  const turn = (run: Act, where = ''): Act => () => {
    run();
    // By then the page shows it.
    queueMicrotask(() => {
      const el = where ? root.querySelector<HTMLElement>(where) : null;
      if (!el?.contains(document.activeElement)) el?.focus();
      if (el instanceof HTMLInputElement) el.select();
      const { activeElement: now } = document;
      if (now === document.body || !now?.checkVisibility()) desk.canvas.focus();
    });
  };
  const list = turn(() => toggleList(store));
  const find = turn(() => store.setView({ left: 'items', item: null }), '#items-find');
  const files = turn(() => toggleExport(store), '.export-card');

  /** One thing at a time, the nearest first: a field, then the card the keyboard is in. An open menu goes before that, see app/menu.ts. */
  const escape: Key = (event) => {
    const { right, left } = store.get().view;
    const card = event.target instanceof Element ? event.target.closest<HTMLElement>('.right .card') : null;
    if (isWriting(event.target) && !isIn(event, '.prompt')) return () => (card ?? desk.canvas).focus();
    if (card) return turn(() => store.setView({ right: null }));
    if (desk.prompt.isOpen()) return turn(() => desk.prompt.fold());
    if (chosen().length) return () => store.setView({ chosen: [] });
    if (right) return turn(() => store.setView({ right: null }));
    return left ? turn(() => store.setView({ left: null })) : null;
  };

  const turnDown: Key = (event) => pictures(act.turnDown)(event) ?? (chosen().length
    ? () => store.notify('info', 'Ảnh này chưa về. Không cần nữa thì bấm chuột phải rồi chọn Bỏ chờ.') : null);
  /** With more pictures than it can take, a key says so. */
  const atMost = (most: number, run: (ids: Id[]) => void, text: string): Key => (event) => pictures(run, most)(event)
    ?? (chosen().length > most ? () => store.notify('info', text) : null);
  const oneOnly = (done: string, letter: string): string => `Mỗi lần chỉ ${done} một ảnh. Chọn một ảnh rồi nhấn ${letter}.`;
  /** Of several pictures it is not clear which one is meant. */
  const single = (run: (picture: Id) => void, done: string, letter: string): Key => atMost(1, ([one]) => run(one!), oneOnly(done, letter));
  /** Also of one that could not be drawn: its words are what is changed then. */
  const words: Key = () => {
    const [one, ...others] = withWords(store.get());
    if (one === undefined) return null;
    return () => { if (others.length) store.notify('info', oneOnly('lấy lại được câu mô tả của', 'L')); else act.words(one); };
  };
  const plain: Record<string, Key> = {
    Escape: escape, Tab: tab, ArrowLeft: arrow(-1, 0), ArrowRight: arrow(1, 0), ArrowUp: arrow(0, -1), ArrowDown: arrow(0, 1),
    k: pictures(act.settle), x: turnDown, Delete: turnDown, Backspace: turnDown,
    r: pictures(act.again), m: pictures(act.newLike), n: pictures(act.more), l: words,
    e: single(act.edit, 'sửa được', 'E'), c: single(act.crop, 'cắt được', 'C'),
    v: atMost(2, act.compare, 'Mỗi lần chỉ so được hai ảnh. Chọn hai ảnh rồi nhấn V.'),
    a: () => () => desk.canvas.arrange(), f: ({ shiftKey }) => (shiftKey ? look : fit), p: () => list, '/': () => box, '?': () => () => openHelp(desk),
  };
  const zoom = (steps: 1 | -1): Key => () => () => desk.canvas.zoomBy(steps);
  const withCommand: Record<string, Key> = {
    z: ({ shiftKey }) => (shiftKey ? store.redo : store.undo), y: ({ ctrlKey, shiftKey }) => (ctrlKey && !shiftKey ? store.redo : null),
    a: ({ shiftKey }) => (shiftKey ? null : all), f: ({ shiftKey }) => (shiftKey ? null : find), e: ({ shiftKey }) => (shiftKey ? null : files),
    0: () => () => desk.canvas.zoomTo(1), '+': zoom(1), '=': zoom(1), '-': zoom(-1), _: zoom(-1),
  };
  /** Digits are found by their place: with Shift they are other signs, on some keyboards without it as well. */
  const digit = ({ code, shiftKey }: KeyboardEvent, isCommand: boolean): Act | null => {
    if (isCommand) return code === 'Digit0' ? () => desk.canvas.zoomTo(1) : null;
    return !shiftKey ? null : code === 'Digit1' ? fit : code === 'Digit2' ? look : null;
  };

  /**
   * The field somebody is writing in. Another window can take it away under their hands, together with its item or picture: the letters
   * that still come are no commands then, and Delete on the row that got the keyboard would take that item away too.
   */
  let field: Element | null = null;
  let lost = -Infinity;
  // Not the field a line is copied from the old way: nobody types there. Nor one that only has the keyboard back from a window: what was agreed to there is sent, and
  // then the box folds by itself.
  window.addEventListener('focusin', ({ target, relatedTarget }) => {
    if (isWriting(target) && !(target as HTMLInputElement).readOnly && !(relatedTarget instanceof Element && relatedTarget.closest('dialog'))) field = target as Element;
  });
  window.addEventListener('pointerdown', ({ target }) => { if (target !== field) field = null; }, { capture: true });
  window.addEventListener('keydown', (event) => {
    const { key, target, timeStamp } = event;
    const isText = (key.length === 1 && !event.metaKey && !event.ctrlKey) || ['Backspace', 'Delete', 'Process'].includes(key);
    if (isWriting(target)) { if (isText || key.startsWith('Arrow')) field = target as Element; else field = null; return; }
    const isGone = field ? !field.checkVisibility() : timeStamp - lost < TYPES_ON;
    field = null;
    if (!isGone || !isText) { lost = -Infinity; return; }
    lost = timeStamp;
    event.preventDefault();
    event.stopImmediatePropagation();
    store.notify('info', 'Chỗ đang gõ vừa bị bỏ ở cửa sổ khác nên các chữ gõ tiếp không được ghi.');
  }, { capture: true });

  /** Place of the key that did something here last. */
  let last = '';
  let backspace = 0;
  window.addEventListener('keydown', (event) => {
    const { ready, open } = store.get();
    const { target, repeat, code } = event;
    clearTimeout(backspace);
    if (!repeat) last = '';
    if (event.defaultPrevented || event.isComposing || event.key === 'Process' || event.altKey || (event.metaKey && event.ctrlKey)) return;
    if (!ready || !open || isWindowOpen() || desk.menus.isOpen() || desk.crop.isOn()) return;
    const isCommand = event.metaKey || event.ctrlKey;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    // Finding and exporting mean nothing to a field. With Control, though, these letters move the cursor on a Mac.
    const isAnywhere = !event.shiftKey && (isMac ? event.metaKey : event.ctrlKey) && (key === 'f' || key === 'e');
    if (isWriting(target) && key !== 'Escape' && !isAnywhere) {
      // Held down, the key that opened the box would go on as letters in it.
      if (repeat && code === last) event.preventDefault();
      return;
    }
    const run = digit(event, isCommand) ?? (isCommand ? withCommand : plain)[key]?.(event);
    if (!run) { if (isRetyped(event)) store.notify('info', RETYPED); return; }
    event.preventDefault();
    last = code;
    if (repeat && !GOES_ON.includes(key)) return;
    if (key === 'Backspace') backspace = window.setTimeout(run, REWRITES); else run();
  });
}
