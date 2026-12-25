/** The window itself, there at once: its head and foot, and between them the small picture until the whole one can be worked on. */
import type { Variant } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { h, isWriting } from '../app/dom.ts';
import { fitted, type Size } from './tableview.ts';
import { windowFoot, type Foot } from './windowfoot.ts';
import { windowHead, type Head } from './windowhead.ts';

/** What the buttons of head and foot do. */
interface Acts { peek(on: boolean): void; undo(): void; redo(): void; fit(): void; leave(): void; keep(): void }
export interface Shell {
  /** Ends when the window is gone, whoever closed it. */
  life: AbortSignal;
  head: Head;
  foot: Foot;
  act(acts: Acts): void;
  /** Puts everything in it that works on the picture. */
  fill(bar: HTMLElement, rail: HTMLElement, table: HTMLElement, side: HTMLElement, question: HTMLElement): void;
  /** While it is on, nothing in the window can be pressed. */
  still(on: boolean): void;
  close(): void;
}

/** The small picture where the whole one will lie. */
function smallPicture(src: string, size: Size, zoom: (scale: number) => void): HTMLElement {
  const picture = h('img', { src, alt: '', draggable: 'false', onerror: () => { picture.hidden = true; } });
  const sheet = h('div', { class: 'edit-sheet' }, picture);
  const el = h('div', { class: 'edit-table' }, sheet, h('p', { class: 'edit-wait small muted', role: 'status' }, 'Đang mở ảnh'));
  new ResizeObserver(() => {
    // The table has taken its place.
    if (!el.clientWidth) return;
    const { x, y, scale } = fitted(size, { width: el.clientWidth, height: el.clientHeight });
    Object.assign(sheet.style, { transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`, width: `${size.width * scale}px`, height: `${size.height * scale}px` });
    zoom(scale);
  }).observe(el);
  return el;
}

export function openShell(desk: Desk, { file, width, height, state }: Variant, title: string): Shell {
  const { store, root } = desk;
  const life = new AbortController();
  const close = () => life.abort();
  let acts: Acts = { peek() {}, undo() {}, redo() {}, fit() {}, leave: close, keep() {} };

  const dialog = h('dialog', {
    class: 'edit', tabindex: -1, 'aria-label': title, onclose: ({ target }: Event) => { if (target === dialog) close(); },
    oncancel: (event: Event) => event.preventDefault(), oncontextmenu: (event: Event) => { if (!isWriting(event.target)) event.preventDefault(); },
  });
  const head = windowHead(title, { peek: (on) => acts.peek(on), undo: () => acts.undo(), redo: () => acts.redo(), leave: () => acts.leave() });
  const foot = windowFoot(dialog, { fit: () => acts.fit(), leave: () => acts.leave(), keep: () => acts.keep() });
  const small = smallPicture(store.api.pictureUrl(store.get().open!.slug, 'thumbs', file), { width, height }, foot.zoom);
  const empty = h('div', { class: 'edit-bar' });
  const middle = h('div', { class: 'edit-middle' }, h('div', { class: 'edit-rail' }), small, h('aside', { class: 'edit-side' }));
  dialog.append(head.el, empty, middle, foot.el);
  foot.update({ size: { width, height }, isSettled: state === 'picked', canSave: false, isSaving: false });
  life.signal.addEventListener('abort', () => { dialog.close(); dialog.remove(); desk.canvas.focus(); });
  // As long as there is nothing to work on. Later the keys are heard in keys.ts.
  dialog.addEventListener('keydown', (event) => { if (small.isConnected && event.key === 'Escape') { event.preventDefault(); close(); } });
  root.append(dialog);
  dialog.showModal();
  dialog.focus();

  return {
    life: life.signal, head, foot, close,
    act(next) { acts = next; },
    fill(bar, rail, table, side, question) { empty.replaceWith(bar); middle.replaceChildren(rail, table, side); dialog.append(question); },
    still(on) {
      for (const one of dialog.children) (one as HTMLElement).inert = on;
      if (on) dialog.focus();
    },
  };
}
